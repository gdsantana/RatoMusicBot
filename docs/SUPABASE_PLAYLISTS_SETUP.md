# Supabase Playlists Setup

This document describes how to apply and validate the playlist backend schema used by the web app.

## Scope

The playlist feature stores user-level playlists in Supabase. Playlists are not linked to Discord guilds.

The schema adds:

- `public.playlists`
- `public.playlist_collaborators`
- `public.playlist_items`

The Discord bot remains responsible only for playback. The web app API stores playlists and sends saved YouTube links to the bot when playback is requested.

## Prerequisites

Required environment variables for the web app:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY`

Required existing Supabase setup:

- Discord OAuth login is configured.
- `public.platform_allowed_users` exists.
- Authenticated users can access the dashboard.

## Apply The Migration

The playlist schema is defined in:

```txt
supabase/migrations/0003_user_playlists.sql
```

Preferred flow with Supabase CLI:

```bash
supabase db push
```

Alternative dashboard flow:

1. Open the Supabase dashboard.
2. Go to SQL Editor.
3. Copy the SQL from `supabase/migrations/0003_user_playlists.sql`.
4. Run the SQL against the target project.

The migration does the following:

- Enables `pg_trgm` for fast `ilike '%search%'` queries on item names.
- Creates playlist tables.
- Enables RLS on all playlist tables.
- Grants table access to `authenticated` and `service_role`.
- Creates ownership and collaborator policies.
- Creates indexes for owner lookup, collaborators, item pagination and name search.

## Table Relationships

```txt
auth.users.id
  -> playlists.owner_id

playlists.id
  -> playlist_items.playlist_id
  -> playlist_collaborators.playlist_id

auth.users.id
  -> playlist_items.added_by
  -> playlist_collaborators.user_id
```

## Access Model

Playlist access is user-level:

- `owner`: user in `playlists.owner_id`.
- `editor`: user in `playlist_collaborators` with `role = 'editor'`.
- `viewer`: user in `playlist_collaborators` with `role = 'viewer'`.

Permissions:

- Owners can read, update and delete playlists.
- Owners can manage collaborators.
- Owners and editors can add/remove playlist items.
- Owners, editors and viewers can list playlist items.

Deleting a playlist removes related `playlist_items` and `playlist_collaborators` through `on delete cascade`. The UI must show a confirmation modal with the current `items_count` before deleting a playlist.

The app routes perform explicit permission checks server-side. RLS is still enabled as defense in depth for direct Data API access.

## Performance Notes

Playlist item list endpoints must use pagination. Do not load all items for large playlists.

Important indexes:

```sql
playlist_items_playlist_position_idx -- list items by playlist and position
playlist_items_name_trgm_idx         -- search item names with ilike
playlist_collaborators_user_id_idx   -- list shared playlists for a user
playlists_owner_id_idx               -- list owned playlists
```

The `playlists.items_count` field is denormalized. The backend increments/decrements it when adding/removing items so playlist lists do not need expensive counts.

## Validation Checklist

After applying the migration:

1. Login to the dashboard with an allowed user.
2. Create a playlist through `POST /api/playlists`.
3. Confirm `GET /api/playlists` returns the created playlist.
4. Add an item through `POST /api/playlists/:playlistId/items`.
5. Confirm `GET /api/playlists/:playlistId/items` returns the item.
6. Confirm `GET /api/playlists/:playlistId/items?search=<term>` filters by item `name`.
7. Add a collaborator through `POST /api/playlists/:playlistId/collaborators`.
8. Login as the collaborator and confirm the playlist is visible.
9. Remove the collaborator and confirm access is blocked.
10. Delete the playlist and confirm related items/collaborators are removed by cascade.

## Troubleshooting

### Table is inaccessible through the API

Check that the table is exposed by Supabase Data API settings and that grants exist for `authenticated`. RLS controls rows, not table exposure.

### Insert returns no rows or fails with permission errors

Confirm the user is authenticated and that the row ownership fields match the current user. For playlist creation, `owner_id` must be the authenticated user id.

### Shared playlist is not visible

Check `playlist_collaborators` for the expected `(playlist_id, user_id)` row.

### Search is slow

Confirm `pg_trgm` exists and `playlist_items_name_trgm_idx` was created.

### `items_count` looks incorrect

The backend updates `items_count` when items are added or removed. If manual SQL changes were made, recalculate with:

```sql
update public.playlists p
set items_count = coalesce(i.count, 0), updated_at = now()
from (
  select playlist_id, count(*)::integer
  from public.playlist_items
  group by playlist_id
) i
where p.id = i.playlist_id;
```

For playlists with no items after manual changes:

```sql
update public.playlists p
set items_count = 0, updated_at = now()
where not exists (
  select 1
  from public.playlist_items i
  where i.playlist_id = p.id
);
```
