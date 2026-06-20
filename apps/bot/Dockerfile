FROM node:22-bookworm-slim AS base

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.2.2 --activate

FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/bot/package.json ./apps/bot/package.json
COPY apps/bot/tsconfig.json ./apps/bot/tsconfig.json

RUN pnpm install --frozen-lockfile --filter @rato-music/bot...

FROM deps AS builder

COPY apps/bot ./apps/bot

RUN pnpm --filter @rato-music/bot build

FROM base AS runner

ENV NODE_ENV=production

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/bot/package.json ./apps/bot/package.json

RUN pnpm install --prod --frozen-lockfile --filter @rato-music/bot...

COPY --from=builder /app/apps/bot/dist ./apps/bot/dist

USER node

CMD ["pnpm", "--filter", "@rato-music/bot", "start"]
