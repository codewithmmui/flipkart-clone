import type { Metadata } from 'next';
import { serverApi } from '@/lib/server';
import type { HomeSection, Listing } from '@/lib/types';
import { ProductTile, SectionCard } from '@/components/product';
import { Countdown } from '@/components/ui';

export const metadata: Metadata = { title: 'Deals of the Day & Top Offers' };
export const revalidate = 60;

export default async function Deals() {
  const [home, top] = await Promise.all([serverApi<{ sections: HomeSection[] }>('/home', 60), serverApi<Listing>('/products?sort=discount&discount=40&pageSize=24', 120)]);
  const flash = home?.sections.find((s) => s.kind === 'FLASH_SALE');
  return (
    <div className="container-site space-y-3 py-3">
      {flash?.products?.length ? (
        <SectionCard title={flash.title} right={flash.endsAt ? <span className="rounded-md bg-[#fff1f0] px-2 py-1 text-xs font-semibold text-[#d32f2f]">⏱ <Countdown endsAt={flash.endsAt} /></span> : null}>
          <div className="grid grid-cols-2 gap-px bg-line/60 sm:grid-cols-3 lg:grid-cols-6">{flash.products.map((p) => <ProductTile key={p.id} p={p} />)}</div>
        </SectionCard>
      ) : null}
      {top && <SectionCard title="Top offers · 40% off or more" viewAll="/search?sort=discount&discount=40"><div className="grid grid-cols-2 gap-px bg-line/60 sm:grid-cols-3 lg:grid-cols-6">{top.items.map((p) => <ProductTile key={p.id} p={p} />)}</div></SectionCard>}
    </div>
  );
}
