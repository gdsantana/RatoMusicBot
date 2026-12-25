import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlaylistAccess, PlaylistCollaboratorRow, PlaylistRow } from "@/types/playlists";

export const playlistSelect = "id, owner_id, name, description, visibility, items_count, created_at, updated_at";
/** Filter `playlist_collaborators.user_id` by the current user when selecting this. */
export const playlistWithRoleSelect = `${playlistSelect}, playlist_collaborators(role)`;
export type PlaylistWithRoleRow = PlaylistRow & { playlist_collaborators: Pick<PlaylistCollaboratorRow, "role">[] };

export type PlaylistAccessResult =
  | {
      ok: true;
      access: PlaylistAccess;
      playlist: PlaylistRow;
    }
  | {
      ok: false;
      code: "PLAYLIST_NOT_FOUND" | "FORBIDDEN" | "PERMISSION_CHECK_FAILED";
      message: string;
    };

export type PlaylistAccessErrorCode = "PLAYLIST_NOT_FOUND" | "FORBIDDEN" | "PERMISSION_CHECK_FAILED";

const accessRank: Record<PlaylistAccess, number> = {
  viewer: 1,
  editor: 2,
  owner: 3,
};

/** Loads the playlist and the role of the user in one request. Row level security hides other playlists. */
export async function getPlaylistAccess(
  supabase: SupabaseClient,
  playlistId: string,
  userId: string,
): Promise<PlaylistAccessResult> {
  const { data, error } = await supabase
    .from("playlists")
    .select(playlistWithRoleSelect)
    .eq("id", playlistId)
    .eq("playlist_collaborators.user_id", userId)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      code: "PERMISSION_CHECK_FAILED",
      message: `Failed to load playlist: ${error.message}`,
    };
  }

  if (!data) {
    return {
      ok: false,
      code: "PLAYLIST_NOT_FOUND",
      message: "Playlist was not found.",
    };
  }

  const playlist = data as PlaylistWithRoleRow;
  const access = getRowAccess(playlist, userId);

  if (!access) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "You do not have access to this playlist.",
    };
  }

  return { ok: true, access, playlist };
}

export function getRowAccess(playlist: PlaylistWithRoleRow, userId: string): PlaylistAccess | null {
  return playlist.owner_id === userId ? "owner" : playlist.playlist_collaborators[0]?.role ?? null;
}

export function hasPlaylistAccess(access: PlaylistAccess, requiredAccess: PlaylistAccess): boolean {
  return accessRank[access] >= accessRank[requiredAccess];
}

export function getAccessStatusCode(code: PlaylistAccessErrorCode): number {
  switch (code) {
    case "PLAYLIST_NOT_FOUND":
      return 404;
    case "FORBIDDEN":
      return 403;
    case "PERMISSION_CHECK_FAILED":
      return 500;
  }
}
