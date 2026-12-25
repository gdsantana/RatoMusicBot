import { NextResponse } from "next/server";
import { toJsonResponse } from "@/lib/api/bot-route";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { syncNewGuildMemberships } from "@/lib/auth/sync-discord-guilds";
import { fetchBotApi } from "@/lib/bot-api";
import type { BotGuildsResponse } from "@/types/bot-api";

export async function GET() {
  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    return auth.response;
  }

  const response = await fetchBotApi("/guilds");

  if (!response.ok) {
    return toJsonResponse(response);
  }

  const data = (await response.json()) as BotGuildsResponse;
  const { accessToken, memberships, user } = auth.context;
  const allowedGuildIds = new Set(memberships.keys());
  const newGuildIds = data.data.guilds.filter((guild) => guild.available && !allowedGuildIds.has(guild.id)).map((guild) => guild.id);

  if (newGuildIds.length > 0) {
    try {
      const joinedGuildIds = await syncNewGuildMemberships({ accessToken, knownGuildIds: allowedGuildIds, newGuildIds, user });
      joinedGuildIds.forEach((guildId) => allowedGuildIds.add(guildId));
    } catch (error) {
      // Best effort: guilds that already have a membership must keep loading.
      console.warn("[Discord Guild Sync Failed]", error instanceof Error ? error.message : error);
    }
  }

  const guilds = data.data.guilds.filter((guild) => allowedGuildIds.has(guild.id));

  return NextResponse.json({
    ...data,
    data: {
      count: guilds.length,
      guilds,
    },
  });
}
