import "server-only";

import type { JWK } from "@supabase/supabase-js";
import type { GuildMembership } from "@/lib/auth/access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseConfig } from "@/lib/supabase/config";

export type AllowedUser = { canViewLogs: boolean; memberships: ReadonlyMap<string, GuildMembership> };
type Directory = { keys: JWK[]; loadedAt: number; users: ReadonlyMap<string, AllowedUser> };

// Permissions come from the directory for at most this long after Supabase stops answering.
const MAX_AGE_MS = 60_000;
const REFRESH_INTERVAL_MS = 40_000;

// Instrumentation, middleware and route handlers are separate bundles in the same process.
const shared = globalThis as typeof globalThis & { __ratoDirectory?: Directory; __ratoDirectoryTimer?: NodeJS.Timeout };

/** Signing keys and permissions of every allowed user, or null when they are not available or not recent. */
export function getDirectory(): Directory | null {
  const directory = shared.__ratoDirectory;
  return directory && Date.now() - directory.loadedAt < MAX_AGE_MS ? directory : null;
}

/** Keeps the directory in memory, so a new session does not wait for Supabase. */
export async function startDirectory(): Promise<void> {
  clearInterval(shared.__ratoDirectoryTimer);
  shared.__ratoDirectoryTimer = setInterval(() => void refreshDirectory(), REFRESH_INTERVAL_MS);
  shared.__ratoDirectoryTimer.unref();
  await refreshDirectory();
}

export async function refreshDirectory(): Promise<void> {
  try {
    const loadedAt = Date.now();
    const supabase = createSupabaseAdminClient();
    const [keys, allowed, memberships] = await Promise.all([
      loadSigningKeys(),
      // can_view_logs only exists after migration 0004, so it cannot be selected by name.
      supabase.from("platform_allowed_users").select("*", { count: "exact" }),
      supabase.from("guild_memberships").select("user_id, guild_id, role, can_read_queue, can_control_player", { count: "exact" }),
    ]);

    if (allowed.error) throw new Error(allowed.error.message);
    if (memberships.error) throw new Error(memberships.error.message);
    // The API limits rows per response. A partial list must not be used to decide access.
    if (allowed.count !== allowed.data.length || memberships.count !== memberships.data.length) {
      throw new Error("Too many rows to keep permissions in memory.");
    }

    const guildsByUser = new Map<string, Map<string, GuildMembership>>();
    for (const { user_id: userId, ...membership } of memberships.data as (GuildMembership & { user_id: string })[]) {
      const guilds = guildsByUser.get(userId) ?? new Map<string, GuildMembership>();
      guildsByUser.set(userId, guilds.set(membership.guild_id, membership));
    }

    shared.__ratoDirectory = {
      keys,
      loadedAt,
      users: new Map((allowed.data as { can_view_logs?: boolean; user_id: string }[]).map((user) => [user.user_id, {
        canViewLogs: user.can_view_logs === true,
        memberships: guildsByUser.get(user.user_id) ?? new Map(),
      }])),
    };
  } catch (error) {
    console.warn("[Permission Directory Refresh Failed]", error instanceof Error ? error.message : error);
  }
}

/** Empty for projects that still sign sessions with the legacy shared secret. */
async function loadSigningKeys(): Promise<JWK[]> {
  const { supabasePublishableKey, supabaseUrl } = getSupabaseConfig();
  const response = await fetch(new URL("/auth/v1/.well-known/jwks.json", supabaseUrl), {
    cache: "no-store",
    headers: { apikey: supabasePublishableKey },
  });
  if (!response.ok) throw new Error(`Signing keys request failed with HTTP ${response.status}.`);
  return ((await response.json()) as { keys?: JWK[] }).keys ?? [];
}
