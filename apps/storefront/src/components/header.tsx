'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown, ChevronRight, CircleUserRound, Bell, Gift, Headphones, Heart, LogOut, MapPin, Moon, Package, Plane, Search, ShoppingBag,
  ShoppingCart, Store, Sun, TrendingUp, Trophy, X, Clock, ArrowLeft, Download, GitCompare, LayoutDashboard,
} from 'lucide-react';
import { api } from '@/lib/api';
import { cx } from '@/lib/format';
import { useCart, useLogout, useMe } from '@/lib/hooks';
import { useUI } from '@/lib/store';
import type { Category } from '@/lib/types';
import { Img, Logo, Modal } from './ui';

// ───────────────────────── Search with autocomplete ─────────────────────────
interface Suggest { products: { id: string; slug: string; title: string; image: string | null; category: string }[]; categories: { name: string; slug: string; parent: string | null }[]; brands: { name: string; slug: string }[] }

function Highlight({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<b className="font-semibold">{text.slice(i, i + q.length)}</b>{text.slice(i + q.length)}</>;
}

export function SearchBox({ autoFocus, onDone, className }: { autoFocus?: boolean; onDone?: () => void; className?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const { data: me } = useMe();
  const { recent, pushRecent, removeRecent, clearRecent } = useUI();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [open, setOpen] = useState(false);
  const [debounced, setDebounced] = useState('');
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  // If the box was focused before hydration, onFocus never fired: open on mount in that case.
  useEffect(() => { if (box.current?.contains(document.activeElement) && document.activeElement?.tagName === 'INPUT') setOpen(true); }, []);

  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 200); return () => clearTimeout(t); }, [q]);
  useEffect(() => { const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close); }, []);

  const suggest = useQuery({ queryKey: ['suggest', debounced], queryFn: () => api<Suggest>(`/search/suggest?q=${encodeURIComponent(debounced)}`), enabled: open && debounced.length > 0, staleTime: 60_000 });
  const trending = useQuery({ queryKey: ['trending'], queryFn: () => api<string[]>('/search/trending'), enabled: open, staleTime: 300_000 });
  const history = useQuery({ queryKey: ['search-history'], queryFn: () => api<{ id: string; query: string }[]>('/search/history'), enabled: open && !!me, staleTime: 30_000 });

  const recents = useMemo(() => [...new Set([...(history.data?.map((h) => h.query) ?? []), ...recent])].slice(0, 6), [history.data, recent]);
  const options = useMemo(() => {
    if (!debounced) return [...recents.map((r) => ({ kind: 'recent' as const, label: r, href: `/search?q=${encodeURIComponent(r)}` })), ...(trending.data ?? []).map((t) => ({ kind: 'trend' as const, label: t, href: `/search?q=${encodeURIComponent(t)}` }))];
    const s = suggest.data;
    return [
      ...(s?.products ?? []).map((p) => ({ kind: 'product' as const, label: p.title, sub: `in ${p.category}`, image: p.image, href: `/p/${p.slug}` })),
      ...(s?.categories ?? []).map((c) => ({ kind: 'cat' as const, label: c.name, sub: c.parent ? `in ${c.parent}` : 'Category', href: `/c/${c.slug}` })),
      ...(s?.brands ?? []).map((b) => ({ kind: 'brand' as const, label: b.name, sub: 'Brand', href: `/search?q=${encodeURIComponent(b.name)}&brand=${b.slug}` })),
    ];
  }, [debounced, recents, trending.data, suggest.data]);

  const go = (href: string, label?: string) => { if (label) pushRecent(label); setOpen(false); setActive(-1); onDone?.(); router.push(href); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (active >= 0 && options[active]) return go(options[active].href, options[active].kind === 'product' ? undefined : options[active].label);
    const v = q.trim();
    if (v) go(`/search?q=${encodeURIComponent(v)}`, v);
  };
  const removeHistory = async (query: string) => {
    removeRecent(query);
    if (me) { await api(`/search/history?query=${encodeURIComponent(query)}`, { method: 'DELETE' }).catch(() => undefined); history.refetch(); }
  };
  const clearAll = async () => { clearRecent(); if (me) { await api('/search/history', { method: 'DELETE' }).catch(() => undefined); history.refetch(); } };

  return (
    <div ref={box} className={cx('relative', className)}>
      <form role="search" onSubmit={submit} className={cx('flex h-11 items-center rounded-xl border-2 bg-surface transition-colors', open ? 'border-brand-search' : 'border-brand-search/80')}>
        <button type="submit" aria-label="Search" className="grid h-full w-11 shrink-0 place-items-center text-ink/70"><Search className="h-5 w-5" /></button>
        <input
          value={q} autoFocus={autoFocus} onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); }} onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
            if (e.key === 'Escape') setOpen(false);
          }}
          type="text" name="q" autoComplete="off" spellCheck={false} placeholder="Search for Products, Brands and More" aria-label="Search for Products, Brands and More"
          role="combobox" aria-expanded={open} aria-controls="search-suggestions" aria-autocomplete="list"
          className="h-full min-w-0 flex-1 bg-transparent pr-3 text-base text-ink outline-none placeholder:text-[#717478]"
        />
        {q && <button type="button" aria-label="Clear search" onClick={() => { setQ(''); setOpen(true); }} className="mr-1 grid h-8 w-8 place-items-center text-muted"><X className="h-4 w-4" /></button>}
      </form>
      {open && options.length > 0 && (
        <div id="search-suggestions" role="listbox" className="absolute inset-x-0 top-[calc(100%+4px)] z-50 max-h-[70vh] overflow-auto rounded-lg bg-surface py-2 shadow-pop">
          {!debounced && recents.length > 0 && (
            <div className="flex items-center justify-between px-4 pb-1 pt-1 text-xs font-medium uppercase text-muted"><span>Recent searches</span><button onClick={clearAll} className="normal-case text-brand">Clear all</button></div>
          )}
          {options.map((o, i) => (
            <div key={o.kind + o.label + i}>
              {!debounced && o.kind === 'trend' && (i === 0 || options[i - 1].kind !== 'trend') && <div className="px-4 pb-1 pt-3 text-xs font-medium uppercase text-muted">Trending</div>}
              <div role="option" aria-selected={i === active} className={cx('group flex cursor-pointer items-center gap-3 px-4 py-2', i === active ? 'bg-brand-light dark:bg-white/10' : 'hover:bg-page')} onMouseDown={(e) => { e.preventDefault(); go(o.href, o.kind === 'product' ? undefined : o.label); }}>
                {o.kind === 'recent' && <Clock className="h-4 w-4 shrink-0 text-muted" />}
                {o.kind === 'trend' && <TrendingUp className="h-4 w-4 shrink-0 text-muted" />}
                {(o.kind === 'cat' || o.kind === 'brand') && <Search className="h-4 w-4 shrink-0 text-muted" />}
                {o.kind === 'product' && <span className="relative h-8 w-8 shrink-0"><Img src={'image' in o ? o.image : null} alt="" sizes="32px" /></span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm"><Highlight text={o.label} q={debounced} /></span>
                  {'sub' in o && o.sub && <span className="block truncate text-xs text-brand">{o.sub}</span>}
                </span>
                {o.kind === 'recent' && (
                  <button aria-label={`Remove ${o.label} from history`} className="text-muted opacity-60 hover:opacity-100" onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); removeHistory(o.label); }}><X className="h-4 w-4" /></button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ───────────────────────── Location / PIN code ─────────────────────────
export function LocationPicker({ compact }: { compact?: boolean }) {
  const { pincode, city, setLocation, notify } = useUI();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // A signed-in customer who has not picked a pincode delivers to their default address.
  const { data: me } = useMe();
  const { data: addresses } = useQuery({ queryKey: ['addresses'], queryFn: () => api<Array<{ pincode: string; city: string; isDefault: boolean }>>('/me/addresses'), enabled: !!me && !pincode, staleTime: 300_000 });
  useEffect(() => {
    const def = addresses?.find((a) => a.isDefault) ?? addresses?.[0];
    if (!pincode && def) setLocation(def.pincode, def.city);
  }, [addresses, pincode, setLocation]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^[1-9]\d{5}$/.test(value)) return setErr('Please enter a valid 6-digit pincode');
    setBusy(true);
    try {
      const r = await api<{ serviceable: boolean; city?: string | null; message?: string }>(`/delivery/${value}`);
      setLocation(value, r.city ?? null);
      notify(r.serviceable ? `Delivering to ${r.city ?? value}` : 'Location saved. Some items may not deliver here.');
      setOpen(false);
    } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <button onClick={() => { setValue(pincode ?? ''); setErr(''); setOpen(true); }} className={cx('flex min-w-0 items-center gap-1.5 text-sm', compact ? 'text-xs' : '')} aria-label="Select delivery location">
        <MapPin className="h-4 w-4 shrink-0 text-ink" />
        {mounted && pincode
          ? <span className="truncate"><span className="font-semibold">{pincode}</span>{city ? <span className="text-muted"> {city}</span> : null}</span>
          : <span className="truncate font-semibold">Location not set</span>}
        <span className="shrink-0 font-semibold text-brand">{mounted && pincode ? 'Change' : 'Select delivery location'}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-brand" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} label="Select delivery location" className="sm:w-[420px]">
        <form onSubmit={save} className="p-6">
          <h2 className="text-lg font-medium">Select delivery location</h2>
          <p className="mt-1 text-sm text-muted">Enter a pincode to see product availability and delivery options.</p>
          <div className="mt-5 flex gap-2">
            <input autoFocus inputMode="numeric" maxLength={6} value={value} onChange={(e) => { setValue(e.target.value.replace(/\D/g, '')); setErr(''); }} className="input" placeholder="Enter pincode" aria-label="Pincode" />
            <button disabled={busy} className="btn-primary shrink-0">Apply</button>
          </div>
          {err && <p className="mt-2 text-xs text-[#d32f2f]">{err}</p>}
          <p className="mt-4 text-xs text-muted">Try 560034 (Bengaluru), 110001 (New Delhi) or 400001 (Mumbai).</p>
        </form>
      </Modal>
    </>
  );
}

// ───────────────────────── Account & More menus ─────────────────────────
const ACCOUNT_LINKS = [
  { href: '/account', label: 'My Profile', icon: CircleUserRound },
  { href: '/account/orders', label: 'Orders', icon: Package },
  { href: '/account/wishlist', label: 'Wishlist', icon: Heart },
  { href: '/account/rewards', label: 'Rewards', icon: Trophy },
  { href: '/account/gift-cards', label: 'Gift Cards', icon: Gift },
  { href: '/account/notifications', label: 'Notifications', icon: Bell },
  { href: '/account/support', label: 'Customer Support', icon: Headphones },
];

function Hover({ trigger, children, align = 'center' }: { trigger: React.ReactNode; children: React.ReactNode; align?: 'center' | 'right' }) {
  const [open, setOpen] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <div className="relative" onMouseEnter={() => { clearTimeout(t.current); setOpen(true); }} onMouseLeave={() => { t.current = setTimeout(() => setOpen(false), 120); }} onFocus={() => setOpen(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      {trigger}
      {open && (
        <div className={cx('absolute top-full z-50 pt-2', align === 'center' ? 'left-1/2 -translate-x-1/2' : 'right-0')}>
          <div className="min-w-[240px] rounded-lg bg-surface py-1 shadow-pop ring-1 ring-black/5">{children}</div>
        </div>
      )}
    </div>
  );
}

function MenuLink({ href, icon: Icon, label, onClick }: { href?: string; icon: typeof Package; label: string; onClick?: () => void }) {
  const cls = 'flex w-full items-center gap-4 px-4 py-3 text-sm hover:bg-page';
  return href ? <Link href={href} className={cls}><Icon className="h-[18px] w-[18px] text-brand" />{label}</Link> : <button onClick={onClick} className={cls}><Icon className="h-[18px] w-[18px] text-brand" />{label}</button>;
}

function AccountMenu() {
  const { data: me, isLoading } = useMe();
  const openLogin = useUI((s) => s.openLogin);
  const logout = useLogout();
  return (
    <Hover
      trigger={isLoading ? (
        <span className="flex h-10 items-center gap-2 px-3 text-base text-muted"><CircleUserRound className="h-6 w-6" /><span className="h-3 w-12 rounded bg-line" /></span>
      ) : me ? (
        <Link href="/account" className="flex h-10 items-center gap-2 rounded-lg px-3 text-base hover:bg-page">
          <CircleUserRound className="h-6 w-6" /><span className="max-w-[110px] truncate">{me.name.split(' ')[0]}</span><ChevronDown className="h-4 w-4" />
        </Link>
      ) : (
        <button onClick={() => openLogin()} className="flex h-10 items-center gap-2 rounded-lg px-3 text-base hover:bg-brand hover:text-white">
          <CircleUserRound className="h-6 w-6" /><span>Login</span><ChevronDown className="h-4 w-4" />
        </button>
      )}
    >
      {!me && (
        <div className="flex items-center justify-between border-b border-line px-4 py-3 text-sm">
          <span>New customer?</span><button onClick={() => openLogin()} className="font-medium text-brand">Sign Up</button>
        </div>
      )}
      {ACCOUNT_LINKS.map((l) => <MenuLink key={l.href} {...l} href={me ? l.href : undefined} onClick={me ? undefined : () => openLogin(l.href)} />)}
      {me?.role === 'SELLER' && <MenuLink href="/seller" icon={Store} label="Seller Dashboard" />}
      {me?.role === 'ADMIN' && <MenuLink href="/admin" icon={LayoutDashboard} label="Admin Dashboard" />}
      {me && <MenuLink icon={LogOut} label="Logout" onClick={logout} />}
    </Hover>
  );
}

function useInstallPrompt() {
  const [evt, setEvt] = useState<(Event & { prompt: () => void }) | null>(null);
  useEffect(() => { const h = (e: Event) => { e.preventDefault(); setEvt(e as Event & { prompt: () => void }); }; window.addEventListener('beforeinstallprompt', h); return () => window.removeEventListener('beforeinstallprompt', h); }, []);
  return evt;
}

function MoreMenu() {
  const { theme, setTheme, notify } = useUI();
  const install = useInstallPrompt();
  return (
    <Hover align="right" trigger={<button className="flex h-10 items-center gap-1 rounded-lg px-3 text-base hover:bg-page">More <ChevronDown className="h-4 w-4" /></button>}>
      <MenuLink href="/seller/register" icon={Store} label="Become a Seller" />
      <MenuLink href="/account/notifications" icon={Bell} label="Notification Preferences" />
      <MenuLink href="/account/support" icon={Headphones} label="24x7 Customer Care" />
      <MenuLink href="/compare" icon={GitCompare} label="Compare Products" />
      <MenuLink icon={Download} label="Install App" onClick={() => (install ? install.prompt() : notify('Use your browser menu → "Install app" / "Add to Home screen"'))} />
      <MenuLink icon={theme === 'dark' ? Sun : Moon} label={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} />
    </Hover>
  );
}

function CartLink({ withLabel = true }: { withLabel?: boolean }) {
  const { data } = useCart();
  const n = data?.count ?? 0;
  return (
    <Link href="/cart" className="relative flex h-10 items-center gap-2 rounded-lg px-3 text-base hover:bg-page" aria-label={`Cart, ${n} items`}>
      <span className="relative">
        <ShoppingCart className="h-6 w-6" />
        {n > 0 && <span className="absolute -right-2 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-surface bg-[#ff6161] px-1 text-[10px] font-semibold text-white">{n > 99 ? '99+' : n}</span>}
      </span>
      {withLabel && <span>Cart</span>}
    </Link>
  );
}

function StoreTabs() {
  return (
    <div className="flex items-center gap-2">
      <Link href="/" className="flex h-10 w-[136px] items-center justify-center rounded-lg bg-kyellow"><Logo /></Link>
      <Link href="/c/travel" className="hidden h-10 w-[136px] items-center justify-center gap-2 rounded-lg bg-page text-sm font-semibold italic text-ink/80 lg:flex"><Plane className="h-4 w-4 text-[#d32f2f]" />Travel</Link>
    </div>
  );
}

// ───────────────────────── Category strip (home) ─────────────────────────
export function CategoryStrip({ categories }: { categories: Category[] }) {
  const pathname = usePathname();
  const [hover, setHover] = useState<string | null>(null);
  const items = [{ name: 'For You', slug: '', imageUrl: null as string | null, children: [] as Category['children'] }, ...categories];
  return (
    <nav aria-label="Categories" className="relative border-t border-line/70 bg-surface" onMouseLeave={() => setHover(null)}>
      <ul className="container-site no-scrollbar flex gap-1 overflow-x-auto lg:justify-between">
        {items.map((c) => {
          const href = c.slug ? `/c/${c.slug}` : '/';
          const active = c.slug ? pathname.startsWith(`/c/${c.slug}`) : pathname === '/';
          return (
            <li key={c.slug || 'for-you'} onMouseEnter={() => setHover(c.slug || null)}>
              <Link href={href} className={cx('group flex w-[74px] flex-col items-center gap-1 border-b-[3px] px-1 pb-1.5 pt-2 lg:w-[76px]', active ? 'border-brand' : 'border-transparent')}>
                <span className={cx('relative grid h-9 w-9 place-items-center overflow-hidden rounded-lg', active && !c.slug ? 'bg-kyellow' : '')}>
                  {c.slug ? <Img src={c.imageUrl} alt="" sizes="36px" className="mix-blend-multiply dark:mix-blend-normal" /> : <ShoppingBag className="h-5 w-5 text-ink" />}
                </span>
                <span className={cx('w-full truncate text-center text-xs', active ? 'font-semibold text-brand' : 'text-ink/90')}>{c.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {hover && (() => {
        const cat = categories.find((c) => c.slug === hover);
        if (!cat?.children.length) return null;
        return (
          <div className="absolute inset-x-0 top-full z-40 hidden lg:block" onMouseEnter={() => setHover(hover)}>
            <div className="container-site">
              <div className="grid grid-cols-[220px_1fr] overflow-hidden rounded-b-lg bg-surface shadow-pop">
                <div className="bg-page/70 p-4">
                  <Link href={`/c/${cat.slug}`} className="text-sm font-semibold text-brand">All {cat.name} →</Link>
                  <p className="mt-2 text-xs text-muted">{cat.children.reduce((s, c) => s + c.productCount, 0)} products</p>
                </div>
                <ul className="grid grid-cols-3 gap-x-6 gap-y-1 p-4 xl:grid-cols-4">
                  {cat.children.map((s) => (
                    <li key={s.slug}><Link href={`/c/${s.slug}`} onClick={() => setHover(null)} className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-page">
                      <span className="relative h-10 w-10 shrink-0"><Img src={s.imageUrl} alt="" sizes="40px" /></span>
                      <span><span className="block text-sm font-medium">{s.name}</span><span className="text-xs text-muted">{s.productCount} items</span></span>
                    </Link></li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        );
      })()}
    </nav>
  );
}

// ───────────────────────── Header ─────────────────────────
const BARE = ['/checkout', '/pay/', '/admin', '/seller'];

export function Header({ categories }: { categories: Category[] }) {
  const pathname = usePathname();
  const isHome = pathname === '/';
  const [mobileSearch, setMobileSearch] = useState(false);
  if (BARE.some((p) => pathname.startsWith(p))) return null;
  return (
    <>
      <header className="bg-surface shadow-head">
        {/* Desktop top strip (home only) */}
        {isHome && (
          <div className="container-site hidden h-14 items-center justify-between md:flex">
            <StoreTabs />
            <div className="rounded-lg px-2 py-1"><LocationPicker /></div>
          </div>
        )}
        {/* Mobile top row */}
        <div className="container-site flex h-12 items-center justify-between gap-3 md:hidden">
          <Link href="/" className="flex h-9 items-center rounded-lg bg-kyellow px-3"><Logo small /></Link>
          <div className="min-w-0"><LocationPicker compact /></div>
        </div>
      </header>
      <div className="sticky top-0 z-40 bg-surface shadow-head">
        <div className="container-site flex h-14 items-center gap-3 md:h-16 lg:gap-6">
          {!isHome && <span className="hidden md:block"><StoreTabs /></span>}
          <SearchBox className="hidden min-w-0 flex-1 md:block" />
          <button onClick={() => setMobileSearch(true)} className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-xl border-2 border-brand-search/80 px-3 text-left text-[#717478] md:hidden" aria-label="Open search">
            <Search className="h-5 w-5 shrink-0" /><span className="truncate">Search for Products, Brands and More</span>
          </button>
          <nav className="hidden shrink-0 items-center gap-1 md:flex">
            <AccountMenu />
            <Link href="/seller/register" className="hidden h-10 items-center gap-2 rounded-lg px-3 text-base hover:bg-page xl:flex"><Store className="h-5 w-5" />Become a Seller</Link>
            <MoreMenu />
            <CartLink />
          </nav>
        </div>
        {isHome && <CategoryStrip categories={categories} />}
      </div>
      {mobileSearch && (
        <div className="fixed inset-0 z-[70] bg-surface md:hidden">
          <div className="flex items-center gap-2 p-2 shadow-head">
            <button aria-label="Back" onClick={() => setMobileSearch(false)} className="grid h-11 w-10 place-items-center"><ArrowLeft className="h-5 w-5" /></button>
            <SearchBox autoFocus onDone={() => setMobileSearch(false)} className="flex-1" />
          </div>
        </div>
      )}
    </>
  );
}

export { CartLink };
