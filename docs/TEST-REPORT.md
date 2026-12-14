# Test execution report

Run on 14 Dec 2026 on macOS (Apple Silicon), Node 26.14, Docker 29.8 (Colima), Google Chrome as the Playwright browser (`PW_CHANNEL=chrome`).

Every number below comes from a run made on that date. Nothing is estimated.

| Suite | Command | Result |
|---|---|---|
| Shared package (pricing, coupons, EMI) | `npm test -w @kartzy/shared` | **4 / 4 passed** |
| API unit (RBAC guard, CSRF, input helpers, internal-address check, Razorpay signatures, admin coupon and sale rules) | `npm test -w api` | **42 / 42 passed** |
| Storefront unit (components, Zustand store) | `npm test -w @kartzy/storefront` | **12 / 12 passed** |
| API integration | `npm run test:integration` | **7 / 7 passed** |
| End-to-end (Playwright) | `npm run test:e2e` | **42 passed, 0 failed**, 12 skipped by design |
| Visual regression (Playwright) | `npm run test:visual` | **12 / 12 passed** against committed baselines |
| Lighthouse (8 page and device runs) | `scripts/lighthouse.sh` | See [Lighthouse](#lighthouse) |
| Lint and typecheck | `next lint`, `eslint`, `tsc --noEmit` | No errors or warnings in either app |
| `docker compose up --build` | — | All services built and became healthy; see [Docker](#docker) |
| `terraform validate` | Terraform 1.9 in Docker | Valid; never applied |

The unit, integration, e2e, visual and Lighthouse runs used production builds (`next build` with `next start`, and `nest build` with `node dist/main.js`). Two settings differed from production defaults for the e2e run:

- `AUTH_RATE_LIMIT_PER_MIN=300`, so the suite's many OTP logins are not throttled. Production keeps the default of 5–10 per minute.
- `SIM_STEP_SECONDS=60`, which sets the simulated shipping speed.

## End-to-end tests

The desktop project runs at 1440×900. The mobile project emulates a Pixel 7.

The 12 skipped tests are expected:

- The mobile-only UI tests skip on the desktop project.
- The desktop journeys skip on the mobile project.
- The 9-width overflow sweep sets its own viewport, so it runs once.

| Spec | Tests | Covers |
|---|---|---|
| `home.spec.ts` | 4 | Header, hero carousel, all sections, footer. Carousel arrow advances. Category strip opens a listing. Up to 120 homepage links all resolve (no broken links). |
| `search.spec.ts` | 4 | Autocomplete while typing. Typo tolerance (`samsng` finds Samsung). A submitted query is recorded under Recent searches. The no-results page shows recommendations. |
| `listing.spec.ts` | 5 | Breadcrumb and result count. Sorting by price ascending. Max-price filter. Brand filter. Pagination. |
| `product.spec.ts` | 3 | Gallery, price, offers, specifications, reviews and JSON-LD. Pincode delivery estimate. Add to cart updates the header badge. |
| `checkout.spec.ts` | 4 | Guest cart merges after OTP login in the UI. Valid coupon applied, invalid coupon rejected. Buy now → sandbox UPI success → confirmation → tracking timeline → invoice PDF (HTTP 200). A failed sandbox payment leaves the order unconfirmed. |
| `dashboards.spec.ts` | 4 | Admin stats and orders. Admin edits homepage sections. A seller sees only their own listings. A customer is refused the admin console. |
| `api-security.spec.ts` | 6 | Missing CSRF header → 403. Unauthenticated and wrong-role requests are refused. A customer cannot read another user's order. Unknown fields and SQL-like input are rejected or harmless. A forged payment signature is rejected. Security headers are present. |
| `mobile.spec.ts` | 3 + 9 | Bottom navigation and compact header. Filter bottom sheet. Sticky Add to cart / Buy now bar. **No horizontal overflow** on 7 pages (home, listing, search, product, cart, login, account) at each of 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px. |

### Problems the e2e runs found and fixed

The suite ran three times. These are the defects it found:

| Run | Failures | Cause and fix |
|---|---|---|
| 1 (dev server) | 14 | OTP login hit the auth rate limit, which is now configurable. The search dropdown did not open when focused before hydration, which is fixed. Several selectors were test bugs. |
| 2 (production build) | 5 | **Horizontal overflow of up to 996 px at narrow widths**: the footer brand directory did not wrap. It now wraps. The product page overflowed 63 px at 320 px (fixed grid column) and the listing overflowed 7 px (badge row); both are fixed. Banner content intercepted clicks on the hero arrows (fixed with z-index). The carousel autoplay stalled on scroll positions it could not reach; it now measures reachable stops. Two failures were test bugs (invoice URL timing and an Account link selector). |
| 3 and final (production build, upgraded dependencies) | 0 | — |

## Visual regression

`tests/visual/visual.spec.ts` captures six views on both projects:

- header
- homepage above the fold
- product listing
- search results
- product details
- footer

Content that changes between runs, such as countdowns and rotating banners, is masked. Baselines are in `tests/visual/__snapshots__/`.

After the last code change, the baselines were regenerated with `--update-snapshots`. A second, unmodified run then passed 12/12, so the screenshots are stable from run to run.

### Comparison with the reference

`scripts/visual-compare.mjs` places a reference capture from Phase 1 beside Kartzy at the same 1440×900 viewport. The results are in `docs/visual-comparison/`:

| File | Reference vs Kartzy |
|---|---|
| `compare-home.png` | Homepage: header, category strip, banner rail, first product rail |
| `compare-product.png` | Product page |
| `compare-search.png` | Search results |

Kartzy matches the reference structure:

- **Header:** two-tab brand and travel bar, location line, wide rounded search, Login / More / Cart cluster.
- **Category strip:** icon-over-label.
- **Banners:** three-up rounded banner rail with dot indicators.
- **Product rails:** white rounded cards with rating chips, strike-through MRP and green discount.

The differences are deliberate:

- Kartzy uses its own brand, logo and banner art.
- It has different product photography.
- It adds a visible "Become a Seller" link.

This comparison is by eye. No pixel-diff against the reference site was attempted, because the reference content changes daily.

## Bug hunt (14 Dec 2026, evening)

An exploratory pass covered three things:
- **API edge cases:** about 40 probes of quantities, coupons, order states, cross-user access, validation and search input.
- **Logged-in flows in Chrome:** customer, seller and admin, with console and network errors recorded.
- **Order lifecycle:** stock and coupon usage on order and cancel.

| Bug | Effect | Fix |
|---|---|---|
| Hydration mismatch in the header account button, also affecting the cart badge and bottom nav | React discarded the server HTML on some loads of the homepage and product pages (error #418). It came and went, depending on timing. | `useMe` and `useCart` report "loading" until hydration finishes (`lib/hooks.ts`). |
| Review photos accepted any `https://` URL | Tracking pixels or arbitrary images could be published. An unknown host crashed the product page in development and showed a broken image in production. | Only `/uploads/reviews/<id>.(jpg|png|webp)` from the upload endpoint is accepted. |
| Editing a review ignored new photos | Photos added on edit were lost. | Updating a review now replaces its photos. |
| The All Notifications page crashed | `/me/notifications` returns `{ unread, items }`, but the page expected an array. | The page reads `items`. |
| Images from hosts outside `remotePatterns` | For example, a banner URL typed in by an admin broke the page in development and showed a broken image in production. | Such images are loaded directly instead of through the optimiser. |
| Signed-in customers saw "Location not set" | Their default address was ignored in the header and for delivery checks. | Their default address pincode is used until they pick one. |
| The admin coupon editor accepted invalid values | A 150% coupon, a negative minimum order, or an end date before the start date could be saved. Flash sales had the same date problem. | Cross-field rules are checked on create and update, against the stored record merged with the changes. |
| Duplicate React keys in admin and seller tables | Columns with empty labels shared the key `""`. | Header cells are keyed by position. |
| A stale unit test | The rating-badge test still expected the pre-contrast-fix class. | The test was updated. |

Checked and found correct:
- Stock is reserved on order and released on cancel.
- Coupon usage is counted on order and released on cancel.
- Idempotent order replay returns the same order.
- Sellers cannot edit another seller's prices or stock.
- Negative stock and a price above MRP are rejected.
- An admin cannot demote their own account.
- Cart quantity limits, the invalid-coupon message, and order cancel, pay and return on the wrong order state are all handled.
- The "unknown error … fetching the script" console message appears only in the Claude app's embedded browser. In Chrome, the service worker registers and runs without errors.

After the fixes:
- Unit: 4 + 42 + 12 passed.
- Integration: 7/7.
- Playwright: 54 passed (42 e2e and 12 visual), 0 failed.
- The Docker images were rebuilt and each fix was re-checked against `http://localhost`.

## Lighthouse

Measured with Lighthouse 13.8 (`scripts/lighthouse.sh`) against the production build at `http://localhost:3000`, using Lighthouse's default mobile emulation and its desktop preset. The raw JSON reports are in `docs/lighthouse/`.

| Page / preset | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| Home – desktop | 100 | 97 | 100 | 100 | 0.4 s | 0.037 | 0 ms |
| Home – mobile | 93 | 96 | 100 | 100 | 2.8 s | 0.043 | 170 ms |
| Listing – desktop | 100 | 96 | 100 | 100 | 0.5 s | 0 | 0 ms |
| Listing – mobile | 98 | 96 | 100 | 100 | 2.5 s | 0 | 20 ms |
| Product – desktop | 100 | 97 | 100 | 100 | 0.3 s | 0 | 0 ms |
| Product – mobile | 100 | 97 | 100 | 100 | 1.1 s | 0 | 30 ms |
| Search – desktop | 100 | 100 | 100 | 66 | 0.5 s | 0 | 0 ms |
| Search – mobile | 100 | 100 | 100 | 66 | 0.8 s | 0 | 30 ms |

Against the targets (Performance 90+, Accessibility 95+, Best Practices 95+, SEO 95+):

- **Performance, Accessibility and Best Practices meet their targets on every page.**
- **SEO meets the target on home, listing and product pages. It scores 66 on search results, and that is intentional:** search result pages send `noindex`, so that endless query URLs are not indexed as thin content. Lighthouse marks noindex as a failure. Removing it would raise the score but would be worse SEO practice.

Measured scores improved over the session:

- **Accessibility, first measurement 90–93:**
  - Small text in the reference grey (#878787) and blue (#2874F0) failed WCAG AA contrast. Text now uses AA-compliant shades (muted #6B6E72, brand text #1F63D6, discount green #2E7D32); backgrounds keep the reference colours.
  - Carousel dots now have 24 px tap targets.
  - Heading levels are now sequential.
  - Footer links have more spacing.
- **SEO on listing and product pages, first measurement 92:** Next.js 15 streams `generateMetadata` output into the body for user agents it does not recognise as bots, so the meta description and Open Graph tags were not in `<head>`. This also broke link previews from many crawlers. `htmlLimitedBots: /.*/` now renders metadata in `<head>` for every request.

These are lab scores from one machine, measured against a local server with no CDN. Real-world numbers will differ. The main contributor to mobile LCP (2.5–2.8 s) is the product photography, which is loaded from `cdn.dummyjson.com` through the Next image optimiser.

## Docker

`docker compose up --build -d` from a clean build exited 0:

| Service | State |
|---|---|
| postgres | healthy |
| redis | healthy |
| migrate | exited 0. Migrations applied. The log says "Database already has 516 products; skipping seed." |
| api | healthy. Runs as uid 1000. Generated secrets are in `/app/secrets` with mode 600. |
| web | healthy |
| nginx | running on port 80 |

Checks through NGINX on `http://localhost`:

- **HTTP 200 responses:** `/nginx-health`, `/api/health`, `/api/healthz`, `/`, `/c/mobiles`, `/search?q=samsng` and `/api/docs`.
- **Typo search:** `/api/products?q=samsng` returned 13 Samsung products.
- **Security headers:** CSP, `X-Frame-Options: DENY` and `X-Content-Type-Options: nosniff` are present.
- **Browser check:** the homepage rendered correctly at 320 px.

Because the compose database already held the seed, this run did not write the demo credentials file. On a fresh volume, the migrate container writes the file to `demo-output/.demo-credentials.txt`.

## Dependency audit

`npm audit --omit=dev` (runtime dependencies only):

| | Critical | High | Moderate | Total |
|---|---|---|---|---|
| Before upgrades | 1 | — | — | 18 |
| After upgrades | 0 | 5 | 1 | 6 |

Upgrades made within the same major versions:

- next and eslint-config-next 15.5.3 → 15.5.29
- @nestjs/common, core, platform-express and testing 11.1.6 → 11.2.12
- @nestjs/swagger → 11.4.8
- multer → 2.5.0
- @playwright/test 1.55.0 → 1.66.0
- sharp → 0.35.6, pinned through `overrides`. Next 15.5.29 still bundles 0.34.5, which carries the libvips and libheif advisories.

After the upgrades, typecheck, lint, all unit tests, integration and the full e2e suite were re-run and passed.

Remaining advisories, accepted for this demo:

| Package | Severity | Why it remains | Exposure |
|---|---|---|---|
| `prisma`, `@prisma/config`, `effect`, `deepmerge-ts` | high | Fixed only in Prisma 7, a major upgrade with breaking changes to the client generator and config. | These packages belong to the Prisma **CLI**, which runs only in the migrate container on the repository's own schema and config. The runtime API image uses `@prisma/client` and does not run the CLI on external input. |
| `postcss` (bundled by `next`) | high, plus moderate on `next` | Fixed only in Next 16, a major upgrade. | PostCSS runs at **build time** over the project's own CSS. The advisories need attacker-controlled CSS or source maps, which the build never processes. |

Recommended follow-up: plan the Prisma 7 and Next 16 major upgrades together, then re-run this full report.

CI prints the full audit on every run and fails the build on any **critical** advisory. Today that check passes. The high advisories above are reviewed here instead of failing every build until the major upgrades land.

## Not verified

- **GitHub Actions:** the workflow (`.github/workflows/ci.yml`) has not run on GitHub; there is no remote repository. Its steps mirror the commands above, which were run locally.
- **Trivy:** image and config scans are defined in CI but were not run locally.
- **Razorpay test mode:** no call was made to Razorpay because no test keys were available. Every e2e and integration payment used the built-in sandbox gateway. Signature checking is covered by 10 unit tests (`apps/api/src/modules/orders/payments.spec.ts`) built from Razorpay's documented HMAC scheme:
  - a valid Checkout signature captures the payment;
  - wrong-secret and replayed signatures are rejected;
  - another user's payment is refused;
  - a webhook signature must cover the exact raw body;
  - with no webhook secret configured, every webhook is rejected.
- **Google OAuth:** configuration is wired up but untested; no client ID was available.
- **AWS:** `terraform validate` passes. No `plan` or `apply` was run against an AWS account.
- **Browsers:** tested only in Chromium (Chrome). Firefox and Safari (WebKit) were not tested.
- **Lighthouse on the Docker/NGINX stack:** not measured. Lighthouse ran against `next start` directly.

## Reproducing

```bash
npm ci
npm test
# with API (:4000) and storefront (:3000) running, or set BASE_URL=http://localhost for docker compose:
npm run test:integration
PW_CHANNEL=chrome npm run test:e2e
PW_CHANNEL=chrome npm run test:visual
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" scripts/lighthouse.sh http://localhost:3000
node scripts/visual-compare.mjs
```
