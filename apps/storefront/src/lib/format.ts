export { formatINR } from '@kartzy/shared';
export const fmtDate = (d: string | Date, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(d).toLocaleDateString('en-IN', opts);
export const fmtNum = (n: number) => n.toLocaleString('en-IN');
export const deliveryDate = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');
