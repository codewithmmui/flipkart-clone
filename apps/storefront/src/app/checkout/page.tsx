'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { cx, fmtDate, formatINR } from '@/lib/format';
import { useCart, useCartActions, useLogout, useMe } from '@/lib/hooks';
import type { Address } from '@/lib/types';
import { AddressForm } from '@/components/address-form';
import { AuthPanel } from '@/components/auth';
import { PriceDetails } from '@/components/price';
import { Img, Logo, Skeleton } from '@/components/ui';

const METHODS = [
  { id: 'UPI', label: 'UPI', sub: 'Pay by any UPI app (sandbox)' },
  { id: 'CREDIT_CARD', label: 'Credit Card', sub: 'Hosted sandbox gateway — card details never touch Kartzy' },
  { id: 'DEBIT_CARD', label: 'Debit Card', sub: 'Hosted sandbox gateway' },
  { id: 'NET_BANKING', label: 'Net Banking', sub: 'Simulated bank redirect' },
  { id: 'WALLET', label: 'Wallets', sub: 'Simulated wallet' },
  { id: 'EMI', label: 'EMI (Easy Installments)', sub: 'Simulated EMI approval' },
  { id: 'COD', label: 'Cash on Delivery', sub: 'Pay when your order arrives' },
] as const;

type Step = 1 | 2 | 3 | 4;

declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void } } }

function StepBox({ n, title, active, done, summary, onChange, children }: { n: number; title: string; active: boolean; done: boolean; summary?: React.ReactNode; onChange?: () => void; children?: React.ReactNode }) {
  return (
    <section className="card rounded-sm" aria-current={active ? 'step' : undefined}>
      <header className={cx('flex items-center gap-4 px-6 py-3', active ? 'bg-brand text-white' : '')}>
        <span className={cx('grid h-5 w-5 place-items-center rounded-sm text-xs font-semibold', active ? 'bg-white text-brand' : 'bg-page text-brand')}>{n}</span>
        <div className="flex-1">
          <h2 className={cx('flex items-center gap-2 text-base font-medium uppercase', !active && 'text-muted')}>{title}{done && !active && <Check className="h-4 w-4 text-brand" />}</h2>
          {done && !active && summary && <div className="mt-0.5 text-sm text-ink">{summary}</div>}
        </div>
        {done && !active && onChange && <button onClick={onChange} className="rounded-sm border border-line px-6 py-2 text-sm font-medium uppercase text-brand">Change</button>}
      </header>
      {active && <div className="px-4 py-4 sm:px-6">{children}</div>}
    </section>
  );
}

export default function Checkout() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: me, isLoading: meLoading } = useMe();
  const { data: cart, isLoading: cartLoading } = useCart();
  const actions = useCartActions();
  const logout = useLogout();
  const addresses = useQuery({ queryKey: ['addresses'], queryFn: () => api<Address[]>('/me/addresses'), enabled: !!me });
  const [step, setStep] = useState<Step>(1);
  const [adding, setAdding] = useState(false);
  const [method, setMethod] = useState<string>('UPI');
  const [giftCard, setGiftCard] = useState('');
  const [err, setErr] = useState('');
  const [placing, setPlacing] = useState(false);
  // One idempotency key per checkout attempt: double clicks or retries never create two orders.
  const idemKey = useRef<string>('');
  useEffect(() => { idemKey.current = crypto.randomUUID(); }, []);

  const advanced = useRef(false);
  useEffect(() => { if (me && cart && !advanced.current) { advanced.current = true; setStep(cart.addressId ? 3 : 2); } }, [me, cart]);
  useEffect(() => { if (!cartLoading && cart && cart.items.length === 0 && !placing) router.replace('/cart'); }, [cart, cartLoading, placing, router]);

  const selected = useMemo(() => addresses.data?.find((a) => a.id === cart?.addressId) ?? null, [addresses.data, cart?.addressId]);
  if (meLoading || cartLoading || !cart) return <Shell><Skeleton className="h-96" /></Shell>;

  const place = async () => {
    if (!cart.addressId) { setStep(2); return; }
    setErr(''); setPlacing(true);
    try {
      const r = await api<{ order: { id: string; orderNumber: string }; payment: { id: string; next: string; providerOrderId?: string; keyId?: string; amount: number } }>('/orders', {
        method: 'POST', headers: { 'Idempotency-Key': idemKey.current }, json: { addressId: cart.addressId, paymentMethod: method, ...(giftCard ? { giftCardCode: giftCard.trim().toUpperCase() } : {}) },
      });
      qc.invalidateQueries({ queryKey: ['cart'] });
      const { order, payment } = r;
      if (payment.next === 'CONFIRMED') return router.replace(`/orders/${order.id}/confirmation`);
      if (payment.next === 'RAZORPAY_CHECKOUT') return openRazorpay(order.id, payment);
      router.replace(`/pay/${payment.id}`);
    } catch (e) { setErr((e as Error).message); setPlacing(false); idemKey.current = crypto.randomUUID(); }
  };

  const openRazorpay = async (orderId: string, payment: { id: string; providerOrderId?: string; keyId?: string; amount: number }) => {
    await new Promise<void>((res, rej) => { if (window.Razorpay) return res(); const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = () => res(); s.onerror = () => rej(new Error('Could not load Razorpay')); document.body.appendChild(s); });
    const rz = new window.Razorpay!({
      key: payment.keyId, order_id: payment.providerOrderId, amount: payment.amount * 100, currency: 'INR', name: 'Kartzy (demo)', description: 'Test-mode payment',
      prefill: { name: me?.name, email: me?.email ?? undefined, contact: me?.phone ?? undefined }, theme: { color: '#2874F0' },
      handler: async (resp: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
        await api('/payments/verify', { method: 'POST', json: { paymentId: payment.id, providerOrderId: resp.razorpay_order_id, providerPaymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature } }).catch(() => undefined);
        router.replace(`/orders/${orderId}/confirmation`);
      },
      modal: { ondismiss: () => router.replace(`/account/orders/${orderId}`) },
    });
    rz.open();
  };

  return (
    <Shell>
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          <StepBox n={1} title="Login" active={step === 1} done={!!me} summary={me && <><b>{me.name}</b> <span className="text-muted">{me.email ?? me.phone}</span></>} onChange={() => setStep(1)}>
            {me ? (
              <div className="space-y-3 text-sm">
                <p>Logged in as <b>{me.name}</b> ({me.email ?? me.phone})</p>
                <button onClick={logout} className="font-medium text-brand">Logout &amp; sign in to another account</button>
                <div><button onClick={() => setStep(2)} className="btn h-12 bg-buy px-10 font-semibold uppercase text-white">Continue checkout</button></div>
              </div>
            ) : <div className="-mx-4 -my-4 sm:-mx-6"><AuthPanel /></div>}
          </StepBox>

          <StepBox n={2} title="Delivery address" active={step === 2} done={!!selected} summary={selected && <><b>{selected.name}</b> {selected.line1}, {selected.city} - <b>{selected.pincode}</b></>} onChange={() => setStep(2)}>
            <ul className="divide-y divide-line">
              {addresses.data?.map((a) => (
                <li key={a.id} className="py-3">
                  <label className="flex cursor-pointer gap-4">
                    <input type="radio" name="addr" className="mt-1 h-4 w-4 accent-brand" checked={cart.addressId === a.id} onChange={() => actions.address.mutate(a.id)} />
                    <span className="text-sm">
                      <b>{a.name}</b> <span className="ml-1 rounded-sm bg-page px-1.5 text-2xs font-medium text-muted">{a.type}</span> <b className="ml-2">{a.phone}</b>
                      <span className="mt-1 block">{a.line1}, {a.locality}, {a.city}, {a.state} - <b>{a.pincode}</b></span>
                    </span>
                  </label>
                  {cart.addressId === a.id && <button onClick={() => setStep(3)} className="btn ml-8 mt-3 h-12 bg-buy px-10 font-semibold uppercase text-white">Deliver here</button>}
                </li>
              ))}
            </ul>
            {adding ? (
              <div className="mt-3 rounded-sm bg-brand-light/50 p-4 dark:bg-white/5"><AddressForm submitLabel="Save and deliver here" onCancel={() => setAdding(false)} onSaved={async (a) => { setAdding(false); await addresses.refetch(); await actions.address.mutateAsync(a.id); setStep(3); }} /></div>
            ) : <button onClick={() => setAdding(true)} className="mt-2 py-3 text-sm font-medium text-brand">+ Add a new address</button>}
          </StepBox>

          <StepBox n={3} title="Order summary" active={step === 3} done={step > 3} summary={<>{cart.totals.itemCount} item{cart.totals.itemCount > 1 ? 's' : ''}</>} onChange={() => setStep(3)}>
            <ul className="divide-y divide-line">
              {cart.items.map((i) => (
                <li key={i.id} className="flex gap-4 py-3">
                  <span className="relative h-16 w-16 shrink-0"><Img src={i.image} alt="" sizes="64px" /></span>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="line-clamp-1">{i.title}</p>
                    <p className="text-xs text-muted">{i.variantName} · Qty {i.quantity} · Seller {i.seller}</p>
                    <p className="mt-1"><span className="font-medium">{formatINR(i.price * i.quantity)}</span>{i.mrp > i.price && <span className="ml-2 text-xs text-muted line-through">{formatINR(i.mrp * i.quantity)}</span>}</p>
                    {i.quantityExceedsStock && <p className="text-xs text-[#d32f2f]">Only {i.available} available</p>}
                  </div>
                  {i.delivery && <p className="hidden text-xs sm:block">Delivery by {fmtDate(i.delivery.eta, { weekday: 'short', day: 'numeric', month: 'short' })}</p>}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-sm">
              <span>Order confirmation email will be sent to <b>{me?.email ?? 'your account'}</b> (demo outbox)</span>
              <button disabled={!cart.canCheckout} onClick={() => setStep(4)} className="btn h-12 bg-buy px-10 font-semibold uppercase text-white">Continue</button>
            </div>
            <Link href="/cart" className="mt-2 inline-block text-sm text-brand">Edit cart</Link>
          </StepBox>

          <StepBox n={4} title="Payment options" active={step === 4} done={false}>
            <p className="mb-3 rounded-sm bg-kyellow/30 px-3 py-2 text-xs">Sandbox mode: no real money moves. Card and UPI details are entered only on the simulated hosted gateway page, never on Kartzy.</p>
            <ul className="divide-y divide-line">
              {METHODS.map((m) => {
                const codBlocked = m.id === 'COD' && cart.items.some((i) => i.delivery === null);
                return (
                  <li key={m.id}>
                    <label className={cx('flex cursor-pointer items-start gap-4 py-3', codBlocked && 'opacity-50')}>
                      <input type="radio" name="pm" className="mt-1 h-4 w-4 accent-brand" checked={method === m.id} disabled={codBlocked} onChange={() => setMethod(m.id)} />
                      <span><span className="block text-sm font-medium">{m.label}</span><span className="text-xs text-muted">{m.sub}</span></span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <details className="mt-2 rounded-sm border border-line p-3 text-sm">
              <summary className="cursor-pointer font-medium">Apply a Kartzy Gift Card</summary>
              <input value={giftCard} onChange={(e) => setGiftCard(e.target.value.toUpperCase())} placeholder="KZGC-XXXX-XXXX (add it in Account → Gift Cards first)" className="input mt-2" aria-label="Gift card code" />
              <p className="mt-1 text-xs text-muted">Gift cards must be added to your account with their PIN before use.</p>
            </details>
            {err && <p className="mt-3 text-sm text-[#d32f2f]" role="alert">{err}</p>}
            <button onClick={place} disabled={placing || !cart.canCheckout} className="btn mt-4 h-12 w-full bg-buy px-10 font-semibold uppercase text-white sm:w-auto">
              {placing ? 'Placing order…' : method === 'COD' ? 'Confirm order' : `Pay ${formatINR(cart.totals.total)}`}
            </button>
          </StepBox>
        </div>
        <aside className="space-y-3 lg:sticky lg:top-4">
          <PriceDetails totals={cart.totals} coupon={cart.coupon} />
          <p className="flex items-center gap-3 px-2 text-sm font-medium text-muted"><ShieldCheck className="h-8 w-8 shrink-0" />Safe and Secure Payments (sandbox). Easy returns.</p>
        </aside>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-page">
      <header className="bg-brand"><div className="container-site flex h-14 items-center"><Link href="/" className="rounded-md bg-kyellow px-3 py-1"><Logo small /></Link><span className="ml-4 text-sm text-white/90">Secure checkout</span></div></header>
      <div className="container-site py-4">{children}</div>
    </div>
  );
}
