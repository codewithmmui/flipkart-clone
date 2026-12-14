'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { api } from '@/lib/api';
import { cx, fmtDate } from '@/lib/format';
import { Empty, Skeleton } from '@/components/ui';

interface N { id: string; title: string; body: string; href: string | null; readAt: string | null; createdAt: string }
export default function Notifications() {
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ items: N[]; unread: number }>('/me/notifications').then((r) => r.items) });
  const readAll = async () => { await api('/me/notifications/read', { method: 'POST', json: {} }); q.refetch(); };
  if (q.isLoading) return <Skeleton className="h-96" />;
  return (
    <div className="card rounded-sm">
      <div className="flex items-center justify-between border-b border-line px-6 py-4"><h1 className="text-lg font-medium">All Notifications</h1>{q.data?.some((n) => !n.readAt) && <button onClick={readAll} className="text-sm font-medium text-brand">Mark all as read</button>}</div>
      {!q.data?.length ? <Empty image={<Bell className="h-16 w-16 text-line" />} title="No notifications yet" text="Order updates, price drops and back-in-stock alerts appear here." /> : (
        <ul className="divide-y divide-line">{q.data.map((n) => {
          const inner = <><p className={cx('text-sm', !n.readAt && 'font-semibold')}>{n.title}</p><p className="text-sm text-muted">{n.body}</p><p className="mt-1 text-xs text-muted">{fmtDate(n.createdAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p></>;
          return <li key={n.id} className={cx('px-6 py-4', !n.readAt && 'bg-brand-light/40 dark:bg-white/5')}>{n.href ? <Link href={n.href}>{inner}</Link> : inner}</li>;
        })}</ul>
      )}
    </div>
  );
}
