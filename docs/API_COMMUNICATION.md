# API Communication

## Overview

The project has two HTTP layers:

- `apps/bot`: the internal bot API
- `apps/web`: the public web app and proxy API

Flow:

```txt
Browser -> Next.js routes -> internal bot API -> Discord
```

The browser should not call the bot container directly.

## Bot API

The bot API is implemented in `apps/bot/src/api` with Fastify.

### Public Route

- `GET /health`

### Protected Routes

These routes require `Authorization: Bearer $BOT_API_TOKEN`:

- `GET /guilds`
- `GET /guilds/:guildId/channels`
- `GET /users/:userId/guilds` (bot guilds the Discord user belongs to; optional `excludeGuildIds` comma-separated list)
- `GET /guilds/:guildId/queue`
- `GET /guilds/:guildId/playback/events` (SSE; emits `snapshot` events)
- `POST /guilds/:guildId/channels/:channelId/join`
- `POST /commands/play` (optional `metadata` with `title` and `duration` skips the YouTube lookup)
- `POST /commands/prefetch` (loads video details before the play command)
- `POST /commands/pause`
- `POST /commands/resume`
- `POST /commands/skip`
- `POST /commands/stop`
- `POST /commands/loop`
- `POST /commands/queue-remove`
- `POST /commands/queue-move`
- `POST /commands/queue-play-now`
`GET /guilds/:guildId/playback/events` is the internal Server-Sent Events (SSE) stream for Discord playback state. It requires the same bearer token as every other protected bot route and is intended only for the web server.

### Swagger

In non-production mode, Swagger UI is available at:

```txt
http://localhost:5000/docs
```

## Web API

The dashboard exposes server routes under `apps/web/src/app/api/bot`.

These routes:

- validate the Supabase session
- check platform and guild permissions
- call the internal bot API on the server
- return filtered data to the browser

Examples:

- `GET /api/bot/health`
- `GET /api/bot/guilds`
- `GET /api/bot/guilds/[guildId]/channels`
- `GET /api/bot/guilds/[guildId]/queue`
- `GET /api/bot/guilds/[guildId]/playback/events` (authenticated SSE proxy)
- `POST /api/bot/guilds/[guildId]/channels/[channelId]/join`
- `POST /api/bot/commands/[command]`
- `GET /api/playlists`
- `POST /api/playlists`
- `GET /api/playlists/[playlistId]`
- `PATCH /api/playlists/[playlistId]`
- `DELETE /api/playlists/[playlistId]`
- `GET /api/playlists/[playlistId]/items`
- `POST /api/playlists/[playlistId]/items`
- `DELETE /api/playlists/[playlistId]/items/[itemId]`

Playlist deletes are owner-only. Deleting a playlist removes its items and collaborators through database cascade, so the UI must confirm the item count before calling `DELETE /api/playlists/[playlistId]`.

Playlist item deletes require owner or editor access and update the playlist `items_count` after removal.

## Auth Model

- Session and permission checks are cached for up to 60 seconds. See [PERFORMANCE.md](PERFORMANCE.md).
- Bot API auth is a shared internal bearer token.
- Web auth is Supabase session auth.
- Guild access is checked in the web app before bot data or an event stream is returned.
- The browser never receives `BOT_API_TOKEN` and must not connect to the bot event endpoint directly.
- Opening `/api/bot/guilds/[guildId]/playback/events` requires an authenticated session, platform access, and `read_queue` permission for that guild. Unauthorized users receive a normal HTTP error; they do not receive an SSE connection.

## Discord Playback Events

Discord playback is scoped to a guild. A guild has at most one Discord voice connection, audio player, and in-memory queue, so every event and snapshot includes that `guildId`. Events describe Discord playback only; they are not a general user-session or browser-player stream.

The web route authenticates and authorizes the dashboard request, then proxies the SSE response from `GET /guilds/:guildId/playback/events` without exposing the internal bearer token. The connection flow is:

```txt
Browser EventSource
  -> GET /api/bot/guilds/:guildId/playback/events
  -> authenticated server-side SSE request
  -> GET /guilds/:guildId/playback/events
  -> per-guild Discord queue and player
```

### Event Contract

The stream uses `text/event-stream`. Each message has an event name and a JSON `data` payload. Playback changes such as a song starting, queue changes, pause/resume, loop changes, stop, and playback errors publish the latest guild state. A state payload contains the guild identifier, current song (or `null`), upcoming songs, loop mode, and playback status.

The first message on every successful connection is a `snapshot` event. It is authoritative and represents the state at the time the stream was opened. Clients must render that snapshot before applying later events. A guild with no active queue is represented by an empty snapshot rather than another guild's state.

### Reconnect Semantics

SSE delivery is best effort, not a durable event log. Clients must treat any disconnect, browser `EventSource` reconnect, page reload, or missed event as a resynchronization point:

1. Reconnect to the same guild event URL.
2. Replace local playback state with the new `snapshot`.
3. Apply only events received after that snapshot.

Do not infer missed commands from event ordering, and do not rely on `Last-Event-ID` for replay. Command responses may update the UI optimistically, but the event stream snapshot/state remains the source of truth.

## Response Style

Most routes use a simple shape like:

```json
{
  "ok": true,
  "data": {}
}
```

or:

```json
{
  "ok": false,
  "error": {
    "code": "SOME_CODE",
    "message": "Human readable message"
  }
}
```

Some bot routes also return a top-level `message` for command results.

### Playback Event Stream

`GET /guilds/:guildId/playback/events` emits complete SSE `snapshot` events. Each event data payload is JSON with `guildId`, an `epoch`, a non-negative monotonic `revision`, `status` (`idle`, `buffering`, `playing`, or `paused`), `currentSong`, `songs`, and `loop`. Consumers must replace queue state from a newer snapshot rather than merge partial updates.

## Operational Notes

- Keep the bot API on a private network when possible.
- Use the web app as the public entry point.
- Reuse the existing service layer for new routes instead of duplicating playback logic.
- Queue manipulation uses zero-based indexes for the upcoming songs list. The currently playing song is not part of the editable list.
- Browser audio playback and per-session browser queues remain separate from this feature. The SSE stream synchronizes only Discord playback by guild.
- The event stream is read-only. Playback commands continue to use the authenticated command routes.
