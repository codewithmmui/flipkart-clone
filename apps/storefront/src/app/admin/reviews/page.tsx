'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useUI } from '@/lib/store';
import { MiniPager, Panel } from '@/components/dash';
import { Img, Rating } from '@/components/ui';

interface R { id: string; rating: number; title: string | null; body: string; authorName: string; createdAt: string; status: string; isCertified: boolean; product: { title: string; slug: string }; images: { url: string }[] }
export default function Reviews() {
  const notify = useUI((s) => s.notify);
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['admin-reviews', status, page], queryFn: () => api<{ items: R[]; pages: number; total: number }>(`/admin/reviews?status=${status}&page=${page}`), placeholderData: (x) => x });
  const set = async (id: string, s: string) => { try { await api(`/admin/reviews/${id}`, { method: 'PATCH', json: { status: s } }); notify(`Review ${s.toLowerCase()}`); q.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <Panel title={`Review moderation (${q.data?.total ?? 0})`} action={<select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-8 rounded-sm border border-line bg-surface text-sm" aria-label="Status"><option>PENDING</option><option>APPROVED</option><option>REJECTED</option></select>}>
      {!q.data?.items.length ? <p className="p-6 text-sm text-muted">Nothing to moderate.</p> : <ul className="divide-y divide-line">{q.data.items.map((r) => (
        <li key={r.id} className="flex flex-wrap gap-4 px-4 py-3 text-sm">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><Rating value={r.rating} />{r.title && <b>{r.title}</b>}<Link href={`/p/${r.product.slug}`} className="text-xs text-brand">{r.product.title}</Link></div>
            <p className="mt-1">{r.body}</p>
            {r.images.length > 0 && <div className="mt-2 flex gap-2">{r.images.map((i, k) => <span key={k} className="relative h-12 w-12 border border-line"><Img src={i.url} alt="" sizes="48px" /></span>)}</div>}
            <p className="text-xs text-muted">{r.authorName} · {fmtDate(r.createdAt)}{r.isCertified ? ' · certified buyer' : ''}</p>
          </div>
          <div className="flex items-start gap-2">{r.status !== 'APPROVED' && <button onClick={() => set(r.id, 'APPROVED')} className="btn h-8 bg-good px-3 text-xs text-white">Approve</button>}{r.status !== 'REJECTED' && <button onClick={() => set(r.id, 'REJECTED')} className="btn h-8 border border-[#c62828] px-3 text-xs text-[#c62828]">Reject</button>}</div>
        </li>
      ))}</ul>}
      <MiniPager page={page} pages={q.data?.pages ?? 1} set={setPage} />
    </Panel>
  );
}
