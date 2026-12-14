'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { BarChart, Panel, StatusPill, Table } from '@/components/dash';
import { Skeleton } from '@/components/ui';

interface Rep { commissionRate: number; monthly: { month: string; gross: number; commission: number; net: number; units: number }[]; settlements: { id: string; periodStart: string; periodEnd: string; gross: number; commission: number; net: number; status: string }[] }
export default function Reports() {
  const q = useQuery({ queryKey: ['seller-reports'], queryFn: () => api<Rep>('/seller/reports') });
  if (q.isLoading || !q.data) return <Skeleton className="h-96" />;
  const csv = () => {
    const rows = [['month', 'units', 'gross', 'commission', 'net'], ...q.data!.monthly.map((m) => [m.month.slice(0, 7), m.units, m.gross, m.commission, m.net])];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = 'kartzy-seller-revenue.csv'; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-4">
      <Panel title={`Monthly revenue · commission ${Math.round(q.data.commissionRate * 1000) / 10}%`} action={<button onClick={csv} className="text-xs font-medium text-brand">Export CSV</button>}>
        <div className="p-4"><BarChart data={q.data.monthly.map((m) => ({ label: new Date(m.month).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }), value: m.net }))} /></div>
        <Table head={['Month', 'Units', 'Gross sales', 'Commission', 'Net payable']}>
          {q.data.monthly.map((m) => <tr key={m.month}><td className="px-4 py-2">{new Date(m.month).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</td><td className="px-4 py-2">{m.units}</td><td className="px-4 py-2">{formatINR(m.gross)}</td><td className="px-4 py-2 text-[#c62828]">− {formatINR(m.commission)}</td><td className="px-4 py-2 font-medium">{formatINR(m.net)}</td></tr>)}
        </Table>
      </Panel>
      <Panel title="Settlements (simulated payouts)">
        <Table head={['Period', 'Gross', 'Commission', 'Net', 'Status']}>
          {q.data.settlements.map((s) => <tr key={s.id}><td className="px-4 py-2">{fmtDate(s.periodStart)} – {fmtDate(s.periodEnd)}</td><td className="px-4 py-2">{formatINR(s.gross)}</td><td className="px-4 py-2">{formatINR(s.commission)}</td><td className="px-4 py-2 font-medium">{formatINR(s.net)}</td><td className="px-4 py-2"><StatusPill s={s.status} /></td></tr>)}
        </Table>
      </Panel>
    </div>
  );
}
