'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AuthPanel } from '@/components/auth';

function Login() {
  const next = useSearchParams().get('next');
  const safe = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const err = useSearchParams().get('error');
  return (
    <div className="container-site flex flex-col items-center py-6">
      {err && <p className="mb-3 rounded-sm bg-[#fdecea] px-4 py-2 text-sm text-[#b71c1c]">Sign-in failed: {err.slice(0, 80)}</p>}
      <div className="card overflow-hidden rounded-sm"><AuthPanel next={safe} /></div>
    </div>
  );
}
export default function Page() { return <Suspense><Login /></Suspense>; }
