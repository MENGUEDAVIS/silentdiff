# syntax=docker/dockerfile:1.7

FROM --platform=$BUILDPLATFORM node:22-alpine AS builder-base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
WORKDIR /app

FROM builder-base AS builder
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY next.config.mjs tsconfig.json eslint.config.mjs ./
COPY src ./src
COPY public ./public
ENV NODE_ENV=production
RUN --mount=type=cache,target=/app/.next/cache pnpm build

FROM node:22-alpine AS production-deps
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile --network-concurrency=4 --fetch-timeout=120000

FROM node:22-alpine AS runner
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
WORKDIR /app
RUN addgroup -S -g 1001 silentdiff && adduser -S -u 1001 -G silentdiff silentdiff
COPY --from=production-deps /app/node_modules ./node_modules
COPY package.json ./
COPY --from=builder --chown=silentdiff:silentdiff /app/next.config.mjs ./next.config.mjs
COPY --from=builder --chown=silentdiff:silentdiff /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=silentdiff:silentdiff /app/.next ./.next
COPY --from=builder --chown=silentdiff:silentdiff /app/public ./public
# Source modules for the migration and worker CLIs. The web app runs from .next.
COPY --from=builder /app/src/adapters ./src/adapters
COPY --from=builder /app/src/application ./src/application
COPY --from=builder /app/src/config ./src/config
COPY --from=builder /app/src/data ./src/data
COPY --from=builder /app/src/db ./src/db
COPY --from=builder /app/src/domain ./src/domain
COPY --from=builder /app/src/fixtures ./src/fixtures
COPY --from=builder /app/src/i18n ./src/i18n
COPY --from=builder /app/src/worker ./src/worker

# Runtime CLIs need read access even when the local build context has mode 0600.
RUN chmod -R a+rX ./src
USER silentdiff
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["sh", "-c", "./node_modules/.bin/tsx src/db/migrate.ts && exec ./node_modules/.bin/next start -H 0.0.0.0 -p 3000"]

FROM runner AS lightsail
ADD --checksum=sha256:b1711d12bae51838581281e23b6cb97b1074016873b4dafc80ed14002462dd77 --chmod=0444 \
    https://truststore.pki.rds.amazonaws.com/us-east-1/us-east-1-bundle.pem /app/rds-us-east-1.pem

# Keep the default image independent of AWS.
FROM runner AS production
