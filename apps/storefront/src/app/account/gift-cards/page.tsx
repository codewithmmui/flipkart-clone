'use client';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';

export default function GiftCards() {
  const notify = useUI((s) => s.notify);
  const q = useQuery({ queryKey: ['gift-cards'], queryFn: () => api<{ id: string; code: string; balance: number; expiresAt: string }[]>('/me/gift-cards') });
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const add = async (e: FormEvent) => { e.preventDefault(); setErr(''); try { const r = await api<{ balance: number }>('/me/gift-cards', { method: 'POST', json: { code: code.trim().toUpperCase(), pin } }); notify(`Gift card added · balance ${formatINR(r.balance)}`); setCode(''); setPin(''); q.refetch(); } catch (x) { setErr((x as Error).message); } };
  return (
    <div className="space-y-3">
      <div className="card rounded-sm p-6">
        <h1 className="mb-1 text-lg font-medium">Add a Gift Card</h1>
        <p className="mb-4 text-sm text-muted">Demo gift cards only. The seeded demo card code and PIN are in the project&apos;s local demo credentials file.</p>
        <form onSubmit={add} className="grid max-w-xl gap-3 sm:grid-cols-[1fr_140px_auto]">
          <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Gift card number (KZGC-…)" aria-label="Gift card number" className="input" />
          <input required value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="6-digit PIN" aria-label="PIN" className="input" />
          <button className="btn-primary">Add</button>
        </form>
        {err && <p className="mt-2 text-sm text-[#d32f2f]" role="alert">{err}</p>}
      </div>
      <div className="card rounded-sm">
        <h2 className="border-b border-line px-6 py-4 font-medium">Your gift cards</h2>
        {!q.data?.length ? <p className="flex items-center gap-3 px-6 py-6 text-sm text-muted"><Gift className="h-6 w-6" />No gift cards added yet.</p> : (
          <ul className="divide-y divide-line">{q.data.map((g) => <li key={g.id} className="flex justify-between px-6 py-4 text-sm"><span className="font-medium tracking-wide">{g.code}<span className="block text-xs font-normal text-muted">Valid till {fmtDate(g.expiresAt)}</span></span><span className="text-lg font-medium text-good">{formatINR(g.balance)}</span></li>)}</ul>
        )}
      </div>
    </div>
  );
}
