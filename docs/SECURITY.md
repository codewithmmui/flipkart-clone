# Security review

Scope: `apps/api`, `apps/storefront`, the infrastructure configuration and third-party dependencies, as of 14 Dec 2026. Each control below names where it lives, so you can check it. The "verified by" column points to an automated test that I actually ran (see [TEST-REPORT.md](TEST-REPORT.md)).

## Controls

| Area | Control | Where | Verified by |
|---|---|---|---|
| Passwords | bcrypt (cost 10), maximum 72 bytes. Minimum 8 characters with a letter and a digit. A failed password login does not say which part was wrong. (The OTP request does tell the UI whether to show the sign-up step, as large marketplaces do, so account existence can be probed at 5 requests/min.) | `auth.module.ts` | integration `auth` |
| Sessions | 15-minute access JWT plus a refresh token in **HttpOnly, SameSite=Lax** cookies (`Secure` when `COOKIE_SECURE=true`). Refresh tokens are stored as SHA-256 hashes, rotate on every use, and a replay revokes the whole session family. Users can see and revoke their sessions in Settings. | `auth.module.ts` | integration `auth: refresh rotation` |
| Secrets | No secret is in source or images. The API refuses to start with missing, short or placeholder JWT secrets. Docker generates per-install secrets into a volume; AWS uses Secrets Manager. CI generates throwaway secrets and masks them. | `main.ts`, `api-entrypoint.sh`, `terraform/main.tf` | manual |
| OTP and reset tokens | 6-digit OTP, 5-minute expiry, 5 wrong attempts then void, stored as a SHA-256 hash; requesting a new code voids the old one. Reset and verify tokens are random 32 bytes, stored hashed, single use. OTPs are returned to the client **only** when `NODE_ENV≠production` and `DEMO_EXPOSE_OTP=true`. | `auth.module.ts` | e2e `checkout` (dev mode) |
| Authorization | Global guard: every route is authenticated unless marked `@Public`/`@OptionalAuth`. `@Roles()` handles ADMIN and SELLER. Seller queries are always scoped to `sellerId` from the token; customer order, address and ticket queries to `userId`. | `common/core.ts` | unit `AuthGuard (RBAC)`, e2e `api-security`, `dashboards` |
| CSRF | State-changing requests require `X-Requested-With: kartzy`. The CORS allowlist (`WEB_ORIGIN`) blocks cross-site preflights. Signed webhooks are exempt. | `CsrfMiddleware` | unit + e2e |
| Input validation | Global `ValidationPipe` with `whitelist` and `forbidNonWhitelisted` (unknown fields → 400). DTOs use `class-validator`. Query parameters go through `int()`/`list()` clamps. | `main.ts`, DTOs | unit, e2e |
| SQL injection | Prisma query builder everywhere. The raw SQL used (search, stock, analytics) is tagged-template `$queryRaw`/`$executeRaw`, which parameterises every value. No `*Unsafe` variants are used. | `search.engine.ts`, `orders.module.ts` | e2e `SQL-ish input is harmless` |
| XSS | React escapes output by default. The only `dangerouslySetInnerHTML` uses are JSON-LD (`JSON.stringify` with `<` escaped) and the static theme script. CSP: `default-src 'self'`, `frame-ancestors 'none'`, scripts limited to self and Razorpay. Plus `X-Content-Type-Options: nosniff`, `Referrer-Policy` and `Permissions-Policy`. | `next.config.mjs`, Helmet on the API | e2e `security headers` |
| Clickjacking | `X-Frame-Options: DENY` and CSP `frame-ancestors 'none'`. | `next.config.mjs` | e2e |
| Rate limiting | 300 requests/min per client IP globally. 5–10/min on login, register, OTP and password endpoints. NGINX adds edge limits (20 r/s for the API, 5 r/s for auth). The storefront's own server-side GETs are exempt, so visitors do not share one bucket. | `AppThrottlerGuard`, `nginx.conf` | unit `isInternalAddress` |
| File uploads | Images only, ≤5 MB, type checked by **magic bytes** (not the client MIME type), saved under random names outside the code tree, served with `nosniff`. | `account.module.ts` | manual (review image upload) |
| Payments | No card, UPI PIN or bank data is ever collected. Sandbox results and Razorpay results are HMAC-SHA256 verified with `timingSafeEqual`. Webhooks verify their signature over the raw body. Capture is a compare-and-set, so duplicate webhooks are no-ops. Orders require an `Idempotency-Key`. | `orders.module.ts` | e2e `forged signature`, integration `checkout` |
| Data integrity | Atomic conditional stock, coupon and gift-card updates inside order transactions. `CHECK` constraints on quantities and prices. Unique constraints on SKU, slug, review-per-user and redemption-per-order. | migrations | integration `stock` |
| Audit | Every admin and seller write is recorded with actor, entity, metadata and IP in `AuditLog`, viewable at `/admin/audit`. | `AuditService` | e2e (audit entries after an admin edit) |
| Containers | Non-root `node` user. Install scripts are disabled during `npm ci` (`--ignore-scripts`). The runtime image has production dependencies only. Health checks are defined. CI runs a Trivy image and config scan. | `infrastructure/docker` | CI |
| Transport | TLS terminates at the ALB (TLS 1.2/1.3 policy) or in front of NGINX. HTTP redirects to HTTPS when a certificate is configured. | `terraform/ecs.tf` | not run |
| Privacy | Account deletion anonymises the user and revokes their sessions. The site makes no third-party trackers or analytics calls. | `account.module.ts` | manual |

## Dependency audit

The `npm audit --omit=dev` results are recorded in [TEST-REPORT.md](TEST-REPORT.md#dependency-audit), together with what was upgraded and what remains.

## Residual risks and recommendations

1. **The Prisma 6 CLI has transitive advisories** (`effect`, `deepmerge-ts`, `@prisma/config`).
   - These packages are used only by the `prisma` CLI's config loader at migrate time. They are not in the API runtime image.
   - The fix is Prisma 7, a major upgrade with breaking changes (driver adapters, `prisma.config.ts`). Schedule it as a follow-up.
2. **Demo conveniences are off in production but should be removed** from any non-demo fork: the exposed OTP and dev-link responses, and the instant demo seller verification.
3. **CSP allows `'unsafe-inline'` for styles and scripts.** Next.js inline bootstrap scripts need it. Moving to nonce-based CSP (Next middleware) would tighten this.
4. **Uploads are stored on local disk or EFS.** For scale, use S3 with pre-signed uploads and malware scanning.
5. **There is no WAF or bot management.** Put AWS WAF in front of the ALB for production traffic.
6. **Account lockout** relies on rate limits and OTP attempt caps. Per-account progressive lockout and breached-password checks are not implemented.
