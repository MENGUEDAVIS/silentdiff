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
COPY . .
ENV NODE_ENV=production
RUN pnpm build

FROM node:22-alpine AS runner
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
WORKDIR /app

RUN addgroup -S -g 1001 silentdiff && adduser -S -u 1001 -G silentdiff silentdiff

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile --network-concurrency=4 --fetch-timeout=120000

COPY --from=builder --chown=silentdiff:silentdiff /app/next.config.mjs ./next.config.mjs
COPY --from=builder --chown=silentdiff:silentdiff /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=silentdiff:silentdiff /app/.next ./.next
COPY --from=builder --chown=silentdiff:silentdiff /app/public ./public
COPY --from=builder --chown=silentdiff:silentdiff /app/src ./src

USER silentdiff
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["sh", "-c", "pnpm db:migrate && exec ./node_modules/.bin/next start -H 0.0.0.0 -p 3000"]
