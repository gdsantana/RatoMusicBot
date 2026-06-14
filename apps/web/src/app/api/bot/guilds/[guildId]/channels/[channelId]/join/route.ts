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
  const permission = await requireGuildPermission(guildId, "control_player");

  if (!permission.ok) {
    return permission.response;
  }

  const body = await getJsonBody(request);
  const response = await fetchBotApi(`/guilds/${guildId}/channels/${channelId}/join`, {
    body: JSON.stringify(body ?? {}),
    method: "POST",
  });

  await logCommandAudit(permission.context.supabase, {
    command: "join",
    guildId,
    status: response.ok ? "success" : "failed",
    userId: permission.context.user.id,
  });

  return toJsonResponse(response);
}
