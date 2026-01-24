const { getVoiceConnection } = require("@discordjs/voice");

module.exports = {
  name: "leave",
  description: "Leave the current voice channel.",
  async execute(message) {
    const connection = getVoiceConnection(message.guild.id);
    if (!connection) {
      await message.reply("Não estou em um canal de voz agora.");
      return;
    }

    connection.destroy();
    await message.reply("Saindo do canal de voz. Até já!");
  },
};
