# Supabase Discord OAuth Setup

## Goal

Set up Discord login for the Next.js dashboard using Supabase Auth.

## Prerequisites

- Supabase project
- Discord application
- Discord bot token and client ID
- local `.env` for development or deploy env files for Docker

## 1. Configure Discord In The Discord Developer Portal

Open:

```txt
https://discord.com/developers/applications
```

Use the application that belongs to this project.

Add this redirect URI:

```txt
https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
```

Do not add the Next.js callback URL to Discord directly. Discord must redirect to Supabase first.

## 2. Enable Discord In Supabase

In Supabase:

```txt
Authentication > Sign In / Providers > Discord
```

Set:

- Discord Client ID
- Discord Client Secret
- scopes: `identify email guilds`

## 3. Configure Supabase URL Settings

In Supabase:

```txt
Authentication > URL Configuration
```

Use:

```txt
Site URL:
http://localhost:3000

Redirect URLs:
http://localhost:3000/auth/callback
https://your-domain.com/auth/callback
```

Keep both local and production callback URLs if you use both environments.

## 4. Configure Environment Variables

```env
DISCORD_TOKEN=your_discord_bot_token
CLIENT_ID=your_discord_application_client_id

API_HOST=127.0.0.1
API_PORT=5000
BOT_INTERNAL_API_URL=http://127.0.0.1:5000
BOT_API_TOKEN=generated_internal_bot_api_token

NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
SUPABASE_SECRET_KEY=your_secret_key
```

Only `NEXT_PUBLIC_*` values are browser-safe.

## 5. Apply Supabase Migrations

For a new project, run the release’s `setup.sql` once or apply migrations 0001–0003 and 0005 in order. Migration 0004 is for legacy database logs.

Existing projects must apply `supabase/migrations/0005_soundpad.sql` once, before deploying the version that includes the soundpad. It creates the `soundpad_sounds` table and the private `soundpad` storage bucket.

The important tables for dashboard access are:

- `public.platform_allowed_users`
- `public.discord_guilds`
- `public.guild_memberships`

## 6. Run The Apps

```bash
pnpm install
pnpm dev
pnpm dev:web
```

Open:

```txt
http://localhost:3000/login
```

## 7. Grant Initial Platform Access

After the first Discord login, the user exists in Supabase Auth but still needs a row in `public.platform_allowed_users`.

Example:

```sql
insert into public.platform_allowed_users (user_id, note)
values ('SUPABASE_USER_UUID', 'Approved by admin')
on conflict (user_id)
do update set note = excluded.note;
```

Without this row, the user can authenticate but is redirected to `/access-denied`.

## 8. Sync Guild Memberships

After platform access is granted, the user only needs to open the dashboard. No new login is required.

During the OAuth callback, the app can:

- read the Discord provider token from Supabase
- fetch the user's Discord guilds
- compare them with guilds where the bot is installed
- create missing viewer memberships

On every dashboard load, the app also asks the bot which guilds without a membership row the user belongs to, and creates the missing viewer memberships. Guilds added after login appear on the next page load.

Manual role upgrades are preserved.
