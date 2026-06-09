import { getQueue } from './queue-manager';

export type PausePlaybackErrorCode = 'QUEUE_NOT_FOUND' | 'PLAYER_NOT_PLAYING';

export type PausePlaybackInput = {
  guildId: string;
};

export type PausePlaybackResult =
  | {
      ok: true;
      message: string;
      guildId: string;
      paused: true;
    }
  | {
      ok: false;
      message: string;
      code: PausePlaybackErrorCode;
    };

export function executePause(input: PausePlaybackInput): PausePlaybackResult {
  const queue = getQueue(input.guildId);

  if (!queue) {
    return {
      ok: false,
      message: '❌ Não há nenhuma música tocando no momento.',
      code: 'QUEUE_NOT_FOUND'
    };
  }

  const paused = queue.pause();

  if (!paused) {
    return {
      ok: false,
      message: '⚠️ O reprodutor já está pausado ou não está ativo.',
      code: 'PLAYER_NOT_PLAYING'
    };
  }

  return {
    ok: true,
    message: '⏸️ Reprodução pausada!',
    guildId: input.guildId,
    paused: true
  };
}
