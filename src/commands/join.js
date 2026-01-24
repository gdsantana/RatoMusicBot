const { joinVoiceChannel } = require("@discordjs/voice");

module.exports = {
  name: "join",
  description: "Join the voice channel the user is currently in.",
  async execute(message) {
    const channel = message.member?.voice?.channel;
    if (!channel) {
      await message.reply("Você precisa estar em um canal de voz para eu entrar.");
      return;
    }

    joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
    });

    await message.reply(`Conectado em **${channel.name}**.`);
  },
};
