# Supabase Auth And Dashboard Protection

## Flow

```txt
Browser -> Next.js -> Supabase Auth/RLS -> internal bot API -> Discord
```

- The dashboard login uses Discord OAuth through Supabase.
- The browser calls only Next.js routes under `/api/bot/*`.
- Next.js validates the session with `supabase.auth.getUser()`.
- Next.js validates guild permissions in `public.guild_memberships`.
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
5. Apply the migration at `supabase/migrations/0001_auth_permissions.sql`.

## Authorization

The user must be logged in and have a row in `guild_memberships` to view or control a guild.

| Action | Rule |
| --- | --- |
| List guilds | `guild_memberships.user_id = auth.uid()` |
| View channels | User has a membership in the guild |
| View queue | `can_read_queue = true`, `owner`, or `admin` |
| Player commands | `can_control_player = true`, `owner`, or `admin` |

Example for granting a user DJ access:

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
- `/api/bot/*` requires login, except `/api/bot/health`.
- Command routes still require guild permission.
- Internal bot routes require `BOT_API_TOKEN`, except `/health`.

## VPS

On a VPS, prefer keeping the bot accessible only through loopback:

```env
API_HOST=127.0.0.1
API_PORT=5000
BOT_INTERNAL_API_URL=http://127.0.0.1:5000
```

If Docker is used, publish the bot port only on `127.0.0.1` or place the bot and web app on the same internal Docker network.
