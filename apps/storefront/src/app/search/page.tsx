import type { Metadata } from 'next';
import Link from 'next/link';
import { serverApi } from '@/lib/server';
import type { Listing, ProductCard } from '@/lib/types';
import { ListingView } from '@/components/listing';
import { SectionCard, Carousel, ProductTile } from '@/components/product';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q } = await searchParams;
  return { title: typeof q === 'string' && q ? `${q} – Search` : 'Search', robots: { index: false, follow: true } };
}

export default async function SearchPage({ searchParams }: Props) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === 'string' && v) q.set(k, v.slice(0, 200));
  const listing = await serverApi<Listing>(`/products?${q.toString()}`, 0);
  if (!listing) return null;
  const query = typeof sp.q === 'string' ? sp.q : '';
  if (listing.total === 0 && query) {
    const recs = await serverApi<Listing>('/products?sort=popularity&pageSize=12', 120);
    return (
      <div className="container-site space-y-3 py-3">
        <div className="card flex flex-col items-center rounded-lg px-6 py-12 text-center">
          <svg viewBox="0 0 120 90" className="h-32" aria-hidden><rect x="10" y="10" width="80" height="60" rx="6" fill="#e7f0ff" /><circle cx="78" cy="58" r="18" fill="none" stroke="#2874f0" strokeWidth="6" /><path d="m91 71 16 14" stroke="#2874f0" strokeWidth="8" strokeLinecap="round" /></svg>
          <h1 className="mt-4 text-xl font-medium">Sorry, no results found for &ldquo;{query}&rdquo;</h1>
          <p className="mt-2 text-sm text-muted">Please check the spelling or try searching for something else.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2 text-sm">{['iphone', 'shoes', 'watch', 'laptop', 'sofa', 'perfume'].map((s) => <Link key={s} href={`/search?q=${s}`} className="rounded-full border border-line px-3 py-1 hover:border-brand hover:text-brand">{s}</Link>)}</div>
        </div>
        {recs && recs.items.length > 0 && (
          <SectionCard title="Popular on Kartzy" viewAll="/search?sort=popularity">
            <div className="px-2 pb-3"><Carousel>{recs.items.map((p: ProductCard) => <ProductTile key={p.id} p={p} />)}</Carousel></div>
          </SectionCard>
        )}
      </div>
    );
  }
  return <ListingView listing={listing} title={query ? `Showing results for "${query}"` : 'All products'} />;
}
