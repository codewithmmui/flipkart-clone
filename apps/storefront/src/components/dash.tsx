'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { LogOut, Menu, Store, X } from 'lucide-react';
import { cx, formatINR } from '@/lib/format';
import { useLogout, useMe } from '@/lib/hooks';
import { AuthPanel } from './auth';
import { Logo, Skeleton } from './ui';

export interface NavItem { href: string; label: string; icon: typeof Store }

/** Shared shell for the seller portal and the admin console: sidebar, top bar and a role gate. */
export function DashShell({ title, nav, role, children }: { title: string; nav: NavItem[]; role: 'SELLER' | 'ADMIN'; children: ReactNode }) {
  const pathname = usePathname();
  const { data: me, isLoading } = useMe();
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  if (isLoading) return <div className="p-6"><Skeleton className="h-96" /></div>;
  if (!me) return <div className="flex min-h-screen items-center justify-center bg-page p-4"><div className="card overflow-hidden rounded-sm"><AuthPanel next={pathname} /></div></div>;
  if (me.role !== role) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-page p-4">
        <div className="card max-w-md rounded-sm p-8 text-center">
          <h1 className="text-xl font-medium">Access denied</h1>
          <p className="mt-2 text-sm text-muted">This area needs a {role.toLowerCase()} account. You are signed in as {me.name} ({me.role.toLowerCase()}).</p>
          <div className="mt-4 flex justify-center gap-3">{role === 'SELLER' && <Link href="/seller/register" className="btn-primary">Become a seller</Link>}<Link href="/" className="btn-outline">Back to store</Link></div>
        </div>
      </div>
    );
  }
  const side = (
    <nav className="flex h-full flex-col bg-[#0f1b2d] text-[#c9d3e3]" aria-label={title}>
      <Link href="/" className="m-4 flex items-center gap-2 rounded-md bg-kyellow px-3 py-2"><Logo small /></Link>
      <p className="px-5 pb-2 text-2xs font-semibold uppercase tracking-wider text-[#7d8aa3]">{title}</p>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2">
        {nav.map((n) => {
          const active = n.href === pathname || (n.href !== nav[0].href && pathname.startsWith(n.href));
          return <li key={n.href}><Link href={n.href} onClick={() => setOpen(false)} className={cx('flex items-center gap-3 rounded-md px-3 py-2 text-sm', active ? 'bg-brand text-white' : 'hover:bg-white/5 hover:text-white')}><n.icon className="h-4 w-4" />{n.label}</Link></li>;
        })}
      </ul>
      <button onClick={logout} className="m-3 flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-white/5"><LogOut className="h-4 w-4" />Logout</button>
    </nav>
  );
  return (
    <div className="flex min-h-screen bg-page">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 lg:block">{side}</aside>
      {open && <div className="fixed inset-0 z-50 flex lg:hidden"><div className="w-64">{side}</div><button aria-label="Close menu" className="flex-1 bg-black/50" onClick={() => setOpen(false)} /></div>}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface px-4">
          <button aria-label="Open menu" className="lg:hidden" onClick={() => setOpen(true)}>{open ? <X /> : <Menu />}</button>
          <span className="font-medium">{nav.find((n) => n.href === pathname)?.label ?? title}</span>
          <span className="ml-auto text-sm text-muted">{me.name} · <span className="rounded-sm bg-brand-light px-1.5 py-0.5 text-2xs font-semibold text-brand dark:bg-white/10">{me.role}</span></span>
        </header>
        <main className="p-3 sm:p-5">{children}</main>
      </div>
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: 'good' | 'warn' }) {
  return (
    <div className="card rounded-lg p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className={cx('mt-1 text-2xl font-semibold', tone === 'good' && 'text-good', tone === 'warn' && 'text-[#e65100]')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

/** Minimal accessible SVG bar chart (no chart library). */
export function BarChart({ data, money = true, height = 180 }: { data: { label: string; value: number }[]; money?: boolean; height?: number }) {
  if (!data.length) return <p className="py-10 text-center text-sm text-muted">No data for this period</p>;
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 100 / data.length;
  return (
    <figure>
      <svg viewBox={`0 0 100 ${height / 3}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img" aria-label="Bar chart">
        {data.map((d, i) => { const h = (d.value / max) * (height / 3 - 2); return <rect key={i} x={i * w + w * 0.15} y={height / 3 - h} width={w * 0.7} height={h} rx={0.6} fill="#2874F0"><title>{`${d.label}: ${money ? formatINR(d.value) : d.value}`}</title></rect>; })}
      </svg>
      <figcaption className="mt-1 flex justify-between text-2xs text-muted"><span>{data[0].label}</span><span>max {money ? formatINR(max) : max}</span><span>{data[data.length - 1].label}</span></figcaption>
    </figure>
  );
}

export function Panel({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('card overflow-hidden rounded-lg', className)}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3"><h2 className="font-medium">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-page/70 text-xs uppercase text-muted"><tr>{head.map((h, i) => <th key={`${i}-${h}`} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function StatusPill({ s }: { s: string }) {
  const tone = /CANCEL|FAIL|REJECT|SUSPEND|RETURN|ARCHIVED|BLOCK/.test(s) ? 'bg-[#fdecea] text-[#c62828]' : /DELIVER|ACTIVE|APPROVED|CAPTURED|COMPLETED|VERIFIED|RESOLVED|PAID/.test(s) ? 'bg-[#e8f5e9] text-[#2e7d32]' : 'bg-[#fff8e1] text-[#e65100]';
  return <span className={cx('inline-block rounded-full px-2 py-0.5 text-2xs font-semibold', tone)}>{s.replace(/_/g, ' ')}</span>;
}

export function MiniPager({ page, pages, set }: { page: number; pages: number; set: (p: number) => void }) {
  if (pages <= 1) return null;
  return <div className="flex items-center justify-end gap-3 px-4 py-3 text-sm"><button disabled={page <= 1} onClick={() => set(page - 1)} className="text-brand disabled:text-muted">Prev</button><span>{page} / {pages}</span><button disabled={page >= pages} onClick={() => set(page + 1)} className="text-brand disabled:text-muted">Next</button></div>;
}
