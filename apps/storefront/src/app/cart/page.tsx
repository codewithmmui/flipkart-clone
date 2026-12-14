'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, ShieldCheck, Tag } from 'lucide-react';
import { api } from '@/lib/api';
import { cx, fmtDate, formatINR } from '@/lib/format';
import { useCart, useCartActions, useMe } from '@/lib/hooks';
import { useUI } from '@/lib/store';
import type { Address, Cart, CartItem } from '@/lib/types';
import { PriceDetails } from '@/components/price';
import { AssuredBadge, Empty, Img, Modal, Skeleton } from '@/components/ui';

function QtyStepper({ item }: { item: CartItem }) {
  const { update } = useCartActions();
  const set = (q: number) => update.mutate({ id: item.id, quantity: q });
  return (
    <div className="flex items-center gap-1.5">
      <button aria-label="Decrease quantity" disabled={item.quantity <= 1 || update.isPending} onClick={() => set(item.quantity - 1)} className="grid h-7 w-7 place-items-center rounded-full border border-line text-lg leading-none disabled:opacity-40">−</button>
      <span className="grid h-7 w-11 place-items-center border border-line text-sm font-medium" aria-live="polite">{item.quantity}</span>
      <button aria-label="Increase quantity" disabled={item.quantity >= item.maxQuantity || update.isPending} onClick={() => set(item.quantity + 1)} className="grid h-7 w-7 place-items-center rounded-full border border-line text-lg leading-none disabled:opacity-40">+</button>
    </div>
  );
}

function CartRow({ item, saved }: { item: CartItem; saved?: boolean }) {
  const { remove, update, toWishlist } = useCartActions();
  const { data: me } = useMe();
  const openLogin = useUI((s) => s.openLogin);
  return (
    <div className="border-b border-line px-4 py-5 sm:px-6" data-testid="cart-item">
      <div className="flex gap-4 sm:gap-6">
        <div className="flex w-20 shrink-0 flex-col items-center gap-3 sm:w-28">
          <Link href={`/p/${item.slug}`} className="relative block h-20 w-20 sm:h-28 sm:w-28"><Img src={item.image} alt={item.title} sizes="112px" /></Link>
          {!saved && <QtyStepper item={item} />}
        </div>
        <div className="min-w-0 flex-1">
          <Link href={`/p/${item.slug}`} className="line-clamp-2 text-base hover:text-brand">{item.title}</Link>
          <p className="mt-1 text-sm text-muted">{item.variantName}</p>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted">Seller: {item.seller} {item.isAssured && <AssuredBadge />}</p>
          <div className="mt-2 flex flex-wrap items-baseline gap-2">
            {item.mrp > item.price && <span className="text-sm text-muted line-through">{formatINR(item.mrp * (saved ? 1 : item.quantity))}</span>}
            <span className="text-lg font-medium">{formatINR(item.price * (saved ? 1 : item.quantity))}</span>
            {item.mrp > item.price && <span className="text-sm font-medium text-good">{Math.round(((item.mrp - item.price) / item.mrp) * 100)}% Off</span>}
          </div>
          {!item.inStock && <p className="mt-1 text-sm font-medium text-[#d32f2f]">Out of stock</p>}
          {item.quantityExceedsStock && item.inStock && <p className="mt-1 text-sm font-medium text-[#d32f2f]">Only {item.available} left in stock. Please reduce quantity.</p>}
        </div>
        {!saved && item.delivery && <p className="hidden w-56 shrink-0 text-sm lg:block">Delivery by {fmtDate(item.delivery.eta, { weekday: 'short', day: 'numeric', month: 'short' })} | <span className="text-good">Free</span></p>}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 pl-[96px] text-base font-medium uppercase sm:pl-[136px]">
        <button onClick={() => update.mutate({ id: item.id, savedForLater: !saved })} className="hover:text-brand">{saved ? 'Move to cart' : 'Save for later'}</button>
        <button onClick={() => (me ? toWishlist.mutate(item.id) : openLogin())} className="hover:text-brand">Move to wishlist</button>
        <button onClick={() => remove.mutate(item.id)} className="hover:text-brand">Remove</button>
      </div>
    </div>
  );
}

function CouponBox({ cart }: { cart: Cart }) {
  const { coupon, removeCoupon } = useCartActions();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const list = useQuery({ queryKey: ['coupons'], queryFn: () => api<{ code: string; description: string; minOrder: number }[]>('/cart/coupons'), enabled: open });
  const apply = async (c: string, e?: FormEvent) => {
    e?.preventDefault(); setErr('');
    try { await coupon.mutateAsync(c.trim().toUpperCase()); setOpen(false); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <div className="card rounded-sm px-6 py-4">
      {cart.coupon ? (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-2"><Tag className="h-4 w-4 text-good" /><span><b>{cart.coupon.code}</b> applied · You save {formatINR(cart.coupon.discount)}</span></span>
          <button onClick={() => removeCoupon.mutate()} className="font-medium text-brand">Remove</button>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="flex w-full items-center justify-between text-sm font-medium"><span className="flex items-center gap-2"><Tag className="h-4 w-4 text-brand" />Apply Coupon</span><span className="text-brand">Apply</span></button>
      )}
      {cart.couponError && <p className="mt-2 text-xs text-[#d32f2f]">{cart.couponError}</p>}
      <Modal open={open} onClose={() => setOpen(false)} label="Apply coupon" className="sm:w-[460px]">
        <div className="p-6">
          <h2 className="text-lg font-medium">Apply Coupon</h2>
          <form onSubmit={(e) => apply(code, e)} className="mt-4 flex gap-2"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Enter coupon code" aria-label="Coupon code" className="input uppercase" /><button className="btn-primary shrink-0">Check</button></form>
          {err && <p className="mt-2 text-sm text-[#d32f2f]" role="alert">{err}</p>}
          <ul className="mt-4 space-y-3">
            {list.data?.map((c) => (
              <li key={c.code} className="flex items-start justify-between gap-3 rounded-sm border border-dashed border-line p-3">
                <div><p className="font-semibold tracking-wide">{c.code}</p><p className="text-xs text-muted">{c.description}{c.minOrder ? ` · Min order ${formatINR(c.minOrder)}` : ''}</p></div>
                <button onClick={() => apply(c.code)} className="text-sm font-medium text-brand">Apply</button>
              </li>
            ))}
          </ul>
        </div>
      </Modal>
    </div>
  );
}

function AddressBar({ cart }: { cart: Cart }) {
  const { data: me } = useMe();
  const { address } = useCartActions();
  const openLogin = useUI((s) => s.openLogin);
  const [open, setOpen] = useState(false);
  const list = useQuery({ queryKey: ['addresses'], queryFn: () => api<Address[]>('/me/addresses'), enabled: !!me });
  const a = cart.address;
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 text-sm sm:px-6">
      <div className="min-w-0">
        {a ? <><p>Deliver to: <b>{a.name}, {a.pincode}</b> <span className="ml-1 rounded-sm bg-page px-1.5 py-0.5 text-2xs font-medium text-muted">{a.type}</span></p><p className="truncate text-xs text-muted">{a.line1}, {a.locality}, {a.city}</p></> : <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-brand" />{me ? 'Select a delivery address' : 'Login to select a delivery address'}</p>}
      </div>
      <button onClick={() => (me ? setOpen(true) : openLogin('/cart'))} className="shrink-0 rounded-sm border border-line px-4 py-2 font-medium text-brand">{a ? 'Change' : 'Select'}</button>
      <Modal open={open} onClose={() => setOpen(false)} label="Select delivery address" className="sm:w-[480px]">
        <div className="p-6">
          <h2 className="text-lg font-medium">Select delivery address</h2>
          <ul className="mt-4 space-y-2">
            {list.data?.map((x) => (
              <li key={x.id}><button onClick={() => { address.mutate(x.id); setOpen(false); }} className={cx('w-full rounded-sm border p-3 text-left text-sm', x.id === cart.addressId ? 'border-brand bg-brand-light dark:bg-white/5' : 'border-line')}><b>{x.name}</b> · {x.phone}<br /><span className="text-muted">{x.line1}, {x.locality}, {x.city}, {x.state} - {x.pincode}</span></button></li>
            ))}
          </ul>
          <Link href="/account/addresses?next=/cart" className="mt-4 inline-block text-sm font-medium text-brand">+ Add a new address</Link>
        </div>
      </Modal>
    </div>
  );
}

export default function CartPage() {
  const router = useRouter();
  const { data: cart, isLoading } = useCart();
  const { data: me } = useMe();
  const openLogin = useUI((s) => s.openLogin);
  if (isLoading || !cart) return <div className="container-site grid gap-4 py-4 lg:grid-cols-[1fr_380px]"><Skeleton className="h-96" /><Skeleton className="h-72" /></div>;

  if (!cart.items.length && !cart.savedForLater.length) {
    return (
      <div className="container-site py-4">
        <div className="card rounded-sm">
          <Empty
            image={<svg viewBox="0 0 220 160" className="h-40" aria-hidden><rect x="20" y="130" width="180" height="8" rx="4" fill="#e0e0e0" /><path d="M50 40h20l18 70h80l16-52H82" fill="none" stroke="#2874f0" strokeWidth="8" strokeLinejoin="round" /><circle cx="95" cy="122" r="9" fill="#2874f0" /><circle cx="160" cy="122" r="9" fill="#2874f0" /></svg>}
            title="Your cart is empty!"
            text="Add items to it now."
            action={<div className="flex gap-3"><Link href="/" className="btn-primary px-16">Shop now</Link>{!me && <button onClick={() => openLogin('/cart')} className="btn-outline px-8">Login</button>}</div>}
          />
        </div>
      </div>
    );
  }

  const placeOrder = () => { if (!me) return openLogin('/checkout'); router.push('/checkout'); };
  return (
    <div className="container-site grid items-start gap-4 py-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <div className="card rounded-sm">
          <AddressBar cart={cart} />
          {cart.items.length ? cart.items.map((i) => <CartRow key={i.id} item={i} />) : <p className="px-6 py-8 text-center text-sm text-muted">No items in cart. Move items from &ldquo;Saved for later&rdquo;.</p>}
          {cart.items.length > 0 && (
            <div className="sticky bottom-14 flex justify-end bg-surface px-4 py-4 shadow-[0_-2px_10px_rgba(0,0,0,.1)] md:bottom-0 sm:px-6">
              <button onClick={placeOrder} disabled={!cart.canCheckout} className="btn h-12 w-full bg-buy px-14 text-base font-semibold uppercase text-white sm:w-auto" title={!cart.canCheckout ? 'Resolve stock issues to continue' : undefined}>Place order</button>
            </div>
          )}
        </div>
        {cart.savedForLater.length > 0 && (
          <div className="card rounded-sm">
            <h2 className="border-b border-line px-6 py-4 text-lg font-medium">Saved For Later ({cart.savedForLater.length})</h2>
            {cart.savedForLater.map((i) => <CartRow key={i.id} item={i} saved />)}
          </div>
        )}
      </div>
      {cart.items.length > 0 && (
        <aside className="space-y-3 lg:sticky lg:top-[80px]">
          <CouponBox cart={cart} />
          <PriceDetails totals={cart.totals} coupon={cart.coupon} />
          <p className="flex items-center gap-3 px-2 text-sm font-medium text-muted"><ShieldCheck className="h-8 w-8 shrink-0" />Safe and Secure Payments. Easy returns. 100% Authentic products (demo).</p>
        </aside>
      )}
    </div>
  );
}
