import { Body, Controller, Delete, Get, Inject, Injectable, Module, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ArrayMaxSize } from 'class-validator';
import { Prisma } from '@kartzy/database';
import { AuthUser, CacheService, CurrentUser, OptionalAuth, PrismaService, Public, int, list } from '../../common/core';
import { CartModule, DeliveryService, PricingService } from '../cart/cart.module';
import { PostgresSearchEngine, SEARCH_ENGINE, SearchEngine, normaliseQuery } from './search.engine';

const PAGE_SIZE = 24;
const FACET_KEYS = ['ram', 'storage', 'color', 'screenSize', 'size'] as const;

export const cardSelect = {
  id: true, slug: true, title: true, mrp: true, price: true, discountPct: true, ratingAvg: true, ratingCount: true, reviewCount: true,
  highlights: true, isAssured: true, isSponsored: true, deliveryDays: true, codAvailable: true, attributes: true, createdAt: true, categoryId: true,
  brand: { select: { name: true, slug: true } },
  images: { take: 2, orderBy: { position: 'asc' as const }, select: { url: true } },
  variants: { where: { isDefault: true }, take: 1, select: { id: true, inventory: { select: { quantity: true, reserved: true } } } },
} satisfies Prisma.ProductSelect;
type CardRow = Prisma.ProductGetPayload<{ select: typeof cardSelect }>;

@Injectable()
export class CatalogService {
  constructor(private prisma: PrismaService, private cache: CacheService, private pricing: PricingService, @Inject(SEARCH_ENGINE) private search: SearchEngine) {}

  async toCards(rows: CardRow[]) {
    const deltas = await this.pricing.flashDeltas(rows.map((r) => r.id));
    return rows.map((p) => {
      const inv = p.variants[0]?.inventory;
      const fl = deltas.get(p.id);
      const price = this.pricing.apply(p.price, fl?.delta);
      return {
        id: p.id, slug: p.slug, title: p.title, brand: p.brand.name, image: p.images[0]?.url ?? null, hoverImage: p.images[1]?.url ?? null,
        mrp: p.mrp, price, discountPct: Math.round(((p.mrp - price) / p.mrp) * 100), ratingAvg: p.ratingAvg, ratingCount: p.ratingCount, reviewCount: p.reviewCount,
        highlights: p.highlights.slice(0, 5), isAssured: p.isAssured, isSponsored: p.isSponsored, deliveryDays: p.deliveryDays, codAvailable: p.codAvailable,
        color: (p.attributes as Record<string, unknown>)?.color ?? null, defaultVariantId: p.variants[0]?.id ?? null,
        inStock: !!inv && inv.quantity - inv.reserved > 0, flashSaleEndsAt: fl?.endsAt ?? null,
      };
    });
  }

  async categoryTree() {
    return this.cache.wrap('categories:tree', 600, async () => {
      const cats = await this.prisma.category.findMany({ where: { isActive: true }, orderBy: [{ position: 'asc' }, { name: 'asc' }], include: { _count: { select: { products: true } } } });
      const tops = cats.filter((c) => !c.parentId);
      return tops.map((t) => ({ id: t.id, name: t.name, slug: t.slug, imageUrl: t.imageUrl, children: cats.filter((c) => c.parentId === t.id).map((c) => ({ id: c.id, name: c.name, slug: c.slug, imageUrl: c.imageUrl, productCount: c._count.products })) }));
    });
  }

  async categoryBySlug(slug: string) {
    const c = await this.prisma.category.findUnique({ where: { slug }, include: { parent: true, children: { where: { isActive: true }, orderBy: { position: 'asc' } } } });
    if (!c || !c.isActive) throw new NotFoundException('Category not found');
    return c;
  }

  async subtreeIds(slug: string): Promise<number[]> {
    const c = await this.categoryBySlug(slug);
    const ids = [c.id];
    let frontier = [c.id];
    while (frontier.length) {
      const kids = await this.prisma.category.findMany({ where: { parentId: { in: frontier } }, select: { id: true } });
      frontier = kids.map((k) => k.id);
      ids.push(...frontier);
    }
    return ids;
  }

  /** Listing/search with filters, facets, sort and pagination. */
  async listing(qs: Record<string, unknown>, userId?: string) {
    const page = int(qs.page, 1, 1, 500);
    const pageSize = int(qs.pageSize, PAGE_SIZE, 1, 60);
    const sort = String(qs.sort || 'relevance');
    const rawQ = typeof qs.q === 'string' ? qs.q.slice(0, 100) : '';
    const q = normaliseQuery(rawQ);

    const base: Prisma.ProductWhereInput = { status: 'ACTIVE' };
    let category: Awaited<ReturnType<CatalogService['categoryBySlug']>> | null = null;
    if (qs.category) {
      category = await this.categoryBySlug(String(qs.category));
      base.categoryId = { in: await this.subtreeIds(category.slug) };
    }
    let scores: Map<string, number> | null = null;
    if (q) {
      const hits = await this.search.match(q);
      scores = new Map(hits.map((h) => [h.id, h.score]));
      base.id = { in: [...scores.keys()] };
      if (page === 1) this.prisma.searchHistory.create({ data: { userId: userId ?? null, query: q } }).catch(() => undefined);
    }

    // facets over the base set (category + query), independent of selected filters
    const facetKey = `facets:${category?.slug ?? '-'}:${q}`;
    const facets = await this.cache.wrap(facetKey, 120, () => this.facets(base));

    const where: Prisma.ProductWhereInput = { AND: [base] };
    const and = where.AND as Prisma.ProductWhereInput[];
    const brands = list(qs.brand);
    if (brands.length) and.push({ brand: { slug: { in: brands } } });
    const subcats = list(qs.subcategory);
    if (subcats.length) and.push({ category: { slug: { in: subcats } } });
    const min = Number(qs.minPrice); const max = Number(qs.maxPrice);
    if (Number.isFinite(min) && min > 0) and.push({ price: { gte: min } });
    if (Number.isFinite(max) && max > 0) and.push({ price: { lte: max } });
    const rating = Number(qs.rating);
    if (rating >= 1 && rating <= 5) and.push({ ratingAvg: { gte: rating } });
    const discount = Number(qs.discount);
    if (discount > 0 && discount < 100) and.push({ discountPct: { gte: discount } });
    if (qs.inStock === 'true' || qs.inStock === '1') and.push({ variants: { some: { inventory: { quantity: { gt: 0 } } } } });
    if (qs.assured === 'true' || qs.assured === '1') and.push({ isAssured: true });
    if (qs.cod === 'true' || qs.cod === '1') and.push({ codAvailable: true });
    if (qs.fastDelivery === 'true' || qs.fastDelivery === '1') and.push({ deliveryDays: { lte: 3 } });
    for (const key of FACET_KEYS) {
      const vals = list(qs[key]);
      if (!vals.length) continue;
      and.push({ OR: vals.map((v) => (key === 'color' || key === 'screenSize'
        ? { attributes: { path: [key], equals: v } }
        : { attributes: { path: [key], array_contains: [v] } })) });
    }

    const orderBy: Prisma.ProductOrderByWithRelationInput[] = {
      popularity: [{ popularity: 'desc' as const }],
      price_asc: [{ price: 'asc' as const }],
      price_desc: [{ price: 'desc' as const }],
      newest: [{ createdAt: 'desc' as const }],
      rating: [{ ratingAvg: 'desc' as const }, { ratingCount: 'desc' as const }],
      discount: [{ discountPct: 'desc' as const }],
      relevance: [{ isSponsored: 'desc' as const }, { popularity: 'desc' as const }],
    }[sort] ?? [{ popularity: 'desc' }];

    const total = await this.prisma.product.count({ where });
    let rows: CardRow[];
    if (scores && sort === 'relevance') {
      // relevance for text queries: rank in memory by search score, then page
      const ids = (await this.prisma.product.findMany({ where, select: { id: true } })).map((r) => r.id)
        .sort((a, b) => (scores!.get(b) ?? 0) - (scores!.get(a) ?? 0)).slice((page - 1) * pageSize, page * pageSize);
      const found = await this.prisma.product.findMany({ where: { id: { in: ids } }, select: cardSelect });
      rows = ids.map((id) => found.find((f) => f.id === id)!).filter(Boolean);
    } else if (sort === 'price_asc' || sort === 'price_desc' || sort === 'discount') {
      // Flash-sale deltas change the price the customer sees, so the stored price
      // (and the stored discount) cannot be used for ordering: the list would not be
      // monotonic and page boundaries would drift. Rank on the effective value, then page.
      const priced = await this.prisma.product.findMany({ where, select: { id: true, price: true, mrp: true } });
      const deltas = await this.pricing.flashDeltas(priced.map((r) => r.id));
      const ids = priced
        .map((r) => {
          const price = this.pricing.apply(r.price, deltas.get(r.id)?.delta);
          // Lower key sorts first: cheapest, dearest or biggest discount.
          return { id: r.id, key: sort === 'price_asc' ? price : sort === 'price_desc' ? -price : -(r.mrp - price) / r.mrp };
        })
        .sort((a, b) => a.key - b.key || a.id.localeCompare(b.id))
        .slice((page - 1) * pageSize, page * pageSize)
        .map((r) => r.id);
      const found = await this.prisma.product.findMany({ where: { id: { in: ids } }, select: cardSelect });
      rows = ids.map((id) => found.find((f) => f.id === id)!).filter(Boolean);
    } else {
      rows = await this.prisma.product.findMany({ where, select: cardSelect, orderBy: [...orderBy, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize });
    }

    const breadcrumbs = category ? [...(category.parent ? [{ name: category.parent.name, slug: category.parent.slug }] : []), { name: category.name, slug: category.slug }] : [];
    return {
      query: rawQ, category: category ? { name: category.name, slug: category.slug, children: category.children.map((c) => ({ name: c.name, slug: c.slug })), parent: category.parent ? { name: category.parent.name, slug: category.parent.slug } : null } : null,
      breadcrumbs, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)), sort, facets, items: await this.toCards(rows),
    };
  }

  private async facets(where: Prisma.ProductWhereInput) {
    const rows = await this.prisma.product.findMany({ where, select: { price: true, attributes: true, brand: { select: { name: true, slug: true } }, category: { select: { name: true, slug: true } } } });
    const count = <K extends string>(get: (r: (typeof rows)[number]) => K | K[] | undefined | null) => {
      const m = new Map<string, number>();
      for (const r of rows) { const v = get(r); for (const x of Array.isArray(v) ? v : v ? [v] : []) m.set(x, (m.get(x) ?? 0) + 1); }
      return [...m.entries()].map(([value, n]) => ({ value, count: n }));
    };
    const attr = (k: string) => (r: (typeof rows)[number]) => (r.attributes as Record<string, string | string[]>)?.[k];
    const sizeOrder = (a: string) => { const n = parseFloat(a); return Number.isFinite(n) ? n * (/TB/.test(a) ? 1024 : 1) : 0; };
    const brandMap = new Map(rows.map((r) => [r.brand.slug, r.brand.name]));
    const catMap = new Map(rows.map((r) => [r.category.slug, r.category.name]));
    const prices = rows.map((r) => r.price);
    return {
      priceRange: { min: prices.length ? Math.min(...prices) : 0, max: prices.length ? Math.max(...prices) : 0 },
      brands: count((r) => r.brand.slug).map((b) => ({ ...b, label: brandMap.get(b.value)! })).sort((a, b) => b.count - a.count),
      subcategories: count((r) => r.category.slug).map((c) => ({ ...c, label: catMap.get(c.value)! })).sort((a, b) => b.count - a.count),
      ram: count(attr('ram')).sort((a, b) => sizeOrder(a.value) - sizeOrder(b.value)),
      storage: count(attr('storage')).sort((a, b) => sizeOrder(a.value) - sizeOrder(b.value)),
      color: count(attr('color')).sort((a, b) => b.count - a.count),
      screenSize: count(attr('screenSize')).sort((a, b) => sizeOrder(a.value) - sizeOrder(b.value)),
      size: count(attr('size')),
    };
  }

  async detail(slug: string) {
    const p = await this.prisma.product.findUnique({
      where: { slug },
      include: {
        images: { orderBy: { position: 'asc' } }, brand: true, seller: { select: { id: true, displayName: true, rating: true, status: true } },
        category: { include: { parent: true } }, variants: { include: { inventory: true }, orderBy: [{ isDefault: 'desc' }, { price: 'asc' }] },
        specifications: { orderBy: { position: 'asc' } }, offers: { where: { isActive: true } }, questions: { orderBy: { helpful: 'desc' }, take: 6 },
      },
    });
    if (!p || p.status !== 'ACTIVE') throw new NotFoundException('Product not found');
    const [globalOffers, breakdown, topReviews, reviewImages, siblings, deltas] = await Promise.all([
      this.prisma.offer.findMany({ where: { productId: null, isActive: true } }),
      this.prisma.review.groupBy({ by: ['rating'], where: { productId: p.id, status: 'APPROVED' }, _count: true }),
      this.prisma.review.findMany({ where: { productId: p.id, status: 'APPROVED', NOT: { body: null } }, orderBy: [{ helpful: 'desc' }], take: 6, include: { images: true } }),
      this.prisma.reviewImage.findMany({ where: { review: { productId: p.id, status: 'APPROVED' } }, take: 12 }),
      this.siblings(p.id, (p.attributes as Record<string, string>).group),
      this.pricing.flashDeltas([p.id]),
    ]);
    const fl = deltas.get(p.id);
    const groups: Record<string, Array<{ name: string; value: string }>> = {};
    for (const s of p.specifications) (groups[s.group] ??= []).push({ name: s.name, value: s.value });
    return {
      id: p.id, slug: p.slug, title: p.title, description: p.description, highlights: p.highlights, brand: { name: p.brand.name, slug: p.brand.slug },
      seller: p.seller, mrp: p.mrp, price: this.pricing.apply(p.price, fl?.delta), discountPct: p.discountPct, flashSaleEndsAt: fl?.endsAt ?? null,
      ratingAvg: p.ratingAvg, ratingCount: p.ratingCount, reviewCount: p.reviewCount, isAssured: p.isAssured, warranty: p.warranty, returnDays: p.returnDays,
      codAvailable: p.codAvailable, deliveryDays: p.deliveryDays, videoUrl: p.videoUrl, attributes: p.attributes,
      images: p.images.map((i) => ({ url: i.url, alt: i.alt })),
      breadcrumbs: [...(p.category.parent ? [{ name: p.category.parent.name, slug: p.category.parent.slug }] : []), { name: p.category.name, slug: p.category.slug }],
      category: { id: p.categoryId, name: p.category.name, slug: p.category.slug },
      variants: p.variants.map((v) => ({ id: v.id, sku: v.sku, name: v.name, color: v.color, colorHex: v.colorHex, size: v.size, ram: v.ram, storage: v.storage, mrp: v.mrp,
        price: this.pricing.apply(v.price, fl?.delta), isDefault: v.isDefault, available: Math.max(0, (v.inventory?.quantity ?? 0) - (v.inventory?.reserved ?? 0)) })),
      specifications: Object.entries(groups).map(([group, items]) => ({ group, items })),
      offers: [...p.offers, ...globalOffers].map((o) => ({ kind: o.kind, title: o.title, description: o.description })),
      ratingBreakdown: [5, 4, 3, 2, 1].map((r) => ({ rating: r, count: breakdown.find((b) => b.rating === r)?._count ?? 0 })),
      reviews: topReviews.map((r) => this.reviewOut(r)), reviewImages: reviewImages.map((i) => i.url),
      questions: p.questions, siblings,
    };
  }

  reviewOut(r: { id: string; authorName: string; rating: number; title: string | null; body: string | null; isCertified: boolean; helpful: number; notHelpful: number; createdAt: Date; sellerReply?: string | null; images: Array<{ url: string }> }) {
    return { id: r.id, authorName: r.authorName, rating: r.rating, title: r.title, body: r.body, isCertified: r.isCertified, helpful: r.helpful, notHelpful: r.notHelpful, createdAt: r.createdAt, sellerReply: r.sellerReply ?? null, images: r.images.map((i) => i.url) };
  }

  async siblings(productId: string, group?: string) {
    if (!group) return [];
    const rows = await this.prisma.product.findMany({ where: { status: 'ACTIVE', attributes: { path: ['group'], equals: group } }, select: { id: true, slug: true, attributes: true, images: { take: 1, orderBy: { position: 'asc' } }, variants: { select: { inventory: true } } }, orderBy: { createdAt: 'asc' } });
    return rows.map((r) => { const a = r.attributes as Record<string, string>; return { id: r.id, slug: r.slug, label: a.color ?? a.pack ?? '', colorHex: a.colorHex ?? null, image: r.images[0]?.url, current: r.id === productId, inStock: r.variants.some((v) => (v.inventory?.quantity ?? 0) > 0) }; });
  }

  async similar(slug: string) {
    const p = await this.prisma.product.findUnique({ where: { slug }, select: { id: true, categoryId: true, price: true, attributes: true } });
    if (!p) throw new NotFoundException();
    const group = (p.attributes as Record<string, string>).group;
    const rows = await this.prisma.product.findMany({
      where: { status: 'ACTIVE', categoryId: p.categoryId, id: { not: p.id }, NOT: group ? { attributes: { path: ['group'], equals: group } } : undefined, price: { gte: Math.floor(p.price * 0.4), lte: Math.ceil(p.price * 2.2) } },
      select: cardSelect, orderBy: [{ ratingAvg: 'desc' }], take: 12,
    });
    return this.toCards(rows);
  }

  async boughtTogether(slug: string) {
    const p = await this.prisma.product.findUnique({ where: { slug }, select: { id: true, category: { select: { parentId: true, id: true } } } });
    if (!p) throw new NotFoundException();
    const co = await this.prisma.$queryRaw<Array<{ productId: string; n: bigint }>>(Prisma.sql`
      SELECT b."productId", count(*) n FROM "OrderItem" a JOIN "OrderItem" b ON a."orderId" = b."orderId" AND b."productId" <> a."productId"
      WHERE a."productId" = ${p.id} GROUP BY b."productId" ORDER BY n DESC LIMIT 3`);
    let ids = co.map((c) => c.productId);
    if (ids.length < 2) {
      const extra = await this.prisma.product.findMany({ where: { status: 'ACTIVE', id: { not: p.id }, category: { parentId: p.category.parentId ?? undefined }, categoryId: { not: p.category.id }, price: { lte: 5000 } }, orderBy: { popularity: 'desc' }, take: 2 - ids.length + 1, select: { id: true } });
      ids = [...ids, ...extra.map((e) => e.id)].slice(0, 2);
    }
    const rows = await this.prisma.product.findMany({ where: { id: { in: [p.id, ...ids] } }, select: cardSelect });
    const cards = await this.toCards(rows);
    return [cards.find((c) => c.id === p.id)!, ...cards.filter((c) => c.id !== p.id)];
  }
}

class ReviewDto {
  @IsInt() @Min(1) @Max(5) rating: number;
  @IsOptional() @IsString() @MaxLength(80) title?: string;
  @IsOptional() @IsString() @MaxLength(2000) body?: string;
  // Only photos uploaded through POST /me/uploads, which stores them under /uploads/reviews/.
  @IsOptional() @IsArray() @ArrayMaxSize(4) @Matches(/^\/uploads\/reviews\/[a-f0-9]{32}\.(jpg|png|webp)$/, { each: true, message: 'Upload review photos with the photo button' }) images?: string[];
}
class VoteDto { @IsBoolean() helpful: boolean }
class QuestionDto { @IsString() @Length(8, 300) question: string }

@ApiTags('catalog')
@Controller()
export class CatalogController {
  constructor(private catalog: CatalogService, private prisma: PrismaService, private delivery: DeliveryService, private cache: CacheService, @Inject(SEARCH_ENGINE) private search: SearchEngine) {}

  @Public() @Get('categories')
  categories() { return this.catalog.categoryTree(); }

  @Public() @Get('categories/:slug')
  async category(@Param('slug') slug: string) {
    const c = await this.catalog.categoryBySlug(slug);
    return { id: c.id, name: c.name, slug: c.slug, imageUrl: c.imageUrl, parent: c.parent && { name: c.parent.name, slug: c.parent.slug }, children: c.children.map((k) => ({ name: k.name, slug: k.slug, imageUrl: k.imageUrl })) };
  }

  @Public() @Get('brands')
  brands(@Query('featured') featured?: string) {
    return this.cache.wrap(`brands:${featured ?? ''}`, 600, () => this.prisma.brand.findMany({ where: featured ? { isFeatured: true } : undefined, orderBy: { name: 'asc' }, select: { id: true, name: true, slug: true, isFeatured: true, _count: { select: { products: true } } } }));
  }

  @OptionalAuth() @Get('products')
  @ApiQuery({ name: 'q', required: false }) @ApiQuery({ name: 'category', required: false }) @ApiQuery({ name: 'sort', required: false, enum: ['relevance', 'popularity', 'price_asc', 'price_desc', 'newest', 'rating', 'discount'] })
  @ApiQuery({ name: 'brand', required: false, description: 'comma separated brand slugs' }) @ApiQuery({ name: 'page', required: false })
  products(@Query() qs: Record<string, unknown>, @CurrentUser() u?: AuthUser) { return this.catalog.listing(qs, u?.id); }

  @Public() @Get('products/by-ids')
  async byIds(@Query('ids') ids: string) {
    const list = (ids || '').split(',').filter((x) => /^[a-z0-9]{6,40}$/i.test(x)).slice(0, 12);
    if (!list.length) return [];
    const rows = await this.prisma.product.findMany({ where: { id: { in: list }, status: 'ACTIVE' }, select: cardSelect });
    const cards = await this.catalog.toCards(rows);
    return list.map((id) => cards.find((c) => c.id === id)).filter(Boolean);
  }

  @Public() @Get('products/compare')
  async compare(@Query('ids') ids: string) {
    const list = (ids || '').split(',').filter(Boolean).slice(0, 4);
    if (!list.length) return [];
    const rows = await this.prisma.product.findMany({ where: { id: { in: list }, status: 'ACTIVE' }, select: { ...cardSelect, specifications: { orderBy: { position: 'asc' } } } });
    const cards = await this.catalog.toCards(rows);
    return list.map((id) => { const r = rows.find((x) => x.id === id); const c = cards.find((x) => x.id === id); return r && c ? { ...c, specifications: r.specifications.map((s) => ({ group: s.group, name: s.name, value: s.value })) } : null; }).filter(Boolean);
  }

  @Public() @Get('products/:slug')
  detail(@Param('slug') slug: string) { return this.cache.wrap(`product:${slug}`, 30, () => this.catalog.detail(slug)); }

  @Public() @Get('products/:slug/similar')
  similar(@Param('slug') slug: string) { return this.catalog.similar(slug); }

  @Public() @Get('products/:slug/bought-together')
  together(@Param('slug') slug: string) { return this.catalog.boughtTogether(slug); }

  @Public() @Get('products/:slug/reviews')
  async reviews(@Param('slug') slug: string, @Query('page') page?: string, @Query('sort') sort?: string, @Query('rating') rating?: string) {
    const p = await this.prisma.product.findUnique({ where: { slug }, select: { id: true } });
    if (!p) throw new NotFoundException();
    const pg = int(page, 1, 1, 1000);
    const where: Prisma.ReviewWhereInput = { productId: p.id, status: 'APPROVED', NOT: { body: null }, ...(Number(rating) ? { rating: Number(rating) } : {}) };
    const orderBy: Prisma.ReviewOrderByWithRelationInput = sort === 'recent' ? { createdAt: 'desc' } : sort === 'positive' ? { rating: 'desc' } : sort === 'negative' ? { rating: 'asc' } : { helpful: 'desc' };
    const [total, rows] = await Promise.all([this.prisma.review.count({ where }), this.prisma.review.findMany({ where, orderBy: [orderBy, { id: 'asc' }], skip: (pg - 1) * 10, take: 10, include: { images: true } })]);
    return { total, page: pg, pages: Math.ceil(total / 10), items: rows.map((r) => this.catalog.reviewOut(r)) };
  }

  @Post('products/:slug/reviews')
  async addReview(@Param('slug') slug: string, @Body() dto: ReviewDto, @CurrentUser() u: AuthUser) {
    const p = await this.prisma.product.findUnique({ where: { slug }, select: { id: true } });
    if (!p) throw new NotFoundException();
    const bought = await this.prisma.orderItem.count({ where: { productId: p.id, order: { userId: u.id }, status: 'DELIVERED' } });
    const images = dto.images ?? [];
    const status = bought ? 'APPROVED' : 'PENDING';
    const review = await this.prisma.review.upsert({
      where: { productId_userId: { productId: p.id, userId: u.id } },
      create: { productId: p.id, userId: u.id, authorName: u.name, rating: dto.rating, title: dto.title, body: dto.body, isCertified: bought > 0, status, images: { create: images.map((url) => ({ url })) } },
      update: { rating: dto.rating, title: dto.title, body: dto.body, status, ...(dto.images ? { images: { deleteMany: {}, create: images.map((url) => ({ url })) } } : {}) },
    });
    await this.recomputeRating(p.id);
    await this.cache.del(`product:${slug}`);
    return { id: review.id, status, message: bought ? 'Thanks! Your review is live.' : 'Thanks! Your review will appear after moderation.' };
  }

  async recomputeRating(productId: string) {
    const agg = await this.prisma.review.aggregate({ where: { productId, status: 'APPROVED' }, _avg: { rating: true }, _count: true });
    const text = await this.prisma.review.count({ where: { productId, status: 'APPROVED', NOT: { body: null } } });
    await this.prisma.product.update({ where: { id: productId }, data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count, reviewCount: text } });
  }

  @Post('reviews/:id/vote')
  async vote(@Param('id') id: string, @Body() dto: VoteDto, @CurrentUser() u: AuthUser) {
    const r = await this.prisma.review.findUnique({ where: { id } });
    if (!r) throw new NotFoundException();
    const prev = await this.prisma.reviewVote.findUnique({ where: { reviewId_userId: { reviewId: id, userId: u.id } } });
    if (prev?.helpful === dto.helpful) return { helpful: r.helpful, notHelpful: r.notHelpful };
    await this.prisma.$transaction([
      this.prisma.reviewVote.upsert({ where: { reviewId_userId: { reviewId: id, userId: u.id } }, create: { reviewId: id, userId: u.id, helpful: dto.helpful }, update: { helpful: dto.helpful } }),
      this.prisma.review.update({ where: { id }, data: dto.helpful
        ? { helpful: { increment: 1 }, ...(prev ? { notHelpful: { decrement: 1 } } : {}) }
        : { notHelpful: { increment: 1 }, ...(prev ? { helpful: { decrement: 1 } } : {}) } }),
    ]);
    const after = await this.prisma.review.findUniqueOrThrow({ where: { id } });
    return { helpful: after.helpful, notHelpful: after.notHelpful };
  }

  @Post('products/:slug/questions')
  async ask(@Param('slug') slug: string, @Body() dto: QuestionDto) {
    const p = await this.prisma.product.findUnique({ where: { slug }, select: { id: true } });
    if (!p) throw new NotFoundException();
    return this.prisma.productQuestion.create({ data: { productId: p.id, question: dto.question.trim() } });
  }

  @Public() @Get('delivery/:pincode')
  async pincode(@Param('pincode') pincode: string, @Query('productId') productId?: string) {
    const p = productId ? await this.prisma.product.findUnique({ where: { id: productId }, select: { deliveryDays: true, codAvailable: true } }) : null;
    return this.delivery.check(pincode, p?.deliveryDays ?? 4, p?.codAvailable ?? true);
  }

  // ───────── search ─────────
  @Public() @Get('search/suggest')
  async suggest(@Query('q') q = '') {
    const nq = normaliseQuery(q);
    if (nq.length < 1) return { query: q, products: [], categories: [], brands: [] };
    return this.cache.wrap(`suggest:${nq}`, 120, async () => {
      const [products, categories, brands] = await Promise.all([
        this.search.suggestProducts(nq, 6),
        this.prisma.$queryRaw<Array<{ name: string; slug: string; parent: string | null }>>(Prisma.sql`
          SELECT c.name, c.slug, p.name AS parent FROM "Category" c LEFT JOIN "Category" p ON p.id = c."parentId"
          WHERE c."isActive" AND (lower(c.name) LIKE ${'%' + nq + '%'} OR word_similarity(${nq}, lower(c.name)) > 0.5) ORDER BY word_similarity(${nq}, lower(c.name)) DESC LIMIT 3`),
        this.prisma.$queryRaw<Array<{ name: string; slug: string }>>(Prisma.sql`
          SELECT name, slug FROM "Brand" WHERE lower(name) LIKE ${nq + '%'} OR word_similarity(${nq}, lower(name)) > 0.55 ORDER BY word_similarity(${nq}, lower(name)) DESC LIMIT 3`),
      ]);
      return { query: q, products, categories, brands };
    });
  }

  @Public() @Get('search/trending')
  trending() {
    return this.cache.wrap('search:trending', 300, async () => {
      const rows = await this.prisma.$queryRaw<Array<{ query: string; n: bigint }>>(Prisma.sql`
        SELECT query, count(*) n FROM "SearchHistory" WHERE "createdAt" > now() - interval '14 days' AND length(query) > 2
        GROUP BY query ORDER BY n DESC LIMIT 8`);
      const fallback = ['iphone', 'smartphones', 'laptops', 'sneakers', 'watches', 'sofa', 'perfume', 'cricket bat'];
      const qs = rows.map((r) => r.query);
      return [...qs, ...fallback.filter((f) => !qs.includes(f))].slice(0, 8);
    });
  }

  @Get('search/history')
  async history(@CurrentUser() u: AuthUser) {
    const rows = await this.prisma.searchHistory.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'desc' }, take: 40 });
    const seen = new Set<string>();
    return rows.filter((r) => !seen.has(r.query) && seen.add(r.query)).slice(0, 8).map((r) => ({ id: r.id, query: r.query, createdAt: r.createdAt }));
  }

  @Delete('search/history')
  async clearHistory(@CurrentUser() u: AuthUser, @Query('query') query?: string) {
    await this.prisma.searchHistory.deleteMany({ where: { userId: u.id, ...(query ? { query } : {}) } });
    return { ok: true };
  }

  @Public() @Get('seo/sitemap')
  async sitemap() {
    const [products, categories] = await Promise.all([
      this.prisma.product.findMany({ where: { status: 'ACTIVE' }, select: { slug: true, updatedAt: true } }),
      this.prisma.category.findMany({ where: { isActive: true }, select: { slug: true, updatedAt: true } }),
    ]);
    return { products, categories };
  }

  @Public() @Get('search/explain')
  explain() { return { engine: 'postgres', features: ['weighted tsvector', 'prefix matching', 'pg_trgm typo tolerance'], swappable: 'Bind SEARCH_ENGINE to an Elasticsearch/OpenSearch implementation' }; }

}

@Module({
  imports: [CartModule],
  controllers: [CatalogController],
  providers: [CatalogService, { provide: SEARCH_ENGINE, useClass: PostgresSearchEngine }],
  exports: [CatalogService, SEARCH_ENGINE],
})
export class CatalogModule {}
