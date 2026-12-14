'use client';
import Link from 'next/link';
import { useState } from 'react';
import { cx } from '@/lib/format';
import type { Category } from '@/lib/types';
import { Img } from '@/components/ui';

export function CategoryBrowser({ categories }: { categories: Category[] }) {
  const [active, setActive] = useState(categories[0]?.slug);
  const cat = categories.find((c) => c.slug === active) ?? categories[0];
  return (
    <div className="card grid min-h-[70vh] grid-cols-[92px_1fr] overflow-hidden rounded-lg sm:grid-cols-[200px_1fr]">
      <ul className="border-r border-line bg-page/60">
        {categories.map((c) => (
          <li key={c.slug}>
            <button onClick={() => setActive(c.slug)} className={cx('flex w-full flex-col items-center gap-1 border-l-4 px-1 py-3 text-center text-[11px] sm:flex-row sm:gap-3 sm:px-3 sm:text-left sm:text-sm', c.slug === cat?.slug ? 'border-brand bg-surface font-semibold text-brand' : 'border-transparent')}>
              <span className="relative h-10 w-10 shrink-0"><Img src={c.imageUrl} alt="" sizes="40px" /></span>{c.name}
            </button>
          </li>
        ))}
      </ul>
      {cat && (
        <div className="p-3 sm:p-6">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-base font-semibold sm:text-lg">{cat.name}</h2><Link href={`/c/${cat.slug}`} className="text-sm font-medium text-brand">View all</Link></div>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {cat.children.map((s) => (
              <Link key={s.slug} href={`/c/${s.slug}`} className="flex flex-col items-center gap-2 rounded-lg p-2 text-center hover:bg-page">
                <span className="relative aspect-square w-full max-w-[90px] rounded-full bg-page"><Img src={s.imageUrl} alt="" sizes="90px" className="p-2" /></span>
                <span className="text-xs">{s.name}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
