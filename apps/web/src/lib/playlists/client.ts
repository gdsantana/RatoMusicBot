import type { PlaylistApiErrorResponse } from "@/types/playlists";

// Data this recent is shown without asking the server again.
const FRESH_MS = 10_000;
const MAX_ENTRIES = 100;

type Entry<T> = { data: T; loadedAt: number };

const entries = new Map<string, Entry<unknown>>();
const pending = new Map<string, Promise<unknown>>();

export function readCached<T>(url: string): (Entry<T> & { fresh: boolean }) | null {
  const entry = entries.get(url) as Entry<T> | undefined;
  return entry ? { ...entry, fresh: Date.now() - entry.loadedAt < FRESH_MS } : null;
}

export function writeCached<T>(url: string, data: T): void {
  entries.delete(url);
  if (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value!);
  entries.set(url, { data, loadedAt: Date.now() });
}

/** Call after every change, so later reads do not show older data. */
export function clearCached(): void {
  entries.clear();
  pending.clear();
}

/** Loads the `data` field of a playlist response. Simultaneous reads of a URL share one request. */
export function loadPlaylistData<T>(url: string): Promise<T> {
  const running = pending.get(url) as Promise<T> | undefined;
  if (running) return running;

  const request = fetchPlaylistJson<{ data: T }>(url).then(({ data }) => {
    if (pending.get(url) === request) writeCached(url, data);
    return data;
  }).finally(() => {
    if (pending.get(url) === request) pending.delete(url);
  });
  pending.set(url, request);
  return request;
}

export function prefetchPlaylistData(url: string): void {
  if (!readCached(url)?.fresh) void loadPlaylistData(url).catch(() => {});
}

export async function fetchPlaylistJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  const data = (await response.json().catch(() => null)) as T | PlaylistApiErrorResponse | null;

  if (!response.ok || !data || (typeof data === "object" && "ok" in data && data.ok === false)) {
    throw new Error(getApiErrorMessage(data as PlaylistApiErrorResponse | null, response.status));
  }

  return data as T;
}

function getApiErrorMessage(data: PlaylistApiErrorResponse | null, status: number) {
  return data?.error?.message ?? data?.error?.code ?? `Playlist API returned HTTP ${status}`;
}
