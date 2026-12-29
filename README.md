<p align="center">
  <img src="./logo.png" alt="RatoMusicBot" width="100%" />
</p>

# RatoMusicBot

RatoMusicBot is a pnpm workspace with a Discord music bot and a small Next.js dashboard.

## Install on a homelab

Start with [the installation guide](docs/HOMELAB_RELEASES.md) or open `/docs` on the dashboard for the Discord and Supabase walkthrough. With access to a private release containing the installer, sign in to GitHub CLI and GHCR, then run:

```bash
gh release download -R gdsantana/RatoMusicBot -p install.sh -O - | bash
```

For public releases and public images:

```bash
curl -fsSL https://github.com/gdsantana/RatoMusicBot/releases/latest/download/install.sh | bash
```

## Packages

- `apps/bot`: Discord bot and internal HTTP API.
- `apps/web`: Next.js dashboard and authenticated proxy routes.
- `packages/*`: placeholders only.

## Current Features

- Discord slash commands: `/play`, `/pause`, `/resume`, `/skip`, `/stop`, `/loop`, `/queue`.
- Per-guild in-memory music queues.
- YouTube search and metadata via `play-dl`.
- YouTube audio streaming via `yt-dlp`, with a PO Token provider fallback.
- Internal bot HTTP API for dashboard integration.
- Keyboard shortcuts in the dashboard for the player, mixer and soundpad. Press `?` to list them.
- Discord OAuth login for the dashboard through Supabase.

## Requirements

- Node.js `22.12+`
- `pnpm@11.2.2`
- `yt-dlp 2026.12.12` with the default EJS components for local playback
- A Discord application and bot token
- Supabase only if you want the dashboard auth flow

## Environment

Root `.env` is used for local development.

Required bot variables:

```env
DISCORD_TOKEN=your_discord_bot_token
CLIENT_ID=your_discord_application_client_id
API_HOST=127.0.0.1
API_PORT=5000
```

Required dashboard variables:

```env
BOT_INTERNAL_API_URL=http://127.0.0.1:5000
BOT_API_TOKEN=generate_a_long_random_token
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
SUPABASE_SECRET_KEY=your_secret_key
```

## Local Development

Install dependencies:

```bash
pnpm install
```

Run checks:

```bash
pnpm check
pnpm check:web
pnpm test
```

Build both apps:

```bash
pnpm build
pnpm build:web
```

Run locally:

```bash
pnpm dev       # bot
pnpm dev:web   # dashboard
pnpm dev:all   # both
```

Register Discord commands after building the bot:

```bash
pnpm build
pnpm deploy
```

## Docker

For release images and homelab migration, see [Homelab releases](docs/HOMELAB_RELEASES.md). For local builds, create the deploy env files:

```bash
cp deploy/compose.env.example deploy/compose.env
cp deploy/bot.env.example deploy/bot.env
cp deploy/web.env.example deploy/web.env
```

Build and start:

```bash
docker compose --env-file deploy/compose.env build
docker compose --env-file deploy/compose.env up -d
```

Important:

- `deploy/compose.env` is used by Docker Compose variable interpolation for these local commands.
- Site and Supabase public settings are read at runtime; recreate the web container after changing them.

## API Summary

Bot API:

- Public: `GET /health`
- Protected: guild listing, voice channel listing, join channel, queue read, and playback commands

Dashboard API:

- Routes live under `apps/web/src/app/api/bot/*`
- The browser talks to Next.js, not directly to the bot container

## Project Notes

- Queues are stored in memory and are lost on restart.
- Slash commands are registered globally and may take a few minutes to appear.
- The bot API should stay private behind the web app or a trusted internal network.
- YouTube `403` errors can still happen for some videos, IPs, or environments.

## Documentation

- `docs/ARCHITECTURE.md`: runtime structure and module boundaries
- `docs/API_COMMUNICATION.md`: current API layout and routes
- `docs/SUPABASE_AUTH.md`: auth model and access rules
- `docs/SUPABASE_DISCORD_OAUTH_SETUP.md`: OAuth setup steps
- `docs/DOCKER_DEPLOY.md`: Docker deployment guide
- `docs/DEBUG_PLAY_STREAM.md`: YouTube stream notes and limits

## License

ISC
