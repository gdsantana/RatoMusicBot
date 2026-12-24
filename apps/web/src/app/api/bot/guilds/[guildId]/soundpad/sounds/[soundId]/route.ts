import { NextResponse } from "next/server";
import { getJsonBody } from "@/lib/api/bot-route";
import { hasGuildPermission, logCommandAudit, requireGuildPermission } from "@/lib/auth/permissions";
import { isUuid } from "@/lib/playlists/validation";
import { cleanCategory, cleanName, deleteSound, updateSound, type SoundChanges } from "@/lib/soundpad/custom-sounds.server";
import { invalidGuildId, isGuildId, saveError, soundpadError } from "@/lib/soundpad/route.server";

type RouteContext = {
  params: Promise<{
    guildId: string;
    soundId: string;
  }>;
};

async function authorize(context: RouteContext) {
  const { guildId, soundId } = await context.params;
  if (!isGuildId(guildId)) return { ok: false as const, response: invalidGuildId() };

  const permission = await requireGuildPermission(guildId, "read_queue");
  if (!permission.ok) return permission;
  // Built-in sounds have no UUID and cannot be changed.
  if (!isUuid(soundId)) return { ok: false as const, response: saveError("SOUND_NOT_FOUND") };
  // Everyone changes their own sounds; only owners and admins change the others.
  const authorId = hasGuildPermission(permission.membership, "manage_soundpad") ? undefined : permission.context.user.id;
  return { ok: true as const, authorId, guildId, soundId, ...permission.context };
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await authorize(context);
  if (!auth.ok) return auth.response;

  const changes = parseChanges(await getJsonBody(request));
  if (!changes) return soundpadError("INVALID_SOUND", "Send a valid name, category or gain.", 400);

  const result = await updateSound(auth.guildId, auth.soundId, changes, auth.authorId);
  await logCommandAudit(auth.supabase, { command: "soundpad-update", guildId: auth.guildId, status: result.ok ? "success" : "failed", userId: auth.user.id });
  return result.ok ? NextResponse.json({ ok: true, data: { sound: result.sound } }) : saveError(result.code);
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await authorize(context);
  if (!auth.ok) return auth.response;

  const result = await deleteSound(auth.guildId, auth.soundId, auth.authorId);
  await logCommandAudit(auth.supabase, { command: "soundpad-remove", guildId: auth.guildId, status: result.ok ? "success" : "failed", userId: auth.user.id });
  return result.ok ? NextResponse.json({ ok: true }) : saveError(result.code);
}

/** Every field is optional, but the ones sent must be valid. */
function parseChanges(body: unknown): SoundChanges | null {
  if (!body || typeof body !== "object") return null;
  const { category, gain, name } = body as Record<string, unknown>;
  const changes: SoundChanges = {};

  if (name !== undefined) {
    const value = cleanName(name);
    if (!value) return null;
    changes.name = value;
  }
  if (category !== undefined) {
    const value = cleanCategory(category);
    if (!value) return null;
    changes.category = value;
  }
  if (gain !== undefined) {
    if (typeof gain !== "number" || !(gain >= 0 && gain <= 1)) return null;
    changes.gain = gain;
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
