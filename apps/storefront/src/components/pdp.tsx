'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgePercent, Bell, ChevronLeft, ChevronRight, Expand, GitCompare, MapPin, PlayCircle, Share2, ShieldCheck, ShoppingCart, Star, ThumbsDown, ThumbsUp, Truck, Undo2, Zap } from 'lucide-react';
import { emi as emiCalc } from '@kartzy/shared';
import { api } from '@/lib/api';
import { cx, deliveryDate, fmtDate, formatINR } from '@/lib/format';
import { useCartActions, useMe } from '@/lib/hooks';
import { useUI } from '@/lib/store';
import type { ProductCard, ProductDetail, Review, Variant } from '@/lib/types';
import { Carousel, ProductTile, SectionCard } from './product';
import { AssuredBadge, Breadcrumbs, Countdown, Img, Modal, Rating, WishHeart } from './ui';

// ───────── Gallery ─────────
function Gallery({ p, onOpen, active, setActive }: { p: ProductDetail; onOpen: () => void; active: number; setActive: (i: number) => void }) {
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [video, setVideo] = useState(false);
  const img = p.images[active] ?? p.images[0];
  return (
    <div className="flex gap-2">
      <ul className="no-scrollbar hidden max-h-[440px] w-16 shrink-0 flex-col gap-1 overflow-y-auto sm:flex">
        {p.images.map((im, i) => (
          <li key={i}><button onMouseEnter={() => { setActive(i); setVideo(false); }} onClick={() => { setActive(i); setVideo(false); }} aria-label={`Image ${i + 1}`} className={cx('relative block h-16 w-16 rounded-sm border-2 bg-white', i === active && !video ? 'border-brand' : 'border-line')}><Img src={im.url} alt="" sizes="64px" className="p-1" /></button></li>
        ))}
        {p.videoUrl && <li><button onClick={() => setVideo(true)} aria-label="Play product video" className={cx('grid h-16 w-16 place-items-center rounded-sm border-2 bg-white text-brand', video ? 'border-brand' : 'border-line')}><PlayCircle className="h-7 w-7" /></button></li>}
      </ul>
      <div className="relative flex-1">
        {video && p.videoUrl ? (
          <video src={p.videoUrl} controls autoPlay muted playsInline className="aspect-square w-full bg-black object-contain" />
        ) : (
          <div
            className="relative aspect-square w-full cursor-zoom-in overflow-hidden rounded-sm border border-line bg-white"
            onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); }}
            onMouseLeave={() => setZoom(null)} onClick={onOpen} role="button" aria-label="Open full-screen image viewer"
          >
            <Img src={img?.url} alt={img?.alt ?? p.title} sizes="(max-width: 1024px) 90vw, 420px" priority className="p-4" />
            {zoom && <div className="pointer-events-none absolute inset-0 hidden bg-white bg-no-repeat lg:block" style={{ backgroundImage: `url("${img?.url}")`, backgroundSize: '220%', backgroundPosition: `${zoom.x}% ${zoom.y}%` }} />}
          </div>
        )}
        <WishHeart productId={p.id} className="absolute right-3 top-3 border border-line" />
        <button onClick={onOpen} aria-label="Full screen" className="absolute bottom-3 right-3 grid h-8 w-8 place-items-center rounded-full bg-surface/90 shadow-card"><Expand className="h-4 w-4" /></button>
        <div className="mt-1 flex justify-center sm:hidden">{p.images.map((_, i) => <button key={i} aria-label={`Image ${i + 1}`} aria-current={i === active} onClick={() => setActive(i)} className="grid h-6 min-w-6 place-items-center px-0.5"><span className={cx('block h-1.5 rounded-full', i === active ? 'w-4 bg-brand' : 'w-1.5 bg-line')} /></button>)}</div>
      </div>
    </div>
  );
}

function Viewer({ p, open, onClose, start }: { p: ProductDetail; open: boolean; onClose: () => void; start: number }) {
  const [i, setI] = useState(start);
  useEffect(() => setI(start), [start, open]);
  const n = p.images.length;
  return (
    <Modal open={open} onClose={onClose} label="Image viewer" className="h-[92vh] sm:h-[85vh] sm:w-[85vw]">
      <div className="flex h-full flex-col">
        <div className="relative flex-1">
          <Img src={p.images[i]?.url} alt={p.images[i]?.alt ?? p.title} sizes="85vw" className="p-6" />
          <button aria-label="Previous image" onClick={() => setI((i - 1 + n) % n)} className="absolute left-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-surface shadow-pop"><ChevronLeft /></button>
          <button aria-label="Next image" onClick={() => setI((i + 1) % n)} className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-surface shadow-pop"><ChevronRight /></button>
        </div>
        <div className="flex justify-center gap-2 border-t border-line p-3">{p.images.map((im, k) => <button key={k} onClick={() => setI(k)} className={cx('relative h-14 w-14 rounded-sm border-2', k === i ? 'border-brand' : 'border-line')}><Img src={im.url} alt="" sizes="56px" className="p-1" /></button>)}</div>
      </div>
    </Modal>
  );
}

// ───────── Purchase box widgets ─────────
function DeliveryCheck({ p }: { p: ProductDetail }) {
  const { pincode, setLocation } = useUI();
  const [value, setValue] = useState('');
  const [res, setRes] = useState<{ serviceable: boolean; city?: string | null; eta?: string; codAvailable?: boolean; message?: string } | null>(null);
  type D = { serviceable: boolean; city?: string | null; eta?: string; codAvailable?: boolean; message?: string };
  const check = async (pin: string) => { setRes(await api<D>(`/delivery/${pin}?productId=${p.id}`).catch((e): D => ({ serviceable: false, message: (e as Error).message }))); };
  useEffect(() => { if (pincode) { setValue(pincode); check(pincode); } }, [pincode]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = (e: FormEvent) => { e.preventDefault(); if (/^[1-9]\d{5}$/.test(value)) { check(value); } else setRes({ serviceable: false, message: 'Not a valid pincode' }); };
  return (
    <div className="grid grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[110px_minmax(0,1fr)] gap-3 text-sm">
      <span className="text-muted">Delivery</span>
      <div>
        <form onSubmit={submit} className="flex w-full max-w-[300px] items-center border-b-2 border-brand">
          <MapPin className="h-4 w-4 text-brand" />
          <input value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="Enter Delivery Pincode" aria-label="Delivery pincode" className="h-9 min-w-0 flex-1 bg-transparent px-2 font-medium outline-none" />
          <button className="text-sm font-medium text-brand">Check</button>
        </form>
        {res && (res.serviceable ? (
          <div className="mt-2 space-y-0.5">
            <p><b>Delivery by {fmtDate(res.eta!, { weekday: 'long', day: 'numeric', month: 'short' })}</b> | <span className="text-good">Free</span> <span className="text-muted line-through">₹40</span>{res.city && <span className="text-muted"> · {res.city}</span>}</p>
            <p className="text-xs text-muted">If ordered before 11:59 PM{res.codAvailable ? ' · Cash on Delivery available' : ' · COD not available'}</p>
            {value !== pincode && <button onClick={() => setLocation(value, res.city ?? null)} className="text-xs text-brand">Save as my location</button>}
          </div>
        ) : <p className="mt-2 text-sm font-medium text-[#d32f2f]">{res.message ?? 'Not deliverable to this pincode'}</p>)}
      </div>
    </div>
  );
}

function EmiCalculator({ price }: { price: number }) {
  const [open, setOpen] = useState(false);
  const plans = [3, 6, 9, 12, 18, 24].map((m) => { const rate = m <= 6 ? 0 : 14; const monthly = emiCalc(price, rate, m); return { m, rate, monthly, total: monthly * m }; });
  return (
    <>
      <button onClick={() => setOpen(true)} className="text-sm font-medium text-brand">View EMI plans</button>
      <Modal open={open} onClose={() => setOpen(false)} label="EMI plans" className="sm:w-[520px]">
        <div className="p-6">
          <h2 className="text-lg font-medium">EMI plans for {formatINR(price)}</h2>
          <p className="text-xs text-muted">Illustrative calculation only (demo). No credit is offered.</p>
          <table className="mt-4 w-full text-sm">
            <thead><tr className="border-b border-line text-left text-muted"><th className="py-2">Tenure</th><th>Interest</th><th>Monthly EMI</th><th>Total</th></tr></thead>
            <tbody>{plans.map((x) => <tr key={x.m} className="border-b border-line"><td className="py-2">{x.m} months</td><td>{x.rate ? `${x.rate}% p.a.` : <span className="font-medium text-good">No cost</span>}</td><td className="font-medium">{formatINR(x.monthly)}</td><td>{formatINR(x.total)}</td></tr>)}</tbody>
          </table>
        </div>
      </Modal>
    </>
  );
}

function ExchangeSim({ price }: { price: number }) {
  const [brand, setBrand] = useState('');
  const [age, setAge] = useState('1');
  const [cond, setCond] = useState('good');
  const value = brand ? Math.min(Math.round(price * 0.4), Math.round(({ apple: 18000, samsung: 12000, oneplus: 10000, other: 6000 } as Record<string, number>)[brand] * ({ '1': 1, '2': 0.7, '3': 0.45 } as Record<string, number>)[age] * ({ good: 1, fair: 0.7, poor: 0.4 } as Record<string, number>)[cond])) : 0;
  return (
    <div className="rounded-sm border border-line p-3 text-sm">
      <p className="font-medium">Exchange offer (simulation)</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <select aria-label="Old phone brand" value={brand} onChange={(e) => setBrand(e.target.value)} className="h-8 rounded-sm border border-line bg-surface text-xs"><option value="">Brand</option><option value="apple">Apple</option><option value="samsung">Samsung</option><option value="oneplus">OnePlus</option><option value="other">Other</option></select>
        <select aria-label="Device age" value={age} onChange={(e) => setAge(e.target.value)} className="h-8 rounded-sm border border-line bg-surface text-xs"><option value="1">&lt; 1 yr</option><option value="2">1-2 yrs</option><option value="3">2+ yrs</option></select>
        <select aria-label="Condition" value={cond} onChange={(e) => setCond(e.target.value)} className="h-8 rounded-sm border border-line bg-surface text-xs"><option value="good">Good</option><option value="fair">Fair</option><option value="poor">Poor</option></select>
      </div>
      {value > 0 && <p className="mt-2">Estimated exchange value: <b className="text-good">up to {formatINR(value)}</b> · Effective price <b>{formatINR(price - value)}</b></p>}
    </div>
  );
}

function VariantPicker({ p, variant, setVariant }: { p: ProductDetail; variant: Variant; setVariant: (v: Variant) => void }) {
  const dims = (['size', 'ram', 'storage'] as const).filter((d) => new Set(p.variants.map((v) => v[d]).filter(Boolean)).size > 1 || (p.variants.length > 1 && p.variants.some((v) => v[d])));
  const pick = (d: (typeof dims)[number], value: string) => {
    const want = { ...variant, [d]: value };
    const exact = p.variants.find((v) => dims.every((k) => v[k] === want[k]));
    setVariant(exact ?? p.variants.find((v) => v[d] === value) ?? variant);
  };
  const label = { size: 'Size', ram: 'RAM', storage: 'Storage' };
  const fallbackOnly = !dims.length && p.variants.length > 1;
  return (
    <div className="space-y-4">
      {p.siblings.length > 1 && (
        <div className="grid grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[110px_minmax(0,1fr)] gap-3 text-sm">
          <span className="pt-2 text-muted">Color</span>
          <div className="flex flex-wrap gap-2">
            {p.siblings.map((s) => (
              <Link key={s.id} href={`/p/${s.slug}`} replace scroll={false} title={s.label} aria-current={s.current ? 'true' : undefined} className={cx('relative flex w-[72px] flex-col items-center rounded-sm border-2 p-1 text-2xs', s.current ? 'border-brand' : 'border-line hover:border-brand/50', !s.inStock && 'opacity-50')}>
                <span className="relative h-14 w-14"><Img src={s.image} alt={s.label} sizes="56px" /></span>
                <span className="mt-1 w-full truncate text-center">{s.label}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
      {dims.map((d) => {
        const values = [...new Set(p.variants.map((v) => v[d]).filter(Boolean) as string[])];
        return (
          <div key={d} className="grid grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[110px_minmax(0,1fr)] gap-3 text-sm">
            <span className="pt-2 text-muted">{label[d]}</span>
            <div className="flex flex-wrap gap-2">
              {values.map((val) => {
                const match = p.variants.find((v) => v[d] === val && dims.every((k) => k === d || v[k] === variant[k])) ?? p.variants.find((v) => v[d] === val);
                const oos = !match || match.available <= 0;
                return <button key={val} onClick={() => pick(d, val)} aria-pressed={variant[d] === val} className={cx('min-w-[52px] rounded-sm border-2 px-3 py-1.5 font-medium', variant[d] === val ? 'border-brand text-brand' : 'border-line', oos && 'text-muted line-through decoration-1')}>{val}</button>;
              })}
            </div>
          </div>
        );
      })}
      {fallbackOnly && (
        <div className="grid grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[110px_minmax(0,1fr)] gap-3 text-sm">
          <span className="pt-2 text-muted">Variant</span>
          <div className="flex flex-wrap gap-2">{p.variants.map((v) => <button key={v.id} onClick={() => setVariant(v)} aria-pressed={v.id === variant.id} className={cx('rounded-sm border-2 px-3 py-1.5 font-medium', v.id === variant.id ? 'border-brand text-brand' : 'border-line', v.available <= 0 && 'text-muted line-through')}>{v.name}</button>)}</div>
        </div>
      )}
    </div>
  );
}

// ───────── Reviews ─────────
function RatingsSummary({ p }: { p: ProductDetail }) {
  const max = Math.max(1, ...p.ratingBreakdown.map((r) => r.count));
  const color = (r: number) => (r >= 3 ? 'bg-good' : r === 2 ? 'bg-[#ff9f00]' : 'bg-[#ff6161]');
  return (
    <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
      <div className="text-center sm:w-40">
        <div className="flex items-center justify-center gap-1 text-[32px] font-medium">{p.ratingAvg.toFixed(1)}<Star className="h-6 w-6" fill="currentColor" /></div>
        <p className="text-sm text-muted">{p.ratingCount.toLocaleString('en-IN')} Ratings &amp;<br />{p.reviewCount.toLocaleString('en-IN')} Reviews</p>
      </div>
      <ul className="flex-1 space-y-1.5">
        {[5, 4, 3, 2, 1].map((r) => {
          const c = p.ratingBreakdown.find((b) => b.rating === r)?.count ?? 0;
          return <li key={r} className="flex items-center gap-3 text-xs"><span className="flex w-6 items-center gap-0.5 font-medium">{r}<Star className="h-2.5 w-2.5" fill="currentColor" /></span><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-page"><span className={cx('block h-full rounded-full', color(r))} style={{ width: `${(c / max) * 100}%` }} /></span><span className="w-12 text-right text-muted">{c.toLocaleString('en-IN')}</span></li>;
        })}
      </ul>
    </div>
  );
}

function ReviewItem({ r }: { r: Review }) {
  const { data: me } = useMe();
  const { openLogin, notify } = useUI();
  const [votes, setVotes] = useState({ helpful: r.helpful, notHelpful: r.notHelpful });
  const vote = async (helpful: boolean) => {
    if (!me) return openLogin();
    try { setVotes(await api(`/reviews/${r.id}/vote`, { method: 'POST', json: { helpful } })); } catch (e) { notify((e as Error).message, 'err'); }
  };
  return (
    <article className="border-b border-line px-4 py-4 sm:px-6">
      <div className="flex items-center gap-3"><Rating value={r.rating} />{r.title && <h3 className="text-sm font-medium">{r.title}</h3>}</div>
      {r.body && <p className="mt-2 text-sm leading-relaxed">{r.body}</p>}
      {r.images.length > 0 && <div className="mt-3 flex gap-2">{r.images.map((u, i) => <span key={i} className="relative h-16 w-16 overflow-hidden rounded-sm border border-line"><Img src={u} alt="Customer photo" sizes="64px" /></span>)}</div>}
      {r.sellerReply && <p className="mt-2 rounded-sm bg-page px-3 py-2 text-xs"><b>Seller reply:</b> {r.sellerReply}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span><span className="font-medium text-ink/80">{r.authorName}</span>{r.isCertified && <span className="ml-2 inline-flex items-center gap-1"><ShieldCheck className="h-3 w-3" />Certified Buyer</span>}<span className="ml-2">{fmtDate(r.createdAt, { month: 'short', year: 'numeric' })}</span></span>
        <span className="flex gap-4"><button onClick={() => vote(true)} className="flex items-center gap-1" aria-label="Helpful"><ThumbsUp className="h-3.5 w-3.5" />{votes.helpful}</button><button onClick={() => vote(false)} className="flex items-center gap-1" aria-label="Not helpful"><ThumbsDown className="h-3.5 w-3.5" />{votes.notHelpful}</button></span>
      </div>
    </article>
  );
}

function Reviews({ p }: { p: ProductDetail }) {
  const [sort, setSort] = useState('helpful');
  const [rating, setRating] = useState('');
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  const { data: me } = useMe();
  const openLogin = useUI((s) => s.openLogin);
  const q = useQuery({ queryKey: ['reviews', p.slug, sort, rating, page], queryFn: () => api<{ total: number; pages: number; items: Review[] }>(`/products/${p.slug}/reviews?sort=${sort}&page=${page}${rating ? `&rating=${rating}` : ''}`), placeholderData: (x) => x });
  return (
    <section id="reviews" className="rounded-sm border border-line">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
        <h2 className="text-2xl font-medium">Ratings &amp; Reviews</h2>
        <button onClick={() => (me ? setWriting(true) : openLogin())} className="rounded-sm px-5 py-2.5 text-sm font-medium shadow-card ring-1 ring-line hover:shadow-pop">Rate Product</button>
      </div>
      {p.ratingCount > 0 && <div className="border-b border-line px-4 py-5 sm:px-6"><RatingsSummary p={p} /></div>}
      {p.reviewImages.length > 0 && (
        <div className="flex gap-2 overflow-x-auto border-b border-line px-4 py-4 sm:px-6">
          {p.reviewImages.slice(0, 8).map((u, i) => <span key={i} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-sm border border-line"><Img src={u} alt="Customer photo" sizes="80px" /></span>)}
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-b border-line px-4 py-3 text-xs sm:px-6">
        <select aria-label="Sort reviews" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} className="h-8 rounded-sm border border-line bg-surface px-2"><option value="helpful">Most Helpful</option><option value="recent">Most Recent</option><option value="positive">Positive First</option><option value="negative">Negative First</option></select>
        <select aria-label="Filter by rating" value={rating} onChange={(e) => { setRating(e.target.value); setPage(1); }} className="h-8 rounded-sm border border-line bg-surface px-2"><option value="">All ratings</option>{[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r}★</option>)}</select>
      </div>
      {q.data?.items.length ? q.data.items.map((r) => <ReviewItem key={r.id} r={r} />) : <p className="px-6 py-6 text-sm text-muted">{q.isLoading ? 'Loading reviews…' : 'No written reviews yet.'}</p>}
      {q.data && q.data.pages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 text-sm sm:px-6">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="font-medium text-brand disabled:text-muted">Previous</button>
          <span className="text-muted">Page {page} of {q.data.pages} · {q.data.total} reviews</span>
          <button disabled={page >= q.data.pages} onClick={() => setPage(page + 1)} className="font-medium text-brand disabled:text-muted">Next</button>
        </div>
      )}
      <WriteReview p={p} open={writing} onClose={() => setWriting(false)} />
    </section>
  );
}

function WriteReview({ p, open, onClose }: { p: ProductDetail; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const notify = useUI((s) => s.notify);
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const upload = async (f: File) => {
    const fd = new FormData(); fd.append('file', f);
    try { const r = await api<{ url: string }>('/me/uploads', { method: 'POST', body: fd }); setImages((x) => [...x, r.url].slice(0, 4)); } catch (e) { setErr((e as Error).message); }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!rating) return setErr('Please select a rating');
    setBusy(true); setErr('');
    try {
      const r = await api<{ message: string }>(`/products/${p.slug}/reviews`, { method: 'POST', json: { rating, title: title || undefined, body: body || undefined, images: images.length ? images : undefined } });
      notify(r.message); qc.invalidateQueries({ queryKey: ['reviews', p.slug] }); onClose();
    } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} label="Rate this product" className="sm:w-[520px]">
      <form onSubmit={submit} className="space-y-4 p-6">
        <h2 className="text-lg font-medium">Rate this product</h2>
        <div className="flex gap-1" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} role="radio" aria-checked={rating === n} aria-label={`${n} star`} onClick={() => setRating(n)}><Star className={cx('h-8 w-8', n <= rating ? 'fill-good text-good' : 'text-line')} /></button>)}</div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Review title" className="input" />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={4} placeholder="Description" className="input h-auto py-2" />
        <div><label className="label" htmlFor="rimg">Add photos (JPG/PNG/WebP, up to 4)</label><input id="rimg" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} className="text-xs" />
          {images.length > 0 && <div className="mt-2 flex gap-2">{images.map((u) => <span key={u} className="relative h-14 w-14 border border-line"><Img src={u} alt="" sizes="56px" /></span>)}</div>}</div>
        {err && <p className="text-sm text-[#d32f2f]">{err}</p>}
        <button disabled={busy} className="btn h-11 w-full bg-buy text-white">Submit</button>
      </form>
    </Modal>
  );
}

function Questions({ p }: { p: ProductDetail }) {
  const { data: me } = useMe();
  const { openLogin, notify } = useUI();
  const [q, setQ] = useState('');
  const ask = async (e: FormEvent) => {
    e.preventDefault(); if (!me) return openLogin();
    try { await api(`/products/${p.slug}/questions`, { method: 'POST', json: { question: q } }); setQ(''); notify('Question submitted. The seller will answer soon.'); } catch (err) { notify((err as Error).message, 'err'); }
  };
  return (
    <section className="rounded-sm border border-line">
      <h2 className="border-b border-line px-4 py-4 text-2xl font-medium sm:px-6">Questions and Answers</h2>
      {p.questions.length === 0 && <p className="px-6 py-4 text-sm text-muted">No questions yet. Be the first to ask!</p>}
      {p.questions.map((x) => (
        <div key={x.id} className="border-b border-line px-4 py-4 text-sm sm:px-6">
          <p className="font-medium">Q: {x.question}</p>
          <p className="mt-1">A: {x.answer ?? <span className="text-muted">Awaiting seller&apos;s answer</span>}</p>
        </div>
      ))}
      <form onSubmit={ask} className="flex gap-2 px-4 py-4 sm:px-6">
        <input value={q} onChange={(e) => setQ(e.target.value)} minLength={8} maxLength={300} required placeholder="Have a question? Ask the seller" className="input" />
        <button className="btn-primary shrink-0">Ask</button>
      </form>
    </section>
  );
}

// ───────── Product page ─────────
export function ProductView({ p }: { p: ProductDetail }) {
  const router = useRouter();
  const { data: me } = useMe();
  const cart = useCartActions();
  const { openLogin, notify, pushViewed, toggleCompare, compare } = useUI();
  const [variant, setVariant] = useState<Variant>(() => p.variants.find((v) => v.isDefault) ?? p.variants[0]);
  const [viewer, setViewer] = useState(false);
  const [active, setActive] = useState(0);
  const [showAllSpecs, setShowAllSpecs] = useState(false);
  const [inCart, setInCart] = useState(false);
  const busy = useRef(false);

  useEffect(() => { setVariant(p.variants.find((v) => v.isDefault) ?? p.variants[0]); setActive(0); setInCart(false); }, [p]);
  useEffect(() => { pushViewed(p.id); if (me) api('/me/recently-viewed', { method: 'POST', json: { productId: p.id } }).catch(() => undefined); }, [p.id, me, pushViewed]);

  const similar = useQuery({ queryKey: ['similar', p.slug], queryFn: () => api<ProductCard[]>(`/products/${p.slug}/similar`), staleTime: 300_000 });
  const together = useQuery({ queryKey: ['together', p.slug], queryFn: () => api<ProductCard[]>(`/products/${p.slug}/bought-together`), staleTime: 300_000 });
  const viewedIds = useUI((s) => s.viewed);
  const recently = useQuery({ queryKey: ['pdp-recent', viewedIds.filter((x) => x !== p.id).slice(0, 10).join(',')], queryFn: () => api<ProductCard[]>(`/products/by-ids?ids=${viewedIds.filter((x) => x !== p.id).slice(0, 10).join(',')}`), enabled: viewedIds.filter((x) => x !== p.id).length > 0, staleTime: 60_000 });

  const outOfStock = !variant || variant.available <= 0;
  const off = variant && variant.mrp > variant.price ? Math.round(((variant.mrp - variant.price) / variant.mrp) * 100) : 0;
  const specs = useMemo(() => (showAllSpecs ? p.specifications : p.specifications.slice(0, 2)), [p.specifications, showAllSpecs]);

  const addToCart = async (buyNow = false) => {
    if (!variant || busy.current) return;
    if (inCart && !buyNow) return router.push('/cart');
    busy.current = true;
    try {
      await cart.add.mutateAsync({ variantId: variant.id, quantity: 1 });
      setInCart(true);
      if (buyNow) { if (!me) { openLogin('/checkout'); return; } router.push('/checkout'); } else notify('Added to cart');
    } catch { /* toast shown by hook */ } finally { busy.current = false; }
  };
  const alert = async (kind: 'PRICE_DROP' | 'BACK_IN_STOCK') => {
    if (!me) return openLogin();
    try { const r = await api<{ message: string }>('/me/alerts', { method: 'POST', json: { productId: p.id, kind } }); notify(r.message); } catch (e) { notify((e as Error).message, 'err'); }
  };
  const share = async () => {
    const url = window.location.href;
    try { if (navigator.share) await navigator.share({ title: p.title, url }); else { await navigator.clipboard.writeText(url); notify('Link copied to clipboard'); } } catch { /* cancelled */ }
  };
  const inCompare = compare.some((c) => c.id === p.id);

  const buttons = (
    <div className="grid grid-cols-2 gap-2">
      {outOfStock ? (
        <button onClick={() => alert('BACK_IN_STOCK')} className="btn-cart col-span-2 bg-brand"><Bell className="h-5 w-5" />Notify me</button>
      ) : (
        <>
          <button onClick={() => addToCart(false)} disabled={cart.add.isPending} className="btn-cart"><ShoppingCart className="h-5 w-5" fill="currentColor" />{inCart ? 'Go to cart' : 'Add to cart'}</button>
          <button onClick={() => addToCart(true)} disabled={cart.add.isPending} className="btn-buy"><Zap className="h-5 w-5" fill="currentColor" />Buy now</button>
        </>
      )}
    </div>
  );

  return (
    <div className="container-site py-2 sm:py-3">
      <div className="bg-surface lg:flex">
        {/* Left column */}
        <div className="p-3 sm:p-4 lg:sticky lg:top-[72px] lg:w-[42%] lg:self-start">
          <Gallery p={p} onOpen={() => setViewer(true)} active={active} setActive={setActive} />
          <div className="mt-3 hidden lg:block">{buttons}</div>
          <div className="mt-3 flex items-center justify-center gap-6 text-sm text-muted">
            <button onClick={share} className="flex items-center gap-1.5 hover:text-brand"><Share2 className="h-4 w-4" />Share</button>
            <button onClick={() => toggleCompare({ id: p.id, title: p.title, image: p.images[0]?.url ?? null })} className={cx('flex items-center gap-1.5 hover:text-brand', inCompare && 'text-brand')}><GitCompare className="h-4 w-4" />{inCompare ? 'Added to compare' : 'Compare'}</button>
            <button onClick={() => alert('PRICE_DROP')} className="flex items-center gap-1.5 hover:text-brand"><Bell className="h-4 w-4" />Price alert</button>
          </div>
        </div>
        {/* Right column */}
        <div className="min-w-0 flex-1 space-y-5 p-3 sm:p-4 lg:py-6 lg:pr-6">
          <Breadcrumbs items={[{ name: 'Home', href: '/' }, ...p.breadcrumbs.map((b) => ({ name: b.name, href: `/c/${b.slug}` })), { name: p.title }]} />
          <div>
            <Link href={`/search?q=${encodeURIComponent(p.brand.name)}&brand=${p.brand.slug}`} className="text-sm font-medium text-muted hover:text-brand">{p.brand.name}</Link>
            <h1 className="text-lg font-normal leading-snug sm:text-[18px]">{p.title}{variant && p.variants.length > 1 && <span className="text-muted"> ({variant.name})</span>}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {p.ratingCount > 0 && <a href="#reviews" className="flex items-center gap-2"><Rating value={p.ratingAvg} /><span className="text-sm font-medium text-muted">{p.ratingCount.toLocaleString('en-IN')} Ratings &amp; {p.reviewCount.toLocaleString('en-IN')} Reviews</span></a>}
              {p.isAssured && <AssuredBadge />}
            </div>
          </div>
          {p.flashSaleEndsAt && <p className="text-sm font-medium text-good">Special price · <Countdown endsAt={p.flashSaleEndsAt} className="text-[#d32f2f]" /></p>}
          {variant && (
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-[28px] font-medium">{formatINR(variant.price)}</span>
              {off > 0 && <span className="text-base text-muted line-through">{formatINR(variant.mrp)}</span>}
              {off > 0 && <span className="text-base font-medium text-good">{off}% off</span>}
            </div>
          )}
          {outOfStock ? <p className="text-lg font-medium text-[#d32f2f]">Sold Out</p> : variant.available <= 5 && <p className="text-sm font-medium text-[#d32f2f]">Hurry, only {variant.available} left!</p>}

          {p.offers.length > 0 && (
            <div>
              <h2 className="mb-2 text-base font-medium">Available offers</h2>
              <ul className="space-y-2 text-sm">
                {p.offers.map((o, i) => <li key={i} className="flex gap-2"><BadgePercent className="mt-0.5 h-4 w-4 shrink-0 text-good" /><span><b>{o.title}</b> {o.description} <span className="text-xs text-muted">(demo T&amp;C)</span></span></li>)}
              </ul>
              {variant && variant.price >= 3000 && <div className="mt-2"><EmiCalculator price={variant.price} /></div>}
            </div>
          )}
          {p.category.slug === 'smartphones' && variant && <ExchangeSim price={variant.price} />}
          {variant && <VariantPicker p={p} variant={variant} setVariant={setVariant} />}
          <DeliveryCheck p={p} />
          <div className="grid grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[110px_minmax(0,1fr)] gap-3 text-sm">
            <span className="text-muted">Seller</span>
            <div>
              <p><span className="font-medium text-brand">{p.seller.displayName}</span> <span className="ml-1 rounded-full bg-brand-dark px-1.5 py-px text-2xs font-medium text-white">{p.seller.rating.toFixed(1)} ★</span></p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink/80"><li>{p.returnDays ? `${p.returnDays} Days Return Policy` : 'No returns'}</li><li>{p.codAvailable ? 'Cash on Delivery available' : 'Prepaid only'}</li><li>GST invoice available (demo)</li></ul>
            </div>
          </div>
          {p.warranty && <div className="grid grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[110px_minmax(0,1fr)] gap-3 text-sm"><span className="text-muted">Warranty</span><span>{p.warranty}</span></div>}
          {p.highlights.length > 0 && (
            <div className="grid grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[110px_minmax(0,1fr)] gap-3 text-sm"><span className="text-muted">Highlights</span><ul className="list-disc space-y-1 pl-4">{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul></div>
          )}
          <div className="grid grid-cols-3 gap-2 rounded-sm border border-line p-3 text-center text-xs">
            <span className="flex flex-col items-center gap-1"><Undo2 className="h-5 w-5 text-brand" />{p.returnDays || 0} days return</span>
            <span className="flex flex-col items-center gap-1"><Truck className="h-5 w-5 text-brand" />Delivery by {deliveryDate(p.deliveryDays)}</span>
            <span className="flex flex-col items-center gap-1"><ShieldCheck className="h-5 w-5 text-brand" />Secure sandbox payment</span>
          </div>

          <section className="rounded-sm border border-line">
            <h2 className="border-b border-line px-4 py-4 text-2xl font-medium sm:px-6">Product Description</h2>
            <p className="whitespace-pre-line px-4 py-4 text-sm leading-relaxed sm:px-6">{p.description}</p>
          </section>
          {p.specifications.length > 0 && (
            <section className="rounded-sm border border-line">
              <h2 className="border-b border-line px-4 py-4 text-2xl font-medium sm:px-6">Specifications</h2>
              {specs.map((g) => (
                <div key={g.group} className="border-b border-line px-4 py-4 sm:px-6">
                  <h3 className="mb-3 text-lg">{g.group}</h3>
                  <table className="w-full text-sm"><tbody>{g.items.map((s) => <tr key={s.name}><td className="w-[35%] py-1.5 pr-4 align-top text-muted">{s.name}</td><td className="py-1.5">{s.value}</td></tr>)}</tbody></table>
                </div>
              ))}
              {p.specifications.length > 2 && <button onClick={() => setShowAllSpecs(!showAllSpecs)} className="w-full px-6 py-4 text-left text-sm font-medium text-brand">{showAllSpecs ? 'Read Less' : 'Read More'}</button>}
            </section>
          )}
          <Reviews p={p} />
          <Questions p={p} />
        </div>
      </div>

      <div className="mt-3 space-y-3">
        {together.data && together.data.length > 0 && (
          <SectionCard title="Frequently Bought Together"><div className="px-2 pb-3"><Carousel>{together.data.map((x) => <ProductTile key={x.id} p={x} />)}</Carousel></div></SectionCard>
        )}
        {similar.data && similar.data.length > 0 && (
          <SectionCard title="Similar Products" viewAll={`/c/${p.category.slug}`}><div className="px-2 pb-3"><Carousel>{similar.data.map((x) => <ProductTile key={x.id} p={x} />)}</Carousel></div></SectionCard>
        )}
        {recently.data && recently.data.length > 0 && (
          <SectionCard title="Recently Viewed"><div className="px-2 pb-3"><Carousel>{recently.data.map((x) => <ProductTile key={x.id} p={x} />)}</Carousel></div></SectionCard>
        )}
      </div>

      {/* Mobile sticky purchase bar */}
      <div className="h-16 lg:hidden" aria-hidden />
      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">{buttons}</div>
      <Viewer p={p} open={viewer} onClose={() => setViewer(false)} start={active} />
    </div>
  );
}
