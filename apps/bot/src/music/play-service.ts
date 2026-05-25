import { joinVoiceChannel } from '@discordjs/voice';
import type { Client, VoiceBasedChannel } from 'discord.js';

import { createQueue, getQueue, type QueueEvents, type Song } from './queue-manager';
import { resolveSong } from './youtube-resolver';

export type ExecutePlayInput = {
  client: Client;
  guildId: string;
  voiceChannelId: string;
  query: string;
  requester: string;
  events?: QueueEvents;
};

export type ExecutePlayResult =
  | {
      ok: true;
      song: Song;
      status: 'started' | 'queued';
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
    };

async function getVoiceChannel(client: Client, guildId: string, voiceChannelId: string): Promise<VoiceBasedChannel | null> {
  const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);

  if (!guild) {
    return null;
  }

  const channel = guild.channels.cache.get(voiceChannelId) || await guild.channels.fetch(voiceChannelId).catch(() => null);

  if (!channel?.isVoiceBased()) {
    return null;
  }

  return channel;
}

export async function executePlay(input: ExecutePlayInput): Promise<ExecutePlayResult> {
  const query = input.query.trim();

  if (!query) {
    return { ok: false, error: '❌ Informe um link ou termo de busca para tocar música.' };
  }

  if (!input.client.user) {
    return { ok: false, error: '❌ O bot ainda não está pronto para entrar no canal de voz.' };
  }

  const voiceChannel = await getVoiceChannel(input.client, input.guildId, input.voiceChannelId);

  if (!voiceChannel) {
    return { ok: false, error: '❌ Canal de voz não encontrado.' };
  }

  const permissions = voiceChannel.permissionsFor(input.client.user);

  if (!permissions) {
    return { ok: false, error: '❌ Não foi possível verificar minhas permissões no canal de voz.' };
  }

  if (!permissions.has('Connect') || !permissions.has('Speak')) {
    return { ok: false, error: '❌ Eu preciso das permissões **Conectar (Connect)** e **Falar (Speak)** no seu canal de voz!' };
  }

  try {
    let queue = getQueue(input.guildId);
    const status: 'started' | 'queued' = queue?.currentSong ? 'queued' : 'started';

    if (!queue) {
      const connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: input.guildId,
        adapterCreator: voiceChannel.guild.voiceAdapterCreator
      });

      queue = createQueue(input.guildId, voiceChannel, connection);
    }

    const { song, warnings } = await resolveSong(query, input.requester);
    queue.addSong(song, input.events);

    return { ok: true, song, status, warnings };
  } catch (error) {
    console.error('[Play Service Error]', error);
    const message = error instanceof Error ? error.message : 'Ocorreu um erro ao tentar buscar ou processar a música.';
    return { ok: false, error: `❌ ${message}` };
  }
}
