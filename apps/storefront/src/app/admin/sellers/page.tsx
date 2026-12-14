'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useUI } from '@/lib/store';
import { Panel, StatusPill, Table } from '@/components/dash';

interface S { id: string; displayName: string; businessName: string; gstin: string; status: string; rating: number; commissionRate: string; user: { email: string | null; name: string }; _count: { products: number; orderItems: number } }
export default function Sellers() {
  const notify = useUI((s) => s.notify);
  const [status, setStatus] = useState('');
  const list = useQuery({ queryKey: ['admin-sellers', status], queryFn: () => api<S[]>(`/admin/sellers${status ? `?status=${status}` : ''}`) });
  const patch = async (id: string, json: Record<string, unknown>) => { try { await api(`/admin/sellers/${id}`, { method: 'PATCH', json }); notify('Seller updated'); list.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <Panel title={`Sellers (${list.data?.length ?? 0})`} action={<select value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 rounded-sm border border-line bg-surface text-sm" aria-label="Status"><option value="">All</option><option>PENDING</option><option>VERIFIED</option><option>SUSPENDED</option></select>}>
      <Table head={['Seller', 'GSTIN (demo)', 'Listings / sales', 'Commission', 'Status']}>
        {list.data?.map((s) => (
          <tr key={s.id}>
            <td className="px-4 py-2"><p className="font-medium">{s.displayName}</p><p className="text-xs text-muted">{s.businessName} · {s.user.email}</p></td>
            <td className="px-4 py-2 font-mono text-xs">{s.gstin}</td>
            <td className="px-4 py-2 text-xs">{s._count.products} / {s._count.orderItems}</td>
            <td className="px-4 py-2"><select value={String(Number(s.commissionRate))} onChange={(e) => patch(s.id, { commissionRate: Number(e.target.value) })} className="h-7 rounded-sm border border-line bg-surface text-xs" aria-label="Commission">{[0.05, 0.08, 0.1, 0.12, 0.15, 0.2].map((r) => <option key={r} value={String(r)}>{Math.round(r * 100)}%</option>)}</select></td>
            <td className="px-4 py-2"><StatusPill s={s.status} /><select value={s.status} onChange={(e) => patch(s.id, { status: e.target.value })} className="ml-2 h-7 rounded-sm border border-line bg-surface text-xs" aria-label="Change status"><option>PENDING</option><option>VERIFIED</option><option>SUSPENDED</option></select></td>
          </tr>
        ))}
      </Table>
    </Panel>
  );
}
