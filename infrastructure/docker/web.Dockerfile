# syntax=docker/dockerfile:1.7
# Kartzy storefront (customer site + /seller and /admin consoles), Next.js standalone output.
ARG NODE_IMAGE=node:22-alpine

FROM ${NODE_IMAGE} AS base
# apk upgrade pulls Alpine security fixes newer than the node base image (e.g. busybox).
RUN apk upgrade --no-cache && apk add --no-cache libc6-compat
ENV NEXT_TELEMETRY_DISABLED=1 SCARF_ANALYTICS=false
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/database/package.json packages/database/
COPY apps/api/package.json apps/api/
COPY apps/storefront/package.json apps/storefront/
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund

FROM deps AS build
ARG NEXT_PUBLIC_API_URL=/api
ARG NEXT_PUBLIC_SITE_URL=http://localhost
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    INTERNAL_API_URL=http://api-not-available-at-build:4000/api
COPY packages/shared packages/shared
COPY apps/storefront apps/storefront
RUN npm run build -w @kartzy/shared && npm run build -w @kartzy/storefront

FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/apps/storefront/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/storefront/.next/static ./apps/storefront/.next/static
COPY --from=build --chown=node:node /app/apps/storefront/public ./apps/storefront/public
# The runtime only needs `node`: drop the npm/corepack bundled with the base image (and their CVEs).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --retries=10 CMD wget -qO- http://127.0.0.1:3000/api/healthz || exit 1
CMD ["node", "apps/storefront/server.js"]
