import { getQueue, type Song } from './queue-manager';
import { type QueueState } from './queue-service';

export type QueueActionErrorCode = 'QUEUE_NOT_FOUND' | 'INVALID_QUEUE_INDEX' | 'INVALID_QUEUE_MOVE';

export type QueueActionResult =
  | {
      ok: true;
      message: string;
      data: QueueState;
      song: Song;
    }
  | {
      ok: false;
      message: string;
      code: QueueActionErrorCode;
    };

function getQueueState(guildId: string): QueueState | null {
  const queue = getQueue(guildId);

  if (!queue) {
    return null;
  }

  return {
    guildId,
    currentSong: queue.currentSong,
    songs: [...queue.songs],
    loop: queue.loop
  };
}

export function executeQueueRemove(input: { guildId: string; index: number }): QueueActionResult {
  const queue = getQueue(input.guildId);

  if (!queue) {
    return {
      ok: false,
      message: '❌ Não há músicas na fila no momento.',
      code: 'QUEUE_NOT_FOUND'
    };
  }

  const song = queue.removeQueuedSong(input.index);

  if (!song) {
    return {
      ok: false,
      message: '❌ Informe uma posição válida da fila.',
      code: 'INVALID_QUEUE_INDEX'
    };
  }

  return {
    ok: true,
    message: `🗑️ Removido da fila: **${song.title}**`,
    data: getQueueState(input.guildId)!,
    song
  };
}

export function executeQueueMove(input: { guildId: string; fromIndex: number; toIndex: number }): QueueActionResult {
  const queue = getQueue(input.guildId);

  if (!queue) {
    return {
      ok: false,
      message: '❌ Não há músicas na fila no momento.',
      code: 'QUEUE_NOT_FOUND'
    };
  }

  const song = queue.moveQueuedSong(input.fromIndex, input.toIndex);

  if (!song) {
    return {
      ok: false,
      message: '❌ Informe posições válidas para alterar a ordem da fila.',
      code: 'INVALID_QUEUE_MOVE'
    };
  }

  return {
    ok: true,
    message: `↕️ Ordem atualizada: **${song.title}**`,
    data: getQueueState(input.guildId)!,
    song
  };
}

export function executeQueuePlayNow(input: { guildId: string; index: number }): QueueActionResult {
  const queue = getQueue(input.guildId);

  if (!queue) {
    return {
      ok: false,
      message: '❌ Não há músicas na fila no momento.',
      code: 'QUEUE_NOT_FOUND'
    };
  }

  const song = queue.playQueuedSongNow(input.index);

  if (!song) {
    return {
      ok: false,
      message: '❌ Informe uma posição válida da fila.',
      code: 'INVALID_QUEUE_INDEX'
    };
  }

  return {
    ok: true,
    message: `▶️ Tocando agora: **${song.title}**`,
    data: getQueueState(input.guildId)!,
    song
  };
}
