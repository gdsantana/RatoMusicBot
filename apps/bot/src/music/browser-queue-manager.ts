import type { LoopMode, Song } from './queue-manager';

export type BrowserQueueState = {
  guildId: string;
  sessionId: string;
  currentSong: Song | null;
  songs: Song[];
  loop: LoopMode;
};

export class BrowserQueue {
  guildId: string;
  sessionId: string;
  currentSong: Song | null;
  songs: Song[];
  loop: LoopMode;

  constructor(guildId: string, sessionId: string) {
    this.guildId = guildId;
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
      guildId: this.guildId,
      sessionId: this.sessionId,
      currentSong: this.currentSong,
      songs: [...this.songs],
      loop: this.loop
    };
  }
}

const browserQueues = new Map<string, BrowserQueue>();

function getBrowserQueueKey(guildId: string, sessionId: string): string {
  return `${guildId}:${sessionId}`;
}

export function getBrowserQueue(guildId: string, sessionId: string): BrowserQueue | undefined {
  return browserQueues.get(getBrowserQueueKey(guildId, sessionId));
}

export function getOrCreateBrowserQueue(guildId: string, sessionId: string): BrowserQueue {
  const key = getBrowserQueueKey(guildId, sessionId);
  let queue = browserQueues.get(key);

  if (!queue) {
    queue = new BrowserQueue(guildId, sessionId);
    browserQueues.set(key, queue);
  }

  return queue;
}

export function deleteBrowserQueue(guildId: string, sessionId: string): void {
  browserQueues.delete(getBrowserQueueKey(guildId, sessionId));
}
