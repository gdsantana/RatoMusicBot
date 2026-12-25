import { getYouTubeVideoId } from "@/lib/playlists/youtube";
import { MAX_DURATION_MS } from "@/lib/soundpad/wav";

// The bot downloads the video from the beginning, so a late start means a long wait. It enforces the same limits.
export const MAX_CLIP_START_MS = 10 * 60 * 1000;
export const MIN_CLIP_DURATION_MS = 500;

export type YouTubeClip = { videoId: string; startMs: number; durationMs: number };

export const isVideoId = (value: unknown): value is string => typeof value === "string" && /^[\w-]{11}$/.test(value);

/** Accepts a pasted link with or without https://. The start is null when the link has none. */
export function parseVideoLink(text: string): { videoId: string; startMs: number | null } | null {
  const link = text.trim();
  const url = /^https?:\/\//i.test(link) ? link : `https://${link}`;
  const videoId = getYouTubeVideoId(url);
  if (!isVideoId(videoId)) return null;

  const params = new URL(url).searchParams;
  const [, hours, minutes, seconds] = (params.get("t") ?? params.get("start") ?? "").match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/) ?? [];
  const startMs = (Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds ?? 0)) * 1000;
  return { videoId, startMs: startMs || null };
}

/** Reads "83", "1:23" or "1:02:03", with optional decimals in the seconds. */
export function parseTime(text: string): number | null {
  const match = text.trim().match(/^(?:(?:(\d+):)?(\d+):)?(\d+(?:[.,]\d+)?)$/);
  if (!match) return null;
  const [, hours, minutes, seconds] = match;
  return Math.round((Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds.replace(",", "."))) * 1000);
}

export function formatTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export const isClipStart = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_CLIP_START_MS;
export const isClipDuration = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= MIN_CLIP_DURATION_MS && (value as number) <= MAX_DURATION_MS;
