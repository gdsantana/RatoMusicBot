FROM node:22-bookworm-slim

ENV NODE_ENV=production

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.2.2 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/bot/package.json ./apps/bot/package.json

RUN pnpm install --frozen-lockfile --prod --filter @rato-music/bot...

COPY apps ./apps
COPY README.md ./

USER node

CMD ["pnpm", "--filter", "@rato-music/bot", "start"]
