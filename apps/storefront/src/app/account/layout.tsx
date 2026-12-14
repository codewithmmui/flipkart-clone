'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, ChevronRight, CircleUserRound, CreditCard, Gift, Headphones, Heart, LogOut, MapPin, Package, Settings, Trophy, BellRing } from 'lucide-react';
import { cx } from '@/lib/format';
import { useLogout, useMe } from '@/lib/hooks';
import { AuthPanel } from '@/components/auth';
import { Skeleton } from '@/components/ui';

const GROUPS = [
  { title: 'My Orders', icon: Package, href: '/account/orders' },
  { title: 'Account Settings', icon: CircleUserRound, links: [['Profile Information', '/account'], ['Manage Addresses', '/account/addresses'], ['Settings & Security', '/account/settings']] },
  { title: 'Payments', icon: CreditCard, links: [['Gift Cards', '/account/gift-cards'], ['Saved Payment Preference', '/account/settings#payments']] },
  { title: 'My Stuff', icon: Heart, links: [['My Wishlist', '/account/wishlist'], ['My Rewards', '/account/rewards'], ['Price & Stock Alerts', '/account/alerts'], ['All Notifications', '/account/notifications'], ['Customer Support', '/account/support']] },
] as const;

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: me, isLoading } = useMe();
  const logout = useLogout();
  if (isLoading) return <div className="container-site grid gap-4 py-4 lg:grid-cols-[280px_1fr]"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>;
  if (!me) return <div className="container-site flex justify-center py-6"><div className="card overflow-hidden rounded-sm"><AuthPanel next={pathname} /></div></div>;
  const isRoot = pathname === '/account';
  return (
    <div className="container-site grid items-start gap-4 py-3 lg:grid-cols-[280px_1fr]">
      <aside className={cx('space-y-3', !isRoot && 'hidden lg:block')}>
        <div className="card flex items-center gap-4 rounded-sm p-3">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-kyellow text-lg font-bold text-brand">{me.name[0]?.toUpperCase()}</span>
          <div className="min-w-0"><p className="text-xs text-muted">Hello,</p><p className="truncate font-medium">{me.name}</p></div>
        </div>
        <nav className="card rounded-sm" aria-label="Account">
          {GROUPS.map((g) => (
            <div key={g.title} className="border-b border-line">
              {'href' in g ? (
                <Link href={g.href} className={cx('flex items-center gap-4 px-6 py-4 text-base font-medium uppercase text-muted hover:text-brand', pathname.startsWith(g.href) && 'text-brand')}><g.icon className="h-5 w-5 text-brand" />{g.title}<ChevronRight className="ml-auto h-4 w-4" /></Link>
              ) : (
                <>
                  <p className="flex items-center gap-4 px-6 pb-2 pt-4 text-base font-medium uppercase text-muted"><g.icon className="h-5 w-5 text-brand" />{g.title}</p>
                  <ul className="pb-2">{g.links.map(([l, h]) => <li key={h}><Link href={h} className={cx('block py-2.5 pl-[60px] pr-4 text-sm hover:bg-brand-light hover:text-brand dark:hover:bg-white/5', pathname === h ? 'bg-brand-light font-medium text-brand dark:bg-white/5' : '')}>{l}</Link></li>)}</ul>
                </>
              )}
            </div>
          ))}
          {me.role === 'SELLER' && <Link href="/seller" className="flex items-center gap-4 border-b border-line px-6 py-4 text-sm font-medium text-brand"><Trophy className="h-5 w-5" />Seller Dashboard</Link>}
          {me.role === 'ADMIN' && <Link href="/admin" className="flex items-center gap-4 border-b border-line px-6 py-4 text-sm font-medium text-brand"><Settings className="h-5 w-5" />Admin Dashboard</Link>}
          <button onClick={logout} className="flex w-full items-center gap-4 px-6 py-4 text-base font-medium uppercase text-muted hover:text-brand"><LogOut className="h-5 w-5 text-brand" />Logout</button>
        </nav>
        <div className="card rounded-sm p-4 text-xs text-muted">
          <p className="mb-2 font-medium text-ink">Frequently visited:</p>
          <div className="flex flex-wrap gap-3"><Link href="/account/orders" className="hover:text-brand">Track Order</Link><Link href="/account/support" className="hover:text-brand">Help Center</Link><Link href="/account/notifications" className="hover:text-brand"><Bell className="inline h-3 w-3" /> Alerts</Link><Link href="/account/addresses" className="hover:text-brand"><MapPin className="inline h-3 w-3" /> Addresses</Link><Link href="/account/gift-cards" className="hover:text-brand"><Gift className="inline h-3 w-3" /> Gift cards</Link><Link href="/account/support" className="hover:text-brand"><Headphones className="inline h-3 w-3" /> Support</Link><Link href="/account/alerts" className="hover:text-brand"><BellRing className="inline h-3 w-3" /> Price alerts</Link></div>
        </div>
      </aside>
      <div className="min-w-0">
        {!isRoot && <Link href="/account" className="mb-2 inline-flex items-center gap-1 text-sm text-brand lg:hidden">‹ My Account</Link>}
        {children}
      </div>
    </div>
  );
}
