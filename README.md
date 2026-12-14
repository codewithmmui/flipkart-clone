# Kartzy: demo marketplace

Kartzy is an **independent demonstration project**. It is a full-stack Indian e-commerce marketplace whose layout and shopping flow are modelled on large Indian marketplaces.

- It is **not affiliated** with Flipkart or any other retailer.
- It uses its own name and logo.
- Every company, legal and contact detail on the site describes the demo, not a real business.
- All catalogue data is synthetic. Product photos come from openly licensed sources (see [Image sources](#data-and-image-sources)).
- No real payment is ever taken. The built-in payment gateway is a sandbox, and Razorpay runs in test mode only.

| What | Where |
|---|---|
| Storefront, customer account, seller portal (`/seller`), admin console (`/admin`) | `apps/storefront` (Next.js 15, App Router) |
| REST API, Swagger at `/api/docs` | `apps/api` (NestJS 11) |
| Prisma schema, migrations, seed | `packages/database` |
| Shared pricing, EMI, status and brand constants | `packages/shared` |
| Dockerfiles, NGINX, Terraform (AWS) | `infrastructure/` |
| Integration, e2e and visual tests | `tests/` |
| Architecture, deployment, security review, test report | `docs/` |

## Quick start: the whole stack in Docker

```bash
cp .env.example .env
```

```bash
docker compose up --build
```

Then open **http://localhost**. NGINX serves the storefront at `/` and the API at `/api`.

What happens on the first start:

- The `migrate` service applies the migrations.
- It seeds an empty database: 516 products (920 variants), 15 top-level categories, 57 subcategories, 85 brands, 20 sellers and 19,528 ratings and reviews.
- Later starts leave existing data alone.

About secrets:

- The API generates its own JWT and gateway secrets on first start and stores them in the `secrets` Docker volume. Nothing is baked into the images.
- To supply your own, set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `SANDBOX_GATEWAY_SECRET` in `.env`. Generate each with `openssl rand -hex 32`.

The seed writes **demo account details to `demo-output/.demo-credentials.txt`**. That folder is git-ignored and the file is readable by you only.

- Every demo account shares one generated password.
- To choose the password yourself, set `SEED_DEMO_PASSWORD` before the first start.
- If port 80 is busy, set `HTTP_PORT=8080`.

### Demo accounts

| Account | Role | Opens |
|---|---|---|
| `customer@kartzy.demo` (phone `9000000003`) | Customer | `/account` |
| `seller1@kartzy.demo` … `seller20@kartzy.demo` | Seller | `/seller` |
| `admin@kartzy.demo` | Admin | `/admin` |

The password is in the credentials file above.

- The OTP login shows the code on screen only in development: `NODE_ENV` is not `production` **and** `DEMO_EXPOSE_OTP=true`.
- The production Docker stack never shows OTPs. Use the password there.
- Do **not** enter real Flipkart (or any other) credentials anywhere in this app.

## Local development (hot reload)

Requirements: Node 20.11 or newer (developed on Node 22–26), npm 10 or newer, and Docker (only for Postgres and Redis).

```bash
cp .env.example .env
```

Put real values in `.env` for the three secrets (`openssl rand -hex 32`).

```bash
npm install
```

```bash
npm run db:up
```

This starts Postgres on port 5433 and Redis on port 6380.

```bash
npm run db:migrate && npm run db:seed
```

The seed writes `.demo-credentials.txt` in the repository root.

```bash
npm run build -w @kartzy/shared && npm run build -w @kartzy/database
```

```bash
npm run dev:api
```

```bash
npm run dev:web
```

Once running:

- The storefront is at http://localhost:3000. It proxies `/api/*` to the API.
- The API is at http://localhost:4000/api, with Swagger at http://localhost:4000/api/docs.
- In development, emails are written as HTML files to `apps/api/outbox/` instead of being sent.

## Tests

| Command | What runs |
|---|---|
| `npm test` | Unit tests: shared pricing and EMI (node:test), API RBAC, CSRF, input helpers and Razorpay signature checks (Jest), storefront components and store (Jest + React Testing Library) |
| `npm run test:integration` | API flow tests against a running API: search, security, cart merge, checkout, stock, seller and admin |
| `npm run test:e2e` | Playwright user journeys on desktop and mobile (Pixel 7) |
| `npm run test:visual` | Playwright visual regression. Refresh the baselines with `-- --update-snapshots` |
| `node scripts/visual-compare.mjs` | Side-by-side reference vs Kartzy images in `docs/visual-comparison/` |
| `scripts/lighthouse.sh <url>` | Lighthouse on four pages, mobile and desktop, saved to `docs/lighthouse/` |

- The e2e and integration tests need the API and storefront running (dev servers or `docker compose`).
- Set `BASE_URL` to test another origin.
- Set `PW_CHANNEL=chrome` to use an installed Google Chrome instead of downloading Playwright's Chromium.
- Results of the latest run are in [docs/TEST-REPORT.md](docs/TEST-REPORT.md).

## Payments

| Mode | When | How it works |
|---|---|---|
| Sandbox gateway (default) | `RAZORPAY_KEY_ID` empty | `/pay/:id` is a hosted test page where you choose success, failure or cancel. The result is HMAC-signed, the API verifies the signature, and the payment is also confirmed by a signed webhook. |
| Razorpay test mode | `rzp_test_…` keys in `.env` | Razorpay Checkout opens. The API verifies `razorpay_signature`, and `/api/payments/webhook/razorpay` verifies `X-Razorpay-Signature`. |
| Cash on delivery | Always | The order is confirmed with no payment record. Payment is marked captured when the order is delivered. |

The app never collects, sends or stores card numbers, CVVs, UPI PINs or bank logins.

- Order creation takes an `Idempotency-Key`, so retries never create duplicate orders.
- Payment capture is idempotent, so a repeated webhook or verify call never double-processes a payment.

## Data and image sources

- **Product data and photos:** derived from the free [DummyJSON](https://dummyjson.com) demo product dataset (`cdn.dummyjson.com`), which is published for prototyping. Before any public deployment, check its current terms or replace the images with your own licensed photography.
- **Book covers:** from the [Open Library Covers API](https://openlibrary.org/dev/docs/api/covers).
- **Everything else** (names, prices, sellers, reviews, offers) is generated by `packages/database/seed/seed.ts` from a fixed random seed.
- **Banners and promotional artwork:** original. Each is a coloured panel with product photography and CSS.
- **Brand names:** real brand names (Samsung, Apple and so on) appear only as fictional listings. No brand logos are used.

## Documentation

- [Architecture and engineering decisions](docs/ARCHITECTURE.md)
- [Deployment guide (Docker, AWS)](docs/DEPLOYMENT.md)
- [Security review](docs/SECURITY.md)
- [Test execution report](docs/TEST-REPORT.md)
- [Known limitations](docs/ARCHITECTURE.md#known-limitations)
