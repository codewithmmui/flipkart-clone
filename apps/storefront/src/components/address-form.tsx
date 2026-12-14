'use client';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import type { Address } from '@/lib/types';

const STATES = ['Andhra Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];

export function AddressForm({ initial, onSaved, onCancel, submitLabel = 'Save' }: { initial?: Partial<Address>; onSaved: (a: Address) => void; onCancel?: () => void; submitLabel?: string }) {
  const [f, setF] = useState({ name: '', phone: '', pincode: '', locality: '', line1: '', city: '', state: '', type: 'HOME', isDefault: false, ...initial, landmark: initial?.landmark ?? '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const lookupPin = async (pin: string) => {
    if (!/^[1-9]\d{5}$/.test(pin)) return;
    const r = await api<{ city?: string | null; state?: string | null }>(`/delivery/${pin}`).catch(() => null);
    if (r?.city) setF((x) => ({ ...x, city: x.city || r.city!, state: x.state || r.state || '' }));
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    const body = { name: f.name, phone: f.phone, pincode: f.pincode, locality: f.locality, line1: f.line1, city: f.city, state: f.state, landmark: f.landmark || undefined, type: f.type, isDefault: f.isDefault };
    try {
      const a = initial?.id ? await api<Address>(`/me/addresses/${initial.id}`, { method: 'PUT', json: body }) : await api<Address>('/me/addresses', { method: 'POST', json: body });
      onSaved(a);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <input required minLength={2} placeholder="Name" aria-label="Name" value={f.name} onChange={set('name')} className="input h-12" autoComplete="name" />
      <input required inputMode="numeric" maxLength={10} pattern="[6-9][0-9]{9}" placeholder="10-digit mobile number" aria-label="Mobile number" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} className="input h-12" autoComplete="tel" />
      <input required inputMode="numeric" maxLength={6} pattern="[1-9][0-9]{5}" placeholder="Pincode" aria-label="Pincode" value={f.pincode} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setF({ ...f, pincode: v }); if (v.length === 6) lookupPin(v); }} className="input h-12" autoComplete="postal-code" />
      <input required minLength={2} placeholder="Locality" aria-label="Locality" value={f.locality} onChange={set('locality')} className="input h-12" />
      <textarea required minLength={5} placeholder="Address (Area and Street)" aria-label="Address" value={f.line1} onChange={set('line1')} className="input h-20 py-2 sm:col-span-2" autoComplete="street-address" />
      <input required minLength={2} placeholder="City/District/Town" aria-label="City" value={f.city} onChange={set('city')} className="input h-12" autoComplete="address-level2" />
      <select required aria-label="State" value={f.state} onChange={set('state')} className="input h-12"><option value="">--Select State--</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select>
      <input placeholder="Landmark (Optional)" aria-label="Landmark" value={f.landmark} onChange={set('landmark')} className="input h-12 sm:col-span-2" />
      <div className="flex flex-wrap items-center gap-6 text-sm sm:col-span-2">
        <span className="text-muted">Address Type</span>
        {['HOME', 'WORK'].map((t) => <label key={t} className="flex items-center gap-2"><input type="radio" name="atype" checked={f.type === t} onChange={() => setF({ ...f, type: t })} className="accent-brand" />{t === 'HOME' ? 'Home' : 'Work'}</label>)}
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} className="accent-brand" />Make default</label>
      </div>
      {err && <p className="text-sm text-[#d32f2f] sm:col-span-2" role="alert">{err}</p>}
      <div className="flex gap-3 sm:col-span-2">
        <button disabled={busy} className="btn h-12 bg-buy px-10 font-semibold uppercase text-white">{submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel} className="h-12 px-6 font-medium uppercase text-brand">Cancel</button>}
      </div>
    </form>
  );
}
