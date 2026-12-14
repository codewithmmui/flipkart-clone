import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BRAND, PRICING } from '@kartzy/shared';

const DEMO = 'Kartzy is an independent demonstration project built to show a full-stack marketplace. It is not affiliated with, endorsed by or connected to any real retailer. No real products are sold, no real payments are processed and no deliveries are made.';
const PAGES: Record<string, { title: string; body: string[] }> = {
  about: { title: 'About Kartzy', body: [DEMO, 'The project demonstrates search, catalogue browsing, cart, checkout with a sandbox payment gateway, order tracking, a seller portal and an admin console.'] },
  contact: { title: 'Contact Us', body: ['This is a demo store, so there is no customer-care phone line or office.', 'Signed-in users can raise a support ticket from Account → Customer Support; admins can reply from the admin dashboard.'] },
  careers: { title: 'Careers', body: ['Kartzy is a demo project and is not hiring. Nothing on this page is a real job listing.'] },
  stories: { title: 'Kartzy Stories', body: ['Demo blog placeholder: stories about how the demo was built live in the repository docs folder.'] },
  press: { title: 'Press', body: ['There are no press releases. Kartzy is not a company.'] },
  corporate: { title: 'Corporate Information', body: [DEMO, 'There is no registered company, CIN, GSTIN or registered office. Any such identifiers shown in the app are clearly marked as demo values.'] },
  payments: { title: 'Payments', body: ['All payments are simulated. Prepaid methods (UPI, cards, net banking, wallets, EMI) open a sandbox gateway page that never asks for card numbers, CVV or UPI PINs.', 'When Razorpay test keys are configured, Razorpay Checkout runs in test mode instead. Payment signatures and webhooks are verified on the server.', `Cash on Delivery is simulated and carries no fee in this demo. Orders of ${'₹'}${PRICING.freeDeliveryThreshold} or more ship free; otherwise a ₹${PRICING.deliveryFee} delivery fee applies. A ₹${PRICING.platformFee} platform fee applies per order.`] },
  shipping: { title: 'Shipping', body: ['Delivery estimates depend on the product and your pincode. A shipping simulator advances orders through Packed → Shipped → Out for delivery → Delivered every few minutes in development.'] },
  'cancellation-returns': { title: 'Cancellation & Returns', body: ['Orders can be cancelled until they are shipped. Prepaid orders are refunded (simulated) to the original method.', 'Delivered items can be returned or replaced within the return window shown on the product page.'] },
  faq: { title: 'Frequently Asked Questions', body: ['Is this a real store? No — Kartzy is a demo.', 'Will I be charged? No. No real money moves.', 'Can I use my real account from another site? No. Never enter credentials from other websites here.'] },
  terms: { title: 'Terms of Use', body: [DEMO, 'By using the demo you agree not to enter real payment details or credentials from other services, and accept that all data may be reset at any time.'] },
  security: { title: 'Security', body: ['Passwords are hashed with bcrypt. Sessions use HTTP-only cookies with refresh-token rotation and reuse detection. APIs are rate limited and validate all input.', 'Report security issues through the project repository.'] },
  privacy: { title: 'Privacy Policy', body: ['The demo stores only what you enter (name, email/phone, addresses, orders). It does not sell or share data. Emails are written to a local outbox folder and never sent.', 'You can delete your account from Account → Settings.'] },
  sitemap: { title: 'Sitemap', body: ['A machine-readable sitemap is available at /sitemap.xml.'] },
  grievance: { title: 'Grievance Redressal', body: ['As a demo project there is no grievance officer. Please open an issue in the project repository or a support ticket in the app.'] },
  advertise: { title: 'Advertise', body: ['Sponsored product labels in the demo are illustrative only. There is no advertising programme.'] },
  social: { title: 'Social', body: ['Kartzy has no social media accounts. Social icons in the footer are placeholders for the demo.'] },
};

export function generateStaticParams() { return Object.keys(PAGES).map((slug) => ({ slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = PAGES[(await params).slug]; return { title: p?.title ?? 'Help' };
}
export default async function StaticPage({ params }: { params: Promise<{ slug: string }> }) {
  const p = PAGES[(await params).slug];
  if (!p) notFound();
  return (
    <div className="container-site grid gap-4 py-4 lg:grid-cols-[240px_1fr]">
      <nav className="card hidden self-start rounded-sm py-2 lg:block" aria-label="Help topics">
        {Object.entries(PAGES).map(([k, v]) => <Link key={k} href={`/pages/${k}`} className="block px-5 py-2 text-sm hover:bg-page hover:text-brand">{v.title}</Link>)}
      </nav>
      <article className="card rounded-sm p-6 sm:p-10">
        <h1 className="text-2xl font-medium">{p.title}</h1>
        <div className="mt-4 space-y-3 text-sm leading-relaxed">{p.body.map((b, i) => <p key={i}>{b}</p>)}</div>
        <p className="mt-8 rounded-sm bg-kyellow/30 p-3 text-xs">{BRAND.disclaimer}</p>
      </article>
    </div>
  );
}
