import { NextResponse } from "next/server";
import { hasGuildPermission, requireGuildPermission } from "@/lib/auth/permissions";
import { listCustomSounds } from "@/lib/soundpad/catalog.server";
import { DEFAULT_SOUNDS } from "@/lib/soundpad/default-sounds";
import { invalidGuildId, isGuildId, type SoundpadRouteContext } from "@/lib/soundpad/route.server";
import type { SoundpadCatalogResponse } from "@/types/soundpad";

export async function GET(_request: Request, context: SoundpadRouteContext) {
  const { guildId } = await context.params;
  if (!isGuildId(guildId)) return invalidGuildId();

  const permission = await requireGuildPermission(guildId, "read_queue");
  if (!permission.ok) return permission.response;

  // Built-in sounds need no database, so they survive an outage or a missing migration.
  const custom = await listCustomSounds(permission.context.supabase, guildId).catch((error: unknown) => {
    console.warn("[Soundpad Catalog Failed]", error instanceof Error ? error.message : error);
    return null;
  });

  return NextResponse.json({
    ok: true,
    data: {
      customUnavailable: custom === null,
      permissions: {
        canManage: hasGuildPermission(permission.membership, "manage_soundpad"),
        canPlay: hasGuildPermission(permission.membership, "control_player"),
      },
      sounds: [...DEFAULT_SOUNDS, ...(custom ?? [])],
    },
  } satisfies SoundpadCatalogResponse);
}
