'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Upload } from 'lucide-react';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import type { Category } from '@/lib/types';
import { MiniPager, Panel, StatusPill, Table } from '@/components/dash';
import { Img, Modal } from '@/components/ui';

interface V { id: string; name: string; sku: string; price: number; mrp: number; quantity: number; reserved: number }
interface P { id: string; slug: string; title: string; status: string; mrp: number; price: number; category: string; image: string | null; ratingAvg: number; variants: V[] }

function VariantRow({ v, onDone }: { v: V; onDone: () => void }) {
  const notify = useUI((s) => s.notify);
  const [price, setPrice] = useState(v.price); const [mrp, setMrp] = useState(v.mrp); const [qty, setQty] = useState(v.quantity);
  const save = async () => {
    try {
      if (price !== v.price || mrp !== v.mrp) await api(`/seller/variants/${v.id}/price`, { method: 'PUT', json: { price, mrp } });
      if (qty !== v.quantity) await api(`/seller/variants/${v.id}/stock`, { method: 'PUT', json: { quantity: qty } });
      notify('Saved'); onDone();
    } catch (e) { notify((e as Error).message, 'err'); }
  };
  const dirty = price !== v.price || mrp !== v.mrp || qty !== v.quantity;
  return (
    <div className="flex flex-wrap items-center gap-2 py-1 text-xs">
      <span className="w-40 truncate text-muted" title={v.sku}>{v.name} · {v.sku}</span>
      <label className="flex items-center gap-1">MRP<input type="number" min={1} value={mrp} onChange={(e) => setMrp(+e.target.value)} className="h-7 w-20 rounded-sm border border-line bg-surface px-1" /></label>
      <label className="flex items-center gap-1">Price<input type="number" min={1} value={price} onChange={(e) => setPrice(+e.target.value)} className="h-7 w-20 rounded-sm border border-line bg-surface px-1" /></label>
      <label className="flex items-center gap-1">Stock<input type="number" min={0} value={qty} onChange={(e) => setQty(+e.target.value)} className="h-7 w-16 rounded-sm border border-line bg-surface px-1" /></label>
      {v.reserved > 0 && <span className="text-muted">({v.reserved} reserved)</span>}
      {dirty && <button onClick={save} className="rounded-sm bg-brand px-2 py-1 font-medium text-white">Save</button>}
    </div>
  );
}

function NewProduct({ onDone }: { onDone: () => void }) {
  const notify = useUI((s) => s.notify);
  const cats = useQuery({ queryKey: ['cats'], queryFn: () => api<Category[]>('/categories') });
  const [f, setF] = useState({ title: '', description: '', categorySlug: '', brand: '', mrp: 0, price: 0, stock: 10, highlights: '', image: '', color: '' });
  const [err, setErr] = useState('');
  const upload = async (file: File) => { const fd = new FormData(); fd.append('file', file); try { const r = await api<{ url: string }>('/seller/uploads', { method: 'POST', body: fd }); setF((x) => ({ ...x, image: r.url })); } catch (e) { setErr((e as Error).message); } };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    try {
      await api('/seller/products', { method: 'POST', json: { title: f.title, description: f.description, categorySlug: f.categorySlug, brand: f.brand, mrp: +f.mrp, price: +f.price, stock: +f.stock, highlights: f.highlights.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 8), images: f.image ? [f.image] : [], ...(f.color ? { color: f.color } : {}) } });
      notify('Listing created'); onDone();
    } catch (x) { setErr((x as Error).message); }
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={submit} className="grid gap-3 p-6 sm:grid-cols-2">
      <h2 className="text-lg font-medium sm:col-span-2">New listing</h2>
      <input required minLength={5} placeholder="Product title" value={f.title} onChange={set('title')} className="input sm:col-span-2" aria-label="Title" />
      <textarea required minLength={20} placeholder="Description (min 20 characters)" value={f.description} onChange={set('description')} className="input h-24 py-2 sm:col-span-2" aria-label="Description" />
      <select required value={f.categorySlug} onChange={set('categorySlug')} className="input" aria-label="Category"><option value="">Category</option>{cats.data?.map((c) => <optgroup key={c.slug} label={c.name}>{c.children.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</optgroup>)}</select>
      <input required minLength={2} placeholder="Brand" value={f.brand} onChange={set('brand')} className="input" aria-label="Brand" />
      <input required type="number" min={1} placeholder="MRP ₹" value={f.mrp || ''} onChange={set('mrp')} className="input" aria-label="MRP" />
      <input required type="number" min={1} placeholder="Selling price ₹" value={f.price || ''} onChange={set('price')} className="input" aria-label="Price" />
      <input required type="number" min={0} placeholder="Stock" value={f.stock} onChange={set('stock')} className="input" aria-label="Stock" />
      <input placeholder="Colour (optional)" value={f.color} onChange={set('color')} className="input" aria-label="Colour" />
      <textarea placeholder="Highlights (one per line)" value={f.highlights} onChange={set('highlights')} className="input h-20 py-2 sm:col-span-2" aria-label="Highlights" />
      <div className="sm:col-span-2"><label className="label" htmlFor="pimg">Main image (JPG/PNG/WebP ≤ 2 MB)</label><input id="pimg" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} className="text-xs" />{f.image && <span className="relative mt-2 block h-20 w-20 border border-line"><Img src={f.image} alt="" sizes="80px" /></span>}</div>
      {err && <p className="text-sm text-[#d32f2f] sm:col-span-2" role="alert">{err}</p>}
      <button className="btn-primary sm:col-span-2">Create listing</button>
    </form>
  );
}

function Bulk({ onDone }: { onDone: () => void }) {
  const [csv, setCsv] = useState('title,description,category_slug,brand,mrp,price,stock,image_url\n');
  const [res, setRes] = useState<{ created?: number; errors?: string[] } | null>(null);
  const [err, setErr] = useState('');
  const submit = async () => { setErr(''); try { const r = await api<{ created: number; errors?: string[] }>('/seller/products/bulk', { method: 'POST', json: { csv } }); setRes(r); onDone(); } catch (e) { setErr((e as Error).message); } };
  return (
    <div className="space-y-3 p-6">
      <h2 className="text-lg font-medium">Bulk upload (CSV)</h2>
      <p className="text-xs text-muted">Columns: title, description, category_slug, brand, mrp, price, stock, image_url (https). Up to 200 rows. Every row is validated before anything is created.</p>
      <input type="file" accept=".csv,text/csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} className="text-xs" />
      <textarea value={csv} onChange={(e) => setCsv(e.target.value)} className="input h-48 py-2 font-mono text-xs" aria-label="CSV" />
      {err && <p className="whitespace-pre-line text-sm text-[#d32f2f]">{err}</p>}
      {res && <p className="text-sm text-good">Created {res.created} listing(s).</p>}
      <button onClick={submit} className="btn-primary">Upload</button>
    </div>
  );
}

export default function SellerProducts() {
  const notify = useUI((s) => s.notify);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [modal, setModal] = useState<'new' | 'bulk' | null>(null);
  const list = useQuery({ queryKey: ['seller-products', page, q], queryFn: () => api<{ items: P[]; pages: number; total: number }>(`/seller/products?page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}`), placeholderData: (x) => x });
  const setStatus = async (id: string, status: string) => { try { await api(`/seller/products/${id}`, { method: 'PATCH', json: { status } }); list.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <Panel title={`Listings (${list.data?.total ?? 0})`} action={<div className="flex gap-2"><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search listings" className="h-8 rounded-sm border border-line bg-surface px-2 text-sm" aria-label="Search listings" /><button onClick={() => setModal('bulk')} className="btn-outline h-8 px-3 text-xs"><Upload className="h-3.5 w-3.5" />Bulk</button><button onClick={() => setModal('new')} className="btn-primary h-8 px-3 text-xs"><Plus className="h-3.5 w-3.5" />New</button></div>}>
      <Table head={['Product', 'Status', 'Variants · price · stock']}>
        {list.data?.items.map((p) => (
          <tr key={p.id} className="align-top">
            <td className="px-4 py-3"><div className="flex gap-3"><span className="relative h-12 w-12 shrink-0"><Img src={p.image} alt="" sizes="48px" /></span><div className="min-w-0"><Link href={`/p/${p.slug}`} className="line-clamp-2 hover:text-brand">{p.title}</Link><p className="text-xs text-muted">{p.category} · {formatINR(p.price)}</p></div></div></td>
            <td className="px-4 py-3"><StatusPill s={p.status} /><select aria-label="Change status" value={p.status} onChange={(e) => setStatus(p.id, e.target.value)} className="mt-2 block h-7 rounded-sm border border-line bg-surface text-xs"><option>ACTIVE</option><option>DRAFT</option><option>ARCHIVED</option></select></td>
            <td className="px-4 py-3">{p.variants.map((v) => <VariantRow key={v.id} v={v} onDone={() => list.refetch()} />)}</td>
          </tr>
        ))}
      </Table>
      <MiniPager page={page} pages={list.data?.pages ?? 1} set={setPage} />
      <Modal open={modal === 'new'} onClose={() => setModal(null)} label="New listing" className="sm:w-[640px]"><NewProduct onDone={() => { setModal(null); list.refetch(); }} /></Modal>
      <Modal open={modal === 'bulk'} onClose={() => setModal(null)} label="Bulk upload" className="sm:w-[640px]"><Bulk onDone={() => list.refetch()} /></Modal>
    </Panel>
  );
}
