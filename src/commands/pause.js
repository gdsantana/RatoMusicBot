const { getQueue } = require("../music/queue");

module.exports = {
  name: "pause",
  description: "Pause the current track.",
  async execute(message) {
    const queue = getQueue(message.guild.id);
    if (!queue || !queue.current) {
      await message.reply("Não há música tocando agora.");
      return;
    }

    const voiceChannel = message.member?.voice?.channel;
    if (!voiceChannel || queue.voiceChannel.id !== voiceChannel.id) {
      await message.reply("Você precisa estar no mesmo canal de voz que o bot.");
      return;
    }

    queue.player.pause();
    await message.reply("⏸️ Música pausada.");
  },
};
