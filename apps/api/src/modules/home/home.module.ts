import { Controller, Get, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@kartzy/database';
import { CacheService, PrismaService, Public } from '../../common/core';
import { CatalogModule, CatalogService, cardSelect } from '../catalog/catalog.module';

const SORTS: Record<string, Prisma.ProductOrderByWithRelationInput> = {
  popularity: { popularity: 'desc' }, discount: { discountPct: 'desc' }, rating: { ratingAvg: 'desc' }, newest: { createdAt: 'desc' }, price_asc: { price: 'asc' },
};

/** Homepage: banners + admin-configurable sections, resolved server side and cached. */
@ApiTags('home')
@Controller('home')
export class HomeController {
  constructor(private prisma: PrismaService, private cache: CacheService, private catalog: CatalogService) {}

  @Public() @Get()
  home() { return this.cache.wrap('home:v1', 60, () => this.build()); }

  private async build() {
    const now = new Date();
    const activeBanner = { isActive: true, OR: [{ startsAt: null }, { startsAt: { lte: now } }], AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] };
    const [banners, sections] = await Promise.all([
      this.prisma.banner.findMany({ where: activeBanner, orderBy: { position: 'asc' } }),
      this.prisma.homeSection.findMany({ where: { isActive: true }, orderBy: { position: 'asc' } }),
    ]);
    const resolved = [];
    for (const s of sections) {
      const q = s.query as { category?: string; sort?: string; limit?: number; placement?: string };
      const base = { id: s.id, title: s.title, subtitle: s.subtitle, kind: s.kind, viewAll: s.viewAll, bgColor: s.bgColor };
      if (s.kind === 'PRODUCT_CAROUSEL') {
        const where: Prisma.ProductWhereInput = { status: 'ACTIVE' };
        if (q.category) where.categoryId = { in: await this.catalog.subtreeIds(q.category).catch(() => [-1]) };
        const rows = await this.prisma.product.findMany({ where, select: cardSelect, orderBy: [SORTS[q.sort ?? 'popularity'] ?? SORTS.popularity, { id: 'asc' }], take: q.limit ?? 12 });
        resolved.push({ ...base, products: await this.catalog.toCards(rows) });
      } else if (s.kind === 'CATEGORY_GRID') {
        const parent = q.category ? await this.prisma.category.findUnique({ where: { slug: q.category }, include: { children: { where: { isActive: true }, orderBy: { position: 'asc' }, take: q.limit ?? 6 } } }) : null;
        const tiles = [];
        for (const c of parent?.children ?? []) {
          const best = await this.prisma.product.findFirst({ where: { categoryId: c.id, status: 'ACTIVE' }, orderBy: { discountPct: 'desc' }, select: { price: true, discountPct: true, images: { take: 1, orderBy: { position: 'asc' } } } });
          if (best) tiles.push({ name: c.name, slug: c.slug, image: best.images[0]?.url ?? c.imageUrl, offer: best.discountPct >= 10 ? `Min. ${Math.floor(best.discountPct / 10) * 10}% Off` : `From ₹${best.price.toLocaleString('en-IN')}` });
        }
        resolved.push({ ...base, tiles });
      } else if (s.kind === 'FLASH_SALE') {
        const sale = await this.prisma.flashSale.findFirst({ where: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } }, include: { items: { include: { product: { select: cardSelect } } } }, orderBy: { endsAt: 'asc' } });
        if (!sale) continue;
        resolved.push({ ...base, title: sale.title, endsAt: sale.endsAt, products: await this.catalog.toCards(sale.items.map((i) => i.product)) });
      } else if (s.kind === 'BANNER_STRIP') {
        resolved.push({ ...base, banners: banners.filter((b) => b.placement === (q.placement ?? 'STRIP')) });
      } else if (s.kind === 'BRAND_ROW') {
        const brands = await this.prisma.brand.findMany({ where: { isFeatured: true }, take: q.limit ?? 12, include: { products: { take: 1, where: { status: 'ACTIVE' }, orderBy: { popularity: 'desc' }, select: { discountPct: true, images: { take: 1, orderBy: { position: 'asc' } } } } } });
        resolved.push({ ...base, brands: brands.filter((b) => b.products.length).map((b) => ({ name: b.name, slug: b.slug, image: b.products[0].images[0]?.url, offer: `Up to ${Math.max(10, b.products[0].discountPct)}% Off` })) });
      } else {
        resolved.push(base); // SERVICES, RECOMMENDED, RECENTLY_VIEWED: rendered/fetched on the client
      }
    }
    return { hero: banners.filter((b) => b.placement === 'HERO'), sections: resolved, generatedAt: now };
  }
}

@Module({ imports: [CatalogModule], controllers: [HomeController] })
export class HomeModule {}
