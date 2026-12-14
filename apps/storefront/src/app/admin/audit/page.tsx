'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { MiniPager, Panel, Table } from '@/components/dash';

interface L { id: string; action: string; entity: string; entityId: string | null; meta: unknown; ip: string | null; createdAt: string; actor: { name: string; email: string | null } | null }
export default function Audit() {
  const [entity, setEntity] = useState(''); const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['audit', entity, page], queryFn: () => api<{ items: L[]; pages: number; total: number }>(`/admin/audit-logs?page=${page}${entity ? `&entity=${entity}` : ''}`), placeholderData: (x) => x });
  return (
    <Panel title={`Audit log (${q.data?.total ?? 0})`} action={<select value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }} className="h-8 rounded-sm border border-line bg-surface text-sm" aria-label="Entity"><option value="">All</option>{['Order', 'Product', 'User', 'Seller', 'Review', 'Setting', 'Banner', 'Coupon', 'HomeSection', 'Inventory'].map((x) => <option key={x}>{x}</option>)}</select>}>
      <Table head={['When', 'Actor', 'Action', 'Entity', 'Details']}>
        {q.data?.items.map((l) => <tr key={l.id}><td className="whitespace-nowrap px-4 py-2 text-xs">{fmtDate(l.createdAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td className="px-4 py-2 text-xs">{l.actor?.name ?? 'system'}</td><td className="px-4 py-2 font-mono text-xs">{l.action}</td><td className="px-4 py-2 text-xs">{l.entity} {l.entityId?.slice(0, 10)}</td><td className="max-w-[280px] px-4 py-2"><code className="line-clamp-2 text-2xs">{l.meta ? JSON.stringify(l.meta) : ''}</code></td></tr>)}
      </Table>
      <MiniPager page={page} pages={q.data?.pages ?? 1} set={setPage} />
    </Panel>
  );
}
