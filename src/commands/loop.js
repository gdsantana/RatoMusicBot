const { getQueue } = require("../music/queue");

module.exports = {
  name: "loop",
  description: "Set loop mode (off, track, queue).",
  async execute(message, args) {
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

    const mode = (args[0] || "").toLowerCase();
    const validModes = ["off", "track", "queue"];
    if (!validModes.includes(mode)) {
      await message.reply("Use `!loop off|track|queue` para definir o modo de repetição.");
      return;
    }

    queue.loopMode = mode;
    const label = mode === "off" ? "desativado" : mode === "track" ? "da faixa" : "da fila";
    await message.reply(`🔁 Loop ${label}.`);
  },
};
