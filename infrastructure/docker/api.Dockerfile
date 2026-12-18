# syntax=docker/dockerfile:1.7
# Kartzy API image. Targets: `migrator` (migrations + first-run seed) and `runner` (the API).
# Install scripts are disabled everywhere; Prisma's client is generated explicitly.
ARG NODE_IMAGE=node:22-alpine

FROM ${NODE_IMAGE} AS base
# apk upgrade pulls Alpine security fixes newer than the node base image (e.g. busybox).
RUN apk upgrade --no-cache && apk add --no-cache openssl libc6-compat
ENV SCARF_ANALYTICS=false NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1
WORKDIR /app

# ── full dependency install (dev deps needed to build) ──
FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/database/package.json packages/database/
COPY apps/api/package.json apps/api/
COPY apps/storefront/package.json apps/storefront/
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund

# ── build shared, database (Prisma client) and API ──
FROM deps AS build
COPY packages/shared packages/shared
COPY packages/database packages/database
COPY apps/api apps/api
RUN npm run build -w @kartzy/shared \
 && npm run build -w @kartzy/database \
 && npm run build -w @kartzy/api

# ── one-shot migrator: applies migrations, seeds an empty database ──
FROM build AS migrator
ENV SEED_CREDENTIALS_DIR=/seed-output
USER node
CMD ["sh", "-c", "cd packages/database && npx prisma migrate deploy && npx tsx seed/seed-if-empty.ts"]

# ── production dependencies only ──
FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/database/package.json packages/database/
COPY apps/api/package.json apps/api/
COPY apps/storefront/package.json apps/storefront/
# @prisma/client lists the Prisma CLI as an optional peer (lockfile: devOptional), which drags in its config deps.
# The runtime only needs the generated client, and the API has no native optional deps, so skip all three groups.
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --omit=optional --omit=peer --ignore-scripts --no-audit --no-fund \
    -w @kartzy/api -w @kartzy/database -w @kartzy/shared

# ── runtime ──
FROM base AS runner
ENV NODE_ENV=production API_PORT=4000 UPLOAD_DIR=/app/uploads
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/packages/shared/package.json packages/shared/
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/packages/database/package.json packages/database/
COPY --from=build /app/packages/database/dist packages/database/dist
COPY --from=build /app/apps/api/package.json apps/api/
COPY --from=build /app/apps/api/dist apps/api/dist
COPY infrastructure/docker/api-entrypoint.sh /usr/local/bin/api-entrypoint
# The runtime only needs `node`: drop the npm/corepack bundled with the base image (and their CVEs).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
 && chmod 0755 /usr/local/bin/api-entrypoint \
 && mkdir -p /app/uploads /app/secrets /app/apps/api/outbox \
 && chown -R node:node /app/uploads /app/secrets /app/apps/api/outbox
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --retries=10 CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
ENTRYPOINT ["api-entrypoint"]
CMD ["node", "dist/main.js"]
