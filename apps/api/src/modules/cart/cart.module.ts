import { BadRequestException, Body, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Put, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { randomBytes } from 'crypto';
import type { Request, Response } from 'express';
import { computeTotals, couponDiscount } from '@kartzy/shared';
import { AuthUser, CurrentUser, GUEST_COOKIE, OptionalAuth, PrismaService } from '../../common/core';

export const MAX_QTY = 10;

// ───────────────────────── Pricing (flash sales) ─────────────────────────
@Injectable()
export class PricingService {
  constructor(private prisma: PrismaService) {}
  /** productId -> flash-sale reduction in rupees for currently active sales. */
  async flashDeltas(productIds: string[]): Promise<Map<string, { delta: number; endsAt: Date }>> {
    if (!productIds.length) return new Map();
    const now = new Date();
    const items = await this.prisma.flashSaleItem.findMany({
      where: { productId: { in: productIds }, flashSale: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } } },
      include: { product: { select: { price: true } }, flashSale: { select: { endsAt: true } } },
    });
    return new Map(items.map((i) => [i.productId, { delta: Math.max(0, i.product.price - i.salePrice), endsAt: i.flashSale.endsAt }]));
  }
  apply(price: number, delta?: number) { return delta ? Math.max(1, price - delta) : price; }
}

// ───────────────────────── Delivery / PIN codes ─────────────────────────
@Injectable()
export class DeliveryService {
  constructor(private prisma: PrismaService) {}
  async check(pincode: string, productDays = 4, cod = true) {
    if (!/^[1-9]\d{5}$/.test(pincode)) return { serviceable: false, message: 'Not a valid pincode' };
    const known = await this.prisma.serviceablePincode.findUnique({ where: { pincode } });
    // Unknown but valid PIN codes are treated as serviceable with longer delivery, except
    // the 9xxxxx range (Army Postal Service) which this demo does not deliver to.
    if (!known && pincode.startsWith('9')) return { serviceable: false, message: 'Currently out of stock for this area' };
    const days = Math.max(productDays, known?.deliveryDays ?? 6);
    const eta = new Date(Date.now() + days * 86_400_000);
    return { serviceable: true, pincode, city: known?.city ?? null, state: known?.state ?? null, days, eta: eta.toISOString(), codAvailable: cod && (known?.codAvailable ?? true) };
  }
}

// ───────────────────────── Cart ─────────────────────────
class AddItemDto { @IsString() @MaxLength(40) variantId: string; @IsOptional() @IsInt() @Min(1) @Max(MAX_QTY) quantity?: number }
class UpdateItemDto { @IsOptional() @IsInt() @Min(1) @Max(MAX_QTY) quantity?: number; @IsOptional() @IsBoolean() savedForLater?: boolean }
class CouponDto { @IsString() @MaxLength(30) code: string }
class AddressDto { @IsString() @MaxLength(40) addressId: string }

const cartInclude = {
  items: {
    orderBy: { createdAt: 'asc' as const },
    include: { variant: { include: { inventory: true, product: { select: { id: true, slug: true, title: true, status: true, sellerId: true, deliveryDays: true, codAvailable: true, returnDays: true, isAssured: true, brand: { select: { name: true } }, seller: { select: { displayName: true } }, images: { take: 1, orderBy: { position: 'asc' as const } } } } } } },
  },
};

@Injectable()
export class CartService {
  constructor(private prisma: PrismaService, private pricing: PricingService, private delivery: DeliveryService) {}

  async resolve(user: AuthUser | undefined, req: Request, res: Response | null, create: boolean) {
    if (user) {
      return this.prisma.cart.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
    }
    const token = req.cookies?.[GUEST_COOKIE] as string | undefined;
    if (token) {
      const c = await this.prisma.cart.findUnique({ where: { guestToken: token } });
      if (c) return c;
    }
    if (!create || !res) return null;
    const guestToken = randomBytes(24).toString('base64url');
    res.cookie(GUEST_COOKIE, guestToken, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', path: '/', maxAge: 30 * 86_400_000 });
    return this.prisma.cart.create({ data: { guestToken } });
  }

  async validateCoupon(code: string, userId: string | null, itemsTotal: number) {
    const c = await this.prisma.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });
    const now = new Date();
    if (!c || !c.isActive) return { ok: false as const, reason: 'Invalid coupon code' };
    if (c.startsAt > now || c.endsAt < now) return { ok: false as const, reason: 'This coupon has expired' };
    if (c.usageLimit != null && c.usedCount >= c.usageLimit) return { ok: false as const, reason: 'This coupon is no longer available' };
    if (itemsTotal < c.minOrder) return { ok: false as const, reason: `Add items worth ₹${(c.minOrder - itemsTotal).toLocaleString('en-IN')} more to use this coupon` };
    if (userId) {
      const used = await this.prisma.couponRedemption.count({ where: { couponId: c.id, userId } });
      if (used >= c.perUser) return { ok: false as const, reason: 'You have already used this coupon' };
    }
    return { ok: true as const, coupon: c, discount: couponDiscount(c, itemsTotal) };
  }

  /** Full cart view with server-computed totals. This is the only source of prices for checkout. */
  async view(cartId: string | null, userId: string | null) {
    if (!cartId) return this.empty();
    const cart = await this.prisma.cart.findUnique({ where: { id: cartId }, include: cartInclude });
    if (!cart) return this.empty();
    const deltas = await this.pricing.flashDeltas(cart.items.map((i) => i.variant.productId));
    const address = cart.addressId && userId ? await this.prisma.address.findFirst({ where: { id: cart.addressId, userId } }) : userId ? await this.prisma.address.findFirst({ where: { userId, isDefault: true } }) : null;
    const items = await Promise.all(cart.items.map(async (i) => {
      const v = i.variant; const p = v.product;
      const available = Math.max(0, (v.inventory?.quantity ?? 0) - (v.inventory?.reserved ?? 0));
      const price = this.pricing.apply(v.price, deltas.get(p.id)?.delta);
      const eta = address ? await this.delivery.check(address.pincode, p.deliveryDays, p.codAvailable) : null;
      return {
        id: i.id, quantity: i.quantity, savedForLater: i.savedForLater, variantId: v.id, variantName: v.name, sku: v.sku,
        productId: p.id, slug: p.slug, title: p.title, brand: p.brand.name, seller: p.seller.displayName, image: p.images[0]?.url ?? v.imageUrl,
        mrp: v.mrp, price, isAssured: p.isAssured, available, inStock: available > 0 && p.status === 'ACTIVE',
        maxQuantity: Math.min(MAX_QTY, available), quantityExceedsStock: i.quantity > available, returnDays: p.returnDays,
        delivery: eta && 'eta' in eta ? { eta: eta.eta, days: eta.days } : null,
      };
    }));
    const active = items.filter((i) => !i.savedForLater && i.inStock && !i.quantityExceedsStock);
    let coupon: { code: string; description: string; discount: number } | null = null;
    let couponError: string | null = null;
    const base = computeTotals(active.map((i) => ({ mrp: i.mrp, price: i.price, quantity: i.quantity })));
    if (cart.couponCode) {
      const r = await this.validateCoupon(cart.couponCode, userId, base.itemsTotal);
      if (r.ok) coupon = { code: r.coupon.code, description: r.coupon.description, discount: r.discount };
      else couponError = r.reason;
    }
    const totals = computeTotals(active.map((i) => ({ mrp: i.mrp, price: i.price, quantity: i.quantity })), coupon ? { type: 'FLAT', value: coupon.discount, minOrder: 0 } : null);
    return {
      id: cart.id, items: items.filter((i) => !i.savedForLater), savedForLater: items.filter((i) => i.savedForLater),
      coupon, couponCode: cart.couponCode, couponError, totals, addressId: address?.id ?? null, address,
      canCheckout: active.length > 0 && items.filter((i) => !i.savedForLater).every((i) => i.inStock && !i.quantityExceedsStock),
      count: items.filter((i) => !i.savedForLater).reduce((s, i) => s + i.quantity, 0),
    };
  }

  empty() {
    return { id: null, items: [], savedForLater: [], coupon: null, couponCode: null, couponError: null, totals: computeTotals([]), addressId: null, address: null, canCheckout: false, count: 0 };
  }

  async add(cartId: string, variantId: string, qty: number) {
    const v = await this.prisma.productVariant.findUnique({ where: { id: variantId }, include: { inventory: true, product: { select: { status: true } } } });
    if (!v || v.product.status !== 'ACTIVE') throw new NotFoundException('Product not available');
    const available = (v.inventory?.quantity ?? 0) - (v.inventory?.reserved ?? 0);
    if (available <= 0) throw new BadRequestException('This item is currently out of stock');
    const existing = await this.prisma.cartItem.findUnique({ where: { cartId_variantId: { cartId, variantId } } });
    const next = Math.min(MAX_QTY, available, (existing && !existing.savedForLater ? existing.quantity : 0) + qty);
    await this.prisma.cartItem.upsert({ where: { cartId_variantId: { cartId, variantId } }, create: { cartId, variantId, quantity: next }, update: { quantity: next, savedForLater: false } });
  }

  async mergeGuest(userId: string, guestToken: string) {
    const guest = await this.prisma.cart.findUnique({ where: { guestToken }, include: { items: true } });
    if (!guest) return;
    const cart = await this.prisma.cart.upsert({ where: { userId }, create: { userId }, update: {} });
    for (const it of guest.items) {
      const ex = await this.prisma.cartItem.findUnique({ where: { cartId_variantId: { cartId: cart.id, variantId: it.variantId } } });
      const quantity = Math.min(MAX_QTY, (ex?.quantity ?? 0) + it.quantity);
      await this.prisma.cartItem.upsert({ where: { cartId_variantId: { cartId: cart.id, variantId: it.variantId } }, create: { cartId: cart.id, variantId: it.variantId, quantity, savedForLater: it.savedForLater }, update: { quantity } });
    }
    if (guest.couponCode && !cart.couponCode) await this.prisma.cart.update({ where: { id: cart.id }, data: { couponCode: guest.couponCode } });
    await this.prisma.cart.delete({ where: { id: guest.id } });
  }
}

@ApiTags('cart')
@Controller('cart')
export class CartController {
  constructor(private cart: CartService, private prisma: PrismaService) {}

  private async own(user: AuthUser | undefined, req: Request, res: Response | null, create = true) {
    const c = await this.cart.resolve(user, req, res, create);
    if (!c && create) throw new BadRequestException('Cart unavailable');
    return c;
  }
  private async item(cartId: string, itemId: string) {
    const it = await this.prisma.cartItem.findFirst({ where: { id: itemId, cartId } });
    if (!it) throw new NotFoundException('Item not in cart');
    return it;
  }

  @OptionalAuth() @Get()
  async get(@CurrentUser() u: AuthUser | undefined, @Req() req: Request) {
    const c = await this.cart.resolve(u, req, null, false);
    return this.cart.view(c?.id ?? null, u?.id ?? null);
  }

  @OptionalAuth() @Post('items')
  async add(@CurrentUser() u: AuthUser | undefined, @Body() dto: AddItemDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const c = (await this.own(u, req, res))!;
    await this.cart.add(c.id, dto.variantId, dto.quantity ?? 1);
    return this.cart.view(c.id, u?.id ?? null);
  }

  @OptionalAuth() @Patch('items/:id')
  async update(@CurrentUser() u: AuthUser | undefined, @Param('id') id: string, @Body() dto: UpdateItemDto, @Req() req: Request) {
    const c = (await this.own(u, req, null, false));
    if (!c) throw new NotFoundException('Cart not found');
    const it = await this.item(c.id, id);
    if (dto.quantity != null) {
      const inv = await this.prisma.inventory.findUnique({ where: { variantId: it.variantId } });
      const available = (inv?.quantity ?? 0) - (inv?.reserved ?? 0);
      if (dto.quantity > available) throw new BadRequestException(`Only ${Math.max(0, available)} left in stock`);
    }
    await this.prisma.cartItem.update({ where: { id }, data: { quantity: dto.quantity, savedForLater: dto.savedForLater } });
    return this.cart.view(c.id, u?.id ?? null);
  }

  @OptionalAuth() @Delete('items/:id')
  async remove(@CurrentUser() u: AuthUser | undefined, @Param('id') id: string, @Req() req: Request) {
    const c = await this.own(u, req, null, false);
    if (!c) throw new NotFoundException('Cart not found');
    await this.item(c.id, id);
    await this.prisma.cartItem.delete({ where: { id } });
    return this.cart.view(c.id, u?.id ?? null);
  }

  @Post('items/:id/move-to-wishlist')
  async toWishlist(@CurrentUser() u: AuthUser, @Param('id') id: string, @Req() req: Request) {
    const c = (await this.own(u, req, null))!;
    const it = await this.item(c.id, id);
    const v = await this.prisma.productVariant.findUniqueOrThrow({ where: { id: it.variantId } });
    const wl = await this.prisma.wishlist.upsert({ where: { userId: u.id }, create: { userId: u.id }, update: {} });
    await this.prisma.$transaction([
      this.prisma.wishlistItem.upsert({ where: { wishlistId_productId: { wishlistId: wl.id, productId: v.productId } }, create: { wishlistId: wl.id, productId: v.productId }, update: {} }),
      this.prisma.cartItem.delete({ where: { id } }),
    ]);
    return this.cart.view(c.id, u.id);
  }

  @OptionalAuth() @Post('coupon')
  async coupon(@CurrentUser() u: AuthUser | undefined, @Body() dto: CouponDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const c = (await this.own(u, req, res))!;
    const view = await this.cart.view(c.id, u?.id ?? null);
    const r = await this.cart.validateCoupon(dto.code, u?.id ?? null, view.totals.itemsTotal);
    if (!r.ok) throw new BadRequestException(r.reason);
    await this.prisma.cart.update({ where: { id: c.id }, data: { couponCode: r.coupon.code } });
    return this.cart.view(c.id, u?.id ?? null);
  }

  @OptionalAuth() @Delete('coupon')
  async removeCoupon(@CurrentUser() u: AuthUser | undefined, @Req() req: Request) {
    const c = await this.own(u, req, null, false);
    if (c) await this.prisma.cart.update({ where: { id: c.id }, data: { couponCode: null } });
    return this.cart.view(c?.id ?? null, u?.id ?? null);
  }

  @Get('coupons')
  async available(@CurrentUser() _u: AuthUser) {
    const now = new Date();
    const list = await this.prisma.coupon.findMany({ where: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } }, orderBy: { minOrder: 'asc' } });
    return list.map((c) => ({ code: c.code, description: c.description, minOrder: c.minOrder, endsAt: c.endsAt }));
  }

  @Put('address')
  async address(@CurrentUser() u: AuthUser, @Body() dto: AddressDto, @Req() req: Request) {
    const a = await this.prisma.address.findFirst({ where: { id: dto.addressId, userId: u.id } });
    if (!a) throw new NotFoundException('Address not found');
    const c = (await this.own(u, req, null))!;
    await this.prisma.cart.update({ where: { id: c.id }, data: { addressId: a.id } });
    return this.cart.view(c.id, u.id);
  }
}

// ───────────────────────── Wishlist ─────────────────────────
@ApiTags('wishlist')
@Controller('wishlist')
export class WishlistController {
  constructor(private prisma: PrismaService, private pricing: PricingService) {}

  @Get()
  async list(@CurrentUser() u: AuthUser) {
    const wl = await this.prisma.wishlist.upsert({ where: { userId: u.id }, create: { userId: u.id }, update: {}, include: { items: { orderBy: { createdAt: 'desc' }, include: { product: { include: { images: { take: 1, orderBy: { position: 'asc' } }, brand: true, variants: { where: { isDefault: true }, include: { inventory: true } } } } } } } });
    const deltas = await this.pricing.flashDeltas(wl.items.map((i) => i.productId));
    return wl.items.map((i) => {
      const p = i.product; const v = p.variants[0];
      return { id: i.id, productId: p.id, slug: p.slug, title: p.title, brand: p.brand.name, image: p.images[0]?.url, mrp: p.mrp, price: this.pricing.apply(p.price, deltas.get(p.id)?.delta), discountPct: p.discountPct, ratingAvg: p.ratingAvg, ratingCount: p.ratingCount, isAssured: p.isAssured, defaultVariantId: v?.id, inStock: !!v?.inventory && v.inventory.quantity - v.inventory.reserved > 0, addedAt: i.createdAt };
    });
  }

  @Get('ids')
  async ids(@CurrentUser() u: AuthUser) {
    const items = await this.prisma.wishlistItem.findMany({ where: { wishlist: { userId: u.id } }, select: { productId: true } });
    return items.map((i) => i.productId);
  }

  @Post(':productId')
  async add(@CurrentUser() u: AuthUser, @Param('productId') productId: string) {
    const p = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!p) throw new NotFoundException('Product not found');
    const wl = await this.prisma.wishlist.upsert({ where: { userId: u.id }, create: { userId: u.id }, update: {} });
    await this.prisma.wishlistItem.upsert({ where: { wishlistId_productId: { wishlistId: wl.id, productId } }, create: { wishlistId: wl.id, productId }, update: {} });
    return { ok: true };
  }

  @Delete(':productId')
  async remove(@CurrentUser() u: AuthUser, @Param('productId') productId: string) {
    await this.prisma.wishlistItem.deleteMany({ where: { productId, wishlist: { userId: u.id } } });
    return { ok: true };
  }
}

@Module({ controllers: [CartController, WishlistController], providers: [CartService, PricingService, DeliveryService], exports: [CartService, PricingService, DeliveryService] })
export class CartModule {}
