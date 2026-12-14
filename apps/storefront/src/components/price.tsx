'use client';
import { formatINR } from '@/lib/format';
import type { Cart, Totals } from '@/lib/types';

export function PriceDetails({ totals, coupon }: { totals: Totals; coupon?: Cart['coupon'] }) {
  return (
    <div className="card rounded-sm">
      <h2 className="border-b border-line px-6 py-3 text-base font-medium uppercase text-muted">Price details</h2>
      <dl className="space-y-4 px-6 py-5 text-base">
        <div className="flex justify-between"><dt>Price ({totals.itemCount} item{totals.itemCount === 1 ? '' : 's'})</dt><dd>{formatINR(totals.itemsMrp)}</dd></div>
        <div className="flex justify-between"><dt>Discount</dt><dd className="text-good">− {formatINR(totals.discount)}</dd></div>
        {totals.couponDiscount > 0 && <div className="flex justify-between"><dt>Coupons for you {coupon && <span className="text-xs text-muted">({coupon.code})</span>}</dt><dd className="text-good">− {formatINR(totals.couponDiscount)}</dd></div>}
        <div className="flex justify-between"><dt>Platform Fee</dt><dd>{formatINR(totals.platformFee)}</dd></div>
        <div className="flex justify-between"><dt>Delivery Charges</dt><dd>{totals.deliveryFee ? formatINR(totals.deliveryFee) : <><span className="mr-1 text-muted line-through">₹40</span><span className="text-good">Free</span></>}</dd></div>
        <div className="flex justify-between border-y border-dashed border-line py-4 text-lg font-medium"><dt>Total Amount</dt><dd>{formatINR(totals.total)}</dd></div>
        {totals.savings > 0 && <p className="text-base font-medium text-good">You will save {formatINR(totals.savings)} on this order</p>}
      </dl>
    </div>
  );
}

