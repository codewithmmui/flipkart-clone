import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, Injectable, Logger, Module, NotFoundException,
  OnApplicationBootstrap, OnModuleDestroy, Param, Post, Query, RawBodyRequest, Req, Res,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsEnum, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { OrderStatus, PaymentMethod, Prisma } from '@kartzy/database';
import { ORDER_STATUS_LABEL, formatINR } from '@kartzy/shared';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { AuditService, AuthUser, CurrentUser, PrismaService, Public, int } from '../../common/core';
import { Mailer, templates } from '../../common/mailer';
import { buildPdf } from '../../common/pdf';
import { CartModule, CartService, DeliveryService } from '../cart/cart.module';

const CANCELLABLE: OrderStatus[] = ['PLACED', 'PAYMENT_CONFIRMED', 'PROCESSING', 'PACKED'];
const PREPAID: PaymentMethod[] = ['UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'NET_BANKING', 'WALLET', 'EMI'];
const COD_LIMIT = 50_000;

const hmac = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');
function safeEqual(a: string, b: string) {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
const razorpayOn = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
const sandboxSecret = () => process.env.SANDBOX_GATEWAY_SECRET || 'dev-only-sandbox-secret';

class CreateOrderDto {
  @IsString() @MaxLength(40) addressId: string;
  @IsEnum(PaymentMethod) paymentMethod: PaymentMethod;
  @IsOptional() @Matches(/^KZGC-[A-Z0-9-]{4,20}$/) giftCardCode?: string;
  @IsOptional() @Matches(/^\d{6}$/) giftCardPin?: string;
  @IsOptional() @IsIn([3, 6, 9, 12]) emiMonths?: number;
}
class CancelDto { @IsOptional() @IsString() @MaxLength(200) reason?: string }
class ReturnDto {
  @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) itemIds: string[];
  @IsString() @Length(3, 300) reason: string;
  @IsIn(['RETURN', 'REPLACEMENT']) type: 'RETURN' | 'REPLACEMENT';
}
class VerifyDto {
  @IsString() @MaxLength(40) paymentId: string;
  @IsString() @MaxLength(80) providerOrderId: string;
  @IsString() @MaxLength(80) providerPaymentId: string;
  @IsString() @Length(64, 64) signature: string;
}
class SandboxPayDto {
  @IsIn(['success', 'failure']) outcome: 'success' | 'failure';
  @IsOptional() @Matches(/^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z]{2,64}$/, { message: 'Enter a valid UPI ID' }) upiId?: string;
}

@Injectable()
export class OrdersService {
  private log = new Logger('Orders');
  constructor(private prisma: PrismaService, private cart: CartService, private delivery: DeliveryService, private mailer: Mailer, private audit: AuditService) {}

  orderNumber() { return `OD${Date.now()}${Math.floor(Math.random() * 90 + 10)}`; }

  async create(user: AuthUser, dto: CreateOrderDto, idemKey: string) {
    if (!idemKey || !/^[A-Za-z0-9-]{16,80}$/.test(idemKey)) throw new BadRequestException('A valid Idempotency-Key header is required');
    const prior = await this.prisma.idempotencyKey.findUnique({ where: { key: idemKey } });
    if (prior) {
      if (prior.userId !== user.id) throw new ConflictException('Idempotency key already used');
      if (prior.response) return prior.response;
      throw new ConflictException('This order is already being processed');
    }
    await this.prisma.idempotencyKey.create({ data: { key: idemKey, userId: user.id, scope: 'order' } });
    try {
      const result = await this.place(user, dto, idemKey);
      await this.prisma.idempotencyKey.update({ where: { key: idemKey }, data: { response: result as unknown as Prisma.InputJsonValue } });
      return result;
    } catch (e) {
      await this.prisma.idempotencyKey.delete({ where: { key: idemKey } }).catch(() => undefined);
      throw e;
    }
  }

  private async place(user: AuthUser, dto: CreateOrderDto, idemKey: string) {
    const address = await this.prisma.address.findFirst({ where: { id: dto.addressId, userId: user.id } });
    if (!address) throw new BadRequestException('Select a delivery address');
    const cartRow = await this.prisma.cart.findUnique({ where: { userId: user.id } });
    const view = await this.cart.view(cartRow?.id ?? null, user.id);
    if (!view.canCheckout) throw new BadRequestException('Some items in your cart are unavailable. Review your cart.');
    const items = view.items;
    const pin = await this.delivery.check(address.pincode);
    if (!pin.serviceable) throw new BadRequestException('Delivery is not available to this pincode');
    if (dto.paymentMethod === 'COD') {
      const productCod = await this.prisma.product.count({ where: { id: { in: items.map((i) => i.productId) }, codAvailable: false } });
      if (productCod || !('codAvailable' in pin && pin.codAvailable)) throw new BadRequestException('Cash on Delivery is not available for this order');
      if (view.totals.total > COD_LIMIT) throw new BadRequestException(`Cash on Delivery is available for orders up to ${formatINR(COD_LIMIT)}`);
    }
    if (dto.paymentMethod === 'EMI' && view.totals.total < 3000) throw new BadRequestException('EMI is available on orders above ₹3,000');

    let total = view.totals.total;
    if (dto.paymentMethod === 'COD') total += 0; // COD handling fee waived in demo
    let giftCardAmount = 0;
    let giftCardId: string | null = null;
    if (dto.giftCardCode) {
      const gc = await this.prisma.giftCard.findUnique({ where: { code: dto.giftCardCode } });
      if (!gc || gc.expiresAt < new Date() || !dto.giftCardPin || !(await bcrypt.compare(dto.giftCardPin, gc.pinHash))) throw new BadRequestException('Invalid gift card or PIN');
      giftCardAmount = Math.min(gc.balance, total);
      giftCardId = gc.id;
    }
    const due = total - giftCardAmount;
    if (dto.paymentMethod === 'GIFT_CARD' && due > 0) throw new BadRequestException('Gift card balance does not cover this order. Choose another payment method for the rest.');
    const coupon = view.coupon ? await this.prisma.coupon.findUnique({ where: { code: view.coupon.code } }) : null;
    const sellers = await this.prisma.product.findMany({ where: { id: { in: items.map((i) => i.productId) } }, select: { id: true, sellerId: true, seller: { select: { commissionRate: true } } } });
    const settleNow = dto.paymentMethod === 'COD' || due === 0;
    const orderNumber = this.orderNumber();

    const order = await this.prisma.$transaction(async (tx) => {
      for (const it of items) {
        // Atomic stock operation: succeeds only if enough unreserved stock remains.
        const n = settleNow
          ? await tx.$executeRaw`UPDATE "Inventory" SET quantity = quantity - ${it.quantity}, "updatedAt" = now() WHERE "variantId" = ${it.variantId} AND quantity - reserved >= ${it.quantity}`
          : await tx.$executeRaw`UPDATE "Inventory" SET reserved = reserved + ${it.quantity}, "updatedAt" = now() WHERE "variantId" = ${it.variantId} AND quantity - reserved >= ${it.quantity}`;
        if (n !== 1) throw new ConflictException(`${it.title} just went out of stock`);
      }
      if (giftCardId && giftCardAmount > 0) {
        const n = await tx.$executeRaw`UPDATE "GiftCard" SET balance = balance - ${giftCardAmount} WHERE id = ${giftCardId} AND balance >= ${giftCardAmount}`;
        if (n !== 1) throw new ConflictException('Gift card balance changed. Try again.');
      }
      if (coupon) {
        const n = await tx.$executeRaw`UPDATE "Coupon" SET "usedCount" = "usedCount" + 1 WHERE id = ${coupon.id} AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")`;
        if (n !== 1) throw new ConflictException('Coupon is no longer available');
      }
      const status: OrderStatus = settleNow && dto.paymentMethod !== 'COD' ? 'PAYMENT_CONFIRMED' : 'PLACED';
      const o = await tx.order.create({ data: {
        orderNumber, userId: user.id, addressId: address.id, idempotencyKey: idemKey, status, paymentMethod: dto.paymentMethod,
        shippingAddress: { name: address.name, phone: address.phone, line1: address.line1, locality: address.locality, city: address.city, state: address.state, pincode: address.pincode, landmark: address.landmark },
        itemsMrp: view.totals.itemsMrp, itemsTotal: view.totals.itemsTotal, discount: view.totals.discount, couponCode: view.coupon?.code, couponDiscount: view.totals.couponDiscount,
        deliveryFee: view.totals.deliveryFee, platformFee: view.totals.platformFee, giftCardAmount, total,
        items: { create: items.map((it) => {
          const s = sellers.find((x) => x.id === it.productId)!;
          return { variantId: it.variantId, productId: it.productId, sellerId: s.sellerId, title: it.title, variantName: it.variantName, imageUrl: it.image ?? '', quantity: it.quantity, mrp: it.mrp, price: it.price, commission: Math.round(it.price * it.quantity * Number(s.seller.commissionRate)), status };
        }) },
        events: { create: [{ status: 'PLACED', note: 'Order placed' }, ...(status === 'PAYMENT_CONFIRMED' ? [{ status: 'PAYMENT_CONFIRMED' as OrderStatus, note: 'Paid using gift card' }] : [])] },
      } });
      if (coupon) await tx.couponRedemption.create({ data: { couponId: coupon.id, userId: user.id, orderId: o.id } });
      await tx.cartItem.deleteMany({ where: { cartId: cartRow!.id, savedForLater: false, id: { in: items.map((i) => i.id) } } });
      await tx.cart.update({ where: { id: cartRow!.id }, data: { couponCode: null } });
      return o;
    });

    const payment = await this.createPayment(order.id, dto.paymentMethod, due, giftCardAmount > 0 && due === 0);
    if (settleNow) await this.afterConfirmed(order.id);
    await this.audit.log(user.id, 'ORDER_PLACED', 'Order', order.id, { total, method: dto.paymentMethod });
    return { order: { id: order.id, orderNumber: order.orderNumber, status: order.status, total }, payment };
  }

  async createPayment(orderId: string, method: PaymentMethod, amount: number, giftCardOnly = false) {
    if (method === 'COD' || giftCardOnly) {
      const p = await this.prisma.payment.create({ data: { orderId, provider: giftCardOnly ? 'GIFT_CARD' : 'COD', method: giftCardOnly ? 'GIFT_CARD' : 'COD', amount, providerOrderId: `${giftCardOnly ? 'gc' : 'cod'}_${randomBytes(10).toString('hex')}`, status: giftCardOnly ? 'CAPTURED' : 'CREATED' } });
      return { id: p.id, provider: p.provider, amount, next: 'CONFIRMED' };
    }
    if (razorpayOn()) {
      const order = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      const r = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Basic ' + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64') },
        body: JSON.stringify({ amount: amount * 100, currency: 'INR', receipt: order.orderNumber, notes: { demo: 'kartzy' } }),
      });
      if (!r.ok) throw new BadRequestException('Payment gateway unavailable. Try again.');
      const rz = (await r.json()) as { id: string };
      const p = await this.prisma.payment.create({ data: { orderId, provider: 'RAZORPAY', method, amount, providerOrderId: rz.id } });
      return { id: p.id, provider: 'RAZORPAY', amount, providerOrderId: rz.id, keyId: process.env.RAZORPAY_KEY_ID, next: 'RAZORPAY_CHECKOUT' };
    }
    const p = await this.prisma.payment.create({ data: { orderId, provider: 'SANDBOX', method, amount, providerOrderId: `order_sbx_${randomBytes(9).toString('hex')}` } });
    return { id: p.id, provider: 'SANDBOX', amount, providerOrderId: p.providerOrderId, next: 'SANDBOX_CHECKOUT' };
  }

  /** Idempotent capture used by client verification and by webhooks. */
  async capture(paymentId: string, providerPaymentId: string, signature: string | null, source: string) {
    const p = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { order: true } });
    if (!p) throw new NotFoundException('Payment not found');
    if (p.status === 'CAPTURED') {
      if (p.providerPaymentId === providerPaymentId) return { ok: true, duplicate: true, orderId: p.orderId };
      throw new ConflictException('Order already paid');
    }
    if (['CANCELLED'].includes(p.order.status)) throw new ConflictException('Order was cancelled before payment completed');
    const claimed = await this.prisma.payment.updateMany({ where: { id: p.id, status: { in: ['CREATED', 'AUTHORIZED', 'FAILED'] } }, data: { status: 'CAPTURED', providerPaymentId, signature, failureReason: null } });
    if (claimed.count === 0) return { ok: true, duplicate: true, orderId: p.orderId };
    await this.prisma.$transaction(async (tx) => {
      const items = await tx.orderItem.findMany({ where: { orderId: p.orderId } });
      for (const it of items) {
        await tx.$executeRaw`UPDATE "Inventory" SET quantity = quantity - ${it.quantity}, reserved = reserved - ${it.quantity}, "updatedAt" = now() WHERE "variantId" = ${it.variantId} AND reserved >= ${it.quantity}`;
      }
      await tx.order.update({ where: { id: p.orderId }, data: { status: 'PAYMENT_CONFIRMED' } });
      await tx.orderItem.updateMany({ where: { orderId: p.orderId }, data: { status: 'PAYMENT_CONFIRMED' } });
      await tx.orderEvent.create({ data: { orderId: p.orderId, status: 'PAYMENT_CONFIRMED', note: `Payment received via ${p.method.replace('_', ' ')} (${source})` } });
    });
    await this.afterConfirmed(p.orderId);
    return { ok: true, duplicate: false, orderId: p.orderId };
  }

  async fail(paymentId: string, reason: string) {
    await this.prisma.payment.updateMany({ where: { id: paymentId, status: { in: ['CREATED', 'AUTHORIZED'] } }, data: { status: 'FAILED', failureReason: reason.slice(0, 200) } });
  }

  async afterConfirmed(orderId: string) {
    const o = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { user: true, items: true } });
    await this.prisma.notification.create({ data: { userId: o.userId, type: 'ORDER', title: 'Order confirmed', body: `Your order ${o.orderNumber} for ${formatINR(o.total)} is confirmed.`, href: `/account/orders/${o.id}` } });
    await this.prisma.user.update({ where: { id: o.userId }, data: { rewardPoints: { increment: Math.floor(o.total / 100) } } });
    this.mailer.deliver(o.user.email, templates.orderPlaced({ name: o.user.name, orderNumber: o.orderNumber, total: formatINR(o.total), items: o.items.map((i) => ({ title: i.title, qty: i.quantity })) }));
  }

  async setStatus(orderId: string, status: OrderStatus, note?: string, location?: string) {
    const o = await this.prisma.order.update({ where: { id: orderId }, data: { status, items: { updateMany: { where: { status: { notIn: ['CANCELLED'] } }, data: { status } } }, events: { create: { status, note, location } } }, include: { user: true } });
    await this.prisma.notification.create({ data: { userId: o.userId, type: 'ORDER', title: ORDER_STATUS_LABEL[status], body: `Order ${o.orderNumber}: ${note ?? ORDER_STATUS_LABEL[status]}`, href: `/account/orders/${o.id}` } });
    if (['SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUND_COMPLETED'].includes(status)) this.mailer.deliver(o.user.email, templates.orderStatus({ name: o.user.name, orderNumber: o.orderNumber, status: ORDER_STATUS_LABEL[status] }));
    return o;
  }

  /** Cancels an order, returning stock and (for paid orders) starting a refund. */
  async cancel(orderId: string, reason: string, actor: string) {
    const o = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, payments: true } });
    if (!CANCELLABLE.includes(o.status)) throw new BadRequestException('This order can no longer be cancelled');
    const captured = o.payments.find((p) => p.status === 'CAPTURED');
    const committed = o.paymentMethod === 'COD' || !!captured || o.payments.every((p) => p.provider === 'GIFT_CARD');
    await this.prisma.$transaction(async (tx) => {
      const claim = await tx.order.updateMany({ where: { id: o.id, status: { in: CANCELLABLE } }, data: { status: 'CANCELLED', cancelReason: reason } });
      if (claim.count !== 1) throw new ConflictException('Order status changed. Refresh and try again.');
      for (const it of o.items) {
        if (committed) await tx.$executeRaw`UPDATE "Inventory" SET quantity = quantity + ${it.quantity} WHERE "variantId" = ${it.variantId}`;
        else await tx.$executeRaw`UPDATE "Inventory" SET reserved = GREATEST(0, reserved - ${it.quantity}) WHERE "variantId" = ${it.variantId}`;
      }
      await tx.orderItem.updateMany({ where: { orderId: o.id }, data: { status: 'CANCELLED' } });
      await tx.orderEvent.create({ data: { orderId: o.id, status: 'CANCELLED', note: reason } });
      if (o.couponCode) {
        const red = await tx.couponRedemption.findUnique({ where: { orderId: o.id } });
        if (red) { await tx.couponRedemption.delete({ where: { id: red.id } }); await tx.coupon.update({ where: { id: red.couponId }, data: { usedCount: { decrement: 1 } } }); }
      }
      if (o.giftCardAmount > 0) {
        const gc = await tx.giftCard.findFirst({ where: { ownerId: o.userId } });
        if (gc) await tx.giftCard.update({ where: { id: gc.id }, data: { balance: { increment: o.giftCardAmount } } });
      }
      if (captured) await tx.refund.create({ data: { orderId: o.id, amount: captured.amount, reason: 'Order cancelled' } });
      for (const p of o.payments.filter((x) => x.status === 'CREATED')) await tx.payment.update({ where: { id: p.id }, data: { status: 'FAILED', failureReason: 'Order cancelled' } });
    });
    await this.prisma.notification.create({ data: { userId: o.userId, type: 'ORDER', title: 'Order cancelled', body: `Order ${o.orderNumber} was cancelled.${captured ? ' Your refund has been initiated.' : ''}`, href: `/account/orders/${o.id}` } });
    await this.audit.log(actor, 'ORDER_CANCELLED', 'Order', o.id, { reason });
  }

  async completeRefunds(orderId: string) {
    const o = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { refunds: true } });
    const pending = o.refunds.filter((r) => r.status === 'INITIATED');
    if (!pending.length) return;
    await this.prisma.refund.updateMany({ where: { id: { in: pending.map((r) => r.id) } }, data: { status: 'COMPLETED' } });
    await this.prisma.payment.updateMany({ where: { orderId, status: 'CAPTURED' }, data: { status: 'REFUNDED' } });
    if (o.status !== 'CANCELLED') await this.setStatus(orderId, 'REFUND_COMPLETED', 'Refund credited to the original payment method (simulated)');
    else {
      await this.prisma.orderEvent.create({ data: { orderId, status: 'REFUND_COMPLETED', note: 'Refund credited (simulated)' } });
      await this.prisma.notification.create({ data: { userId: o.userId, type: 'ORDER', title: 'Refund completed', body: `Refund of ${formatINR(pending.reduce((s, r) => s + r.amount, 0))} for ${o.orderNumber} is complete.`, href: `/account/orders/${o.id}` } });
    }
  }

  /** Approves a return/replacement request (admin or the seller of the items). */
  async approveReturn(orderId: string, actor: string) {
    const o = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    if (o.status !== 'RETURN_REQUESTED') throw new BadRequestException('No pending return on this order');
    const reqItems = o.items.filter((i) => i.status === 'RETURN_REQUESTED');
    const replacement = reqItems.every((i) => i.returnType === 'REPLACEMENT');
    if (replacement) {
      await this.setStatus(orderId, 'SHIPPED', 'Replacement shipped (simulated)');
    } else {
      const amount = reqItems.reduce((s, i) => s + i.price * i.quantity, 0);
      await this.prisma.$transaction([
        ...reqItems.map((i) => this.prisma.$executeRaw`UPDATE "Inventory" SET quantity = quantity + ${i.quantity} WHERE "variantId" = ${i.variantId}`),
        this.prisma.refund.create({ data: { orderId, amount, reason: reqItems[0]?.returnReason ?? 'Return' } }),
      ]);
      await this.setStatus(orderId, 'RETURNED', 'Item picked up');
      await this.setStatus(orderId, 'REFUND_INITIATED', `Refund of ${formatINR(amount)} initiated`);
    }
    await this.audit.log(actor, 'RETURN_APPROVED', 'Order', orderId);
  }

  invoice(o: Prisma.OrderGetPayload<{ include: { items: { include: { seller: true } } } }>) {
    const a = o.shippingAddress as Record<string, string>;
    const t: Array<{ x: number; y: number; text: string; size?: number; bold?: boolean }> = [];
    const lines = [];
    t.push({ x: 40, y: 50, text: 'Tax Invoice (DEMO - not a valid tax document)', size: 16, bold: true });
    t.push({ x: 40, y: 72, text: 'Kartzy Demo Marketplace - independent demonstration project. No GST is charged or collected.', size: 8 });
    t.push({ x: 40, y: 100, text: `Order ID: ${o.orderNumber}`, bold: true });
    t.push({ x: 40, y: 115, text: `Order date: ${o.placedAt.toLocaleDateString('en-IN')}` });
    t.push({ x: 40, y: 130, text: `Payment: ${o.paymentMethod.replace('_', ' ')}` });
    t.push({ x: 320, y: 100, text: 'Ship to', bold: true });
    [a.name, a.line1, `${a.locality}, ${a.city}`, `${a.state} - ${a.pincode}`, `Phone: ${a.phone}`].forEach((l, i) => t.push({ x: 320, y: 115 + i * 13, text: l }));
    let y = 200;
    lines.push({ x1: 40, y1: y - 14, x2: 555, y2: y - 14 });
    ['Item', 'Seller', 'Qty', 'Price', 'Total'].forEach((h, i) => t.push({ x: [40, 300, 420, 455, 505][i], y, text: h, bold: true }));
    lines.push({ x1: 40, y1: y + 6, x2: 555, y2: y + 6 });
    y += 22;
    for (const it of o.items) {
      t.push({ x: 40, y, text: it.title.slice(0, 48), size: 9 });
      t.push({ x: 40, y: y + 11, text: it.variantName.slice(0, 48), size: 7 });
      t.push({ x: 300, y, text: it.seller.displayName.slice(0, 22), size: 9 });
      t.push({ x: 420, y, text: String(it.quantity), size: 9 });
      t.push({ x: 455, y, text: formatINR(it.price), size: 9 });
      t.push({ x: 505, y, text: formatINR(it.price * it.quantity), size: 9 });
      y += 28;
    }
    lines.push({ x1: 40, y1: y - 8, x2: 555, y2: y - 8 });
    const rows: Array<[string, number]> = [['Items (MRP)', o.itemsMrp], ['Discount', -o.discount], ['Coupon', -o.couponDiscount], ['Delivery', o.deliveryFee], ['Platform fee', o.platformFee], ['Gift card', -o.giftCardAmount]];
    for (const [k, v] of rows) { if (!v && k !== 'Delivery') continue; y += 14; t.push({ x: 380, y, text: k }); t.push({ x: 505, y, text: (v < 0 ? '-' : '') + formatINR(Math.abs(v)) }); }
    y += 20; t.push({ x: 380, y, text: 'Grand total', bold: true, size: 11 }); t.push({ x: 505, y, text: formatINR(o.total), bold: true, size: 11 });
    t.push({ x: 40, y: 800, text: 'This is a computer generated demo invoice for an independent demonstration project.', size: 7 });
    return buildPdf(t, lines);
  }
}

@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(private orders: OrdersService, private prisma: PrismaService, private cart: CartService) {}

  private async mine(u: AuthUser, id: string) {
    const o = await this.prisma.order.findFirst({ where: { id, userId: u.id } });
    if (!o) throw new NotFoundException('Order not found');
    return o;
  }

  @Post() @ApiHeader({ name: 'Idempotency-Key', required: true })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateOrderDto, @Headers('idempotency-key') key: string) { return this.orders.create(u, dto, key); }

  @Get()
  async list(@CurrentUser() u: AuthUser, @Query('page') page?: string, @Query('status') status?: string, @Query('q') q?: string) {
    const pg = int(page, 1, 1, 200);
    const where: Prisma.OrderWhereInput = { userId: u.id, ...(status ? { status: status as OrderStatus } : {}), ...(q ? { items: { some: { title: { contains: q, mode: 'insensitive' } } } } : {}) };
    const [total, rows] = await Promise.all([this.prisma.order.count({ where }), this.prisma.order.findMany({ where, orderBy: { placedAt: 'desc' }, skip: (pg - 1) * 10, take: 10, include: { items: true, events: { orderBy: { createdAt: 'desc' }, take: 1 } } })]);
    return { total, page: pg, pages: Math.ceil(total / 10), items: rows };
  }

  @Get(':id')
  async get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.mine(u, id);
    const o = await this.prisma.order.findUniqueOrThrow({ where: { id }, include: { items: { include: { seller: { select: { displayName: true } } } }, events: { orderBy: { createdAt: 'asc' } }, payments: { select: { id: true, provider: true, method: true, amount: true, status: true, createdAt: true, failureReason: true } }, shipments: true, refunds: true, tickets: true } });
    const products = await this.prisma.product.findMany({ where: { id: { in: o.items.map((i) => i.productId) } }, select: { id: true, slug: true, returnDays: true } });
    const deliveredAt = o.events.find((e) => e.status === 'DELIVERED')?.createdAt;
    return { ...o, items: o.items.map((i) => { const p = products.find((x) => x.id === i.productId); const ret = p && deliveredAt ? new Date(deliveredAt.getTime() + p.returnDays * 86_400_000) : null; return { ...i, slug: p?.slug, returnWindowEndsAt: ret, canReturn: !!ret && ret > new Date() && i.status === 'DELIVERED' && (p?.returnDays ?? 0) > 0 }; }),
      canCancel: CANCELLABLE.includes(o.status), needsPayment: o.status === 'PLACED' && PREPAID.includes(o.paymentMethod) && !o.payments.some((p) => p.status === 'CAPTURED') };
  }

  @Post(':id/cancel')
  async cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: CancelDto) {
    await this.mine(u, id);
    await this.orders.cancel(id, dto.reason || 'Cancelled by customer', u.id);
    return { ok: true };
  }

  @Post(':id/return')
  async ret(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ReturnDto) {
    const o = await this.mine(u, id);
    const detail = await this.get(u, id);
    const ok = detail.items.filter((i) => dto.itemIds.includes(i.id) && i.canReturn);
    if (!ok.length) throw new BadRequestException('Selected items are not eligible for return');
    await this.prisma.orderItem.updateMany({ where: { id: { in: ok.map((i) => i.id) } }, data: { status: 'RETURN_REQUESTED', returnReason: dto.reason, returnType: dto.type } });
    await this.orders.setStatus(o.id, 'RETURN_REQUESTED', `${dto.type === 'REPLACEMENT' ? 'Replacement' : 'Return'} requested: ${dto.reason}`);
    return { ok: true };
  }

  @Post(':id/pay')
  async retryPay(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const o = await this.mine(u, id);
    if (o.status !== 'PLACED' || !PREPAID.includes(o.paymentMethod)) throw new BadRequestException('This order does not need payment');
    const paid = await this.prisma.payment.count({ where: { orderId: id, status: 'CAPTURED' } });
    if (paid) throw new ConflictException('Order already paid');
    return this.orders.createPayment(id, o.paymentMethod, o.total - o.giftCardAmount);
  }

  @Post(':id/buy-again')
  async again(@CurrentUser() u: AuthUser, @Param('id') id: string, @Req() req: Request) {
    await this.mine(u, id);
    const items = await this.prisma.orderItem.findMany({ where: { orderId: id } });
    const c = (await this.cart.resolve(u, req, null, true))!;
    const failed: string[] = [];
    for (const it of items) { try { await this.cart.add(c.id, it.variantId, it.quantity); } catch { failed.push(it.title); } }
    return { ok: true, failed };
  }

  @Get(':id/invoice')
  async invoice(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    await this.mine(u, id);
    const o = await this.prisma.order.findUniqueOrThrow({ where: { id }, include: { items: { include: { seller: true } } } });
    const pdf = this.orders.invoice(o);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${o.orderNumber}.pdf"`);
    res.end(pdf);
  }
}

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  private log = new Logger('Payments');
  constructor(private orders: OrdersService, private prisma: PrismaService) {}

  @Get('config')
  @Public()
  config() { return { provider: razorpayOn() ? 'RAZORPAY' : 'SANDBOX', keyId: process.env.RAZORPAY_KEY_ID || null }; }

  @Get(':id')
  async get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const p = await this.prisma.payment.findUnique({ where: { id }, include: { order: { select: { userId: true, orderNumber: true, id: true, total: true, status: true } } } });
    if (!p || p.order.userId !== u.id) throw new NotFoundException('Payment not found');
    return { id: p.id, provider: p.provider, method: p.method, amount: p.amount, status: p.status, providerOrderId: p.providerOrderId, order: { id: p.order.id, orderNumber: p.order.orderNumber, status: p.order.status } };
  }

  /**
   * SIMULATED GATEWAY. Stands in for the hosted payment page of a real provider in development:
   * it never receives card numbers, returns a provider payment id plus an HMAC signature
   * exactly like Razorpay Checkout does, and sends a signed webhook to our webhook endpoint.
   */
  @Post(':id/sandbox/authorize')
  async sandboxAuthorize(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: SandboxPayDto) {
    if (razorpayOn()) throw new ForbiddenException('Sandbox gateway is disabled when Razorpay is configured');
    const p = await this.prisma.payment.findUnique({ where: { id }, include: { order: true } });
    if (!p || p.order.userId !== u.id || p.provider !== 'SANDBOX') throw new NotFoundException('Payment not found');
    if (p.status === 'CAPTURED') throw new ConflictException('Already paid');
    const providerPaymentId = `pay_sbx_${randomBytes(9).toString('hex')}`;
    const event = dto.outcome === 'success'
      ? { event: 'payment.captured', payload: { payment_id: id, provider_order_id: p.providerOrderId, provider_payment_id: providerPaymentId, amount: p.amount } }
      : { event: 'payment.failed', payload: { payment_id: id, provider_order_id: p.providerOrderId, reason: 'Payment declined by bank (sandbox)' } };
    // deliver the webhook asynchronously, like a real gateway
    setTimeout(() => {
      const body = JSON.stringify(event);
      fetch(`http://127.0.0.1:${process.env.API_PORT || 4000}/api/payments/webhook/sandbox`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-sandbox-signature': hmac(sandboxSecret(), body) }, body })
        .catch((e) => this.log.warn(`sandbox webhook delivery failed: ${e.message}`));
    }, 1500);
    if (dto.outcome === 'failure') return { ok: false, error: 'Payment declined by bank (sandbox)' };
    return { ok: true, providerOrderId: p.providerOrderId, providerPaymentId, signature: hmac(sandboxSecret(), `${p.providerOrderId}|${providerPaymentId}`) };
  }

  /** Client-side confirmation: verifies the gateway signature before capturing. */
  @Post('verify')
  async verify(@CurrentUser() u: AuthUser, @Body() dto: VerifyDto) {
    const p = await this.prisma.payment.findUnique({ where: { id: dto.paymentId }, include: { order: true } });
    if (!p || p.order.userId !== u.id) throw new NotFoundException('Payment not found');
    if (p.providerOrderId !== dto.providerOrderId) throw new BadRequestException('Payment does not match order');
    const secret = p.provider === 'RAZORPAY' ? process.env.RAZORPAY_KEY_SECRET! : sandboxSecret();
    const expected = hmac(secret, `${dto.providerOrderId}|${dto.providerPaymentId}`);
    if (!safeEqual(expected, dto.signature)) {
      await this.orders.fail(p.id, 'Signature verification failed');
      throw new BadRequestException('Payment verification failed');
    }
    return this.orders.capture(p.id, dto.providerPaymentId, dto.signature, 'verified signature');
  }

  @Post('fail')
  async markFailed(@CurrentUser() u: AuthUser, @Body('paymentId') paymentId: string, @Body('reason') reason?: string) {
    const p = await this.prisma.payment.findUnique({ where: { id: String(paymentId) }, include: { order: true } });
    if (!p || p.order.userId !== u.id) throw new NotFoundException('Payment not found');
    await this.orders.fail(p.id, String(reason || 'Cancelled by user').slice(0, 120));
    return { ok: true };
  }

  @Public() @Post('webhook/sandbox')
  async sandboxWebhook(@Req() req: RawBodyRequest<Request>, @Headers('x-sandbox-signature') sig: string) {
    const raw = req.rawBody ?? Buffer.from('');
    if (!sig || !safeEqual(hmac(sandboxSecret(), raw), sig)) throw new BadRequestException('Invalid signature');
    const evt = JSON.parse(raw.toString()) as { event: string; payload: { payment_id: string; provider_payment_id?: string; reason?: string } };
    if (evt.event === 'payment.captured') await this.orders.capture(evt.payload.payment_id, evt.payload.provider_payment_id!, null, 'webhook').catch((e) => this.log.warn(e.message));
    if (evt.event === 'payment.failed') await this.orders.fail(evt.payload.payment_id, evt.payload.reason ?? 'failed');
    return { ok: true };
  }

  @Public() @Post('webhook/razorpay')
  async razorpayWebhook(@Req() req: RawBodyRequest<Request>, @Headers('x-razorpay-signature') sig: string) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const raw = req.rawBody ?? Buffer.from('');
    if (!secret || !sig || !safeEqual(hmac(secret, raw), sig)) throw new BadRequestException('Invalid signature');
    const evt = JSON.parse(raw.toString()) as { event: string; payload: { payment: { entity: { id: string; order_id: string; error_description?: string } } } };
    const ent = evt.payload?.payment?.entity;
    if (!ent) return { ok: true };
    const p = await this.prisma.payment.findUnique({ where: { providerOrderId: ent.order_id } });
    if (!p) return { ok: true };
    if (evt.event === 'payment.captured') await this.orders.capture(p.id, ent.id, null, 'razorpay webhook').catch((e) => this.log.warn(e.message));
    if (evt.event === 'payment.failed') await this.orders.fail(p.id, ent.error_description ?? 'failed');
    return { ok: true };
  }
}

/**
 * Simulated logistics for development: moves recent orders through the lifecycle,
 * releases stock held by unpaid orders and completes refunds.
 */
@Injectable()
export class ShippingSimulator implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private log = new Logger('ShippingSimulator');
  constructor(private prisma: PrismaService, private orders: OrdersService) {}
  onApplicationBootstrap() {
    if (process.env.SIMULATE_SHIPPING === 'false' || process.env.JEST_WORKER_ID) return;
    this.timer = setInterval(() => this.tick().catch((e) => this.log.warn(e.message)), 20_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async tick() {
    const step = Number(process.env.SIM_STEP_SECONDS || 90) * 1000;
    const since = new Date(Date.now() - 3 * 86_400_000);
    const unpaid = await this.prisma.order.findMany({ where: { status: 'PLACED', paymentMethod: { in: PREPAID }, placedAt: { lt: new Date(Date.now() - 30 * 60_000), gt: since } } });
    for (const o of unpaid) await this.orders.cancel(o.id, 'Payment not completed in 30 minutes', 'system').catch(() => undefined);
    const next: Partial<Record<OrderStatus, OrderStatus>> = { PAYMENT_CONFIRMED: 'PROCESSING', PROCESSING: 'PACKED', PACKED: 'SHIPPED', SHIPPED: 'OUT_FOR_DELIVERY', OUT_FOR_DELIVERY: 'DELIVERED', REFUND_INITIATED: 'REFUND_COMPLETED' };
    const active = await this.prisma.order.findMany({ where: { placedAt: { gt: since }, OR: [{ status: { in: Object.keys(next) as OrderStatus[] } }, { status: 'PLACED', paymentMethod: 'COD' }, { status: 'CANCELLED', refunds: { some: { status: 'INITIATED' } } }] }, include: { events: { orderBy: { createdAt: 'desc' }, take: 1 } } });
    for (const o of active) {
      const last = o.events[0]?.createdAt ?? o.placedAt;
      if (Date.now() - last.getTime() < step) continue;
      if (o.status === 'CANCELLED' || o.status === 'REFUND_INITIATED') { await this.orders.completeRefunds(o.id); continue; }
      const to = o.status === 'PLACED' ? 'PROCESSING' : next[o.status]!;
      const addr = o.shippingAddress as Record<string, string>;
      if (to === 'SHIPPED') await this.prisma.shipment.create({ data: { orderId: o.id, trackingId: `KZL${Math.floor(Math.random() * 9e8 + 1e8)}`, status: 'IN_TRANSIT', expectedAt: new Date(Date.now() + 2 * 86_400_000) } });
      if (to === 'DELIVERED') {
        await this.prisma.shipment.updateMany({ where: { orderId: o.id }, data: { status: 'DELIVERED', deliveredAt: new Date() } });
        await this.prisma.payment.updateMany({ where: { orderId: o.id, provider: 'COD', status: 'CREATED' }, data: { status: 'CAPTURED', providerPaymentId: `cod_${o.id}` } });
      }
      const notes: Partial<Record<OrderStatus, string>> = { PROCESSING: 'Seller has processed your order', PACKED: 'Your item has been packed', SHIPPED: 'Shipped via Kartzy Logistics (simulated)', OUT_FOR_DELIVERY: 'Your item is out for delivery', DELIVERED: 'Your item has been delivered' };
      await this.orders.setStatus(o.id, to, notes[to], ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(to) ? addr.city : undefined);
    }
  }
}

@Module({ imports: [CartModule], controllers: [OrdersController, PaymentsController], providers: [OrdersService, ShippingSimulator], exports: [OrdersService] })
export class OrdersModule {}
