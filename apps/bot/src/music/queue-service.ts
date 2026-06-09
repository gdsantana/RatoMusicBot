import { getQueue, type LoopMode, type Song } from './queue-manager';

export type QueueErrorCode = 'QUEUE_NOT_FOUND';

export type QueueState = {
  guildId: string;
  currentSong: Song | null;
  songs: Song[];
  loop: LoopMode;
};

export type QueueResult =
  | {
      ok: true;
      message: string;
      data: QueueState;
    }
  | {
      ok: false;
      message: string;
      code: QueueErrorCode;
    };

const emptyQueueMessage = '❌ Não há músicas na fila no momento.';

const loopModeLabels: Record<LoopMode, string> = {
  off: 'Desativado ❌',
  song: 'Música Atual 🔂',
  queue: 'Fila Inteira 🔁'
};

function formatSongLine(song: Song): string {
  return `🎶 **${song.title}** [${song.duration}] (Solicitado por: *${song.requester}*)`;
}

export function formatQueueMessage(queue: QueueState): string {
  let message = '';

  if (queue.currentSong) {
    message += `**Tocando agora:**\n${formatSongLine(queue.currentSong)}\n\n`;
  }

  if (queue.songs.length > 0) {
    message += '**Próximas Músicas:**\n';
    queue.songs.slice(0, 10).forEach((song, index) => {
      message += `${index + 1}. **${song.title}** [${song.duration}] (Solicitado por: *${song.requester}*)\n`;
    });

    if (queue.songs.length > 10) {
      message += `\n...e mais ${queue.songs.length - 10} música(s) na fila.`;
    }
  }

  message += `\n\n🔄 **Modo de Repetição:** ${loopModeLabels[queue.loop]}`;

  return message;
}

export function executeQueue(guildId: string): QueueResult {
  const queue = getQueue(guildId);

  if (!queue || (!queue.currentSong && queue.songs.length === 0)) {
    return {
      ok: false,
      message: emptyQueueMessage,
      code: 'QUEUE_NOT_FOUND'
    };
  }

  const data: QueueState = {
    guildId,
    currentSong: queue.currentSong,
    songs: [...queue.songs],
    loop: queue.loop
  };

  return {
    ok: true,
    message: formatQueueMessage(data),
    data
  };
}
