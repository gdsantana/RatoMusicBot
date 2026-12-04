import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { fetchBotApi } from "@/lib/bot-api";
import { appendLog, uuidPattern, type LogEntry } from "@rato-music/log-files";
import { getOperationalLogDirectory } from "@/lib/operational-log-directory";
import { loadRootEnv } from "@/lib/load-root-env.server";

let pendingWrites = 0;

type WebLog = LogEntry & { source: "web_server" | "browser" };

export function recordWebLog(entry: WebLog | Promise<WebLog | null>): void {
  after(async () => {
    const log = await entry;
    if (!log) return;
    if (pendingWrites >= 32) {
      if (log.level !== "info") console.warn("[Operational log queue full]", log.code);
      return;
    }

    pendingWrites += 1;
    try {
      await appendLog(getOperationalLogDirectory(), log);
    } catch {
      if (log.level !== "info") console.warn("[Operational log unavailable]", log);
    } finally {
      pendingWrites -= 1;
    }
  });
}

export async function fetchPlaybackCommand(path: string, body: unknown, context: {
  playRequestId: string;
  guildId?: string;
  signal: AbortSignal;
}): Promise<Response> {
  const logContext = { source: "web_server" as const, stage: "proxy", play_request_id: context.playRequestId,
    guild_id: context.guildId };
  let response: Response;
  try {
    response = await fetchBotApi(path, {
      body: JSON.stringify(body),
      headers: { "X-Play-Request-Id": context.playRequestId },
      method: "POST",
      signal: context.signal,
    });
  } catch {
    if (!context.signal.aborted) {
      recordWebLog({ ...logContext, level: "error", code: "BOT_API_UNAVAILABLE", message: "Could not reach the bot API" });
    }
    return Response.json({ ok: false, error: { code: "BOT_API_UNAVAILABLE", message: "Could not reach the bot API." } }, { status: 502 });
  }

  const data = await response.json().catch(() => null);
  if (!data || typeof data.ok !== "boolean" || data.ok !== response.ok) {
    if (!context.signal.aborted) {
      recordWebLog({ ...logContext, level: "error", code: "BOT_API_INVALID_RESPONSE",
        message: "Bot API returned an invalid playback response", http_status: response.status });
    }
    return Response.json({ ok: false, error: { code: "BOT_API_INVALID_RESPONSE" } }, { status: 502 });
  }
  return Response.json(data, { status: response.status });
}

export function signBrowserPlayback(id: string, userId: string): string | undefined {
  loadRootEnv();
  const secret = process.env.BOT_API_TOKEN;
  if (!secret) return undefined;
  return createHmac("sha256", secret).update(`browser-playback-v1:${id}:${userId}`).digest("hex");
}

export function readBrowserPlaybackId(id: unknown, proof: unknown, userId: string): string | undefined {
  if (typeof id !== "string" || !uuidPattern.test(id) || typeof proof !== "string" || !/^[a-f0-9]{64}$/.test(proof)) {
    return undefined;
  }

  const expected = signBrowserPlayback(id, userId);
  return expected && timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(proof, "hex")) ? id : undefined;
}
