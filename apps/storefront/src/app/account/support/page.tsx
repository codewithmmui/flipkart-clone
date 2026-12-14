'use client';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { cx, fmtDate } from '@/lib/format';
import { useUI } from '@/lib/store';

interface T { id: string; subject: string; message: string; reply: string | null; status: string; createdAt: string; order: { orderNumber: string } | null }
export default function Support() {
  const notify = useUI((s) => s.notify);
  const q = useQuery({ queryKey: ['tickets'], queryFn: () => api<T[]>('/me/tickets') });
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const submit = async (e: FormEvent) => { e.preventDefault(); try { await api('/me/tickets', { method: 'POST', json: { subject, message } }); setSubject(''); setMessage(''); notify('Ticket created'); q.refetch(); } catch (x) { notify((x as Error).message, 'err'); } };
  return (
    <div className="space-y-3">
      <div className="card rounded-sm p-6">
        <h1 className="text-lg font-medium">Kartzy Help Centre (demo)</h1>
        <p className="mt-1 text-sm text-muted">Raise a ticket and an admin can reply from the admin dashboard. For order issues use &ldquo;Need help?&rdquo; on the order page.</p>
        <form onSubmit={submit} className="mt-4 grid max-w-xl gap-3">
          <input required minLength={4} maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" aria-label="Subject" className="input" />
          <textarea required minLength={10} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="How can we help?" aria-label="Message" className="input h-28 py-2" />
          <button className="btn-primary w-fit px-8">Submit ticket</button>
        </form>
      </div>
      <div className="card rounded-sm">
        <h2 className="border-b border-line px-6 py-4 font-medium">Your tickets</h2>
        {!q.data?.length ? <p className="px-6 py-6 text-sm text-muted">No tickets yet.</p> : <ul className="divide-y divide-line">{q.data.map((t) => (
          <li key={t.id} className="px-6 py-4 text-sm">
            <p className="flex justify-between gap-3 font-medium"><span>{t.subject}{t.order && <span className="ml-2 text-xs text-muted">#{t.order.orderNumber}</span>}</span><span className={cx('text-xs', t.status === 'OPEN' ? 'text-[#ff9f00]' : 'text-good')}>{t.status}</span></p>
            <p className="mt-1 text-muted">{t.message}</p>
            {t.reply && <p className="mt-2 rounded-sm bg-page px-3 py-2"><b>Support:</b> {t.reply}</p>}
            <p className="mt-1 text-xs text-muted">{fmtDate(t.createdAt)}</p>
          </li>
        ))}</ul>}
      </div>
    </div>
  );
}
