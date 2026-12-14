'use client';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useMe } from '@/lib/hooks';
import { useUI } from '@/lib/store';

export default function Settings() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const { theme, setTheme, notify } = useUI();
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api<{ id: string; userAgent: string | null; ip: string | null; createdAt: string }[]>('/auth/sessions') });
  const [prefs, setPrefs] = useState<Record<string, unknown>>({});
  const [confirm, setConfirm] = useState('');
  useEffect(() => { if (me) setPrefs(me.preferences ?? {}); }, [me]);
  const savePref = async (k: string, v: string | boolean) => {
    const next = { ...prefs, [k]: v }; setPrefs(next);
    try { await api('/me/preferences', { method: 'PUT', json: { preferences: { [k]: v } } }); qc.setQueryData(['me'], me && { ...me, preferences: next }); notify('Preference saved'); } catch (e) { notify((e as Error).message, 'err'); }
  };
  const revoke = async (id: string) => { await api(`/auth/sessions/${id}`, { method: 'DELETE' }); sessions.refetch(); notify('Session signed out'); };
  const del = async () => {
    try { await api('/me', { method: 'DELETE', json: { confirm } }); qc.clear(); window.location.href = '/'; } catch (e) { notify((e as Error).message, 'err'); }
  };
  return (
    <div className="space-y-3">
      <section className="card rounded-sm p-6">
        <h1 className="mb-4 text-lg font-medium">Preferences</h1>
        <div className="space-y-4 text-sm">
          <label className="flex items-center justify-between gap-4">Dark mode<input type="checkbox" className="h-5 w-5 accent-brand" checked={theme === 'dark'} onChange={(e) => { setTheme(e.target.checked ? 'dark' : 'light'); savePref('theme', e.target.checked ? 'dark' : 'light'); }} /></label>
          <label className="flex items-center justify-between gap-4">Email notifications (demo outbox)<input type="checkbox" className="h-5 w-5 accent-brand" checked={prefs.emailNotifications !== false} onChange={(e) => savePref('emailNotifications', e.target.checked)} /></label>
          <label className="flex items-center justify-between gap-4">SMS notifications (not sent in demo)<input type="checkbox" className="h-5 w-5 accent-brand" checked={prefs.smsNotifications === true} onChange={(e) => savePref('smsNotifications', e.target.checked)} /></label>
          <label id="payments" className="flex items-center justify-between gap-4">Preferred payment method
            <select value={String(prefs.paymentPreference ?? 'UPI')} onChange={(e) => savePref('paymentPreference', e.target.value)} className="h-9 rounded-sm border border-line bg-surface px-2"><option value="UPI">UPI</option><option value="CREDIT_CARD">Credit card</option><option value="DEBIT_CARD">Debit card</option><option value="NET_BANKING">Net banking</option><option value="COD">Cash on delivery</option></select>
          </label>
          <p className="text-xs text-muted">Only the preference is saved. Kartzy never stores card numbers, CVV or UPI PINs.</p>
        </div>
      </section>
      <section className="card rounded-sm p-6">
        <h2 className="mb-4 text-lg font-medium">Active sessions</h2>
        <ul className="divide-y divide-line text-sm">{sessions.data?.map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-3"><Laptop className="h-5 w-5 text-muted" /><span className="min-w-0 flex-1"><span className="block truncate">{s.userAgent ?? 'Unknown device'}</span><span className="text-xs text-muted">{s.ip ?? ''} · signed in {fmtDate(s.createdAt)}</span></span><button onClick={() => revoke(s.id)} className="text-xs font-medium text-brand">Sign out</button></li>
        ))}</ul>
      </section>
      <section className="card rounded-sm border border-[#ffcdd2] p-6">
        <h2 className="text-lg font-medium text-[#d32f2f]">Delete account</h2>
        <p className="mt-1 text-sm text-muted">Your personal details are removed. Past orders stay (anonymised) for accounting. This cannot be undone.</p>
        <div className="mt-3 flex max-w-md gap-2"><input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder='Type "DELETE" to confirm' aria-label="Confirm deletion" className="input" /><button disabled={confirm !== 'DELETE'} onClick={del} className="btn shrink-0 bg-[#d32f2f] text-white">Delete</button></div>
      </section>
    </div>
  );
}
