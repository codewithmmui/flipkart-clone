'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BadgePercent, Truck, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import { useUI } from '@/lib/store';
import { AuthPanel } from '@/components/auth';
import { Logo } from '@/components/ui';

export default function SellerRegister() {
  const { data: me, isLoading } = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  const notify = useUI((s) => s.notify);
  const [f, setF] = useState({ displayName: '', businessName: '', gstin: '', pan: '', pickupAddress: '', pickupPincode: '' });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: k === 'gstin' || k === 'pan' ? e.target.value.toUpperCase() : e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    try {
      await api('/seller/register', { method: 'POST', json: { ...f, pan: f.pan || undefined } });
      await api('/auth/refresh', { method: 'POST' }); // new access token carries the SELLER role
      await qc.invalidateQueries({ queryKey: ['me'] });
      notify('Seller account created'); router.push('/seller');
    } catch (x) { setErr((x as Error).message); }
  };
  return (
    <div className="min-h-screen bg-page">
      <header className="bg-surface shadow-head"><div className="container-site flex h-14 items-center gap-4"><Link href="/" className="rounded-md bg-kyellow px-3 py-1"><Logo small /></Link><span className="font-medium">Seller Hub (demo)</span>{me?.role === 'SELLER' && <Link href="/seller" className="ml-auto text-sm font-medium text-brand">Go to dashboard →</Link>}</div></header>
      <div className="bg-brand py-10 text-white"><div className="container-site"><h1 className="text-3xl font-semibold">Sell on Kartzy (demo)</h1><p className="mt-2 max-w-xl text-white/90">Try the full seller workflow: register, list products, manage inventory and fulfil orders. Nothing here is a real business relationship.</p>
        <div className="mt-6 grid max-w-2xl grid-cols-3 gap-4 text-sm">{[[Users, 'Demo shoppers'], [Truck, 'Simulated shipping'], [BadgePercent, 'Commission reports']].map(([I, l]) => { const Icon = I as typeof Users; return <span key={l as string} className="flex items-center gap-2"><Icon className="h-5 w-5 text-kyellow" />{l as string}</span>; })}</div></div></div>
      <div className="container-site py-6">
        {isLoading ? null : !me ? <div className="flex justify-center"><div className="card overflow-hidden rounded-sm"><AuthPanel next="/seller/register" /></div></div>
          : me.role !== 'CUSTOMER' ? <div className="card rounded-sm p-8 text-center">You already have a {me.role.toLowerCase()} account. <Link href={me.role === 'SELLER' ? '/seller' : '/admin'} className="link">Open dashboard</Link></div> : (
          <form onSubmit={submit} className="card mx-auto grid max-w-2xl gap-3 rounded-sm p-6 sm:grid-cols-2">
            <h2 className="text-lg font-medium sm:col-span-2">Business information</h2>
            <input required minLength={3} placeholder="Store display name" value={f.displayName} onChange={set('displayName')} className="input" aria-label="Display name" />
            <input required minLength={3} placeholder="Business name" value={f.businessName} onChange={set('businessName')} className="input" aria-label="Business name" />
            <input required placeholder="GSTIN (demo, e.g. 29DEMO1234X1Z5)" value={f.gstin} onChange={set('gstin')} maxLength={15} className="input" aria-label="GSTIN" />
            <input placeholder="PAN (optional, demo)" value={f.pan} onChange={set('pan')} maxLength={10} className="input" aria-label="PAN" />
            <textarea required minLength={10} placeholder="Pickup address" value={f.pickupAddress} onChange={set('pickupAddress')} className="input h-20 py-2 sm:col-span-2" aria-label="Pickup address" />
            <input required inputMode="numeric" maxLength={6} placeholder="Pickup pincode" value={f.pickupPincode} onChange={(e) => setF({ ...f, pickupPincode: e.target.value.replace(/\D/g, '') })} className="input" aria-label="Pickup pincode" />
            <p className="text-xs text-muted sm:col-span-2">Use made-up demo values only. Do not enter a real GSTIN or PAN.</p>
            {err && <p className="text-sm text-[#d32f2f] sm:col-span-2" role="alert">{err}</p>}
            <button className="btn h-11 bg-buy font-semibold text-white sm:col-span-2">Register as seller</button>
          </form>
        )}
      </div>
    </div>
  );
}
