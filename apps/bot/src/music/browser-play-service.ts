import { getBrowserQueue, getOrCreateBrowserQueue, deleteBrowserQueue, type BrowserQueueState } from './browser-queue-manager';
import { LOOP_MODES, isLoopMode } from './loop-service';
import type { LoopMode, Song } from './queue-manager';
import { resolveSong } from './youtube-resolver';

export { LOOP_MODES };

export type BrowserPlaybackErrorCode =
  | 'EMPTY_QUERY'
  | 'INVALID_GUILD_ID'
  | 'INVALID_SESSION_ID'
  | 'INVALID_LOOP_MODE'
  | 'QUEUE_NOT_FOUND'
  | 'SONG_RESOLVE_FAILED';

export type BrowserPlayResult =
  | {
      ok: true;
      status: 'started' | 'queued';
      song: Song;
      queue: BrowserQueueState;
      warnings: string[];
    }
  | BrowserPlaybackFailure;

export type BrowserQueueResult =
  | {
      ok: true;
      queue: BrowserQueueState;
    }
  | BrowserPlaybackFailure;

export type BrowserPlaybackFailure = {
  ok: false;
  code: BrowserPlaybackErrorCode;
  message: string;
};

function validateIds(guildId: string | null | undefined, sessionId: string | null | undefined): BrowserPlaybackFailure | null {
  if (typeof guildId !== 'string' || !/^[0-9]+$/.test(guildId)) {
    return { ok: false, code: 'INVALID_GUILD_ID', message: 'Informe um servidor válido.' };
  }

  if (typeof sessionId !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(sessionId)) {
    return { ok: false, code: 'INVALID_SESSION_ID', message: 'Informe uma sessão de browser válida.' };
  }

  return null;
}

function getValidatedIds(guildId: string | null | undefined, sessionId: string | null | undefined): { guildId: string; sessionId: string } | BrowserPlaybackFailure {
  const validation = validateIds(guildId, sessionId);
  if (validation) return validation;

  return { guildId: guildId as string, sessionId: sessionId as string };
}

export async function executeBrowserPlay(input: {
  guildId: string | null | undefined;
  sessionId: string | null | undefined;
  query: string | null | undefined;
  requester: string;
}): Promise<BrowserPlayResult> {
  const ids = getValidatedIds(input.guildId, input.sessionId);
  if ('ok' in ids) return ids;

  const query = input.query?.trim() ?? '';
  if (!query) {
    return { ok: false, code: 'EMPTY_QUERY', message: 'Provide a link or search query to play music.' };
  }

  try {
    const { song, warnings } = await resolveSong(query, input.requester);
    const queue = getOrCreateBrowserQueue(ids.guildId, ids.sessionId);
    const status = queue.addSong(song);

    return { ok: true, status, song, queue: queue.getState(), warnings };
  } catch (error) {
    console.error('[Browser Play Service Error]', error);
    const message = error instanceof Error ? error.message : 'Failed to resolve or process the requested song.';
    return { ok: false, code: 'SONG_RESOLVE_FAILED', message };
  }
}

export function executeBrowserQueue(input: { guildId: string | null | undefined; sessionId: string | null | undefined }): BrowserQueueResult {
  const ids = getValidatedIds(input.guildId, input.sessionId);
  if ('ok' in ids) return ids;

  const queue = getBrowserQueue(ids.guildId, ids.sessionId);
  if (!queue || (!queue.currentSong && queue.songs.length === 0)) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há músicas na fila do browser no momento.' };
  }

  return { ok: true, queue: queue.getState() };
}

export function executeBrowserSkip(input: { guildId: string | null | undefined; sessionId: string | null | undefined }): BrowserQueueResult {
  const ids = getValidatedIds(input.guildId, input.sessionId);
  if ('ok' in ids) return ids;

  const queue = getBrowserQueue(ids.guildId, ids.sessionId);
  if (!queue || !queue.currentSong) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há música tocando no browser para pular.' };
  }

  queue.advance();

  if (!queue.currentSong && queue.songs.length === 0) {
    deleteBrowserQueue(ids.guildId, ids.sessionId);
    return {
      ok: true,
      queue: {
        guildId: ids.guildId,
        sessionId: ids.sessionId,
        currentSong: null,
        songs: [],
        loop: 'off'
      }
    };
  }

  return { ok: true, queue: queue.getState() };
}

export function executeBrowserStop(input: { guildId: string | null | undefined; sessionId: string | null | undefined }): BrowserQueueResult {
  const ids = getValidatedIds(input.guildId, input.sessionId);
  if ('ok' in ids) return ids;

  const queue = getBrowserQueue(ids.guildId, ids.sessionId);
  if (!queue) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há fila do browser para limpar.' };
  }

  queue.stop();
  deleteBrowserQueue(ids.guildId, ids.sessionId);

  return {
    ok: true,
    queue: {
      guildId: ids.guildId,
      sessionId: ids.sessionId,
      currentSong: null,
      songs: [],
      loop: 'off'
    }
  };
}

export function executeBrowserLoop(input: {
  guildId: string | null | undefined;
  sessionId: string | null | undefined;
  mode: string | null | undefined;
}): BrowserQueueResult {
  const ids = getValidatedIds(input.guildId, input.sessionId);
  if ('ok' in ids) return ids;

  if (!isLoopMode(input.mode)) {
    return { ok: false, code: 'INVALID_LOOP_MODE', message: 'Informe um modo de repetição válido.' };
  }

  const queue = getBrowserQueue(ids.guildId, ids.sessionId);
  if (!queue) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há fila do browser para configurar loop.' };
  }

  queue.loop = input.mode as LoopMode;
  return { ok: true, queue: queue.getState() };
}
