const { getQueue } = require("../music/queue");

module.exports = {
  name: "volume",
  description: "Set playback volume (0-100).",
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

    const value = Number(args[0]);
    if (Number.isNaN(value) || value < 0 || value > 100) {
      await message.reply("Use `!volume <0-100>` para ajustar o volume.");
      return;
    }

    queue.volume = value;
    const resource = queue.player.state.resource;
    if (resource && resource.volume) {
      resource.volume.setVolume(value / 100);
    }

    await message.reply(`🔊 Volume ajustado para ${value}%.`);
  },
};
