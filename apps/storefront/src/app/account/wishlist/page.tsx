'use client';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useCartActions } from '@/lib/hooks';
import { useUI } from '@/lib/store';
import { AssuredBadge, Empty, Img, Price, Rating, Skeleton } from '@/components/ui';

interface W { id: string; productId: string; slug: string; title: string; brand: string; image: string; mrp: number; price: number; ratingAvg: number; ratingCount: number; isAssured: boolean; defaultVariantId: string | null; inStock: boolean }

export default function Wishlist() {
  const qc = useQueryClient();
  const notify = useUI((s) => s.notify);
  const { add } = useCartActions();
  const q = useQuery({ queryKey: ['wishlist'], queryFn: () => api<W[]>('/wishlist') });
  const remove = async (pid: string) => { await api(`/wishlist/${pid}`, { method: 'DELETE' }); qc.invalidateQueries({ queryKey: ['wishlist'] }); qc.invalidateQueries({ queryKey: ['wishlist-ids'] }); notify('Removed from your Wishlist'); };
  if (q.isLoading) return <Skeleton className="h-96" />;
  return (
    <div className="card rounded-sm">
      <h1 className="border-b border-line px-6 py-4 text-lg font-medium">My Wishlist ({q.data?.length ?? 0})</h1>
      {!q.data?.length ? <Empty title="Empty Wishlist" text="You have no items in your wishlist. Start adding!" action={<Link href="/" className="btn-primary px-10">Shop now</Link>} /> : q.data.map((w) => (
        <div key={w.id} className="flex gap-4 border-b border-line px-4 py-5 sm:px-6">
          <Link href={`/p/${w.slug}`} className="relative h-20 w-20 shrink-0 sm:h-24 sm:w-24"><Img src={w.image} alt="" sizes="96px" /></Link>
          <div className="min-w-0 flex-1 space-y-1">
            <Link href={`/p/${w.slug}`} className="line-clamp-2 text-sm hover:text-brand">{w.title}</Link>
            <div className="flex items-center gap-2"><Rating value={w.ratingAvg} count={w.ratingCount} />{w.isAssured && <AssuredBadge />}</div>
            <Price price={w.price} mrp={w.mrp} />
            {!w.inStock ? <p className="text-sm font-medium text-[#d32f2f]">Currently unavailable</p> : w.defaultVariantId && <button onClick={() => add.mutate({ variantId: w.defaultVariantId! }, { onSuccess: () => notify('Added to cart') })} className="text-sm font-medium text-brand">Add to cart</button>}
          </div>
          <button onClick={() => remove(w.productId)} aria-label="Remove from wishlist" className="self-start text-muted hover:text-[#d32f2f]"><Trash2 className="h-5 w-5" /></button>
        </div>
      ))}
    </div>
  );
}
