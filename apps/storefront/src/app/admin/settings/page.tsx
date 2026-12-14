'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useUI } from '@/lib/store';
import { Panel } from '@/components/dash';

export default function Settings() {
  const notify = useUI((s) => s.notify);
  const q = useQuery({ queryKey: ['admin-settings'], queryFn: () => api<{ key: string; value: Record<string, unknown> }[]>('/admin/settings') });
  const [json, setJson] = useState('');
  useEffect(() => { const s = q.data?.find((x) => x.key === 'store'); if (s) setJson(JSON.stringify(s.value, null, 2)); }, [q.data]);
  const save = async () => { let v; try { v = JSON.parse(json); } catch { return notify('Invalid JSON', 'err'); } try { await api('/admin/settings/store', { method: 'PUT', json: v }); notify('Settings saved'); q.refetch(); } catch (e) { notify((e as Error).message, 'err'); } };
  return (
    <div className="space-y-4">
      <Panel title="Store settings (key: store)">
        <div className="space-y-3 p-4"><textarea value={json} onChange={(e) => setJson(e.target.value)} className="input h-64 py-2 font-mono text-xs" aria-label="Store settings JSON" /><button onClick={save} className="btn-primary">Save</button><p className="text-xs text-muted">Changes are audit-logged. Secrets (JWT, payment keys) live in environment variables and can never be edited here.</p></div>
      </Panel>
      <Panel title="Other settings (read-only)"><ul className="divide-y divide-line text-sm">{q.data?.filter((s) => s.key !== 'store').map((s) => <li key={s.key} className="px-4 py-2"><b>{s.key}</b> <code className="text-xs text-muted">{JSON.stringify(s.value)}</code></li>)}</ul></Panel>
    </div>
  );
}
