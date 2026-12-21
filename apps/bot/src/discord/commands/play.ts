import { MessageFlags, type ChatInputCommandInteraction, type Client, type GuildTextBasedChannel } from 'discord.js';

import { getPlayRequestId, logOperational } from '../../logs/operational-log';
import { executePlay, type FailedExecutePlayResult } from '../../music/play-service';
import type { QueueEvents } from '../../music/queue-manager';

type CachedChatInputCommandInteraction = ChatInputCommandInteraction<'cached'>;

function createDiscordQueueEvents(textChannel: GuildTextBasedChannel): QueueEvents {
  return {
    onNowPlaying: async (song) => {
      await textChannel.send(`🎶 Tocando agora: **${song.title}** [${song.duration}] (Solicitado por: ${song.requester})`);
    },
    onQueued: async (song) => {
      await textChannel.send(`📝 Adicionada à fila: **${song.title}** (Solicitado por: ${song.requester})`);
    },
    onFinished: async () => {
      await textChannel.send('🎵 A fila acabou! Desconectando do canal de voz.');
    },
    onPlaybackError: async (song) => {
      await textChannel.send(`❌ Não foi possível reproduzir **${song.title}**. Pulando para a próxima música...`);
    }
  };
}

function getDiscordPlayErrorMessage(result: FailedExecutePlayResult): string {
  switch (result.code) {
    case 'EMPTY_QUERY':
      return '❌ Informe um link ou termo de busca para tocar música.';
    case 'BOT_NOT_READY':
      return '❌ O bot ainda não está pronto para entrar no canal de voz.';
    case 'GUILD_NOT_FOUND':
      return '❌ Servidor não encontrado.';
    case 'VOICE_CHANNEL_NOT_FOUND':
      return '❌ Canal de voz não encontrado.';
    case 'INVALID_VOICE_CHANNEL':
      return '❌ Canal de voz inválido.';
    case 'MISSING_VOICE_PERMISSIONS':
      return '❌ Eu preciso das permissões **Ver canal (ViewChannel)**, **Conectar (Connect)** e **Falar (Speak)** no canal de voz!';
    case 'VOICE_CONNECTION_FAILED':
      return '❌ Não foi possível conectar ao canal de voz.';
    case 'SONG_RESOLVE_FAILED':
      return `❌ ${result.message}`;
    case 'MIXER_ACTIVE':
      return '❌ O mixer está ativo. Use `/mixer add` para adicionar uma faixa.';
  }
}

export async function handlePlayCommand(client: Client, interaction: CachedChatInputCommandInteraction): Promise<void> {
  const playRequestId = getPlayRequestId(undefined);
  await interaction.deferReply();

  const query = interaction.options.getString('link');

  if (!query) {
    await interaction.editReply('❌ Informe um link ou termo de busca para tocar música.');
    return;
  }

  const { channel } = interaction;

  if (!channel || !('send' in channel)) {
    await interaction.editReply('❌ Este comando precisa ser usado em um canal de texto do servidor.');
    return;
  }

  const guildMember = await interaction.guild.members.fetch(interaction.user.id);
  const voiceChannel = guildMember.voice?.channel;

  if (!voiceChannel) {
    logOperational({ playRequestId, guildId: interaction.guildId, level: 'warn', stage: 'voice',
      code: 'REQUESTER_NOT_IN_VOICE', message: 'Requester was not connected to a voice channel' });
    await interaction.editReply('❌ Você precisa estar conectado a um canal de voz para tocar música!');
    return;
  }

  const result = await executePlay({
    client,
    guildId: interaction.guildId,
    voiceChannelId: voiceChannel.id,
    query,
    requester: interaction.user.username,
    playRequestId,
    events: createDiscordQueueEvents(channel as GuildTextBasedChannel)
  });

  if (!result.ok) {
    await interaction.editReply(getDiscordPlayErrorMessage(result));
    return;
  }

  for (const warning of result.warnings) {
    await (channel as GuildTextBasedChannel).send(`⚠️ ${warning}`);
  }

  await interaction.editReply(`✅ Adicionado à fila: **${result.song.title}**`);
}

export async function replyGuildOnly(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.reply({
    content: '❌ Este comando só pode ser utilizado dentro de um servidor do Discord.',
    flags: MessageFlags.Ephemeral
  });
}
