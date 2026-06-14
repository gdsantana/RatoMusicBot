import "server-only";

import { NextResponse } from "next/server";

export async function toJsonResponse(response: Response): Promise<NextResponse> {
  const data = await response.json().catch(() => ({
    ok: false,
    error: {
      code: "BOT_API_INVALID_RESPONSE",
      message: "Bot API returned an invalid JSON response.",
    },
  }));

  return NextResponse.json(data, { status: response.status });
}

export async function getJsonBody(request: Request): Promise<unknown> {
  return request.json().catch(() => null);
}

export function getGuildIdFromBody(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("guildId" in body)) {
    return null;
  }

  const guildId = (body as { guildId?: unknown }).guildId;

  return typeof guildId === "string" && /^[0-9]+$/.test(guildId) ? guildId : null;
}
