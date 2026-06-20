# Supabase Auth And Dashboard Protection

## Flow

```txt
Browser -> Next.js -> Supabase Auth/RLS -> internal bot API -> Discord
```

- The dashboard login uses Discord OAuth through Supabase.
- The browser calls only Next.js routes under `/api/bot/*`.
- Next.js validates the session with `supabase.auth.getUser()`.
- Next.js validates global platform access in `public.platform_allowed_users`.
- Next.js validates guild permissions in `public.guild_memberships`.
- After an allowed Discord OAuth login, Next.js can auto-create viewer guild memberships for guilds shared by the user and bot.
- Next.js calls the bot with `Authorization: Bearer $BOT_API_TOKEN`.
- The bot API must not be exposed publicly.

## Variables

```env
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
SUPABASE_SECRET_KEY=your_supabase_secret_key_server_only
BOT_INTERNAL_API_URL=http://127.0.0.1:5000
BOT_API_TOKEN=generate_a_long_random_token_here
```

`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` may be exposed to the browser.
`SUPABASE_SECRET_KEY`, `BOT_API_TOKEN`, and `DISCORD_TOKEN` must never be exposed to the browser.

## Supabase Configuration

1. Enable the Discord provider in `Authentication > Providers > Discord`.
2. Configure the local callback URL as `http://localhost:3000/auth/callback`.
3. In production, also configure `https://your-domain.com/auth/callback`.
4. Use the `identify email guilds` scopes.
5. Apply the migrations in `supabase/migrations`.

## Authorization

The user must be logged in and have a row in `platform_allowed_users` to access the dashboard or protected bot APIs. After that, the user must also have a row in `guild_memberships` to view or control a guild.

| Action | Rule |
| --- | --- |
| Open dashboard | `platform_allowed_users.user_id = auth.uid()` |
| Call protected bot APIs | `platform_allowed_users.user_id = auth.uid()` |
| List guilds | `guild_memberships.user_id = auth.uid()` |
| View channels | User has a membership in the guild |
| View queue | `can_read_queue = true`, `owner`, or `admin` |
| Player commands | `can_control_player = true`, `owner`, or `admin` |

After the user's first Discord login, Supabase creates the row in `auth.users` automatically. Run this query in the Supabase SQL Editor to allow that authenticated user to access the dashboard:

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

Example for granting platform access when you already copied the Supabase user UUID:

```sql
insert into public.platform_allowed_users (user_id, note)
values ('USER_UUID_FROM_AUTH_USERS', 'Approved by admin')
on conflict (user_id)
do update set note = excluded.note;
```

After this, ask the user to log out and log in with Discord again. During the OAuth callback, the app fetches the user's Discord guilds, compares them with the bot guilds, and inserts missing `guild_memberships` as:

```txt
role = viewer
can_read_queue = true
can_control_player = false
```

Existing memberships are preserved, so manually promoted users are not downgraded on later logins.

Example for manually promoting a user after the automatic viewer membership exists:

```sql
update public.guild_memberships
set role = 'dj',
  can_read_queue = true,
  can_control_player = true
where user_id = 'USER_UUID_FROM_AUTH_USERS'
  and guild_id = '1234567890';
```

Example for manually granting full guild access without waiting for the OAuth sync:

```sql

insert into public.discord_guilds (guild_id, name)
values ('1234567890', 'My Guild')
on conflict (guild_id) do update set name = excluded.name;

insert into public.guild_memberships (user_id, guild_id, role, can_read_queue, can_control_player)
values ('USER_UUID_FROM_AUTH_USERS', '1234567890', 'dj', true, true)
on conflict (user_id, guild_id)
do update set role = excluded.role,
  can_read_queue = excluded.can_read_queue,
  can_control_player = excluded.can_control_player;
```

## Protected Routes

- `/dashboard/*` requires login.
- `/dashboard/*` requires global platform access.
- `/api/bot/*` requires global platform access, except `/api/bot/health`.
- Command routes still require guild permission.
- Internal bot routes require `BOT_API_TOKEN`, except `/health`.

Users who can authenticate with Discord but are not present in `platform_allowed_users` are redirected to `/access-denied`.

## VPS

On a VPS, prefer keeping the bot accessible only through loopback:

```env
API_HOST=127.0.0.1
API_PORT=5000
BOT_INTERNAL_API_URL=http://127.0.0.1:5000
```

If Docker is used, publish the bot port only on `127.0.0.1` or place the bot and web app on the same internal Docker network.
