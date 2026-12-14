'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useUI } from '@/lib/store';
import { MiniPager, Panel, StatusPill, Table } from '@/components/dash';

interface U { id: string; name: string; email: string | null; phone: string | null; isActive: boolean; createdAt: string; role: { name: string } }
export default function Users() {
  const notify = useUI((s) => s.notify);
  const [q, setQ] = useState(''); const [role, setRole] = useState(''); const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['admin-users', q, role, page], queryFn: () => api<{ items: U[]; pages: number; total: number }>(`/admin/users?page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}${role ? `&role=${role}` : ''}`), placeholderData: (x) => x });
  const patch = async (id: string, json: Record<string, unknown>) => { try { await api(`/admin/users/${id}`, { method: 'PATCH', json }); notify('User updated'); list.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <Panel title={`Users (${list.data?.total ?? 0})`} action={<div className="flex gap-2"><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Name, email or phone" className="h-8 rounded-sm border border-line bg-surface px-2 text-sm" aria-label="Search users" /><select value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className="h-8 rounded-sm border border-line bg-surface text-sm" aria-label="Role"><option value="">All roles</option><option>CUSTOMER</option><option>SELLER</option><option>ADMIN</option></select></div>}>
      <Table head={['User', 'Contact', 'Role', 'Joined', 'Status']}>
        {list.data?.items.map((u) => (
          <tr key={u.id}>
            <td className="px-4 py-2 font-medium">{u.name}</td>
            <td className="px-4 py-2 text-xs">{u.email ?? '—'}<br />{u.phone ?? ''}</td>
            <td className="px-4 py-2"><select value={u.role?.name} onChange={(e) => patch(u.id, { role: e.target.value })} className="h-7 rounded-sm border border-line bg-surface text-xs" aria-label="Role"><option>CUSTOMER</option><option>SELLER</option><option>ADMIN</option></select></td>
            <td className="px-4 py-2 text-xs">{fmtDate(u.createdAt)}</td>
            <td className="px-4 py-2"><StatusPill s={u.isActive ? 'ACTIVE' : 'BLOCKED'} /> <button onClick={() => patch(u.id, { isActive: !u.isActive })} className="ml-2 text-xs text-brand">{u.isActive ? 'Block' : 'Unblock'}</button></td>
          </tr>
        ))}
      </Table>
      <MiniPager page={page} pages={list.data?.pages ?? 1} set={setPage} />
    </Panel>
  );
}
