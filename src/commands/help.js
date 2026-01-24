module.exports = {
  name: "help",
  description: "List available commands.",
  async execute(message) {
    await message.reply(
      "Comandos: !ping, !join, !leave, !play, !queue, !skip, !stop, !pause, !resume, !volume, !loop"
    );
  },
};
