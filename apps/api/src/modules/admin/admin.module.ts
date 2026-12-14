import { BadRequestException, Body, Controller, Delete, Get, Module, NotFoundException, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { OrderStatus, Prisma } from '@kartzy/database';
import { slugify } from '@kartzy/shared';
import type { Request } from 'express';
import { AuditService, AuthUser, CacheService, CurrentUser, PrismaService, Roles, clientIp, int } from '../../common/core';
import { AccountModule, AlertsService } from '../account/account.module';
import { OrdersModule, OrdersService } from '../orders/orders.module';

type FieldType = 'string' | 'int' | 'bool' | 'date' | 'json' | 'slug';
interface ResourceDef { model: string; idType: 'int' | 'string'; fields: Record<string, FieldType>; required: string[]; orderBy: object; include?: object; cache: string[] }

/** Admin-managed merchandising resources. Only whitelisted fields are writable. */
const RESOURCES: Record<string, ResourceDef> = {
  banners: { model: 'banner', idType: 'int', fields: { title: 'string', subtitle: 'string', ctaLabel: 'string', href: 'string', imageUrl: 'string', bgColor: 'string', textColor: 'string', placement: 'string', position: 'int', isActive: 'bool', startsAt: 'date', endsAt: 'date' }, required: ['title', 'href', 'imageUrl'], orderBy: { position: 'asc' }, cache: ['home:*'] },
  'home-sections': { model: 'homeSection', idType: 'int', fields: { title: 'string', subtitle: 'string', kind: 'string', query: 'json', bgColor: 'string', viewAll: 'string', position: 'int', isActive: 'bool' }, required: ['title', 'kind'], orderBy: { position: 'asc' }, cache: ['home:*'] },
  coupons: { model: 'coupon', idType: 'string', fields: { code: 'string', description: 'string', type: 'string', value: 'int', maxDiscount: 'int', minOrder: 'int', usageLimit: 'int', perUser: 'int', startsAt: 'date', endsAt: 'date', isActive: 'bool' }, required: ['code', 'description', 'type', 'value', 'endsAt'], orderBy: { createdAt: 'desc' }, cache: [] },
  categories: { model: 'category', idType: 'int', fields: { name: 'string', slug: 'slug', imageUrl: 'string', parentId: 'int', position: 'int', isActive: 'bool', filters: 'json' }, required: ['name', 'slug'], orderBy: [{ parentId: 'asc' }, { position: 'asc' }], include: { parent: { select: { name: true } }, _count: { select: { products: true } } }, cache: ['categories:*', 'home:*', 'facets:*'] },
  brands: { model: 'brand', idType: 'int', fields: { name: 'string', slug: 'slug', logoUrl: 'string', isFeatured: 'bool' }, required: ['name', 'slug'], orderBy: { name: 'asc' }, include: { _count: { select: { products: true } } }, cache: ['brands:*', 'home:*'] },
  'flash-sales': { model: 'flashSale', idType: 'int', fields: { title: 'string', startsAt: 'date', endsAt: 'date', isActive: 'bool' }, required: ['title', 'startsAt', 'endsAt'], orderBy: { endsAt: 'desc' }, include: { items: { include: { product: { select: { title: true, price: true, slug: true } } } } }, cache: ['home:*', 'product:*'] },
  offers: { model: 'offer', idType: 'int', fields: { kind: 'string', title: 'string', description: 'string', productId: 'string', isActive: 'bool' }, required: ['kind', 'title', 'description'], orderBy: { id: 'asc' }, cache: ['product:*'] },
};

function coerce(def: ResourceDef, body: Record<string, unknown>, creating: boolean) {
  const out: Record<string, unknown> = {};
  for (const [k, t] of Object.entries(def.fields)) {
    if (!(k in body)) continue;
    const v = body[k];
    if (v === null || v === '') { out[k] = null; continue; }
    switch (t) {
      case 'string': if (typeof v !== 'string' || v.length > 500) throw new BadRequestException(`${k} must be text`); out[k] = v.trim(); break;
      case 'slug': out[k] = slugify(String(v)); if (!out[k]) throw new BadRequestException(`${k} is invalid`); break;
      case 'int': { const n = Number(v); if (!Number.isInteger(n)) throw new BadRequestException(`${k} must be a whole number`); out[k] = n; break; }
      case 'bool': out[k] = v === true || v === 'true'; break;
      case 'date': { const d = new Date(String(v)); if (Number.isNaN(d.getTime())) throw new BadRequestException(`${k} must be a date`); out[k] = d; break; }
      case 'json': out[k] = typeof v === 'string' ? JSON.parse(v) : v; break;
    }
  }
  if (creating) for (const r of def.required) if (out[r] == null) throw new BadRequestException(`${r} is required`);
  if ('code' in out && typeof out.code === 'string') out.code = out.code.toUpperCase();
  if ('type' in out && def.model === 'coupon' && !['FLAT', 'PERCENT'].includes(String(out.type))) throw new BadRequestException('type must be FLAT or PERCENT');
  if ('kind' in out && def.model === 'homeSection' && !['PRODUCT_CAROUSEL', 'CATEGORY_GRID', 'BANNER_STRIP', 'FLASH_SALE', 'BRAND_ROW', 'SERVICES', 'RECENTLY_VIEWED', 'RECOMMENDED'].includes(String(out.kind))) throw new BadRequestException('Unknown section kind');
  if ('href' in out && typeof out.href === 'string' && !out.href.startsWith('/')) throw new BadRequestException('Links must be site-relative, e.g. /c/mobiles');
  return out;
}

/** Cross-field rules, checked against the record as it will be saved (stored values plus the changes). */
export function checkRules(model: string, r: Record<string, unknown>) {
  const num = (k: string) => (r[k] == null ? null : Number(r[k]));
  if (model === 'coupon') {
    const value = num('value');
    if (value != null && value < 1) throw new BadRequestException('Discount value must be at least 1');
    if (r.type === 'PERCENT' && value != null && value > 100) throw new BadRequestException('A percentage coupon cannot be more than 100%');
    for (const k of ['minOrder', 'maxDiscount']) { const v = num(k); if (v != null && v < 0) throw new BadRequestException(`${k} cannot be negative`); }
    for (const k of ['usageLimit', 'perUser']) { const v = num(k); if (v != null && v < 1) throw new BadRequestException(`${k} must be at least 1`); }
  }
  if ((model === 'coupon' || model === 'flashSale') && r.startsAt instanceof Date && r.endsAt instanceof Date && r.endsAt <= r.startsAt) {
    throw new BadRequestException('The end date must be after the start date');
  }
}

class UserPatchDto { @IsOptional() @IsBoolean() isActive?: boolean; @IsOptional() @IsIn(['CUSTOMER', 'SELLER', 'ADMIN']) role?: string }
class SellerPatchDto { @IsOptional() @IsIn(['PENDING', 'VERIFIED', 'SUSPENDED']) status?: 'PENDING' | 'VERIFIED' | 'SUSPENDED'; @IsOptional() @IsNumber() @Min(0) @Max(0.5) commissionRate?: number }
class ProductAdminDto {
  @IsOptional() @IsIn(['ACTIVE', 'DRAFT', 'ARCHIVED']) status?: 'ACTIVE' | 'DRAFT' | 'ARCHIVED';
  @IsOptional() @IsInt() @Min(1) price?: number; @IsOptional() @IsInt() @Min(1) mrp?: number;
  @IsOptional() @IsBoolean() isSponsored?: boolean; @IsOptional() @IsBoolean() isAssured?: boolean;
  @IsOptional() @IsString() @Length(5, 150) title?: string; @IsOptional() @IsInt() categoryId?: number; @IsOptional() @IsInt() brandId?: number;
}
class StatusDto { @IsIn(['PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']) status: OrderStatus; @IsOptional() @IsString() @MaxLength(200) note?: string }
class TicketPatchDto { @IsOptional() @IsIn(['OPEN', 'IN_PROGRESS', 'RESOLVED']) status?: string; @IsOptional() @IsString() @MaxLength(2000) reply?: string }
class ReviewPatchDto { @IsIn(['APPROVED', 'REJECTED', 'PENDING']) status: string }
class BroadcastDto { @IsString() @Length(3, 80) title: string; @IsString() @Length(3, 300) body: string; @IsOptional() @IsString() @MaxLength(200) href?: string; @IsOptional() @IsIn(['CUSTOMER', 'SELLER', 'ADMIN']) role?: string }
class StockDto { @IsInt() @Min(0) @Max(100_000) quantity: number }
class FlashItemDto { @IsString() productId: string; @IsInt() @Min(1) salePrice: number }

@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private prisma: PrismaService, private cache: CacheService, private audit: AuditService, private orders: OrdersService, private alerts: AlertsService) {}

  private delegate(name: string) {
    const def = RESOURCES[name];
    if (!def) throw new NotFoundException('Unknown resource');
    return { def, d: (this.prisma as unknown as Record<string, { findMany: (a: object) => Promise<unknown[]>; create: (a: object) => Promise<{ id: unknown }>; update: (a: object) => Promise<unknown>; delete: (a: object) => Promise<unknown>; count: (a?: object) => Promise<number> }>)[def.model] };
  }
  private async bust(keys: string[]) { for (const k of keys) await this.cache.delPattern(k); }

  @Get('stats')
  async stats() {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const live = { status: { notIn: ['CANCELLED', 'REFUND_COMPLETED'] as OrderStatus[] } };
    const [users, sellers, products, orders, revenue, byStatus, daily, topCats, recent, pendingSellers, lowStock, openTickets, pendingReturns] = await Promise.all([
      this.prisma.user.count({ where: { role: { name: 'CUSTOMER' }, deletedAt: null } }), this.prisma.seller.count(), this.prisma.product.count(), this.prisma.order.count(),
      this.prisma.order.aggregate({ where: live, _sum: { total: true } }),
      this.prisma.order.groupBy({ by: ['status'], _count: true }),
      this.prisma.$queryRaw<Array<{ day: Date; revenue: bigint; orders: bigint }>>(Prisma.sql`SELECT date_trunc('day', "placedAt") AS day, sum(total)::bigint revenue, count(*)::bigint orders FROM "Order" WHERE "placedAt" >= ${since} AND status NOT IN ('CANCELLED','REFUND_COMPLETED') GROUP BY 1 ORDER BY 1`),
      this.prisma.$queryRaw<Array<{ name: string; revenue: bigint }>>(Prisma.sql`SELECT COALESCE(pc.name, c.name) name, sum(i.price * i.quantity)::bigint revenue FROM "OrderItem" i JOIN "Product" p ON p.id = i."productId" JOIN "Category" c ON c.id = p."categoryId" LEFT JOIN "Category" pc ON pc.id = c."parentId" WHERE i.status NOT IN ('CANCELLED') GROUP BY 1 ORDER BY 2 DESC LIMIT 8`),
      this.prisma.order.findMany({ orderBy: { placedAt: 'desc' }, take: 8, include: { user: { select: { name: true } } } }),
      this.prisma.seller.count({ where: { status: 'PENDING' } }),
      this.prisma.inventory.count({ where: { quantity: { lte: 5 } } }),
      this.prisma.supportTicket.count({ where: { status: { not: 'RESOLVED' } } }),
      this.prisma.order.count({ where: { status: 'RETURN_REQUESTED' } }),
    ]);
    return {
      totals: { users, sellers, products, orders, revenue: revenue._sum.total ?? 0, pendingSellers, lowStock, openTickets, pendingReturns },
      byStatus: byStatus.map((b) => ({ status: b.status, count: b._count })),
      daily: daily.map((d) => ({ day: d.day, revenue: Number(d.revenue), orders: Number(d.orders) })),
      topCategories: topCats.map((c) => ({ name: c.name, revenue: Number(c.revenue) })),
      recentOrders: recent.map((o) => ({ id: o.id, orderNumber: o.orderNumber, customer: o.user.name, total: o.total, status: o.status, placedAt: o.placedAt })),
    };
  }

  // ── generic merchandising CRUD ──
  @Get('resources/:name')
  async listRes(@Param('name') name: string) { const { def, d } = this.delegate(name); return d.findMany({ orderBy: def.orderBy, include: def.include, take: 500 }); }

  @Post('resources/:name')
  async createRes(@Param('name') name: string, @Body() body: Record<string, unknown>, @CurrentUser() u: AuthUser, @Req() req: Request) {
    const { def, d } = this.delegate(name);
    const data = coerce(def, body, true);
    checkRules(def.model, data);
    const row = await d.create({ data }).catch((e: Error) => { throw new BadRequestException(e.message.includes('Unique') ? 'A record with this code/slug already exists' : 'Could not save'); });
    await this.bust(def.cache);
    await this.audit.log(u.id, 'CREATE', name, String(row.id), body, clientIp(req));
    return row;
  }

  @Patch('resources/:name/:id')
  async updateRes(@Param('name') name: string, @Param('id') id: string, @Body() body: Record<string, unknown>, @CurrentUser() u: AuthUser, @Req() req: Request) {
    const { def, d } = this.delegate(name);
    const key = def.idType === 'int' ? Number(id) : id;
    const data = coerce(def, body, false);
    const current = await (this.prisma as unknown as Record<string, { findUnique: (a: object) => Promise<Record<string, unknown> | null> }>)[def.model].findUnique({ where: { id: key } });
    if (!current) throw new NotFoundException('Record not found');
    checkRules(def.model, { ...current, ...data });
    const row = await d.update({ where: { id: key }, data }).catch(() => { throw new BadRequestException('Could not update'); });
    await this.bust(def.cache);
    await this.audit.log(u.id, 'UPDATE', name, id, body, clientIp(req));
    return row;
  }

  @Delete('resources/:name/:id')
  async deleteRes(@Param('name') name: string, @Param('id') id: string, @CurrentUser() u: AuthUser, @Req() req: Request) {
    const { def, d } = this.delegate(name);
    const key = def.idType === 'int' ? Number(id) : id;
    if (name === 'categories' || name === 'brands') {
      const used = await this.prisma.product.count({ where: name === 'categories' ? { categoryId: Number(id) } : { brandId: Number(id) } });
      if (used) throw new BadRequestException(`In use by ${used} products. Deactivate it instead.`);
    }
    await d.delete({ where: { id: key } }).catch(() => { throw new BadRequestException('Could not delete (it may be in use)'); });
    await this.bust(def.cache);
    await this.audit.log(u.id, 'DELETE', name, id, undefined, clientIp(req));
    return { ok: true };
  }

  @Post('flash-sales/:id/items')
  async addFlash(@Param('id') id: string, @Body() dto: FlashItemDto, @CurrentUser() u: AuthUser) {
    const p = await this.prisma.product.findUnique({ where: { id: dto.productId } });
    if (!p) throw new NotFoundException('Product not found');
    if (dto.salePrice >= p.price) throw new BadRequestException('Sale price must be below the current price');
    const row = await this.prisma.flashSaleItem.upsert({ where: { flashSaleId_productId: { flashSaleId: Number(id), productId: p.id } }, create: { flashSaleId: Number(id), productId: p.id, salePrice: dto.salePrice }, update: { salePrice: dto.salePrice } });
    await this.bust(['home:*', `product:${p.slug}`]);
    await this.audit.log(u.id, 'FLASH_ITEM_SET', 'FlashSale', id, dto);
    return row;
  }
  @Delete('flash-sales/:id/items/:productId')
  async delFlash(@Param('id') id: string, @Param('productId') productId: string) {
    await this.prisma.flashSaleItem.deleteMany({ where: { flashSaleId: Number(id), productId } });
    await this.bust(['home:*', 'product:*']);
    return { ok: true };
  }

  // ── products & inventory ──
  @Get('products')
  async products(@Query('q') q?: string, @Query('page') page?: string, @Query('status') status?: string, @Query('lowStock') lowStock?: string) {
    const pg = int(page, 1, 1, 1000);
    const where: Prisma.ProductWhereInput = { ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { brand: { name: { contains: q, mode: 'insensitive' } } }] } : {}), ...(status ? { status: status as never } : {}), ...(lowStock ? { variants: { some: { inventory: { quantity: { lte: 5 } } } } } : {}) };
    const [total, rows] = await Promise.all([this.prisma.product.count({ where }), this.prisma.product.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (pg - 1) * 25, take: 25, include: { brand: { select: { name: true } }, category: { select: { name: true } }, seller: { select: { displayName: true } }, images: { take: 1 }, variants: { include: { inventory: true } } } })]);
    return { total, page: pg, pages: Math.ceil(total / 25), items: rows.map((p) => ({ id: p.id, slug: p.slug, title: p.title, brand: p.brand.name, category: p.category.name, seller: p.seller.displayName, status: p.status, mrp: p.mrp, price: p.price, isSponsored: p.isSponsored, isAssured: p.isAssured, image: p.images[0]?.url, ratingAvg: p.ratingAvg, stock: p.variants.reduce((s, v) => s + (v.inventory?.quantity ?? 0), 0), variants: p.variants.map((v) => ({ id: v.id, name: v.name, quantity: v.inventory?.quantity ?? 0, reserved: v.inventory?.reserved ?? 0 })) })) };
  }

  @Patch('products/:id')
  async patchProduct(@Param('id') id: string, @Body() dto: ProductAdminDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    const p = await this.prisma.product.findUnique({ where: { id } });
    if (!p) throw new NotFoundException();
    const mrp = dto.mrp ?? p.mrp; const price = dto.price ?? p.price;
    if (price > mrp) throw new BadRequestException('Price cannot exceed MRP');
    const out = await this.prisma.product.update({ where: { id }, data: { ...dto, discountPct: Math.round(((mrp - price) / mrp) * 100) } });
    if (dto.price != null || dto.mrp != null) await this.prisma.productVariant.updateMany({ where: { productId: id, isDefault: true }, data: { price, mrp } });
    await this.alerts.check(id);
    await this.bust([`product:${p.slug}`, 'home:*', 'facets:*']);
    await this.audit.log(u.id, 'UPDATE', 'Product', id, dto, clientIp(req));
    return out;
  }

  @Delete('products/:id')
  async archive(@Param('id') id: string, @CurrentUser() u: AuthUser) {
    const p = await this.prisma.product.update({ where: { id }, data: { status: 'ARCHIVED' } });
    await this.bust([`product:${p.slug}`, 'home:*', 'facets:*']);
    await this.audit.log(u.id, 'ARCHIVE', 'Product', id);
    return { ok: true };
  }

  @Put('inventory/:variantId')
  async setStock(@Param('variantId') variantId: string, @Body() dto: StockDto, @CurrentUser() u: AuthUser) {
    const inv = await this.prisma.inventory.findUnique({ where: { variantId }, include: { variant: { include: { product: true } } } });
    if (!inv) throw new NotFoundException();
    if (dto.quantity < inv.reserved) throw new BadRequestException(`Cannot go below ${inv.reserved} reserved units`);
    await this.prisma.inventory.update({ where: { variantId }, data: { quantity: dto.quantity } });
    await this.alerts.check(inv.variant.productId);
    await this.bust([`product:${inv.variant.product.slug}`]);
    await this.audit.log(u.id, 'STOCK_SET', 'Inventory', variantId, dto);
    return { ok: true };
  }

  // ── users & sellers ──
  @Get('users')
  async users(@Query('q') q?: string, @Query('role') role?: string, @Query('page') page?: string) {
    const pg = int(page, 1, 1, 1000);
    const where: Prisma.UserWhereInput = { deletedAt: null, ...(role ? { role: { name: role } } : {}), ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }] } : {}) };
    const [total, rows] = await Promise.all([this.prisma.user.count({ where }), this.prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (pg - 1) * 25, take: 25, select: { id: true, name: true, email: true, phone: true, isActive: true, createdAt: true, role: { select: { name: true } }, _count: { select: { orders: true } } } })]);
    return { total, page: pg, pages: Math.ceil(total / 25), items: rows };
  }

  @Patch('users/:id')
  async patchUser(@Param('id') id: string, @Body() dto: UserPatchDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    if (id === u.id) throw new BadRequestException('You cannot change your own account here');
    const role = dto.role ? await this.prisma.role.findUniqueOrThrow({ where: { name: dto.role } }) : null;
    await this.prisma.user.update({ where: { id }, data: { isActive: dto.isActive, roleId: role?.id } });
    if (dto.isActive === false) await this.prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log(u.id, 'UPDATE', 'User', id, dto, clientIp(req));
    return { ok: true };
  }

  @Get('sellers')
  sellers(@Query('status') status?: string) {
    return this.prisma.seller.findMany({ where: status ? { status: status as never } : undefined, orderBy: { createdAt: 'desc' }, include: { user: { select: { email: true, name: true } }, _count: { select: { products: true, orderItems: true } } } });
  }

  @Patch('sellers/:id')
  async patchSeller(@Param('id') id: string, @Body() dto: SellerPatchDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    const s = await this.prisma.seller.update({ where: { id }, data: { status: dto.status, commissionRate: dto.commissionRate != null ? new Prisma.Decimal(dto.commissionRate) : undefined } });
    if (dto.status === 'SUSPENDED') await this.prisma.product.updateMany({ where: { sellerId: id, status: 'ACTIVE' }, data: { status: 'DRAFT' } });
    await this.bust(['home:*', 'facets:*', 'product:*']);
    await this.audit.log(u.id, 'UPDATE', 'Seller', id, dto, clientIp(req));
    return s;
  }

  // ── orders, returns, refunds ──
  @Get('orders')
  async ordersList(@Query('status') status?: string, @Query('q') q?: string, @Query('page') page?: string) {
    const pg = int(page, 1, 1, 1000);
    const where: Prisma.OrderWhereInput = { ...(status ? { status: status as OrderStatus } : {}), ...(q ? { OR: [{ orderNumber: { contains: q, mode: 'insensitive' } }, { user: { name: { contains: q, mode: 'insensitive' } } }] } : {}) };
    const [total, rows] = await Promise.all([this.prisma.order.count({ where }), this.prisma.order.findMany({ where, orderBy: { placedAt: 'desc' }, skip: (pg - 1) * 25, take: 25, include: { user: { select: { name: true, email: true } }, items: { select: { title: true, quantity: true } }, refunds: true } })]);
    return { total, page: pg, pages: Math.ceil(total / 25), items: rows };
  }

  @Get('orders/:id')
  order(@Param('id') id: string) {
    return this.prisma.order.findUniqueOrThrow({ where: { id }, include: { user: { select: { name: true, email: true, phone: true } }, items: { include: { seller: { select: { displayName: true } } } }, events: { orderBy: { createdAt: 'asc' } }, payments: true, shipments: true, refunds: true } });
  }

  @Post('orders/:id/status')
  async status(@Param('id') id: string, @Body() dto: StatusDto, @CurrentUser() u: AuthUser) {
    const o = await this.prisma.order.findUniqueOrThrow({ where: { id } });
    if (['CANCELLED', 'DELIVERED', 'REFUND_COMPLETED', 'RETURNED'].includes(o.status)) throw new BadRequestException('Order is closed');
    if (dto.status === 'SHIPPED') await this.prisma.shipment.create({ data: { orderId: id, trackingId: `KZL${Math.floor(Math.random() * 9e8 + 1e8)}`, expectedAt: new Date(Date.now() + 3 * 86_400_000), status: 'IN_TRANSIT' } });
    if (dto.status === 'DELIVERED') await this.prisma.payment.updateMany({ where: { orderId: id, provider: 'COD', status: 'CREATED' }, data: { status: 'CAPTURED', providerPaymentId: `cod_${id}` } });
    await this.orders.setStatus(id, dto.status, dto.note);
    await this.audit.log(u.id, 'ORDER_STATUS', 'Order', id, dto);
    return { ok: true };
  }

  @Post('orders/:id/cancel')
  async cancel(@Param('id') id: string, @Body('reason') reason: string, @CurrentUser() u: AuthUser) { await this.orders.cancel(id, reason || 'Cancelled by Kartzy support', u.id); return { ok: true }; }

  @Post('orders/:id/approve-return')
  async approveReturn(@Param('id') id: string, @CurrentUser() u: AuthUser) { await this.orders.approveReturn(id, u.id); return { ok: true }; }

  @Post('orders/:id/complete-refund')
  async completeRefund(@Param('id') id: string, @CurrentUser() u: AuthUser) { await this.orders.completeRefunds(id); await this.audit.log(u.id, 'REFUND_COMPLETED', 'Order', id); return { ok: true }; }

  @Get('refunds')
  refunds() { return this.prisma.refund.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { order: { select: { orderNumber: true, id: true, status: true } } } }); }

  // ── reviews, tickets, notifications, audit, settings ──
  @Get('reviews')
  async reviews(@Query('status') status = 'PENDING', @Query('page') page?: string) {
    const pg = int(page, 1, 1, 1000);
    const where: Prisma.ReviewWhereInput = { status, NOT: { body: null } };
    const [total, rows] = await Promise.all([this.prisma.review.count({ where }), this.prisma.review.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (pg - 1) * 25, take: 25, include: { product: { select: { title: true, slug: true } }, images: true } })]);
    return { total, page: pg, pages: Math.ceil(total / 25), items: rows };
  }

  @Patch('reviews/:id')
  async moderate(@Param('id') id: string, @Body() dto: ReviewPatchDto, @CurrentUser() u: AuthUser) {
    const r = await this.prisma.review.update({ where: { id }, data: { status: dto.status }, include: { product: true } });
    const agg = await this.prisma.review.aggregate({ where: { productId: r.productId, status: 'APPROVED' }, _avg: { rating: true }, _count: true });
    const text = await this.prisma.review.count({ where: { productId: r.productId, status: 'APPROVED', NOT: { body: null } } });
    await this.prisma.product.update({ where: { id: r.productId }, data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count, reviewCount: text } });
    await this.bust([`product:${r.product.slug}`]);
    await this.audit.log(u.id, 'REVIEW_MODERATED', 'Review', id, dto);
    return { ok: true };
  }

  @Get('tickets')
  tickets(@Query('status') status?: string) { return this.prisma.supportTicket.findMany({ where: status ? { status } : undefined, orderBy: { createdAt: 'desc' }, take: 200, include: { user: { select: { name: true, email: true } }, order: { select: { orderNumber: true } } } }); }

  @Patch('tickets/:id')
  async ticket(@Param('id') id: string, @Body() dto: TicketPatchDto, @CurrentUser() u: AuthUser) {
    const t = await this.prisma.supportTicket.update({ where: { id }, data: dto });
    if (dto.reply) await this.prisma.notification.create({ data: { userId: t.userId, type: 'SYSTEM', title: 'Support replied', body: `Re: ${t.subject}`, href: '/account/support' } });
    await this.audit.log(u.id, 'TICKET_UPDATED', 'SupportTicket', id, dto);
    return t;
  }

  @Post('notifications/broadcast')
  async broadcast(@Body() dto: BroadcastDto, @CurrentUser() u: AuthUser) {
    const users = await this.prisma.user.findMany({ where: { deletedAt: null, isActive: true, ...(dto.role ? { role: { name: dto.role } } : {}) }, select: { id: true } });
    await this.prisma.notification.createMany({ data: users.map((x) => ({ userId: x.id, type: 'PROMO', title: dto.title, body: dto.body, href: dto.href?.startsWith('/') ? dto.href : null })) });
    await this.audit.log(u.id, 'BROADCAST', 'Notification', null, { ...dto, recipients: users.length });
    return { sent: users.length };
  }

  @Get('audit-logs')
  async auditLogs(@Query('page') page?: string, @Query('entity') entity?: string) {
    const pg = int(page, 1, 1, 1000);
    const where = entity ? { entity } : {};
    const [total, rows] = await Promise.all([this.prisma.auditLog.count({ where }), this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (pg - 1) * 50, take: 50, include: { actor: { select: { name: true, email: true } } } })]);
    return { total, page: pg, pages: Math.ceil(total / 50), items: rows };
  }

  @Get('settings')
  settings() { return this.prisma.setting.findMany(); }

  @Put('settings/:key')
  async setSetting(@Param('key') key: string, @Body() value: Record<string, unknown>, @CurrentUser() u: AuthUser) {
    if (key !== 'store') throw new BadRequestException('Unknown setting');
    const row = await this.prisma.setting.upsert({ where: { key }, create: { key, value: value as Prisma.InputJsonValue }, update: { value: value as Prisma.InputJsonValue } });
    await this.audit.log(u.id, 'SETTING_UPDATED', 'Setting', key, value);
    return row;
  }
}

@Module({ imports: [OrdersModule, AccountModule], controllers: [AdminController] })
export class AdminModule {}
