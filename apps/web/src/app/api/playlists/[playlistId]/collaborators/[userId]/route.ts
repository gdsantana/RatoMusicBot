import { NextResponse } from "next/server";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { getAccessStatusCode, getPlaylistAccess, hasPlaylistAccess } from "@/lib/playlists/permissions";
import { invalidatePlaylists } from "@/lib/playlists/queries";
import { jsonError, toPlaylistCollaborator } from "@/lib/playlists/responses";
import { getCollaboratorRole, isUuid } from "@/lib/playlists/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PlaylistCollaboratorRow } from "@/types/playlists";

const collaboratorSelect = "playlist_id, user_id, role, created_at";

type RouteContext = {
  params: Promise<{
    playlistId: string;
    userId: string;
  }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const { playlistId, userId } = await context.params;

  if (!isUuid(playlistId)) {
    return jsonError("INVALID_PLAYLIST_ID", "A valid playlist id is required.", 400);
  }

  if (!isUuid(userId)) {
    return jsonError("INVALID_COLLABORATOR_USER", "A valid collaborator user id is required.", 400);
  }

  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    return auth.response;
  }

  const access = await getPlaylistAccess(auth.context.supabase, playlistId, auth.context.user.id);

  if (!access.ok) {
    return jsonError(access.code, access.message, getAccessStatusCode(access.code));
  }

  if (!hasPlaylistAccess(access.access, "owner")) {
    return jsonError("FORBIDDEN", "Only the playlist owner can update collaborators.", 403);
  }

  if (userId === auth.context.user.id) {
    return jsonError("INVALID_COLLABORATOR_USER", "Playlist owners do not need collaborator roles.", 400);
  }

  const role = getCollaboratorRole(await request.json().catch(() => null));

  if (!role) {
    return jsonError("INVALID_COLLABORATOR_ROLE", "Collaborator role must be viewer or editor.", 400);
  }

  const { data, error } = await createSupabaseAdminClient()
    .from("playlist_collaborators")
    .update({ role })
    .eq("playlist_id", playlistId)
    .eq("user_id", userId)
    .select(collaboratorSelect)
    .maybeSingle();

  invalidatePlaylists(playlistId);

  if (error) {
    return jsonError("PLAYLIST_COLLABORATOR_UPDATE_FAILED", "Failed to update playlist collaborator.", 500);
  }

  if (!data) {
    return jsonError("PLAYLIST_COLLABORATOR_NOT_FOUND", "Playlist collaborator was not found.", 404);
  }

  return NextResponse.json({
    ok: true,
    data: {
      collaborator: toPlaylistCollaborator(data as PlaylistCollaboratorRow),
    },
  });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { playlistId, userId } = await context.params;

  if (!isUuid(playlistId)) {
    return jsonError("INVALID_PLAYLIST_ID", "A valid playlist id is required.", 400);
  }

  if (!isUuid(userId)) {
    return jsonError("INVALID_COLLABORATOR_USER", "A valid collaborator user id is required.", 400);
  }

  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    return auth.response;
  }

  const access = await getPlaylistAccess(auth.context.supabase, playlistId, auth.context.user.id);

  if (!access.ok) {
    return jsonError(access.code, access.message, getAccessStatusCode(access.code));
  }

  if (!hasPlaylistAccess(access.access, "owner")) {
    return jsonError("FORBIDDEN", "Only the playlist owner can remove collaborators.", 403);
  }

  const { data, error } = await createSupabaseAdminClient()
    .from("playlist_collaborators")
    .delete()
    .eq("playlist_id", playlistId)
    .eq("user_id", userId)
    .select(collaboratorSelect)
    .maybeSingle();

  invalidatePlaylists(playlistId);

  if (error) {
    return jsonError("PLAYLIST_COLLABORATOR_DELETE_FAILED", "Failed to remove playlist collaborator.", 500);
  }

  if (!data) {
    return jsonError("PLAYLIST_COLLABORATOR_NOT_FOUND", "Playlist collaborator was not found.", 404);
  }

  return NextResponse.json({
    ok: true,
    data: {
      collaborator: toPlaylistCollaborator(data as PlaylistCollaboratorRow),
    },
  });
}
