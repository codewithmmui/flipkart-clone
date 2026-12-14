'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Landmark, Lock, ShieldCheck, Smartphone, CreditCard, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { Skeleton } from '@/components/ui';

interface Pay { id: string; provider: string; method: string; amount: number; status: string; providerOrderId: string; order: { id: string; orderNumber: string; status: string } }

/**
 * Simulated hosted payment page. In production this screen belongs to the payment gateway
 * (e.g. Razorpay Checkout). It never asks for card numbers: the shopper just chooses an outcome,
 * and the gateway returns a signed payment id that the API verifies server-side.
 */
export default function SandboxPay() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const q = useQuery({ queryKey: ['payment', id], queryFn: () => api<Pay>(`/payments/${id}`) });
  const [upi, setUpi] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const pay = async (outcome: 'success' | 'failure') => {
    if (!q.data) return;
    setBusy(true); setErr('');
    try {
      const r = await api<{ ok: boolean; error?: string; providerOrderId?: string; providerPaymentId?: string; signature?: string }>(`/payments/${id}/sandbox/authorize`, { method: 'POST', json: { outcome, ...(q.data.method === 'UPI' && upi ? { upiId: upi } : {}) } });
      if (!r.ok) { setErr(r.error ?? 'Payment failed'); setBusy(false); return; }
      await api('/payments/verify', { method: 'POST', json: { paymentId: id, providerOrderId: r.providerOrderId, providerPaymentId: r.providerPaymentId, signature: r.signature } });
      router.replace(`/orders/${q.data.order.id}/confirmation`);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const cancel = async () => { await api('/payments/fail', { method: 'POST', json: { paymentId: id, reason: 'Cancelled by user' } }).catch(() => undefined); if (q.data) router.replace(`/account/orders/${q.data.order.id}`); };

  const Icon = { UPI: Smartphone, CREDIT_CARD: CreditCard, DEBIT_CARD: CreditCard, NET_BANKING: Landmark, WALLET: Wallet, EMI: CreditCard }[q.data?.method ?? 'UPI'] ?? CreditCard;
  return (
    <div className="min-h-screen bg-[#eef2f7] px-4 py-8">
      <div className="mx-auto max-w-md overflow-hidden rounded-xl bg-white text-[#212121] shadow-pop">
        <div className="flex items-center justify-between bg-[#0b2447] px-5 py-4 text-white">
          <div><p className="text-xs uppercase tracking-wide text-white/70">Sandbox Payment Gateway</p><p className="font-semibold">Kartzy (demo merchant)</p></div>
          <Lock className="h-5 w-5" />
        </div>
        {q.isLoading ? <div className="p-6"><Skeleton className="h-40" /></div> : q.error || !q.data ? (
          <div className="p-6 text-sm">Payment not found. <Link href="/account/orders" className="link">Go to My Orders</Link></div>
        ) : q.data.status === 'CAPTURED' ? (
          <div className="p-6 text-sm">This payment is already complete. <Link href={`/orders/${q.data.order.id}/confirmation`} className="link">View order</Link></div>
        ) : (
          <div className="space-y-5 p-6">
            <div className="flex items-center justify-between rounded-lg bg-[#f5f7fb] p-4">
              <div><p className="text-xs text-[#666]">Order {q.data.order.orderNumber}</p><p className="text-2xl font-semibold">{formatINR(q.data.amount)}</p></div>
              <span className="flex items-center gap-2 text-sm font-medium"><Icon className="h-5 w-5 text-brand" />{q.data.method.replace('_', ' ')}</span>
            </div>
            <p className="rounded-md border border-dashed border-[#f0b400] bg-[#fffbea] p-3 text-xs leading-relaxed">
              <b>Test mode.</b> No real payment is made and no card or bank details are collected. Choose an outcome to simulate the bank&apos;s response. The result is signed by the gateway and verified by the Kartzy server.
            </p>
            {q.data.method === 'UPI' && (
              <div><label htmlFor="upi" className="label">Test UPI ID (optional)</label><input id="upi" value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="success@kartzy" className="input" /></div>
            )}
            {err && <p className="rounded-md bg-[#fdecea] p-3 text-sm text-[#b71c1c]" role="alert">{err}. <Link href={`/account/orders/${q.data.order.id}`} className="underline">Retry from your order</Link></p>}
            <div className="grid gap-2">
              <button disabled={busy} onClick={() => pay('success')} className="h-12 rounded-md bg-[#2e7d32] font-semibold text-white disabled:opacity-60">{busy ? 'Processing…' : 'Simulate successful payment'}</button>
              <button disabled={busy} onClick={() => pay('failure')} className="h-11 rounded-md border border-[#c62828] font-medium text-[#c62828] disabled:opacity-60">Simulate failed payment</button>
              <button disabled={busy} onClick={cancel} className="h-10 text-sm text-[#666]">Cancel and return to Kartzy</button>
            </div>
            <p className="flex items-center justify-center gap-2 text-xs text-[#666]"><ShieldCheck className="h-4 w-4" />Payment ref {q.data.providerOrderId}</p>
          </div>
        )}
      </div>
    </div>
  );
}
