# Deployment guide

## 1. Docker Compose (single host)

```bash
cp .env.example .env
```

```bash
docker compose up --build -d
```

| Service | Image | Purpose |
|---|---|---|
| `postgres` | postgres:16-alpine | Data, in the `pgdata` volume. Published on host port 5433 for local tools. |
| `redis` | redis:7-alpine | Cache, append-only persistence (`redisdata` volume). Published on host port 6380. |
| `migrate` | `infrastructure/docker/api.Dockerfile`, target `migrator` | One-shot: `prisma migrate deploy`, then seeds only if the database has no products. Writes demo account details to `./demo-output/` (and to the container log if that mount is not writable). |
| `api` | same Dockerfile, target `runner` | NestJS on :4000 as a non-root user. Generates missing secrets into the `secrets` volume on first start. |
| `web` | `infrastructure/docker/web.Dockerfile` | Next.js standalone server on :3000 as a non-root user. |
| `nginx` | nginx:1.27-alpine | Port 80 (`HTTP_PORT` to change). Routes `/api` and `/uploads` to the API and the rest to web. Adds gzip, edge rate limits and immutable caching of `/_next/static`. |

Each service waits for the one before it to report healthy: postgres, then migrate (must complete), then api, then web, then nginx.

Health checks:

| Endpoint | Reports |
|---|---|
| `GET /api/health` | API, database and Redis status |
| `GET /api/healthz` | Storefront |
| `GET /nginx-health` | Proxy |

**Secrets for real hosts:**

- Set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `SANDBOX_GATEWAY_SECRET` (each from `openssl rand -hex 32`) and a strong `POSTGRES_PASSWORD` in `.env`. Never commit `.env`.
- Terminate TLS in front of NGINX (or add a `listen 443 ssl` block) and set `COOKIE_SECURE=true`.

**Logs:** every container logs to stdout/stderr, so `docker compose logs -f api`. NGINX access logs include upstream response time (`urt=`).

**Backups:**

```bash
scripts/db-backup.sh
```

This writes `backups/kartzy_app-<UTC time>.sql.gz` and keeps the newest 14. Schedule it with cron, for example `0 2 * * * cd /srv/kartzy && scripts/db-backup.sh`.

To restore (destructive; it asks you to type the database name):

```bash
scripts/db-restore.sh backups/<file>.sql.gz
```

**Upgrades:** run `git pull && docker compose up --build -d`. The `migrate` service applies new migrations before the API restarts.

## 2. AWS (ECS Fargate) with Terraform

`infrastructure/terraform/` describes:

- **Network:** a VPC across two availability zones, with public subnets for the ALB and private subnets for tasks and data, plus a NAT gateway.
- **Load balancer:** an ALB. `/api/*` and `/uploads/*` go to the API target group; everything else goes to web. HTTPS uses an ACM certificate when `certificate_arn` is set, and HTTP then redirects to HTTPS.
- **ECS Fargate:** services `kartzy-api` and `kartzy-web` (2 tasks each, deployment circuit breaker with rollback), plus a `kartzy-migrate` task definition that runs once per release.
- **Data:** RDS PostgreSQL 16 (encrypted, 7-day backups, deletion protection) and an ElastiCache Redis node.
- **Images:** ECR repositories (immutable tags, scan on push).
- **Secrets:** Secrets Manager holds the database URL, JWT and gateway secrets and optional Razorpay keys. Tasks receive them as environment secrets and they never appear in task definitions.
- **Storage and logs:** an EFS volume for user uploads; CloudWatch Logs (30 days) and Container Insights.

> I ran `terraform validate` on this configuration (Terraform 1.9, AWS provider 5.x) and it passes. I have **not** applied it, or run a plan, against a real AWS account. Review the plan before use.

### First deploy

1. Create a state bucket and lock table, then fill in the `backend "s3"` block in `versions.tf`.
2. Initialise and review the plan:

   ```bash
   cd infrastructure/terraform
   ```

   ```bash
   terraform init
   ```

   ```bash
   terraform plan -var region=ap-south-1 -var certificate_arn=<acm-arn> -var site_url=https://shop.example.com
   ```

3. Apply it, then build and push the images, tagged with the git SHA:

   ```bash
   terraform apply ...
   ```

4. Run the migrate task, then let the services pick up the images:

   ```bash
   CLUSTER=kartzy REGION=ap-south-1 scripts/aws-deploy.sh <sha>
   ```

5. Seeding: the migrate image seeds only an empty database. Do not run the demo seed against a database holding real data.

### Continuous deployment (GitHub Actions)

`.github/workflows/ci.yml` runs on every push and pull request:

1. **lint-typecheck-unit:** `npm ci --ignore-scripts`, build the shared packages, ESLint, `tsc`, unit tests, and `npm audit --omit=dev --audit-level=high`.
2. **integration-e2e:** Postgres and Redis service containers, migrate and seed, start the API and storefront, run the API integration suite, then run Playwright e2e on Chromium. Reports are uploaded as artifacts.
3. **docker:** `docker compose build`, a Trivy image scan of both images (fails on fixable HIGH or CRITICAL), a Trivy config scan, and a full-stack smoke test through NGINX.
4. **deploy** (main only, and only if the repository variable `AWS_DEPLOY_ROLE_ARN` is set): authenticate to AWS with GitHub OIDC (no stored AWS keys), push to ECR, run migrations, roll the ECS services.

Repository variables used by the deploy job:

| Variable | Purpose |
|---|---|
| `AWS_DEPLOY_ROLE_ARN` | IAM role the deploy job assumes through OIDC |
| `AWS_REGION` | AWS region of the stack |
| `ECS_CLUSTER` | ECS cluster to roll |
| `SITE_URL` | Public site URL baked into the web image |

Protect the `production` environment with required reviewers.

### Production checklist

- Supply real secrets through Secrets Manager. The API refuses to start with weak JWT secrets.
- Set `COOKIE_SECURE=true` (Terraform does this automatically when a certificate is configured).
- Leave `DEMO_EXPOSE_OTP` unset. OTPs are never returned when `NODE_ENV=production` in any case.
- Connect a real email and SMS provider (`apps/api/src/common/mailer.ts`).
- Replace the demo product images with your own licensed photography, served from S3 and CloudFront.
- Point a CDN at the ALB. `/_next/static/*` is immutable and safe to cache for one year.
