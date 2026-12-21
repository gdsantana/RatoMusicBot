import { getQueue, type LoopMode } from './queue-manager';

export const LOOP_MODES = ['off', 'song', 'queue'] as const satisfies readonly LoopMode[];

export type LoopPlaybackErrorCode = 'INVALID_GUILD_ID' | 'INVALID_LOOP_MODE' | 'QUEUE_NOT_FOUND' | 'MIXER_ACTIVE';

export type LoopPlaybackInput = {
  guildId: string | null | undefined;
  mode: string | null | undefined;
};

export type LoopPlaybackResult =
  | {
      ok: true;
      message: string;
      guildId: string;
      mode: LoopMode;
    }
  | {
      ok: false;
      message: string;
      code: LoopPlaybackErrorCode;
    };

const loopModeLabels: Record<LoopMode, string> = {
  off: 'Desativado ❌',
  song: 'Música Atual 🔂',
  queue: 'Fila Inteira 🔁'
};

function isValidGuildId(guildId: string | null | undefined): guildId is string {
  return typeof guildId === 'string' && /^[0-9]+$/.test(guildId);
}

export function isLoopMode(mode: string | null | undefined): mode is LoopMode {
  return typeof mode === 'string' && LOOP_MODES.includes(mode as LoopMode);
}

export function executeLoop(input: LoopPlaybackInput): LoopPlaybackResult {
  if (!isLoopMode(input.mode)) {
    return {
      ok: false,
      message: '❌ Informe um modo de repetição válido.',
      code: 'INVALID_LOOP_MODE'
    };
  }

  if (!isValidGuildId(input.guildId)) {
    return {
      ok: false,
      message: '❌ Informe um servidor válido.',
      code: 'INVALID_GUILD_ID'
    };
  }

  const queue = getQueue(input.guildId);

  if (!queue) {
    return {
      ok: false,
      message: '❌ Não há nenhuma música tocando para configurar o loop.',
      code: 'QUEUE_NOT_FOUND'
    };
  }

  if (queue.mode === 'mixer') {
    return { ok: false, message: '❌ O loop não pode ser alterado durante o mixer.', code: 'MIXER_ACTIVE' };
  }

  queue.setLoop(input.mode);

  return {
    ok: true,
    message: `🔄 Repetição configurada para: **${loopModeLabels[input.mode]}**`,
    guildId: input.guildId,
    mode: input.mode
  };
}
