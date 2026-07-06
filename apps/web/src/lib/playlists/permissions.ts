import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlaylistAccess, PlaylistCollaboratorRow, PlaylistRow } from "@/types/playlists";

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

export async function getPlaylistAccess(
  supabase: SupabaseClient,
  playlistId: string,
  userId: string,
): Promise<PlaylistAccessResult> {
  const { data: playlist, error: playlistError } = await supabase
    .from("playlists")
    .select("id, owner_id, name, description, visibility, items_count, created_at, updated_at")
    .eq("id", playlistId)
    .maybeSingle();

  if (playlistError) {
    return {
      ok: false,
      code: "PERMISSION_CHECK_FAILED",
      message: `Failed to load playlist: ${playlistError.message}`,
    };
  }

  if (!playlist) {
    return {
      ok: false,
      code: "PLAYLIST_NOT_FOUND",
      message: "Playlist was not found.",
    };
  }

  const playlistRow = playlist as PlaylistRow;

  if (playlistRow.owner_id === userId) {
    return { ok: true, access: "owner", playlist: playlistRow };
  }

  const { data: collaborator, error: collaboratorError } = await supabase
    .from("playlist_collaborators")
    .select("playlist_id, user_id, role, created_at")
    .eq("playlist_id", playlistId)
    .eq("user_id", userId)
    .maybeSingle();

  if (collaboratorError) {
    return {
      ok: false,
      code: "PERMISSION_CHECK_FAILED",
      message: `Failed to load playlist collaborator: ${collaboratorError.message}`,
    };
  }

  if (!collaborator) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "You do not have access to this playlist.",
    };
  }

  return {
    ok: true,
    access: (collaborator as PlaylistCollaboratorRow).role,
    playlist: playlistRow,
  };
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
