import "server-only";

import { NextResponse } from "next/server";
import { toJsonResponse } from "@/lib/api/bot-route";
import { fetchBotApi } from "@/lib/bot-api";
import type { YouTubeClip } from "@/lib/soundpad/youtube-clip";

export type SoundpadRouteContext = {
  params: Promise<{
    guildId: string;
  }>;
};

export function soundpadError(code: string, message: string, status: number): NextResponse {
  return NextResponse.json({ ok: false, error: { code, message } }, { status });
}

export function isGuildId(value: string): boolean {
  return /^[0-9]+$/.test(value);
}

export const invalidGuildId = () => soundpadError("INVALID_GUILD_ID", "A valid guildId is required.", 400);

export async function postToBot(path: string, init: RequestInit): Promise<NextResponse> {
  try {
    return await toJsonResponse(await fetchBotApi(path, { ...init, method: "POST" }));
  } catch (error) {
    return botUnavailable(error);
  }
}

/** Returns the excerpt as PCM, or the response to send when the bot refuses it. */
export async function fetchYouTubeClip(clip: YouTubeClip): Promise<Uint8Array | NextResponse> {
  try {
    const response = await fetchBotApi("/soundpad/youtube-clip", { method: "POST", body: JSON.stringify(clip) });
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : await toJsonResponse(response);
  } catch (error) {
    return botUnavailable(error);
  }
}

function botUnavailable(error: unknown): NextResponse {
  console.warn("[Soundpad Bot Request Failed]", error instanceof Error ? error.message : error);
  return soundpadError("BOT_API_UNAVAILABLE", "Bot API is unavailable.", 502);
}

const saveErrors = {
  SOUND_LIMIT: ["This guild reached its custom sound limit.", 409],
  SOUND_NAME_TAKEN: ["This guild already has a sound with that name.", 409],
  SOUND_NOT_FOUND: ["Sound was not found.", 404],
  SOUND_SAVE_FAILED: ["Failed to save the sound.", 502],
} as const;

export function saveError(code: keyof typeof saveErrors): NextResponse {
  const [message, status] = saveErrors[code];
  return soundpadError(code, message, status);
}

/** Stops reading as soon as the limit is passed, whatever Content-Length says. Returns null when too large. */
export async function readLimitedBody(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length")) > maxBytes) return null;
  if (!request.body) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks, size);
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}
