'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import { useUI } from '@/lib/store';
import type { User } from '@/lib/types';

export default function Profile() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const notify = useUI((s) => s.notify);
  const [f, setF] = useState({ name: '', gender: '', phone: '' });
  const [edit, setEdit] = useState(false);
  const [verifyLink, setVerifyLink] = useState<string | null>(null);
  useEffect(() => { if (me) setF({ name: me.name, gender: me.gender ?? '', phone: me.phone ?? '' }); }, [me]);
  if (!me) return null;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const u = await api<User>('/me', { method: 'PATCH', json: { name: f.name, gender: f.gender || null, ...(f.phone ? { phone: f.phone } : {}) } });
      qc.setQueryData(['me'], { ...me, ...u }); setEdit(false); notify('Profile updated');
    } catch (x) { notify((x as Error).message, 'err'); }
  };
  const verify = async () => {
    const r = await api<{ alreadyVerified?: boolean; demoLink?: string }>('/auth/email/verify/request', { method: 'POST' });
    if (r.alreadyVerified) notify('Email already verified'); else { setVerifyLink(r.demoLink ?? null); notify('Verification email sent (demo outbox)'); }
  };
  return (
    <div className="card space-y-8 rounded-sm p-6 sm:p-8">
      <form onSubmit={save} className="space-y-5">
        <div className="flex items-center gap-6"><h1 className="text-lg font-medium">Personal Information</h1><button type="button" onClick={() => setEdit(!edit)} className="text-sm font-medium text-brand">{edit ? 'Cancel' : 'Edit'}</button></div>
        <input disabled={!edit} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Full name" className="input h-12 max-w-sm disabled:bg-page disabled:text-muted" minLength={2} required />
        <div><p className="mb-2 text-sm">Your Gender</p><div className="flex gap-6 text-sm">{[['MALE', 'Male'], ['FEMALE', 'Female'], ['OTHER', 'Other']].map(([v, l]) => <label key={v} className="flex items-center gap-2"><input type="radio" disabled={!edit} name="g" checked={f.gender === v} onChange={() => setF({ ...f, gender: v })} className="accent-brand" />{l}</label>)}</div></div>
        <div><p className="mb-2 text-lg font-medium">Mobile Number</p><input disabled={!edit} value={f.phone} inputMode="numeric" maxLength={10} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} aria-label="Mobile number" className="input h-12 max-w-sm disabled:bg-page disabled:text-muted" /></div>
        {edit && <button className="btn-primary h-12 px-10">Save</button>}
      </form>
      <div>
        <p className="mb-2 text-lg font-medium">Email Address</p>
        <p className="text-sm">{me.email ?? '—'} {me.email && (me.emailVerified ? <span className="ml-2 rounded-sm bg-good/10 px-2 py-0.5 text-xs font-medium text-good">Verified</span> : <button onClick={verify} className="ml-2 text-xs font-medium text-brand">Verify email</button>)}</p>
        {verifyLink && <p className="mt-2 text-xs">Demo mode: <Link className="link" href={verifyLink}>open your verification link</Link></p>}
      </div>
      <div className="border-t border-line pt-6 text-sm">
        <h2 className="mb-3 text-lg font-medium">FAQs</h2>
        <p className="font-medium">What happens when I update my email address (or mobile number)?</p>
        <p className="mt-1 text-muted">Your login email id (or mobile number) changes. You&apos;ll receive all account related communication on your updated email address (demo outbox) or mobile number.</p>
        <p className="mt-4 font-medium">Is this a real store?</p>
        <p className="mt-1 text-muted">No. Kartzy is an independent demonstration project. Orders and payments are simulated.</p>
      </div>
      <div className="flex gap-6 border-t border-line pt-6 text-sm font-medium"><Link href="/account/settings" className="text-brand">Deactivate / Delete Account</Link></div>
    </div>
  );
}
