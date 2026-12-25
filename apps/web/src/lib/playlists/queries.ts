import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getPlaylistAccess, getRowAccess, playlistWithRoleSelect, type PlaylistAccessResult, type PlaylistWithRoleRow } from "@/lib/playlists/permissions";
import { toPlaylistItem, toPlaylistSummary } from "@/lib/playlists/responses";
import { PLAYLIST_ITEMS_PAGE_SIZE, type PaginationInput } from "@/lib/playlists/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { TtlCache } from "@/lib/ttl-cache";
import type { PlaylistItemRow, PlaylistItemsPage, PlaylistsPage } from "@/types/playlists";

export const playlistItemSelect = "id, playlist_id, added_by, youtube_url, youtube_video_id, name, thumbnail_url, duration, position, created_at, updated_at";

type ItemsPage = Omit<PlaylistItemsPage, "access">;
type PlaylistItemsResult = { ok: true; data: PlaylistItemsPage } | Extract<PlaylistAccessResult, { ok: false }>;
type ReadContext = { supabase: SupabaseClient; user: { id: string } };
type ReadInput = PaginationInput & { search: string | null };

// Every write goes through this server and drops what it changed. Edits made directly
// in Supabase are found by the background refresh, on the first read after this time.
const REFRESH_AFTER_MS = 30_000;
const TTL_MS = 24 * 60 * 60 * 1000;
const WARM_PLAYLISTS = 200;
const LIBRARY_KEY = "library";
const FIRST_PAGE: ReadInput = { limit: PLAYLIST_ITEMS_PAGE_SIZE, offset: 0, search: null };

const shared = globalThis as typeof globalThis & {
  __ratoPlaylists?: {
    items: TtlCache<ItemsPage>;
    /** All playlists with their collaborators, newest first. Null when they do not fit in one response. */
    library: TtlCache<PlaylistWithRoleRow[] | null>;
    writes: number;
  };
};
const state = (shared.__ratoPlaylists ??= {
  items: new TtlCache({ maxEntries: 1000, refreshAfterMs: REFRESH_AFTER_MS, ttlMs: TTL_MS }),
  library: new TtlCache({ maxEntries: 1, refreshAfterMs: REFRESH_AFTER_MS, ttlMs: TTL_MS }),
  writes: 0,
});

/** Loads the playlists and the first page of the most recent ones, so opening them does not wait for Supabase. */
export async function warmPlaylists(): Promise<void> {
  try {
    const { writes } = state;
    const [, { data, error }] = await Promise.all([
      getLibrary(),
      createSupabaseAdminClient()
        .from("playlists")
        .select(`id, playlist_items(${playlistItemSelect})`)
        .order("updated_at", { ascending: false })
        .limit(WARM_PLAYLISTS)
        .order("position", { ascending: true, referencedTable: "playlist_items" })
        .limit(PLAYLIST_ITEMS_PAGE_SIZE + 1, { referencedTable: "playlist_items" }),
    ]);
    if (error) throw new Error(error.message);
    if (writes !== state.writes) return;

    for (const playlist of data as unknown as { id: string; playlist_items: PlaylistItemRow[] }[]) {
      state.items.set(getItemsKey(playlist.id, FIRST_PAGE), toItemsPage(playlist.playlist_items, FIRST_PAGE));
    }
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
    state.items.deleteWhere((key) => key.startsWith(`${playlistId}:`));
    void getItemsPage(playlistId, FIRST_PAGE).catch(() => {});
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
    const page = await getItemsPage(playlistId, input);
    return { ok: true, data: { access: knownAccess, ...page } };
  }

  // Row level security decides about playlists that are not in memory for this user.
  const [access, page] = await Promise.all([
    getPlaylistAccess(supabase, playlistId, user.id),
    loadItems(supabase, playlistId, input),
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

function getItemsPage(playlistId: string, input: ReadInput): Promise<ItemsPage> {
  return state.items.get(getItemsKey(playlistId, input), () => loadItems(createSupabaseAdminClient(), playlistId, input));
}

async function loadItems(supabase: SupabaseClient, playlistId: string, { limit, offset, search }: ReadInput): Promise<ItemsPage> {
  let query = supabase
    .from("playlist_items")
    .select(playlistItemSelect)
    .eq("playlist_id", playlistId)
    .order("position", { ascending: true })
    .range(offset, offset + limit);

  if (search) query = query.ilike("name", `%${search}%`);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to load playlist items: ${error.message}`);
  return toItemsPage(data as PlaylistItemRow[], { limit, offset });
}

function toItemsPage(rows: PlaylistItemRow[], { limit, offset }: PaginationInput): ItemsPage {
  return { items: rows.slice(0, limit).map(toPlaylistItem), pagination: { hasMore: rows.length > limit, limit, offset } };
}

function getItemsKey(playlistId: string, { limit, offset, search }: ReadInput): string {
  return `${playlistId}:${JSON.stringify([limit, offset, search])}`;
}
