import { getJsonBody } from "@/lib/api/bot-route";
import { logCommandAudit, requireGuildPermission } from "@/lib/auth/permissions";
import { loadSound } from "@/lib/soundpad/catalog.server";
import { takeCooldown } from "@/lib/soundpad/cooldown";
import { invalidGuildId, isGuildId, postToBot, soundpadError, type SoundpadRouteContext } from "@/lib/soundpad/route.server";

export async function POST(request: Request, context: SoundpadRouteContext) {
  const { guildId } = await context.params;
  if (!isGuildId(guildId)) return invalidGuildId();

  const permission = await requireGuildPermission(guildId, "control_player");
  if (!permission.ok) return permission.response;

  const body = (await getJsonBody(request)) as { soundId?: unknown; voiceChannelId?: unknown } | null;
  const soundId = body?.soundId;
  if (typeof soundId !== "string") return soundpadError("INVALID_SOUND_ID", "A soundId is required.", 400);
  // Only used when the bot is in no channel yet.
  const voiceChannelId = body?.voiceChannelId;
  if (voiceChannelId !== undefined && (typeof voiceChannelId !== "string" || !/^[0-9]{1,20}$/.test(voiceChannelId))) {
    return soundpadError("INVALID_VOICE_CHANNEL", "A valid voiceChannelId is required.", 400);
  }

  const { supabase, user } = permission.context;
  if (!takeCooldown(user.id)) return soundpadError("SOUND_COOLDOWN", "Wait a moment before playing another sound.", 429);

  let sound: Awaited<ReturnType<typeof loadSound>>;
  try {
    sound = await loadSound(supabase, guildId, soundId);
  } catch (error) {
    console.warn("[Soundpad Sound Load Failed]", error instanceof Error ? error.message : error);
    return soundpadError("SOUND_LOAD_FAILED", "Failed to load the sound.", 502);
  }
  if (!sound) return soundpadError("SOUND_NOT_FOUND", "Sound was not found.", 404);

  const query = new URLSearchParams({ soundId, gain: String(sound.gain), ...(voiceChannelId && { voiceChannelId }) });
  const response = await postToBot(`/guilds/${guildId}/soundpad/play?${query}`, {
    body: sound.pcm as BodyInit,
    headers: { "Content-Type": "application/octet-stream" },
  });
  await logCommandAudit(supabase, { command: "soundpad-play", guildId, status: response.ok ? "success" : "failed", userId: user.id });
  return response;
}
