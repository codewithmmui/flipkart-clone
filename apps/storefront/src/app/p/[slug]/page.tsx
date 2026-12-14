import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { serverApi } from '@/lib/server';
import type { ProductDetail } from '@/lib/types';
import { ProductView } from '@/components/pdp';

type Props = { params: Promise<{ slug: string }> };
const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
const get = (slug: string) => serverApi<ProductDetail>(`/products/${encodeURIComponent(slug)}`, 30);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await get((await params).slug).catch(() => null);
  if (!p) return { title: 'Product not found' };
  const description = `${p.title} for ₹${p.price.toLocaleString('en-IN')} on Kartzy (demo). ${p.highlights.slice(0, 3).join('. ')}`.slice(0, 160);
  return {
    title: p.title, description, alternates: { canonical: `/p/${p.slug}` },
    openGraph: { title: p.title, description, type: 'website', url: `${SITE}/p/${p.slug}`, images: p.images.slice(0, 1).map((i) => ({ url: i.url, alt: i.alt })) },
    twitter: { card: 'summary_large_image', title: p.title, description, images: p.images.slice(0, 1).map((i) => i.url) },
  };
}

export default async function ProductPage({ params }: Props) {
  const p = await get((await params).slug);
  if (!p) notFound();
  const inStock = p.variants.some((v) => v.available > 0);
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'Product', name: p.title, image: p.images.map((i) => i.url), description: p.description.slice(0, 500),
    sku: p.variants[0]?.sku, brand: { '@type': 'Brand', name: p.brand.name },
    ...(p.ratingCount ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.ratingAvg.toFixed(1), reviewCount: p.ratingCount } } : {}),
    offers: { '@type': 'Offer', url: `${SITE}/p/${p.slug}`, priceCurrency: 'INR', price: p.price, availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', seller: { '@type': 'Organization', name: `${p.seller.displayName} (demo)` } },
  };
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ name: 'Home', slug: '' }, ...p.breadcrumbs].map((b, i) => ({ '@type': 'ListItem', position: i + 1, name: b.name, item: `${SITE}${b.slug ? `/c/${b.slug}` : '/'}` })) };
  return (
    <>
      <ProductView p={p} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(crumbs).replace(/</g, '\\u003c') }} />
    </>
  );
}
