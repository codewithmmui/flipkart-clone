# Architecture and engineering decisions

## System overview

```
            ┌──────────────── NGINX :80 (compose) / ALB (AWS) ────────────────┐
browser ──▶ │  /api/*, /uploads/*  → api:4000        everything else → web:3000 │
            └──────────────────────────────────────────────────────────────────┘
                 │                                        │
       ┌─────────▼─────────┐  server-side fetch   ┌───────▼─────────────┐
       │ NestJS API         │◀─────────────────────│ Next.js storefront   │
       │ REST + Swagger     │  (INTERNAL_API_URL)  │ App Router, SSR/ISR  │
       │ JWT cookies, RBAC  │                      │ customer · /seller · │
       └──┬───────────┬─────┘                      │ /admin               │
          │           │                            └──────────────────────┘
   ┌──────▼─────┐ ┌───▼──────┐
   │ PostgreSQL │ │  Redis   │  cache (catalogue, home, facets), OTP/rate state
   │ Prisma ORM │ └──────────┘
   └────────────┘
```

| Package | Responsibility |
|---|---|
| `apps/api` | NestJS 11 REST API. Modules: auth, catalog and search, cart and wishlist, orders and payments, account, seller, admin, home, health. Swagger is at `/api/docs`. |
| `apps/storefront` | Next.js 15 App Router. Holds the customer storefront, the account area, the seller portal (`/seller`) and the admin console (`/admin`). |
| `packages/database` | Prisma schema (45 models), SQL migrations, deterministic seed. |
| `packages/shared` | Pure, tested business rules shared by the API and the UI: pricing totals, coupon maths, EMI, order statuses, sort options, brand constants. |

## Key decisions

1. **One Next.js app for the storefront, seller portal and admin console.** The suggested tree had `apps/admin` and `apps/seller`. I kept the three surfaces in one app, under separate route groups, for these reasons:
   - It gives one design system, one auth cookie and one deploy.
   - Each console still has its own layout (`DashShell`) and route-level role gate.
   - The API enforces RBAC on every `/seller/*` and `/admin/*` endpoint whatever the UI does.
   - Splitting later means moving the route folders.
2. **Cookie-based JWT, not headers.**
   - Tokens live in HttpOnly cookies, so JavaScript cannot read them: a 15-minute access token (`kz_at`) and a refresh token (`kz_rt`, path `/api/auth`).
   - Refresh tokens are stored hashed per session and rotated on every refresh. Reuse of a rotated token revokes the whole session family.
   - The browser calls the API same-origin (`/api` via NGINX or Next rewrites), so no CORS credentials dance is needed.
3. **CSRF protection by custom header.** Every state-changing request must carry `X-Requested-With: kartzy`. A cross-site form or `fetch` cannot add that header without a CORS preflight, and the CORS allowlist rejects the preflight. Signed webhooks are exempt.
4. **Money is stored in whole rupees (integers).** This avoids floating-point drift.
   - `packages/shared/computeTotals` is the single source of truth for price, discount, coupon, delivery (free from ₹499, otherwise ₹40) and the ₹7 platform fee.
   - The API calls it for every cart and order response. The UI only displays what the API returns.
5. **Search on PostgreSQL behind an interface.**
   - Search uses a `tsvector` column with a GIN index for full-text matching, plus `pg_trgm` similarity for typo tolerance and partial matching (for example `samsng` finds Samsung).
   - It is implemented as `PostgresSearchEngine` behind the `SEARCH_ENGINE` injection token (`apps/api/src/modules/catalog/search.engine.ts`). An Elasticsearch or OpenSearch engine can replace it by implementing `match()` and `suggestProducts()`.
6. **Overselling is prevented at the database.**
   - Order placement runs in one transaction. It decrements stock with a conditional `UPDATE "Inventory" … WHERE quantity - reserved >= n`, or reserves it for prepaid orders until capture. `CHECK` constraints keep quantities non-negative.
   - A zero-row update aborts the whole order with an "only N left" message, so concurrent buyers cannot both take the last unit.
   - Coupon usage limits and gift-card balances use the same conditional-update pattern.
7. **Idempotency.**
   - `POST /orders` requires an `Idempotency-Key`. A replay with the same key returns the original order.
   - Payment capture is a compare-and-set on payment status, so a webhook and a client `verify` racing each other capture exactly once.
8. **Payments.**
   - The default provider is a self-hosted **sandbox gateway**: a hosted page plus HMAC-signed results plus a signed webhook. It works with no third-party account and never pretends a payment succeeded unless you choose "success".
   - Razorpay test mode is used when `RAZORPAY_KEY_ID` is set.
   - Neither path ever touches card data.
9. **Caching.**
   - Redis caches the hot read paths for 60–300 seconds (homepage composition, category tree, facets, product detail). Admin writes invalidate them.
   - Next.js adds ISR (`revalidate: 60`) on server fetches. Hashed static assets are served `immutable`, which is CDN-ready.
10. **Rate limiting.**
    - Requests are limited per client IP: 300/min globally, and 5–10/min on login, OTP and password endpoints.
    - Read-only requests that come from inside the deployment *without* `X-Forwarded-For` are not counted. These are the storefront's server-side renders. Without this exemption, every visitor's page render would share the web server's single bucket.
11. **Simulated order logistics.**
    - A background simulator advances paid orders through Processing → Packed → Shipped → Out for delivery → Delivered.
    - Each step is `SIM_STEP_SECONDS` apart (default 90 seconds, 0 to disable). Every step writes `OrderEvent` and `Shipment` records, an in-app notification and an email to the dev outbox.
12. **Rendering strategy.**
    - Static or ISR: home, category, deals, content pages.
    - Server-rendered on demand: product pages, search, listings with filters.
    - Client-only: cart, checkout, account, dashboards. These are per-user and never cached.
    - If the API is unreachable during `next build` (inside `docker build`), affected routes fall back to request-time rendering instead of failing the build.

## Data model (45 Prisma models)

- **Identity:** Role, User, Session (refresh-token family), VerificationToken (OTP, email verify, password reset; hashed), Address.
- **Catalogue:**
  - Seller, Category (self-relation: subcategories are categories with a `parentId`), Brand, Product.
  - ProductImage, ProductVariant (colour, size, RAM, storage; own MRP and price), Inventory (quantity and reserved, per variant), ProductSpecification, ProductQuestion.
- **Shopping:** Cart, CartItem (guest carts keyed by an HttpOnly token, merged on login), Wishlist, WishlistItem, RecentlyViewed, SearchHistory, StockAlert (price-drop and back-in-stock).
- **Orders:** Order, OrderItem (per-seller lines with their own status), OrderEvent (timeline), Payment, Refund, Shipment, Settlement, IdempotencyKey.
- **Engagement:** Review (the rating lives on the review; `Product.ratingAvg` and `ratingCount` are maintained aggregates), ReviewImage, ReviewVote, Notification, SupportTicket.
- **Merchandising:** Coupon, CouponRedemption, Offer, Banner, HomeSection, FlashSale, FlashSaleItem, GiftCard.
- **Platform:** AuditLog, Setting, ServiceablePincode.

All foreign keys, unique constraints (SKU, slug, one review per user per product, coupon redemption per order and so on) and indexes are declared in `schema.prisma`. The second migration adds what Prisma cannot express:

- the `tsvector` column with its trigger and GIN index;
- the trigram indexes;
- the `CHECK` constraints on stock and prices.

## Frontend structure

- **State:**
  - TanStack Query holds all server state (`['me']`, `['cart']`, `['wishlist-ids']`, …).
  - Zustand (persisted) holds UI-only state: pincode, recent searches, compare list, recently viewed, theme, toasts.
- **API client:** `lib/api.ts` adds the CSRF header and, on a 401, does one silent refresh and retry.
- **Design tokens:**
  - Tailwind holds the brand colours.
  - CSS variables hold surfaces and text, so dark mode is a class swap.
- **Accessibility:** a skip link, labelled controls, `role=combobox`/`listbox` search, a dialog focus trap and visible focus rings.
- **Search engines and sharing:** per-page metadata, Product and BreadcrumbList JSON-LD, Open Graph and Twitter cards, a dynamic `sitemap.xml` and `robots.txt`.
- **PWA:** a web app manifest and a service worker. The service worker serves an offline fallback page and caches static assets only; it never caches API or account data.

## Known limitations

These are known and deliberate gaps. Fixing them is outside the scope of a demo.

1. **Images.**
   - Product photos come from the DummyJSON demo dataset and Open Library covers. Several colour variants of a product reuse the same photos.
   - The licence for DummyJSON images is that project's terms. Check them, or replace the photos, before any public use.
   - Remote images go through Next's optimiser (AVIF/WebP). Self-hosting them is recommended for production.
2. **Pixel parity with the reference is approximate.** I compared layouts by eye against reference captures (`docs/reference-screenshots`). The automated visual tests compare the app against **its own baselines**, not against the reference site.
3. **Razorpay and Google OAuth are wired but unverified.** Both need real test credentials. Without keys, the sandbox gateway and the email/OTP login are used, and the Google button is hidden.
4. **Email and SMS are not sent.** Templates render to `apps/api/outbox/` in development, and OTPs appear in the API log. Connect a provider (for example SES or MSG91) in `common/mailer.ts` and `AuthService.issue`.
5. **Seller verification is simulated.** GSTIN and PAN are format-checked only. "Run demo verification" approves instantly.
6. **Shipping and serviceability are simulated.** Pincode serviceability comes from a seeded table, and delivery ETAs are calculated, not quoted by a courier.
7. **Uploads go to local disk** (an EFS volume on AWS). Use S3 with signed URLs for multi-region deployments.
8. **Terraform has been validated but never applied.** `terraform validate` and `fmt` pass with Terraform 1.9 and AWS provider 5.x, but no plan was run against a real AWS account. Review the plan before use.
9. **An extra empty database** named `kartzy` may exist in a local Postgres volume from early development. It is unused (the app uses `kartzy_app`) and can be dropped.
10. **Mega-menus open on mouse hover only.** Keyboard and screen-reader users reach every category page through its top-level link and the `/categories` page, but cannot open the flyout itself.
