import { NextResponse } from "next/server";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { getAccessStatusCode, getPlaylistAccess, hasPlaylistAccess } from "@/lib/playlists/permissions";
import { invalidatePlaylists } from "@/lib/playlists/queries";
import { jsonError, toPlaylistCollaborator } from "@/lib/playlists/responses";
import { getCollaboratorRole, getRequiredString, isUuid } from "@/lib/playlists/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PlaylistCollaboratorRow } from "@/types/playlists";

const collaboratorSelect = "playlist_id, user_id, role, created_at";

type RouteContext = {
  params: Promise<{
    playlistId: string;
  }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { playlistId } = await context.params;

  if (!isUuid(playlistId)) {
    return jsonError("INVALID_PLAYLIST_ID", "A valid playlist id is required.", 400);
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
    return jsonError("FORBIDDEN", "Only the playlist owner can list collaborators.", 403);
  }

  const { data, error } = await createSupabaseAdminClient()
    .from("playlist_collaborators")
    .select(collaboratorSelect)
    .eq("playlist_id", playlistId)
    .order("created_at", { ascending: false });

  if (error) {
    return jsonError("PLAYLIST_COLLABORATORS_LOAD_FAILED", "Failed to load playlist collaborators.", 500);
  }

  return NextResponse.json({
    ok: true,
    data: {
      collaborators: ((data ?? []) as PlaylistCollaboratorRow[]).map(toPlaylistCollaborator),
    },
  });
}

export async function POST(request: Request, context: RouteContext) {
  const { playlistId } = await context.params;

  if (!isUuid(playlistId)) {
    return jsonError("INVALID_PLAYLIST_ID", "A valid playlist id is required.", 400);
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
    return jsonError("FORBIDDEN", "Only the playlist owner can add collaborators.", 403);
  }

  const body = await request.json().catch(() => null);
  const userId = getRequiredString(body, "userId", 64);
  const role = getCollaboratorRole(body);

  if (!userId || !isUuid(userId)) {
    return jsonError("INVALID_COLLABORATOR_USER", "A valid collaborator user id is required.", 400);
  }

  if (userId === auth.context.user.id) {
    return jsonError("INVALID_COLLABORATOR_USER", "Playlist owners do not need to be added as collaborators.", 400);
  }

  if (!role) {
    return jsonError("INVALID_COLLABORATOR_ROLE", "Collaborator role must be viewer or editor.", 400);
  }

  const { data, error } = await createSupabaseAdminClient()
    .from("playlist_collaborators")
    .upsert(
      {
        playlist_id: playlistId,
        role,
        user_id: userId,
      },
      { onConflict: "playlist_id,user_id" },
    )
    .select(collaboratorSelect)
    .single();

  invalidatePlaylists(playlistId);

  if (error) {
    return jsonError("PLAYLIST_COLLABORATOR_SAVE_FAILED", "Failed to save playlist collaborator.", 500);
  }

  return NextResponse.json(
    {
      ok: true,
      data: {
        collaborator: toPlaylistCollaborator(data as PlaylistCollaboratorRow),
      },
    },
    { status: 201 },
  );
}
