import "server-only";

import { fetchBotApi } from "@/lib/bot-api";
import { fetchDiscordUserGuilds } from "@/lib/discord/user-guilds";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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

  const [discordGuilds, botGuilds] = await Promise.all([fetchDiscordUserGuilds(providerToken), fetchBotGuilds()]);
  const userGuildIds = new Set(discordGuilds.map((guild) => guild.id));
  const sharedGuilds = botGuilds.filter((guild) => userGuildIds.has(guild.id));

  if (sharedGuilds.length === 0) {
    console.info("[Discord Guild Sync] No shared bot guilds found for user.");
    return;
  }

  const { error: guildsError } = await supabase.from("discord_guilds").upsert(
    sharedGuilds.map((guild) => ({
      guild_id: guild.id,
      icon_url: guild.iconUrl ?? null,
      name: guild.name,
    })),
    { onConflict: "guild_id" },
  );

  if (guildsError) {
    throw new Error(`Failed to upsert Discord guilds during sync: ${guildsError.message}`);
  }

  const sharedGuildIds = sharedGuilds.map((guild) => guild.id);
  const { data: existingMemberships, error: existingMembershipsError } = await supabase
    .from("guild_memberships")
    .select("guild_id")
    .eq("user_id", userId)
    .in("guild_id", sharedGuildIds);

  if (existingMembershipsError) {
    throw new Error(`Failed to load existing guild memberships during sync: ${existingMembershipsError.message}`);
  }

  const existingGuildIds = new Set((existingMemberships ?? []).map((membership: { guild_id: string }) => membership.guild_id));
  const membershipsToInsert = sharedGuilds
    .filter((guild) => !existingGuildIds.has(guild.id))
    .map((guild) => ({
      can_control_player: false,
      can_read_queue: true,
      guild_id: guild.id,
      role: "viewer",
      user_id: userId,
    }));

  if (membershipsToInsert.length === 0) {
    console.info("[Discord Guild Sync] Existing memberships already cover shared bot guilds.");
    return;
  }

  const { error: insertMembershipsError } = await supabase.from("guild_memberships").insert(membershipsToInsert);

  if (insertMembershipsError) {
    throw new Error(`Failed to insert guild memberships during sync: ${insertMembershipsError.message}`);
  }

  console.info(`[Discord Guild Sync] Inserted ${membershipsToInsert.length} viewer guild memberships.`);
}

async function fetchBotGuilds(): Promise<BotGuild[]> {
  const response = await fetchBotApi("/guilds");

  if (!response.ok) {
    throw new Error(`Bot guilds request failed with HTTP ${response.status}.`);
  }

  const data = (await response.json()) as BotGuildsResponse;

  return data.data.guilds;
}
