import { NextResponse } from "next/server";
import { hasGuildPermission, requireGuildPermission } from "@/lib/auth/permissions";
import { listCustomSounds, warmSounds } from "@/lib/soundpad/catalog.server";
import { DEFAULT_SOUNDS } from "@/lib/soundpad/default-sounds";
import { invalidGuildId, isGuildId, type SoundpadRouteContext } from "@/lib/soundpad/route.server";
import type { SoundpadCatalogResponse } from "@/types/soundpad";

export async function GET(_request: Request, context: SoundpadRouteContext) {
  const { guildId } = await context.params;
  if (!isGuildId(guildId)) return invalidGuildId();

  const permission = await requireGuildPermission(guildId, "read_queue");
  if (!permission.ok) return permission.response;

  const { user } = permission.context;
  const canPlay = hasGuildPermission(permission.membership, "control_player");
  const authorId = hasGuildPermission(permission.membership, "manage_soundpad") ? undefined : user.id;
  // Built-in sounds need no database, so they survive an outage or a missing migration.
  const custom = await listCustomSounds(guildId, authorId).catch((error: unknown) => {
    console.warn("[Soundpad Catalog Failed]", error instanceof Error ? error.message : error);
    return null;
  });
  if (canPlay && custom) void warmSounds(guildId);

  return NextResponse.json({
    ok: true,
    data: {
      customUnavailable: custom === null,
      permissions: {
        canPlay,
      },
      sounds: [...DEFAULT_SOUNDS, ...(custom ?? [])],
    },
  } satisfies SoundpadCatalogResponse);
}
