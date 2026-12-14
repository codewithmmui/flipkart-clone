import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { serverApi } from '@/lib/server';
import type { Listing } from '@/lib/types';
import { ListingView } from '@/components/listing';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const toQuery = (sp: Record<string, string | string[] | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === 'string' && v) q.set(k, v.slice(0, 200));
  return q;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const cat = await serverApi<{ name: string }>(`/categories/${encodeURIComponent(slug)}`, 300).catch(() => null);
  if (!cat) return { title: 'Category not found' };
  return { title: `${cat.name} – Buy ${cat.name} Online at Best Prices`, description: `Shop ${cat.name} on Kartzy (demo store): compare prices, ratings and offers.`, alternates: { canonical: `/c/${slug}` } };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const q = toQuery(await searchParams);
  q.set('category', slug);
  const listing = await serverApi<Listing>(`/products?${q.toString()}`, 30);
  if (!listing) notFound();
  return <ListingView listing={listing} title={listing.category?.name ?? 'Products'} />;
}
