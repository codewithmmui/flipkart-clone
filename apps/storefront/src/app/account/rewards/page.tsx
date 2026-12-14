'use client';
import { useQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { Skeleton } from '@/components/ui';

export default function Rewards() {
  const q = useQuery({ queryKey: ['rewards'], queryFn: () => api<{ points: number; value: number; history: { label: string; points: number; date: string }[] }>('/me/rewards') });
  const coupons = useQuery({ queryKey: ['coupons'], queryFn: () => api<{ code: string; description: string; minOrder: number }[]>('/cart/coupons') });
  if (q.isLoading || !q.data) return <Skeleton className="h-96" />;
  return (
    <div className="space-y-3">
      <div className="card flex items-center gap-6 rounded-sm bg-gradient-to-r from-brand to-[#5a94f5] p-6 text-white">
        <Trophy className="h-14 w-14 text-kyellow" />
        <div><p className="text-sm opacity-90">Kartzy SuperCoins (demo)</p><p className="text-4xl font-bold">{q.data.points}</p><p className="text-sm opacity-90">Worth about {formatINR(q.data.value)} · Earn 1 coin per ₹100 spent</p></div>
      </div>
      <div className="card rounded-sm">
        <h2 className="border-b border-line px-6 py-4 font-medium">Coupons for you</h2>
        <ul className="grid gap-3 p-4 sm:grid-cols-2">{coupons.data?.map((c) => <li key={c.code} className="rounded-sm border border-dashed border-brand/50 p-4"><p className="font-semibold tracking-wider text-brand">{c.code}</p><p className="text-sm">{c.description}</p>{c.minOrder > 0 && <p className="text-xs text-muted">Min order {formatINR(c.minOrder)}</p>}</li>)}</ul>
      </div>
      <div className="card rounded-sm">
        <h2 className="border-b border-line px-6 py-4 font-medium">Activity</h2>
        <ul className="divide-y divide-line">{q.data.history.map((h, i) => <li key={i} className="flex justify-between px-6 py-3 text-sm"><span>{h.label}<span className="block text-xs text-muted">{fmtDate(h.date)}</span></span><span className="font-medium text-good">+{h.points}</span></li>)}</ul>
      </div>
    </div>
  );
}
