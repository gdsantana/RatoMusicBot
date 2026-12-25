import { NextResponse } from "next/server";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { playlistSelect } from "@/lib/playlists/permissions";
import { invalidatePlaylists, listPlaylists } from "@/lib/playlists/queries";
import { jsonError, toPlaylistSummary } from "@/lib/playlists/responses";
import { getOptionalString, getRequiredString, getVisibility, parsePagination, parseSearch } from "@/lib/playlists/validation";
import type { PlaylistRow } from "@/types/playlists";

export async function GET(request: Request) {
  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    return auth.response;
  }

  try {
    const data = await listPlaylists(auth.context, { ...parsePagination(request.url), search: parseSearch(request.url) });
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    console.warn("[Playlists Load Failed]", error instanceof Error ? error.message : error);
    return jsonError("PLAYLISTS_LOAD_FAILED", "Failed to load playlists.", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const name = getRequiredString(body, "name");

  if (!name) {
    return jsonError("INVALID_PLAYLIST_NAME", "Playlist name is required.", 400);
  }

  const { data, error } = await auth.context.supabase
    .from("playlists")
    .insert({
      description: getOptionalString(body, "description"),
      name,
      owner_id: auth.context.user.id,
      visibility: getVisibility(body),
    })
    .select(playlistSelect)
    .single();

  invalidatePlaylists();

  if (error) {
    return jsonError("PLAYLIST_CREATE_FAILED", "Failed to create playlist.", 500);
  }

  return NextResponse.json(
    {
      ok: true,
      data: {
        playlist: toPlaylistSummary(data as PlaylistRow, "owner"),
      },
    },
    { status: 201 },
  );
}
