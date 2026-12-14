'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cx, deliveryDate, formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import type { Banner, ProductCard } from '@/lib/types';
import { AssuredBadge, Img, Price, Rating, WishHeart } from './ui';

/** Grid tile used in carousels and the grid listing layout. */
export function ProductTile({ p, compact = false, priority = false }: { p: ProductCard; compact?: boolean; priority?: boolean }) {
  return (
    <Link href={`/p/${p.slug}`} className="group relative flex h-full flex-col bg-surface p-3 transition-shadow hover:shadow-pop sm:p-4" data-testid="product-tile">
      <div className="relative mx-auto aspect-square w-full max-w-[200px]">
        <Img src={p.image} alt={p.title} sizes="(max-width: 640px) 45vw, 200px" priority={priority} className="transition-transform duration-300 group-hover:scale-[1.04]" />
        {!p.inStock && <span className="absolute inset-x-0 bottom-2 mx-auto w-fit rounded-sm bg-surface/90 px-2 py-0.5 text-xs font-medium text-[#d32f2f]">Out of stock</span>}
      </div>
      {!compact && <WishHeart productId={p.id} className="absolute right-2 top-2 sm:right-3 sm:top-3" />}
      <div className="mt-3 flex flex-1 flex-col gap-1">
        {p.isSponsored && !compact && <span className="text-2xs text-muted">Sponsored</span>}
        {!compact && <span className="truncate text-xs font-medium text-muted">{p.brand}</span>}
        <p className={cx('text-sm text-ink group-hover:text-brand', compact ? 'line-clamp-1 text-center' : 'line-clamp-2')}>{p.title}</p>
        {compact ? (
          <p className="text-center text-sm font-semibold">{p.discountPct >= 10 ? `Min. ${Math.floor(p.discountPct / 10) * 10}% Off` : `From ${formatINR(p.price)}`}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2"><Rating value={p.ratingAvg} count={p.ratingCount} />{p.isAssured && <AssuredBadge />}</div>
            <Price price={p.price} mrp={p.mrp} />
            {p.flashSaleEndsAt && <span className="text-xs font-medium text-buy">Deal of the Day</span>}
          </>
        )}
      </div>
    </Link>
  );
}

/** List-row layout used on search results (Flipkart style for electronics/mobiles). */
export function ProductRow({ p }: { p: ProductCard }) {
  const { compare, toggleCompare } = useUI();
  const inCompare = compare.some((c) => c.id === p.id);
  return (
    <div className="group relative flex gap-4 border-b border-line bg-surface px-4 py-6 hover:shadow-pop sm:gap-6 sm:px-6" data-testid="product-row">
      <div className="flex w-28 shrink-0 flex-col items-center sm:w-[200px]">
        <Link href={`/p/${p.slug}`} className="relative block aspect-square w-full" aria-label={p.title}><Img src={p.image} alt={p.title} sizes="200px" /></Link>
        <label className="mt-3 hidden items-center gap-2 text-sm sm:flex">
          <input type="checkbox" checked={inCompare} onChange={() => toggleCompare({ id: p.id, title: p.title, image: p.image })} className="h-4 w-4 accent-brand" /> Add to Compare
        </label>
      </div>
      <WishHeart productId={p.id} className="absolute left-3 top-4 shadow-none sm:left-auto sm:right-4" />
      <Link href={`/p/${p.slug}`} className="flex min-w-0 flex-1 flex-col gap-4 md:flex-row">
        <div className="min-w-0 flex-1">
          {p.isSponsored && <span className="text-xs text-muted">Sponsored</span>}
          <h2 className="text-base font-medium text-ink group-hover:text-brand sm:text-lg">{p.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2"><Rating value={p.ratingAvg} /><span className="text-sm font-medium text-muted">{p.ratingCount.toLocaleString('en-IN')} Ratings &amp; {p.reviewCount.toLocaleString('en-IN')} Reviews</span></div>
          <ul className="mt-3 hidden list-disc space-y-1 pl-4 text-sm text-ink/90 sm:block">{p.highlights.slice(0, 5).map((h) => <li key={h}>{h}</li>)}</ul>
        </div>
        <div className="shrink-0 md:w-[220px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-[22px] font-medium sm:text-[25px]">{formatINR(p.price)}</span>{p.isAssured && <AssuredBadge />}</div>
          {p.mrp > p.price && <div className="flex items-center gap-2 text-sm"><span className="text-muted line-through">{formatINR(p.mrp)}</span><span className="font-medium text-good">{p.discountPct}% off</span></div>}
          <p className="mt-1 text-xs">{p.inStock ? <>Free delivery by <b>{deliveryDate(p.deliveryDays)}</b></> : <span className="font-medium text-[#d32f2f]">Currently unavailable</span>}</p>
          {p.flashSaleEndsAt ? <p className="mt-1 text-xs font-medium text-buy">Deal of the Day</p> : <p className="mt-1 text-xs font-medium text-good">Bank Offer</p>}
        </div>
      </Link>
    </div>
  );
}

export function Carousel({ children, className, itemClass = 'w-[44%] xs:w-[42%] sm:w-[30%] md:w-[22%] lg:w-[16.66%]' }: { children: ReactNode[]; className?: string; itemClass?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: true, right: false });
  const update = () => { const el = ref.current; if (!el) return; setEdge({ left: el.scrollLeft < 8, right: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 }); };
  useEffect(update, [children.length]);
  const by = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.9, behavior: 'smooth' });
  return (
    <div className={cx('group/car relative', className)}>
      <div ref={ref} onScroll={update} className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto scroll-smooth">
        {children.map((c, i) => <div key={i} className={cx('shrink-0 snap-start', itemClass)}>{c}</div>)}
      </div>
      {!edge.left && <button aria-label="Previous" onClick={() => by(-1)} className="absolute left-0 top-1/2 z-10 hidden h-24 w-11 -translate-y-1/2 place-items-center rounded-r-md bg-surface/95 shadow-pop md:grid"><ChevronLeft className="h-6 w-6" /></button>}
      {!edge.right && <button aria-label="Next" onClick={() => by(1)} className="absolute right-0 top-1/2 z-10 hidden h-24 w-11 -translate-y-1/2 place-items-center rounded-l-md bg-surface/95 shadow-pop md:grid"><ChevronRight className="h-6 w-6" /></button>}
    </div>
  );
}

export function BannerCard({ b, priority, tall = false }: { b: Banner; priority?: boolean; tall?: boolean }) {
  return (
    <Link href={b.href} className={cx('relative flex h-full w-full overflow-hidden rounded-xl', tall ? 'min-h-[180px]' : '')} style={{ background: b.bgColor, color: b.textColor }} aria-label={`${b.title}. ${b.subtitle ?? ''}`}>
      <div className="relative z-10 flex w-[55%] flex-col justify-center gap-1.5 p-4 sm:p-6">
        <span className="w-fit rounded-sm px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide" style={{ background: b.textColor, color: b.bgColor }}>Kartzy deals</span>
        <p className="text-lg font-extrabold leading-tight sm:text-[26px]">{b.title}</p>
        {b.subtitle && <p className="text-xs opacity-90 sm:text-sm">{b.subtitle}</p>}
        {b.ctaLabel && <span className="mt-1 w-fit rounded-full px-3 py-1 text-xs font-semibold" style={{ background: b.textColor, color: b.bgColor }}>{b.ctaLabel} →</span>}
      </div>
      <div className="absolute inset-y-3 right-3 w-[42%] rounded-lg bg-white/95 sm:inset-y-4 sm:right-4">
        <Img src={b.imageUrl} alt="" sizes="220px" priority={priority} className="p-2" />
      </div>
    </Link>
  );
}

export function HeroCarousel({ banners }: { banners: Banner[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  // Number of distinct scroll positions: on wide screens several banners are visible at once,
  // so the last few can never be the "first" one; only reachable positions get a dot.
  const [stops, setStops] = useState(banners.length);
  const measure = () => {
    const el = ref.current; if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const kids = Array.from(el.children) as HTMLElement[];
    const k = kids.findIndex((c) => c.offsetLeft - (kids[0]?.offsetLeft ?? 0) >= max - 2);
    setStops(k === -1 ? banners.length : k + 1);
  };
  useEffect(() => {
    measure();
    const el = ref.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [banners.length]);
  const go = (i: number) => {
    const el = ref.current; if (!el) return;
    const n = ((i % stops) + stops) % stops;
    const kids = Array.from(el.children) as HTMLElement[];
    const child = kids[n];
    if (child) el.scrollTo({ left: child.offsetLeft - (kids[0]?.offsetLeft ?? 0), behavior: 'smooth' });
    setIdx(n);
  };
  useEffect(() => {
    if (paused || stops < 2) return;
    const t = setInterval(() => go(idx + 1), 4000);
    return () => clearInterval(t);
  });
  const onScroll = () => {
    const el = ref.current; if (!el) return;
    const w = (el.children[0] as HTMLElement)?.offsetWidth || 1;
    setIdx(Math.min(stops - 1, Math.round(el.scrollLeft / (w + 16))));
  };
  if (!banners.length) return null;
  return (
    <section aria-roledescription="carousel" aria-label="Offers" className="relative" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onTouchStart={() => setPaused(true)}>
      <div ref={ref} onScroll={onScroll} className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto">
        {banners.map((b, i) => (
          <div key={b.id} className="h-[170px] w-[88%] shrink-0 snap-start sm:h-[200px] sm:w-[60%] lg:h-[224px] lg:w-[calc((100%-32px)/2.5)]" aria-roledescription="slide" aria-label={`${i + 1} of ${banners.length}`}>
            <BannerCard b={b} priority={i < 2} />
          </div>
        ))}
      </div>
      <button aria-label="Previous banner" onClick={() => go(idx - 1)} className="absolute left-0 z-10 top-[calc(50%-12px)] hidden h-24 w-10 -translate-y-1/2 place-items-center rounded-r-md bg-surface/90 shadow-pop md:grid"><ChevronLeft /></button>
      <button aria-label="Next banner" onClick={() => go(idx + 1)} className="absolute right-0 z-10 top-[calc(50%-12px)] hidden h-24 w-10 -translate-y-1/2 place-items-center rounded-l-md bg-surface/90 shadow-pop md:grid"><ChevronRight /></button>
      <div className="mt-1 flex justify-center" role="tablist" aria-label="Choose banner">
        {banners.slice(0, stops).map((b, i) => (
          <button key={b.id} role="tab" aria-selected={i === idx} aria-label={`Banner ${i + 1}`} onClick={() => go(i)} className="grid h-6 min-w-6 place-items-center px-0.5">
            <span className={cx('block h-1.5 rounded-full transition-all', i === idx ? 'w-4 bg-ink/70' : 'w-1.5 bg-ink/20')} />
          </button>
        ))}
      </div>
    </section>
  );
}

export function SectionCard({ title, viewAll, children, right, bg, className }: { title: string; viewAll?: string | null; children: ReactNode; right?: ReactNode; bg?: string | null; className?: string }) {
  return (
    <section className={cx('overflow-hidden rounded-xl bg-surface', className)} style={bg ? { background: bg } : undefined}>
      <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-4">
          <h2 className="section-title truncate text-lg sm:text-[22px]">{title}</h2>
          {right}
        </div>
        {viewAll && <Link href={viewAll} aria-label={`View all ${title}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-white"><ChevronRight className="h-5 w-5" /></Link>}
      </div>
      {children}
    </section>
  );
}
