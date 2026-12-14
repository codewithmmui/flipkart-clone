import Link from 'next/link';
import type { Metadata } from 'next';
import { serverApi } from '@/lib/server';
import type { Category } from '@/lib/types';
import { CategoryBrowser } from './browser';

export const metadata: Metadata = { title: 'All Categories' };
export const revalidate = 300;

export default async function Categories() {
  const cats = (await serverApi<Category[]>('/categories', 300)) ?? [];
  return (
    <div className="container-site py-3">
      <h1 className="sr-only">All categories</h1>
      <CategoryBrowser categories={cats} />
      <p className="mt-3 text-center text-xs text-muted"><Link href="/" className="link">Back to home</Link></p>
    </div>
  );
}
