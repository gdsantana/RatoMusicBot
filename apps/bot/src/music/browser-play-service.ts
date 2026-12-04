import { getPlayRequestId, logOperational, setSongLogContext } from '../logs/operational-log';
import { getYouTubeVideoId } from './youtube-stream';
import { getBrowserQueue, getOrCreateBrowserQueue, deleteBrowserQueue, type BrowserQueueState } from './browser-queue-manager';
import { LOOP_MODES, isLoopMode } from './loop-service';
import type { LoopMode, Song } from './queue-manager';
import { resolveSong } from './youtube-resolver';

export { LOOP_MODES };

export type BrowserPlaybackErrorCode =
  | 'EMPTY_QUERY'
  | 'INVALID_SESSION_ID'
  | 'INVALID_LOOP_MODE'
  | 'QUEUE_NOT_FOUND'
  | 'INVALID_QUEUE_INDEX'
  | 'INVALID_QUEUE_MOVE'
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

export type BrowserQueueActionResult =
  | {
      ok: true;
      queue: BrowserQueueState;
      song: Song;
    }
  | BrowserPlaybackFailure;

export type BrowserPlaybackFailure = {
  ok: false;
  code: BrowserPlaybackErrorCode;
  message: string;
};

function validateSessionId(sessionId: string | null | undefined): BrowserPlaybackFailure | null {
  if (typeof sessionId !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(sessionId)) {
    return { ok: false, code: 'INVALID_SESSION_ID', message: 'Informe uma sessão de browser válida.' };
  }

  return null;
}

function getValidatedSessionId(sessionId: string | null | undefined): string | BrowserPlaybackFailure {
  const validation = validateSessionId(sessionId);
  if (validation) return validation;

  return sessionId as string;
}

export async function executeBrowserPlay(input: {
  sessionId: string | null | undefined;
  query: string | null | undefined;
  requester: string;
  playRequestId?: string;
}): Promise<BrowserPlayResult> {
  const sessionId = getValidatedSessionId(input.sessionId);
  if (typeof sessionId !== 'string') return sessionId;

  const context = { playRequestId: getPlayRequestId(input.playRequestId) };
  logOperational({ ...context, level: 'info', stage: 'request', code: 'PLAY_REQUESTED', message: 'Browser playback requested' });
  const query = input.query?.trim() ?? '';
  if (!query) {
    logOperational({ ...context, level: 'warn', stage: 'request', code: 'EMPTY_QUERY', message: 'No track was provided' });
    return { ok: false, code: 'EMPTY_QUERY', message: 'Provide a link or search query to play music.' };
  }

  try {
    const { song, warnings } = await resolveSong(query, input.requester);
    const queue = getOrCreateBrowserQueue(sessionId);
    const songContext = { ...context, videoId: getYouTubeVideoId(song.url) ?? undefined };
    setSongLogContext(song, songContext);
    const status = queue.addSong(song);
    logOperational({ ...songContext, level: 'info', stage: 'queue', code: 'PLAY_ACCEPTED', message: 'Track resolved and accepted by the browser queue' });

    return { ok: true, status, song, queue: queue.getState(), warnings };
  } catch (error) {
    logOperational({ ...context, level: 'error', stage: 'resolve', code: 'SONG_RESOLVE_FAILED', message: 'Could not resolve the requested track' });
    const message = error instanceof Error ? error.message : 'Failed to resolve or process the requested song.';
    return { ok: false, code: 'SONG_RESOLVE_FAILED', message };
  }
}

export function executeBrowserQueue(input: { sessionId: string | null | undefined }): BrowserQueueResult {
  const sessionId = getValidatedSessionId(input.sessionId);
  if (typeof sessionId !== 'string') return sessionId;

  const queue = getBrowserQueue(sessionId);
  if (!queue || (!queue.currentSong && queue.songs.length === 0)) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há músicas na fila do browser no momento.' };
  }

  return { ok: true, queue: queue.getState() };
}

export function executeBrowserSkip(input: { sessionId: string | null | undefined }): BrowserQueueResult {
  const sessionId = getValidatedSessionId(input.sessionId);
  if (typeof sessionId !== 'string') return sessionId;

  const queue = getBrowserQueue(sessionId);
  if (!queue || !queue.currentSong) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há música tocando no browser para pular.' };
  }

  queue.advance();

  if (!queue.currentSong && queue.songs.length === 0) {
    deleteBrowserQueue(sessionId);
    return {
      ok: true,
      queue: {
        sessionId,
        currentSong: null,
        songs: [],
        loop: 'off'
      }
    };
  }

  return { ok: true, queue: queue.getState() };
}

export function executeBrowserStop(input: { sessionId: string | null | undefined }): BrowserQueueResult {
  const sessionId = getValidatedSessionId(input.sessionId);
  if (typeof sessionId !== 'string') return sessionId;

  const queue = getBrowserQueue(sessionId);
  if (!queue) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há fila do browser para limpar.' };
  }

  queue.stop();
  deleteBrowserQueue(sessionId);

  return {
    ok: true,
    queue: {
      sessionId,
      currentSong: null,
      songs: [],
      loop: 'off'
    }
  };
}

export function executeBrowserLoop(input: {
  sessionId: string | null | undefined;
  mode: string | null | undefined;
}): BrowserQueueResult {
  const sessionId = getValidatedSessionId(input.sessionId);
  if (typeof sessionId !== 'string') return sessionId;

  if (!isLoopMode(input.mode)) {
    return { ok: false, code: 'INVALID_LOOP_MODE', message: 'Informe um modo de repetição válido.' };
  }

  const queue = getBrowserQueue(sessionId);
  if (!queue) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há fila do browser para configurar loop.' };
  }

  queue.loop = input.mode as LoopMode;
  return { ok: true, queue: queue.getState() };
}

export function executeBrowserQueueRemove(input: { sessionId: string | null | undefined; index: number }): BrowserQueueActionResult {
  const sessionId = getValidatedSessionId(input.sessionId);
  if (typeof sessionId !== 'string') return sessionId;

  const queue = getBrowserQueue(sessionId);
  if (!queue) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há fila do browser para alterar.' };
  }

  const song = queue.removeQueuedSong(input.index);
  if (!song) {
    return { ok: false, code: 'INVALID_QUEUE_INDEX', message: 'Informe uma posição válida da fila.' };
  }

  return { ok: true, queue: queue.getState(), song };
}

export function executeBrowserQueueMove(input: {
  sessionId: string | null | undefined;
  fromIndex: number;
  toIndex: number;
}): BrowserQueueActionResult {
  const sessionId = getValidatedSessionId(input.sessionId);
  if (typeof sessionId !== 'string') return sessionId;

  const queue = getBrowserQueue(sessionId);
  if (!queue) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há fila do browser para alterar.' };
  }

  const song = queue.moveQueuedSong(input.fromIndex, input.toIndex);
  if (!song) {
    return { ok: false, code: 'INVALID_QUEUE_MOVE', message: 'Informe posições válidas para alterar a ordem da fila.' };
  }

  return { ok: true, queue: queue.getState(), song };
}

export function executeBrowserQueuePlayNow(input: { sessionId: string | null | undefined; index: number }): BrowserQueueActionResult {
  const sessionId = getValidatedSessionId(input.sessionId);
  if (typeof sessionId !== 'string') return sessionId;

  const queue = getBrowserQueue(sessionId);
  if (!queue) {
    return { ok: false, code: 'QUEUE_NOT_FOUND', message: 'Não há fila do browser para alterar.' };
  }

  const song = queue.playQueuedSongNow(input.index);
  if (!song) {
    return { ok: false, code: 'INVALID_QUEUE_INDEX', message: 'Informe uma posição válida da fila.' };
  }

  return { ok: true, queue: queue.getState(), song };
}
