'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MoreVertical } from 'lucide-react';
import { api } from '@/lib/api';
import { useUI } from '@/lib/store';
import type { Address } from '@/lib/types';
import { AddressForm } from '@/components/address-form';
import { Skeleton } from '@/components/ui';

function Addresses() {
  const router = useRouter();
  const next = useSearchParams().get('next');
  const notify = useUI((s) => s.notify);
  const q = useQuery({ queryKey: ['addresses'], queryFn: () => api<Address[]>('/me/addresses') });
  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const del = async (id: string) => { try { await api(`/me/addresses/${id}`, { method: 'DELETE' }); q.refetch(); notify('Address deleted'); } catch (e) { notify((e as Error).message, 'err'); } };
  const saved = () => { setEditing(null); q.refetch(); notify('Address saved'); if (next?.startsWith('/')) router.push(next); };
  if (q.isLoading) return <Skeleton className="h-96" />;
  return (
    <div className="card rounded-sm p-4 sm:p-6">
      <h1 className="mb-4 text-lg font-medium">Manage Addresses</h1>
      {editing === 'new' ? <div className="mb-4 rounded-sm bg-brand-light/50 p-4 dark:bg-white/5"><p className="mb-3 text-sm font-medium uppercase text-brand">Add a new address</p><AddressForm onSaved={saved} onCancel={() => setEditing(null)} /></div>
        : <button onClick={() => setEditing('new')} className="mb-4 w-full rounded-sm border border-line px-4 py-4 text-left text-sm font-medium uppercase text-brand">+ Add a new address</button>}
      <ul className="divide-y divide-line rounded-sm border border-line">
        {q.data?.map((a) => (
          <li key={a.id} className="relative p-4 sm:p-6">
            {editing !== 'new' && editing?.id === a.id ? <AddressForm initial={a} onSaved={saved} onCancel={() => setEditing(null)} /> : (
              <>
                <span className="rounded-sm bg-page px-2 py-0.5 text-2xs font-medium uppercase text-muted">{a.type}</span>{a.isDefault && <span className="ml-2 text-2xs font-medium text-good">DEFAULT</span>}
                <p className="mt-2 text-sm"><b>{a.name}</b> <b className="ml-4">{a.phone}</b></p>
                <p className="text-sm">{a.line1}, {a.locality}, {a.city}, {a.state} - <b>{a.pincode}</b></p>
                <button aria-label="Address options" onClick={() => setMenu(menu === a.id ? null : a.id)} className="absolute right-4 top-4"><MoreVertical className="h-5 w-5 text-muted" /></button>
                {menu === a.id && <div className="absolute right-4 top-10 z-10 w-28 rounded-sm bg-surface py-1 text-sm shadow-pop"><button onClick={() => { setEditing(a); setMenu(null); }} className="block w-full px-4 py-2 text-left hover:bg-page">Edit</button><button onClick={() => { setMenu(null); del(a.id); }} className="block w-full px-4 py-2 text-left hover:bg-page">Delete</button></div>}
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
export default function Page() { return <Suspense><Addresses /></Suspense>; }
