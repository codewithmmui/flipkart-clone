/* eslint-disable no-console */
/**
 * Kartzy demo seed. Idempotent: wipes demo tables and recreates everything.
 * Run with `npm run db:seed` from the repo root. All data is synthetic.
 */
import { PrismaClient, Prisma, OrderStatus, PaymentMethod } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes, randomUUID } from 'crypto';
import { chownSync, readFileSync, statSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { CATEGORY_TREE, mapSubcategory, HOUSE_BRAND_BY_SUB, PALETTES, INDIAN_NAMES, CITIES, PINCODES } from './catalog';

const prisma = new PrismaClient();

// ── deterministic randomness so every seed produces the same catalogue ──
let _s = 20261214;
const rand = () => { _s |= 0; _s = (_s + 0x6d2b79f5) | 0; let t = Math.imul(_s ^ (_s >>> 15), 1 | _s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ri = (a: number, b: number) => Math.floor(rand() * (b - a + 1)) + a;
const pick = <T,>(a: T[]): T => a[Math.floor(rand() * a.length)];
const shuffle = <T,>(a: T[]): T[] => { const c = [...a]; for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c; };
const id = () => randomUUID().replace(/-/g, '').slice(0, 24);
const slugify = (x: string) => x.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);
const ends9 = (x: number) => (x < 100 ? Math.max(19, Math.round(x / 5) * 5 - 1) : Math.round(x / 10) * 10 - 1);
const DAY = 86_400_000;

interface Src {
  id: number; title: string; description: string; category: string; price: number; discountPercentage: number;
  rating: number; stock: number; brand?: string; warrantyInformation?: string; returnPolicy?: string;
  dimensions?: { width: number; height: number; depth: number }; weight?: number; images: string[]; thumbnail: string;
  reviews?: Array<{ rating: number; comment: string }>; tags?: string[];
}

interface Listing {
  id: string; slug: string; title: string; description: string; highlights: string[]; subSlug: string; brand: string;
  sellerIdx: number; images: string[]; attributes: Record<string, unknown>; warranty: string; returnDays: number;
  variants: Array<{ name: string; color?: string; colorHex?: string; size?: string; ram?: string; storage?: string; price: number; mrp: number }>;
  specs: Array<[string, string, string]>; baseRating: number; codAvailable: boolean; deliveryDays: number; isAssured: boolean;
}

function discountFor(sub: string, srcDisc: number): number {
  if (['four-wheelers', 'motorcycles', 'scooters'].includes(sub)) return ri(2, 8);
  if (['mens-watches', 'womens-watches'].includes(sub)) return ri(5, 22);
  if (['smartphones', 'tablets', 'laptops'].includes(sub)) return ri(8, 35);
  if (/wear|footwear|sunglasses|jewellery|handbags|kids-clothing/.test(sub)) return ri(35, 80);
  if (['fruits-vegetables', 'dairy-eggs', 'meat-seafood', 'staples'].includes(sub)) return ri(3, 25);
  return Math.min(75, Math.round(srcDisc * 1.6) + ri(8, 30));
}

function priced(usd: number, disc: number) {
  const price = ends9(usd * 83);
  const mrp = Math.max(price + 1, ends9(price / (1 - disc / 100)));
  return { price, mrp };
}

function buildListings(src: Src[], books: string[]): Listing[] {
  const out: Listing[] = [];
  let sellerCursor = 0;
  const nextSeller = () => (sellerCursor++ % 20);

  for (const p of src) {
    const sub = mapSubcategory(p.category, p.title);
    const brand = p.brand || HOUSE_BRAND_BY_SUB[sub] || 'Kartzy Basics';
    const disc = discountFor(sub, p.discountPercentage);
    const base = priced(p.price, disc);
    const dims = p.dimensions ? `${p.dimensions.width} x ${p.dimensions.height} x ${p.dimensions.depth} cm` : 'Standard';
    const sellerIdx = nextSeller();
    const warranty = p.warrantyInformation && !/no warranty/i.test(p.warrantyInformation) ? p.warrantyInformation.replace(/^\w/, (c) => c.toUpperCase()) + ' manufacturer warranty' : 'No warranty';
    const returnDays = /no return/i.test(p.returnPolicy || '') ? 0 : /30/.test(p.returnPolicy || '') ? 30 : /90/.test(p.returnPolicy || '') ? 10 : 7;
    const commonSpecs: Array<[string, string, string]> = [
      ['General', 'Brand', brand], ['General', 'Model Name', p.title], ['General', 'Dimensions', dims],
      ['General', 'Weight', `${p.weight ?? 1} kg`], ['Warranty', 'Warranty Summary', warranty],
    ];
    const assured = rand() < 0.55;
    const deliveryDays = ['four-wheelers', 'motorcycles', 'scooters'].includes(sub) ? 12 : sub.includes('furniture') || ['beds', 'sofas', 'tables', 'office-chairs'].includes(sub) ? 7 : ri(2, 5);

    const push = (l: Omit<Listing, 'id' | 'slug' | 'subSlug' | 'brand' | 'sellerIdx' | 'warranty' | 'returnDays' | 'baseRating' | 'deliveryDays' | 'isAssured'> & { title: string }) => {
      const lid = id();
      out.push({ ...l, id: lid, slug: `${slugify(l.title)}-${lid.slice(0, 6)}`, subSlug: sub, brand, sellerIdx, warranty, returnDays, baseRating: p.rating, deliveryDays, isAssured: assured });
    };
    const rotate = (k: number) => (p.images.length > 1 ? [...p.images.slice(k % p.images.length), ...p.images.slice(0, k % p.images.length)] : p.images);
    const desc = p.description;
    const group = `g-${p.id}`;

    if (sub === 'smartphones' || sub === 'tablets') {
      const colors = shuffle(PALETTES.phone).slice(0, sub === 'tablets' ? 2 : 3);
      const configs = base.price > 60000
        ? [['8 GB', '128 GB', 0], ['8 GB', '256 GB', 0.12], ['12 GB', '512 GB', 0.3]]
        : base.price > 25000 ? [['6 GB', '128 GB', 0], ['8 GB', '128 GB', 0.08], ['8 GB', '256 GB', 0.16]] : [['4 GB', '64 GB', 0], ['6 GB', '128 GB', 0.12]];
      const screen = sub === 'tablets' ? pick(['8.3 inch', '10.9 inch', '12.4 inch']) : pick(['6.1 inch', '6.4 inch', '6.6 inch', '6.7 inch']);
      colors.forEach(([color, hex], k) => {
        const variants = configs.map(([ram, storage, up]) => {
          const pr = ends9(base.price * (1 + (up as number)));
          return { name: `${ram} RAM · ${storage}`, color, colorHex: hex, ram: ram as string, storage: storage as string, price: pr, mrp: Math.max(pr + 1, ends9(pr / (1 - disc / 100))) };
        });
        const camera = pick(['50MP + 8MP + 2MP', '48MP + 12MP', '64MP + 8MP + 2MP', '108MP + 12MP + 5MP', '12MP + 12MP']);
        const battery = pick(['4500 mAh', '5000 mAh', '6000 mAh', '3240 mAh', '4352 mAh']);
        const cpu = pick(['Octa Core 2.4 GHz', 'Hexa Core 3.1 GHz', 'Octa Core 3.2 GHz', 'Octa Core 2.0 GHz']);
        push({
          title: `${p.title} (${color}, ${configs[0][1]})`, description: desc, images: rotate(k),
          highlights: [`${configs[0][0]} RAM | ${configs[0][1]} ROM`, `${screen} Full HD+ Display`, `${camera} Rear Camera`, `${battery} Battery`, `${cpu} Processor`],
          attributes: { group, color, colorHex: hex, ram: configs.map((c) => c[0]), storage: configs.map((c) => c[1]), screenSize: screen },
          variants, codAvailable: true,
          specs: [...commonSpecs, ['General', 'Color', color], ['Display Features', 'Display Size', screen], ['Display Features', 'Resolution Type', 'Full HD+'],
            ['Os & Processor Features', 'Processor Type', cpu], ['Memory & Storage Features', 'RAM', configs.map((c) => c[0]).join(' / ')],
            ['Memory & Storage Features', 'Internal Storage', configs.map((c) => c[1]).join(' / ')], ['Camera Features', 'Primary Camera', camera],
            ['Battery & Power Features', 'Battery Capacity', battery], ['Connectivity Features', 'Network Type', '5G, 4G VoLTE']],
        });
      });
    } else if (sub === 'laptops') {
      const configs: Array<[string, string, number]> = [['8 GB', '512 GB SSD', 0], ['16 GB', '1 TB SSD', 0.18]];
      configs.forEach(([ram, storage, up], k) => {
        const pr = ends9(base.price * (1 + up));
        const screen = pick(['13.3 inch', '14 inch', '15.6 inch']);
        push({
          title: `${p.title} (${ram}/${storage}/Windows 11 Home)`.replace('Apple MacBook Pro 14 Inch Space Grey (' + ram + '/' + storage + '/Windows 11 Home)', `Apple MacBook Pro 14 Inch Space Grey (${ram}/${storage}/macOS)`),
          description: desc, images: rotate(k),
          highlights: [`${ram} RAM`, storage, `${screen} Display`, 'Thin and Light Laptop', '1 Year Onsite Warranty'],
          attributes: { group, ram: [ram], storage: [storage], screenSize: screen, color: 'Grey', colorHex: '#6b6e72' },
          variants: [{ name: `${ram} / ${storage}`, ram, storage, color: 'Grey', price: pr, mrp: Math.max(pr + 1, ends9(pr / (1 - disc / 100))) }],
          codAvailable: false,
          specs: [...commonSpecs, ['Processor And Memory Features', 'RAM', ram], ['Processor And Memory Features', 'SSD Capacity', storage], ['Display And Audio Features', 'Screen Size', screen], ['Operating System', 'Operating System', /apple/i.test(p.title) ? 'macOS' : 'Windows 11 Home']],
        });
      });
    } else if (/top-wear|western-wear|kids-clothing|footwear/.test(sub)) {
      const sizes = /footwear/.test(sub) ? ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10'] : sub === 'kids-clothing' ? ['2-3 Y', '4-5 Y', '6-7 Y', '8-9 Y'] : ['S', 'M', 'L', 'XL', 'XXL'];
      shuffle(PALETTES.fashion).slice(0, 3).forEach(([color, hex], k) => {
        const pr = ends9(base.price * (1 + k * 0.04));
        const mrp = Math.max(pr + 1, ends9(pr / (1 - disc / 100)));
        const fit = pick(['Regular Fit', 'Slim Fit', 'Relaxed Fit']);
        push({
          title: `${brand} ${p.title} (${color})`.replace(`${brand} ${brand} `, `${brand} `), description: desc, images: rotate(k),
          highlights: /footwear/.test(sub) ? ['Outer material: Synthetic leather', 'Lightweight cushioned sole', `Colour: ${color}`, 'Easy returns'] : [fit, `Colour: ${color}`, 'Fabric: Cotton blend', 'Machine wash'],
          attributes: { group, color, colorHex: hex, size: sizes },
          variants: sizes.map((sz) => ({ name: sz, size: sz, color, colorHex: hex, price: pr, mrp })), codAvailable: true,
          specs: [...commonSpecs, ['General', 'Color', color], ['General', 'Size Options', sizes.join(', ')], ['General', 'Fit', fit], ['Care', 'Wash Care', 'Machine wash cold']],
        });
      });
    } else if (['sunglasses', 'jewellery', 'handbags', 'travel-bags', 'mobile-accessories', 'headphones', 'smart-speakers', 'smart-wearables', 'makeup', 'skin-body-care', 'fragrances', 'motorcycles', 'scooters', 'home-decor', 'sports-fitness'].includes(sub) || ['cricket', 'ball-sports', 'racket-sports', 'baseball-golf', 'mens-watches', 'womens-watches', 'beds', 'sofas', 'tables', 'office-chairs', 'bathroom-furniture', 'outdoor-furniture', 'kitchen-tools', 'cookware', 'dining-serveware', 'mixers-blenders', 'microwave-ovens', 'induction-cooktops', 'school-essentials', 'camera-accessories', 'travel-accessories'].includes(sub)) {
      const pal = ['beds', 'sofas', 'tables', 'office-chairs', 'bathroom-furniture', 'outdoor-furniture'].includes(sub) ? PALETTES.wood : PALETTES.generic;
      const n = ['makeup', 'skin-body-care', 'fragrances', 'cricket', 'ball-sports', 'racket-sports', 'baseball-golf'].includes(sub) ? 3 : 2;
      shuffle(pal).slice(0, n).forEach(([color, hex], k) => {
        const isBeauty = ['makeup', 'skin-body-care', 'fragrances'].includes(sub);
        const label = isBeauty ? (sub === 'fragrances' ? ['50 ml', '100 ml', '30 ml'][k] : ['Pack of 1', 'Pack of 2', 'Combo Pack'][k]) : color;
        const mult = isBeauty ? [1, 1.8, 2.5][k] : 1 + k * 0.05;
        const pr = ends9(base.price * mult);
        const mrp = Math.max(pr + 1, ends9(pr / (1 - disc / 100)));
        push({
          title: `${brand} ${p.title} (${label})`.replace(`${brand} ${brand} `, `${brand} `), description: desc, images: rotate(k),
          highlights: [isBeauty ? `Quantity: ${label}` : `Colour: ${color}`, ...(p.tags || []).slice(0, 2).map((t) => `Ideal for ${t.replace(/-/g, ' ')}`), warranty, returnDays ? `${returnDays} days return policy` : 'Non-returnable'],
          attributes: isBeauty ? { group, pack: label } : { group, color, colorHex: hex },
          variants: [{ name: label, color: isBeauty ? undefined : color, colorHex: isBeauty ? undefined : hex, price: pr, mrp }],
          codAvailable: !['motorcycles', 'scooters'].includes(sub),
          specs: [...commonSpecs, ['General', isBeauty ? 'Quantity' : 'Color', label]],
        });
      });
    } else if (sub === 'four-wheelers') {
      push({
        title: `${brand} ${p.title} (Ex-showroom booking)`.replace(`${brand} ${brand} `, `${brand} `), description: desc + ' Demo listing: the price shown is a simulated ex-showroom amount.', images: p.images,
        highlights: ['Petrol, Automatic', '5 Seater', 'Simulated test-drive booking', 'Ex-showroom price'],
        attributes: { group, color: 'Silver', colorHex: '#c0c0c0' },
        variants: [{ name: 'Standard', color: 'Silver', price: base.price, mrp: base.mrp }], codAvailable: false,
        specs: [...commonSpecs, ['Engine', 'Fuel Type', 'Petrol'], ['Engine', 'Transmission', 'Automatic']],
      });
    } else {
      // groceries, food & health, baby care — pack sizes as separate listings
      const packs = /meat|fish|beef|chicken/i.test(p.title) ? ['500 g', '1 kg'] : /oil|milk|juice|water|soft drink/i.test(p.title) ? ['500 ml', '1 L', '2 L'] : /egg/i.test(p.title) ? ['6 pcs', '12 pcs', '30 pcs'] : ['250 g', '500 g', '1 kg'];
      packs.forEach((pack, k) => {
        const pr = ends9(Math.max(0.6, p.price) * 83 * [1, 1.85, 3.4][k] * 0.6 + 20);
        const mrp = Math.max(pr + 1, ends9(pr / (1 - disc / 100)));
        push({
          title: `${brand} ${p.title} ${pack}`, description: desc, images: rotate(k),
          highlights: [`Pack size: ${pack}`, 'Sourced from trusted demo partners', 'Best before 6 months from packaging', 'Store in a cool, dry place'],
          attributes: { group, pack },
          variants: [{ name: pack, price: pr, mrp }], codAvailable: true,
          specs: [...commonSpecs, ['General', 'Quantity', pack], ['General', 'Food Preference', /beef|chicken|fish|egg/i.test(p.title) ? 'Non-Veg' : 'Veg']],
        });
      });
    }
  }

  // Books (covers from the Open Library Covers API)
  for (const line of books) {
    const [isbn, title, author, genre] = line.split('|');
    const sub = { Fiction: 'fiction', 'Self-Help': 'self-help', 'Business & Finance': 'business-finance', Technology: 'technology-books', "Children's Books": 'childrens-books' }[genre]!;
    const pb = ends9(genre === 'Technology' ? ri(650, 2400) : ri(199, 699));
    const disc = ri(10, 45);
    const mrp = ends9(pb / (1 - disc / 100));
    const hb = ends9(pb * 1.7);
    const lid = id();
    const pub = pick(['Penguin Random House', 'HarperCollins', 'Pan Macmillan', 'Pearson', "O'Reilly", 'Scholastic', 'Bloomsbury']);
    out.push({
      id: lid, slug: `${slugify(title)}-${lid.slice(0, 6)}`, title: `${title} (English, Paperback, ${author})`, subSlug: sub, brand: pub,
      description: `${title} by ${author}. A widely read ${genre.toLowerCase()} title, listed here as demo inventory with a cover image from the Open Library Covers API.`,
      highlights: ['Language: English', 'Binding: Paperback', `Publisher: ${pub}`, `ISBN: ${isbn}`, `Author: ${author}`],
      sellerIdx: nextSeller(), images: [`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`],
      attributes: { group: `b-${isbn}`, format: ['Paperback', 'Hardcover'], author },
      variants: [{ name: 'Paperback', price: pb, mrp }, { name: 'Hardcover', price: hb, mrp: ends9(hb / (1 - disc / 100)) }],
      specs: [['Book Details', 'Author', author], ['Book Details', 'Publisher', pub], ['Book Details', 'ISBN', isbn], ['Book Details', 'Genre', genre], ['Book Details', 'Language', 'English']],
      warranty: 'No warranty', returnDays: 7, baseRating: 3.9 + rand() * 1, codAvailable: true, deliveryDays: ri(2, 5), isAssured: rand() < 0.6,
    });
  }
  return out;
}

const REVIEW_TEXT: Record<number, Array<[string, string]>> = {
  5: [['Must buy!', 'Excellent quality for the price. Delivery was quick and the packaging was neat.'], ['Classy product', 'Looks premium and works exactly as described. Very happy with this purchase.'], ['Worth every penny', 'Using it for two weeks now and it has been flawless. Highly recommended.'], ['Simply awesome', 'Better than I expected. Would definitely buy again from this seller.'], ['Terrific purchase', 'Value for money product. The finish and build quality are great.']],
  4: [['Very Good', 'Good product overall. A couple of small things could be better but happy with it.'], ['Pretty good', 'Does the job well. Delivery took a day longer than shown.'], ['Wonderful', 'Nice product and decent quality at this price point.'], ['Value-for-money', 'Satisfied with the purchase. Packaging could be improved.']],
  3: [['Fair', 'Average product. It is okay for the price but nothing special.'], ['Decent product', 'Works, but the quality is not as good as the photos suggest.'], ['Nice', 'Okay-ish. Expected a little more.']],
  2: [['Not good', 'Quality is below expectations. Thinking of returning it.'], ['Slightly disappointed', 'Not as described in a few ways. Customer support was helpful though.']],
  1: [['Terrible product', 'Did not work as expected. Requested a return.'], ['Not recommended at all', 'Poor quality. Would not buy again.']],
};

const QA: Record<string, Array<[string, string]>> = {
  default: [['Is this product original?', 'Yes, every listing on this demo marketplace is shown as sold by a verified demo seller.'], ['What is the return policy?', 'The return window is shown on the product page under Seller information.'], ['Is cash on delivery available?', 'COD availability depends on your PIN code. Use the delivery checker on this page.']],
  smartphones: [['Does it support 5G?', 'Yes, it supports 5G networks in India.'], ['Is the charger included in the box?', 'A USB Type-C cable is included; the adapter is sold separately in this demo listing.'], ['Does it have a memory card slot?', 'No, storage is not expandable.']],
};

async function main() {
  const t0 = Date.now();
  const root = join(__dirname, '..', '..', '..');
  const src: Src[] = JSON.parse(readFileSync(join(__dirname, 'source-products.json'), 'utf8')).products;
  const books = readFileSync(join(__dirname, 'books.txt'), 'utf8').trim().split('\n');

  console.log('Clearing existing demo data…');
  await prisma.$transaction([
    prisma.auditLog.deleteMany(), prisma.idempotencyKey.deleteMany(), prisma.couponRedemption.deleteMany(), prisma.payment.deleteMany(),
    prisma.refund.deleteMany(), prisma.shipment.deleteMany(), prisma.orderEvent.deleteMany(), prisma.orderItem.deleteMany(),
    prisma.supportTicket.deleteMany(), prisma.order.deleteMany(), prisma.cartItem.deleteMany(), prisma.cart.deleteMany(),
    prisma.wishlistItem.deleteMany(), prisma.wishlist.deleteMany(), prisma.reviewVote.deleteMany(), prisma.reviewImage.deleteMany(),
    prisma.review.deleteMany(), prisma.flashSaleItem.deleteMany(), prisma.flashSale.deleteMany(), prisma.stockAlert.deleteMany(),
    prisma.recentlyViewed.deleteMany(), prisma.searchHistory.deleteMany(), prisma.notification.deleteMany(), prisma.offer.deleteMany(),
    prisma.productQuestion.deleteMany(), prisma.inventory.deleteMany(), prisma.productVariant.deleteMany(), prisma.productImage.deleteMany(),
    prisma.productSpecification.deleteMany(), prisma.product.deleteMany(), prisma.settlement.deleteMany(), prisma.seller.deleteMany(),
    prisma.category.updateMany({ data: { parentId: null } }), prisma.category.deleteMany(), prisma.brand.deleteMany(),
    prisma.banner.deleteMany(), prisma.homeSection.deleteMany(), prisma.coupon.deleteMany(), prisma.giftCard.deleteMany(),
    prisma.address.deleteMany(), prisma.session.deleteMany(), prisma.verificationToken.deleteMany(), prisma.user.deleteMany(),
    prisma.role.deleteMany(), prisma.setting.deleteMany(), prisma.serviceablePincode.deleteMany(),
  ]);

  // ── Roles & accounts ──
  const roles = await Promise.all(['CUSTOMER', 'SELLER', 'ADMIN'].map((name) => prisma.role.create({ data: { name, description: `${name.toLowerCase()} role` } })));
  const roleId = Object.fromEntries(roles.map((r) => [r.name, r.id]));
  const demoPassword = process.env.SEED_DEMO_PASSWORD || `Demo-${randomBytes(6).toString('base64url')}9!`;
  const hash = await bcrypt.hash(demoPassword, 10);
  const now = new Date();

  const admin = await prisma.user.create({ data: { name: 'Demo Admin', email: 'admin@kartzy.demo', phone: '9000000001', passwordHash: hash, roleId: roleId.ADMIN, emailVerifiedAt: now } });
  const customer = await prisma.user.create({
    data: {
      name: 'Demo Customer', email: 'customer@kartzy.demo', phone: '9000000003', passwordHash: hash, roleId: roleId.CUSTOMER, emailVerifiedAt: now, phoneVerifiedAt: now, rewardPoints: 1250,
      addresses: { create: [
        { name: 'Demo Customer', phone: '9000000003', pincode: '560034', locality: 'Koramangala', line1: '42, 5th Cross, 1st Block', city: 'Bengaluru', state: 'Karnataka', type: 'HOME', isDefault: true },
        { name: 'Demo Customer', phone: '9000000003', pincode: '500081', locality: 'HITEC City', line1: 'Tower B, Floor 7, Demo Tech Park', city: 'Hyderabad', state: 'Telangana', type: 'WORK' },
      ] },
      wishlist: { create: {} },
    },
    include: { addresses: true },
  });

  const sellerNames = ['RetailNet Demo', 'SuperComNet', 'TrueValue Traders', 'Omni Bazaar', 'Lakshmi Electronics', 'Urban Threads Co', 'Shree Ganesh Stores', 'BharatMart Demo', 'Coastal Kitchenware', 'Himalaya Sports Hub', 'Deccan Furnishings', 'Metro Mobiles', 'Saffron Fashion House', 'BookNook India', 'GreenBasket Grocers', 'AutoNation Demo', 'Royal Timepieces', 'Glow & Co', 'Wanderlust Travel Gear', 'Kartzy Fulfilment'];
  const sellers = [];
  for (let i = 0; i < 20; i++) {
    const city = CITIES[i % CITIES.length];
    const pin = PINCODES.find((p) => p[1] === city)?.[0] ?? '560001';
    const u = await prisma.user.create({ data: { name: `${sellerNames[i]} Owner`, email: `seller${i + 1}@kartzy.demo`, phone: `90000101${String(i).padStart(2, '0')}`, passwordHash: hash, roleId: roleId.SELLER, emailVerifiedAt: now } });
    sellers.push(await prisma.seller.create({ data: {
      userId: u.id, displayName: sellerNames[i], businessName: `${sellerNames[i]} Pvt Ltd (demo)`,
      gstin: `29DEMO${String(1000 + i)}${'ABCDEFGHIJKLMNOPQRST'[i]}1Z${i % 10}`, pan: `DEMOP${1000 + i}X`,
      pickupAddress: `Unit ${i + 3}, Demo Industrial Estate, ${city}`, pickupPincode: pin,
      status: i === 19 ? 'PENDING' : 'VERIFIED', rating: Math.round((3.8 + rand() * 1.1) * 10) / 10, commissionRate: new Prisma.Decimal(pick([0.05, 0.08, 0.1, 0.12])),
    } }));
  }
  // synthetic shoppers used for historical orders/analytics (no password: cannot log in)
  const shoppers = [];
  for (let i = 0; i < 40; i++) {
    const n = INDIAN_NAMES[i % INDIAN_NAMES.length];
    const city = pick(PINCODES);
    shoppers.push(await prisma.user.create({ data: {
      name: n, email: `shopper${i + 1}@example.test`, roleId: roleId.CUSTOMER, createdAt: new Date(Date.now() - ri(5, 200) * DAY),
      addresses: { create: [{ name: n, phone: `98${ri(10000000, 99999999)}`, pincode: city[0], locality: 'Main Road', line1: `${ri(1, 300)}, Demo Street`, city: city[1], state: city[2], isDefault: true }] },
    }, include: { addresses: true } }));
  }

  // ── Categories ──
  const subId: Record<string, number> = {};
  const topId: Record<string, number> = {};
  for (const [i, top] of CATEGORY_TREE.entries()) {
    const c = await prisma.category.create({ data: { name: top.name, slug: top.slug, position: i, filters: top.filters } });
    topId[top.slug] = c.id;
    for (const [j, sub] of top.subs.entries()) {
      const sc = await prisma.category.create({ data: { name: sub.name, slug: sub.slug, parentId: c.id, position: j, filters: top.filters } });
      subId[sub.slug] = sc.id;
    }
  }

  // ── Listings ──
  const listings = buildListings(src, books);
  const brandNames = [...new Set(listings.map((l) => l.brand))];
  const featured = new Set(['Apple', 'Samsung', 'Nike', 'Puma', 'Dell', 'Lenovo', 'Asus', 'Oppo', 'Vivo', 'Realme', 'Calvin Klein', 'Gucci']);
  await prisma.brand.createMany({ data: brandNames.map((name) => ({ name, slug: slugify(name), isFeatured: featured.has(name) })) });
  const brandRows = await prisma.brand.findMany();
  const brandId = Object.fromEntries(brandRows.map((b) => [b.name, b.id]));

  // category images: first listing image per subcategory/top
  const firstImg: Record<string, string> = {};
  for (const l of listings) if (!firstImg[l.subSlug]) firstImg[l.subSlug] = l.images[0];
  for (const top of CATEGORY_TREE) {
    await prisma.category.update({ where: { id: topId[top.slug] }, data: { imageUrl: firstImg[top.subs[0].slug] } });
    for (const sub of top.subs) await prisma.category.update({ where: { id: subId[sub.slug] }, data: { imageUrl: firstImg[sub.slug] ?? firstImg[top.subs[0].slug] } });
  }

  console.log(`Creating ${listings.length} product listings…`);
  const productRows: Prisma.ProductCreateManyInput[] = [];
  const imageRows: Prisma.ProductImageCreateManyInput[] = [];
  const variantRows: Prisma.ProductVariantCreateManyInput[] = [];
  const invRows: { variantId: string; quantity: number }[] = [];
  const specRows: Prisma.ProductSpecificationCreateManyInput[] = [];
  const qaRows: Prisma.ProductQuestionCreateManyInput[] = [];
  const reviewRows: Prisma.ReviewCreateManyInput[] = [];
  const reviewImgRows: Prisma.ReviewImageCreateManyInput[] = [];
  const rating: Record<string, { sum: number; n: number; text: number }> = {};
  let sku = 1;
  for (const [idx, l] of listings.entries()) {
    const def = l.variants[0];
    const createdAt = new Date(Date.now() - ri(1, 400) * DAY);
    productRows.push({
      id: l.id, slug: l.slug, title: l.title, description: l.description, highlights: l.highlights, categoryId: subId[l.subSlug], brandId: brandId[l.brand],
      sellerId: sellers[l.sellerIdx].id, mrp: def.mrp, price: def.price, discountPct: Math.round(((def.mrp - def.price) / def.mrp) * 100),
      popularity: ri(10, 5000), isAssured: l.isAssured, isSponsored: idx % 23 === 0, warranty: l.warranty, returnDays: l.returnDays,
      codAvailable: l.codAvailable, deliveryDays: l.deliveryDays, attributes: l.attributes as Prisma.InputJsonValue, createdAt,
      videoUrl: l.subSlug === 'smartphones' && idx % 2 === 0 ? 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4' : null,
    });
    l.images.forEach((url, i) => imageRows.push({ productId: l.id, url, alt: `${l.title} image ${i + 1}`, position: i }));
    l.variants.forEach((v, i) => {
      const vid = id();
      variantRows.push({ id: vid, productId: l.id, sku: `KZ-${String(sku++).padStart(6, '0')}`, name: v.name, color: v.color, colorHex: v.colorHex, size: v.size, ram: v.ram, storage: v.storage, mrp: v.mrp, price: v.price, imageUrl: l.images[0], isDefault: i === 0 });
      invRows.push({ variantId: vid, quantity: rand() < 0.04 ? 0 : ri(3, 150) });
    });
    l.specs.forEach(([group, name, value], i) => specRows.push({ productId: l.id, group, name, value, position: i }));
    (QA[l.subSlug] ?? QA.default).forEach(([q, a]) => qaRows.push({ productId: l.id, question: q, answer: a, helpful: ri(0, 80) }));

    // ratings: 8–70 per listing, ~25% with written text; skewed around the source rating
    const n = ri(8, 70);
    const target = Math.min(4.8, Math.max(3.2, l.baseRating + 0.6));
    rating[l.id] = { sum: 0, n: 0, text: 0 };
    for (let k = 0; k < n; k++) {
      const r = Math.max(1, Math.min(5, Math.round(target + (rand() - 0.45) * 2.6)));
      const withText = k < 2 || rand() < 0.22;
      const [title, body] = pick(REVIEW_TEXT[r]);
      const rid = id();
      reviewRows.push({
        id: rid, productId: l.id, authorName: pick(INDIAN_NAMES), rating: r, title: withText ? title : null, body: withText ? body : null,
        isCertified: rand() < 0.8, helpful: withText ? ri(0, 400) : 0, notHelpful: withText ? ri(0, 40) : 0,
        createdAt: new Date(Date.now() - ri(1, 380) * DAY),
      });
      if (withText && rand() < 0.15) reviewImgRows.push({ reviewId: rid, url: pick(l.images) });
      rating[l.id].sum += r; rating[l.id].n++; if (withText) rating[l.id].text++;
    }
  }
  for (let i = 0; i < productRows.length; i += 200) await prisma.product.createMany({ data: productRows.slice(i, i + 200) });
  await prisma.productImage.createMany({ data: imageRows });
  await prisma.productVariant.createMany({ data: variantRows });
  await prisma.inventory.createMany({ data: invRows });
  await prisma.productSpecification.createMany({ data: specRows });
  await prisma.productQuestion.createMany({ data: qaRows });
  for (let i = 0; i < reviewRows.length; i += 2000) await prisma.review.createMany({ data: reviewRows.slice(i, i + 2000) });
  await prisma.reviewImage.createMany({ data: reviewImgRows });
  for (const [pid, r] of Object.entries(rating)) {
    await prisma.product.update({ where: { id: pid }, data: { ratingAvg: Math.round((r.sum / r.n) * 10) / 10, ratingCount: r.n, reviewCount: r.text } });
  }

  // ── Offers, coupons, gift cards ──
  await prisma.offer.createMany({ data: [
    { kind: 'BANK', title: 'Bank Offer', description: '5% Unlimited Cashback on Kartzy Demo Bank Credit Card' },
    { kind: 'BANK', title: 'Bank Offer', description: '10% off up to ₹1,500 on Demo Bank Credit Card EMI transactions, min order ₹5,000' },
    { kind: 'BANK', title: 'Bank Offer', description: 'Flat ₹50 off on Sample UPI payments, min order ₹999' },
    { kind: 'SPECIAL', title: 'Special Price', description: 'Get extra discount (price inclusive of cashback/coupon)' },
    { kind: 'PARTNER', title: 'Partner Offer', description: 'Sign up for Kartzy Pay Later (demo) and get a ₹500 welcome gift card' },
    { kind: 'EMI', title: 'No Cost EMI', description: 'No cost EMI on select demo cards for orders above ₹10,000' },
  ] });
  const inDays = (d: number) => new Date(Date.now() + d * DAY);
  await prisma.coupon.createMany({ data: [
    { code: 'WELCOME100', description: 'Flat ₹100 off on your first order above ₹499', type: 'FLAT', value: 100, minOrder: 499, perUser: 1, endsAt: inDays(365) },
    { code: 'SAVE10', description: '10% off up to ₹500 on orders above ₹1,999', type: 'PERCENT', value: 10, maxDiscount: 500, minOrder: 1999, perUser: 3, endsAt: inDays(180) },
    { code: 'BIGDEAL', description: '15% off up to ₹2,000 on orders above ₹9,999', type: 'PERCENT', value: 15, maxDiscount: 2000, minOrder: 9999, perUser: 2, endsAt: inDays(90) },
    { code: 'FREESHIP', description: 'Flat ₹40 off — covers delivery on small orders', type: 'FLAT', value: 40, minOrder: 0, perUser: 5, endsAt: inDays(60) },
    { code: 'EXPIRED50', description: 'An expired coupon (for testing validation)', type: 'FLAT', value: 50, minOrder: 0, endsAt: new Date(Date.now() - DAY) },
  ] });
  const gcPin = String(ri(100000, 999999));
  await prisma.giftCard.create({ data: { code: 'KZGC-DEMO-0001', pinHash: await bcrypt.hash(gcPin, 10), balance: 1000, ownerId: customer.id, expiresAt: inDays(365) } });

  // ── Pincodes & settings ──
  await prisma.serviceablePincode.createMany({ data: PINCODES.map(([pincode, city, state, deliveryDays]) => ({ pincode, city, state, deliveryDays, codAvailable: deliveryDays < 9 })) });
  await prisma.setting.createMany({ data: [
    { key: 'store', value: { name: 'Kartzy', supportEmail: 'support@kartzy.demo', supportPhone: '1800-000-0000 (demo)', maintenance: false } },
    { key: 'fees', value: { freeDeliveryThreshold: 499, deliveryFee: 40, platformFee: 7 } },
  ] });

  // ── Merchandising: banners, flash sale, homepage sections ──
  const byCat = (slug: string, n = 1) => listings.filter((l) => l.subSlug === slug).slice(0, n);
  const img = (slug: string) => byCat(slug)[0]?.images[0] ?? listings[0].images[0];
  await prisma.banner.createMany({ data: [
    { title: 'Big Savings Days', subtitle: 'Up to 80% off on fashion & more', ctaLabel: 'Shop now', href: '/c/fashion', imageUrl: img('womens-western-wear'), bgColor: '#1d3c8f', textColor: '#ffffff', placement: 'HERO', position: 0 },
    { title: 'Smartphones from ₹9,999', subtitle: 'Extra ₹1,000 off on exchange', ctaLabel: 'Explore', href: '/c/smartphones', imageUrl: img('smartphones'), bgColor: '#0d1b2a', textColor: '#ffffff', placement: 'HERO', position: 1 },
    { title: 'Laptops for every desk', subtitle: 'No cost EMI from ₹4,999/month', ctaLabel: 'Buy now', href: '/c/laptops', imageUrl: img('laptops'), bgColor: '#f3e9dc', textColor: '#1b1b1b', placement: 'HERO', position: 2 },
    { title: 'Home makeover sale', subtitle: 'Furniture & décor from ₹499', ctaLabel: 'Shop now', href: '/c/furniture', imageUrl: img('sofas'), bgColor: '#7a3e1d', textColor: '#ffffff', placement: 'HERO', position: 3 },
    { title: 'Fresh groceries in 2 days', subtitle: 'Flat ₹100 off with WELCOME100', ctaLabel: 'Order now', href: '/c/grocery', imageUrl: img('fruits-vegetables'), bgColor: '#e8f5e9', textColor: '#1b5e20', placement: 'HERO', position: 4 },
    { title: 'Fragrance week', subtitle: 'Top brands · Min. 30% off', ctaLabel: 'Discover', href: '/c/fragrances', imageUrl: img('fragrances'), bgColor: '#2d1e2f', textColor: '#ffffff', placement: 'HERO', position: 5 },
    { title: 'Sports & Fitness', subtitle: 'Min. 40% off', href: '/c/sports-fitness', imageUrl: img('cricket'), bgColor: '#fff3e0', textColor: '#212121', placement: 'STRIP', position: 0 },
    { title: 'Watches', subtitle: 'From ₹1,499', href: '/c/mens-watches', imageUrl: img('mens-watches'), bgColor: '#e3f2fd', textColor: '#212121', placement: 'STRIP', position: 1 },
    { title: 'Books bestsellers', subtitle: 'Up to 45% off', href: '/c/books', imageUrl: img('self-help'), bgColor: '#fce4ec', textColor: '#212121', placement: 'STRIP', position: 2 },
  ] });

  const flashCandidates = shuffle(listings.filter((l) => !['four-wheelers', 'motorcycles', 'scooters'].includes(l.subSlug) && l.variants[0].price > 300)).slice(0, 12);
  await prisma.flashSale.create({ data: {
    title: 'Deals of the Day', startsAt: new Date(Date.now() - DAY), endsAt: inDays(3),
    items: { create: flashCandidates.map((l) => ({ productId: l.id, salePrice: ends9(l.variants[0].price * 0.85) })) },
  } });

  const sections: Array<Omit<Prisma.HomeSectionCreateManyInput, 'position'>> = [
    { title: 'Popular Picks', kind: 'PRODUCT_CAROUSEL', query: { sort: 'popularity', limit: 12 }, viewAll: '/search?sort=popularity' },
    { title: 'Deals of the Day', kind: 'FLASH_SALE', query: {}, viewAll: '/deals' },
    { title: 'Best Deals on Smartphones', kind: 'PRODUCT_CAROUSEL', query: { category: 'smartphones', sort: 'discount', limit: 12 }, viewAll: '/c/smartphones?sort=discount' },
    { title: 'Best of Electronics', kind: 'CATEGORY_GRID', query: { category: 'electronics', limit: 6 }, viewAll: '/c/electronics' },
    { title: 'Seasonal Offers', kind: 'BANNER_STRIP', query: { placement: 'STRIP' } },
    { title: 'Top Fashion Deals', kind: 'PRODUCT_CAROUSEL', query: { category: 'fashion', sort: 'discount', limit: 12 }, viewAll: '/c/fashion?sort=discount', bgColor: '#fff8e1' },
    { title: 'Home & Kitchen Essentials', kind: 'CATEGORY_GRID', query: { category: 'home', limit: 6 }, viewAll: '/c/home' },
    { title: 'Shop with Kartzy services', kind: 'SERVICES', query: {} },
    { title: 'Beauty & Personal Care', kind: 'PRODUCT_CAROUSEL', query: { category: 'beauty', sort: 'rating', limit: 12 }, viewAll: '/c/beauty' },
    { title: 'Furniture Collections', kind: 'CATEGORY_GRID', query: { category: 'furniture', limit: 6 }, viewAll: '/c/furniture' },
    { title: 'Recommended for You', kind: 'RECOMMENDED', query: { limit: 12 } },
    { title: 'Trending Products', kind: 'PRODUCT_CAROUSEL', query: { sort: 'newest', limit: 12 }, viewAll: '/search?sort=newest' },
    { title: 'Top Brands', kind: 'BRAND_ROW', query: { limit: 12 } },
    { title: 'Bestselling Books', kind: 'PRODUCT_CAROUSEL', query: { category: 'books', sort: 'rating', limit: 12 }, viewAll: '/c/books' },
    { title: 'Recently Viewed', kind: 'RECENTLY_VIEWED', query: { limit: 12 } },
  ];
  await prisma.homeSection.createMany({ data: sections.map((s, i) => ({ ...s, position: i })) });

  // ── Historical orders (for order history, seller analytics, admin charts) ──
  console.log('Creating historical orders…');
  const variantsByProduct = new Map<string, typeof variantRows>();
  for (const v of variantRows) { const a = variantsByProduct.get(v.productId) ?? []; a.push(v); variantsByProduct.set(v.productId, a); }
  const sellable = listings.filter((l) => l.variants[0].price < 200000);
  const statuses: OrderStatus[] = ['DELIVERED', 'DELIVERED', 'DELIVERED', 'DELIVERED', 'SHIPPED', 'PACKED', 'PROCESSING', 'PAYMENT_CONFIRMED', 'CANCELLED', 'RETURNED', 'OUT_FOR_DELIVERY'];
  const methods: PaymentMethod[] = ['UPI', 'UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'COD', 'NET_BANKING', 'WALLET'];
  let orderSeq = 10000;
  const makeOrder = async (user: { id: string; addresses: Array<{ id: string; name: string; phone: string; line1: string; locality: string; city: string; state: string; pincode: string }> }, daysAgo: number, status: OrderStatus) => {
    const addr = user.addresses[0];
    const items = shuffle(sellable).slice(0, ri(1, 3)).map((l) => {
      const v = variantsByProduct.get(l.id)![0];
      const s = sellers[l.sellerIdx];
      const q = ri(1, 2);
      return { l, v, s, q };
    });
    const itemsMrp = items.reduce((a, x) => a + (x.v.mrp as number) * x.q, 0);
    const itemsTotal = items.reduce((a, x) => a + (x.v.price as number) * x.q, 0);
    const deliveryFee = itemsTotal >= 499 ? 0 : 40;
    const total = itemsTotal + deliveryFee + 7;
    const placedAt = new Date(Date.now() - daysAgo * DAY - ri(0, 20) * 3600_000);
    const method = pick(methods);
    const flowIdx = ['PLACED', 'PAYMENT_CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].indexOf(status);
    const timeline: OrderStatus[] = status === 'CANCELLED' ? ['PLACED', 'PAYMENT_CONFIRMED', 'CANCELLED'] : status === 'RETURNED' ? ['PLACED', 'PAYMENT_CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURN_REQUESTED', 'RETURNED', 'REFUND_INITIATED', 'REFUND_COMPLETED'] : (['PLACED', 'PAYMENT_CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'] as OrderStatus[]).slice(0, flowIdx + 1);
    const finalStatus = status === 'RETURNED' ? 'REFUND_COMPLETED' : status;
    const orderId = id();
    await prisma.order.create({ data: {
      id: orderId, orderNumber: `OD${Date.now().toString().slice(-6)}${orderSeq++}`, userId: user.id, addressId: addr.id,
      shippingAddress: { name: addr.name, phone: addr.phone, line1: addr.line1, locality: addr.locality, city: addr.city, state: addr.state, pincode: addr.pincode },
      status: finalStatus, paymentMethod: method, itemsMrp, itemsTotal, discount: itemsMrp - itemsTotal, deliveryFee, platformFee: 7, total,
      idempotencyKey: `seed-${orderId}`, placedAt, cancelReason: status === 'CANCELLED' ? 'Changed my mind' : null,
      items: { create: items.map((x) => ({
        variantId: x.v.id as string, sellerId: x.s.id, productId: x.l.id, title: x.l.title, variantName: x.v.name as string, imageUrl: x.l.images[0],
        quantity: x.q, mrp: x.v.mrp as number, price: x.v.price as number, commission: Math.round((x.v.price as number) * x.q * Number(x.s.commissionRate)), status: finalStatus,
      })) },
      events: { create: timeline.map((st, i) => ({ status: st, createdAt: new Date(placedAt.getTime() + i * 14 * 3600_000), location: i >= 4 ? addr.city : undefined, note: st === 'SHIPPED' ? 'Shipped via Kartzy Logistics (simulated)' : undefined })) },
      payments: { create: [{ provider: method === 'COD' ? 'COD' : 'SANDBOX', method, amount: total, status: method === 'COD' && finalStatus !== 'DELIVERED' ? 'CREATED' : finalStatus === 'REFUND_COMPLETED' ? 'REFUNDED' : 'CAPTURED', providerOrderId: `seed_${orderId}`, providerPaymentId: method === 'COD' ? null : `seedpay_${orderId}` }] },
      shipments: flowIdx >= 4 || status === 'RETURNED' ? { create: [{ trackingId: `KZL${ri(100000000, 999999999)}`, status: finalStatus === 'DELIVERED' ? 'DELIVERED' : 'IN_TRANSIT', expectedAt: new Date(placedAt.getTime() + 4 * DAY), deliveredAt: finalStatus === 'DELIVERED' ? new Date(placedAt.getTime() + 3 * DAY) : null }] } : undefined,
      refunds: status === 'RETURNED' ? { create: [{ amount: total, status: 'COMPLETED', reason: 'Item not as described' }] } : undefined,
    } });
  };
  for (let i = 0; i < 220; i++) await makeOrder(pick(shoppers), ri(0, 90), pick(statuses));
  await makeOrder(customer, 21, 'DELIVERED');
  await makeOrder(customer, 6, 'SHIPPED');
  await makeOrder(customer, 1, 'PROCESSING');
  await makeOrder(customer, 45, 'CANCELLED');

  // settlements for the last two fortnights
  for (const s of sellers) {
    const agg = await prisma.orderItem.aggregate({ where: { sellerId: s.id, status: 'DELIVERED' }, _sum: { price: true, commission: true } });
    const gross = agg._sum.price ?? 0; const commission = agg._sum.commission ?? 0;
    if (gross) await prisma.settlement.create({ data: { sellerId: s.id, periodStart: new Date(Date.now() - 30 * DAY), periodEnd: new Date(Date.now() - 15 * DAY), gross, commission, net: gross - commission, status: 'PAID' } });
  }

  // customer engagement samples
  const wl = await prisma.wishlist.findUniqueOrThrow({ where: { userId: customer.id } });
  await prisma.wishlistItem.createMany({ data: shuffle(listings).slice(0, 4).map((l) => ({ wishlistId: wl.id, productId: l.id })) });
  await prisma.notification.createMany({ data: [
    { userId: customer.id, type: 'PROMO', title: 'Welcome to Kartzy (demo)', body: 'Use WELCOME100 for ₹100 off your first order above ₹499.', href: '/search' },
    { userId: customer.id, type: 'ORDER', title: 'Your order has been shipped', body: 'Track it from My Orders.', href: '/account/orders' },
  ] });
  await prisma.auditLog.create({ data: { actorId: admin.id, action: 'SEED', entity: 'System', meta: { products: listings.length } } });

  const counts = {
    products: await prisma.product.count(), variants: await prisma.productVariant.count(), categories: await prisma.category.count({ where: { parentId: null } }),
    subcategories: await prisma.category.count({ where: { NOT: { parentId: null } } }), brands: await prisma.brand.count(), sellers: await prisma.seller.count(),
    reviews: await prisma.review.count(), writtenReviews: await prisma.review.count({ where: { NOT: { body: null } } }), orders: await prisma.order.count(),
  };
  console.table(counts);

  const creds = [
    '# Kartzy demo accounts (generated by the seed; this file is git-ignored)',
    `# Password for every demo account: ${demoPassword}`,
    'admin@kartzy.demo      ADMIN     /admin',
    'seller1@kartzy.demo    SELLER    /seller   (seller1 … seller20)',
    'customer@kartzy.demo   CUSTOMER  phone 9000000003 (OTP login also works)',
    `Gift card KZGC-DEMO-0001 PIN ${gcPin} (₹1,000, owned by customer@kartzy.demo)`,
  ].join('\n');
  const credPath = join(process.env.SEED_CREDENTIALS_DIR || root, '.demo-credentials.txt');
  try {
    writeFileSync(credPath, creds + '\n', { mode: 0o600 });
    // In Docker the seed runs as root; give the file to whoever owns the bind-mounted folder.
    if (process.getuid?.() === 0) { const { uid, gid } = statSync(dirname(credPath)); chownSync(credPath, uid, gid); }
    console.log(`Demo credentials written to ${credPath} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    // The output directory is an optional convenience mount; an unwritable one must
    // not fail a seed that already populated the database.
    console.warn(`Could not write ${credPath} (${(e as NodeJS.ErrnoException).code ?? e}). Credentials:\n${creds}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
