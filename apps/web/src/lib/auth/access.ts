import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getDirectory } from "@/lib/auth/directory";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { TtlCache } from "@/lib/ttl-cache";

export type GuildMembership = {
  can_control_player: boolean;
  can_read_queue: boolean;
  guild_id: string;
  role: "owner" | "admin" | "dj" | "viewer";
};

type TokenHeader = { alg?: string; kid?: string };
type TokenClaims = { email?: string; exp: number; role?: string; sub: string; user_metadata?: Record<string, unknown> };
export type AccessUser = {
  /** Missing until Supabase confirms the session: tokens only carry `user_metadata`, which users can edit. */
  discordUserId?: string;
  email?: string;
  id: string;
  user_metadata: Record<string, unknown>;
};

export type Access =
  | {
      ok: true;
      canViewLogs: boolean;
      memberships: ReadonlyMap<string, GuildMembership>;
      /** Bound to this access token. It never refreshes the session, so it is safe outside a request. */
      supabase: SupabaseClient;
      user: AccessUser;
    }
  | { ok: false; reason: "UNAUTHORIZED" }
  | { ok: false; reason: "PLATFORM_ACCESS_REQUIRED" };

// A revoked session or permission stops working within this time.
const ACCESS_TTL_MS = 60_000;
const ACCESS_REFRESH_AFTER_MS = 30_000;
// Lets the first page of a session finish before its confirmation competes for the CPU.
const CONFIRMATION_DELAY_MS = 250;

// Middleware and route handlers are separate bundles in the same process.
const shared = globalThis as typeof globalThis & {
  __ratoAccessCache?: TtlCache<Access>;
  __ratoRejectedTokens?: Set<string>;
  __ratoTrustedTokens?: Set<string>;
};
const accessCache = (shared.__ratoAccessCache ??= new TtlCache<Access>({
  maxEntries: 500,
  refreshAfterMs: ACCESS_REFRESH_AFTER_MS,
  // Denials are always checked again, so granting access takes effect immediately.
  shouldStore: (access) => access.ok,
  ttlMs: ACCESS_TTL_MS,
}));

// Tokens Supabase refused, or that logged out here. Their signature is no longer enough.
const rejectedTokens = (shared.__ratoRejectedTokens ??= new Set<string>());
// Tokens this server received from Supabase, or that Supabase confirmed. Projects on the legacy
// HS256 secret have no public key, so this is how their sessions start without waiting.
const trustedTokens = (shared.__ratoTrustedTokens ??= new Set<string>());
const MAX_REMEMBERED_TOKENS = 5000;

/** With `maxAgeMs`, 0 always asks Supabase. Without it, a new token may be accepted by its signature or origin while Supabase confirms the session. */
export async function getAccess(accessToken: string, maxAgeMs?: number): Promise<Access> {
  const load = () => loadAccess(accessToken);

  if (maxAgeMs === undefined && !accessCache.has(accessToken)) {
    const access = await verifyLocally(accessToken);

    if (access) {
      accessCache.set(accessToken, access);
      setTimeout(() => void accessCache.get(accessToken, load, 0).catch(() => {}), CONFIRMATION_DELAY_MS).unref();
      return access;
    }
  }

  return accessCache.get(accessToken, load, maxAgeMs);
}

export function forgetAccess(accessToken: string): void {
  reject(accessToken);
  accessCache.delete(accessToken);
}

/** Only for tokens that came in a response from Supabase, never for tokens read from a request. */
export function trustAccessToken(accessToken: string): void {
  remember(trustedTokens, accessToken);
}

/** Trusts the tokens that this client gets when it refreshes a session. */
export function trustRefreshedTokens({ auth }: Pick<SupabaseClient, "auth">): void {
  auth.onAuthStateChange((event, session) => {
    if (event === "TOKEN_REFRESHED" && session) trustAccessToken(session.access_token);
  });
}

function reject(accessToken: string): void {
  trustedTokens.delete(accessToken);
  remember(rejectedTokens, accessToken);
}

function remember(tokens: Set<string>, accessToken: string): void {
  if (tokens.size >= MAX_REMEMBERED_TOKENS) tokens.delete(tokens.values().next().value!);
  tokens.add(accessToken);
}

/** Returns null whenever the answer has to come from Supabase, including every denial. */
async function verifyLocally(accessToken: string): Promise<Access | null> {
  const directory = getDirectory();
  const token = decodeToken(accessToken);
  if (!directory || !token || rejectedTokens.has(accessToken)) return null;

  const allowed = directory.users.get(token.payload.sub);
  if (!allowed) return null;

  const supabase = createTokenClient(accessToken);
  let claims = token.payload;

  if (!trustedTokens.has(accessToken) && !hasSecretSignature(accessToken, token.header)) {
    if (!directory.keys.some((key) => key.kid === token.header.kid)) return null;
    const { data } = await supabase.auth.getClaims(accessToken, { jwks: { keys: directory.keys } }).catch(() => ({ data: null }));
    if (!data) return null;
    claims = data.claims;
  }

  if (claims.role !== "authenticated" || claims.exp * 1000 <= Date.now()) return null;
  return { ok: true, ...allowed, supabase, user: { email: claims.email, id: claims.sub, user_metadata: claims.user_metadata ?? {} } };
}

async function loadAccess(accessToken: string): Promise<Access> {
  const access = await requestAccess(accessToken);
  if (!access.ok) reject(accessToken);
  else if (!rejectedTokens.has(accessToken)) trustAccessToken(accessToken);
  return access;
}

function createTokenClient(accessToken: string): SupabaseClient {
  const { supabasePublishableKey, supabaseUrl } = getSupabaseConfig();
  return createClient(supabaseUrl, supabasePublishableKey, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });
}

async function requestAccess(accessToken: string): Promise<Access> {
  const userId = decodeToken(accessToken)?.payload.sub;
  if (!userId) return { ok: false, reason: "UNAUTHORIZED" };
  const supabase = createTokenClient(accessToken);

  // The subject is not trusted yet: Supabase validates the token in each of these
  // requests, and the results are discarded unless Auth confirms the same user.
  const [auth, platform, memberships] = await Promise.all([
    supabase.auth.getUser(accessToken),
    supabase.from("platform_allowed_users").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("guild_memberships").select("guild_id, role, can_read_queue, can_control_player").eq("user_id", userId),
  ]);

  if (auth.error && (!auth.error.status || auth.error.status >= 500)) {
    throw new Error(`Failed to validate session: ${auth.error.message}`);
  }

  const user = auth.data.user;
  if (auth.error || !user || user.id !== userId) return { ok: false, reason: "UNAUTHORIZED" };
  if (platform.error) throw new Error(`Failed to validate platform access: ${platform.error.message}`);
  if (!platform.data) return { ok: false, reason: "PLATFORM_ACCESS_REQUIRED" };
  if (memberships.error) throw new Error(`Failed to load guild memberships: ${memberships.error.message}`);

  return {
    ok: true,
    // The column only exists after migration 0004.
    canViewLogs: (platform.data as { can_view_logs?: boolean }).can_view_logs === true,
    memberships: new Map((memberships.data as GuildMembership[]).map((membership) => [membership.guild_id, membership])),
    supabase,
    user: {
      // `identities` is controlled by the auth provider.
      discordUserId: user.identities?.find((identity) => identity.provider === "discord")?.id,
      email: user.email,
      id: user.id,
      user_metadata: user.user_metadata,
    },
  };
}

/** For projects on the legacy HS256 secret, when the server has it. */
function hasSecretSignature(accessToken: string, header: TokenHeader): boolean {
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret || header.alg !== "HS256") return false;

  const end = accessToken.lastIndexOf(".");
  const expected = createHmac("sha256", secret).update(accessToken.slice(0, end)).digest();
  const received = Buffer.from(accessToken.slice(end + 1), "base64url");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/** The content is not trusted until the signature or Supabase confirms it. */
function decodeToken(accessToken: string): { header: TokenHeader; payload: TokenClaims } | null {
  try {
    const [header, payload] = accessToken.split(".", 2).map((part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8")));
    return typeof payload?.sub === "string" ? { header, payload } : null;
  } catch {
    return null;
  }
}
