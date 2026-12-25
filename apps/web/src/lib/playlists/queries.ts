import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getPlaylistAccess, getRowAccess, playlistWithRoleSelect, type PlaylistAccessResult, type PlaylistWithRoleRow } from "@/lib/playlists/permissions";
import { toPlaylistItem, toPlaylistSummary } from "@/lib/playlists/responses";
import type { PaginationInput } from "@/lib/playlists/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { TtlCache } from "@/lib/ttl-cache";
import type { PlaylistItem, PlaylistItemRow, PlaylistItemsPage, PlaylistsPage } from "@/types/playlists";

export const playlistItemSelect = "id, playlist_id, added_by, youtube_url, youtube_video_id, name, thumbnail_url, duration, position, created_at, updated_at";

type PlaylistItemsResult = { ok: true; data: PlaylistItemsPage } | Extract<PlaylistAccessResult, { ok: false }>;
type ReadContext = { supabase: SupabaseClient; user: { id: string } };
type ReadInput = PaginationInput & { search: string | null };

// Every write goes through this server and drops what it changed. Edits made directly
// in Supabase are found by the background refresh, on the first read after this time.
const REFRESH_AFTER_MS = 30_000;
const TTL_MS = 24 * 60 * 60 * 1000;
// Tracks kept in memory at startup, and the longest playlist kept in memory.
const MAX_ITEMS = 20_000;
const LIBRARY_KEY = "library";

const shared = globalThis as typeof globalThis & {
  __ratoPlaylists?: {
    /** Every track of a playlist, in order. Null when the playlist is too long. */
    items: TtlCache<PlaylistItem[] | null>;
    /** All playlists with their collaborators, newest first. Null when they do not fit in one response. */
    library: TtlCache<PlaylistWithRoleRow[] | null>;
    writes: number;
  };
};
const state = (shared.__ratoPlaylists ??= {
  items: new TtlCache({ maxEntries: 2000, refreshAfterMs: REFRESH_AFTER_MS, ttlMs: TTL_MS }),
  library: new TtlCache({ maxEntries: 1, refreshAfterMs: REFRESH_AFTER_MS, ttlMs: TTL_MS }),
  writes: 0,
});

/** Loads the playlists and their tracks, so opening them does not wait for Supabase. */
export async function warmPlaylists(): Promise<void> {
  try {
    const { writes } = state;
    const [library, items] = await Promise.all([getLibrary(), loadAllItems()]);
    if (!library || !items || writes !== state.writes) return;

    const itemsByPlaylist = new Map<string, PlaylistItem[]>(library.map((playlist) => [playlist.id, []]));
    for (const item of items) itemsByPlaylist.get(item.playlistId)?.push(item);
    for (const [playlistId, playlistItems] of itemsByPlaylist) state.items.set(playlistId, playlistItems);
  } catch (error) {
    console.warn("[Playlist Warm-up Failed]", error instanceof Error ? error.message : error);
  }
}

/** Call after every write. Loads the changed data again, so the next read finds it. */
export function invalidatePlaylists(playlistId?: string): void {
  state.writes += 1;
  state.library.clear();
  void getLibrary();

  if (playlistId) {
    state.items.delete(playlistId);
    void getItems(playlistId).catch(() => {});
  }
}

/** The caller must have checked platform access. */
export async function listPlaylists({ supabase, user }: ReadContext, { limit, offset, search }: ReadInput): Promise<PlaylistsPage> {
  const library = await getLibrary();
  let rows: PlaylistWithRoleRow[];

  if (library) {
    const term = search?.toLowerCase();
    rows = library
      .filter((row) => getRowAccess(row, user.id) && (!term || row.name.toLowerCase().includes(term)))
      .slice(offset, offset + limit + 1);
  } else {
    let query = supabase
      .from("playlists")
      .select(playlistWithRoleSelect)
      .eq("playlist_collaborators.user_id", user.id)
      .order("updated_at", { ascending: false })
      .range(offset, offset + limit);

    if (search) query = query.ilike("name", `%${search}%`);

    const { data, error } = await query;
    if (error) throw new Error(`Failed to load playlists: ${error.message}`);
    rows = data as PlaylistWithRoleRow[];
  }

  return {
    pagination: { hasMore: rows.length > limit, limit, offset },
    playlists: rows.slice(0, limit).map((row) => toPlaylistSummary(row, getRowAccess(row, user.id) ?? "viewer")),
  };
}

/** The caller must have checked platform access. */
export async function listPlaylistItems({ supabase, user }: ReadContext, playlistId: string, input: ReadInput): Promise<PlaylistItemsResult> {
  const playlist = (await getLibrary())?.find((row) => row.id === playlistId);
  const knownAccess = playlist && getRowAccess(playlist, user.id);

  if (knownAccess) {
    const items = await getItems(playlistId);

    if (items) {
      const { limit, offset, search } = input;
      const term = search?.toLowerCase();
      const matches = term ? items.filter((item) => item.name.toLowerCase().includes(term)) : items;
      return {
        ok: true,
        data: { access: knownAccess, items: matches.slice(offset, offset + limit), pagination: { hasMore: matches.length > offset + limit, limit, offset } },
      };
    }
  }

  // Row level security decides about playlists that are not in memory, or not known to be shared with this user.
  const [access, page] = await Promise.all([
    getPlaylistAccess(supabase, playlistId, user.id),
    loadItemsPage(supabase, playlistId, input),
  ]);
  return access.ok ? { ok: true, data: { access: access.access, ...page } } : access;
}

/** Null, for the next 30 seconds, when it cannot be loaded. Then every read goes through row level security. */
function getLibrary(): Promise<PlaylistWithRoleRow[] | null> {
  return state.library.get(LIBRARY_KEY, async () => {
    try {
      const { count, data, error } = await createSupabaseAdminClient()
        .from("playlists")
        .select(playlistWithRoleSelect, { count: "exact" })
        .order("updated_at", { ascending: false });

      if (error) throw new Error(error.message);
      return count === data.length ? (data as PlaylistWithRoleRow[]) : null;
    } catch (error) {
      console.warn("[Playlist Library Load Failed]", error instanceof Error ? error.message : error);
      return null;
    }
  });
}

function getItems(playlistId: string): Promise<PlaylistItem[] | null> {
  return state.items.get(playlistId, () => loadAllItems(playlistId));
}

/** Reads the tracks of one playlist, or of all of them. Null when there are more than MAX_ITEMS. */
async function loadAllItems(playlistId?: string): Promise<PlaylistItem[] | null> {
  const supabase = createSupabaseAdminClient();
  const items: PlaylistItem[] = [];

  // The API limits rows per response, so long lists take more than one request.
  for (;;) {
    let query = supabase.from("playlist_items").select(playlistItemSelect, { count: "exact" });
    if (playlistId) query = query.eq("playlist_id", playlistId);

    const { count, data, error } = await query
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .range(items.length, items.length + 999);

    if (error) throw new Error(`Failed to load playlist items: ${error.message}`);
    if (count === null || count > MAX_ITEMS) return null;

    items.push(...(data as PlaylistItemRow[]).map(toPlaylistItem));
    if (!data.length || items.length >= count) return items;
  }
}

async function loadItemsPage(supabase: SupabaseClient, playlistId: string, { limit, offset, search }: ReadInput): Promise<Omit<PlaylistItemsPage, "access">> {
  let query = supabase
    .from("playlist_items")
    .select(playlistItemSelect)
    .eq("playlist_id", playlistId)
    .order("position", { ascending: true })
    .range(offset, offset + limit);

  if (search) query = query.ilike("name", `%${search}%`);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to load playlist items: ${error.message}`);
  const rows = data as PlaylistItemRow[];
  return { items: rows.slice(0, limit).map(toPlaylistItem), pagination: { hasMore: rows.length > limit, limit, offset } };
}
