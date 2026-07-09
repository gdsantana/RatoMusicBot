create extension if not exists pg_trgm;

create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  description text,
  visibility text not null default 'private' check (visibility in ('private', 'shared')),
  items_count integer not null default 0 check (items_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.playlist_collaborators (
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'viewer' check (role in ('viewer', 'editor')),
  created_at timestamptz not null default now(),
  primary key (playlist_id, user_id)
);

create table if not exists public.playlist_items (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  youtube_url text not null check (length(trim(youtube_url)) > 0),
  youtube_video_id text,
  name text not null check (length(trim(name)) > 0),
  thumbnail_url text not null check (length(trim(thumbnail_url)) > 0),
  duration text,
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.playlists enable row level security;
alter table public.playlist_collaborators enable row level security;
alter table public.playlist_items enable row level security;

grant select, insert, update, delete on table public.playlists to authenticated;
grant select, insert, update, delete on table public.playlist_collaborators to authenticated;
grant select, insert, update, delete on table public.playlist_items to authenticated;

grant select, insert, update, delete on table public.playlists to service_role;
grant select, insert, update, delete on table public.playlist_collaborators to service_role;
grant select, insert, update, delete on table public.playlist_items to service_role;

drop policy if exists "Users can read owned or shared playlists" on public.playlists;
create policy "Users can read owned or shared playlists"
on public.playlists
for select to authenticated
using (
  owner_id = (select auth.uid())
  or exists (
    select 1
    from public.playlist_collaborators pc
    where pc.playlist_id = playlists.id
      and pc.user_id = (select auth.uid())
  )
);

drop policy if exists "Users can create own playlists" on public.playlists;
create policy "Users can create own playlists"
on public.playlists
for insert to authenticated
with check (owner_id = (select auth.uid()));

drop policy if exists "Owners can update playlists" on public.playlists;
create policy "Owners can update playlists"
on public.playlists
for update to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

drop policy if exists "Owners can delete playlists" on public.playlists;
create policy "Owners can delete playlists"
on public.playlists
for delete to authenticated
using (owner_id = (select auth.uid()));

drop policy if exists "Users can read own collaborator rows" on public.playlist_collaborators;
create policy "Users can read own collaborator rows"
on public.playlist_collaborators
for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Owners can create collaborators" on public.playlist_collaborators;
create policy "Owners can create collaborators"
on public.playlist_collaborators
for insert to authenticated
with check (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_collaborators.playlist_id
      and p.owner_id = (select auth.uid())
  )
);

drop policy if exists "Owners can update collaborators" on public.playlist_collaborators;
create policy "Owners can update collaborators"
on public.playlist_collaborators
for update to authenticated
using (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_collaborators.playlist_id
      and p.owner_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_collaborators.playlist_id
      and p.owner_id = (select auth.uid())
  )
);

drop policy if exists "Owners can delete collaborators" on public.playlist_collaborators;
create policy "Owners can delete collaborators"
on public.playlist_collaborators
for delete to authenticated
using (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_collaborators.playlist_id
      and p.owner_id = (select auth.uid())
  )
);

drop policy if exists "Users can read accessible playlist items" on public.playlist_items;
create policy "Users can read accessible playlist items"
on public.playlist_items
for select to authenticated
using (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_items.playlist_id
      and (
        p.owner_id = (select auth.uid())
        or exists (
          select 1
          from public.playlist_collaborators pc
          where pc.playlist_id = p.id
            and pc.user_id = (select auth.uid())
        )
      )
  )
);

drop policy if exists "Editors can create playlist items" on public.playlist_items;
create policy "Editors can create playlist items"
on public.playlist_items
for insert to authenticated
with check (
  added_by = (select auth.uid())
  and exists (
    select 1
    from public.playlists p
    where p.id = playlist_items.playlist_id
      and (
        p.owner_id = (select auth.uid())
        or exists (
          select 1
          from public.playlist_collaborators pc
          where pc.playlist_id = p.id
            and pc.user_id = (select auth.uid())
            and pc.role = 'editor'
        )
      )
  )
);

drop policy if exists "Editors can update playlist items" on public.playlist_items;
create policy "Editors can update playlist items"
on public.playlist_items
for update to authenticated
using (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_items.playlist_id
      and (
        p.owner_id = (select auth.uid())
        or exists (
          select 1
          from public.playlist_collaborators pc
          where pc.playlist_id = p.id
            and pc.user_id = (select auth.uid())
            and pc.role = 'editor'
        )
      )
  )
)
with check (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_items.playlist_id
      and (
        p.owner_id = (select auth.uid())
        or exists (
          select 1
          from public.playlist_collaborators pc
          where pc.playlist_id = p.id
            and pc.user_id = (select auth.uid())
            and pc.role = 'editor'
        )
      )
  )
);

drop policy if exists "Editors can delete playlist items" on public.playlist_items;
create policy "Editors can delete playlist items"
on public.playlist_items
for delete to authenticated
using (
  exists (
    select 1
    from public.playlists p
    where p.id = playlist_items.playlist_id
      and (
        p.owner_id = (select auth.uid())
        or exists (
          select 1
          from public.playlist_collaborators pc
          where pc.playlist_id = p.id
            and pc.user_id = (select auth.uid())
            and pc.role = 'editor'
        )
      )
  )
);

create index if not exists playlists_owner_id_idx
on public.playlists (owner_id);

create index if not exists playlists_updated_at_idx
on public.playlists (updated_at desc);

create index if not exists playlist_collaborators_user_id_idx
on public.playlist_collaborators (user_id);

create index if not exists playlist_collaborators_playlist_id_idx
on public.playlist_collaborators (playlist_id);

create index if not exists playlist_items_playlist_position_idx
on public.playlist_items (playlist_id, position);

create index if not exists playlist_items_playlist_created_at_idx
on public.playlist_items (playlist_id, created_at desc);

create index if not exists playlist_items_youtube_video_id_idx
on public.playlist_items (youtube_video_id);

create index if not exists playlist_items_name_trgm_idx
on public.playlist_items
using gin (name gin_trgm_ops);
