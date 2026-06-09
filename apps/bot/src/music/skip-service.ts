import { getQueue } from './queue-manager';

export type SkipPlaybackErrorCode = 'QUEUE_NOT_FOUND' | 'SKIP_FAILED';

export type SkipPlaybackInput = {
  guildId: string;
};

export type SkipPlaybackResult =
  | {
      ok: true;
      message: string;
      guildId: string;
      skipped: true;
    }
  | {
      ok: false;
      message: string;
      code: SkipPlaybackErrorCode;
    };

export function executeSkip(input: SkipPlaybackInput): SkipPlaybackResult {
  const queue = getQueue(input.guildId);

  if (!queue) {
    return {
      ok: false,
      message: '❌ Não há nenhuma música tocando na fila.',
      code: 'QUEUE_NOT_FOUND'
    };
  }

  const skipped = queue.skip();

  if (!skipped) {
    return {
      ok: false,
      message: '⚠️ Não foi possível pular a música.',
      code: 'SKIP_FAILED'
    };
  }

  return {
    ok: true,
    message: '⏭️ Música pulada!',
    guildId: input.guildId,
    skipped: true
  };
}
