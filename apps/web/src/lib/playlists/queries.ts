import "server-only";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getPlaylistAccess, getRowAccess, playlistWithRoleSelect, type PlaylistAccessResult, type PlaylistWithRoleRow } from "@/lib/playlists/permissions";
import { toPlaylistItem, toPlaylistSummary } from "@/lib/playlists/responses";
import type { PaginationInput } from "@/lib/playlists/validation";
import { TtlCache } from "@/lib/ttl-cache";
import type { PlaylistItemRow, PlaylistItemsPage, PlaylistsPage } from "@/types/playlists";

export const playlistItemSelect = "id, playlist_id, added_by, youtube_url, youtube_video_id, name, thumbnail_url, duration, position, created_at, updated_at";

type PlaylistItemsResult = { ok: true; data: PlaylistItemsPage } | Extract<PlaylistAccessResult, { ok: false }>;
type ReadContext = { supabase: SupabaseClient; user: User };
type ReadInput = PaginationInput & { search: string | null };

// Every write goes through this server and clears the cache. The TTL only covers edits made directly in Supabase.
const PLAYLIST_TTL_MS = 30_000;
const shared = globalThis as typeof globalThis & {
  __ratoPlaylistsCache?: TtlCache<PlaylistsPage>;
  __ratoPlaylistItemsCache?: TtlCache<PlaylistItemsResult>;
};
const playlistsCache = (shared.__ratoPlaylistsCache ??= new TtlCache<PlaylistsPage>({ maxEntries: 500, ttlMs: PLAYLIST_TTL_MS }));
const itemsCache = (shared.__ratoPlaylistItemsCache ??= new TtlCache<PlaylistItemsResult>({
  maxEntries: 500,
  shouldStore: (result) => result.ok,
  ttlMs: PLAYLIST_TTL_MS,
}));

export function clearPlaylistCache(): void {
  playlistsCache.clear();
  itemsCache.clear();
}

/** The caller must have checked platform access. */
export function listPlaylists({ supabase, user }: ReadContext, { limit, offset, search }: ReadInput): Promise<PlaylistsPage> {
  return playlistsCache.get(JSON.stringify([user.id, limit, offset, search]), async () => {
    let query = supabase
      .from("playlists")
      .select(playlistWithRoleSelect)
      .eq("playlist_collaborators.user_id", user.id)
      .order("updated_at", { ascending: false })
      .range(offset, offset + limit);

    if (search) {
      query = query.ilike("name", `%${search}%`);
    }

    const { data, error } = await query;
    if (error) throw new Error(`Failed to load playlists: ${error.message}`);
    const rows = data as PlaylistWithRoleRow[];

    return {
      pagination: { hasMore: rows.length > limit, limit, offset },
      playlists: rows.slice(0, limit).map((row) => toPlaylistSummary(row, getRowAccess(row, user.id) ?? "viewer")),
    };
  });
}

/** The caller must have checked platform access. */
export function listPlaylistItems({ supabase, user }: ReadContext, playlistId: string, { limit, offset, search }: ReadInput): Promise<PlaylistItemsResult> {
  return itemsCache.get(JSON.stringify([user.id, playlistId, limit, offset, search]), async () => {
    let query = supabase
      .from("playlist_items")
      .select(playlistItemSelect)
      .eq("playlist_id", playlistId)
      .order("position", { ascending: true })
      .range(offset, offset + limit);

    if (search) {
      query = query.ilike("name", `%${search}%`);
    }

    // Row level security also protects the items, so both reads can run together.
    const [access, { data, error }] = await Promise.all([getPlaylistAccess(supabase, playlistId, user.id), query]);
    if (!access.ok) return access;
    if (error) throw new Error(`Failed to load playlist items: ${error.message}`);
    const rows = data as PlaylistItemRow[];

    return {
      ok: true,
      data: {
        access: access.access,
        items: rows.slice(0, limit).map(toPlaylistItem),
        pagination: { hasMore: rows.length > limit, limit, offset },
      },
    };
  });
}
