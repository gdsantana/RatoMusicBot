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
- `GET /guilds/:guildId/queue`
- `POST /guilds/:guildId/channels/:channelId/join`
- `POST /commands/play`
- `POST /commands/pause`
- `POST /commands/resume`
- `POST /commands/skip`
- `POST /commands/stop`
- `POST /commands/loop`
- `POST /commands/queue-remove`
- `POST /commands/queue-move`
- `POST /commands/queue-play-now`
- `POST /browser/:sessionId/play`
- `GET /browser/:sessionId/queue?guildId=:guildId`
- `POST /browser/:sessionId/skip`
- `POST /browser/:sessionId/stop`
- `POST /browser/:sessionId/loop`
- `POST /browser/:sessionId/queue-remove`
- `POST /browser/:sessionId/queue-move`
- `POST /browser/:sessionId/queue-play-now`
- `GET /browser/:sessionId/stream/:videoId?guildId=:guildId`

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
- `POST /api/bot/guilds/[guildId]/channels/[channelId]/join`
- `POST /api/bot/commands/[command]`
- `POST /api/bot/browser/[sessionId]/[command]`
- `GET /api/bot/browser/[sessionId]/queue?guildId=:guildId`
- `GET /api/bot/browser/[sessionId]/stream/[videoId]?guildId=:guildId`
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

- Bot API auth is a shared internal bearer token.
- Web auth is Supabase session auth.
- Guild access is filtered again in the web app before bot data is returned.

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

## Operational Notes

- Keep the bot API on a private network when possible.
- Use the web app as the public entry point.
- Reuse the existing service layer for new routes instead of duplicating playback logic.
- Queue manipulation uses zero-based indexes for the upcoming songs list. The currently playing song is not part of the editable list.
- Browser playback uses a per-dashboard-session queue. The browser never receives raw YouTube stream URLs; it streams through the authenticated Next.js proxy and internal bot API.
- Discord playback still uses `@discordjs/voice`; browser playback uses an HTML audio element and calls browser queue routes for `play`, `skip`, `stop`, `loop`, and queue item manipulation.
