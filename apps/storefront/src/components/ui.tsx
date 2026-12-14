'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Heart, Star, X } from 'lucide-react';
import { cx, formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import { useWishlist } from '@/lib/hooks';

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={cx('inline-flex flex-col leading-none', small && 'scale-90')} aria-label="Kartzy home">
      <span className="text-[20px] font-extrabold italic tracking-tight text-brand">Kartzy</span>
      <span className="mt-0.5 text-[10px] italic text-ink/80">
        Shop <span className="font-semibold text-[#8a5a00]">Smarter</span>
      </span>
    </span>
  );
}

export function Rating({ value, count, size = 'sm' }: { value: number; count?: number; size?: 'sm' | 'lg' }) {
  if (!value) return null;
  const bg = value >= 3.5 ? 'bg-[#2e7d32]' : value >= 2.5 ? 'bg-[#ff9f00]' : 'bg-[#ff6161]';
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cx('inline-flex items-center gap-0.5 rounded-[3px] px-1.5 font-medium text-white', bg, size === 'lg' ? 'py-0.5 text-sm' : 'py-px text-xs')}>
        {value.toFixed(1)} <Star className={size === 'lg' ? 'h-3.5 w-3.5' : 'h-2.5 w-2.5'} fill="currentColor" />
      </span>
      {count != null && <span className="text-sm font-medium text-muted">({count.toLocaleString('en-IN')})</span>}
    </span>
  );
}

export function Price({ price, mrp, size = 'md' }: { price: number; mrp: number; size?: 'sm' | 'md' | 'lg' }) {
  const off = mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span className={cx('font-medium text-ink', size === 'lg' ? 'text-[28px]' : size === 'md' ? 'text-base' : 'text-sm')}>{formatINR(price)}</span>
      {off > 0 && <span className={cx('text-muted line-through', size === 'lg' ? 'text-base' : 'text-sm')}>{formatINR(mrp)}</span>}
      {off > 0 && <span className={cx('font-medium text-good', size === 'lg' ? 'text-base' : 'text-[13px]')}>{off}% off</span>}
    </span>
  );
}

export function AssuredBadge() {
  return (
    <span className="inline-flex h-[21px] items-center gap-0.5 rounded-sm bg-brand-dark px-1.5 text-[10px] font-bold italic text-white" title="Kartzy Assured: quality-checked, fast delivery (demo)">
      <svg viewBox="0 0 12 14" className="h-3 w-2.5" aria-hidden><path d="M6 0 12 2v5c0 3.5-2.5 6-6 7-3.5-1-6-3.5-6-7V2z" fill="#FFE500" /><path d="m3.5 7 1.8 1.8L8.8 5.2" stroke="#2874F0" strokeWidth="1.4" fill="none" /></svg>
      Assured
    </span>
  );
}

export function WishHeart({ productId, className }: { productId: string; className?: string }) {
  const w = useWishlist();
  const on = w.has(productId);
  return (
    <button
      type="button"
      aria-label={on ? 'Remove from wishlist' : 'Add to wishlist'}
      aria-pressed={on}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); w.toggle(productId); }}
      className={cx('grid h-8 w-8 place-items-center rounded-full bg-surface shadow-card transition-transform active:scale-90', className)}
    >
      <Heart className={cx('h-4 w-4', on ? 'fill-[#ff4343] text-[#ff4343]' : 'fill-[#c2c2c2] text-white')} />
    </button>
  );
}

/** next/image wrapper: falls back to a neutral tile if the remote image fails. */
const OPTIMISED_HOSTS = [/^cdn\.dummyjson\.com$/, /^covers\.openlibrary\.org$/, /(^|\.)archive\.org$/];
export function optimisable(src: string) {
  if (src.startsWith('/')) return true;
  try {
    const u = new URL(src);
    return u.protocol === 'https:' && OPTIMISED_HOSTS.some((h) => h.test(u.hostname));
  } catch { return false; }
}

export function Img({ src, alt, className, sizes, priority, fill = true, width, height }: { src: string | null | undefined; alt: string; className?: string; sizes?: string; priority?: boolean; fill?: boolean; width?: number; height?: number }) {
  const [err, setErr] = useState(false);
  if (!src || err) {
    return <span role="img" aria-label={alt} className={cx('grid h-full w-full place-items-center bg-page text-2xs text-muted', className)}>Kartzy</span>;
  }
  // Only hosts listed in next.config images.remotePatterns can go through the optimiser; anything else
  // (for example a banner URL an admin typed in) is loaded as-is instead of failing.
  const local = src.startsWith('/uploads/') || !optimisable(src);
  return fill
    ? <Image src={src} alt={alt} fill sizes={sizes ?? '200px'} priority={priority} unoptimized={local} className={cx('object-contain', className)} onError={() => setErr(true)} />
    : <Image src={src} alt={alt} width={width ?? 100} height={height ?? 100} sizes={sizes} priority={priority} unoptimized={local} className={cx('object-contain', className)} onError={() => setErr(true)} />;
}

export function Modal({ open, onClose, children, className, label }: { open: boolean; onClose: () => void; children: ReactNode; className?: string; label: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-label={label} className={cx('relative max-h-[92vh] w-full overflow-auto bg-surface sm:w-auto sm:rounded-sm', className)} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ duration: 0.18 }} onMouseDown={(e) => e.stopPropagation()}>
            <button aria-label="Close" onClick={onClose} className="absolute right-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-page sm:-right-10 sm:top-0 sm:text-white sm:hover:bg-transparent"><X className="h-6 w-6" /></button>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-label={title} className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-auto rounded-t-xl bg-surface pb-[env(safe-area-inset-bottom)]" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'tween', duration: 0.22 }} onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 flex items-center justify-between border-b border-line bg-surface px-4 py-3"><span className="font-medium">{title}</span><button aria-label="Close" onClick={onClose}><X className="h-5 w-5" /></button></div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Toast() {
  const t = useUI((s) => s.toast);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[90] flex justify-center md:bottom-8">
      <AnimatePresence>
        {t && (
          <motion.div key={t.id} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className={cx('rounded-md px-5 py-3 text-sm text-white shadow-pop', t.tone === 'err' ? 'bg-[#d32f2f]' : 'bg-[#212121]')}>
            {t.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) { return <div className={cx('skeleton rounded-sm', className)} />; }

export function Empty({ image, title, text, action }: { image?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
      {image}
      <h2 className="mt-4 text-lg font-medium">{title}</h2>
      {text && <p className="mt-1 max-w-md text-sm text-muted">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { name: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="no-scrollbar overflow-x-auto whitespace-nowrap text-xs text-muted">
      <ol className="flex items-center gap-1">
        {items.map((b, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden>›</span>}
            {b.href ? <Link href={b.href} className="hover:text-brand">{b.name}</Link> : <span className="text-ink/80">{b.name}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Countdown({ endsAt, className }: { endsAt: string; className?: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (now == null) return <span className={className}>&nbsp;</span>;
  const ms = Math.max(0, new Date(endsAt).getTime() - now);
  const h = Math.floor(ms / 3_600_000); const m = Math.floor((ms % 3_600_000) / 60_000); const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return <span className={className} aria-label="Time left">{h}h : {pad(m)}m : {pad(s)}s left</span>;
}

export function Pager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  const start = Math.max(1, Math.min(page - 4, pages - 9));
  const nums = Array.from({ length: Math.min(10, pages) }, (_, i) => start + i);
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
      <span className="text-ink/80">Page {page} of {pages}</span>
      <div className="flex items-center gap-1">
        {page > 1 && <Link href={href(page - 1)} className="mr-3 font-medium uppercase text-brand">Previous</Link>}
        {nums.map((n) => (
          <Link key={n} href={href(n)} aria-current={n === page ? 'page' : undefined} className={cx('grid h-8 w-8 place-items-center rounded-full', n === page ? 'bg-brand text-white' : 'hover:bg-page')}>{n}</Link>
        ))}
        {page < pages && <Link href={href(page + 1)} className="ml-3 font-medium uppercase text-brand">Next</Link>}
      </div>
    </nav>
  );
}

export { formatINR };
