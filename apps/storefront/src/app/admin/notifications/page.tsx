'use client';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { useUI } from '@/lib/store';
import { Panel } from '@/components/dash';

export default function Broadcast() {
  const notify = useUI((s) => s.notify);
  const [f, setF] = useState({ title: '', body: '', href: '', role: 'CUSTOMER' });
  const send = async (e: FormEvent) => { e.preventDefault(); if (!window.confirm(`Send this in-app notification to every active ${f.role || 'user'}?`)) return; try { const r = await api<{ sent: number }>('/admin/notifications/broadcast', { method: 'POST', json: { title: f.title, body: f.body, href: f.href || undefined, role: f.role || undefined } }); notify(`Sent to ${r.sent} users`); setF({ ...f, title: '', body: '' }); } catch (x) { notify((x as Error).message, 'err'); } };
  return (
    <Panel title="Broadcast in-app notification">
      <form onSubmit={send} className="grid max-w-xl gap-3 p-4">
        <input required minLength={3} maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Title" className="input" aria-label="Title" />
        <textarea required minLength={3} maxLength={300} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="Message" className="input h-24 py-2" aria-label="Message" />
        <input value={f.href} onChange={(e) => setF({ ...f, href: e.target.value })} placeholder="Link (optional, e.g. /deals)" className="input" aria-label="Link" />
        <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} className="input" aria-label="Audience"><option value="CUSTOMER">All customers</option><option value="SELLER">All sellers</option><option value="">Everyone</option></select>
        <p className="text-xs text-muted">Only in-app notifications are created. No emails or SMS are sent.</p>
        <button className="btn-primary w-fit px-8">Send</button>
      </form>
    </Panel>
  );
}
