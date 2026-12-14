import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { Suspense } from 'react';
import { BRAND } from '@kartzy/shared';
import { serverApi } from '@/lib/server';
import type { Category } from '@/lib/types';
import { Header } from '@/components/header';
import { BottomNav, Footer, Providers } from '@/components/chrome';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'Kartzy (demo) — Online Shopping for Mobiles, Electronics, Fashion & More', template: '%s | Kartzy (demo)' },
  description: 'Kartzy is an independent demonstration marketplace: browse mobiles, electronics, fashion, home, grocery and more with demo data. No real orders or payments.',
  applicationName: 'Kartzy',
  openGraph: { type: 'website', siteName: 'Kartzy (demo)', locale: 'en_IN' },
  twitter: { card: 'summary_large_image' },
  appleWebApp: { capable: true, title: 'Kartzy', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/icon-192.png' },
  other: { 'demo-disclaimer': BRAND.disclaimer },
};
export const viewport: Viewport = { themeColor: '#2874F0', width: 'device-width', initialScale: 1 };

async function chromeData() {
  const [cats, brands] = await Promise.all([
    serverApi<Category[]>('/categories', 300).catch(() => []),
    serverApi<{ name: string; slug: string; _count: { products: number } }[]>('/brands', 600).catch(() => []),
  ]);
  return { categories: cats ?? [], brands: (brands ?? []).filter((b) => b._count.products > 0).map((b) => ({ name: b.name, slug: b.slug })) };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { categories, brands } = await chromeData();
  return (
    <html lang="en-IN" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=JSON.parse(localStorage.getItem('kz-ui')||'{}').state;if(t&&t.theme==='dark')document.documentElement.classList.add('dark')}catch(e){}` }} />
      </head>
      <body className="min-h-screen">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:bg-surface focus:p-2">Skip to content</a>
        <Providers>
          <Suspense fallback={<div className="h-[136px] bg-surface" />}>
            <Header categories={categories} />
          </Suspense>
          <main id="main" className="min-h-[60vh]">{children}</main>
          <Footer brands={brands} />
          <BottomNav />
        </Providers>
      </body>
    </html>
  );
}
