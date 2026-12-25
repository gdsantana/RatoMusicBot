# Supabase Auth

## Overview

The dashboard uses Discord OAuth through Supabase.

Flow:

```txt
Browser -> Next.js -> Supabase Auth/RLS -> internal bot API -> Discord
```

The browser talks only to Next.js. Next.js talks to the bot API.

## Required Variables

```env
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
SUPABASE_SECRET_KEY=your_secret_key
BOT_INTERNAL_API_URL=http://127.0.0.1:5000
BOT_API_TOKEN=generate_a_long_random_token
```

Never expose these values to the browser:

- `SUPABASE_SECRET_KEY`
- `SUPABASE_JWT_SECRET` (optional)
- `BOT_API_TOKEN`
- `DISCORD_TOKEN`

## Access Rules

Users need two levels of permission:

1. platform access through `public.platform_allowed_users`
2. guild access through `public.guild_memberships`

Practical result:

- no platform row: user is redirected to `/access-denied`
- platform row but no guild row: user can log in, but cannot control that guild

Checks are cached by the web server: revoking access takes effect within 60 seconds, granting it takes effect immediately.

A new session is accepted by its signature, or because this server received its token from Supabase, and confirmed with Supabase right after. The first page does not wait for it. Projects on the legacy HS256 secret have no public key, so sessions opened before a server restart wait for one request to Supabase, unless `SUPABASE_JWT_SECRET` is set. Anyone with that secret can create valid sessions, so migrating to asymmetric signing keys is the better option. See [PERFORMANCE.md](PERFORMANCE.md).

## Protected Areas

- `/dashboard/*`: requires login and platform access
- `/api/bot/*`: requires platform access, except `/api/bot/health`
- player actions also require guild membership permissions

## Guild Sync

After a successful Discord login, the callback can sync shared guilds between:

- the authenticated Discord user
- the Discord bot

The same sync also runs when the dashboard opens and the bot is in a guild where the user has no membership row, so a guild added after login appears without logging out. The page does not wait for it: the browser calls `GET /api/bot/guilds` in the background and adds what it finds to the list. The Discord OAuth token is not kept after login, so this step asks the bot whether the user belongs to each guild that has no membership row yet. If that lookup fails or times out, the guilds already registered are still returned. A lookup that finds nothing is kept for 60 seconds, so someone who joins a server that already had the bot may wait that long to see it. A server that just received the bot is looked up immediately.

Missing memberships are created as viewer access by default.

Existing manual promotions are preserved.

Deleting a `guild_memberships` row does not revoke access while the user is still in that Discord server: the next dashboard load recreates it as viewer. To revoke all access, remove the user's `platform_allowed_users` row. To restrict a single guild, keep the row as `viewer` or `dj` and set `can_read_queue` and `can_control_player` to `false`; the guild and its voice channels stay visible.

## Local Deployment Notes

For non-Docker local development:

```env
API_HOST=127.0.0.1
API_PORT=5000
BOT_INTERNAL_API_URL=http://127.0.0.1:5000
```

For Docker, keep the bot API on an internal network or bind it only to trusted interfaces.
