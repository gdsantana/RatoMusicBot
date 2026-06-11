import type { BotHealthResponse } from "@/types/bot-api";

const DEFAULT_BOT_INTERNAL_API_URL = "http://localhost:5000";

export async function getBotHealth(): Promise<BotHealthResponse> {
  const baseUrl = getBotInternalApiUrl();

  try {
    const response = await fetch(new URL("/health", baseUrl), { cache: "no-store" });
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

function getBotInternalApiUrl() {
  return process.env.BOT_INTERNAL_API_URL ?? DEFAULT_BOT_INTERNAL_API_URL;
}
