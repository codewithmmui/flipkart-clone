'use client';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { useUI } from '@/lib/store';
import { Panel, StatusPill, Table } from '@/components/dash';
import { Img, Modal } from '@/components/ui';

type FieldType = 'string' | 'text' | 'int' | 'bool' | 'date' | 'json' | 'select' | 'color' | 'image';
interface Field { key: string; label: string; type: FieldType; options?: string[]; required?: boolean }
interface Def { title: string; fields: Field[]; columns: Array<{ key: string; label: string; render?: (r: Record<string, unknown>) => React.ReactNode }>; note?: string }

const SECTION_KINDS = ['PRODUCT_CAROUSEL', 'CATEGORY_GRID', 'BANNER_STRIP', 'FLASH_SALE', 'BRAND_ROW', 'SERVICES', 'RECENTLY_VIEWED', 'RECOMMENDED'];
const DEFS: Record<string, Def> = {
  banners: { title: 'Banners', note: 'HERO banners drive the homepage carousel; STRIP banners are used by BANNER_STRIP sections. Links must be site-relative.',
    fields: [{ key: 'title', label: 'Title', type: 'string', required: true }, { key: 'subtitle', label: 'Subtitle', type: 'string' }, { key: 'ctaLabel', label: 'Button label', type: 'string' }, { key: 'href', label: 'Link (e.g. /c/mobiles)', type: 'string', required: true }, { key: 'imageUrl', label: 'Image URL', type: 'image', required: true }, { key: 'bgColor', label: 'Background', type: 'color' }, { key: 'textColor', label: 'Text colour', type: 'color' }, { key: 'placement', label: 'Placement', type: 'select', options: ['HERO', 'STRIP'] }, { key: 'position', label: 'Position', type: 'int' }, { key: 'isActive', label: 'Active', type: 'bool' }, { key: 'startsAt', label: 'Starts', type: 'date' }, { key: 'endsAt', label: 'Ends', type: 'date' }],
    columns: [{ key: 'imageUrl', label: '', render: (r) => <span className="relative block h-10 w-16 rounded-sm" style={{ background: String(r.bgColor) }}><Img src={String(r.imageUrl)} alt="" sizes="64px" /></span> }, { key: 'title', label: 'Title' }, { key: 'placement', label: 'Placement' }, { key: 'position', label: 'Pos' }, { key: 'href', label: 'Link' }, { key: 'isActive', label: 'Status', render: (r) => <StatusPill s={r.isActive ? 'ACTIVE' : 'INACTIVE'} /> }] },
  'home-sections': { title: 'Homepage sections', note: 'Order and content of every homepage section. Query is JSON, e.g. {"category":"smartphones","sort":"discount","limit":12} for carousels or {"categories":["sofas","beds"]} for grids.',
    fields: [{ key: 'title', label: 'Title', type: 'string', required: true }, { key: 'subtitle', label: 'Subtitle', type: 'string' }, { key: 'kind', label: 'Kind', type: 'select', options: SECTION_KINDS, required: true }, { key: 'query', label: 'Query (JSON)', type: 'json' }, { key: 'viewAll', label: 'View-all link', type: 'string' }, { key: 'bgColor', label: 'Background', type: 'color' }, { key: 'position', label: 'Position', type: 'int' }, { key: 'isActive', label: 'Active', type: 'bool' }],
    columns: [{ key: 'position', label: 'Pos' }, { key: 'title', label: 'Title' }, { key: 'kind', label: 'Kind' }, { key: 'query', label: 'Query', render: (r) => <code className="text-2xs">{JSON.stringify(r.query)}</code> }, { key: 'isActive', label: 'Status', render: (r) => <StatusPill s={r.isActive ? 'ACTIVE' : 'INACTIVE'} /> }] },
  coupons: { title: 'Coupons',
    fields: [{ key: 'code', label: 'Code', type: 'string', required: true }, { key: 'description', label: 'Description', type: 'string', required: true }, { key: 'type', label: 'Type', type: 'select', options: ['FLAT', 'PERCENT'], required: true }, { key: 'value', label: 'Value (₹ or %)', type: 'int', required: true }, { key: 'maxDiscount', label: 'Max discount ₹', type: 'int' }, { key: 'minOrder', label: 'Min order ₹', type: 'int' }, { key: 'usageLimit', label: 'Total uses', type: 'int' }, { key: 'perUser', label: 'Uses per user', type: 'int' }, { key: 'startsAt', label: 'Starts', type: 'date', required: true }, { key: 'endsAt', label: 'Ends', type: 'date', required: true }, { key: 'isActive', label: 'Active', type: 'bool' }],
    columns: [{ key: 'code', label: 'Code' }, { key: 'description', label: 'Description' }, { key: 'value', label: 'Value', render: (r) => (r.type === 'PERCENT' ? `${r.value}%` : formatINR(Number(r.value))) }, { key: 'minOrder', label: 'Min', render: (r) => formatINR(Number(r.minOrder ?? 0)) }, { key: 'usedCount', label: 'Used' }, { key: 'endsAt', label: 'Ends', render: (r) => fmtDate(String(r.endsAt)) }, { key: 'isActive', label: 'Status', render: (r) => <StatusPill s={r.isActive ? (new Date(String(r.endsAt)) < new Date() ? 'EXPIRED' : 'ACTIVE') : 'INACTIVE'} /> }] },
  categories: { title: 'Categories', note: 'Set Parent ID to nest a subcategory. Slug is generated from the text you type.',
    fields: [{ key: 'name', label: 'Name', type: 'string', required: true }, { key: 'slug', label: 'Slug', type: 'string', required: true }, { key: 'parentId', label: 'Parent ID', type: 'int' }, { key: 'imageUrl', label: 'Image URL', type: 'image' }, { key: 'position', label: 'Position', type: 'int' }, { key: 'isActive', label: 'Active', type: 'bool' }],
    columns: [{ key: 'id', label: 'ID' }, { key: 'imageUrl', label: '', render: (r) => <span className="relative block h-8 w-8"><Img src={r.imageUrl as string} alt="" sizes="32px" /></span> }, { key: 'name', label: 'Name' }, { key: 'slug', label: 'Slug' }, { key: 'parentId', label: 'Parent' }, { key: '_count', label: 'Products', render: (r) => (r._count as { products?: number })?.products ?? '—' }, { key: 'isActive', label: 'Status', render: (r) => <StatusPill s={r.isActive ? 'ACTIVE' : 'INACTIVE'} /> }] },
  brands: { title: 'Brands',
    fields: [{ key: 'name', label: 'Name', type: 'string', required: true }, { key: 'slug', label: 'Slug', type: 'string', required: true }, { key: 'logoUrl', label: 'Logo URL', type: 'image' }, { key: 'isFeatured', label: 'Featured on homepage', type: 'bool' }],
    columns: [{ key: 'name', label: 'Name' }, { key: 'slug', label: 'Slug' }, { key: '_count', label: 'Products', render: (r) => (r._count as { products: number }).products }, { key: 'isFeatured', label: 'Featured', render: (r) => (r.isFeatured ? '★' : '') }] },
  'flash-sales': { title: 'Flash sales', note: 'Add products to a sale with their sale price below. Active sales show on the homepage with a countdown.',
    fields: [{ key: 'title', label: 'Title', type: 'string', required: true }, { key: 'startsAt', label: 'Starts', type: 'date', required: true }, { key: 'endsAt', label: 'Ends', type: 'date', required: true }, { key: 'isActive', label: 'Active', type: 'bool' }],
    columns: [{ key: 'title', label: 'Title' }, { key: 'startsAt', label: 'Starts', render: (r) => fmtDate(String(r.startsAt)) }, { key: 'endsAt', label: 'Ends', render: (r) => fmtDate(String(r.endsAt)) }, { key: 'items', label: 'Products', render: (r) => (r.items as unknown[]).length }, { key: 'isActive', label: 'Status', render: (r) => <StatusPill s={r.isActive ? 'ACTIVE' : 'INACTIVE'} /> }] },
  offers: { title: 'Offers', note: 'Offers without a product ID apply to every product page (e.g. demo bank offers).',
    fields: [{ key: 'kind', label: 'Kind', type: 'select', options: ['BANK', 'SPECIAL', 'PARTNER', 'EMI'], required: true }, { key: 'title', label: 'Title', type: 'string', required: true }, { key: 'description', label: 'Description', type: 'text', required: true }, { key: 'productId', label: 'Product ID (optional)', type: 'string' }, { key: 'isActive', label: 'Active', type: 'bool' }],
    columns: [{ key: 'kind', label: 'Kind' }, { key: 'title', label: 'Title' }, { key: 'description', label: 'Description' }, { key: 'productId', label: 'Product', render: (r) => (r.productId ? String(r.productId).slice(0, 8) : 'All') }, { key: 'isActive', label: 'Status', render: (r) => <StatusPill s={r.isActive ? 'ACTIVE' : 'INACTIVE'} /> }] },
};

const toInput = (f: Field, v: unknown) => (v == null ? '' : f.type === 'date' ? new Date(String(v)).toISOString().slice(0, 16) : f.type === 'json' ? JSON.stringify(v) : String(v));

function Editor({ def, name, row, onDone }: { def: Def; name: string; row: Record<string, unknown> | null; onDone: () => void }) {
  const notify = useUI((s) => s.notify);
  const [vals, setVals] = useState<Record<string, unknown>>(() => Object.fromEntries(def.fields.map((f) => [f.key, f.type === 'bool' ? (row ? !!row[f.key] : true) : toInput(f, row?.[f.key])])));
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    const body: Record<string, unknown> = {};
    for (const f of def.fields) {
      const v = vals[f.key];
      if (f.type === 'bool') body[f.key] = v;
      else if (v === '') { if (row) body[f.key] = null; }
      else if (f.type === 'int') body[f.key] = Number(v);
      else if (f.type === 'date') body[f.key] = new Date(String(v)).toISOString();
      else if (f.type === 'json') { try { body[f.key] = JSON.parse(String(v)); } catch { return setErr(`${f.label} must be valid JSON`); } }
      else body[f.key] = v;
    }
    try { if (row) await api(`/admin/resources/${name}/${row.id}`, { method: 'PATCH', json: body }); else await api(`/admin/resources/${name}`, { method: 'POST', json: body }); notify('Saved'); onDone(); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <form onSubmit={submit} className="grid gap-3 p-6 sm:grid-cols-2">
      <h2 className="text-lg font-medium sm:col-span-2">{row ? 'Edit' : 'New'} {def.title.replace(/s$/, '').toLowerCase()}</h2>
      {def.fields.map((f) => (
        <label key={f.key} className={f.type === 'text' || f.type === 'json' ? 'sm:col-span-2' : ''}>
          <span className="label">{f.label}{f.required && ' *'}</span>
          {f.type === 'bool' ? <input type="checkbox" className="h-5 w-5 accent-brand" checked={!!vals[f.key]} onChange={(e) => setVals({ ...vals, [f.key]: e.target.checked })} />
            : f.type === 'select' ? <select required={f.required} value={String(vals[f.key])} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} className="input"><option value="">—</option>{f.options!.map((o) => <option key={o}>{o}</option>)}</select>
            : f.type === 'text' || f.type === 'json' ? <textarea required={f.required} value={String(vals[f.key])} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} className="input h-20 py-2 font-mono text-xs" />
            : <input required={f.required} type={f.type === 'int' ? 'number' : f.type === 'date' ? 'datetime-local' : f.type === 'color' ? 'text' : 'text'} value={String(vals[f.key])} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} className="input" placeholder={f.type === 'color' ? '#2874F0' : ''} />}
        </label>
      ))}
      {err && <p className="text-sm text-[#d32f2f] sm:col-span-2" role="alert">{err}</p>}
      <button className="btn-primary sm:col-span-2">Save</button>
    </form>
  );
}

function FlashItems({ sale, onDone }: { sale: Record<string, unknown>; onDone: () => void }) {
  const notify = useUI((s) => s.notify);
  const [pid, setPid] = useState(''); const [price, setPrice] = useState('');
  const items = sale.items as { productId: string; salePrice: number; product: { title: string; price: number } }[];
  const add = async (e: FormEvent) => { e.preventDefault(); try { await api(`/admin/flash-sales/${sale.id}/items`, { method: 'POST', json: { productId: pid.trim(), salePrice: Number(price) } }); setPid(''); setPrice(''); onDone(); } catch (x) { notify((x as Error).message, 'err'); } };
  const del = async (productId: string) => { await api(`/admin/flash-sales/${sale.id}/items/${productId}`, { method: 'DELETE' }); onDone(); };
  return (
    <div className="space-y-3 p-6 text-sm">
      <h2 className="text-lg font-medium">{String(sale.title)} · products</h2>
      <ul className="divide-y divide-line rounded-sm border border-line">{items.map((i) => <li key={i.productId} className="flex items-center justify-between gap-2 px-3 py-2"><span className="line-clamp-1">{i.product.title}</span><span className="shrink-0">{formatINR(i.salePrice)} <span className="text-xs text-muted line-through">{formatINR(i.product.price)}</span><button onClick={() => del(i.productId)} className="ml-2 text-[#c62828]" aria-label="Remove"><Trash2 className="inline h-4 w-4" /></button></span></li>)}</ul>
      <form onSubmit={add} className="flex gap-2"><input required value={pid} onChange={(e) => setPid(e.target.value)} placeholder="Product ID" className="input" aria-label="Product ID" /><input required type="number" min={1} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Sale ₹" className="input w-28" aria-label="Sale price" /><button className="btn-primary shrink-0">Add</button></form>
      <p className="text-xs text-muted">Find product IDs in Products &amp; Inventory (open a product → the ID is in the API) or via /api/products.</p>
    </div>
  );
}

export default function Resource() {
  const { resource } = useParams<{ resource: string }>();
  const def = DEFS[resource];
  const notify = useUI((s) => s.notify);
  const [editing, setEditing] = useState<Record<string, unknown> | 'new' | null>(null);
  const [items, setItems] = useState<Record<string, unknown> | null>(null);
  const list = useQuery({ queryKey: ['admin-res', resource], queryFn: () => api<Record<string, unknown>[]>(`/admin/resources/${resource}`), enabled: !!def });
  if (!def) return <p className="card p-6">Unknown resource.</p>;
  const del = async (id: unknown) => { if (!window.confirm('Delete this record? This cannot be undone.')) return; try { await api(`/admin/resources/${resource}/${id}`, { method: 'DELETE' }); notify('Deleted'); list.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <Panel title={`${def.title} (${list.data?.length ?? 0})`} action={<button onClick={() => setEditing('new')} className="btn-primary h-8 px-3 text-xs"><Plus className="h-3.5 w-3.5" />New</button>}>
      {def.note && <p className="border-b border-line bg-page/50 px-4 py-2 text-xs text-muted">{def.note}</p>}
      <Table head={[...def.columns.map((c) => c.label), '']}>
        {list.data?.map((r) => (
          <tr key={String(r.id)}>
            {def.columns.map((c) => <td key={c.key} className="max-w-[260px] px-4 py-2 text-sm"><span className="line-clamp-2">{c.render ? c.render(r) : String(r[c.key] ?? '—')}</span></td>)}
            <td className="whitespace-nowrap px-4 py-2 text-right">
              {resource === 'flash-sales' && <button onClick={() => setItems(r)} className="mr-3 text-xs text-brand">Products</button>}
              <button onClick={() => setEditing(r)} aria-label="Edit" className="mr-3 text-brand"><Pencil className="inline h-4 w-4" /></button>
              <button onClick={() => del(r.id)} aria-label="Delete" className="text-[#c62828]"><Trash2 className="inline h-4 w-4" /></button>
            </td>
          </tr>
        ))}
      </Table>
      <Modal open={!!editing} onClose={() => setEditing(null)} label="Edit record" className="sm:w-[640px]">{editing && <Editor key={editing === 'new' ? 'new' : String(editing.id)} def={def} name={resource} row={editing === 'new' ? null : editing} onDone={() => { setEditing(null); list.refetch(); }} />}</Modal>
      <Modal open={!!items} onClose={() => setItems(null)} label="Flash sale products" className="sm:w-[600px]">{items && <FlashItems sale={(list.data?.find((x) => x.id === items.id) ?? items)} onDone={() => list.refetch()} />}</Modal>
    </Panel>
  );
}
