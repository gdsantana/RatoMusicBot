import "server-only";

import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { TtlCache } from "@/lib/ttl-cache";

export type GuildMembership = {
  can_control_player: boolean;
  can_read_queue: boolean;
  guild_id: string;
  role: "owner" | "admin" | "dj" | "viewer";
};

export type Access =
  | {
      ok: true;
      memberships: ReadonlyMap<string, GuildMembership>;
      /** Bound to this access token. It never refreshes the session, so it is safe outside a request. */
      supabase: SupabaseClient;
      user: User;
    }
  | { ok: false; reason: "UNAUTHORIZED" }
  | { ok: false; reason: "PLATFORM_ACCESS_REQUIRED"; user: User };

// A revoked session or permission stops working within this time.
const ACCESS_TTL_MS = 60_000;
const ACCESS_REFRESH_AFTER_MS = 30_000;

// Middleware and route handlers are separate bundles in the same process.
const shared = globalThis as typeof globalThis & { __ratoAccessCache?: TtlCache<Access> };
const accessCache = (shared.__ratoAccessCache ??= new TtlCache<Access>({
  maxEntries: 500,
  refreshAfterMs: ACCESS_REFRESH_AFTER_MS,
  // Denials are always checked again, so granting access takes effect immediately.
  shouldStore: (access) => access.ok,
  ttlMs: ACCESS_TTL_MS,
}));

export function getAccess(accessToken: string, maxAgeMs?: number): Promise<Access> {
  return accessCache.get(accessToken, () => loadAccess(accessToken), maxAgeMs);
}

export function forgetAccess(accessToken: string): void {
  accessCache.delete(accessToken);
}

async function loadAccess(accessToken: string): Promise<Access> {
  const userId = getTokenSubject(accessToken);
  if (!userId) return { ok: false, reason: "UNAUTHORIZED" };

  const { supabasePublishableKey, supabaseUrl } = getSupabaseConfig();
  const supabase = createClient(supabaseUrl, supabasePublishableKey, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });

  // The subject is not trusted yet: Supabase validates the token in each of these
  // requests, and the results are discarded unless Auth confirms the same user.
  const [auth, platform, memberships] = await Promise.all([
    supabase.auth.getUser(accessToken),
    supabase.from("platform_allowed_users").select("user_id").eq("user_id", userId).maybeSingle(),
    supabase.from("guild_memberships").select("guild_id, role, can_read_queue, can_control_player").eq("user_id", userId),
  ]);

  if (auth.error && (!auth.error.status || auth.error.status >= 500)) {
    throw new Error(`Failed to validate session: ${auth.error.message}`);
  }

  const user = auth.data.user;
  if (auth.error || !user || user.id !== userId) return { ok: false, reason: "UNAUTHORIZED" };
  if (platform.error) throw new Error(`Failed to validate platform access: ${platform.error.message}`);
  if (!platform.data) return { ok: false, reason: "PLATFORM_ACCESS_REQUIRED", user };
  if (memberships.error) throw new Error(`Failed to load guild memberships: ${memberships.error.message}`);

  return {
    ok: true,
    memberships: new Map((memberships.data as GuildMembership[]).map((membership) => [membership.guild_id, membership])),
    supabase,
    user,
  };
}

function getTokenSubject(accessToken: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { sub?: unknown };
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}
