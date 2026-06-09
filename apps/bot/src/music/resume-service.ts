import { getQueue } from './queue-manager';

export type ResumePlaybackErrorCode = 'QUEUE_NOT_FOUND' | 'PLAYER_NOT_PAUSED';

export type ResumePlaybackInput = {
  guildId: string;
};

export type ResumePlaybackResult =
  | {
      ok: true;
      message: string;
      guildId: string;
      resumed: true;
    }
  | {
      ok: false;
      message: string;
      code: ResumePlaybackErrorCode;
    };

export function executeResume(input: ResumePlaybackInput): ResumePlaybackResult {
  const queue = getQueue(input.guildId);

  if (!queue) {
    return {
      ok: false,
      message: '❌ Não há nenhuma música ativa no momento.',
      code: 'QUEUE_NOT_FOUND'
    };
  }

  const resumed = queue.resume();

  if (!resumed) {
    return {
      ok: false,
      message: '⚠️ O reprodutor já está tocando ou não está pausado.',
      code: 'PLAYER_NOT_PAUSED'
    };
  }

  return {
    ok: true,
    message: '▶️ Reprodução retomada!',
    guildId: input.guildId,
    resumed: true
  };
}
