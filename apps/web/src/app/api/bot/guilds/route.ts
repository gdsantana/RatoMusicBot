import { NextResponse } from "next/server";
import { toJsonResponse } from "@/lib/api/bot-route";
import { getAllowedGuildIds, requireAuthenticatedUser } from "@/lib/auth/permissions";
import { fetchBotApi } from "@/lib/bot-api";

type BotGuild = {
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
  const auth = await requireAuthenticatedUser();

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
  const guilds = data.data.guilds.filter((guild) => allowedGuildIds.has(guild.id));

  return NextResponse.json({
    ...data,
    data: {
      count: guilds.length,
      guilds,
    },
  });
}
