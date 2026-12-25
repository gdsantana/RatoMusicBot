import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type AccessUser, getAccess } from "@/lib/auth/access";
import { refreshDirectory } from "@/lib/auth/directory";
import { fetchBotApi } from "@/lib/bot-api";
import { fetchDiscordUserGuilds } from "@/lib/discord/user-guilds";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { TtlCache } from "@/lib/ttl-cache";

const NEW_GUILDS_LOOKUP_TIMEOUT_MS = 5_000;

// Each lookup makes the bot ask Discord once per guild. The key has the guilds that were
// looked up, so a guild that just received the bot is never answered from here.
const emptyLookups = new TtlCache<BotGuild[]>({ maxEntries: 500, shouldStore: (guilds) => guilds.length === 0, ttlMs: 60_000 });

type BotGuild = {
  iconUrl?: string | null;
  id: string;
  name: string;
};

type BotGuildsResponse = {
  ok: true;
  data: {
    guilds: BotGuild[];
  };
};

type SyncDiscordGuildMembershipsInput = {
  providerToken: string;
  userId: string;
};

type SyncNewGuildMembershipsInput = {
  accessToken: string;
  knownGuildIds: ReadonlySet<string>;
  /** Guilds of the bot where the user has no membership row. */
  newGuildIds: string[];
  user: AccessUser;
};

export async function syncDiscordGuildMemberships({ providerToken, userId }: SyncDiscordGuildMembershipsInput): Promise<void> {
  const supabase = createSupabaseAdminClient();
  const { data: platformAccess, error: platformAccessError } = await supabase
    .from("platform_allowed_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (platformAccessError) {
    throw new Error(`Failed to validate platform access before Discord guild sync: ${platformAccessError.message}`);
  }

  if (!platformAccess) {
    console.info("[Discord Guild Sync] User is not platform allowed; skipping.");
    return;
  }

  const [discordGuilds, botGuilds] = await Promise.all([fetchDiscordUserGuilds(providerToken), fetchGuilds("/guilds")]);
  const userGuildIds = new Set(discordGuilds.map((guild) => guild.id));
  const sharedGuilds = botGuilds.filter((guild) => userGuildIds.has(guild.id));

  if (sharedGuilds.length === 0) {
    console.info("[Discord Guild Sync] No shared bot guilds found for user.");
    return;
  }

  await insertMissingViewerMemberships(supabase, userId, sharedGuilds);
}

/**
 * Discovers guilds shared by the user and the bot that have no membership row yet, and returns their IDs.
 *
 * The Discord OAuth token only exists right after login, so the bot itself confirms the membership.
 * That lets new guilds show up on any dashboard visit. Callers must validate platform access first.
 */
export async function syncNewGuildMemberships({ accessToken, knownGuildIds, newGuildIds, user }: SyncNewGuildMembershipsInput): Promise<string[]> {
  const discordUserId = user.discordUserId ?? await loadDiscordUserId(accessToken);

  if (!discordUserId) {
    return [];
  }

  const query = new URLSearchParams({ excludeGuildIds: [...knownGuildIds].join(",") });
  const newGuilds = await emptyLookups.get(`${user.id}:${[...newGuildIds].sort().join(",")}`, () =>
    fetchGuilds(`/users/${encodeURIComponent(discordUserId)}/guilds?${query}`, {
      signal: AbortSignal.timeout(NEW_GUILDS_LOOKUP_TIMEOUT_MS),
    }));

  if (newGuilds.length > 0) {
    await insertMissingViewerMemberships(createSupabaseAdminClient(), user.id, newGuilds);
    // The permissions in memory do not have these guilds yet.
    await Promise.all([refreshDirectory(), getAccess(accessToken, 0).catch(() => null)]);
  }

  return newGuilds.map((guild) => guild.id);
}

/** A session accepted by its signature does not have it yet. */
async function loadDiscordUserId(accessToken: string): Promise<string | undefined> {
  const access = await getAccess(accessToken, 0);
  return access.ok ? access.user.discordUserId : undefined;
}

async function insertMissingViewerMemberships(supabase: SupabaseClient, userId: string, guilds: BotGuild[]): Promise<void> {
  const { error: guildsError } = await supabase.from("discord_guilds").upsert(
    guilds.map((guild) => ({
      guild_id: guild.id,
      icon_url: guild.iconUrl ?? null,
      name: guild.name,
    })),
    { onConflict: "guild_id" },
  );

  if (guildsError) {
    throw new Error(`Failed to upsert Discord guilds during sync: ${guildsError.message}`);
  }

  // Existing rows are left untouched: this preserves manual promotions and tolerates concurrent syncs.
  const { data, error: membershipsError } = await supabase
    .from("guild_memberships")
    .upsert(
      guilds.map((guild) => ({
        can_control_player: false,
        can_read_queue: true,
        guild_id: guild.id,
        role: "viewer",
        user_id: userId,
      })),
      { ignoreDuplicates: true, onConflict: "user_id,guild_id" },
    )
    .select("guild_id");

  if (membershipsError) {
    throw new Error(`Failed to insert guild memberships during sync: ${membershipsError.message}`);
  }

  console.info(`[Discord Guild Sync] Inserted ${data?.length ?? 0} viewer guild memberships.`);
}

async function fetchGuilds(path: string, init?: RequestInit): Promise<BotGuild[]> {
  const response = await fetchBotApi(path, init);

  if (!response.ok) {
    throw new Error(`Bot guilds request failed with HTTP ${response.status}.`);
  }

  const data = (await response.json()) as BotGuildsResponse;

  return data.data.guilds;
}
