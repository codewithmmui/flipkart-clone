'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { api } from '@/lib/api';
import { useCartActions } from '@/lib/hooks';
import { useUI } from '@/lib/store';
import type { ProductCard } from '@/lib/types';
import { Empty, Img, Price, Rating } from '@/components/ui';

type C = ProductCard & { specifications: { group: string; name: string; value: string }[] };
export default function Compare() {
  const { compare, toggleCompare, notify } = useUI();
  const { add } = useCartActions();
  const ids = compare.map((c) => c.id).join(',');
  const q = useQuery({ queryKey: ['compare', ids], queryFn: () => api<C[]>(`/products/compare?ids=${ids}`), enabled: !!ids });
  if (!compare.length) return <div className="container-site py-4"><div className="card rounded-sm"><Empty title="Nothing to compare" text="Tick “Add to Compare” on product listings or use Compare on a product page." action={<Link href="/c/mobiles" className="btn-primary px-8">Browse mobiles</Link>} /></div></div>;
  const items = q.data ?? [];
  const rows = [...new Set(items.flatMap((p) => p.specifications.map((s) => `${s.group}|${s.name}`)))];
  return (
    <div className="container-site py-4">
      <div className="card overflow-x-auto rounded-sm">
        <table className="w-full min-w-[720px] table-fixed text-sm">
          <thead><tr>
            <th className="w-48 border-b border-r border-line p-4 text-left align-top"><h1 className="text-lg font-medium">Compare products</h1><p className="mt-1 text-xs font-normal text-muted">{items.length} item(s)</p></th>
            {items.map((p) => (
              <th key={p.id} className="relative border-b border-r border-line p-4 text-left align-top font-normal">
                <button aria-label="Remove" onClick={() => toggleCompare({ id: p.id, title: p.title, image: p.image })} className="absolute right-2 top-2 text-muted"><X className="h-4 w-4" /></button>
                <Link href={`/p/${p.slug}`} className="relative mx-auto block h-36 w-36"><Img src={p.image} alt={p.title} sizes="144px" /></Link>
                <Link href={`/p/${p.slug}`} className="mt-3 line-clamp-2 hover:text-brand">{p.title}</Link>
                <div className="mt-1"><Price price={p.price} mrp={p.mrp} /></div>
                {p.defaultVariantId && p.inStock && <button onClick={() => add.mutate({ variantId: p.defaultVariantId! }, { onSuccess: () => notify('Added to cart') })} className="btn-cart mt-2 h-9 w-full text-sm">Add to cart</button>}
              </th>
            ))}
          </tr></thead>
          <tbody>
            <tr><td className="border-b border-r border-line p-4 text-muted">Rating</td>{items.map((p) => <td key={p.id} className="border-b border-r border-line p-4"><Rating value={p.ratingAvg} count={p.ratingCount} /></td>)}</tr>
            <tr><td className="border-b border-r border-line p-4 text-muted">Brand</td>{items.map((p) => <td key={p.id} className="border-b border-r border-line p-4">{p.brand}</td>)}</tr>
            {rows.map((r) => { const [g, n] = r.split('|'); return (
              <tr key={r}><td className="border-b border-r border-line p-4 text-muted"><span className="block text-2xs uppercase">{g}</span>{n}</td>{items.map((p) => <td key={p.id} className="border-b border-r border-line p-4">{p.specifications.find((s) => s.group === g && s.name === n)?.value ?? '—'}</td>)}</tr>
            ); })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
