import type { Client } from 'discord.js';

import type { QueueEvents, Song } from './queue-manager';
import { connectToVoiceChannelById, VoiceConnectionServiceError } from './voice-connection-service';
import { resolveSong } from './youtube-resolver';

export type PlayErrorCode =
  | 'EMPTY_QUERY'
  | 'BOT_NOT_READY'
  | 'GUILD_NOT_FOUND'
  | 'VOICE_CHANNEL_NOT_FOUND'
  | 'INVALID_VOICE_CHANNEL'
  | 'MISSING_VOICE_PERMISSIONS'
  | 'VOICE_CONNECTION_FAILED'
  | 'SONG_RESOLVE_FAILED';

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
  const query = input.query.trim();

  if (!query) {
    return { ok: false, code: 'EMPTY_QUERY', message: 'Provide a link or search query to play music.' };
  }

  try {
    const { queue } = await connectToVoiceChannelById(input.client, input.guildId, input.voiceChannelId);
    const status: 'started' | 'queued' = queue.currentSong ? 'queued' : 'started';

    const { song, warnings } = await resolveSong(query, input.requester);
    queue.addSong(song, input.events);

    return { ok: true, song, status, warnings };
  } catch (error) {
    console.error('[Play Service Error]', error);

    if (error instanceof VoiceConnectionServiceError) {
      return getVoiceConnectionPlayError(error);
    }

    const message = error instanceof Error ? error.message : 'Failed to resolve or process the requested song.';
    return { ok: false, code: 'SONG_RESOLVE_FAILED', message };
  }
}
