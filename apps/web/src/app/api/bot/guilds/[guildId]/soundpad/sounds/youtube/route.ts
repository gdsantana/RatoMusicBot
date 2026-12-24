import { NextResponse } from "next/server";
import { getJsonBody } from "@/lib/api/bot-route";
import { logCommandAudit, requireGuildPermission } from "@/lib/auth/permissions";
import { checkNewSound, cleanCategory, cleanName, createSound } from "@/lib/soundpad/custom-sounds.server";
import { fetchYouTubeClip, invalidGuildId, isGuildId, saveError, soundpadError, type SoundpadRouteContext } from "@/lib/soundpad/route.server";
import { encodeWav } from "@/lib/soundpad/wav";
import { isClipDuration, isClipStart, isVideoId } from "@/lib/soundpad/youtube-clip";

/** The bot downloads and cuts the excerpt. From there it is saved like an uploaded sound. */
export async function POST(request: Request, context: SoundpadRouteContext) {
  const { guildId } = await context.params;
  if (!isGuildId(guildId)) return invalidGuildId();

  // Anyone who can open the soundpad may add sounds.
  const permission = await requireGuildPermission(guildId, "read_queue");
  if (!permission.ok) return permission.response;

  const body = (await getJsonBody(request)) as Record<string, unknown> | null;
  const name = cleanName(body?.name);
  const category = cleanCategory(body?.category);
  if (!name || !category) return soundpadError("INVALID_SOUND", "A valid name and category are required.", 400);
  const { durationMs, startMs, videoId } = body ?? {};
  if (!isVideoId(videoId)) return soundpadError("INVALID_YOUTUBE_LINK", "A valid YouTube video is required.", 400);
  if (!isClipStart(startMs) || !isClipDuration(durationMs)) return soundpadError("INVALID_CLIP", "The excerpt is outside the accepted limits.", 400);

  // Checked before the download, so nobody waits for it only to be refused.
  const refusal = await checkNewSound(guildId, name);
  if (refusal) return saveError(refusal);

  const { supabase, user } = permission.context;
  const audit = (status: string) => logCommandAudit(supabase, { command: "soundpad-youtube", guildId, status, userId: user.id });
  const clip = await fetchYouTubeClip({ durationMs, startMs, videoId });
  if (clip instanceof NextResponse) {
    await audit("failed");
    return clip;
  }

  const result = await createSound({ category, guildId, name, userId: user.id, wav: encodeWav(clip) });
  await audit(result.ok ? "success" : "failed");
  return result.ok ? NextResponse.json({ ok: true, data: { sound: result.sound } }, { status: 201 }) : saveError(result.code);
}
