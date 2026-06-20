# Supabase Discord OAuth Setup

This guide explains how to configure Supabase Auth with Discord OAuth for the RatoMusicBot dashboard.

The expected flow is:

```txt
Browser -> Next.js dashboard -> Supabase Auth/RLS -> internal bot API -> Discord
```

The browser never calls the Discord bot API directly. The Next.js app validates the Supabase session, global platform access, and guild permissions, then calls the bot API with `BOT_API_TOKEN`.

After an allowed Discord OAuth login, the callback also uses the Discord provider token to fetch the user's guilds and auto-create missing viewer memberships for guilds where the bot is also installed.

## Prerequisites

- A Supabase project.
- A Discord application in the Discord Developer Portal.
- The Discord bot installed in at least one Discord server.
- A local `.env` file at the repository root.
- Dependencies installed with `pnpm install`.

## 1. Create Or Open A Supabase Project

Open the Supabase dashboard and create a project if one does not exist yet:

```txt
https://supabase.com/dashboard
```

Copy these values from the project settings:

- Project URL.
- Publishable key.
- Secret key.

Use the publishable key in browser-safe environment variables. Keep the secret key server-only.

## 2. Configure Discord OAuth Redirects

Open the Discord Developer Portal:

```txt
https://discord.com/developers/applications
```

Open the Discord application used by the project, then go to:

```txt
OAuth2 > General
```

Copy the following values:

- Client ID.
- Client Secret.

Add this redirect URI in Discord:

```txt
https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
```

Do not add `http://localhost:3000/auth/callback` to Discord. Discord redirects to Supabase first. Supabase redirects back to the local Next.js app after the OAuth flow is complete.

## 3. Enable Discord Provider In Supabase

In the Supabase dashboard, go to:

```txt
Authentication > Sign In / Providers > Discord
```

Enable the provider and set:

- Discord Client ID.
- Discord Client Secret.

Use these OAuth scopes:

```txt
identify email guilds
```

The `guilds` scope allows the app to inspect which Discord servers the user belongs to if this is needed later. The current authorization source of truth is still `public.guild_memberships`.

## 4. Configure Supabase Auth URLs

In the Supabase dashboard, go to:

```txt
Authentication > URL Configuration
```

For local development, set:

```txt
Site URL:
http://localhost:3000

Redirect URLs:
http://localhost:3000/auth/callback
```

For production, add the production callback too:

```txt
https://your-domain.com/auth/callback
```

If both local and production are used, keep both redirect URLs configured.

## 5. Configure Environment Variables

Create or update the repository root `.env` file.

Generate a strong internal bot API token:

```bash
openssl rand -hex 32
```

Use this shape:

```env
DISCORD_TOKEN=your_discord_bot_token
CLIENT_ID=your_discord_application_client_id

API_HOST=127.0.0.1
API_PORT=5000
BOT_INTERNAL_API_URL=http://127.0.0.1:5000
BOT_API_TOKEN=generated_internal_bot_api_token

NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
SUPABASE_SECRET_KEY=your_supabase_secret_key_server_only
```

Only variables prefixed with `NEXT_PUBLIC_` may be exposed to the browser.

Never expose these values to client-side code:

- `DISCORD_TOKEN`
- `BOT_API_TOKEN`
- `SUPABASE_SECRET_KEY`

## 6. Apply The Database Migration

Open the Supabase SQL Editor:

```txt
SQL Editor > New query
```

Run the SQL from:

```txt
supabase/migrations/0001_auth_permissions.sql
```

The migration creates:

- `public.profiles`
- `public.discord_guilds`
- `public.guild_memberships`
- `public.command_audit_logs`

The second migration creates:

- `public.platform_allowed_users`

It also configures:

- Row Level Security.
- RLS policies.
- Explicit Data API grants.
- Supporting indexes.

## 7. Run The App Locally

Install dependencies from the repository root:

```bash
pnpm install
```

Start the Discord bot API:

```bash
pnpm dev
```

Start the web dashboard in another terminal:

```bash
pnpm dev:web
```

Open the login page:

```txt
http://localhost:3000/login
```

Click `Enter with Discord` and complete the OAuth flow.

## 8. Grant A User Access To The Platform

After the first login, open:

```txt
Supabase Dashboard > Authentication > Users
```

The Discord OAuth login creates the Supabase auth user automatically. To allow that user to access the dashboard, run this query in the Supabase SQL Editor:

```sql
with discord_user as (
  select u.id
  from auth.users u
  join auth.identities i on i.user_id = u.id
  where i.provider = 'discord'
    and (
      i.provider_id = 'DISCORD_USER_ID'
      or i.identity_data->>'sub' = 'DISCORD_USER_ID'
      or u.email = 'USER_EMAIL_FROM_DISCORD_LOGIN'
    )
  order by u.created_at desc
  limit 1
)
insert into public.platform_allowed_users (user_id, note)
select id, 'Approved after Discord login'
from discord_user
on conflict (user_id)
do update set note = excluded.note;
```

Replace `DISCORD_USER_ID` with the user's Discord ID. If you only know the email shown in `Authentication > Users`, replace `USER_EMAIL_FROM_DISCORD_LOGIN` and remove the Discord ID predicates if preferred.

Alternatively, copy the Supabase user UUID.

Allow the user to access the dashboard:

```sql
insert into public.platform_allowed_users (user_id, note)
values ('SUPABASE_USER_UUID', 'Approved by admin')
on conflict (user_id)
do update set note = excluded.note;
```

Without this row, Discord OAuth can authenticate the user, but the dashboard redirects them to `/access-denied` and protected `/api/bot/*` routes return `403`.

## 9. Sync Discord Guild Memberships Automatically

After the user has a row in `public.platform_allowed_users`, ask them to log out and log in with Discord again.

During the OAuth callback, the app will:

1. Read the Discord `provider_token` returned by Supabase Auth.
2. Call Discord `/users/@me/guilds`.
3. Call the internal bot API `/guilds`.
4. Cross-match guild IDs present in both lists.
5. Upsert shared guilds into `public.discord_guilds`.
6. Insert missing memberships into `public.guild_memberships` as `viewer`.

Automatic memberships use:

```txt
role = viewer
can_read_queue = true
can_control_player = false
```

Existing memberships are not overwritten. If you already promoted a user to `dj`, `admin`, or `owner`, later logins will not downgrade them.

If the user is not in `public.platform_allowed_users`, the sync is skipped and the user is redirected to `/access-denied`.

## 10. Manually Promote Or Grant A Guild Role

Then get the Discord guild ID for the server where the bot is installed.

If the automatic viewer membership already exists, promote it with:

```sql
update public.guild_memberships
set role = 'dj',
  can_read_queue = true,
  can_control_player = true
where user_id = 'SUPABASE_USER_UUID'
  and guild_id = 'DISCORD_GUILD_ID';
```

To manually grant a guild role without waiting for the OAuth sync, run this SQL in Supabase:

```sql
insert into public.discord_guilds (guild_id, name)
values ('DISCORD_GUILD_ID', 'Guild Name')
on conflict (guild_id)
do update set name = excluded.name;

insert into public.guild_memberships (
  user_id,
  guild_id,
  role,
  can_read_queue,
  can_control_player
)
values (
  'SUPABASE_USER_UUID',
  'DISCORD_GUILD_ID',
  'dj',
  true,
  true
)
on conflict (user_id, guild_id)
do update set
  role = excluded.role,
  can_read_queue = excluded.can_read_queue,
  can_control_player = excluded.can_control_player;
```

Roles currently supported by the schema:

| Role | Intended Access |
| --- | --- |
| `owner` | Full guild access |
| `admin` | Full guild access |
| `dj` | Queue read and player control when enabled |
| `viewer` | Read-only access when enabled |

## 11. Validate The Bot API Token

Protected bot routes must reject requests without the internal token.

This request should fail with `401`:

```bash
curl http://127.0.0.1:5000/guilds
```

This request should work:

```bash
curl \
  -H "Authorization: Bearer YOUR_BOT_API_TOKEN" \
  http://127.0.0.1:5000/guilds
```

When using Swagger at `/docs`, click `Authorize` and paste only the token value. Do not paste the `Bearer ` prefix because Swagger adds it automatically.

## 12. Validate The Dashboard API

After logging in, open:

```txt
http://localhost:3000/api/bot/guilds
```

The response should include only guilds where the current Supabase user has a row in `public.guild_memberships`. If the user is not in `public.platform_allowed_users`, the response should be `403`.

## Production Notes

On a VPS, keep the bot API private to loopback:

```env
API_HOST=127.0.0.1
API_PORT=5000
BOT_INTERNAL_API_URL=http://127.0.0.1:5000
NEXT_PUBLIC_SITE_URL=https://your-domain.com
```

Expose only the Next.js app through the reverse proxy. The bot API should not be exposed publicly.

If Docker is used, either bind the bot port to `127.0.0.1` or place the bot and web app in an internal Docker network.

## Troubleshooting

### Missing Supabase Environment Variables

If `/login` throws this error:

```txt
NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are required.
```

Check that the repository root `.env` contains:

```env
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
```

Then restart the Next.js dev server:

```bash
pnpm dev:web
```

### Discord Redirect URI Mismatch

If Discord shows a redirect URI error, verify that the Discord Developer Portal contains exactly:

```txt
https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
```

Then verify that Supabase contains the local app callback:

```txt
http://localhost:3000/auth/callback
```

### No Guilds Are Visible After Login

A successful login only identifies the user. Guild memberships are auto-created only when all of these are true:

- The user is in `public.platform_allowed_users`.
- The user completed a fresh Discord OAuth callback after being allowed.
- The user and bot share at least one Discord guild.
- `SUPABASE_SECRET_KEY`, `BOT_INTERNAL_API_URL`, and `BOT_API_TOKEN` are configured for the web app.

Verify that `public.guild_memberships` contains a row for:

- The current Supabase user UUID.
- The Discord guild ID.

### Redirected To Access Denied

A successful Discord login does not automatically grant platform access.

Verify that `public.platform_allowed_users` contains a row for the current Supabase user UUID.

### Bot API Returns Unauthorized In Swagger

In `/docs`, click `Authorize` and paste only the raw token value:

```txt
YOUR_BOT_API_TOKEN
```

Do not paste:

```txt
Bearer YOUR_BOT_API_TOKEN
```

### Verify Before Deploying

Run these commands before deploying:

```bash
pnpm --filter @rato-music/bot check
pnpm --filter @rato-music/web check
pnpm --filter @rato-music/bot build
pnpm --filter @rato-music/web build
```
