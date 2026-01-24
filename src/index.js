const { Client, GatewayIntentBits, Collection } = require("discord.js");
const { discordToken, logLevel, prefix } = require("./config");
const fs = require("fs");
const path = require("path");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

client.commands = new Collection();

const commandsPath = path.join(__dirname, "commands");
const commandFiles = fs
  .readdirSync(commandsPath)
  .filter((file) => file.endsWith(".js"));

for (const file of commandFiles) {
  const command = require(path.join(commandsPath, file));
  client.commands.set(command.name, command);
}

client.once("ready", () => {
  console.log(`[bot] Logged in as ${client.user.tag} (log level: ${logLevel})`);
});

client.on("messageCreate", async (message) => {
  if (message.author.bot || !message.content.startsWith(prefix)) {
    return;
  }

  const args = message.content.slice(prefix.length).trim().split(/\s+/);
  const commandName = args.shift()?.toLowerCase();
  if (!commandName) {
    return;
  }

  const command = client.commands.get(commandName);
  if (!command) {
    await message.reply(`Comando desconhecido. Use ${prefix}help para ver a lista.`);
    return;
  }

  try {
    await command.execute(message, args);
  } catch (error) {
    console.error(`[bot] Erro ao executar ${commandName}:`, error);
    await message.reply("Ops! Algo deu errado ao executar esse comando.");
  }
});

if (!discordToken) {
  console.error("[bot] DISCORD_TOKEN não configurado. Verifique o arquivo .env.");
  process.exit(1);
}

client.login(discordToken);
