import "server-only";

const DISCORD_USER_GUILDS_URL = "https://discord.com/api/v10/users/@me/guilds";

export type DiscordUserGuild = {
  icon: string | null;
  id: string;
  name: string;
  owner?: boolean;
  permissions?: string;
};

export async function fetchDiscordUserGuilds(providerToken: string): Promise<DiscordUserGuild[]> {
  const response = await fetch(DISCORD_USER_GUILDS_URL, {
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${providerToken}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Discord guilds request failed with HTTP ${response.status}.`);
  }

  const data = (await response.json()) as unknown;

  if (!Array.isArray(data)) {
    throw new Error("Discord guilds response was not an array.");
  }

  return data.filter(isDiscordUserGuild);
}

function isDiscordUserGuild(value: unknown): value is DiscordUserGuild {
  if (!value || typeof value !== "object") {
    return false;
  }

  const guild = value as Record<string, unknown>;

  return typeof guild.id === "string" && typeof guild.name === "string" && (typeof guild.icon === "string" || guild.icon === null);
}
