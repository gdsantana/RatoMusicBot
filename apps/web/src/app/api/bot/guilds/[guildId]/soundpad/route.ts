import { NextResponse } from "next/server";
import { requireGuildPermission } from "@/lib/auth/permissions";
import { listCustomSounds } from "@/lib/soundpad/catalog.server";
import { DEFAULT_SOUNDS } from "@/lib/soundpad/default-sounds";
import { invalidGuildId, isGuildId, soundpadError, type SoundpadRouteContext } from "@/lib/soundpad/route.server";

export async function GET(_request: Request, context: SoundpadRouteContext) {
  const { guildId } = await context.params;
  if (!isGuildId(guildId)) return invalidGuildId();

  const permission = await requireGuildPermission(guildId, "read_queue");
  if (!permission.ok) return permission.response;

  try {
    const custom = await listCustomSounds(permission.context.supabase, guildId);
    return NextResponse.json({ ok: true, data: { sounds: [...DEFAULT_SOUNDS, ...custom] } });
  } catch (error) {
    console.warn("[Soundpad Catalog Failed]", error instanceof Error ? error.message : error);
    return soundpadError("SOUNDPAD_LOAD_FAILED", "Failed to load soundpad sounds.", 500);
  }
}
