const {
  AudioPlayerStatus,
  createAudioResource,
  StreamType,
} = require("@discordjs/voice");
const playdl = require("play-dl");
const { destroyQueue } = require("./queue");

async function playTrack(queue, track) {
  try {
    const stream = await playdl.stream(track.url, { quality: 2 });
    const resource = createAudioResource(stream.stream, {
      inputType: stream.type || StreamType.Arbitrary,
      inlineVolume: true,
    });

    if (resource.volume) {
      resource.volume.setVolume(queue.volume / 100);
    }

    queue.player.play(resource);
    queue.current = track;

    await queue.textChannel.send(
      `🎶 Tocando agora: **${track.title}** (${track.duration}) — pedido por ${track.requestedBy}`
    );
  } catch (error) {
    await queue.textChannel.send(
      `❌ Não foi possível tocar **${track.title}**. Pulando para a próxima.`
    );
    console.error("[player] Erro ao tocar faixa:", error);
    queue.current = null;
    await playNext(queue);
  }
}

async function playNext(queue) {
  const nextTrack = queue.tracks.shift();
  if (!nextTrack) {
    await queue.textChannel.send("✅ Fila finalizada. Saindo do canal de voz.");
    destroyQueue(queue.guildId);
    return;
  }

  await playTrack(queue, nextTrack);
}

function setupPlayer(queue) {
  queue.player.on(AudioPlayerStatus.Idle, async () => {
    if (queue.skipping) {
      queue.skipping = false;
    }

    if (queue.current && queue.loopMode === "track") {
      await playTrack(queue, queue.current);
      return;
    }

    if (queue.current && queue.loopMode === "queue") {
      queue.tracks.push(queue.current);
    }

    queue.current = null;
    if (queue.tracks.length > 0) {
      await playNext(queue);
    } else {
      await queue.textChannel.send("✅ Fila finalizada. Saindo do canal de voz.");
      destroyQueue(queue.guildId);
    }
  });

  queue.player.on("error", async (error) => {
    console.error("[player] Erro no player:", error);
    await queue.textChannel.send("⚠️ Ocorreu um erro no player. Tentando seguir a fila.");
    queue.current = null;
    if (queue.tracks.length > 0) {
      await playNext(queue);
    }
  });
}

module.exports = {
  playNext,
  playTrack,
  setupPlayer,
};
