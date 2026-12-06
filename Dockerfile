# syntax=docker/dockerfile:1.7

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.6.5 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NODE_ENV=production
RUN pnpm build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN addgroup -S -g 1001 silentdiff && adduser -S -u 1001 -G silentdiff silentdiff

COPY --from=builder --chown=silentdiff:silentdiff /app/package.json ./package.json
COPY --from=builder --chown=silentdiff:silentdiff /app/pnpm-lock.yaml ./pnpm-lock.yaml
COPY --from=builder --chown=silentdiff:silentdiff /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=builder --chown=silentdiff:silentdiff /app/next.config.ts ./next.config.ts
COPY --from=builder --chown=silentdiff:silentdiff /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=silentdiff:silentdiff /app/node_modules ./node_modules
COPY --from=builder --chown=silentdiff:silentdiff /app/.next ./.next
COPY --from=builder --chown=silentdiff:silentdiff /app/public ./public
COPY --from=builder --chown=silentdiff:silentdiff /app/src ./src

USER silentdiff
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["pnpm", "start"]
