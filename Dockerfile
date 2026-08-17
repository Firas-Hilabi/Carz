# syntax=docker/dockerfile:1
#
# Production-shaped image: one Node process serving the built React app *and*
# the API on a single port. That is the same shape the CloudPanel deployment
# uses, so what runs in Docker is what runs in production rather than a
# development convenience that behaves differently.

# --- Build -------------------------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app

# Manifests before source, so `npm ci` is cached and only re-runs when a
# dependency actually changes. Every workspace package.json is needed for the
# lockfile to resolve.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci

COPY . .

# Bundles the server (with @carz/shared inlined), copies schema.sql next to the
# bundle, and builds the frontend to web/dist.
RUN npm run build

# --- Runtime -----------------------------------------------------------------
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/

# Production dependencies only. @carz/shared is bundled into the server output
# and never imported at runtime; npm still wants its manifest to resolve the
# workspace link, which is why it is copied above.
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/web/dist ./web/dist
# openapi.yaml is read at runtime to serve Swagger UI at /api/docs.
COPY --from=build /app/server/docs ./server/docs

# Drop root. Nothing here is written at runtime, so read-only ownership is fine.
USER node

EXPOSE 3000

# Liveness, deliberately not readiness. /api/health returns 503 when MySQL is
# unreachable — which is correct for a load balancer, and wrong here: it would
# make Docker restart a perfectly healthy process during a database outage,
# turning a graceful degradation into a crash loop. That degradation is a
# feature of this app and needs to stay observable.
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health/live || exit 1

CMD ["node", "server/dist/index.js"]
