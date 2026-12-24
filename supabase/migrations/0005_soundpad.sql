-- Custom soundpad sounds: metadata here, audio in the private "soundpad" bucket.
create table public.soundpad_sounds (
  id uuid primary key default gen_random_uuid(),
  guild_id text not null references public.discord_guilds(guild_id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  category text not null check (char_length(trim(category)) between 1 and 30),
  gain real not null default 1 check (gain between 0 and 1),
  duration_ms integer not null check (duration_ms between 1 and 10000),
  size_bytes integer not null check (size_bytes between 1 and 2097152),
  storage_path text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index soundpad_sounds_guild_name_idx
  on public.soundpad_sounds (guild_id, lower(name));

alter table public.soundpad_sounds enable row level security;
revoke all on public.soundpad_sounds from public, anon, authenticated;
grant select on public.soundpad_sounds to authenticated;
grant select, insert, update, delete on public.soundpad_sounds to service_role;

create policy "Guild listeners can read soundpad sounds"
on public.soundpad_sounds
for select to authenticated
using (
  exists (
    select 1
    from public.guild_memberships gm
    where gm.guild_id = soundpad_sounds.guild_id
      and gm.user_id = (select auth.uid())
      and (gm.can_read_queue or gm.can_control_player or gm.role in ('owner', 'admin'))
  )
);

-- No storage.objects policies on purpose: only the web server reads and writes the files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('soundpad', 'soundpad', false, 2097152, array['audio/wav'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
