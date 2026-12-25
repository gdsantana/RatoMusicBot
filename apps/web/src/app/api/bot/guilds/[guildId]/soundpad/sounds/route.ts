import { NextResponse } from "next/server";
import { logCommandAudit, requireGuildPermission } from "@/lib/auth/permissions";
import { cleanCategory, cleanName, createSound } from "@/lib/soundpad/custom-sounds.server";
import { invalidGuildId, isGuildId, readLimitedBody, saveError, soundpadError, type SoundpadRouteContext } from "@/lib/soundpad/route.server";
import { MAX_WAV_BYTES, WavError } from "@/lib/soundpad/wav";

/** The body is the WAV itself; name and category come in the query string. */
export async function POST(request: Request, context: SoundpadRouteContext) {
  const { guildId } = await context.params;
  if (!isGuildId(guildId)) return invalidGuildId();

  // Anyone who can open the soundpad may add sounds.
  const permission = await requireGuildPermission(guildId, "read_queue");
  if (!permission.ok) return permission.response;

  const query = new URL(request.url).searchParams;
  const name = cleanName(query.get("name"));
  const category = cleanCategory(query.get("category"));
  if (!name || !category) return soundpadError("INVALID_SOUND", "A valid name and category are required.", 400);

  const wav = await readLimitedBody(request, MAX_WAV_BYTES);
  if (!wav) return soundpadError("SOUND_TOO_LARGE", "The sound file is too large.", 413);

  const { supabase, user } = permission.context;
  let result: Awaited<ReturnType<typeof createSound>>;
  try {
    result = await createSound({ category, guildId, name, userId: user.id, wav });
  } catch (error) {
    if (error instanceof WavError) return soundpadError(error.code, "The sound must be a 48 kHz stereo 16-bit WAV of up to 10 seconds.", 400);
    throw error;
  }

  await logCommandAudit(supabase, { command: "soundpad-upload", guildId, status: result.ok ? "success" : "failed", userId: user.id });
  return result.ok ? NextResponse.json({ ok: true, data: { sound: result.sound } }, { status: 201 }) : saveError(result.code);
}
