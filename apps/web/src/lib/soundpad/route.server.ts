import "server-only";

import { NextResponse } from "next/server";
import { toJsonResponse } from "@/lib/api/bot-route";
import { fetchBotApi } from "@/lib/bot-api";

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
    console.warn("[Soundpad Bot Request Failed]", error instanceof Error ? error.message : error);
    return soundpadError("BOT_API_UNAVAILABLE", "Bot API is unavailable.", 502);
  }
}
