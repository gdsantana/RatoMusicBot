const { getQueue } = require("../music/queue");

module.exports = {
  name: "queue",
  description: "Show the current music queue.",
  async execute(message) {
    const queue = getQueue(message.guild.id);
    if (!queue || (!queue.current && queue.tracks.length === 0)) {
      await message.reply("A fila está vazia.");
      return;
    }

    const lines = [];
    if (queue.current) {
      lines.push(`🎵 Agora: **${queue.current.title}** (${queue.current.duration})`);
    }

    if (queue.tracks.length > 0) {
      const upcoming = queue.tracks
        .slice(0, 10)
        .map((track, index) => `**${index + 1}.** ${track.title} (${track.duration})`);
      lines.push("\n📜 Próximas:");
      lines.push(...upcoming);
      if (queue.tracks.length > 10) {
        lines.push(`...e mais ${queue.tracks.length - 10} músicas.`);
      }
    }

    await message.reply(lines.join("\n"));
  },
};
