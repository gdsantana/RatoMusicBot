import "server-only";

import { NextResponse } from "next/server";
import type {
  PlaylistCollaborator,
  PlaylistCollaboratorRow,
  PlaylistItem,
  PlaylistItemRow,
  PlaylistRow,
  PlaylistSummary,
  PlaylistAccess,
} from "@/types/playlists";

export function jsonError(code: string, message: string, status: number): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message,
      },
    },
    { status },
  );
}

export function toPlaylistSummary(row: PlaylistRow, access: PlaylistAccess): PlaylistSummary {
  return {
    access,
    createdAt: row.created_at,
    description: row.description,
    id: row.id,
    itemsCount: row.items_count,
    name: row.name,
    ownerId: row.owner_id,
    updatedAt: row.updated_at,
    visibility: row.visibility,
  };
}

export function toPlaylistItem(row: PlaylistItemRow): PlaylistItem {
  return {
    addedBy: row.added_by,
    createdAt: row.created_at,
    duration: row.duration,
    id: row.id,
    name: row.name,
    playlistId: row.playlist_id,
    position: row.position,
    thumbnailUrl: row.thumbnail_url,
    updatedAt: row.updated_at,
    youtubeUrl: row.youtube_url,
    youtubeVideoId: row.youtube_video_id,
  };
}

export function toPlaylistCollaborator(row: PlaylistCollaboratorRow): PlaylistCollaborator {
  return {
    createdAt: row.created_at,
    playlistId: row.playlist_id,
    role: row.role,
    userId: row.user_id,
  };
}
