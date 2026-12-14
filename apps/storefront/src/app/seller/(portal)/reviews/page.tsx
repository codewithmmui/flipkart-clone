'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useUI } from '@/lib/store';
import { MiniPager, Panel } from '@/components/dash';
import { Rating } from '@/components/ui';

interface R { id: string; rating: number; title: string | null; body: string; authorName: string; createdAt: string; sellerReply: string | null; status: string; product: { title: string; slug: string } }
function Reply({ r, onDone }: { r: R; onDone: () => void }) {
  const notify = useUI((s) => s.notify);
  const [text, setText] = useState(r.sellerReply ?? '');
  const [open, setOpen] = useState(false);
  const save = async () => { try { await api(`/seller/reviews/${r.id}/reply`, { method: 'POST', json: { reply: text } }); notify('Reply posted'); setOpen(false); onDone(); } catch (e) { notify((e as Error).message, 'err'); } };
  return open ? <div className="mt-2 flex gap-2"><input value={text} onChange={(e) => setText(e.target.value)} minLength={2} className="input h-8" aria-label="Reply" /><button onClick={save} className="btn-primary h-8 px-3 text-xs">Post</button></div> : <button onClick={() => setOpen(true)} className="mt-1 text-xs font-medium text-brand">{r.sellerReply ? 'Edit reply' : 'Reply'}</button>;
}
export default function SellerReviews() {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['seller-reviews', page], queryFn: () => api<{ items: R[]; pages: number; total: number }>(`/seller/reviews?page=${page}`), placeholderData: (x) => x });
  return (
    <Panel title={`Customer reviews (${q.data?.total ?? 0})`}>
      <ul className="divide-y divide-line">{q.data?.items.map((r) => (
        <li key={r.id} className="px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-2"><Rating value={r.rating} />{r.title && <b>{r.title}</b>}<Link href={`/p/${r.product.slug}`} className="text-xs text-brand">{r.product.title}</Link>{r.status !== 'APPROVED' && <span className="text-2xs text-[#e65100]">{r.status}</span>}</div>
          <p className="mt-1">{r.body}</p>
          <p className="text-xs text-muted">{r.authorName} · {fmtDate(r.createdAt)}</p>
          {r.sellerReply && <p className="mt-1 rounded-sm bg-page px-2 py-1 text-xs"><b>Your reply:</b> {r.sellerReply}</p>}
          <Reply r={r} onDone={() => q.refetch()} />
        </li>
      ))}</ul>
      <MiniPager page={page} pages={q.data?.pages ?? 1} set={setPage} />
    </Panel>
  );
}
