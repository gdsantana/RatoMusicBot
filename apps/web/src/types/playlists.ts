export type PlaylistAccess = "owner" | "editor" | "viewer";

export type PlaylistVisibility = "private" | "shared";

export type PlaylistRow = {
  created_at: string;
  description: string | null;
  id: string;
  items_count: number;
  name: string;
  owner_id: string;
  updated_at: string;
  visibility: PlaylistVisibility;
};

export type PlaylistSummary = {
  access: PlaylistAccess;
  createdAt: string;
  description: string | null;
  id: string;
  itemsCount: number;
  name: string;
  ownerId: string;
  updatedAt: string;
  visibility: PlaylistVisibility;
};

export type PlaylistItemRow = {
  added_by: string | null;
  created_at: string;
  duration: string | null;
  id: string;
  name: string;
  playlist_id: string;
  position: number;
  thumbnail_url: string;
  updated_at: string;
  youtube_url: string;
  youtube_video_id: string | null;
};

export type PlaylistItem = {
  addedBy: string | null;
  createdAt: string;
  duration: string | null;
  id: string;
  name: string;
  playlistId: string;
  position: number;
  thumbnailUrl: string;
  updatedAt: string;
  youtubeUrl: string;
  youtubeVideoId: string | null;
};

export type PlaylistCollaboratorRole = "viewer" | "editor";

export type PlaylistCollaboratorRow = {
  created_at: string;
  playlist_id: string;
  role: PlaylistCollaboratorRole;
  user_id: string;
};

export type PlaylistCollaborator = {
  createdAt: string;
  playlistId: string;
  role: PlaylistCollaboratorRole;
  userId: string;
};

export type PlaylistPagination = {
  hasMore: boolean;
  limit: number;
  offset: number;
};

export type PlaylistsPage = {
  pagination: PlaylistPagination;
  playlists: PlaylistSummary[];
};

export type PlaylistItemsPage = {
  access: PlaylistAccess;
  items: PlaylistItem[];
  pagination: PlaylistPagination;
};

export type PlaylistApiErrorResponse = {
  ok: false;
  error: {
    code: string;
    message: string;
  };
};
