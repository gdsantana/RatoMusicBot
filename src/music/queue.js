const {
  joinVoiceChannel,
  createAudioPlayer,
  NoSubscriberBehavior,
  getVoiceConnection,
} = require("@discordjs/voice");

const queues = new Map();

function getQueue(guildId) {
  return queues.get(guildId);
}

function createQueue({ guild, textChannel, voiceChannel }) {
  const connection = joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
  });

  const player = createAudioPlayer({
    behaviors: {
      noSubscriber: NoSubscriberBehavior.Pause,
    },
  });

  connection.subscribe(player);

  const queue = {
    guildId: guild.id,
    textChannel,
    voiceChannel,
    connection,
    player,
    tracks: [],
    current: null,
    volume: 50,
    loopMode: "off",
    skipping: false,
  };

  queues.set(guild.id, queue);
  return queue;
}

function destroyQueue(guildId) {
  const queue = queues.get(guildId);
  if (!queue) {
    return;
  }

  const connection = getVoiceConnection(guildId);
  if (connection) {
    connection.destroy();
  }

  queues.delete(guildId);
}

module.exports = {
  getQueue,
  createQueue,
  destroyQueue,
};
