import { joinVoiceChannel, VoiceConnectionStatus, type VoiceConnection } from '@discordjs/voice';
import { ChannelType, type Client, type VoiceChannel } from 'discord.js';

import { createQueue, getQueue, type GuildQueue } from './queue-manager';

export type VoiceConnectionErrorCode =
  | 'BOT_NOT_READY'
  | 'GUILD_NOT_FOUND'
  | 'VOICE_CHANNEL_NOT_FOUND'
  | 'INVALID_VOICE_CHANNEL'
  | 'MISSING_VOICE_PERMISSIONS'
  | 'VOICE_CONNECTION_FAILED';

export class VoiceConnectionServiceError extends Error {
  code: VoiceConnectionErrorCode;
  statusCode: number;

  constructor(code: VoiceConnectionErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'VoiceConnectionServiceError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export type ConnectToVoiceChannelResult = {
  guildId: string;
  channelId: string;
  channelName: string;
  channel: VoiceChannel;
  connection: VoiceConnection;
  queue: GuildQueue;
};

export async function connectToVoiceChannelById(
  client: Client,
  guildId: string,
  channelId: string,
  requireIdleQueue = false
): Promise<ConnectToVoiceChannelResult> {
  if (!client.isReady() || !client.user) {
    throw new VoiceConnectionServiceError('BOT_NOT_READY', 503, 'Bot is not ready yet.');
  }

  const guild = await client.guilds.fetch(guildId).catch(() => null);

  if (!guild) {
    throw new VoiceConnectionServiceError('GUILD_NOT_FOUND', 404, 'Guild not found or bot is not present in it.');
  }

  const channel = await guild.channels.fetch(channelId).catch(() => null);

  if (!channel) {
    throw new VoiceConnectionServiceError('VOICE_CHANNEL_NOT_FOUND', 404, 'Voice channel not found.');
  }

  if (channel.type !== ChannelType.GuildVoice) {
    throw new VoiceConnectionServiceError('INVALID_VOICE_CHANNEL', 400, 'Invalid voice channel.');
  }

  const permissions = channel.permissionsFor(client.user);
  const hasRequiredPermissions = permissions
    ? permissions.has('ViewChannel') && permissions.has('Connect') && permissions.has('Speak')
    : false;

  if (!hasRequiredPermissions) {
    throw new VoiceConnectionServiceError(
      'MISSING_VOICE_PERMISSIONS',
      403,
      'Missing permissions to view, connect, or speak in this voice channel.'
    );
  }

  let queue = getQueue(guild.id);
  const playbackActive = Boolean(queue && (queue.currentSong || queue.songs.length || queue.mixer));
  if (playbackActive && queue!.voiceChannel.id !== channel.id) {
    throw new VoiceConnectionServiceError('VOICE_CONNECTION_FAILED', 409, 'Playback is already active in another voice channel.');
  }
  if (requireIdleQueue && playbackActive) {
    throw new VoiceConnectionServiceError('VOICE_CONNECTION_FAILED', 409, 'Queue playback is active in this guild.');
  }

  if (queue && queue.voiceChannel.id === channel.id && queue.connection.state.status === VoiceConnectionStatus.Ready) {
    return { guildId: guild.id, channelId: channel.id, channelName: channel.name, channel, connection: queue.connection, queue };
  }

  let connection: VoiceConnection;

  try {
    connection = joinVoiceChannel({
      guildId: guild.id,
      channelId: channel.id,
      adapterCreator: guild.voiceAdapterCreator
    });
  } catch (error) {
    throw new VoiceConnectionServiceError('VOICE_CONNECTION_FAILED', 502, 'Failed to connect to the voice channel.');
  }

  if (queue) {
    queue.setVoiceConnection(channel, connection);
  } else {
    queue = createQueue(guild.id, channel, connection);
  }

  return {
    guildId: guild.id,
    channelId: channel.id,
    channelName: channel.name,
    channel,
    connection,
    queue
  };
}
