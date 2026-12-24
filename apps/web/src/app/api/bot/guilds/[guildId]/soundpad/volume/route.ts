import { getJsonBody } from "@/lib/api/bot-route";
import { logCommandAudit, requireGuildPermission } from "@/lib/auth/permissions";
import { invalidGuildId, isGuildId, postToBot, soundpadError, type SoundpadRouteContext } from "@/lib/soundpad/route.server";

export async function POST(request: Request, context: SoundpadRouteContext) {
  const { guildId } = await context.params;
  if (!isGuildId(guildId)) return invalidGuildId();

  const permission = await requireGuildPermission(guildId, "control_player");
  if (!permission.ok) return permission.response;

  const body = (await getJsonBody(request)) as { volume?: unknown } | null;
  const volume = body?.volume;
  if (typeof volume !== "number" || !(volume >= 0 && volume <= 100)) {
    return soundpadError("INVALID_VOLUME", "Volume must be between 0 and 100.", 400);
  }

  const response = await postToBot(`/guilds/${guildId}/soundpad/volume`, { body: JSON.stringify({ volume }) });
  const { supabase, user } = permission.context;
  await logCommandAudit(supabase, { command: "soundpad-volume", guildId, status: response.ok ? "success" : "failed", userId: user.id });
  return response;
}
