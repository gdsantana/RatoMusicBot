import type { Client } from 'discord.js';

import { getPlayRequestId, logOperational, setSongLogContext } from '../logs/operational-log';
import { getYouTubeVideoId } from './youtube-stream';
import type { QueueEvents, Song } from './queue-manager';
import { connectToVoiceChannelById, VoiceConnectionServiceError } from './voice-connection-service';
import { resolveSong } from './youtube-resolver';
import { getQueue } from './queue-manager';

export type PlayErrorCode =
  | 'EMPTY_QUERY'
  | 'BOT_NOT_READY'
  | 'GUILD_NOT_FOUND'
  | 'VOICE_CHANNEL_NOT_FOUND'
  | 'INVALID_VOICE_CHANNEL'
  | 'MISSING_VOICE_PERMISSIONS'
  | 'VOICE_CONNECTION_FAILED'
  | 'MIXER_ACTIVE'
  | 'SONG_RESOLVE_FAILED';

export type ExecutePlayInput = {
  client: Client;
  guildId: string;
  voiceChannelId: string;
  query: string;
  requester: string;
  playRequestId?: string;
  events?: QueueEvents;
};

export type ExecutePlayResult =
  | {
      ok: true;
      song: Song;
      status: 'started' | 'queued';
      warnings: string[];
    }
  | FailedExecutePlayResult;

export type FailedExecutePlayResult = {
  ok: false;
  code: PlayErrorCode;
  message: string;
};

function getVoiceConnectionPlayError(error: VoiceConnectionServiceError): FailedExecutePlayResult {
  switch (error.code) {
    case 'BOT_NOT_READY':
      return { ok: false, code: 'BOT_NOT_READY', message: error.message };
    case 'GUILD_NOT_FOUND':
      return { ok: false, code: 'GUILD_NOT_FOUND', message: error.message };
    case 'VOICE_CHANNEL_NOT_FOUND':
      return { ok: false, code: 'VOICE_CHANNEL_NOT_FOUND', message: error.message };
    case 'INVALID_VOICE_CHANNEL':
      return { ok: false, code: 'INVALID_VOICE_CHANNEL', message: error.message };
    case 'MISSING_VOICE_PERMISSIONS':
      return { ok: false, code: 'MISSING_VOICE_PERMISSIONS', message: error.message };
    case 'VOICE_CONNECTION_FAILED':
      return { ok: false, code: 'VOICE_CONNECTION_FAILED', message: error.message };
  }
}

export async function executePlay(input: ExecutePlayInput): Promise<ExecutePlayResult> {
  const context = { playRequestId: getPlayRequestId(input.playRequestId), guildId: input.guildId };
  logOperational({ ...context, level: 'info', stage: 'request', code: 'PLAY_REQUESTED', message: 'Discord playback requested' });
  const query = input.query.trim();

  if (!query) {
    logOperational({ ...context, level: 'warn', stage: 'request', code: 'EMPTY_QUERY', message: 'No track was provided' });
    return { ok: false, code: 'EMPTY_QUERY', message: 'Provide a link or search query to play music.' };
  }

  try {
    const existingQueue = getQueue(input.guildId);
    if (existingQueue?.mode === 'mixer') {
      return { ok: false, code: 'MIXER_ACTIVE', message: 'O mixer está ativo. Adicione a música pelo controle do mixer.' };
    }
    const { song, warnings } = await resolveSong(query, input.requester);
    const latestQueue = getQueue(input.guildId);
    if (latestQueue?.mode === 'mixer') {
      return { ok: false, code: 'MIXER_ACTIVE', message: 'O mixer está ativo. Adicione a música pelo controle do mixer.' };
    }
    const { queue } = await connectToVoiceChannelById(input.client, input.guildId, input.voiceChannelId);
    if (queue.mode === 'mixer' || getQueue(input.guildId) !== queue) {
      return { ok: false, code: 'MIXER_ACTIVE', message: 'O mixer está ativo. Adicione a música pelo controle do mixer.' };
    }
    const status: 'started' | 'queued' = queue.currentSong ? 'queued' : 'started';
    const songContext = { ...context, videoId: getYouTubeVideoId(song.url) ?? undefined };
    setSongLogContext(song, songContext);
    logOperational({ ...songContext, level: 'info', stage: 'queue', code: 'PLAY_ACCEPTED', message: 'Track resolved and accepted by the Discord queue' });
    queue.addSong(song, input.events);

    return { ok: true, song, status, warnings };
  } catch (error) {
    if (error instanceof VoiceConnectionServiceError) {
      logOperational({ ...context, level: 'error', stage: 'voice', code: error.code, message: error.message });
      return getVoiceConnectionPlayError(error);
    }

    logOperational({ ...context, level: 'error', stage: 'resolve', code: 'SONG_RESOLVE_FAILED', message: 'Could not resolve the requested track' });

    const message = error instanceof Error ? error.message : 'Failed to resolve or process the requested song.';
    return { ok: false, code: 'SONG_RESOLVE_FAILED', message };
  }
}
