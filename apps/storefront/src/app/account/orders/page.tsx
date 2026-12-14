'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { ORDER_STATUS_LABEL } from '@kartzy/shared';
import { api } from '@/lib/api';
import { cx, fmtDate, formatINR } from '@/lib/format';
import { Empty, Img, Skeleton } from '@/components/ui';

interface Row { id: string; orderNumber: string; status: string; total: number; placedAt: string; items: { id: string; title: string; imageUrl: string; variantName: string; price: number; quantity: number }[]; events: { createdAt: string; note: string | null }[] }
const FILTERS = [['', 'All'], ['PLACED', 'Placed'], ['SHIPPED', 'On the way'], ['DELIVERED', 'Delivered'], ['CANCELLED', 'Cancelled'], ['RETURN_REQUESTED', 'Returned']] as const;
const dot = (s: string) => (['CANCELLED', 'RETURNED', 'REFUND_COMPLETED'].includes(s) ? 'bg-[#ff6161]' : s === 'DELIVERED' ? 'bg-good' : 'bg-[#ff9f00]');

export default function Orders() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const r = useQuery({ queryKey: ['orders', status, query, page], queryFn: () => api<{ items: Row[]; pages: number; total: number }>(`/orders?page=${page}${status ? `&status=${status}` : ''}${query ? `&q=${encodeURIComponent(query)}` : ''}`), placeholderData: (x) => x });
  return (
    <div className="space-y-3">
      <form onSubmit={(e) => { e.preventDefault(); setQuery(q); setPage(1); }} className="flex overflow-hidden rounded-sm bg-surface shadow-card">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your orders here" aria-label="Search orders" className="h-11 flex-1 bg-transparent px-4 text-sm outline-none" />
        <button className="flex items-center gap-2 bg-brand px-6 text-sm font-medium text-white"><Search className="h-4 w-4" />Search Orders</button>
      </form>
      <div className="no-scrollbar flex gap-2 overflow-x-auto">{FILTERS.map(([v, l]) => <button key={v} onClick={() => { setStatus(v); setPage(1); }} className={cx('shrink-0 rounded-full border px-4 py-1.5 text-sm', status === v ? 'border-brand bg-brand-light text-brand dark:bg-white/5' : 'border-line bg-surface')}>{l}</button>)}</div>
      {r.isLoading ? <Skeleton className="h-64" /> : !r.data?.items.length ? (
        <div className="card rounded-sm"><Empty title="No orders found" text="Orders you place will appear here." action={<Link href="/" className="btn-primary px-10">Start shopping</Link>} /></div>
      ) : r.data.items.map((o) => (
        <Link key={o.id} href={`/account/orders/${o.id}`} className="card block rounded-sm px-4 py-4 hover:shadow-pop sm:px-6" data-testid="order-row">
          {o.items.slice(0, 3).map((i, k) => (
            <div key={i.id} className={cx('grid grid-cols-[64px_1fr] gap-4 sm:grid-cols-[80px_1fr_120px_260px]', k > 0 && 'mt-4')}>
              <span className="relative h-16 w-16 sm:h-20 sm:w-20"><Img src={i.imageUrl} alt="" sizes="80px" /></span>
              <div className="min-w-0 text-sm"><p className="line-clamp-2 hover:text-brand">{i.title}</p><p className="mt-1 text-xs text-muted">{i.variantName}</p></div>
              <p className="hidden text-sm sm:block">{formatINR(i.price * i.quantity)}</p>
              {k === 0 && <div className="col-start-2 text-sm sm:col-start-auto"><p className="flex items-center gap-2 font-medium"><span className={cx('h-2.5 w-2.5 rounded-full', dot(o.status))} />{ORDER_STATUS_LABEL[o.status] ?? o.status} {o.status === 'DELIVERED' && o.events[0] ? `on ${fmtDate(o.events[0].createdAt, { day: 'numeric', month: 'short' })}` : ''}</p><p className="mt-1 text-xs text-muted">{o.events[0]?.note ?? `Placed on ${fmtDate(o.placedAt)}`}</p></div>}
            </div>
          ))}
          {o.items.length > 3 && <p className="mt-2 text-xs text-muted">+{o.items.length - 3} more item(s)</p>}
          <p className="mt-3 border-t border-line pt-2 text-xs text-muted">Order {o.orderNumber} · {fmtDate(o.placedAt)} · Total {formatINR(o.total)}</p>
        </Link>
      ))}
      {r.data && r.data.pages > 1 && (
        <div className="flex justify-center gap-4 py-2 text-sm"><button disabled={page <= 1} onClick={() => setPage(page - 1)} className="font-medium text-brand disabled:text-muted">Previous</button><span>Page {page} of {r.data.pages}</span><button disabled={page >= r.data.pages} onClick={() => setPage(page + 1)} className="font-medium text-brand disabled:text-muted">Next</button></div>
      )}
    </div>
  );
}
