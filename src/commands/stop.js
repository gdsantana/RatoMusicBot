const { getQueue, destroyQueue } = require("../music/queue");

module.exports = {
  name: "stop",
  description: "Stop playback and clear the queue.",
  async execute(message) {
    const queue = getQueue(message.guild.id);
    if (!queue) {
      await message.reply("Não há música tocando agora.");
      return;
    }

    const voiceChannel = message.member?.voice?.channel;
    if (!voiceChannel || queue.voiceChannel.id !== voiceChannel.id) {
      await message.reply("Você precisa estar no mesmo canal de voz que o bot.");
      return;
    }

    queue.tracks = [];
    queue.current = null;
    queue.loopMode = "off";
    queue.player.stop();
    destroyQueue(message.guild.id);

    await message.reply("🛑 Reprodução encerrada e fila limpa.");
  },
};
