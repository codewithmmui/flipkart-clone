'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock } from 'lucide-react';
import { ORDER_STATUS_LABEL } from '@kartzy/shared';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { Img, Skeleton } from '@/components/ui';

interface O { id: string; orderNumber: string; status: string; total: number; paymentMethod: string; placedAt: string; items: { id: string; title: string; imageUrl: string; quantity: number; price: number; variantName: string }[]; shippingAddress: { name: string; line1: string; city: string; pincode: string }; payments: { status: string }[]; needsPayment: boolean }

export default function Confirmation() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['order', id], queryFn: () => api<O>(`/orders/${id}`), refetchInterval: (x) => (x.state.data?.status === 'PLACED' && x.state.data.paymentMethod !== 'COD' ? 2000 : false) });
  if (q.isLoading) return <div className="container-site py-6"><Skeleton className="h-80" /></div>;
  if (!q.data) return <div className="container-site py-6"><div className="card p-8 text-center">Order not found. <Link className="link" href="/account/orders">My Orders</Link></div></div>;
  const o = q.data;
  const confirmed = o.status !== 'PLACED' || o.paymentMethod === 'COD';
  return (
    <div className="container-site py-4">
      <div className="card mx-auto max-w-3xl rounded-sm">
        <div className="flex flex-col items-center gap-2 border-b border-line px-6 py-8 text-center">
          {confirmed ? <CheckCircle2 className="h-16 w-16 text-good" /> : <Clock className="h-16 w-16 text-[#ff9f00]" />}
          <h1 className="text-2xl font-medium">{confirmed ? 'Order placed successfully!' : 'Waiting for payment confirmation…'}</h1>
          <p className="text-sm text-muted">Order ID <b className="text-ink">{o.orderNumber}</b> · {fmtDate(o.placedAt)} · {ORDER_STATUS_LABEL[o.status as keyof typeof ORDER_STATUS_LABEL] ?? o.status}</p>
          <p className="text-sm">{o.paymentMethod === 'COD' ? `Pay ${formatINR(o.total)} on delivery` : `Paid ${formatINR(o.total)} via ${o.paymentMethod.replace('_', ' ')} (sandbox)`}</p>
          {o.needsPayment && o.payments.some((p) => p.status === 'FAILED') && <Link href={`/account/orders/${o.id}`} className="btn-primary mt-2">Retry payment</Link>}
        </div>
        <ul className="divide-y divide-line">
          {o.items.map((i) => (
            <li key={i.id} className="flex items-center gap-4 px-6 py-3 text-sm">
              <span className="relative h-14 w-14 shrink-0"><Img src={i.imageUrl} alt="" sizes="56px" /></span>
              <span className="flex-1"><span className="line-clamp-1">{i.title}</span><span className="text-xs text-muted">{i.variantName} · Qty {i.quantity}</span></span>
              <span className="font-medium">{formatINR(i.price * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="border-t border-line px-6 py-4 text-sm">Delivering to <b>{o.shippingAddress.name}</b>, {o.shippingAddress.line1}, {o.shippingAddress.city} - {o.shippingAddress.pincode}</div>
        <div className="flex flex-wrap gap-3 border-t border-line px-6 py-4">
          <Link href={`/account/orders/${o.id}`} className="btn-primary">Track order</Link>
          <Link href="/" className="btn-outline">Continue shopping</Link>
        </div>
      </div>
    </div>
  );
}
