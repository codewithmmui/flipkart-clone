'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import { MiniPager, Panel, StatusPill, Table } from '@/components/dash';

interface O { id: string; orderNumber: string; status: string; placedAt: string; paymentMethod: string; city: string; sellerTotal: number; items: { id: string; title: string; quantity: number; status: string }[] }
const NEXT: Record<string, 'PACK' | 'SHIP' | undefined> = { PAYMENT_CONFIRMED: 'PACK', PROCESSING: 'PACK', PLACED: undefined, PACKED: 'SHIP' };

export default function SellerOrders() {
  const notify = useUI((s) => s.notify);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['seller-orders', status, page], queryFn: () => api<{ items: O[]; pages: number; total: number }>(`/seller/orders?page=${page}${status ? `&status=${status}` : ''}`), placeholderData: (x) => x });
  const fulfil = async (id: string, action: 'PACK' | 'SHIP') => { try { await api(`/seller/orders/${id}/fulfil`, { method: 'POST', json: { action } }); notify(action === 'PACK' ? 'Marked as packed' : 'Handed over to courier'); q.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <Panel title={`Orders (${q.data?.total ?? 0})`} action={<select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-8 rounded-sm border border-line bg-surface px-2 text-sm" aria-label="Filter status"><option value="">All</option>{['PAYMENT_CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURN_REQUESTED'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}</select>}>
      <Table head={['Order', 'Items', 'Amount', 'Status', 'Action']}>
        {q.data?.items.map((o) => (
          <tr key={o.id} className="align-top">
            <td className="px-4 py-3"><p className="font-medium">{o.orderNumber}</p><p className="text-xs text-muted">{fmtDate(o.placedAt)} · {o.city} · {o.paymentMethod}</p></td>
            <td className="px-4 py-3 text-xs">{o.items.map((i) => <p key={i.id} className="line-clamp-1">{i.quantity}× {i.title}</p>)}</td>
            <td className="px-4 py-3">{formatINR(o.sellerTotal)}</td>
            <td className="px-4 py-3"><StatusPill s={o.status} /></td>
            <td className="px-4 py-3">{NEXT[o.status] ? <button onClick={() => fulfil(o.id, NEXT[o.status]!)} className="btn-primary h-8 px-3 text-xs">{NEXT[o.status] === 'PACK' ? 'Mark packed' : 'Ship'}</button> : <span className="text-xs text-muted">{o.status === 'PLACED' ? 'Awaiting payment' : '—'}</span>}</td>
          </tr>
        ))}
      </Table>
      <MiniPager page={page} pages={q.data?.pages ?? 1} set={setPage} />
    </Panel>
  );
}
