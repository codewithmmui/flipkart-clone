'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BadgePercent, CreditCard, Gift, Landmark, ShieldCheck, Smartphone, Truck, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import { useUI } from '@/lib/store';
import type { HomeSection, ProductCard } from '@/lib/types';
import { BannerCard, Carousel, SectionCard, ProductTile } from './product';
import { Countdown, Img, Skeleton } from './ui';

function ProductRail({ products, compact }: { products: ProductCard[]; compact?: boolean }) {
  return (
    <div className="px-2 pb-3 sm:px-3">
      <Carousel>{products.map((p, i) => <ProductTile key={p.id} p={p} compact={compact} priority={i < 2 && false} />)}</Carousel>
    </div>
  );
}

function RailSkeleton() {
  return <div className="flex gap-3 px-4 pb-4">{Array.from({ length: 6 }, (_, i) => <div key={i} className="w-[44%] shrink-0 sm:w-[16%]"><Skeleton className="aspect-square w-full" /><Skeleton className="mt-3 h-3 w-3/4" /><Skeleton className="mt-2 h-3 w-1/2" /></div>)}</div>;
}

function ClientRail({ s, kind }: { s: HomeSection; kind: 'RECOMMENDED' | 'RECENTLY_VIEWED' }) {
  const { data: me, isLoading: meLoading } = useMe();
  const viewed = useUI((x) => x.viewed);
  const q = useQuery({
    queryKey: ['home-rail', kind, me?.id ?? 'guest', kind === 'RECENTLY_VIEWED' && !me ? viewed.join(',') : ''],
    enabled: !meLoading,
    queryFn: async () => {
      if (kind === 'RECOMMENDED') return me ? api<ProductCard[]>('/me/recommendations') : api<{ items: ProductCard[] }>('/products?sort=rating&inStock=1').then((r) => r.items.slice(0, 12));
      if (me) return api<ProductCard[]>('/me/recently-viewed');
      return viewed.length ? api<ProductCard[]>(`/products/by-ids?ids=${viewed.join(',')}`) : [];
    },
    staleTime: 60_000,
  });
  if (q.isLoading || meLoading) return <SectionCard title={s.title}><RailSkeleton /></SectionCard>;
  if (!q.data?.length) return null;
  return <SectionCard title={s.title} viewAll={kind === 'RECENTLY_VIEWED' ? null : s.viewAll}><ProductRail products={q.data} /></SectionCard>;
}

const SERVICES = [
  { icon: Wallet, label: 'Kartzy Pay Later', sub: 'Demo credit line', href: '/pages/payments' },
  { icon: CreditCard, label: 'EMI on Cards', sub: 'No-cost EMI (simulated)', href: '/pages/payments' },
  { icon: Gift, label: 'Gift Cards', sub: 'Redeem & check balance', href: '/account/gift-cards' },
  { icon: Smartphone, label: 'UPI Payments', sub: 'Sandbox checkout', href: '/pages/payments' },
  { icon: Landmark, label: 'Bank Offers', sub: 'Instant discount demo', href: '/deals' },
  { icon: Truck, label: 'Track Orders', sub: 'Live timeline', href: '/account/orders' },
  { icon: BadgePercent, label: 'Coupons', sub: 'SAVE10, WELCOME100', href: '/account/rewards' },
  { icon: ShieldCheck, label: 'Kartzy Assured', sub: 'Quality checked', href: '/search?assured=1' },
];

export function HomeSectionView({ s }: { s: HomeSection }) {
  switch (s.kind) {
    case 'PRODUCT_CAROUSEL':
      if (!s.products?.length) return null;
      return <SectionCard title={s.title} viewAll={s.viewAll} bg={s.bgColor}><ProductRail products={s.products} /></SectionCard>;
    case 'FLASH_SALE':
      if (!s.products?.length) return null;
      return (
        <SectionCard title={s.title} viewAll={s.viewAll ?? '/deals'} right={s.endsAt ? <span className="hidden items-center gap-2 rounded-md bg-[#fff1f0] px-2 py-1 text-xs font-semibold text-[#d32f2f] sm:inline-flex">⏱ <Countdown endsAt={s.endsAt} /></span> : null}>
          {s.endsAt && <p className="-mt-1 px-4 pb-2 text-xs font-semibold text-[#d32f2f] sm:hidden">⏱ <Countdown endsAt={s.endsAt} /></p>}
          <ProductRail products={s.products} />
        </SectionCard>
      );
    case 'CATEGORY_GRID':
      if (!s.tiles?.length) return null;
      return (
        <SectionCard title={s.title} viewAll={s.viewAll}>
          <div className="grid grid-cols-2 gap-2 p-3 pt-1 sm:grid-cols-3 sm:gap-3 sm:p-4 sm:pt-1 lg:grid-cols-6">
            {s.tiles.map((t) => (
              <Link key={t.slug} href={`/c/${t.slug}`} className="group flex flex-col rounded-lg border border-line p-3 hover:shadow-pop">
                <span className="relative mx-auto aspect-square w-full max-w-[150px]"><Img src={t.image} alt={t.name} sizes="150px" className="transition-transform group-hover:scale-105" /></span>
                <span className="mt-2 truncate text-center text-sm">{t.name}</span>
                <span className="text-center text-sm font-semibold">{t.offer}</span>
              </Link>
            ))}
          </div>
        </SectionCard>
      );
    case 'BANNER_STRIP':
      if (!s.banners?.length) return null;
      return (
        <section aria-label={s.title} className="grid gap-3 sm:grid-cols-3">
          {s.banners.map((b) => <div key={b.id} className="h-[160px] sm:h-[190px]"><BannerCard b={b} /></div>)}
        </section>
      );
    case 'BRAND_ROW':
      if (!s.brands?.length) return null;
      return (
        <SectionCard title={s.title} viewAll={s.viewAll}>
          <div className="px-2 pb-3 sm:px-3">
            <Carousel itemClass="w-[40%] sm:w-[25%] lg:w-[16.66%]">
              {s.brands.map((b) => (
                <Link key={b.slug} href={`/search?q=${encodeURIComponent(b.name)}&brand=${b.slug}`} className="group mx-1 flex flex-col items-center rounded-lg border border-line p-3 hover:shadow-pop">
                  <span className="relative aspect-square w-full max-w-[140px]"><Img src={b.image} alt={b.name} sizes="140px" /></span>
                  <span className="mt-2 text-sm font-semibold">{b.name}</span>
                  <span className="text-xs text-good">{b.offer}</span>
                </Link>
              ))}
            </Carousel>
          </div>
        </SectionCard>
      );
    case 'SERVICES':
      return (
        <SectionCard title={s.title}>
          <div className="grid grid-cols-2 gap-2 p-3 pt-1 sm:grid-cols-4 sm:p-4 sm:pt-1 lg:grid-cols-8">
            {SERVICES.map((x) => (
              <Link key={x.label} href={x.href} className="flex flex-col items-center gap-2 rounded-lg bg-page/60 px-2 py-4 text-center hover:bg-brand-light dark:hover:bg-white/10">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-surface text-brand shadow-card"><x.icon className="h-5 w-5" /></span>
                <span className="text-xs font-semibold">{x.label}</span>
                <span className="text-2xs text-muted">{x.sub}</span>
              </Link>
            ))}
          </div>
        </SectionCard>
      );
    case 'RECOMMENDED':
    case 'RECENTLY_VIEWED':
      return <ClientRail s={s} kind={s.kind} />;
    default:
      return null;
  }
}
