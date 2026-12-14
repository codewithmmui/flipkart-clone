import { BadRequestException, Body, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Matches, MaxLength, Min } from 'class-validator';
import { Prisma } from '@kartzy/database';
import { formatINR } from '@kartzy/shared';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { mkdirSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import type { Response } from 'express';
import { AuditService, AuthUser, CurrentUser, PrismaService, int } from '../../common/core';
import { Mailer, templates } from '../../common/mailer';
import { CatalogModule, CatalogService, cardSelect } from '../catalog/catalog.module';

class ProfileDto {
  @IsOptional() @IsString() @Length(2, 60) name?: string;
  @IsOptional() @IsIn(['MALE', 'FEMALE', 'OTHER', null]) gender?: string | null;
  @IsOptional() @Matches(/^[6-9]\d{9}$/) phone?: string;
}
class PrefsDto { @IsObject() preferences: Record<string, unknown> }
class AddressDto {
  @IsString() @Length(2, 60) name: string;
  @Matches(/^[6-9]\d{9}$/, { message: 'Enter a valid 10-digit mobile number' }) phone: string;
  @Matches(/^[1-9]\d{5}$/, { message: 'Enter a valid 6-digit pincode' }) pincode: string;
  @IsString() @Length(2, 80) locality: string;
  @IsString() @Length(5, 200) line1: string;
  @IsString() @Length(2, 60) city: string;
  @IsString() @Length(2, 60) state: string;
  @IsOptional() @IsString() @MaxLength(80) landmark?: string;
  @IsOptional() @IsIn(['HOME', 'WORK']) type?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}
class TicketDto { @IsString() @Length(4, 120) subject: string; @IsString() @Length(10, 2000) message: string; @IsOptional() @IsString() @MaxLength(40) orderId?: string }
class AlertDto { @IsString() @MaxLength(40) productId: string; @IsIn(['PRICE_DROP', 'BACK_IN_STOCK']) kind: 'PRICE_DROP' | 'BACK_IN_STOCK'; @IsOptional() @IsInt() @Min(1) targetPrice?: number }
class GiftCardDto { @Matches(/^KZGC-[A-Z0-9-]{4,20}$/) code: string; @Matches(/^\d{6}$/) pin: string }
class DeleteDto { @IsString() @Length(6, 20) confirm: string }

const MAGIC: Array<[string, number[]]> = [['jpg', [0xff, 0xd8, 0xff]], ['png', [0x89, 0x50, 0x4e, 0x47]], ['webp', [0x52, 0x49, 0x46, 0x46]]];

/** Price-drop / back-in-stock notifications. Called after price or stock changes. */
@Injectable()
export class AlertsService {
  constructor(private prisma: PrismaService, private mailer: Mailer) {}
  async check(productId: string) {
    const p = await this.prisma.product.findUnique({ where: { id: productId }, include: { variants: { include: { inventory: true } } } });
    if (!p) return;
    const inStock = p.variants.some((v) => (v.inventory?.quantity ?? 0) - (v.inventory?.reserved ?? 0) > 0);
    const alerts = await this.prisma.stockAlert.findMany({ where: { productId, notifiedAt: null }, include: { user: true } });
    for (const a of alerts) {
      const fire = a.kind === 'BACK_IN_STOCK' ? inStock : a.targetPrice != null && p.price <= a.targetPrice;
      if (!fire) continue;
      await this.prisma.$transaction([
        this.prisma.notification.create({ data: { userId: a.userId, type: a.kind, title: a.kind === 'BACK_IN_STOCK' ? 'Back in stock' : 'Price dropped', body: `${p.title} ${a.kind === 'BACK_IN_STOCK' ? 'is back in stock' : `is now ${formatINR(p.price)}`}`, href: `/p/${p.slug}` } }),
        this.prisma.stockAlert.update({ where: { id: a.id }, data: { notifiedAt: new Date() } }),
      ]);
      if (a.kind === 'PRICE_DROP') this.mailer.deliver(a.user.email, templates.priceDrop({ name: a.user.name, title: p.title, price: formatINR(p.price), link: `${process.env.WEB_ORIGIN}/p/${p.slug}` }));
    }
  }
}

/** Validates an image by magic bytes and stores it under UPLOAD_DIR with a random name. */
export function storeImage(file: Express.Multer.File | undefined, sub: string): string {
  if (!file) throw new BadRequestException('No file uploaded');
  const max = Number(process.env.MAX_UPLOAD_MB || 5) * 1024 * 1024;
  if (file.size > max) throw new BadRequestException('File too large');
  const kind = MAGIC.find(([, sig]) => sig.every((b, i) => file.buffer[i] === b));
  if (!kind || (kind[0] === 'webp' && file.buffer.subarray(8, 12).toString() !== 'WEBP')) throw new BadRequestException('Only JPEG, PNG or WebP images are allowed');
  const dir = resolve(process.env.UPLOAD_DIR || './uploads', sub);
  mkdirSync(dir, { recursive: true });
  const name = `${randomBytes(16).toString('hex')}.${kind[0]}`;
  writeFileSync(join(dir, name), file.buffer, { mode: 0o644 });
  return `/uploads/${sub}/${name}`;
}

@ApiTags('account')
@Controller('me')
export class AccountController {
  constructor(private prisma: PrismaService, private catalog: CatalogService, private audit: AuditService) {}

  @Get()
  async profile(@CurrentUser() u: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id }, include: { role: true, seller: true, _count: { select: { orders: true } } } });
    return { id: user.id, name: user.name, email: user.email, phone: user.phone, gender: user.gender, emailVerified: !!user.emailVerifiedAt, rewardPoints: user.rewardPoints, role: user.role.name, preferences: user.preferences, orderCount: user._count.orders, createdAt: user.createdAt, seller: user.seller && { id: user.seller.id, status: user.seller.status, displayName: user.seller.displayName } };
  }

  @Patch()
  async update(@CurrentUser() u: AuthUser, @Body() dto: ProfileDto) {
    if (dto.phone) { const taken = await this.prisma.user.findFirst({ where: { phone: dto.phone, NOT: { id: u.id } } }); if (taken) throw new BadRequestException('Mobile number already in use'); }
    await this.prisma.user.update({ where: { id: u.id }, data: { name: dto.name, gender: dto.gender, phone: dto.phone } });
    return this.profile(u);
  }

  @Put('preferences')
  async prefs(@CurrentUser() u: AuthUser, @Body() dto: PrefsDto) {
    const allowed = ['theme', 'paymentPreference', 'emailNotifications', 'smsNotifications', 'language'];
    const clean = Object.fromEntries(Object.entries(dto.preferences).filter(([k, v]) => allowed.includes(k) && ['string', 'boolean'].includes(typeof v) && String(v).length < 40));
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    await this.prisma.user.update({ where: { id: u.id }, data: { preferences: { ...(user.preferences as object), ...clean } as Prisma.InputJsonValue } });
    return { ok: true };
  }

  @Delete()
  async remove(@CurrentUser() u: AuthUser, @Body() dto: DeleteDto, @Res({ passthrough: true }) res: Response) {
    if (dto.confirm !== 'DELETE') throw new BadRequestException('Type DELETE to confirm');
    const open = await this.prisma.order.count({ where: { userId: u.id, status: { in: ['PLACED', 'PAYMENT_CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'RETURN_REQUESTED', 'REFUND_INITIATED'] } } });
    if (open) throw new BadRequestException('You have orders in progress. Account can be deleted after they are completed.');
    // Anonymise rather than hard-delete so order/financial records stay consistent.
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: u.id }, data: { name: 'Deleted user', email: null, phone: null, passwordHash: null, googleId: null, isActive: false, deletedAt: new Date(), preferences: {} } }),
      this.prisma.session.updateMany({ where: { userId: u.id }, data: { revokedAt: new Date() } }),
      this.prisma.address.deleteMany({ where: { userId: u.id, orders: { none: {} } } }),
      this.prisma.searchHistory.deleteMany({ where: { userId: u.id } }),
      this.prisma.recentlyViewed.deleteMany({ where: { userId: u.id } }),
      this.prisma.stockAlert.deleteMany({ where: { userId: u.id } }),
    ]);
    await this.audit.log(u.id, 'ACCOUNT_DELETED', 'User', u.id);
    res.clearCookie('kz_at', { path: '/' }); res.clearCookie('kz_rt', { path: '/api/auth' });
    return { ok: true };
  }

  // ── addresses ──
  @Get('addresses')
  addresses(@CurrentUser() u: AuthUser) { return this.prisma.address.findMany({ where: { userId: u.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] }); }

  @Post('addresses')
  async addAddress(@CurrentUser() u: AuthUser, @Body() dto: AddressDto) {
    const count = await this.prisma.address.count({ where: { userId: u.id } });
    if (count >= 20) throw new BadRequestException('You can save up to 20 addresses');
    const isDefault = dto.isDefault || count === 0;
    if (isDefault) await this.prisma.address.updateMany({ where: { userId: u.id }, data: { isDefault: false } });
    return this.prisma.address.create({ data: { ...dto, isDefault, userId: u.id } });
  }

  @Put('addresses/:id')
  async editAddress(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: AddressDto) {
    const a = await this.prisma.address.findFirst({ where: { id, userId: u.id } });
    if (!a) throw new NotFoundException();
    if (dto.isDefault) await this.prisma.address.updateMany({ where: { userId: u.id }, data: { isDefault: false } });
    return this.prisma.address.update({ where: { id }, data: dto });
  }

  @Delete('addresses/:id')
  async delAddress(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const a = await this.prisma.address.findFirst({ where: { id, userId: u.id }, include: { _count: { select: { orders: true } } } });
    if (!a) throw new NotFoundException();
    if (a._count.orders) throw new BadRequestException('This address is linked to past orders and cannot be deleted. You can edit it instead.');
    await this.prisma.address.delete({ where: { id } });
    return { ok: true };
  }

  // ── notifications ──
  @Get('notifications')
  async notifications(@CurrentUser() u: AuthUser) {
    const [items, unread] = await Promise.all([this.prisma.notification.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'desc' }, take: 50 }), this.prisma.notification.count({ where: { userId: u.id, readAt: null } })]);
    return { unread, items };
  }
  @Post('notifications/read')
  async readAll(@CurrentUser() u: AuthUser, @Body('id') id?: string) {
    await this.prisma.notification.updateMany({ where: { userId: u.id, readAt: null, ...(id ? { id: String(id) } : {}) }, data: { readAt: new Date() } });
    return { ok: true };
  }

  // ── recently viewed & recommendations ──
  @Post('recently-viewed')
  async viewed(@CurrentUser() u: AuthUser, @Body('productId') productId: string) {
    const p = await this.prisma.product.findUnique({ where: { id: String(productId) }, select: { id: true } });
    if (!p) throw new NotFoundException();
    await this.prisma.recentlyViewed.upsert({ where: { userId_productId: { userId: u.id, productId: p.id } }, create: { userId: u.id, productId: p.id }, update: { viewedAt: new Date() } });
    await this.prisma.product.update({ where: { id: p.id }, data: { popularity: { increment: 1 } } });
    return { ok: true };
  }
  @Get('recently-viewed')
  async recent(@CurrentUser() u: AuthUser) {
    const rows = await this.prisma.recentlyViewed.findMany({ where: { userId: u.id }, orderBy: { viewedAt: 'desc' }, take: 12, include: { product: { select: cardSelect } } });
    return this.catalog.toCards(rows.map((r) => r.product));
  }
  @Get('recommendations')
  async recs(@CurrentUser() u: AuthUser) {
    const [viewed, wish, bought] = await Promise.all([
      this.prisma.recentlyViewed.findMany({ where: { userId: u.id }, orderBy: { viewedAt: 'desc' }, take: 20, select: { productId: true, product: { select: { categoryId: true } } } }),
      this.prisma.wishlistItem.findMany({ where: { wishlist: { userId: u.id } }, select: { productId: true, product: { select: { categoryId: true } } } }),
      this.prisma.orderItem.findMany({ where: { order: { userId: u.id } }, take: 30, select: { productId: true } }),
    ]);
    const seen = new Set([...viewed, ...wish].map((x) => x.productId).concat(bought.map((b) => b.productId)));
    const cats = [...new Set([...viewed, ...wish].map((x) => x.product.categoryId))].slice(0, 6);
    const rows = await this.prisma.product.findMany({ where: { status: 'ACTIVE', id: { notIn: [...seen] }, ...(cats.length ? { categoryId: { in: cats } } : {}) }, select: cardSelect, orderBy: [{ ratingAvg: 'desc' }, { popularity: 'desc' }], take: 12 });
    return this.catalog.toCards(rows);
  }

  // ── stock / price alerts ──
  @Get('alerts')
  alerts(@CurrentUser() u: AuthUser) { return this.prisma.stockAlert.findMany({ where: { userId: u.id }, include: { product: { select: { title: true, slug: true, price: true } } }, orderBy: { createdAt: 'desc' } }); }
  @Post('alerts')
  async addAlert(@CurrentUser() u: AuthUser, @Body() dto: AlertDto) {
    const p = await this.prisma.product.findUnique({ where: { id: dto.productId } });
    if (!p) throw new NotFoundException();
    const targetPrice = dto.kind === 'PRICE_DROP' ? dto.targetPrice ?? Math.floor(p.price * 0.95) : null;
    await this.prisma.stockAlert.upsert({ where: { userId_productId_kind: { userId: u.id, productId: p.id, kind: dto.kind } }, create: { userId: u.id, productId: p.id, kind: dto.kind, targetPrice }, update: { targetPrice, notifiedAt: null } });
    return { ok: true, message: dto.kind === 'PRICE_DROP' ? `We'll notify you when the price drops to ${formatINR(targetPrice!)} or lower` : "We'll notify you when it's back in stock" };
  }
  @Delete('alerts/:id')
  async delAlert(@CurrentUser() u: AuthUser, @Param('id') id: string) { await this.prisma.stockAlert.deleteMany({ where: { id, userId: u.id } }); return { ok: true }; }

  // ── rewards & gift cards ──
  @Get('rewards')
  async rewards(@CurrentUser() u: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    const orders = await this.prisma.order.findMany({ where: { userId: u.id, status: { notIn: ['CANCELLED'] } }, select: { orderNumber: true, total: true, placedAt: true }, orderBy: { placedAt: 'desc' }, take: 20 });
    return { points: user.rewardPoints, value: Math.floor(user.rewardPoints / 4), history: orders.map((o) => ({ label: `Order ${o.orderNumber}`, points: Math.floor(o.total / 100), date: o.placedAt })) };
  }
  @Get('gift-cards')
  giftCards(@CurrentUser() u: AuthUser) { return this.prisma.giftCard.findMany({ where: { ownerId: u.id }, select: { id: true, code: true, balance: true, expiresAt: true } }); }
  @Post('gift-cards')
  async addGiftCard(@CurrentUser() u: AuthUser, @Body() dto: GiftCardDto) {
    const gc = await this.prisma.giftCard.findUnique({ where: { code: dto.code } });
    if (!gc || !(await bcrypt.compare(dto.pin, gc.pinHash)) || gc.expiresAt < new Date()) throw new BadRequestException('Invalid gift card or PIN');
    if (gc.ownerId && gc.ownerId !== u.id) throw new BadRequestException('This gift card is linked to another account');
    await this.prisma.giftCard.update({ where: { id: gc.id }, data: { ownerId: u.id } });
    return { ok: true, balance: gc.balance };
  }

  // ── support ──
  @Get('tickets')
  tickets(@CurrentUser() u: AuthUser) { return this.prisma.supportTicket.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'desc' }, include: { order: { select: { orderNumber: true } } } }); }
  @Post('tickets')
  async ticket(@CurrentUser() u: AuthUser, @Body() dto: TicketDto) {
    if (dto.orderId) { const o = await this.prisma.order.findFirst({ where: { id: dto.orderId, userId: u.id } }); if (!o) throw new NotFoundException('Order not found'); }
    return this.prisma.supportTicket.create({ data: { userId: u.id, subject: dto.subject, message: dto.message, orderId: dto.orderId } });
  }

  // ── uploads (review images) ──
  @Post('uploads') @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  upload(@UploadedFile() file: Express.Multer.File) { return { url: storeImage(file, 'reviews') }; }

  @Get('orders/summary')
  async summary(@CurrentUser() u: AuthUser, @Query('limit') limit?: string) {
    return this.prisma.order.findMany({ where: { userId: u.id }, orderBy: { placedAt: 'desc' }, take: int(limit, 3, 1, 10), select: { id: true, orderNumber: true, status: true, total: true, placedAt: true } as Prisma.OrderSelect });
  }
}

@Module({ imports: [CatalogModule], controllers: [AccountController], providers: [AlertsService], exports: [AlertsService] })
export class AccountModule {}
