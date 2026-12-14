import { serverApi } from '@/lib/server';
import type { Banner, HomeSection } from '@/lib/types';
import { HeroCarousel } from '@/components/product';
import { HomeSectionView } from '@/components/home';

export const revalidate = 60;

export default async function Home() {
  const home = await serverApi<{ hero: Banner[]; sections: HomeSection[] }>('/home', 60).catch(() => null);
  if (!home) {
    return <div className="container-site py-10"><div className="card p-10 text-center">The store is starting up. Please refresh in a moment.</div></div>;
  }
  return (
    <div className="container-site space-y-3 py-3 sm:space-y-4 sm:py-4">
      <HeroCarousel banners={home.hero} />
      {home.sections.map((s) => <HomeSectionView key={s.id} s={s} />)}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        '@context': 'https://schema.org', '@type': 'WebSite', name: 'Kartzy (demo)', url: process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
        potentialAction: { '@type': 'SearchAction', target: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/search?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
      }) }} />
    </div>
  );
}
