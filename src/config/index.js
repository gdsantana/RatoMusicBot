const dotenv = require("dotenv");

dotenv.config();

const required = ["DISCORD_TOKEN"];
required.forEach((key) => {
  if (!process.env[key]) {
    console.warn(`[config] Missing required environment variable: ${key}`);
  }
});

module.exports = {
  discordToken: process.env.DISCORD_TOKEN,
  logLevel: process.env.LOG_LEVEL || "info",
  prefix: process.env.COMMAND_PREFIX || "!",
};
