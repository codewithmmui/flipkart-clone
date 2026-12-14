'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';

export default function Forgot() {
  const [email, setEmail] = useState('');
  const [res, setRes] = useState<{ message: string; demoLink?: string } | null>(null);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => { e.preventDefault(); setErr(''); try { setRes(await api('/auth/password/forgot', { method: 'POST', json: { email } })); } catch (x) { setErr((x as Error).message); } };
  return (
    <div className="container-site flex justify-center py-8">
      <form onSubmit={submit} className="card w-full max-w-md space-y-4 rounded-sm p-8">
        <h1 className="text-xl font-medium">Forgot your password?</h1>
        <p className="text-sm text-muted">Enter your account email and we&apos;ll send a reset link (written to the demo outbox).</p>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email" className="input h-11" autoComplete="email" />
        {err && <p className="text-sm text-[#d32f2f]">{err}</p>}
        {res && <p className="rounded-sm bg-good/10 p-3 text-sm">{res.message}{res.demoLink && <> Demo mode: <Link href={res.demoLink} className="link">open reset link</Link></>}</p>}
        <button className="btn h-11 w-full bg-buy text-white">Send reset link</button>
        <Link href="/login" className="block text-center text-sm text-brand">Back to login</Link>
      </form>
    </div>
  );
}
