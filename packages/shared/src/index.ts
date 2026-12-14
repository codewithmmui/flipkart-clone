/**
 * Shared constants and pure helpers used by both the API and the storefront.
 * Money is always whole rupees (integers). The API is the source of truth for totals;
 * the storefront only formats what the API returns.
 */
export const BRAND = {
  name: 'Kartzy',
  tagline: 'Shop Smarter',
  legalName: 'Kartzy Demo Marketplace (independent demonstration project)',
  disclaimer:
    'Kartzy is an independent demonstration project. It is not affiliated with, endorsed by, or connected to any real retailer. All products, prices, sellers and reviews are synthetic demo data. No real orders are fulfilled and no real money is charged.',
} as const;

export const PRICING = {
  freeDeliveryThreshold: 499,
  deliveryFee: 40,
  platformFee: 7,
  codFee: 10,
} as const;

export const ROLES = ['CUSTOMER', 'SELLER', 'ADMIN'] as const;
export type RoleName = (typeof ROLES)[number];

export const ORDER_FLOW = [
  'PLACED',
  'PAYMENT_CONFIRMED',
  'PROCESSING',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export const ORDER_STATUS_LABEL: Record<string, string> = {
  PLACED: 'Order Placed',
  PAYMENT_CONFIRMED: 'Payment Confirmed',
  PROCESSING: 'Processing',
  PACKED: 'Packed',
  SHIPPED: 'Shipped',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  RETURN_REQUESTED: 'Return Requested',
  RETURNED: 'Returned',
  REFUND_INITIATED: 'Refund Initiated',
  REFUND_COMPLETED: 'Refund Completed',
};

export const SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'popularity', label: 'Popularity' },
  { value: 'price_asc', label: 'Price -- Low to High' },
  { value: 'price_desc', label: 'Price -- High to Low' },
  { value: 'newest', label: 'Newest First' },
  { value: 'rating', label: 'Highest Rated' },
  { value: 'discount', label: 'Biggest Discount' },
] as const;
export type SortValue = (typeof SORT_OPTIONS)[number]['value'];

export function formatINR(amount: number): string {
  return '₹' + Math.round(amount).toLocaleString('en-IN');
}

export function discountPct(mrp: number, price: number): number {
  if (!mrp || mrp <= price) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

export interface CouponRule {
  type: 'FLAT' | 'PERCENT' | string;
  value: number;
  maxDiscount?: number | null;
  minOrder: number;
}

/** Returns the discount a coupon gives on an items total, or 0 when it does not apply. */
export function couponDiscount(rule: CouponRule, itemsTotal: number): number {
  if (itemsTotal < rule.minOrder) return 0;
  let d = rule.type === 'PERCENT' ? Math.floor((itemsTotal * rule.value) / 100) : rule.value;
  if (rule.maxDiscount != null) d = Math.min(d, rule.maxDiscount);
  return Math.max(0, Math.min(d, itemsTotal));
}

export interface PriceLine { mrp: number; price: number; quantity: number }
export interface Totals {
  itemsMrp: number;
  itemsTotal: number;
  discount: number;
  couponDiscount: number;
  deliveryFee: number;
  platformFee: number;
  total: number;
  savings: number;
  itemCount: number;
}

export function computeTotals(lines: PriceLine[], coupon?: CouponRule | null): Totals {
  const itemsMrp = lines.reduce((s, l) => s + l.mrp * l.quantity, 0);
  const itemsTotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const itemCount = lines.reduce((s, l) => s + l.quantity, 0);
  const cDisc = coupon ? couponDiscount(coupon, itemsTotal) : 0;
  const afterCoupon = itemsTotal - cDisc;
  const deliveryFee = itemCount === 0 || afterCoupon >= PRICING.freeDeliveryThreshold ? 0 : PRICING.deliveryFee;
  const platformFee = itemCount === 0 ? 0 : PRICING.platformFee;
  const total = afterCoupon + deliveryFee + platformFee;
  return {
    itemsMrp,
    itemsTotal,
    discount: itemsMrp - itemsTotal,
    couponDiscount: cDisc,
    deliveryFee,
    platformFee,
    total,
    savings: itemsMrp - itemsTotal + cDisc,
    itemCount,
  };
}

/** EMI for a principal at an annual rate over n months (standard reducing-balance formula). */
export function emi(principal: number, annualRatePct: number, months: number): number {
  if (annualRatePct === 0) return Math.ceil(principal / months);
  const r = annualRatePct / 12 / 100;
  return Math.ceil((principal * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1));
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
