# Docker Deployment

## Goal

Run the bot and dashboard with Docker Compose. For the homelab release-based deployment and migration from the self-hosted runner, see [Homelab releases](HOMELAB_RELEASES.md).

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

Used by Docker Compose interpolation for local builds. The release updater uses `deploy/web.env` for interpolation, matching the former homelab workflow.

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

YouTube playback uses `yt-dlp` from the bot image. The Compose stack also starts the internal `youtube-pot-provider` service as a fallback for videos that cannot be resolved with the tokenless primary client. Port 4416 is not published to the host.

Do not configure `YOUTUBE_POT_PROVIDER_URL` in `deploy/bot.env`; Compose sets it to `http://youtube-pot-provider:4416`. Authenticated YouTube content and cookie files are intentionally not supported by the stream endpoint.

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

## Operational logs

Docker Compose mounts the `operational-logs` volume at `/var/log/rato-music` in both containers. The bot writes `bot-YYYY-MM-DD.jsonl` and the web service writes `web-YYYY-MM-DD.jsonl`, with one JSON event per line and UTC dates. The volume persists when either container is recreated. Both services run retention at startup and once a minute. History queries apply the 168-hour cutoff immediately.

Add the Supabase Auth user IDs of operators to `deploy/web.env`. Each user must already have platform access.

```env
LOG_OPERATOR_USER_IDS=first-user-uuid,second-user-uuid
```

If this variable is empty, installations that applied migration 0004 can keep using existing `platform_allowed_users.can_view_logs` permissions. New installations can use the environment variable with the existing platform allowlist. The file backend requires no database password or log-specific migration. An old `BOT_LOG_DATABASE_URL` entry can be removed from `deploy/bot.env`.

Deploy the updated images and open **Dashboard → Logs** with an operator account. Trigger playback and confirm that the events appear live. The history and the live connection use the web service, so the dashboard can read records from disk while the bot restarts. The change starts a new history on disk. Databases that already have migration 0004 keep their existing retention job for previously stored rows.

If your reverse proxy buffers streaming responses, apply the same SSE proxy settings used for playback events to `/api/logs/events`. Outside Docker, both apps use `.operational-logs` at the workspace root unless you set the same `OPERATIONAL_LOG_DIR` for both.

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
docker compose --env-file deploy/compose.env logs -f youtube-pot-provider
```

## Important Notes

- Public site and Supabase settings are read at runtime. Recreate the web container after changing them.
- The environment file passed to `docker compose --env-file` controls Compose interpolation; `env_file` alone does not.
- The bot API is meant for internal use.
- The PO Token provider exposes a `/ping` health check for observability. An unhealthy fallback does not block the bot's tokenless `visionos` route.
- The bot and PO Token provider must use the same outbound IP or proxy context.

## Basic Checks

From the Docker host:

```bash
curl http://localhost:5000/health
curl -I http://localhost:3000
```

## Reverse Proxy Example

If you use Nginx in front of the web app, proxy only the web container publicly. The dashboard's per-guild playback event route uses SSE, so disable proxy buffering and allow a long read timeout for that route.

Example:

```nginx
server {
    listen 80;
    server_name music.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/bot/guilds/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Required for GET /api/bot/guilds/:guildId/playback/events.
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
        proxy_set_header Connection "";
        add_header X-Accel-Buffering no;
    }
}
```

Keep the bot API private unless you fully trust the exposed network.

The event URL remains a web route: `GET /api/bot/guilds/:guildId/playback/events`. Do not publish `GET /guilds/:guildId/playback/events` from the bot container. The web app authenticates the Supabase session and verifies platform and guild permissions before it opens the internal bearer-token-protected stream.

## Playback Event Verification

After deployment, verify the following with an authorized dashboard user:

1. Open a guild dashboard and confirm its event request remains open with `Content-Type: text/event-stream`.
2. Confirm the first event is a snapshot for the selected guild, then play, pause, resume, skip, change loop mode, and stop Discord playback. Each action should update that guild's dashboard without polling.
3. Reload the dashboard or briefly disconnect the network. After reconnecting, the next snapshot must replace the displayed queue and playback state.
4. Confirm an unauthenticated user and a user without that guild permission cannot open the web event endpoint. Confirm the bot port is not publicly routable.

Run one bot process for the Discord deployment. Queue state and SSE subscriptions are in memory; multiple bot replicas do not share queues or voice connections.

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
