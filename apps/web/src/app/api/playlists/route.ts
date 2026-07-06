import { NextResponse } from "next/server";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { jsonError, toPlaylistSummary } from "@/lib/playlists/responses";
import { getOptionalString, getRequiredString, getVisibility, parsePagination, parseSearch } from "@/lib/playlists/validation";
import type { PlaylistCollaboratorRow, PlaylistRow } from "@/types/playlists";

const playlistSelect = "id, owner_id, name, description, visibility, items_count, created_at, updated_at";

export async function GET(request: Request) {
  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    return auth.response;
  }

  const { limit, offset } = parsePagination(request.url);
  const search = parseSearch(request.url);
  let query = auth.context.supabase
    .from("playlists")
    .select(playlistSelect)
    .order("updated_at", { ascending: false })
    .range(offset, offset + limit);

  if (search) {
    query = query.ilike("name", `%${search}%`);
  }

  const { data, error } = await query;

  if (error) {
    return jsonError("PLAYLISTS_LOAD_FAILED", "Failed to load playlists.", 500);
  }

  const rows = (data ?? []) as PlaylistRow[];
  const pageRows = rows.slice(0, limit);
  const collaboratorPlaylistIds = pageRows.filter((row) => row.owner_id !== auth.context.user.id).map((row) => row.id);
  const collaboratorRoles = new Map<string, PlaylistCollaboratorRow["role"]>();

  if (collaboratorPlaylistIds.length > 0) {
    const { data: collaborators, error: collaboratorsError } = await auth.context.supabase
      .from("playlist_collaborators")
      .select("playlist_id, user_id, role, created_at")
      .eq("user_id", auth.context.user.id)
      .in("playlist_id", collaboratorPlaylistIds);

    if (collaboratorsError) {
      return jsonError("PLAYLIST_ACCESS_LOAD_FAILED", "Failed to load playlist access.", 500);
    }

    for (const collaborator of (collaborators ?? []) as PlaylistCollaboratorRow[]) {
      collaboratorRoles.set(collaborator.playlist_id, collaborator.role);
    }
  }

  return NextResponse.json({
    ok: true,
    data: {
      playlists: pageRows.map((row) => toPlaylistSummary(row, row.owner_id === auth.context.user.id ? "owner" : collaboratorRoles.get(row.id) ?? "viewer")),
      pagination: {
        hasMore: rows.length > limit,
        limit,
        offset,
      },
    },
  });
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
