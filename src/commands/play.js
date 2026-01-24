const { getQueue, createQueue } = require("../music/queue");
const { playNext, setupPlayer } = require("../music/player");
const { resolveTrack } = require("../services/search");

module.exports = {
  name: "play",
  description: "Play a track from a URL or search query.",
  async execute(message, args) {
    const query = args.join(" ");
    if (!query) {
      await message.reply("Use `!play <nome ou link>` para tocar uma música.");
      return;
    }

    const voiceChannel = message.member?.voice?.channel;
    if (!voiceChannel) {
      await message.reply("Você precisa estar em um canal de voz para tocar música.");
      return;
    }

    let queue = getQueue(message.guild.id);
    if (!queue) {
      queue = createQueue({
        guild: message.guild,
        textChannel: message.channel,
        voiceChannel,
      });
      setupPlayer(queue);
    }

    if (queue.voiceChannel.id !== voiceChannel.id) {
      await message.reply("Você precisa estar no mesmo canal de voz que o bot.");
      return;
    }

    const track = await resolveTrack(query, message.author.toString());
    if (!track) {
      await message.reply("Não encontrei resultados para essa busca.");
      return;
    }

    queue.tracks.push(track);
    await message.reply(`✅ Adicionado à fila: **${track.title}** (${track.duration})`);

    if (!queue.current) {
      await playNext(queue);
    }
  },
};
