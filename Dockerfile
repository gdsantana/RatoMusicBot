FROM node:22-bookworm-slim

ENV NODE_ENV=production

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.2.2 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/bot/package.json ./apps/bot/package.json
COPY apps/bot/tsconfig.json ./apps/bot/tsconfig.json

RUN pnpm install --frozen-lockfile --filter @rato-music/bot...

COPY apps ./apps
COPY README.md ./

RUN pnpm --filter @rato-music/bot build
RUN pnpm prune --prod

USER node

CMD ["pnpm", "--filter", "@rato-music/bot", "start"]
