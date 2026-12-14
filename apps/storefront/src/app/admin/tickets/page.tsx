'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useUI } from '@/lib/store';
import { Panel, StatusPill } from '@/components/dash';

interface T { id: string; subject: string; message: string; reply: string | null; status: string; createdAt: string; user: { name: string; email: string | null }; order: { orderNumber: string } | null }
function Ticket({ t, onDone }: { t: T; onDone: () => void }) {
  const notify = useUI((s) => s.notify);
  const [reply, setReply] = useState(t.reply ?? '');
  const save = async (status?: string) => { try { await api(`/admin/tickets/${t.id}`, { method: 'PATCH', json: { reply: reply || undefined, status: status ?? (reply ? 'IN_PROGRESS' : undefined) } }); notify('Ticket updated'); onDone(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <li className="space-y-2 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2"><b>{t.subject}</b><StatusPill s={t.status} />{t.order && <span className="text-xs text-muted">#{t.order.orderNumber}</span>}<span className="ml-auto text-xs text-muted">{t.user.name} · {fmtDate(t.createdAt)}</span></div>
      <p>{t.message}</p>
      <div className="flex flex-wrap gap-2"><input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to customer" className="input h-9 flex-1" aria-label="Reply" /><button onClick={() => save()} className="btn-primary h-9">Send</button><button onClick={() => save('RESOLVED')} className="btn-outline h-9">Resolve</button></div>
    </li>
  );
}
export default function Tickets() {
  const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['admin-tickets', status], queryFn: () => api<T[]>(`/admin/tickets${status ? `?status=${status}` : ''}`) });
  return (
    <Panel title={`Support tickets (${q.data?.length ?? 0})`} action={<select value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 rounded-sm border border-line bg-surface text-sm" aria-label="Status"><option value="">All</option><option>OPEN</option><option>IN_PROGRESS</option><option>RESOLVED</option></select>}>
      {!q.data?.length ? <p className="p-6 text-sm text-muted">No tickets.</p> : <ul className="divide-y divide-line">{q.data.map((t) => <Ticket key={t.id} t={t} onDone={() => q.refetch()} />)}</ul>}
    </Panel>
  );
}
