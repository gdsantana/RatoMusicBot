# Bot Architecture

## Overview

The project has two active apps:

- `apps/bot`: Discord bot and internal HTTP API
- `apps/web`: Next.js dashboard and authenticated proxy layer

The bot is the source of truth for per-guild Discord playback state. The web app never plays music directly.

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
- Streams Discord audio from `yt-dlp` stdout and serves ranged browser audio, using `visionos` first and PO-token-backed `mweb` as fallback.
- Supports queue, pause, resume, skip, stop, loop, and queue item manipulation operations.

### `src/api`

- Exposes the internal bot HTTP API with Fastify.
- Uses bearer token auth for protected routes.
- Serves Swagger UI in non-production mode.
- Provides a protected per-guild SSE stream at `GET /guilds/:guildId/playback/events` for playback state changes.

## Per-Guild Playback Events

Each Discord guild owns one in-memory `GuildQueue`, voice connection, and audio player. The queue is therefore the publisher for that guild's playback events. A command or player transition changes the queue, then the guild event stream publishes the resulting state to subscribers for that guild only.

```txt
Discord command or dashboard command
  -> music service -> GuildQueue for guildId
  -> Discord voice player + guild SSE subscribers
  -> web proxy -> authorized dashboard subscribers
```

The SSE stream sends an authoritative `snapshot` when a subscriber connects, followed by state-change events. The snapshot includes the current song, upcoming queue, loop mode, and playback status. It lets a new or reconnecting dashboard replace stale local state instead of reconstructing it from commands.

## Web App Role

`apps/web` is an authenticated control panel.

It is responsible for:

- Discord OAuth through Supabase
- platform and guild access checks
- server-side calls to the internal bot API
- dashboard UI

The browser calls Next.js routes under `/api/bot/*`, including `GET /api/bot/guilds/[guildId]/playback/events`. Next.js validates the Supabase session and platform/guild permission, then calls the bot API with `BOT_API_TOKEN`. It must proxy SSE as a streaming response, not buffer it.

## Current Boundaries

- Discord-specific reply logic stays in `apps/bot/src/discord`.
- Shared playback logic stays in `apps/bot/src/music`.
- HTTP route concerns stay in `apps/bot/src/api`.
- Auth and user permissions stay in `apps/web/src/lib/auth` and Supabase.
- The bot API trusts its internal bearer token; user identity and guild authorization are enforced at the web boundary before a command or SSE connection reaches the bot.
- Browser audio playback remains session-scoped. This SSE stream synchronizes only Discord voice playback by guild.

## Current Limitations

- Queue state is in memory only.
- Queue item manipulation is index-based and applies only to upcoming songs, not the currently playing song.
- Restarting the bot clears all queues.
- YouTube playback may still fail with `403` for some videos or environments.
- Protected bot routes are designed for trusted internal callers, not direct public access.
- SSE events are not persistent. A reconnect receives a fresh snapshot; missed events are not replayed.
- Playback state is local to one bot process. Run one bot replica for a given Discord deployment; multiple replicas would have separate queues, SSE subscribers, and voice connections for the same guild.
