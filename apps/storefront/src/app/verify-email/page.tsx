'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

function Verify() {
  const token = useSearchParams().get('token') ?? '';
  const qc = useQueryClient();
  const [state, setState] = useState<'busy' | 'ok' | 'err'>('busy');
  const [msg, setMsg] = useState('');
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return; ran.current = true;
    api('/auth/email/verify', { method: 'POST', json: { token } }).then(() => { setState('ok'); qc.invalidateQueries({ queryKey: ['me'] }); }).catch((e) => { setState('err'); setMsg((e as Error).message); });
  }, [token, qc]);
  return (
    <div className="container-site flex justify-center py-8">
      <div className="card max-w-md rounded-sm p-8 text-center">
        <h1 className="text-xl font-medium">{state === 'busy' ? 'Verifying…' : state === 'ok' ? 'Email verified ✓' : 'Verification failed'}</h1>
        {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
        <Link href="/account" className="btn-primary mt-4">Go to my account</Link>
      </div>
    </div>
  );
}
export default function Page() { return <Suspense><Verify /></Suspense>; }
