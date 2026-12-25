import { NextResponse } from "next/server";
import { toJsonResponse } from "@/lib/api/bot-route";
import { getAllowedGuildIds, requirePlatformAccess } from "@/lib/auth/permissions";
import { syncNewGuildMemberships } from "@/lib/auth/sync-discord-guilds";
import { fetchBotApi } from "@/lib/bot-api";

type BotGuild = {
  available: boolean;
  id: string;
  name: string;
};

type BotGuildsResponse = {
  ok: true;
  data: {
    count: number;
    guilds: BotGuild[];
  };
};

export async function GET() {
  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    return auth.response;
  }

  let allowedGuildIds: Set<string>;

  try {
    allowedGuildIds = await getAllowedGuildIds(auth.context.supabase, auth.context.user.id);
  } catch (error) {
    console.warn("[Guild Permission Load Failed]", error instanceof Error ? error.message : error);

    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "PERMISSION_CHECK_FAILED",
          message: "Failed to load guild permissions.",
        },
      },
      { status: 500 },
    );
  }

  const response = await fetchBotApi("/guilds");

  if (!response.ok) {
    return toJsonResponse(response);
  }

  const data = (await response.json()) as BotGuildsResponse;

  if (data.data.guilds.some((guild) => guild.available && !allowedGuildIds.has(guild.id))) {
    try {
      const newGuildIds = await syncNewGuildMemberships({ knownGuildIds: allowedGuildIds, user: auth.context.user });
      newGuildIds.forEach((guildId) => allowedGuildIds.add(guildId));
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
