import { NextResponse } from "next/server";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { getAccessStatusCode, getPlaylistAccess, hasPlaylistAccess } from "@/lib/playlists/permissions";
import { invalidatePlaylists, playlistItemSelect } from "@/lib/playlists/queries";
import { jsonError, toPlaylistItem } from "@/lib/playlists/responses";
import { isUuid } from "@/lib/playlists/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PlaylistItemRow } from "@/types/playlists";

type RouteContext = {
  params: Promise<{
    itemId: string;
    playlistId: string;
  }>;
};

export async function DELETE(_request: Request, context: RouteContext) {
  const { itemId, playlistId } = await context.params;

  if (!isUuid(playlistId)) {
    return jsonError("INVALID_PLAYLIST_ID", "A valid playlist id is required.", 400);
  }

  if (!isUuid(itemId)) {
    return jsonError("INVALID_PLAYLIST_ITEM_ID", "A valid playlist item id is required.", 400);
  }

  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    return auth.response;
  }

  const access = await getPlaylistAccess(auth.context.supabase, playlistId, auth.context.user.id);

  if (!access.ok) {
    return jsonError(access.code, access.message, getAccessStatusCode(access.code));
  }

  if (!hasPlaylistAccess(access.access, "editor")) {
    return jsonError("FORBIDDEN", "You need editor access to remove playlist items.", 403);
  }

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("playlist_items")
    .delete()
    .eq("id", itemId)
    .eq("playlist_id", playlistId)
    .select(playlistItemSelect)
    .maybeSingle();

  if (error) {
    return jsonError("PLAYLIST_ITEM_DELETE_FAILED", "Failed to remove playlist item.", 500);
  }

  if (!data) {
    return jsonError("PLAYLIST_ITEM_NOT_FOUND", "Playlist item was not found.", 404);
  }

  const { error: countError } = await supabase
    .from("playlists")
    .update({
      items_count: Math.max(access.playlist.items_count - 1, 0),
      updated_at: new Date().toISOString(),
    })
    .eq("id", playlistId);

  invalidatePlaylists(playlistId);

  if (countError) {
    return jsonError("PLAYLIST_COUNT_UPDATE_FAILED", "Playlist item was removed, but item count could not be updated.", 500);
  }

  return NextResponse.json({
    ok: true,
    data: {
      item: toPlaylistItem(data as PlaylistItemRow),
    },
  });
}
