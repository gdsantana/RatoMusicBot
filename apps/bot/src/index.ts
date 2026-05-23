import { Client, GatewayIntentBits, MessageFlags, type GuildTextBasedChannel } from 'discord.js';
import { joinVoiceChannel } from '@discordjs/voice';
import play from 'play-dl';
import './config/load-env';

import { startApiServer } from './api/server';
import { createQueue, getQueue, type LoopMode, type Song } from './music/queue-manager';

// Criação do cliente Discord com as intents necessárias
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages
  ]
});

startApiServer(client);

// Evento quando o bot estiver pronto
client.once('clientReady', () => {
  if (!client.user) return;

  console.log(`🚀 Bot online com sucesso como ${client.user.tag}!`);
  client.user.setActivity({
    name: 'músicas no canal de voz | /play',
    type: 2 // LISTENING
  });
});

// Tratamento de Interações (Slash Commands)
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (!interaction.inCachedGuild()) {
    return interaction.reply({
      content: '❌ Este comando só pode ser utilizado dentro de um servidor do Discord.',
      flags: MessageFlags.Ephemeral
    });
  }

  const { commandName, guildId, channel } = interaction;

  // COMANDO: PLAY
  if (commandName === 'play') {
    await interaction.deferReply(); // O processo de busca e conexão pode levar mais do que 3 segundos

    const link = interaction.options.getString('link');
    if (!link) {
      return interaction.editReply('❌ Informe um link ou termo de busca para tocar música.');
    }

    if (!channel || !('send' in channel)) {
      return interaction.editReply('❌ Este comando precisa ser usado em um canal de texto do servidor.');
    }
    const textChannel = channel as GuildTextBasedChannel;
    
    // Busca o membro atualizado da guilda para evitar problemas de cache do Discord
    const guildMember = await interaction.guild.members.fetch(interaction.user.id);
    const voiceChannel = guildMember.voice?.channel;

    // Validações iniciais de conexão
    if (!voiceChannel) {
      return interaction.editReply('❌ Você precisa estar conectado a um canal de voz para tocar música!');
    }

    if (!client.user) {
      return interaction.editReply('❌ O bot ainda não está pronto para entrar no canal de voz.');
    }

    const permissions = voiceChannel.permissionsFor(client.user);
    if (!permissions) {
      return interaction.editReply('❌ Não foi possível verificar minhas permissões no canal de voz.');
    }

    if (!permissions.has('Connect') || !permissions.has('Speak')) {
      return interaction.editReply('❌ Eu preciso das permissões **Conectar (Connect)** e **Falar (Speak)** no seu canal de voz!');
    }

    // Gerencia a fila de reprodução
    let queue = getQueue(guildId);
    if (!queue) {
      const connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: guildId,
        adapterCreator: voiceChannel.guild.voiceAdapterCreator
      });
      queue = createQueue(guildId, textChannel, voiceChannel, connection);
    }

    try {
      let videoInfo = null;
      let resolvedUrl = null;

      // Valida se o link enviado é do YouTube
      const validationType = play.yt_validate(link);

      if (validationType === 'video') {
        resolvedUrl = link;
        videoInfo = await play.video_info(link);
      } else if (validationType === 'playlist') {
        // Se for playlist, avisamos e extraímos o primeiro vídeo
        const playlist = await play.playlist_info(link, { incomplete: true });
        const [firstVideo] = await playlist.all_videos();
        if (!firstVideo) {
          return interaction.editReply('❌ Não foi possível carregar músicas desta playlist.');
        }
        resolvedUrl = firstVideo.url;
        videoInfo = await play.video_info(resolvedUrl);
        textChannel.send('⚠️ Links de Playlist não são totalmente suportados. Adicionando a primeira música da playlist à fila.');
      } else {
        // Não é link válido, efetua pesquisa no YouTube pelo termo informado
        const searchResults = await play.search(link, { limit: 1 });
        if (searchResults.length === 0) {
          return interaction.editReply(`❌ Nenhuma música encontrada para: \`${link}\``);
        }
        resolvedUrl = searchResults[0].url;
        videoInfo = await play.video_info(resolvedUrl);
      }

      // Garante suporte tanto para objetos InfoData quanto para YouTubeVideo direto
      const details = (videoInfo as any)?.video_details || videoInfo as any;

      const song: Song = {
        title: details?.title || 'Música do YouTube',
        url: details?.url || resolvedUrl,
        duration: details?.durationRaw || '00:00',
        requester: interaction.user.username
      };

      if (!song.url) {
        return interaction.editReply('❌ Não foi possível obter uma URL válida para tocar esta música.');
      }

      queue.addSong(song);
      await interaction.editReply(`✅ Adicionado à fila: **${song.title}**`);
    } catch (error) {
      console.error(`[Play CMD Error]`, error);
      await interaction.editReply('❌ Ocorreu um erro ao tentar buscar ou processar a música.');
    }
  }

  // COMANDO: PAUSE
  if (commandName === 'pause') {
    const queue = getQueue(guildId);
    if (!queue) {
      return interaction.reply({ content: '❌ Não há nenhuma música tocando no momento.', flags: MessageFlags.Ephemeral });
    }

    const paused = queue.pause();
    if (paused) {
      interaction.reply('⏸️ Reprodução pausada!');
    } else {
      interaction.reply({ content: '⚠️ O reprodutor já está pausado ou não está ativo.', flags: MessageFlags.Ephemeral });
    }
  }

  // COMANDO: RESUME
  if (commandName === 'resume') {
    const queue = getQueue(guildId);
    if (!queue) {
      return interaction.reply({ content: '❌ Não há nenhuma música ativa no momento.', flags: MessageFlags.Ephemeral });
    }

    const resumed = queue.resume();
    if (resumed) {
      interaction.reply('▶️ Reprodução retomada!');
    } else {
      interaction.reply({ content: '⚠️ O reprodutor já está tocando ou não está pausado.', flags: MessageFlags.Ephemeral });
    }
  }

  // COMANDO: SKIP
  if (commandName === 'skip') {
    const queue = getQueue(guildId);
    if (!queue) {
      return interaction.reply({ content: '❌ Não há nenhuma música tocando na fila.', flags: MessageFlags.Ephemeral });
    }

    const skipped = queue.skip();
    if (skipped) {
      interaction.reply('⏭️ Música pulada!');
    } else {
      interaction.reply({ content: '⚠️ Não foi possível pular a música.', flags: MessageFlags.Ephemeral });
    }
  }

  // COMANDO: STOP
  if (commandName === 'stop') {
    const queue = getQueue(guildId);
    if (!queue) {
      return interaction.reply({ content: '❌ Não há nenhuma fila ativa para parar.', flags: MessageFlags.Ephemeral });
    }

    queue.stop();
    interaction.reply('⏹️ Fila limpa e bot desconectado!');
  }

  // COMANDO: LOOP
  if (commandName === 'loop') {
    const queue = getQueue(guildId);
    if (!queue) {
      return interaction.reply({ content: '❌ Não há nenhuma música tocando para configurar o loop.', flags: MessageFlags.Ephemeral });
    }

    const modo = interaction.options.getString('modo') as LoopMode | null;
    if (!modo) {
      return interaction.reply({ content: '❌ Informe um modo de repetição válido.', flags: MessageFlags.Ephemeral });
    }
    queue.loop = modo;

    const nomesModos: Record<LoopMode, string> = {
      off: 'Desativado ❌',
      song: 'Música Atual 🔂',
      queue: 'Fila Inteira 🔁'
    };

    interaction.reply(`🔄 Repetição configurada para: **${nomesModos[modo]}**`);
  }

  // COMANDO: QUEUE
  if (commandName === 'queue') {
    const queue = getQueue(guildId);
    if (!queue || (!queue.currentSong && queue.songs.length === 0)) {
      return interaction.reply({ content: '❌ Não há músicas na fila no momento.', flags: MessageFlags.Ephemeral });
    }

    if (!queue.currentSong) {
      return interaction.reply({ content: '❌ Não há músicas na fila no momento.', flags: MessageFlags.Ephemeral });
    }

    let queueMsg = `**Tocando agora:**\n🎶 **${queue.currentSong.title}** [${queue.currentSong.duration}] (Solicitado por: *${queue.currentSong.requester}*)\n\n`;

    if (queue.songs.length > 0) {
      queueMsg += `**Próximas Músicas:**\n`;
      queue.songs.slice(0, 10).forEach((song, index) => {
        queueMsg += `${index + 1}. **${song.title}** [${song.duration}] (Solicitado por: *${song.requester}*)\n`;
      });

      if (queue.songs.length > 10) {
        queueMsg += `\n...e mais ${queue.songs.length - 10} música(s) na fila.`;
      }
    }

    const nomesModos: Record<LoopMode, string> = {
      off: 'Desativado ❌',
      song: 'Música Atual 🔂',
      queue: 'Fila Inteira 🔁'
    };
    queueMsg += `\n\n🔄 **Modo de Repetição:** ${nomesModos[queue.loop]}`;

    interaction.reply({ content: queueMsg });
  }
});

// Tratamento de erros globais para evitar que o bot caia
process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️ [Unhandled Rejection] em:', promise, 'razão:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('⚠️ [Uncaught Exception]:', error);
});

client.login(process.env.DISCORD_TOKEN);
