import "server-only";

import type { BotHealthResponse } from "@/types/bot-api";
import { loadRootEnv } from "@/lib/load-root-env.server";

const DEFAULT_BOT_INTERNAL_API_URL = "http://localhost:5000";

export async function getBotHealth(): Promise<BotHealthResponse> {
  try {
    const response = await fetchBotApi("/health");
    const data = (await response.json()) as BotHealthResponse;

    if (!response.ok) {
      return {
        ok: false,
        bot: data.bot ?? { ready: false, user: null },
        error: data.error ?? `Bot API returned HTTP ${response.status}`,
      };
    }

    return data;
  } catch (error) {
    return {
      ok: false,
      bot: { ready: false, user: null },
      error: error instanceof Error ? error.message : "Unknown bot API error",
    };
  }
}

export async function fetchBotApi(path: string, init: RequestInit = {}): Promise<Response> {
  const baseUrl = getBotInternalApiUrl();
  const headers = new Headers(init.headers);

  for (const [key, value] of Object.entries(getBotApiHeaders())) {
    headers.set(key, value);
  }

  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(new URL(path, baseUrl), {
    ...init,
    cache: "no-store",
    headers,
  });
}

function getBotInternalApiUrl() {
  loadRootEnv();

  return process.env.BOT_INTERNAL_API_URL ?? DEFAULT_BOT_INTERNAL_API_URL;
}

function getBotApiHeaders(): Record<string, string> {
  loadRootEnv();

  const token = process.env.BOT_API_TOKEN;

  if (!token) {
    throw new Error("BOT_API_TOKEN is required to call the bot API.");
  }

  return {
    Authorization: `Bearer ${token}`,
  };
}
