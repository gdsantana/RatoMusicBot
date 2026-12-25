import "server-only";

import type { BotGuild, BotGuildsResponse, BotHealthResponse } from "@/types/bot-api";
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

/**
 * Lists the guilds of the bot that are in `allowed`. Fails fast so a stalled bot does not hold the page.
 * `hasOthers` tells whether the bot is in more guilds, which the user may have joined after the last sync.
 */
export async function getBotGuilds(allowed: ReadonlyMap<string, unknown>): Promise<{ guilds: BotGuild[]; hasOthers: boolean }> {
  const response = await fetchBotApi("/guilds", { signal: AbortSignal.timeout(1500) });
  if (!response.ok) throw new Error(`Bot guilds request failed with HTTP ${response.status}.`);

  const { data } = (await response.json()) as BotGuildsResponse;
  return {
    guilds: data.guilds.filter((guild) => allowed.has(guild.id)),
    hasOthers: data.guilds.some((guild) => guild.available && !allowed.has(guild.id)),
  };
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
