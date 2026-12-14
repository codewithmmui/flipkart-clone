'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import { BarChart, Panel, Stat } from '@/components/dash';
import { Skeleton } from '@/components/ui';

interface D { seller: { displayName: string; status: string; commissionRate: number }; stats: { products: number; active: number; lowStock: number; pendingFulfilment: number; revenue30d: number; commission30d: number; units30d: number; rating: number; ratingCount: number }; daily: { day: string; revenue: number; orders: number }[]; topProducts: { productId: string; title: string; units: number }[] }

export default function SellerDashboard() {
  const q = useQuery({ queryKey: ['seller-dash'], queryFn: () => api<D>('/seller/dashboard') });
  const notify = useUI((s) => s.notify);
  const [busy, setBusy] = useState(false);
  if (q.isLoading || !q.data) return <Skeleton className="h-96" />;
  const { stats: s, seller } = q.data;
  const verify = async () => { setBusy(true); try { const r = await api<{ status: string }>('/seller/verify', { method: 'POST' }); notify(`Verification status: ${r.status}`); q.refetch(); } catch (e) { notify((e as Error).message, 'err'); } finally { setBusy(false); } };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold">Welcome, {seller.displayName}</h1><p className="text-sm text-muted">Commission {Math.round(seller.commissionRate * 1000) / 10}% · Status <b>{seller.status}</b></p></div>
        {seller.status !== 'VERIFIED' && <button disabled={busy} onClick={verify} className="btn-primary">Run demo verification</button>}
      </div>
      {seller.status !== 'VERIFIED' && <p className="rounded-md bg-[#fff8e1] p-3 text-sm">Your account is <b>{seller.status}</b>. New listings stay in draft until verification. Demo verification only checks the GSTIN/PAN format; nothing is sent to any government service.</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Revenue (30 days)" value={formatINR(s.revenue30d)} hint={`${s.units30d} units`} />
        <Stat label="Commission (30 days)" value={formatINR(s.commission30d)} />
        <Stat label="Pending fulfilment" value={s.pendingFulfilment} tone={s.pendingFulfilment ? 'warn' : undefined} hint="items to pack / ship" />
        <Stat label="Seller rating" value={`${s.rating || '—'} ★`} hint={`${s.ratingCount} ratings`} />
        <Stat label="Listings" value={s.products} hint={`${s.active} active`} />
        <Stat label="Low stock (≤5)" value={s.lowStock} tone={s.lowStock ? 'warn' : 'good'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Panel title="Daily revenue · last 30 days"><div className="p-4"><BarChart data={q.data.daily.map((d) => ({ label: new Date(d.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value: d.revenue }))} /></div></Panel>
        <Panel title="Top products" action={<Link href="/seller/products" className="text-xs text-brand">All listings</Link>}>
          <ol className="divide-y divide-line text-sm">{q.data.topProducts.map((t, i) => <li key={t.productId} className="flex gap-3 px-4 py-2.5"><span className="text-muted">{i + 1}</span><span className="line-clamp-1 flex-1">{t.title}</span><span className="font-medium">{t.units}</span></li>)}</ol>
        </Panel>
      </div>
    </div>
  );
}
