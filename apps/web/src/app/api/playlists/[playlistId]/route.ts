import { NextResponse } from "next/server";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { getAccessStatusCode, getPlaylistAccess, hasPlaylistAccess, playlistSelect } from "@/lib/playlists/permissions";
import { invalidatePlaylists } from "@/lib/playlists/queries";
import { jsonError, toPlaylistSummary } from "@/lib/playlists/responses";
import { getOptionalString, getRequiredString, getVisibility, isUuid } from "@/lib/playlists/validation";
import type { PlaylistRow } from "@/types/playlists";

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

  return NextResponse.json({
    ok: true,
    data: {
      playlist: toPlaylistSummary(access.playlist, access.access),
    },
  });
}

export async function PATCH(request: Request, context: RouteContext) {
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
    return jsonError("FORBIDDEN", "Only the playlist owner can update this playlist.", 403);
  }

  const body = await request.json().catch(() => null);
  const update: Record<string, string | null> = {
    updated_at: new Date().toISOString(),
  };
  const name = getRequiredString(body, "name");

  if (name) {
    update.name = name;
  }

  if (body && typeof body === "object" && "description" in body) {
    update.description = getOptionalString(body, "description");
  }

  if (body && typeof body === "object" && "visibility" in body) {
    update.visibility = getVisibility(body);
  }

  if (Object.keys(update).length === 1) {
    return jsonError("NO_PLAYLIST_CHANGES", "No valid playlist changes were provided.", 400);
  }

  const { data, error } = await auth.context.supabase
    .from("playlists")
    .update(update)
    .eq("id", playlistId)
    .select(playlistSelect)
    .single();

  invalidatePlaylists(playlistId);

  if (error) {
    return jsonError("PLAYLIST_UPDATE_FAILED", "Failed to update playlist.", 500);
  }

  return NextResponse.json({
    ok: true,
    data: {
      playlist: toPlaylistSummary(data as PlaylistRow, "owner"),
    },
  });
}

export async function DELETE(_request: Request, context: RouteContext) {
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
    return jsonError("FORBIDDEN", "Only the playlist owner can delete this playlist.", 403);
  }

  const { error } = await auth.context.supabase.from("playlists").delete().eq("id", playlistId);

  invalidatePlaylists(playlistId);

  if (error) {
    return jsonError("PLAYLIST_DELETE_FAILED", "Failed to delete playlist.", 500);
  }

  return NextResponse.json({
    ok: true,
    data: {
      playlistId,
    },
  });
}
