'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { ArrowDownUp, ChevronDown, ChevronUp, LayoutGrid, List, SlidersHorizontal, Star, X } from 'lucide-react';
import { SORT_OPTIONS } from '@kartzy/shared';
import { cx, formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import type { Facet, Listing } from '@/lib/types';
import { ProductRow, ProductTile } from './product';
import { Breadcrumbs, Empty, Img, Pager, Sheet } from './ui';

const MULTI = ['brand', 'subcategory', 'ram', 'storage', 'color', 'screenSize', 'size'] as const;
const FLAGS: Array<[string, string]> = [['inStock', 'Exclude Out of Stock'], ['assured', 'Kartzy Assured'], ['cod', 'Cash on Delivery'], ['fastDelivery', 'Delivery in 3 days']];
const PRICE_STEPS = [0, 500, 1000, 2000, 5000, 10000, 20000, 30000, 50000, 75000, 100000, 150000];

function useFilterNav() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (mut: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(params.toString());
    mut(p);
    p.delete('page');
    start(() => router.push(`${pathname}?${p.toString()}`, { scroll: false }));
  };
  const toggle = (key: string, value: string) => set((p) => {
    const cur = (p.get(key) ?? '').split(',').filter(Boolean);
    const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
    if (next.length) p.set(key, next.join(',')); else p.delete(key);
  });
  const single = (key: string, value: string | null) => set((p) => { if (value) p.set(key, value); else p.delete(key); });
  return { params, set, toggle, single, pending };
}

function FacetGroup({ title, name, facets, open: initial = true }: { title: string; name: string; facets: Facet[]; open?: boolean }) {
  const { params, toggle } = useFilterNav();
  const [open, setOpen] = useState(initial);
  const [more, setMore] = useState(false);
  const [q, setQ] = useState('');
  const selected = (params.get(name) ?? '').split(',').filter(Boolean);
  if (!facets.length) return null;
  const filtered = facets.filter((f) => (f.label ?? f.value).toLowerCase().includes(q.toLowerCase()));
  const shown = more ? filtered : filtered.slice(0, 6);
  return (
    <div className="border-b border-line px-4 py-3">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-xs font-medium uppercase tracking-wide" aria-expanded={open}>
        {title}{open ? <ChevronUp className="h-4 w-4 text-muted" /> : <ChevronDown className="h-4 w-4 text-muted" />}
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          {facets.length > 8 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${title}`} className="h-8 w-full border-b border-line bg-transparent text-sm outline-none focus:border-brand" />}
          {shown.map((f) => (
            <label key={f.value} className="flex cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={selected.includes(f.value)} onChange={() => toggle(name, f.value)} />
              <span className="flex-1 truncate">{f.label ?? f.value}</span><span className="text-xs text-muted">{f.count}</span>
            </label>
          ))}
          {filtered.length > 6 && <button onClick={() => setMore(!more)} className="text-xs font-medium text-brand">{more ? 'Show less' : `${filtered.length - 6} MORE`}</button>}
        </div>
      )}
    </div>
  );
}

function PriceFilter({ range }: { range: { min: number; max: number } }) {
  const { params, set } = useFilterNav();
  const steps = PRICE_STEPS.filter((s) => s <= range.max * 1.2);
  const min = params.get('minPrice') ?? '';
  const max = params.get('maxPrice') ?? '';
  return (
    <div className="border-b border-line px-4 py-4">
      <div className="mb-3 flex items-center justify-between"><span className="text-xs font-medium uppercase tracking-wide">Price</span>{(min || max) && <button className="text-xs text-brand" onClick={() => set((p) => { p.delete('minPrice'); p.delete('maxPrice'); })}>Clear</button>}</div>
      <div className="flex items-center gap-2">
        <select aria-label="Minimum price" value={min} onChange={(e) => set((p) => (e.target.value ? p.set('minPrice', e.target.value) : p.delete('minPrice')))} className="h-8 flex-1 rounded-sm border border-line bg-surface px-1 text-sm">
          <option value="">Min</option>{steps.filter((s) => s > 0).map((s) => <option key={s} value={s}>{formatINR(s)}</option>)}
        </select>
        <span className="text-xs text-muted">to</span>
        <select aria-label="Maximum price" value={max} onChange={(e) => set((p) => (e.target.value ? p.set('maxPrice', e.target.value) : p.delete('maxPrice')))} className="h-8 flex-1 rounded-sm border border-line bg-surface px-1 text-sm">
          <option value="">{formatINR(Math.ceil(range.max / 1000) * 1000)}+</option>{steps.filter((s) => s > 0).map((s) => <option key={s} value={s}>{formatINR(s)}</option>)}
        </select>
      </div>
    </div>
  );
}

function Filters({ listing }: { listing: Listing }) {
  const { params, set, single } = useFilterNav();
  const f = listing.facets;
  const active = [...MULTI.flatMap((k) => (params.get(k) ?? '').split(',').filter(Boolean).map((v) => ({ k, v, label: k === 'brand' ? f.brands.find((b) => b.value === v)?.label ?? v : k === 'subcategory' ? f.subcategories.find((b) => b.value === v)?.label ?? v : v }))),
    ...(['rating', 'discount'] as const).filter((k) => params.get(k)).map((k) => ({ k, v: params.get(k)!, label: k === 'rating' ? `${params.get(k)}★ & above` : `${params.get(k)}% or more` })),
    ...FLAGS.filter(([k]) => params.get(k)).map(([k, l]) => ({ k, v: '1', label: l }))];
  const clearAll = () => set((p) => { [...MULTI, 'rating', 'discount', 'minPrice', 'maxPrice', ...FLAGS.map(([k]) => k)].forEach((k) => p.delete(k)); });
  return (
    <div className="bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-lg font-medium">Filters</h2>
        {active.length > 0 && <button onClick={clearAll} className="text-xs font-medium uppercase text-brand">Clear all</button>}
      </div>
      {active.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-b border-line px-4 py-3">
          {active.map((a) => (
            <button key={a.k + a.v} onClick={() => (MULTI as readonly string[]).includes(a.k) ? set((p) => { const n = (p.get(a.k) ?? '').split(',').filter((x) => x && x !== a.v); if (n.length) p.set(a.k, n.join(',')); else p.delete(a.k); }) : single(a.k, null)} className="flex items-center gap-1 rounded-sm bg-page px-2 py-1 text-xs hover:line-through">
              <X className="h-3 w-3" />{a.label}
            </button>
          ))}
        </div>
      )}
      {listing.category && (listing.category.children.length > 0 || listing.category.parent) && (
        <div className="border-b border-line px-4 py-3">
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide">Categories</h3>
          {listing.category.parent && <Link href={`/c/${listing.category.parent.slug}`} className="block py-1 text-sm text-muted hover:text-brand">‹ {listing.category.parent.name}</Link>}
          <p className="py-1 text-sm font-medium">{listing.category.name}</p>
          {listing.category.children.map((c) => <Link key={c.slug} href={`/c/${c.slug}`} className="block py-1 pl-3 text-sm text-ink/80 hover:text-brand">{c.name}</Link>)}
        </div>
      )}
      <PriceFilter range={f.priceRange} />
      {!listing.category?.parent && <FacetGroup title="Category" name="subcategory" facets={f.subcategories} open={!listing.category} />}
      <FacetGroup title="Brand" name="brand" facets={f.brands} />
      <div className="border-b border-line px-4 py-3">
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wide">Customer Ratings</h3>
        {[4, 3].map((r) => (
          <label key={r} className="flex cursor-pointer items-center gap-3 py-1 text-sm">
            <input type="radio" name="rating" className="h-4 w-4 accent-brand" checked={params.get('rating') === String(r)} onChange={() => single('rating', String(r))} />{r}<Star className="-ml-2 h-3 w-3" fill="currentColor" /> & above
          </label>
        ))}
      </div>
      <div className="border-b border-line px-4 py-3">
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wide">Discount</h3>
        {[50, 40, 30, 20, 10].map((d) => (
          <label key={d} className="flex cursor-pointer items-center gap-3 py-1 text-sm">
            <input type="radio" name="discount" className="h-4 w-4 accent-brand" checked={params.get('discount') === String(d)} onChange={() => single('discount', String(d))} />{d}% or more
          </label>
        ))}
      </div>
      <div className="border-b border-line px-4 py-3">
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wide">Availability &amp; Delivery</h3>
        {FLAGS.map(([k, l]) => (
          <label key={k} className="flex cursor-pointer items-center gap-3 py-1 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-brand" checked={!!params.get(k)} onChange={() => single(k, params.get(k) ? null : '1')} />{l}
          </label>
        ))}
      </div>
      <FacetGroup title="RAM" name="ram" facets={f.ram} />
      <FacetGroup title="Internal Storage" name="storage" facets={f.storage} />
      <FacetGroup title="Screen Size" name="screenSize" facets={f.screenSize} open={false} />
      <FacetGroup title="Size" name="size" facets={f.size} />
      <FacetGroup title="Color" name="color" facets={f.color} open={false} />
    </div>
  );
}

function CompareBar() {
  const { compare, toggleCompare, clearCompare } = useUI();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !compare.length) return null;
  return (
    <div className="fixed bottom-16 right-2 z-40 w-[300px] rounded-md bg-surface shadow-pop md:bottom-4 md:right-4">
      <div className="flex items-center justify-between rounded-t-md bg-brand px-3 py-2 text-sm font-medium text-white">COMPARE ({compare.length}) <button onClick={clearCompare} aria-label="Clear compare"><X className="h-4 w-4" /></button></div>
      <ul className="max-h-40 overflow-auto">{compare.map((c) => <li key={c.id} className="flex items-center gap-2 border-b border-line px-3 py-2 text-xs"><span className="relative h-8 w-8 shrink-0"><Img src={c.image} alt="" sizes="32px" /></span><span className="line-clamp-2 flex-1">{c.title}</span><button aria-label="Remove" onClick={() => toggleCompare(c)}><X className="h-3 w-3" /></button></li>)}</ul>
      <Link href="/compare" className="m-2 block rounded-sm bg-buy py-2 text-center text-sm font-semibold text-white">COMPARE</Link>
    </div>
  );
}

export function ListingView({ listing, title }: { listing: Listing; title: string }) {
  const { params, single, pending } = useFilterNav();
  const pathname = usePathname();
  const [sheet, setSheet] = useState<'filter' | 'sort' | null>(null);
  const defaultLayout = listing.category && ['mobiles', 'smartphones', 'electronics', 'laptops', 'tablets', 'televisions'].includes(listing.category.slug) || (!listing.category && listing.query) ? 'list' : 'grid';
  const [layout, setLayout] = useState<'grid' | 'list'>(defaultLayout);
  useEffect(() => setLayout(defaultLayout), [defaultLayout]);
  const sort = params.get('sort') ?? 'relevance';
  const href = (p: number) => { const q = new URLSearchParams(params.toString()); q.set('page', String(p)); return `${pathname}?${q.toString()}`; };
  const crumbs = [{ name: 'Home', href: '/' }, ...listing.breadcrumbs.map((b) => ({ name: b.name, href: `/c/${b.slug}` })), ...(listing.query ? [{ name: `Search results for "${listing.query}"` }] : [])];
  const from = (listing.page - 1) * listing.pageSize + 1;
  const to = Math.min(listing.total, listing.page * listing.pageSize);
  const sortLabel = useMemo(() => SORT_OPTIONS.find((s) => s.value === sort)?.label ?? 'Relevance', [sort]);

  return (
    <div className="container-site py-2 lg:py-3">
      <div className="flex gap-2">
        <aside className="hidden w-[270px] shrink-0 self-start lg:block"><Filters listing={listing} /></aside>
        <section className={cx('min-w-0 flex-1 bg-surface transition-opacity', pending && 'opacity-60')} aria-busy={pending}>
          <div className="border-b border-line px-4 pb-0 pt-3">
            <Breadcrumbs items={crumbs} />
            <h1 className="mt-2 text-base font-medium">
              {title} <span className="text-xs font-normal text-muted">(Showing {listing.total ? `${from} – ${to}` : 0} products of {listing.total.toLocaleString('en-IN')} products)</span>
            </h1>
            <div className="no-scrollbar mt-2 hidden items-center gap-5 overflow-x-auto whitespace-nowrap text-sm lg:flex">
              <span className="font-medium">Sort By</span>
              {SORT_OPTIONS.map((s) => (
                <button key={s.value} onClick={() => single('sort', s.value === 'relevance' ? null : s.value)} className={cx('border-b-2 pb-2 pt-1', sort === s.value ? 'border-brand font-medium text-brand' : 'border-transparent hover:text-brand')}>{s.label}</button>
              ))}
              <span className="ml-auto flex gap-1 pb-1">
                <button aria-label="Grid view" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')} className={cx('rounded p-1', layout === 'grid' ? 'text-brand' : 'text-muted')}><LayoutGrid className="h-5 w-5" /></button>
                <button aria-label="List view" aria-pressed={layout === 'list'} onClick={() => setLayout('list')} className={cx('rounded p-1', layout === 'list' ? 'text-brand' : 'text-muted')}><List className="h-5 w-5" /></button>
              </span>
            </div>
          </div>
          {/* Mobile sort/filter bar */}
          <div className="sticky top-14 z-30 grid grid-cols-2 border-b border-line bg-surface text-sm lg:hidden">
            <button onClick={() => setSheet('sort')} className="flex items-center justify-center gap-2 border-r border-line py-3"><ArrowDownUp className="h-4 w-4" />Sort <span className="truncate text-xs text-muted">{sortLabel}</span></button>
            <button onClick={() => setSheet('filter')} className="flex items-center justify-center gap-2 py-3"><SlidersHorizontal className="h-4 w-4" />Filter</button>
          </div>

          {listing.items.length === 0 ? (
            <Empty
              image={<svg viewBox="0 0 120 90" className="h-32" aria-hidden><rect x="10" y="10" width="80" height="60" rx="6" fill="#e7f0ff" /><circle cx="78" cy="58" r="18" fill="none" stroke="#2874f0" strokeWidth="6" /><path d="m91 71 16 14" stroke="#2874f0" strokeWidth="8" strokeLinecap="round" /></svg>}
              title="Sorry, no results found!"
              text="Please check the spelling or try searching for something else. You can also clear the filters you applied."
              action={<Link href="/" className="btn-primary px-8">Continue shopping</Link>}
            />
          ) : layout === 'list' ? (
            <div>{listing.items.map((p) => <ProductRow key={p.id} p={p} />)}</div>
          ) : (
            <div className="grid grid-cols-2 gap-px bg-line/60 sm:grid-cols-3 xl:grid-cols-4">{listing.items.map((p, i) => <ProductTile key={p.id} p={p} priority={i < 4} />)}</div>
          )}
          <Pager page={listing.page} pages={listing.pages} href={href} />
        </section>
      </div>
      <Sheet open={sheet === 'filter'} onClose={() => setSheet(null)} title="Filters">
        <Filters listing={listing} />
        <div className="sticky bottom-0 border-t border-line bg-surface p-3"><button onClick={() => setSheet(null)} className="btn-primary h-11 w-full">Show {listing.total} results</button></div>
      </Sheet>
      <Sheet open={sheet === 'sort'} onClose={() => setSheet(null)} title="Sort by">
        <ul className="py-2">
          {SORT_OPTIONS.map((s) => (
            <li key={s.value}><label className="flex cursor-pointer items-center justify-between px-4 py-3 text-sm">{s.label}<input type="radio" name="msort" className="h-4 w-4 accent-brand" checked={sort === s.value} onChange={() => { single('sort', s.value === 'relevance' ? null : s.value); setSheet(null); }} /></label></li>
          ))}
        </ul>
      </Sheet>
      <CompareBar />
    </div>
  );
}
