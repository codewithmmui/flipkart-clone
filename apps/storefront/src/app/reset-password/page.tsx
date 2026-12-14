'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { api } from '@/lib/api';

function Reset() {
  const token = useSearchParams().get('token') ?? '';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => { e.preventDefault(); setErr(''); if (pw !== pw2) return setErr('Passwords do not match'); try { await api('/auth/password/reset', { method: 'POST', json: { token, password: pw } }); setDone(true); } catch (x) { setErr((x as Error).message); } };
  return (
    <div className="container-site flex justify-center py-8">
      {done ? <div className="card max-w-md rounded-sm p-8 text-center"><h1 className="text-xl font-medium">Password updated</h1><p className="mt-2 text-sm text-muted">All other sessions were signed out.</p><Link href="/login" className="btn-primary mt-4">Login</Link></div> : (
        <form onSubmit={submit} className="card w-full max-w-md space-y-4 rounded-sm p-8">
          <h1 className="text-xl font-medium">Set a new password</h1>
          <input type="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" aria-label="New password" className="input h-11" autoComplete="new-password" />
          <input type="password" required minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder="Confirm password" aria-label="Confirm password" className="input h-11" autoComplete="new-password" />
          {!token && <p className="text-sm text-[#d32f2f]">This link is missing its token.</p>}
          {err && <p className="text-sm text-[#d32f2f]">{err}</p>}
          <button disabled={!token} className="btn h-11 w-full bg-buy text-white">Update password</button>
        </form>
      )}
    </div>
  );
}
export default function Page() { return <Suspense><Reset /></Suspense>; }
