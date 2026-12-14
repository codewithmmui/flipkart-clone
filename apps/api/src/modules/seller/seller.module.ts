import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { Prisma } from '@kartzy/database';
import { slugify } from '@kartzy/shared';
import { randomBytes } from 'crypto';
import { AuditService, AuthUser, CacheService, CurrentUser, PrismaService, Roles, int } from '../../common/core';
import { AccountModule, AlertsService, storeImage } from '../account/account.module';
import { OrdersModule, OrdersService } from '../orders/orders.module';

const GSTIN = /^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]{1}Z[0-9A-Z]{1}$/;

class RegisterSellerDto {
  @IsString() @Length(3, 60) displayName: string;
  @IsString() @Length(3, 100) businessName: string;
  @Matches(GSTIN, { message: 'Enter a 15-character GSTIN (demo values are fine, e.g. 29DEMO1234X1Z5)' }) gstin: string;
  @IsOptional() @Matches(/^[A-Z0-9]{10}$/) pan?: string;
  @IsString() @Length(10, 200) pickupAddress: string;
  @Matches(/^[1-9]\d{5}$/) pickupPincode: string;
}
class ProductDto {
  @IsString() @Length(5, 150) title: string;
  @IsString() @Length(20, 5000) description: string;
  @IsString() @MaxLength(60) categorySlug: string;
  @IsString() @Length(2, 40) brand: string;
  @IsInt() @Min(1) @Max(10_000_000) mrp: number;
  @IsInt() @Min(1) @Max(10_000_000) price: number;
  @IsInt() @Min(0) @Max(100_000) stock: number;
  @IsOptional() @IsArray() @ArrayMaxSize(8) @IsString({ each: true }) highlights?: string[];
  @IsArray() @ArrayMaxSize(8) @IsString({ each: true }) images: string[];
  @IsOptional() @IsString() @MaxLength(30) color?: string;
}
class ProductPatchDto {
  @IsOptional() @IsString() @Length(5, 150) title?: string;
  @IsOptional() @IsString() @Length(20, 5000) description?: string;
  @IsOptional() @IsInt() @Min(1) mrp?: number;
  @IsOptional() @IsInt() @Min(1) price?: number;
  @IsOptional() @IsIn(['ACTIVE', 'DRAFT', 'ARCHIVED']) status?: 'ACTIVE' | 'DRAFT' | 'ARCHIVED';
}
class StockDto { @IsInt() @Min(0) @Max(100_000) quantity: number }
class PriceDto { @IsInt() @Min(1) mrp: number; @IsInt() @Min(1) price: number }
class FulfilDto { @IsIn(['PACK', 'SHIP']) action: 'PACK' | 'SHIP' }
class ReplyDto { @IsString() @Length(2, 1000) reply: string }
class BulkDto { @IsString() @MaxLength(200_000) csv: string }

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let cur: string[] = []; let field = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (ch === '"') q = false; else field += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { cur.push(field); field = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; cur.push(field); rows.push(cur); cur = []; field = ''; } else field += ch;
  }
  if (field || cur.length) { cur.push(field); rows.push(cur); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

@Injectable()
export class SellerService {
  constructor(private prisma: PrismaService, private cache: CacheService, private alerts: AlertsService) {}
  async me(u: AuthUser) {
    const s = await this.prisma.seller.findUnique({ where: { userId: u.id } });
    if (!s) throw new ForbiddenException('Register as a seller first');
    return s;
  }
  async ownProduct(sellerId: string, productId: string) {
    const p = await this.prisma.product.findFirst({ where: { id: productId, sellerId } });
    if (!p) throw new NotFoundException('Product not found');
    return p;
  }
  async createProduct(sellerId: string, verified: boolean, dto: ProductDto) {
    if (dto.price > dto.mrp) throw new BadRequestException('Selling price cannot exceed MRP');
    const cat = await this.prisma.category.findUnique({ where: { slug: dto.categorySlug } });
    if (!cat || !cat.parentId) throw new BadRequestException('Choose a valid subcategory');
    const images = dto.images.filter((x) => x.startsWith('/uploads/') || /^https:\/\/(cdn\.dummyjson\.com|covers\.openlibrary\.org)\//.test(x));
    if (!images.length) throw new BadRequestException('Add at least one product image');
    const brandName = dto.brand.trim();
    const brand = await this.prisma.brand.upsert({ where: { name: brandName }, create: { name: brandName, slug: `${slugify(brandName)}-${randomBytes(2).toString('hex')}` }, update: {} });
    const suffix = randomBytes(3).toString('hex');
    const product = await this.prisma.product.create({ data: {
      slug: `${slugify(dto.title)}-${suffix}`, title: dto.title.trim(), description: dto.description.trim(), highlights: (dto.highlights ?? []).map((h) => h.slice(0, 120)),
      categoryId: cat.id, brandId: brand.id, sellerId, mrp: dto.mrp, price: dto.price, discountPct: Math.round(((dto.mrp - dto.price) / dto.mrp) * 100),
      attributes: { group: `s-${suffix}`, ...(dto.color ? { color: dto.color } : {}) }, status: verified ? 'ACTIVE' : 'DRAFT', isDemo: true,
      images: { create: images.map((url, i) => ({ url, alt: dto.title, position: i })) },
      variants: { create: [{ sku: `KZS-${suffix.toUpperCase()}`, name: dto.color || 'Standard', color: dto.color, mrp: dto.mrp, price: dto.price, isDefault: true, imageUrl: images[0], inventory: { create: { quantity: dto.stock } } }] },
      specifications: { create: [{ group: 'General', name: 'Brand', value: brandName, position: 0 }] },
    } });
    await this.cache.delPattern('facets:*');
    return product;
  }
}

@ApiTags('seller')
@Controller('seller')
export class SellerController {
  constructor(private prisma: PrismaService, private seller: SellerService, private orders: OrdersService, private alerts: AlertsService, private audit: AuditService, private cache: CacheService) {}

  @Post('register')
  async register(@CurrentUser() u: AuthUser, @Body() dto: RegisterSellerDto) {
    if (await this.prisma.seller.findUnique({ where: { userId: u.id } })) throw new BadRequestException('You are already registered as a seller');
    if (u.role === 'ADMIN') throw new BadRequestException('Admin accounts cannot register as sellers');
    const taken = await this.prisma.seller.findFirst({ where: { OR: [{ displayName: dto.displayName }, { gstin: dto.gstin }] } });
    if (taken) throw new BadRequestException('Display name or GSTIN already registered');
    const role = await this.prisma.role.findUniqueOrThrow({ where: { name: 'SELLER' } });
    const s = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: u.id }, data: { roleId: role.id } });
      return tx.seller.create({ data: { userId: u.id, ...dto } });
    });
    await this.audit.log(u.id, 'SELLER_REGISTERED', 'Seller', s.id);
    return { seller: s, message: 'Registration received. Refresh your session to open the seller dashboard.' };
  }

  /** Demo verification: format checks only (no real GST/PAN lookup). */
  @Roles('SELLER') @Post('verify')
  async verify(@CurrentUser() u: AuthUser) {
    const s = await this.seller.me(u);
    if (s.status === 'SUSPENDED') throw new ForbiddenException('Account suspended. Contact support.');
    if (!GSTIN.test(s.gstin)) throw new BadRequestException('GSTIN format invalid');
    const updated = await this.prisma.seller.update({ where: { id: s.id }, data: { status: 'VERIFIED' } });
    await this.prisma.product.updateMany({ where: { sellerId: s.id, status: 'DRAFT' }, data: { status: 'ACTIVE' } });
    return { status: updated.status };
  }

  @Roles('SELLER') @Get('profile')
  profile(@CurrentUser() u: AuthUser) { return this.seller.me(u); }

  @Roles('SELLER') @Get('dashboard')
  async dashboard(@CurrentUser() u: AuthUser) {
    const s = await this.seller.me(u);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [products, active, lowStock, pending, revenue, daily, top, rating] = await Promise.all([
      this.prisma.product.count({ where: { sellerId: s.id } }),
      this.prisma.product.count({ where: { sellerId: s.id, status: 'ACTIVE' } }),
      this.prisma.inventory.count({ where: { variant: { product: { sellerId: s.id } }, quantity: { lte: 5 } } }),
      this.prisma.orderItem.count({ where: { sellerId: s.id, status: { in: ['PAYMENT_CONFIRMED', 'PROCESSING', 'PACKED'] } } }),
      this.prisma.orderItem.aggregate({ where: { sellerId: s.id, status: { notIn: ['CANCELLED', 'REFUND_COMPLETED'] }, order: { placedAt: { gte: since } } }, _sum: { price: true, commission: true, quantity: true } }),
      this.prisma.$queryRaw<Array<{ day: Date; revenue: bigint; orders: bigint }>>(Prisma.sql`
        SELECT date_trunc('day', o."placedAt") AS day, sum(i.price * i.quantity)::bigint revenue, count(DISTINCT o.id)::bigint orders
        FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" WHERE i."sellerId" = ${s.id} AND o."placedAt" >= ${since} AND i.status NOT IN ('CANCELLED', 'REFUND_COMPLETED')
        GROUP BY 1 ORDER BY 1`),
      this.prisma.orderItem.groupBy({ by: ['productId', 'title'], where: { sellerId: s.id }, _sum: { quantity: true }, orderBy: { _sum: { quantity: 'desc' } }, take: 5 }),
      this.prisma.review.aggregate({ where: { product: { sellerId: s.id }, status: 'APPROVED' }, _avg: { rating: true }, _count: true }),
    ]);
    return {
      seller: { displayName: s.displayName, status: s.status, commissionRate: Number(s.commissionRate) },
      stats: { products, active, lowStock, pendingFulfilment: pending, revenue30d: daily.reduce((t, d) => t + Number(d.revenue), 0), commission30d: revenue._sum.commission ?? 0, units30d: revenue._sum.quantity ?? 0, rating: Math.round((rating._avg.rating ?? 0) * 10) / 10, ratingCount: rating._count },
      daily: daily.map((d) => ({ day: d.day, revenue: Number(d.revenue), orders: Number(d.orders) })),
      topProducts: top.map((t) => ({ productId: t.productId, title: t.title, units: t._sum.quantity ?? 0 })),
    };
  }

  @Roles('SELLER') @Get('products')
  async products(@CurrentUser() u: AuthUser, @Query('page') page?: string, @Query('q') q?: string, @Query('lowStock') lowStock?: string) {
    const s = await this.seller.me(u);
    const pg = int(page, 1, 1, 500);
    const where: Prisma.ProductWhereInput = { sellerId: s.id, ...(q ? { title: { contains: q, mode: 'insensitive' } } : {}), ...(lowStock ? { variants: { some: { inventory: { quantity: { lte: 5 } } } } } : {}) };
    const [total, rows] = await Promise.all([this.prisma.product.count({ where }), this.prisma.product.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (pg - 1) * 20, take: 20, include: { images: { take: 1 }, category: { select: { name: true } }, variants: { include: { inventory: true } } } })]);
    return { total, page: pg, pages: Math.ceil(total / 20), items: rows.map((p) => ({ id: p.id, slug: p.slug, title: p.title, status: p.status, mrp: p.mrp, price: p.price, category: p.category.name, image: p.images[0]?.url, ratingAvg: p.ratingAvg, variants: p.variants.map((v) => ({ id: v.id, name: v.name, sku: v.sku, price: v.price, mrp: v.mrp, quantity: v.inventory?.quantity ?? 0, reserved: v.inventory?.reserved ?? 0 })) })) };
  }

  @Roles('SELLER') @Post('products')
  async create(@CurrentUser() u: AuthUser, @Body() dto: ProductDto) {
    const s = await this.seller.me(u);
    const p = await this.seller.createProduct(s.id, s.status === 'VERIFIED', dto);
    await this.audit.log(u.id, 'PRODUCT_CREATED', 'Product', p.id);
    return p;
  }

  @Roles('SELLER') @Post('products/bulk')
  async bulk(@CurrentUser() u: AuthUser, @Body() dto: BulkDto) {
    const s = await this.seller.me(u);
    const rows = parseCsv(dto.csv);
    const header = rows.shift()?.map((h) => h.trim().toLowerCase()) ?? [];
    const need = ['title', 'description', 'category_slug', 'brand', 'mrp', 'price', 'stock', 'image_url'];
    const missing = need.filter((n) => !header.includes(n));
    if (missing.length) throw new BadRequestException(`Missing columns: ${missing.join(', ')}`);
    if (rows.length > 200) throw new BadRequestException('Upload at most 200 rows at a time');
    const results: Array<{ row: number; ok: boolean; id?: string; error?: string }> = [];
    for (const [i, r] of rows.entries()) {
      const get = (k: string) => (r[header.indexOf(k)] ?? '').trim();
      try {
        const [mrp, price, stock] = ['mrp', 'price', 'stock'].map((k) => Number(get(k)));
        if (!Number.isInteger(mrp) || mrp < 1 || !Number.isInteger(price) || price < 1 || !Number.isInteger(stock) || stock < 0) throw new Error('mrp, price and stock must be whole numbers');
        if (get('title').length < 5 || get('description').length < 20) throw new Error('title (5+) and description (20+ characters) are required');
        const p = await this.seller.createProduct(s.id, s.status === 'VERIFIED', {
          title: get('title'), description: get('description'), categorySlug: get('category_slug'), brand: get('brand'),
          mrp: Number(get('mrp')), price: Number(get('price')), stock: Number(get('stock')), images: [get('image_url')], highlights: get('highlights') ? get('highlights').split('|') : [], color: get('color') || undefined,
        } as ProductDto);
        results.push({ row: i + 2, ok: true, id: p.id });
      } catch (e) { results.push({ row: i + 2, ok: false, error: (e as Error).message }); }
    }
    await this.audit.log(u.id, 'PRODUCTS_BULK_UPLOAD', 'Product', null, { rows: rows.length, ok: results.filter((r) => r.ok).length });
    return { total: rows.length, created: results.filter((r) => r.ok).length, results };
  }

  @Roles('SELLER') @Patch('products/:id')
  async patch(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ProductPatchDto) {
    const s = await this.seller.me(u);
    const p = await this.seller.ownProduct(s.id, id);
    const mrp = dto.mrp ?? p.mrp; const price = dto.price ?? p.price;
    if (price > mrp) throw new BadRequestException('Selling price cannot exceed MRP');
    if (dto.status === 'ACTIVE' && s.status !== 'VERIFIED') throw new BadRequestException('Complete verification to publish products');
    const out = await this.prisma.product.update({ where: { id }, data: { ...dto, discountPct: Math.round(((mrp - price) / mrp) * 100) } });
    if (dto.price != null || dto.mrp != null) await this.prisma.productVariant.updateMany({ where: { productId: id, isDefault: true }, data: { price, mrp } });
    await this.alerts.check(id);
    await this.cache.del(`product:${p.slug}`);
    return out;
  }

  @Roles('SELLER') @Put('variants/:id/price')
  async price(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: PriceDto) {
    const s = await this.seller.me(u);
    const v = await this.prisma.productVariant.findFirst({ where: { id, product: { sellerId: s.id } }, include: { product: true } });
    if (!v) throw new NotFoundException();
    if (dto.price > dto.mrp) throw new BadRequestException('Selling price cannot exceed MRP');
    await this.prisma.productVariant.update({ where: { id }, data: dto });
    if (v.isDefault) await this.prisma.product.update({ where: { id: v.productId }, data: { ...dto, discountPct: Math.round(((dto.mrp - dto.price) / dto.mrp) * 100) } });
    await this.alerts.check(v.productId);
    await this.cache.del(`product:${v.product.slug}`);
    return { ok: true };
  }

  @Roles('SELLER') @Put('variants/:id/stock')
  async stock(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: StockDto) {
    const s = await this.seller.me(u);
    const v = await this.prisma.productVariant.findFirst({ where: { id, product: { sellerId: s.id } }, include: { inventory: true, product: true } });
    if (!v) throw new NotFoundException();
    if (dto.quantity < (v.inventory?.reserved ?? 0)) throw new BadRequestException(`Stock cannot be below ${v.inventory?.reserved} units reserved by open orders`);
    await this.prisma.inventory.upsert({ where: { variantId: id }, create: { variantId: id, quantity: dto.quantity }, update: { quantity: dto.quantity } });
    await this.alerts.check(v.productId);
    await this.cache.del(`product:${v.product.slug}`);
    return { ok: true };
  }

  @Roles('SELLER') @Post('uploads') @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  upload(@UploadedFile() file: Express.Multer.File) { return { url: storeImage(file, 'products') }; }

  @Roles('SELLER') @Get('orders')
  async ordersList(@CurrentUser() u: AuthUser, @Query('status') status?: string, @Query('page') page?: string) {
    const s = await this.seller.me(u);
    const pg = int(page, 1, 1, 500);
    const where: Prisma.OrderWhereInput = { items: { some: { sellerId: s.id } }, ...(status ? { status: status as never } : {}) };
    const [total, rows] = await Promise.all([this.prisma.order.count({ where }), this.prisma.order.findMany({ where, orderBy: { placedAt: 'desc' }, skip: (pg - 1) * 20, take: 20, include: { items: { where: { sellerId: s.id } } } })]);
    return { total, page: pg, pages: Math.ceil(total / 20), items: rows.map((o) => ({ id: o.id, orderNumber: o.orderNumber, status: o.status, placedAt: o.placedAt, paymentMethod: o.paymentMethod, city: (o.shippingAddress as Record<string, string>).city, items: o.items, sellerTotal: o.items.reduce((a, i) => a + i.price * i.quantity, 0) })) };
  }

  @Roles('SELLER') @Post('orders/:id/fulfil')
  async fulfil(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: FulfilDto) {
    const s = await this.seller.me(u);
    const o = await this.prisma.order.findFirst({ where: { id, items: { some: { sellerId: s.id } } } });
    if (!o) throw new NotFoundException();
    if (dto.action === 'PACK' && !['PAYMENT_CONFIRMED', 'PROCESSING'].includes(o.status) && !(o.status === 'PLACED' && o.paymentMethod === 'COD')) throw new BadRequestException('Order is not ready to pack');
    if (dto.action === 'SHIP' && o.status !== 'PACKED') throw new BadRequestException('Pack the order before shipping');
    if (dto.action === 'SHIP') await this.prisma.shipment.create({ data: { orderId: id, trackingId: `KZL${Math.floor(Math.random() * 9e8 + 1e8)}`, status: 'IN_TRANSIT', expectedAt: new Date(Date.now() + 3 * 86_400_000) } });
    await this.orders.setStatus(id, dto.action === 'PACK' ? 'PACKED' : 'SHIPPED', dto.action === 'PACK' ? `Packed by ${s.displayName}` : 'Handed over to Kartzy Logistics (simulated)');
    return { ok: true };
  }

  @Roles('SELLER') @Get('returns')
  async returns(@CurrentUser() u: AuthUser) {
    const s = await this.seller.me(u);
    return this.prisma.orderItem.findMany({ where: { sellerId: s.id, status: { in: ['RETURN_REQUESTED', 'RETURNED', 'REFUND_INITIATED', 'REFUND_COMPLETED'] } }, include: { order: { select: { id: true, orderNumber: true, status: true } } }, orderBy: { id: 'desc' }, take: 100 });
  }

  @Roles('SELLER') @Post('returns/:orderId/approve')
  async approve(@CurrentUser() u: AuthUser, @Param('orderId') orderId: string) {
    const s = await this.seller.me(u);
    const own = await this.prisma.orderItem.count({ where: { orderId, sellerId: s.id, status: 'RETURN_REQUESTED' } });
    if (!own) throw new NotFoundException();
    await this.orders.approveReturn(orderId, u.id);
    return { ok: true };
  }

  @Roles('SELLER') @Get('reviews')
  async reviews(@CurrentUser() u: AuthUser, @Query('page') page?: string) {
    const s = await this.seller.me(u);
    const pg = int(page, 1, 1, 500);
    const where: Prisma.ReviewWhereInput = { product: { sellerId: s.id }, NOT: { body: null } };
    const [total, rows] = await Promise.all([this.prisma.review.count({ where }), this.prisma.review.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (pg - 1) * 20, take: 20, include: { product: { select: { title: true, slug: true } } } })]);
    return { total, page: pg, pages: Math.ceil(total / 20), items: rows };
  }

  @Roles('SELLER') @Post('reviews/:id/reply')
  async reply(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ReplyDto) {
    const s = await this.seller.me(u);
    const r = await this.prisma.review.findFirst({ where: { id, product: { sellerId: s.id } } });
    if (!r) throw new NotFoundException();
    return this.prisma.review.update({ where: { id }, data: { sellerReply: dto.reply } });
  }

  @Roles('SELLER') @Get('reports')
  async reports(@CurrentUser() u: AuthUser) {
    const s = await this.seller.me(u);
    const monthly = await this.prisma.$queryRaw<Array<{ month: Date; gross: bigint; commission: bigint; units: bigint }>>(Prisma.sql`
      SELECT date_trunc('month', o."placedAt") AS month, sum(i.price * i.quantity)::bigint gross, sum(i.commission)::bigint commission, sum(i.quantity)::bigint units
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" WHERE i."sellerId" = ${s.id} AND i.status NOT IN ('CANCELLED','REFUND_COMPLETED','RETURNED')
      GROUP BY 1 ORDER BY 1 DESC LIMIT 12`);
    const settlements = await this.prisma.settlement.findMany({ where: { sellerId: s.id }, orderBy: { periodEnd: 'desc' } });
    return { commissionRate: Number(s.commissionRate), monthly: monthly.map((m) => ({ month: m.month, gross: Number(m.gross), commission: Number(m.commission), net: Number(m.gross) - Number(m.commission), units: Number(m.units) })), settlements };
  }
}

@Module({ imports: [AccountModule, OrdersModule], controllers: [SellerController], providers: [SellerService] })
export class SellerModule {}
