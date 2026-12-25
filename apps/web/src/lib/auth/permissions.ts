import "server-only";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type GuildPermission = "membership" | "read_queue" | "control_player" | "manage_soundpad";

type GuildMembership = {
  can_control_player: boolean;
  can_read_queue: boolean;
  guild_id: string;
  role: "owner" | "admin" | "dj" | "viewer";
};

type AuthenticatedContext = {
  supabase: SupabaseClient;
  user: User;
};

type AuthResult =
  | { ok: true; context: AuthenticatedContext }
  | { ok: false; response: NextResponse };

type PlatformAccessResult =
  | { ok: true; context: AuthenticatedContext }
  | { ok: false; response: NextResponse };

type PermissionResult =
  | { ok: true; context: AuthenticatedContext; membership: GuildMembership }
  | { ok: false; response: NextResponse };

export async function requireAuthenticatedUser(): Promise<AuthResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: {
            code: "UNAUTHORIZED",
            message: "Login is required.",
          },
        },
        { status: 401 },
      ),
    };
  }

  return {
    ok: true,
    context: { supabase, user },
  };
}

export async function hasPlatformAccess(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("platform_allowed_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to validate platform access: ${error.message}`);
  }

  return Boolean(data);
}

export async function canViewOperationalLogs(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const operatorIds = process.env.LOG_OPERATOR_USER_IDS?.split(",").map((id) => id.trim());
  if (operatorIds?.some(Boolean)) {
    if (!operatorIds.includes(userId)) return false;
    return hasPlatformAccess(supabase, userId).catch(() => false);
  }

  const { data, error } = await supabase
    .from("platform_allowed_users")
    .select("can_view_logs")
    .eq("user_id", userId)
    .maybeSingle();
  return !error && data?.can_view_logs === true;
}

export async function requireOperationalLogsAccess(): Promise<AuthResult> {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth;
  if (await canViewOperationalLogs(auth.context.supabase, auth.context.user.id)) return auth;

  return {
    ok: false,
    response: NextResponse.json({ ok: false, error: { code: "FORBIDDEN" } }, { status: 403 }),
  };
}

export async function requirePlatformAccess(): Promise<PlatformAccessResult> {
  const auth = await requireAuthenticatedUser();

  if (!auth.ok) {
    return auth;
  }

  try {
    if (await hasPlatformAccess(auth.context.supabase, auth.context.user.id)) {
      return auth;
    }
  } catch (error) {
    console.warn("[Platform Access Check Failed]", error instanceof Error ? error.message : error);

    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: {
            code: "PERMISSION_CHECK_FAILED",
            message: "Failed to validate platform access.",
          },
        },
        { status: 500 },
      ),
    };
  }

  return {
    ok: false,
    response: NextResponse.json(
      {
        ok: false,
        error: {
          code: "PLATFORM_ACCESS_REQUIRED",
          message: "Your account is not authorized to access this platform.",
        },
      },
      { status: 403 },
    ),
  };
}

export async function getAllowedGuildIds(supabase: SupabaseClient, userId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from("guild_memberships").select("guild_id").eq("user_id", userId);

  if (error) {
    throw new Error(`Failed to load guild memberships: ${error.message}`);
  }

  return new Set((data ?? []).map((membership: { guild_id: string }) => membership.guild_id));
}

export async function requireGuildPermission(guildId: string, permission: GuildPermission): Promise<PermissionResult> {
  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    return auth;
  }

  const { supabase, user } = auth.context;
  const { data, error } = await supabase
    .from("guild_memberships")
    .select("guild_id, role, can_read_queue, can_control_player")
    .eq("user_id", user.id)
    .eq("guild_id", guildId)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: {
            code: "PERMISSION_CHECK_FAILED",
            message: "Failed to validate guild permissions.",
          },
        },
        { status: 500 },
      ),
    };
  }

  const membership = data as GuildMembership | null;

  if (!membership || !hasGuildPermission(membership, permission)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: {
            code: "FORBIDDEN",
            message: "You do not have permission to access this guild.",
          },
        },
        { status: 403 },
      ),
    };
  }

  return {
    ok: true,
    context: auth.context,
    membership,
  };
}

export async function logCommandAudit(
  supabase: SupabaseClient,
  input: { command: string; guildId: string; status: string; userId: string },
): Promise<void> {
  const { error } = await supabase.from("command_audit_logs").insert({
    command: input.command,
    guild_id: input.guildId,
    status: input.status,
    user_id: input.userId,
  });

  if (error) {
    console.warn("[Command Audit Log Failed]", error.message);
  }
}

export function hasGuildPermission(membership: GuildMembership, permission: GuildPermission): boolean {
  if (permission === "membership") {
    return true;
  }

  if (membership.role === "owner" || membership.role === "admin") {
    return true;
  }

  // Changing sounds sent by others: owners and admins only, no membership flag grants it.
  if (permission === "manage_soundpad") {
    return false;
  }

  if (permission === "read_queue") {
    return membership.can_read_queue;
  }

  return membership.can_control_player;
}
