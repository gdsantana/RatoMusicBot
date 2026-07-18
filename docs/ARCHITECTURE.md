# Bot Architecture

## Overview

The project has two active apps:

- `apps/bot`: Discord bot and internal HTTP API
- `apps/web`: Next.js dashboard and authenticated proxy layer

The bot is the source of truth for playback state. The web app never plays music directly.

## Bot Startup Flow

`apps/bot/src/index.ts` does five things:

1. Load environment variables.
2. Create the Discord client.
3. Register Discord events and slash command handlers.
4. Start the internal HTTP API.
5. Log in to Discord.

Keep `index.ts` small. Business rules belong in services.

## Main Bot Modules

### `src/discord`

- Creates the Discord client.
- Registers event handlers.
- Adapts slash commands to service calls.
- Formats Discord replies.

### `src/music/play-service.ts`

- Validates `/play` input.
- Resolves the target guild and voice channel.
- Checks voice permissions.
- Resolves the song.
- Creates or reuses a queue.
- Starts playback or appends to the queue.

### `src/music/youtube-resolver.ts`

- Accepts a YouTube URL, playlist URL, or search term.
- Uses `play-dl` for validation, search, and metadata.
- Returns normalized `Song` data.

### `src/music/queue-manager.ts`

- Stores queues in memory by `guildId`.
- Manages voice connections and audio players.
- Streams audio from YouTube with `youtubei.js`.
- Supports queue, pause, resume, skip, stop, loop, and queue item manipulation operations.

### `src/api`

- Exposes the internal bot HTTP API with Fastify.
- Uses bearer token auth for protected routes.
- Serves Swagger UI in non-production mode.

## Web App Role

`apps/web` is an authenticated control panel.

It is responsible for:

- Discord OAuth through Supabase
- platform and guild access checks
- server-side calls to the internal bot API
- dashboard UI

The browser calls Next.js routes under `/api/bot/*`. Next.js then calls the bot API with `BOT_API_TOKEN`.

## Current Boundaries

- Discord-specific reply logic stays in `apps/bot/src/discord`.
- Shared playback logic stays in `apps/bot/src/music`.
- HTTP route concerns stay in `apps/bot/src/api`.
- Auth and user permissions stay in `apps/web/src/lib/auth` and Supabase.

## Current Limitations

- Queue state is in memory only.
- Queue item manipulation is index-based and applies only to upcoming songs, not the currently playing song.
- Restarting the bot clears all queues.
- YouTube playback may still fail with `403` for some videos or environments.
- Protected bot routes are designed for trusted internal callers, not direct public access.
