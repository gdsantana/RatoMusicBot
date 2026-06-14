create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.discord_guilds (
  guild_id text primary key,
  name text not null,
  icon_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.guild_memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  guild_id text not null references public.discord_guilds(guild_id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'dj', 'viewer')),
  can_read_queue boolean not null default true,
  can_control_player boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, guild_id)
);

create table if not exists public.command_audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  guild_id text not null,
  command text not null,
  status text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.discord_guilds enable row level security;
alter table public.guild_memberships enable row level security;
alter table public.command_audit_logs enable row level security;

grant select, update on table public.profiles to authenticated;
grant select on table public.discord_guilds to authenticated;
grant select on table public.guild_memberships to authenticated;
grant select, insert on table public.command_audit_logs to authenticated;
grant usage, select on all sequences in schema public to authenticated;

grant select, insert, update, delete on table public.profiles to service_role;
grant select, insert, update, delete on table public.discord_guilds to service_role;
grant select, insert, update, delete on table public.guild_memberships to service_role;
grant select, insert, update, delete on table public.command_audit_logs to service_role;
grant usage, select on all sequences in schema public to service_role;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
on public.profiles
for select to authenticated
using ((select auth.uid()) = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
on public.profiles
for update to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

drop policy if exists "Users can read own memberships" on public.guild_memberships;
create policy "Users can read own memberships"
on public.guild_memberships
for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Members can read allowed guilds" on public.discord_guilds;
create policy "Members can read allowed guilds"
on public.discord_guilds
for select to authenticated
using (
  exists (
    select 1
    from public.guild_memberships gm
    where gm.guild_id = discord_guilds.guild_id
      and gm.user_id = (select auth.uid())
  )
);

drop policy if exists "Members can read audit logs from allowed guilds" on public.command_audit_logs;
create policy "Members can read audit logs from allowed guilds"
on public.command_audit_logs
for select to authenticated
using (
  exists (
    select 1
    from public.guild_memberships gm
    where gm.guild_id = command_audit_logs.guild_id
      and gm.user_id = (select auth.uid())
  )
);

drop policy if exists "Users can insert own command audit logs" on public.command_audit_logs;
create policy "Users can insert own command audit logs"
on public.command_audit_logs
for insert to authenticated
with check ((select auth.uid()) = user_id);

create index if not exists guild_memberships_user_id_idx on public.guild_memberships (user_id);
create index if not exists guild_memberships_guild_id_idx on public.guild_memberships (guild_id);
create index if not exists command_audit_logs_user_id_idx on public.command_audit_logs (user_id);
create index if not exists command_audit_logs_guild_id_idx on public.command_audit_logs (guild_id);
