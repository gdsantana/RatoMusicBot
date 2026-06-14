import { toJsonResponse } from "@/lib/api/bot-route";
import { requireGuildPermission } from "@/lib/auth/permissions";
import { fetchBotApi } from "@/lib/bot-api";

type RouteContext = {
  params: Promise<{
    guildId: string;
  }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { guildId } = await context.params;
  const permission = await requireGuildPermission(guildId, "membership");

  if (!permission.ok) {
    return permission.response;
  }

  return toJsonResponse(await fetchBotApi(`/guilds/${guildId}/channels`));
}
