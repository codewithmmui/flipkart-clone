'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import { MiniPager, Panel, StatusPill, Table } from '@/components/dash';
import { Modal } from '@/components/ui';

interface Row { id: string; orderNumber: string; status: string; total: number; paymentMethod: string; placedAt: string; user: { name: string; email: string | null }; items: { title: string }[] }
interface Detail extends Row { items: { id: string; title: string; quantity: number; price: number; status: string; seller: { displayName: string } }[]; events: { id: number; status: string; note: string | null; createdAt: string }[]; payments: { id: string; provider: string; status: string; amount: number }[]; refunds: { id: string; amount: number; status: string }[]; shippingAddress: { name: string; city: string; pincode: string } }
const ADVANCE = ['PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'];

function OrderModal({ id, onClose }: { id: string; onClose: () => void }) {
  const notify = useUI((s) => s.notify);
  const q = useQuery({ queryKey: ['admin-order', id], queryFn: () => api<Detail>(`/admin/orders/${id}`) });
  const [status, setStatus] = useState('PROCESSING');
  const run = async (path: string, json?: unknown, msg = 'Updated') => { try { await api(`/admin/orders/${id}/${path}`, { method: 'POST', json: json ?? {} }); notify(msg); q.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  const o = q.data;
  return (
    <Modal open onClose={onClose} label="Order detail" className="sm:w-[760px]">
      {!o ? <p className="p-6">Loading…</p> : (
        <div className="space-y-4 p-6 text-sm">
          <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-medium">{o.orderNumber}</h2><StatusPill s={o.status} /><span className="text-muted">{fmtDate(o.placedAt)} · {o.paymentMethod} · {formatINR(o.total)}</span></div>
          <p>{o.user.name} ({o.user.email ?? '—'}) → {o.shippingAddress.name}, {o.shippingAddress.city} {o.shippingAddress.pincode}</p>
          <ul className="divide-y divide-line rounded-sm border border-line">{o.items.map((i) => <li key={i.id} className="flex justify-between gap-3 px-3 py-2"><span>{i.quantity}× {i.title} <span className="text-xs text-muted">· {i.seller.displayName}</span></span><span className="flex items-center gap-2">{formatINR(i.price * i.quantity)} <StatusPill s={i.status} /></span></li>)}</ul>
          <div className="flex flex-wrap items-center gap-2">
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 rounded-sm border border-line bg-surface px-2" aria-label="New status">{ADVANCE.map((s) => <option key={s}>{s}</option>)}</select>
            <button onClick={() => run('status', { status }, `Status set to ${status}`)} className="btn-primary h-9">Update status</button>
            <button onClick={() => run('cancel', { reason: 'Cancelled by Kartzy support' }, 'Order cancelled')} className="btn h-9 border border-[#c62828] text-[#c62828]">Cancel</button>
            {o.status === 'RETURN_REQUESTED' && <button onClick={() => run('approve-return', undefined, 'Return approved')} className="btn-outline h-9">Approve return</button>}
            {o.status === 'REFUND_INITIATED' && <button onClick={() => run('complete-refund', undefined, 'Refund completed')} className="btn-outline h-9">Complete refund</button>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><h3 className="mb-1 font-medium">Timeline</h3><ol className="space-y-1 text-xs">{o.events.map((e) => <li key={e.id}><b>{e.status}</b> · {fmtDate(e.createdAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{e.note ? ` — ${e.note}` : ''}</li>)}</ol></div>
            <div><h3 className="mb-1 font-medium">Payments & refunds</h3>{o.payments.map((p) => <p key={p.id} className="text-xs">{p.provider} · {p.status} · {formatINR(p.amount)}</p>)}{o.refunds.map((r) => <p key={r.id} className="text-xs">Refund {r.status} · {formatINR(r.amount)}</p>)}</div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Orders() {
  const params = useSearchParams();
  const router = useRouter();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['admin-orders', status, q, page], queryFn: () => api<{ items: Row[]; pages: number; total: number }>(`/admin/orders?page=${page}${status ? `&status=${status}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`), placeholderData: (x) => x });
  const open = params.get('id');
  return (
    <Panel title={`Orders (${list.data?.total ?? 0})`} action={<div className="flex gap-2"><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Order no. or customer" className="h-8 rounded-sm border border-line bg-surface px-2 text-sm" aria-label="Search orders" /><select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-8 rounded-sm border border-line bg-surface px-2 text-sm" aria-label="Status"><option value="">All</option>{['PLACED', 'PAYMENT_CONFIRMED', ...ADVANCE, 'CANCELLED', 'RETURN_REQUESTED', 'RETURNED', 'REFUND_INITIATED', 'REFUND_COMPLETED'].map((s) => <option key={s}>{s}</option>)}</select></div>}>
      <Table head={['Order', 'Customer', 'Items', 'Total', 'Status']}>
        {list.data?.items.map((o) => (
          <tr key={o.id} className="cursor-pointer hover:bg-page/60" onClick={() => router.push(`/admin/orders?id=${o.id}`)}>
            <td className="px-4 py-2"><span className="font-medium text-brand">{o.orderNumber}</span><p className="text-xs text-muted">{fmtDate(o.placedAt)} · {o.paymentMethod}</p></td>
            <td className="px-4 py-2">{o.user.name}</td>
            <td className="max-w-[260px] px-4 py-2 text-xs"><span className="line-clamp-2">{o.items.map((i) => i.title).join(', ')}</span></td>
            <td className="px-4 py-2">{formatINR(o.total)}</td>
            <td className="px-4 py-2"><StatusPill s={o.status} /></td>
          </tr>
        ))}
      </Table>
      <MiniPager page={page} pages={list.data?.pages ?? 1} set={setPage} />
      {open && <OrderModal id={open} onClose={() => { router.push('/admin/orders'); list.refetch(); }} />}
    </Panel>
  );
}
export default function Page() { return <Suspense><Orders /></Suspense>; }
