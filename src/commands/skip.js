const { getQueue } = require("../music/queue");
const { playNext } = require("../music/player");

module.exports = {
  name: "skip",
  description: "Skip the current track.",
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

    queue.skipping = true;
    queue.current = null;
    queue.player.stop();
    await playNext(queue);
    await message.reply("⏭️ Pulando para a próxima música.");
  },
};
