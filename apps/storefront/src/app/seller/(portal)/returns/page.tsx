'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import { Panel, StatusPill, Table } from '@/components/dash';

interface R { id: string; title: string; quantity: number; price: number; status: string; returnReason: string | null; returnType: string | null; order: { id: string; orderNumber: string; status: string } }
export default function SellerReturns() {
  const notify = useUI((s) => s.notify);
  const q = useQuery({ queryKey: ['seller-returns'], queryFn: () => api<R[]>('/seller/returns') });
  const approve = async (orderId: string) => { try { await api(`/seller/returns/${orderId}/approve`, { method: 'POST' }); notify('Return approved · refund initiated'); q.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <Panel title="Returns & replacements">
      {!q.data?.length ? <p className="p-6 text-sm text-muted">No return requests.</p> : (
        <Table head={['Order', 'Item', 'Reason', 'Status', 'Action']}>
          {q.data.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3 font-medium">{r.order.orderNumber}</td>
              <td className="px-4 py-3"><p className="line-clamp-1">{r.quantity}× {r.title}</p><p className="text-xs text-muted">{formatINR(r.price * r.quantity)}</p></td>
              <td className="px-4 py-3 text-xs">{r.returnType ?? 'RETURN'} · {r.returnReason ?? '—'}</td>
              <td className="px-4 py-3"><StatusPill s={r.status} /></td>
              <td className="px-4 py-3">{r.status === 'RETURN_REQUESTED' ? <button onClick={() => approve(r.order.id)} className="btn-primary h-8 px-3 text-xs">Approve</button> : '—'}</td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}
