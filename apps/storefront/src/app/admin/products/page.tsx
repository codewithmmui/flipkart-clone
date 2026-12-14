'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import { MiniPager, Panel, StatusPill, Table } from '@/components/dash';
import { Img } from '@/components/ui';

interface P { id: string; slug: string; title: string; brand: string; category: string; seller: string; status: string; mrp: number; price: number; isSponsored: boolean; isAssured: boolean; image: string | null; stock: number; variants: { id: string; name: string; quantity: number; reserved: number }[] }

function Stock({ v, onDone }: { v: P['variants'][number]; onDone: () => void }) {
  const notify = useUI((s) => s.notify);
  const [q, setQ] = useState(v.quantity);
  return <span className="mr-2 inline-flex items-center gap-1 text-xs"><span className="max-w-[90px] truncate text-muted">{v.name}</span><input type="number" min={0} value={q} onChange={(e) => setQ(+e.target.value)} className="h-7 w-16 rounded-sm border border-line bg-surface px-1" aria-label={`Stock for ${v.name}`} />{q !== v.quantity && <button onClick={async () => { try { await api(`/admin/inventory/${v.id}`, { method: 'PUT', json: { quantity: q } }); notify('Stock updated'); onDone(); } catch (e) { notify((e as Error).message, 'err'); } }} className="text-brand">✓</button>}</span>;
}

function Products() {
  const notify = useUI((s) => s.notify);
  const low = useSearchParams().get('lowStock');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['admin-products', q, status, page, low], queryFn: () => api<{ items: P[]; pages: number; total: number }>(`/admin/products?page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}${status ? `&status=${status}` : ''}${low ? '&lowStock=1' : ''}`), placeholderData: (x) => x });
  const patch = async (id: string, json: Record<string, unknown>) => { try { await api(`/admin/products/${id}`, { method: 'PATCH', json }); list.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  const price = async (p: P) => { const v = window.prompt(`New selling price for "${p.title}" (MRP ${p.mrp})`, String(p.price)); if (v && Number.isInteger(+v)) patch(p.id, { price: +v }); };
  return (
    <Panel title={`Products (${list.data?.total ?? 0})${low ? ' · low stock' : ''}`} action={<div className="flex gap-2"><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search title or brand" className="h-8 rounded-sm border border-line bg-surface px-2 text-sm" aria-label="Search products" /><select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-8 rounded-sm border border-line bg-surface text-sm" aria-label="Status"><option value="">All</option><option>ACTIVE</option><option>DRAFT</option><option>ARCHIVED</option></select></div>}>
      <Table head={['Product', 'Seller', 'Price', 'Flags', 'Status', 'Inventory']}>
        {list.data?.items.map((p) => (
          <tr key={p.id} className="align-top">
            <td className="px-4 py-2"><div className="flex gap-2"><span className="relative h-10 w-10 shrink-0"><Img src={p.image} alt="" sizes="40px" /></span><div><Link href={`/p/${p.slug}`} className="line-clamp-2 hover:text-brand">{p.title}</Link><p className="text-xs text-muted">{p.brand} · {p.category}</p></div></div></td>
            <td className="px-4 py-2 text-xs">{p.seller}</td>
            <td className="px-4 py-2"><button onClick={() => price(p)} className="text-left hover:text-brand">{formatINR(p.price)}<span className="block text-xs text-muted line-through">{formatINR(p.mrp)}</span></button></td>
            <td className="px-4 py-2 text-xs"><label className="flex items-center gap-1"><input type="checkbox" className="accent-brand" checked={p.isSponsored} onChange={(e) => patch(p.id, { isSponsored: e.target.checked })} />Sponsored</label><label className="flex items-center gap-1"><input type="checkbox" className="accent-brand" checked={p.isAssured} onChange={(e) => patch(p.id, { isAssured: e.target.checked })} />Assured</label></td>
            <td className="px-4 py-2"><StatusPill s={p.status} /><select value={p.status} onChange={(e) => patch(p.id, { status: e.target.value })} className="mt-1 block h-7 rounded-sm border border-line bg-surface text-xs" aria-label="Change status"><option>ACTIVE</option><option>DRAFT</option><option>ARCHIVED</option></select></td>
            <td className="px-4 py-2">{p.variants.map((v) => <Stock key={v.id} v={v} onDone={() => list.refetch()} />)}</td>
          </tr>
        ))}
      </Table>
      <MiniPager page={page} pages={list.data?.pages ?? 1} set={setPage} />
    </Panel>
  );
}
export default function Page() { return <Suspense><Products /></Suspense>; }
