import { NextResponse } from "next/server";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { getAccessStatusCode, getPlaylistAccess, hasPlaylistAccess } from "@/lib/playlists/permissions";
import { invalidatePlaylists, listPlaylistItems, playlistItemSelect } from "@/lib/playlists/queries";
import { jsonError, toPlaylistItem } from "@/lib/playlists/responses";
import { DEFAULT_ITEM_LIMIT, getRequiredString, isUuid, parsePagination, parseSearch } from "@/lib/playlists/validation";
import { getYouTubeVideoId, resolveYouTubeVideoMetadata } from "@/lib/playlists/youtube";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PlaylistItemRow } from "@/types/playlists";

type RouteContext = {
  params: Promise<{
    playlistId: string;
  }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { playlistId } = await context.params;

  if (!isUuid(playlistId)) {
    return jsonError("INVALID_PLAYLIST_ID", "A valid playlist id is required.", 400);
  }

  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    return auth.response;
  }

  try {
    const result = await listPlaylistItems(auth.context, playlistId, {
      ...parsePagination(request.url, DEFAULT_ITEM_LIMIT),
      search: parseSearch(request.url),
    });

    return result.ok
      ? NextResponse.json({ ok: true, data: result.data })
      : jsonError(result.code, result.message, getAccessStatusCode(result.code));
  } catch (error) {
    console.warn("[Playlist Items Load Failed]", error instanceof Error ? error.message : error);
    return jsonError("PLAYLIST_ITEMS_LOAD_FAILED", "Failed to load playlist items.", 500);
  }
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

  if (!hasPlaylistAccess(access.access, "editor")) {
    return jsonError("FORBIDDEN", "You need editor access to add playlist items.", 403);
  }

  const body = await request.json().catch(() => null);
  const youtubeUrl = getRequiredString(body, "youtubeUrl", 2048);

  if (!youtubeUrl) {
    return jsonError("INVALID_YOUTUBE_URL", "A YouTube URL is required.", 400);
  }

  const youtubeVideoId = getYouTubeVideoId(youtubeUrl);

  if (!youtubeVideoId) {
    return jsonError("INVALID_YOUTUBE_URL", "A valid YouTube video URL is required.", 400);
  }

  const metadata = await resolveYouTubeVideoMetadata(youtubeUrl, youtubeVideoId);

  const supabase = createSupabaseAdminClient();
  const { data: lastItems, error: positionError } = await supabase
    .from("playlist_items")
    .select("position")
    .eq("playlist_id", playlistId)
    .order("position", { ascending: false })
    .limit(1);

  if (positionError) {
    return jsonError("PLAYLIST_ITEM_POSITION_FAILED", "Failed to calculate playlist item position.", 500);
  }

  const lastPosition = ((lastItems ?? [])[0] as { position?: number } | undefined)?.position ?? -1;
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("playlist_items")
    .insert({
      added_by: auth.context.user.id,
      duration: metadata.duration,
      name: metadata.title,
      playlist_id: playlistId,
      position: lastPosition + 1,
      thumbnail_url: metadata.thumbnailUrl,
      updated_at: now,
      youtube_url: youtubeUrl,
      youtube_video_id: youtubeVideoId,
    })
    .select(playlistItemSelect)
    .single();

  if (error) {
    return jsonError("PLAYLIST_ITEM_CREATE_FAILED", "Failed to add playlist item.", 500);
  }

  const { error: countError } = await supabase
    .from("playlists")
    .update({
      items_count: access.playlist.items_count + 1,
      updated_at: now,
    })
    .eq("id", playlistId);

  invalidatePlaylists(playlistId);

  if (countError) {
    return jsonError("PLAYLIST_COUNT_UPDATE_FAILED", "Playlist item was added, but item count could not be updated.", 500);
  }

  return NextResponse.json(
    {
      ok: true,
      data: {
        item: toPlaylistItem(data as PlaylistItemRow),
      },
    },
    { status: 201 },
  );
}
