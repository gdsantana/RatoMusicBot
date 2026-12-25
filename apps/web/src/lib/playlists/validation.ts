import type { PlaylistCollaboratorRole, PlaylistVisibility } from "@/types/playlists";

export const DEFAULT_PLAYLIST_LIMIT = 30;
export const PLAYLIST_PAGE_SIZE = 12;
export const PLAYLIST_ITEMS_PAGE_SIZE = 25;
export const DEFAULT_ITEM_LIMIT = 50;
export const MAX_PAGE_LIMIT = 100;
export const MAX_SEARCH_LENGTH = 120;
export const MAX_NAME_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 500;

export type PaginationInput = {
  limit: number;
  offset: number;
};

export function parsePagination(url: string, defaultLimit = DEFAULT_PLAYLIST_LIMIT): PaginationInput {
  const searchParams = new URL(url).searchParams;
  const rawLimit = Number.parseInt(searchParams.get("limit") ?? `${defaultLimit}`, 10);
  const rawOffset = Number.parseInt(searchParams.get("offset") ?? "0", 10);
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), MAX_PAGE_LIMIT) : defaultLimit;
  const offset = Number.isInteger(rawOffset) ? Math.max(rawOffset, 0) : 0;

  return { limit, offset };
}

export function parseSearch(url: string): string | null {
  const value = new URL(url).searchParams.get("search")?.trim();

  if (!value) {
    return null;
  }

  return value.slice(0, MAX_SEARCH_LENGTH);
}

export function getRequiredString(body: unknown, field: string, maxLength = MAX_NAME_LENGTH): string | null {
  if (!body || typeof body !== "object" || !(field in body)) {
    return null;
  }

  const value = (body as Record<string, unknown>)[field];

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  return trimmed ? trimmed.slice(0, maxLength) : null;
}

export function getOptionalString(body: unknown, field: string, maxLength = MAX_DESCRIPTION_LENGTH): string | null {
  if (!body || typeof body !== "object" || !(field in body)) {
    return null;
  }

  const value = (body as Record<string, unknown>)[field];

  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  return trimmed ? trimmed.slice(0, maxLength) : null;
}

export function getVisibility(body: unknown): PlaylistVisibility {
  if (!body || typeof body !== "object" || !("visibility" in body)) {
    return "private";
  }

  const visibility = (body as { visibility?: unknown }).visibility;

  return visibility === "shared" ? "shared" : "private";
}

export function getCollaboratorRole(body: unknown): PlaylistCollaboratorRole | null {
  if (!body || typeof body !== "object" || !("role" in body)) {
    return null;
  }

  const role = (body as { role?: unknown }).role;

  return role === "viewer" || role === "editor" ? role : null;
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
