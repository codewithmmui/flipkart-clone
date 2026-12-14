'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { BarChart, Panel, Stat, StatusPill, Table } from '@/components/dash';
import { Skeleton } from '@/components/ui';

interface S { totals: { users: number; sellers: number; products: number; orders: number; revenue: number; pendingSellers: number; lowStock: number; openTickets: number; pendingReturns: number }; byStatus: { status: string; count: number }[]; daily: { day: string; revenue: number; orders: number }[]; topCategories: { name: string; revenue: number }[]; recentOrders: { id: string; orderNumber: string; customer: string; total: number; status: string; placedAt: string }[] }

export default function AdminHome() {
  const q = useQuery({ queryKey: ['admin-stats'], queryFn: () => api<S>('/admin/stats'), refetchInterval: 60_000 });
  if (q.isLoading || !q.data) return <Skeleton className="h-96" />;
  const t = q.data.totals;
  const maxCat = Math.max(1, ...q.data.topCategories.map((c) => c.revenue));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Total revenue" value={formatINR(t.revenue)} hint="excl. cancelled / refunded" />
        <Stat label="Orders" value={t.orders.toLocaleString('en-IN')} />
        <Stat label="Customers" value={t.users.toLocaleString('en-IN')} />
        <Stat label="Sellers" value={t.sellers} hint={`${t.pendingSellers} pending verification`} tone={t.pendingSellers ? 'warn' : undefined} />
        <Stat label="Products" value={t.products} hint={`${t.lowStock} variants low on stock`} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Link href="/admin/refunds"><Stat label="Return requests" value={t.pendingReturns} tone={t.pendingReturns ? 'warn' : 'good'} /></Link>
        <Link href="/admin/tickets"><Stat label="Open tickets" value={t.openTickets} tone={t.openTickets ? 'warn' : 'good'} /></Link>
        <Link href="/admin/products?lowStock=1"><Stat label="Low stock variants" value={t.lowStock} tone={t.lowStock ? 'warn' : 'good'} /></Link>
      </div>
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Panel title="Revenue · last 30 days"><div className="p-4"><BarChart data={q.data.daily.map((d) => ({ label: new Date(d.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value: d.revenue }))} /></div></Panel>
        <Panel title="Orders by status"><ul className="divide-y divide-line text-sm">{q.data.byStatus.sort((a, b) => b.count - a.count).map((b) => <li key={b.status} className="flex items-center justify-between px-4 py-2"><StatusPill s={b.status} /><span className="font-medium">{b.count}</span></li>)}</ul></Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Top categories by sales">
          <ul className="space-y-2 p-4 text-sm">{q.data.topCategories.map((c) => <li key={c.name}><div className="flex justify-between"><span>{c.name}</span><span className="font-medium">{formatINR(c.revenue)}</span></div><div className="mt-1 h-2 rounded-full bg-page"><div className="h-2 rounded-full bg-brand" style={{ width: `${(c.revenue / maxCat) * 100}%` }} /></div></li>)}</ul>
        </Panel>
        <Panel title="Recent orders" action={<Link href="/admin/orders" className="text-xs text-brand">View all</Link>}>
          <Table head={['Order', 'Customer', 'Total', 'Status']}>{q.data.recentOrders.map((o) => <tr key={o.id}><td className="px-4 py-2"><Link href={`/admin/orders?id=${o.id}`} className="font-medium text-brand">{o.orderNumber}</Link><p className="text-xs text-muted">{fmtDate(o.placedAt)}</p></td><td className="px-4 py-2">{o.customer}</td><td className="px-4 py-2">{formatINR(o.total)}</td><td className="px-4 py-2"><StatusPill s={o.status} /></td></tr>)}</Table>
        </Panel>
      </div>
    </div>
  );
}
