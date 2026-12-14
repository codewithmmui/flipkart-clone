import type { MetadataRoute } from 'next';
import { serverApi } from '@/lib/server';
const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
export const revalidate = 3600;
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = await serverApi<{ products: { slug: string; updatedAt: string }[]; categories: { slug: string; updatedAt: string }[] }>('/seo/sitemap', 3600).catch(() => null);
  return [
    { url: `${SITE}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${SITE}/deals`, changeFrequency: 'daily', priority: 0.8 },
    ...(data?.categories ?? []).map((c) => ({ url: `${SITE}/c/${c.slug}`, lastModified: c.updatedAt, changeFrequency: 'daily' as const, priority: 0.7 })),
    ...(data?.products ?? []).map((p) => ({ url: `${SITE}/p/${p.slug}`, lastModified: p.updatedAt, changeFrequency: 'weekly' as const, priority: 0.6 })),
  ];
}
