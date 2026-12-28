import { NextResponse } from "next/server";
import { logCommandAudit, requireGuildPermission } from "@/lib/auth/permissions";
import { getJsonBody, toJsonResponse } from "@/lib/api/bot-route";
import { fetchBotApi } from "@/lib/bot-api";

type RouteContext = {
  params: Promise<{
    channelId: string;
    guildId: string;
  }>;
};

export async function POST(request: Request, context: RouteContext) {
  const { channelId, guildId } = await context.params;

  // It becomes part of the bot URL, where "../" would reach guilds and commands that were not authorized.
  if (!/^[0-9]+$/.test(channelId)) {
    return NextResponse.json({ ok: false, error: { code: "INVALID_CHANNEL_ID", message: "A valid channelId is required." } }, { status: 400 });
  }

  const permission = await requireGuildPermission(guildId, "control_player");

  if (!permission.ok) {
    return permission.response;
  }

  const body = await getJsonBody(request);
  const response = await fetchBotApi(`/guilds/${guildId}/channels/${channelId}/join`, {
    body: JSON.stringify(body ?? {}),
    method: "POST",
  });

  logCommandAudit(permission.context.supabase, {
    command: "join",
    guildId,
    status: response.ok ? "success" : "failed",
    userId: permission.context.user.id,
  });

  return toJsonResponse(response);
}
