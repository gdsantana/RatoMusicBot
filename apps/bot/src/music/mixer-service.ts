import type { Client } from 'discord.js';

import { getQueue } from './queue-manager';
import { resolveSong } from './youtube-resolver';
import { connectToVoiceChannelById } from './voice-connection-service';

export type MixerCommand =
  | 'mixer-start'
  | 'mixer-add'
  | 'mixer-remove'
  | 'mixer-volume'
  | 'mixer-mute'
  | 'mixer-pause'
  | 'mixer-resume'
  | 'mixer-stop';

export type MixerInput = {
  guildId: string;
  voiceChannelId?: string;
  requester?: string;
  tracks?: { query: string; volume: number; muted?: boolean }[];
  sessionId?: string;
  trackId?: string;
  volume?: number;
  muted?: boolean;
  query?: string;
  queueIndex?: number;
};

export type MixerResult =
  | { ok: true; message: string }
  | { ok: false; code: string; message: string };

function fail(code: string, message: string): MixerResult {
  return { ok: false, code, message };
}
export async function executeMixer(client: Client, command: MixerCommand, input: MixerInput): Promise<MixerResult> {
  if (command === 'mixer-stop') {
    const active = getQueue(input.guildId);
    if (!active?.mixer || active.mode !== 'mixer' || active.mixer.id !== input.sessionId) {
      return fail('STALE_SESSION', 'A sessão do mixer mudou.');
    }
    if (active?.mode === 'mixer') {
      active.mixerSession?.stop();
      active.stop();
      return { ok: true, message: 'Mixer encerrado e bot desconectado.' };
    }
  }

  return (async () => {
    let queue = getQueue(input.guildId);
    if (command === 'mixer-start') {
      if (queue && (queue.mode === 'mixer' || queue.currentSong || queue.songs.length)) {
        return fail('PLAYBACK_ACTIVE', 'Encerre a reprodução atual antes de iniciar o mixer.');
      }
      if (!input.voiceChannelId || !input.tracks || input.tracks.length < 1 || input.tracks.length > 4 ||
          input.tracks.some((track) => !track.query.trim() || !Number.isFinite(track.volume) || track.volume < 0 || track.volume > 100)) {
        return fail('INVALID_TRACKS', 'Informe de uma a quatro tracks válidas com volume entre 0 e 100.');
      }

      try {
        const tracks = await Promise.all(input.tracks.map(async (track) => ({
          song: (await resolveSong(track.query, input.requester ?? 'Dashboard')).song,
          volume: track.volume,
          muted: track.muted ?? false
        })));
        const latestQueue = getQueue(input.guildId);
        if (latestQueue?.mode === 'mixer' || latestQueue?.currentSong || latestQueue?.songs.length) {
          return fail('PLAYBACK_ACTIVE', 'A guild iniciou outra reprodução durante a preparação.');
        }

        const queueBeforeConnect = getQueue(input.guildId);
        const connected = await connectToVoiceChannelById(client, input.guildId, input.voiceChannelId, true);
        queue = connected.queue;
        if (getQueue(input.guildId) !== queue || (queueBeforeConnect && queueBeforeConnect !== queue) || queue.mode === 'mixer' || queue.currentSong || queue.songs.length) {
          return fail('PLAYBACK_ACTIVE', 'A guild iniciou outra reprodução durante a conexão.');
        }
        await queue.playGroup(tracks);
        if (!queue.mixerSession) return fail('MIXER_START_FAILED', 'Não foi possível iniciar o mixer.');
        return { ok: true, message: 'Mixer iniciado.' };
      } catch (error) {
        return fail('MIXER_START_FAILED', 'Não foi possível iniciar o mixer.');
      }
    }

    if (!queue || queue.mode !== 'mixer' || !queue.mixerSession) {
      return fail('MIXER_NOT_ACTIVE', 'Não há mixer ativo nesta guild.');
    }
    const session = queue.mixerSession;
    if (!input.sessionId || queue.mixer?.id !== input.sessionId) {
      return fail('STALE_SESSION', 'A sessão do mixer mudou.');
    }

    try {
      if (command === 'mixer-add') {
        if ((typeof input.query === 'string') === (Number.isInteger(input.queueIndex))) return fail('INVALID_TRACKS', 'Informe uma música ou posição da fila.');
        if (session.state === 'starting') return fail('MIXER_COMMAND_FAILED', 'Aguarde o mixer terminar de iniciar.');
        if (session.tracks.size >= 4) return fail('TRACK_LIMIT', 'O mixer aceita até quatro tracks.');
        if (input.query !== undefined) {
          if (!input.query.trim()) return fail('EMPTY_QUERY', 'Informe uma música.');
          const song = (await resolveSong(input.query, input.requester ?? 'Dashboard')).song;
          if (getQueue(input.guildId) !== queue || queue.mixerSession !== session || String(session.state) === 'stopped') return fail('STALE_SESSION', 'A sessão do mixer mudou.');
          if (session.tracks.size >= 4) return fail('TRACK_LIMIT', 'O mixer aceita até quatro tracks.');
          await queue.playGroup([{ song, volume: input.volume ?? 100 }]);
        } else {
          if (!Number.isInteger(input.queueIndex) || input.queueIndex! < 0) return fail('INVALID_TRACKS', 'A posição na fila é inválida.');
          const promoted = await queue.promoteQueueItem(input.queueIndex!, input.volume ?? 100);
          if (!promoted) return fail('INVALID_TRACKS', 'Não há música nessa posição da fila.');
        }
        if (getQueue(input.guildId) !== queue || queue.mixerSession !== session || String(session.state) === 'stopped') return fail('STALE_SESSION', 'A sessão do mixer mudou.');
      } else if (command === 'mixer-pause') {
        if (input.trackId) session.pauseTrack(input.trackId);
        else {
          if (queue.player.state.status !== 'playing' || !queue.player.pause()) return fail('MIXER_COMMAND_FAILED', 'Não foi possível atualizar o mixer.');
          session.pause();
        }
      } else if (command === 'mixer-resume') {
        if (input.trackId) session.resumeTrack(input.trackId);
        else {
          if (queue.player.state.status !== 'paused' || !queue.player.unpause()) return fail('MIXER_COMMAND_FAILED', 'Não foi possível atualizar o mixer.');
          session.resume();
        }
      } else {
        if (!input.trackId) return fail('TRACK_REQUIRED', 'Informe a track.');
        if (command === 'mixer-remove') session.removeTrack(input.trackId);
        else if (command === 'mixer-volume') {
          if (!Number.isFinite(input.volume) || input.volume! < 0 || input.volume! > 100) {
            return fail('INVALID_VOLUME', 'Volume deve estar entre 0 e 100.');
          }
          session.setVolume(input.trackId, input.volume!);
        } else if (command === 'mixer-mute') {
          if (typeof input.muted !== 'boolean') return fail('INVALID_MUTED', 'Informe se a track deve ficar mutada.');
          session.setMuted(input.trackId, input.muted);
        }
        if (command === 'mixer-remove' && session.tracks.size === 0) {
          queue.skip();
          return { ok: true, message: 'Mixer encerrado.' };
        }
      }
      queue.publishMixer();
      return { ok: true, message: 'Mixer atualizado.' };
    } catch (error) {
      return fail('MIXER_COMMAND_FAILED', 'Não foi possível atualizar o mixer.');
    }
  })();
}
