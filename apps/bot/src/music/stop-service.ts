import { getQueue } from './queue-manager';

export type StopPlaybackErrorCode = 'QUEUE_NOT_FOUND';

export type StopPlaybackInput = {
  guildId: string;
};

export type StopPlaybackResult =
  | {
      ok: true;
      message: string;
      guildId: string;
      stopped: true;
    }
  | {
      ok: false;
      message: string;
      code: StopPlaybackErrorCode;
    };

export function executeStop(input: StopPlaybackInput): StopPlaybackResult {
  const queue = getQueue(input.guildId);

  if (!queue) {
    return {
      ok: false,
      message: '❌ Não há nenhuma fila ativa para parar.',
      code: 'QUEUE_NOT_FOUND'
    };
  }

  queue.stop();

  return {
    ok: true,
    message: '⏹️ Fila limpa e bot desconectado!',
    guildId: input.guildId,
    stopped: true
  };
}
