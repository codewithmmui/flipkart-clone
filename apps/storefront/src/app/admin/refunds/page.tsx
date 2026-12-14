'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import { Panel, StatusPill, Table } from '@/components/dash';

interface Rf { id: string; amount: number; status: string; reason: string | null; createdAt: string; order: { id: string; orderNumber: string; status: string } }
interface O { id: string; orderNumber: string; status: string; total: number; placedAt: string; user: { name: string } }
export default function Refunds() {
  const notify = useUI((s) => s.notify);
  const refunds = useQuery({ queryKey: ['admin-refunds'], queryFn: () => api<Rf[]>('/admin/refunds') });
  const returns = useQuery({ queryKey: ['admin-returns'], queryFn: () => api<{ items: O[] }>('/admin/orders?status=RETURN_REQUESTED') });
  const run = async (id: string, path: string, msg: string) => { try { await api(`/admin/orders/${id}/${path}`, { method: 'POST', json: {} }); notify(msg); refunds.refetch(); returns.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <div className="space-y-4">
      <Panel title={`Return requests (${returns.data?.items.length ?? 0})`}>
        <Table head={['Order', 'Customer', 'Total', '']}>{returns.data?.items.map((o) => <tr key={o.id}><td className="px-4 py-2"><Link href={`/admin/orders?id=${o.id}`} className="font-medium text-brand">{o.orderNumber}</Link></td><td className="px-4 py-2">{o.user.name}</td><td className="px-4 py-2">{formatINR(o.total)}</td><td className="px-4 py-2 text-right"><button onClick={() => run(o.id, 'approve-return', 'Return approved, refund initiated')} className="btn-primary h-8 px-3 text-xs">Approve return</button></td></tr>)}</Table>
      </Panel>
      <Panel title="Refunds">
        <Table head={['Order', 'Amount', 'Reason', 'Created', 'Status', '']}>{refunds.data?.map((r) => <tr key={r.id}><td className="px-4 py-2"><Link href={`/admin/orders?id=${r.order.id}`} className="text-brand">{r.order.orderNumber}</Link></td><td className="px-4 py-2">{formatINR(r.amount)}</td><td className="px-4 py-2 text-xs">{r.reason ?? '—'}</td><td className="px-4 py-2 text-xs">{fmtDate(r.createdAt)}</td><td className="px-4 py-2"><StatusPill s={r.status} /></td><td className="px-4 py-2 text-right">{r.status === 'INITIATED' && <button onClick={() => run(r.order.id, 'complete-refund', 'Refund marked complete')} className="btn-outline h-8 px-3 text-xs">Complete</button>}</td></tr>)}</Table>
      </Panel>
    </div>
  );
}
