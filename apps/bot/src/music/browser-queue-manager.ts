import type { LoopMode, Song } from './queue-manager';

export type BrowserQueueState = {
  sessionId: string;
  currentSong: Song | null;
  songs: Song[];
  loop: LoopMode;
};

export class BrowserQueue {
  sessionId: string;
  currentSong: Song | null;
  songs: Song[];
  loop: LoopMode;

  constructor(sessionId: string) {
    this.sessionId = sessionId;
    this.currentSong = null;
    this.songs = [];
    this.loop = 'off';
  }

  addSong(song: Song): 'started' | 'queued' {
    if (!this.currentSong) {
      this.currentSong = song;
      return 'started';
    }

    this.songs.push(song);
    return 'queued';
  }

  advance(): Song | null {
    if (this.loop === 'song' && this.currentSong) {
      return this.currentSong;
    }

    if (this.loop === 'queue' && this.currentSong) {
      this.songs.push(this.currentSong);
    }

    this.currentSong = this.songs.shift() ?? null;
    return this.currentSong;
  }

  removeQueuedSong(index: number): Song | null {
    if (!Number.isInteger(index) || index < 0 || index >= this.songs.length) {
      return null;
    }

    return this.songs.splice(index, 1)[0] ?? null;
  }

  moveQueuedSong(fromIndex: number, toIndex: number): Song | null {
    if (
      !Number.isInteger(fromIndex) ||
      !Number.isInteger(toIndex) ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= this.songs.length ||
      toIndex >= this.songs.length ||
      fromIndex === toIndex
    ) {
      return null;
    }

    const [song] = this.songs.splice(fromIndex, 1);
    if (!song) return null;

    this.songs.splice(toIndex, 0, song);
    return song;
  }

  playQueuedSongNow(index: number): Song | null {
    const song = this.removeQueuedSong(index);

    if (!song) {
      return null;
    }

    this.currentSong = song;
    return song;
  }

  stop(): void {
    this.currentSong = null;
    this.songs = [];
    this.loop = 'off';
  }

  getState(): BrowserQueueState {
    return {
      sessionId: this.sessionId,
      currentSong: this.currentSong,
      songs: [...this.songs],
      loop: this.loop
    };
  }
}

const browserQueues = new Map<string, BrowserQueue>();

export function getBrowserQueue(sessionId: string): BrowserQueue | undefined {
  return browserQueues.get(sessionId);
}

export function getOrCreateBrowserQueue(sessionId: string): BrowserQueue {
  let queue = browserQueues.get(sessionId);

  if (!queue) {
    queue = new BrowserQueue(sessionId);
    browserQueues.set(sessionId, queue);
  }

  return queue;
}

export function deleteBrowserQueue(sessionId: string): void {
  browserQueues.delete(sessionId);
}
