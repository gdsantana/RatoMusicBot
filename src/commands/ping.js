module.exports = {
  name: "ping",
  description: "Respond with pong to verify the bot is online.",
  async execute(message) {
    await message.reply("Pong! 🐭");
  },
};
