FROM node:22-bookworm-slim AS base

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.2.2 --activate

FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/bot/package.json ./apps/bot/package.json
COPY packages/shared ./packages/shared
COPY apps/bot/tsconfig.json ./apps/bot/tsconfig.json

RUN pnpm install --frozen-lockfile --filter @rato-music/bot...

FROM deps AS builder

COPY apps/bot ./apps/bot

RUN pnpm --filter @rato-music/bot build

FROM base AS runner

ENV NODE_ENV=production
ENV PATH="/opt/yt-dlp/bin:${PATH}"

ARG YT_DLP_VERSION=2026.12.12
ARG BGUTIL_PROVIDER_VERSION=1.3.2

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv \
    && python3 -m venv /opt/yt-dlp \
    && /opt/yt-dlp/bin/pip install --no-cache-dir \
      "yt-dlp[default]==${YT_DLP_VERSION}" \
      "bgutil-ytdlp-pot-provider==${BGUTIL_PROVIDER_VERSION}" \
    && rm -rf /var/lib/apt/lists/*

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/bot/package.json ./apps/bot/package.json
COPY packages/shared ./packages/shared

RUN pnpm install --prod --frozen-lockfile --filter @rato-music/bot...

COPY --from=builder /app/apps/bot/dist ./apps/bot/dist

RUN install -d -m 0700 -o node -g node /var/log/rato-music

USER node

CMD ["pnpm", "--filter", "@rato-music/bot", "start"]
