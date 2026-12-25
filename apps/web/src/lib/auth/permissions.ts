import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { after, NextResponse } from "next/server";
import { type AccessUser, getAccess, type GuildMembership } from "@/lib/auth/access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type GuildPermission = "membership" | "read_queue" | "control_player" | "manage_soundpad";

type AuthenticatedContext = {
  accessToken: string;
  canViewLogs: boolean;
  /** Unix time in seconds. */
  expiresAt: number;
  memberships: ReadonlyMap<string, GuildMembership>;
  supabase: SupabaseClient;
  user: AccessUser;
};

type AuthResult =
  | { ok: true; context: AuthenticatedContext }
  | { ok: false; response: NextResponse };

type PermissionResult =
  | { ok: true; context: AuthenticatedContext; membership: GuildMembership }
  | { ok: false; response: NextResponse };

const VOLUME_AUDIT_WINDOW_MS = 1000;
const pendingVolumeAudits = new Set<string>();

export async function requirePlatformAccess(): Promise<AuthResult> {
  const client = await createSupabaseServerClient();
  // Reads the cookie and only reaches Supabase when the token has to be refreshed.
  const { data: { session } } = await client.auth.getSession();

  if (!session) return deny("UNAUTHORIZED", "Login is required.", 401);

  try {
    const access = await getAccess(session.access_token);

    if (access.ok) {
      const { canViewLogs, memberships, supabase, user } = access;
      return {
        ok: true,
        context: { accessToken: session.access_token, canViewLogs, expiresAt: session.expires_at ?? 0, memberships, supabase, user },
      };
    }

    return access.reason === "UNAUTHORIZED"
      ? deny("UNAUTHORIZED", "Login is required.", 401)
      : deny("PLATFORM_ACCESS_REQUIRED", "Your account is not authorized to access this platform.", 403);
  } catch (error) {
    console.warn("[Access Check Failed]", error instanceof Error ? error.message : error);
    return deny("PERMISSION_CHECK_FAILED", "Failed to validate platform access.", 500);
  }
}

export async function requireGuildPermission(guildId: string, permission: GuildPermission): Promise<PermissionResult> {
  const auth = await requirePlatformAccess();
  if (!auth.ok) return auth;

  let membership = auth.context.memberships.get(guildId);

  if (!hasGuildPermission(membership, permission)) {
    // The permission may have been granted after the cached check.
    const access = await getAccess(auth.context.accessToken, 0).catch(() => null);
    if (!access) return deny("PERMISSION_CHECK_FAILED", "Failed to validate guild permissions.", 500);
    membership = access.ok ? access.memberships.get(guildId) : undefined;
  }

  if (!membership || !hasGuildPermission(membership, permission)) {
    return deny("FORBIDDEN", "You do not have permission to access this guild.", 403);
  }

  return { ok: true, context: auth.context, membership };
}

export async function requireOperationalLogsAccess(): Promise<AuthResult> {
  const auth = await requirePlatformAccess();
  if (!auth.ok || canViewOperationalLogs(auth.context)) return auth;

  return deny("FORBIDDEN", "You do not have permission to view logs.", 403);
}

export function canViewOperationalLogs({ canViewLogs, user }: Pick<AuthenticatedContext, "canViewLogs" | "user">): boolean {
  const operatorIds = process.env.LOG_OPERATOR_USER_IDS?.split(",").map((id) => id.trim());
  return operatorIds?.some(Boolean) ? operatorIds.includes(user.id) : canViewLogs;
}

/** Records the command after the response is sent, so auditing never delays playback control. */
export function logCommandAudit(
  supabase: SupabaseClient,
  input: { command: string; guildId: string; status: string; userId: string },
): void {
  const createdAt = new Date().toISOString();
  const key = `${input.command}:${input.userId}:${input.guildId}:${input.status}`;
  const isVolume = input.command === "mixer-volume" || input.command === "soundpad-volume";

  // Dragging a slider sends many volume updates; one row describes the whole gesture.
  if (isVolume) {
    if (pendingVolumeAudits.has(key)) return;
    pendingVolumeAudits.add(key);
  }

  after(async () => {
    if (isVolume) {
      await new Promise((resolve) => setTimeout(resolve, VOLUME_AUDIT_WINDOW_MS));
      pendingVolumeAudits.delete(key);
    }

    const { error } = await supabase.from("command_audit_logs").insert({
      command: input.command,
      created_at: createdAt,
      guild_id: input.guildId,
      status: input.status,
      user_id: input.userId,
    });

    if (error) {
      console.warn("[Command Audit Log Failed]", error.message);
    }
  });
}

export function hasGuildPermission(membership: GuildMembership | undefined, permission: GuildPermission): boolean {
  if (!membership) return false;

  if (permission === "membership" || membership.role === "owner" || membership.role === "admin") {
    return true;
  }

  // Changing sounds sent by others: owners and admins only, no membership flag grants it.
  if (permission === "manage_soundpad") {
    return false;
  }

  return permission === "read_queue" ? membership.can_read_queue : membership.can_control_player;
}

function deny(code: string, message: string, status: number): { ok: false; response: NextResponse } {
  return { ok: false, response: NextResponse.json({ ok: false, error: { code, message } }, { status }) };
}
