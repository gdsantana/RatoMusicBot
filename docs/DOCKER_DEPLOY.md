# Docker Deployment

## Goal

Run the bot and dashboard with Docker Compose.

## Prerequisites

- Docker Engine 24+
- Docker Compose v2
- a Docker network named `rato-network`

Create the network once if needed:

```bash
docker network create rato-network
```

## Required Env Files

Create the deploy files:

```bash
cp deploy/compose.env.example deploy/compose.env
cp deploy/bot.env.example deploy/bot.env
cp deploy/web.env.example deploy/web.env
```

### `deploy/compose.env`

Used by Docker Compose interpolation and Next.js build args.

Minimum values:

```env
API_PORT=5000
WEB_PORT=3000
NEXT_PUBLIC_SITE_URL=https://music.example.com
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx
```

### `deploy/bot.env`

Used by the bot container at runtime.

```env
NODE_ENV=production
DISCORD_TOKEN=your_discord_bot_token
CLIENT_ID=your_discord_application_client_id
API_HOST=0.0.0.0
API_PORT=5000
BOT_API_TOKEN=shared_internal_token
```

### `deploy/web.env`

Used by the web container at runtime.

```env
NODE_ENV=production
HOSTNAME=0.0.0.0
PORT=3000
BOT_INTERNAL_API_URL=http://rato-music-bot:5000
BOT_API_TOKEN=shared_internal_token
NEXT_PUBLIC_SITE_URL=https://music.example.com
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx
SUPABASE_SECRET_KEY=sb_secret_xxx
```

Use the same `BOT_API_TOKEN` in `deploy/bot.env` and `deploy/web.env`.

## Build And Start

```bash
docker compose --env-file deploy/compose.env build
docker compose --env-file deploy/compose.env up -d
```

Check status:

```bash
docker compose --env-file deploy/compose.env ps
```

Follow logs:

```bash
docker compose --env-file deploy/compose.env logs -f rato-music-bot
docker compose --env-file deploy/compose.env logs -f rato-music-web
```

## Important Notes

- Rebuild the web image after changing any `NEXT_PUBLIC_*` value.
- `deploy/web.env` alone does not control Next.js build-time public variables.
- The bot API is meant for internal use.

## Basic Checks

From the Docker host:

```bash
curl http://localhost:5000/health
curl -I http://localhost:3000
```

## Reverse Proxy Example

If you use Nginx in front of the web app, proxy only the web container publicly.

Minimal example:

```nginx
server {
    listen 80;
    server_name music.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Keep the bot API private unless you fully trust the exposed network.

## Rebuild Commands

Rebuild only the bot:

```bash
docker compose --env-file deploy/compose.env build --no-cache rato-music-bot
docker compose --env-file deploy/compose.env up -d rato-music-bot
```

Rebuild only the web app:

```bash
docker compose --env-file deploy/compose.env build --no-cache rato-music-web
docker compose --env-file deploy/compose.env up -d rato-music-web
```
