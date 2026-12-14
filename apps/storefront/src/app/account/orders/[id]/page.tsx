'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Headphones, RotateCcw, ShoppingCart, XCircle } from 'lucide-react';
import { ORDER_FLOW, ORDER_STATUS_LABEL } from '@kartzy/shared';
import { api } from '@/lib/api';
import { cx, fmtDate, formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import { Img, Modal, Skeleton } from '@/components/ui';

interface Item { id: string; title: string; variantName: string; imageUrl: string; quantity: number; price: number; mrp: number; status: string; slug?: string; canReturn: boolean; returnWindowEndsAt: string | null; seller: { displayName: string } }
interface Detail {
  id: string; orderNumber: string; status: string; paymentMethod: string; placedAt: string; itemsMrp: number; itemsTotal: number; discount: number; couponCode: string | null; couponDiscount: number; deliveryFee: number; platformFee: number; giftCardAmount: number; total: number; cancelReason: string | null;
  shippingAddress: { name: string; phone: string; line1: string; locality: string; city: string; state: string; pincode: string };
  items: Item[]; events: { id: number; status: string; note: string | null; location: string | null; createdAt: string }[];
  payments: { id: string; method: string; amount: number; status: string; createdAt: string; failureReason: string | null }[];
  shipments: { carrier: string; trackingId: string; expectedAt: string }[]; refunds: { id: string; amount: number; status: string; createdAt: string }[];
  canCancel: boolean; needsPayment: boolean;
}

function Timeline({ o }: { o: Detail }) {
  const at = (s: string) => o.events.find((e) => e.status === s);
  const off = ['CANCELLED', 'RETURN_REQUESTED', 'RETURNED', 'REFUND_INITIATED', 'REFUND_COMPLETED'];
  const branch = o.events.filter((e) => off.includes(e.status));
  const base = (ORDER_FLOW as readonly string[]).filter((s) => s !== 'PAYMENT_CONFIRMED' || o.paymentMethod !== 'COD');
  const reached = base.filter((s) => at(s));
  const steps = branch.length ? [...reached, ...branch.map((b) => b.status)] : base;
  return (
    <ol className="relative space-y-0" aria-label="Order tracking">
      {steps.map((s, i) => {
        const ev = at(s); const done = !!ev; const red = ['CANCELLED', 'RETURNED'].includes(s);
        return (
          <li key={s + i} className="relative flex gap-4 pb-6 last:pb-0">
            {i < steps.length - 1 && <span className={cx('absolute left-[7px] top-4 h-full w-0.5', done && at(steps[i + 1]) ? (red ? 'bg-[#ff6161]' : 'bg-good') : 'bg-line')} />}
            <span className={cx('relative z-10 mt-0.5 h-4 w-4 shrink-0 rounded-full border-2', done ? (red ? 'border-[#ff6161] bg-[#ff6161]' : 'border-good bg-good') : 'border-line bg-surface')} />
            <div className="text-sm">
              <p className={cx('font-medium', !done && 'text-muted')}>{ORDER_STATUS_LABEL[s] ?? s}{ev && <span className="ml-2 text-xs font-normal text-muted">{fmtDate(ev.createdAt, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>}</p>
              {ev?.note && <p className="text-xs text-muted">{ev.note}{ev.location ? ` · ${ev.location}` : ''}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const notify = useUI((s) => s.notify);
  const q = useQuery({ queryKey: ['order', id], queryFn: () => api<Detail>(`/orders/${id}`), refetchInterval: 15_000 });
  const [modal, setModal] = useState<'cancel' | 'return' | 'support' | null>(null);
  const [reason, setReason] = useState('');
  const [retType, setRetType] = useState<'RETURN' | 'REPLACEMENT'>('RETURN');
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (q.isLoading) return <Skeleton className="h-96" />;
  if (!q.data) return <div className="card p-8 text-center">Order not found.</div>;
  const o = q.data;
  const act = async (fn: () => Promise<unknown>, msg: string) => { setBusy(true); try { await fn(); notify(msg); setModal(null); setReason(''); qc.invalidateQueries({ queryKey: ['order', id] }); qc.invalidateQueries({ queryKey: ['orders'] }); } catch (e) { notify((e as Error).message, 'err'); } finally { setBusy(false); } };
  const retry = async () => { try { const p = await api<{ id: string; next: string }>(`/orders/${id}/pay`, { method: 'POST' }); if (p.next === 'SANDBOX_CHECKOUT') router.push(`/pay/${p.id}`); else notify('Use the Razorpay window to complete payment'); } catch (e) { notify((e as Error).message, 'err'); } };
  const buyAgain = () => act(async () => { const r = await api<{ failed: string[] }>(`/orders/${id}/buy-again`, { method: 'POST' }); qc.invalidateQueries({ queryKey: ['cart'] }); if (r.failed.length) notify(`Unavailable: ${r.failed.join(', ')}`, 'err'); router.push('/cart'); }, 'Items added to cart');
  const returnable = o.items.filter((i) => i.canReturn);
  const a = o.shippingAddress;
  return (
    <div className="space-y-3">
      <div className="card grid gap-6 rounded-sm p-6 md:grid-cols-3">
        <div className="text-sm"><h2 className="mb-2 font-medium">Delivery Address</h2><p className="font-medium">{a.name}</p><p>{a.line1}, {a.locality}</p><p>{a.city}, {a.state} - {a.pincode}</p><p className="mt-2"><b>Phone</b> {a.phone}</p></div>
        <div className="text-sm"><h2 className="mb-2 font-medium">Order {o.orderNumber}</h2><p>Placed {fmtDate(o.placedAt, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p><p>Payment: {o.paymentMethod.replace('_', ' ')}</p>{o.shipments[0] && <p className="mt-1 text-xs text-muted">{o.shipments[0].carrier} · AWB {o.shipments[0].trackingId}</p>}</div>
        <div className="flex flex-col gap-2 text-sm">
          <h2 className="font-medium">More actions</h2>
          <a href={`/api/orders/${o.id}/invoice`} className="flex items-center gap-2 font-medium text-brand"><Download className="h-4 w-4" />Download Invoice</a>
          {o.needsPayment && <button onClick={retry} className="btn-primary h-9 w-fit">Complete payment</button>}
          {o.canCancel && <button onClick={() => setModal('cancel')} className="flex items-center gap-2 font-medium text-[#d32f2f]"><XCircle className="h-4 w-4" />Cancel order</button>}
          {returnable.length > 0 && <button onClick={() => { setSel(returnable.map((i) => i.id)); setModal('return'); }} className="flex items-center gap-2 font-medium text-brand"><RotateCcw className="h-4 w-4" />Return / Replace</button>}
          <button onClick={() => setModal('support')} className="flex items-center gap-2 font-medium text-brand"><Headphones className="h-4 w-4" />Need help?</button>
          <button onClick={buyAgain} disabled={busy} className="flex items-center gap-2 font-medium text-brand"><ShoppingCart className="h-4 w-4" />Buy again</button>
        </div>
      </div>
      <div className="card grid gap-6 rounded-sm p-6 lg:grid-cols-[1fr_320px]">
        <ul className="divide-y divide-line">
          {o.items.map((i) => (
            <li key={i.id} className="flex gap-4 py-3 first:pt-0">
              <Link href={i.slug ? `/p/${i.slug}` : '#'} className="relative h-20 w-20 shrink-0"><Img src={i.imageUrl} alt="" sizes="80px" /></Link>
              <div className="min-w-0 flex-1 text-sm">
                <p className="line-clamp-2">{i.title}</p><p className="text-xs text-muted">{i.variantName} · Qty {i.quantity} · Seller: {i.seller.displayName}</p>
                <p className="mt-1 font-medium">{formatINR(i.price * i.quantity)}</p>
                {i.status !== o.status && <p className="text-xs font-medium text-[#ff9f00]">{ORDER_STATUS_LABEL[i.status]}</p>}
                {i.returnWindowEndsAt && i.canReturn && <p className="text-xs text-muted">Return window till {fmtDate(i.returnWindowEndsAt)}</p>}
                {o.status === 'DELIVERED' && i.slug && <Link href={`/p/${i.slug}#reviews`} className="text-xs font-medium text-brand">★ Rate &amp; Review Product</Link>}
              </div>
            </li>
          ))}
        </ul>
        <div><Timeline o={o} />{o.cancelReason && <p className="mt-3 text-xs text-muted">Reason: {o.cancelReason}</p>}</div>
      </div>
      <div className="card grid gap-6 rounded-sm p-6 md:grid-cols-2">
        <dl className="space-y-2 text-sm">
          <h2 className="mb-2 font-medium">Price Details</h2>
          <div className="flex justify-between"><dt>List price</dt><dd>{formatINR(o.itemsMrp)}</dd></div>
          <div className="flex justify-between"><dt>Selling price</dt><dd>{formatINR(o.itemsTotal)}</dd></div>
          {o.couponDiscount > 0 && <div className="flex justify-between"><dt>Coupon {o.couponCode}</dt><dd className="text-good">− {formatINR(o.couponDiscount)}</dd></div>}
          <div className="flex justify-between"><dt>Delivery</dt><dd>{o.deliveryFee ? formatINR(o.deliveryFee) : 'Free'}</dd></div>
          <div className="flex justify-between"><dt>Platform fee</dt><dd>{formatINR(o.platformFee)}</dd></div>
          {o.giftCardAmount > 0 && <div className="flex justify-between"><dt>Gift card</dt><dd className="text-good">− {formatINR(o.giftCardAmount)}</dd></div>}
          <div className="flex justify-between border-t border-dashed border-line pt-2 font-medium"><dt>Total</dt><dd>{formatINR(o.total)}</dd></div>
        </dl>
        <div className="space-y-3 text-sm">
          <h2 className="font-medium">Payments &amp; Refunds</h2>
          {o.payments.map((p) => <p key={p.id} className="flex justify-between"><span>{p.method.replace('_', ' ')} · {fmtDate(p.createdAt)}{p.failureReason ? <span className="block text-xs text-[#d32f2f]">{p.failureReason}</span> : null}</span><span className={cx('font-medium', p.status === 'CAPTURED' ? 'text-good' : p.status === 'FAILED' ? 'text-[#d32f2f]' : '')}>{p.status} {formatINR(p.amount)}</span></p>)}
          {o.refunds.map((r) => <p key={r.id} className="flex justify-between"><span>Refund · {fmtDate(r.createdAt)}</span><span className="font-medium text-good">{r.status} {formatINR(r.amount)}</span></p>)}
          {!o.payments.length && !o.refunds.length && <p className="text-muted">Pay on delivery</p>}
        </div>
      </div>

      <Modal open={modal === 'cancel'} onClose={() => setModal(null)} label="Cancel order" className="sm:w-[440px]">
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); act(() => api(`/orders/${id}/cancel`, { method: 'POST', json: { reason: reason || undefined } }), 'Order cancelled'); }} className="space-y-4 p-6">
          <h2 className="text-lg font-medium">Cancel this order?</h2>
          <select value={reason} onChange={(e) => setReason(e.target.value)} className="input" aria-label="Reason"><option value="">Select a reason</option><option>Ordered by mistake</option><option>Found a better price</option><option>Delivery is taking too long</option><option>Changed my mind</option></select>
          <p className="text-xs text-muted">Prepaid amount is refunded to the original payment method (simulated).</p>
          <button disabled={busy} className="btn h-11 w-full bg-[#d32f2f] text-white">Confirm cancellation</button>
        </form>
      </Modal>
      <Modal open={modal === 'return'} onClose={() => setModal(null)} label="Return or replace" className="sm:w-[480px]">
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); act(() => api(`/orders/${id}/return`, { method: 'POST', json: { itemIds: sel, reason, type: retType } }), retType === 'RETURN' ? 'Return requested' : 'Replacement requested'); }} className="space-y-4 p-6">
          <h2 className="text-lg font-medium">Return or replace items</h2>
          {returnable.map((i) => <label key={i.id} className="flex items-center gap-3 text-sm"><input type="checkbox" className="accent-brand" checked={sel.includes(i.id)} onChange={() => setSel(sel.includes(i.id) ? sel.filter((x) => x !== i.id) : [...sel, i.id])} />{i.title}</label>)}
          <div className="flex gap-6 text-sm">{(['RETURN', 'REPLACEMENT'] as const).map((t) => <label key={t} className="flex items-center gap-2"><input type="radio" className="accent-brand" checked={retType === t} onChange={() => setRetType(t)} />{t === 'RETURN' ? 'Return for refund' : 'Replacement'}</label>)}</div>
          <textarea required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Tell us what went wrong" className="input h-24 py-2" />
          <button disabled={busy || !sel.length} className="btn-primary h-11 w-full">Submit request</button>
        </form>
      </Modal>
      <Modal open={modal === 'support'} onClose={() => setModal(null)} label="Contact support" className="sm:w-[480px]">
        <SupportForm orderId={o.id} orderNumber={o.orderNumber} onDone={() => setModal(null)} />
      </Modal>
    </div>
  );
}

function SupportForm({ orderId, orderNumber, onDone }: { orderId: string; orderNumber: string; onDone: () => void }) {
  const notify = useUI((s) => s.notify);
  const [subject, setSubject] = useState(`Help with order ${orderNumber}`);
  const [message, setMessage] = useState('');
  const submit = async (e: FormEvent) => { e.preventDefault(); try { await api('/me/tickets', { method: 'POST', json: { subject, message, orderId } }); notify('Ticket raised. Our (demo) team will reply soon.'); onDone(); } catch (x) { notify((x as Error).message, 'err'); } };
  return (
    <form onSubmit={submit} className="space-y-3 p-6">
      <h2 className="text-lg font-medium">Contact customer support</h2>
      <input required minLength={4} value={subject} onChange={(e) => setSubject(e.target.value)} className="input" aria-label="Subject" />
      <textarea required minLength={10} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Describe your issue (min 10 characters)" className="input h-28 py-2" aria-label="Message" />
      <button className="btn-primary h-11 w-full">Submit</button>
    </form>
  );
}
