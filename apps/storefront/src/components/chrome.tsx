'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CircleUserRound, Gift, HelpCircle, House, LayoutGrid, ShoppingCart, Star, Store, Megaphone, Heart } from 'lucide-react';
import { BRAND } from '@kartzy/shared';
import { cx } from '@/lib/format';
import { useCart, useMe } from '@/lib/hooks';
import { useUI } from '@/lib/store';
import { LoginDialog } from './auth';
import { Toast } from './ui';

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } }));
  const theme = useUI((s) => s.theme);
  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);
  return (
    <QueryClientProvider client={qc}>
      {children}
      <LoginDialog />
      <Toast />
    </QueryClientProvider>
  );
}

/** Mobile bottom navigation (Home · Categories · Account · Cart), like Indian shopping apps. */
export function BottomNav() {
  const pathname = usePathname();
  const { data: cart } = useCart();
  const { data: me } = useMe();
  const openLogin = useUI((s) => s.openLogin);
  if (['/checkout', '/pay/', '/admin', '/seller'].some((p) => pathname.startsWith(p)) || pathname.startsWith('/p/')) return null;
  const items = [
    { href: '/', label: 'Home', icon: House, active: pathname === '/' },
    { href: '/categories', label: 'Categories', icon: LayoutGrid, active: pathname.startsWith('/categories') || pathname.startsWith('/c/') },
    { href: '/account/wishlist', label: 'Wishlist', icon: Heart, active: pathname === '/account/wishlist', auth: true },
    { href: '/account', label: 'Account', icon: CircleUserRound, active: pathname.startsWith('/account') && pathname !== '/account/wishlist', auth: true },
    { href: '/cart', label: 'Cart', icon: ShoppingCart, active: pathname === '/cart', badge: cart?.count },
  ];
  return (
    <>
      <div className="h-14 md:hidden" aria-hidden />
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-50 grid h-14 grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {items.map((it) => {
          const inner = (
            <>
              <span className="relative">
                <it.icon className={cx('h-6 w-6', it.active ? 'text-brand' : 'text-ink/80')} strokeWidth={it.active ? 2.2 : 1.6} />
                {!!it.badge && <span className="absolute -right-2 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#ff6161] px-1 text-[9px] font-semibold text-white">{it.badge}</span>}
              </span>
              <span className={cx('text-[11px]', it.active ? 'font-semibold text-brand' : 'text-ink/80')}>{it.label}</span>
            </>
          );
          return it.auth && !me
            ? <button key={it.label} onClick={() => openLogin(it.href)} className="flex flex-col items-center justify-center gap-0.5">{inner}</button>
            : <Link key={it.label} href={it.href} className="flex flex-col items-center justify-center gap-0.5" aria-current={it.active ? 'page' : undefined}>{inner}</Link>;
        })}
      </nav>
    </>
  );
}

const COLS: Array<{ title: string; links: Array<[string, string]> }> = [
  { title: 'About', links: [['Contact Us', '/pages/contact'], ['About Us', '/pages/about'], ['Careers', '/pages/careers'], ['Kartzy Stories', '/pages/stories'], ['Press', '/pages/press'], ['Corporate Information', '/pages/corporate']] },
  { title: 'Group Companies', links: [['Kartzy Travel (demo)', '/c/travel'], ['Kartzy Books (demo)', '/c/books'], ['Kartzy Fresh (demo)', '/c/grocery']] },
  { title: 'Help', links: [['Payments', '/pages/payments'], ['Shipping', '/pages/shipping'], ['Cancellation & Returns', '/pages/cancellation-returns'], ['FAQ', '/pages/faq']] },
  { title: 'Consumer Policy', links: [['Cancellation & Returns', '/pages/cancellation-returns'], ['Terms Of Use', '/pages/terms'], ['Security', '/pages/security'], ['Privacy', '/pages/privacy'], ['Sitemap', '/pages/sitemap'], ['Grievance Redressal', '/pages/grievance']] },
];

export function Footer({ brands }: { brands: { name: string; slug: string }[] }) {
  const pathname = usePathname();
  if (['/checkout', '/pay/', '/admin', '/seller'].some((p) => pathname.startsWith(p))) return null;
  return (
    <footer className="mt-6 bg-footer text-white">
      <div className="container-site grid gap-8 py-10 text-xs md:grid-cols-[repeat(4,1fr)_1px_1.3fr_1.3fr]">
        {COLS.map((c) => (
          <div key={c.title}>
            <h3 className="mb-3 text-xs font-normal uppercase text-[#9aa3b5]">{c.title}</h3>
            <ul>{c.links.map(([l, h]) => <li key={l}><Link href={h} className="inline-block py-1 font-medium hover:underline">{l}</Link></li>)}</ul>
          </div>
        ))}
        <div className="hidden bg-[#454d5e] md:block" />
        <div>
          <h3 className="mb-3 text-xs uppercase text-[#9aa3b5]">Mail Us:</h3>
          <address className="not-italic leading-5">Kartzy Demo Marketplace,<br />Independent demonstration project,<br />Not a registered business.<br />No physical office — demo data only,<br />Bengaluru, Karnataka, India</address>
          <h3 className="mb-2 mt-4 text-xs uppercase text-[#9aa3b5]">Social:</h3>
          <div className="flex gap-3" aria-label="Social media (demo links)">
            {['Facebook', 'X', 'YouTube', 'Instagram'].map((s) => <Link key={s} href="/pages/social" aria-label={`${s} (demo)`} className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-[10px] font-bold hover:bg-white/20">{s[0]}</Link>)}
          </div>
        </div>
        <div>
          <h3 className="mb-3 text-xs uppercase text-[#9aa3b5]">Registered Office Address:</h3>
          <address className="not-italic leading-5">Kartzy Demo Marketplace (independent demo),<br />No registered office. This site<br />does not represent any real company.<br />CIN: not applicable (demo)<br />Telephone: <span className="text-brand-search">1800-000-0000 (demo)</span></address>
        </div>
      </div>
      <div className="border-t border-[#454d5e]">
        <div className="container-site flex flex-col gap-4 py-6 text-sm lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            {[[Store, 'Become a Seller', '/seller/register'], [Megaphone, 'Advertise', '/pages/advertise'], [Gift, 'Gift Cards', '/account/gift-cards'], [HelpCircle, 'Help Center', '/pages/faq']].map(([Icon, l, h]) => {
              const I = Icon as typeof Store;
              return <Link key={l as string} href={h as string} className="flex items-center gap-2 hover:underline"><I className="h-4 w-4 text-kyellow" />{l as string}</Link>;
            })}
          </div>
          <span className="text-sm">© 2024-{new Date().getFullYear()} Kartzy (demo)</span>
          <div className="flex flex-wrap items-center gap-2" aria-label="Accepted payment methods (sandbox)">
            {['VISA', 'Mastercard', 'RuPay', 'UPI', 'NetBanking', 'COD', 'EMI'].map((p) => <span key={p} className="rounded-sm bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#172337]">{p}</span>)}
          </div>
        </div>
      </div>
      <BrandDirectory brands={brands} />
      <p className="bg-[#0f1a2b] px-4 py-3 text-center text-[11px] leading-4 text-[#9aa4b5]">
        <Star className="mr-1 inline h-3 w-3 text-kyellow" />{BRAND.disclaimer}
      </p>
    </footer>
  );
}

function BrandDirectory({ brands }: { brands: { name: string; slug: string }[] }) {
  if (!brands.length) return null;
  return (
    <div className="border-t border-[#454d5e]">
      <div className="container-site py-5 text-xs text-[#c9ced8]">
        <h3 className="mb-2 font-semibold uppercase text-[#9aa3b5]">Brand Directory</h3>
        <p className="flex flex-wrap leading-6">
          {brands.map((b, i) => (
            <span key={b.slug} className="whitespace-nowrap">{i > 0 && <span className="mx-1 text-[#454d5e]" aria-hidden>|</span>}<Link href={`/search?q=${encodeURIComponent(b.name)}&brand=${b.slug}`} className="hover:text-white">{b.name}</Link></span>
          ))}
        </p>
      </div>
    </div>
  );
}
