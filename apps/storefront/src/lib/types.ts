export interface ProductCard {
  id: string; slug: string; title: string; brand: string; image: string | null; hoverImage: string | null;
  mrp: number; price: number; discountPct: number; ratingAvg: number; ratingCount: number; reviewCount: number;
  highlights: string[]; isAssured: boolean; isSponsored: boolean; deliveryDays: number; codAvailable: boolean;
  color: string | null; defaultVariantId: string | null; inStock: boolean; flashSaleEndsAt: string | null;
}
export interface Facet { value: string; count: number; label?: string }
export interface Listing {
  query: string; total: number; page: number; pageSize: number; pages: number; sort: string; items: ProductCard[];
  category: { name: string; slug: string; children: { name: string; slug: string }[]; parent: { name: string; slug: string } | null } | null;
  breadcrumbs: { name: string; slug: string }[];
  facets: { priceRange: { min: number; max: number }; brands: Facet[]; subcategories: Facet[]; ram: Facet[]; storage: Facet[]; color: Facet[]; screenSize: Facet[]; size: Facet[] };
}
export interface Variant { id: string; sku: string; name: string; color: string | null; colorHex: string | null; size: string | null; ram: string | null; storage: string | null; mrp: number; price: number; isDefault: boolean; available: number }
export interface Review { id: string; authorName: string; rating: number; title: string | null; body: string | null; isCertified: boolean; helpful: number; notHelpful: number; createdAt: string; sellerReply: string | null; images: string[] }
export interface ProductDetail {
  id: string; slug: string; title: string; description: string; highlights: string[]; brand: { name: string; slug: string };
  seller: { id: string; displayName: string; rating: number; status: string }; mrp: number; price: number; discountPct: number; flashSaleEndsAt: string | null;
  ratingAvg: number; ratingCount: number; reviewCount: number; isAssured: boolean; warranty: string | null; returnDays: number; codAvailable: boolean; deliveryDays: number;
  videoUrl: string | null; attributes: Record<string, unknown>; images: { url: string; alt: string }[]; breadcrumbs: { name: string; slug: string }[];
  category: { id: number; name: string; slug: string }; variants: Variant[]; specifications: { group: string; items: { name: string; value: string }[] }[];
  offers: { kind: string; title: string; description: string }[]; ratingBreakdown: { rating: number; count: number }[]; reviews: Review[]; reviewImages: string[];
  questions: { id: number; question: string; answer: string | null; helpful: number }[];
  siblings: { id: string; slug: string; label: string; colorHex: string | null; image?: string; current: boolean; inStock: boolean }[];
}
export interface CartItem {
  id: string; quantity: number; savedForLater: boolean; variantId: string; variantName: string; productId: string; slug: string; title: string; brand: string; seller: string;
  image: string | null; mrp: number; price: number; isAssured: boolean; available: number; inStock: boolean; maxQuantity: number; quantityExceedsStock: boolean; returnDays: number;
  delivery: { eta: string; days: number } | null;
}
export interface Totals { itemsMrp: number; itemsTotal: number; discount: number; couponDiscount: number; deliveryFee: number; platformFee: number; total: number; savings: number; itemCount: number }
export interface Address { id: string; name: string; phone: string; pincode: string; locality: string; line1: string; city: string; state: string; landmark: string | null; type: string; isDefault: boolean }
export interface Cart {
  id: string | null; items: CartItem[]; savedForLater: CartItem[]; coupon: { code: string; description: string; discount: number } | null; couponCode: string | null; couponError: string | null;
  totals: Totals; addressId: string | null; address: Address | null; canCheckout: boolean; count: number;
}
export interface User { id: string; name: string; email: string | null; phone: string | null; gender: string | null; emailVerified: boolean; rewardPoints: number; role: 'CUSTOMER' | 'SELLER' | 'ADMIN'; seller: { id: string; status: string; displayName: string } | null; preferences: Record<string, unknown> }
export interface Category { id: number; name: string; slug: string; imageUrl: string | null; children: { id: number; name: string; slug: string; imageUrl: string | null; productCount: number }[] }
export interface Banner { id: number; title: string; subtitle: string | null; ctaLabel: string | null; href: string; imageUrl: string; bgColor: string; textColor: string; placement: string }
export interface HomeSection {
  id: number; title: string; subtitle: string | null; kind: string; viewAll: string | null; bgColor: string | null;
  products?: ProductCard[]; tiles?: { name: string; slug: string; image: string; offer: string }[]; banners?: Banner[];
  brands?: { name: string; slug: string; image: string; offer: string }[]; endsAt?: string;
}
