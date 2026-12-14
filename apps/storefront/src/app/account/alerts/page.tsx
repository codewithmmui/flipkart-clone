'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';

interface A { id: string; kind: string; targetPrice: number | null; notifiedAt: string | null; product: { title: string; slug: string; price: number } }
export default function Alerts() {
  const q = useQuery({ queryKey: ['alerts'], queryFn: () => api<A[]>('/me/alerts') });
  const del = async (id: string) => { await api(`/me/alerts/${id}`, { method: 'DELETE' }); q.refetch(); };
  return (
    <div className="card rounded-sm">
      <h1 className="border-b border-line px-6 py-4 text-lg font-medium">Price-drop &amp; back-in-stock alerts</h1>
      {!q.data?.length ? <p className="px-6 py-8 text-sm text-muted">No alerts. Use &ldquo;Price alert&rdquo; or &ldquo;Notify me&rdquo; on a product page.</p> : (
        <ul className="divide-y divide-line">{q.data.map((a) => (
          <li key={a.id} className="flex items-center gap-4 px-6 py-4 text-sm">
            <div className="flex-1"><Link href={`/p/${a.product.slug}`} className="hover:text-brand">{a.product.title}</Link><p className="text-xs text-muted">{a.kind === 'PRICE_DROP' ? `Notify at ${formatINR(a.targetPrice ?? 0)} or less · now ${formatINR(a.product.price)}` : 'Notify when back in stock'}{a.notifiedAt ? ' · Notified ✓' : ''}</p></div>
            <button onClick={() => del(a.id)} aria-label="Delete alert" className="text-muted hover:text-[#d32f2f]"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}</ul>
      )}
    </div>
  );
}
