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
