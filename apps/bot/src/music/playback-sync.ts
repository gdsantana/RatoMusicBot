import type { SoundpadSnapshot } from './mixer/soundpad-channel';
import type { LoopMode, Song } from './queue-manager';

export type PlaybackStatus = 'idle' | 'buffering' | 'playing' | 'paused';
export type MixerTrackSnapshot = { id: string; song: Song; volume: number; muted: boolean; status: string };
export type MixerSnapshot = { id: string; status: string; tracks: MixerTrackSnapshot[] };

export type GuildPlaybackSnapshot = {
  guildId: string;
  epoch: number;
  revision: number;
  status: PlaybackStatus;
  currentSong: Song | null;
  songs: Song[];
  loop: LoopMode;
  mode: 'queue' | 'mixer';
  mixer: MixerSnapshot | null;
  soundpad: SoundpadSnapshot;
  voiceChannelId: string | null;
  updatedAt: string;
};

type PlaybackState = GuildPlaybackSnapshot & {
  subscribers: Set<(snapshot: GuildPlaybackSnapshot) => void>;
};

const playbackStates = new Map<string, PlaybackState>();

function cloneSong(song: Song): Song {
  return { ...song };
}

function cloneSoundpad(soundpad: SoundpadSnapshot): SoundpadSnapshot {
  return { volume: soundpad.volume, activeEffects: soundpad.activeEffects.map(effect => ({ ...effect })) };
}

function toSnapshot(state: PlaybackState): GuildPlaybackSnapshot {
  return {
    guildId: state.guildId,
    epoch: state.epoch,
    revision: state.revision,
    status: state.status,
    currentSong: state.currentSong ? cloneSong(state.currentSong) : null,
    songs: state.songs.map(cloneSong),
    loop: state.loop,
    mode: state.mode,
    mixer: state.mixer ? { ...state.mixer, tracks: state.mixer.tracks.map(track => ({ ...track, song: cloneSong(track.song) })) } : null,
    soundpad: cloneSoundpad(state.soundpad),
    voiceChannelId: state.voiceChannelId,
    updatedAt: state.updatedAt
  };
}

function getOrCreateState(guildId: string): PlaybackState {
  const existing = playbackStates.get(guildId);
  if (existing) return existing;

  const state: PlaybackState = {
    guildId,
    epoch: 0,
    revision: 0,
    status: 'idle',
    currentSong: null,
    songs: [],
    loop: 'off',
    mode: 'queue',
    mixer: null,
    soundpad: { volume: 100, activeEffects: [] },
    voiceChannelId: null,
    updatedAt: new Date().toISOString(),
    subscribers: new Set()
  };
  playbackStates.set(guildId, state);
  return state;
}

export function beginGuildPlaybackEpoch(guildId: string): number {
  const state = getOrCreateState(guildId);
  state.epoch += 1;
  state.revision = 0;
  return state.epoch;
}

export function publishGuildPlayback(
  snapshot: Omit<GuildPlaybackSnapshot, 'epoch' | 'revision' | 'updatedAt'> & { epoch: number }
): void {
  const state = getOrCreateState(snapshot.guildId);

  // A replaced or destroyed queue must never overwrite its successor's state.
  if (snapshot.epoch !== state.epoch) return;

  state.revision += 1;
  state.status = snapshot.status;
  state.currentSong = snapshot.currentSong ? cloneSong(snapshot.currentSong) : null;
  state.songs = snapshot.songs.map(cloneSong);
  state.loop = snapshot.loop;
  state.mode = snapshot.mode;
  state.mixer = snapshot.mixer ? { ...snapshot.mixer, tracks: snapshot.mixer.tracks.map(track => ({ ...track, song: cloneSong(track.song) })) } : null;
  state.soundpad = cloneSoundpad(snapshot.soundpad);
  state.voiceChannelId = snapshot.voiceChannelId;
  state.updatedAt = new Date().toISOString();

  const publishedSnapshot = toSnapshot(state);
  for (const subscriber of state.subscribers) {
    try {
      subscriber(publishedSnapshot);
    } catch {
      // SSE consumers are isolated from playback state changes.
    }
  }
}

export function getGuildPlaybackSnapshot(guildId: string): GuildPlaybackSnapshot {
  return toSnapshot(getOrCreateState(guildId));
}

export function subscribeToGuildPlayback(
  guildId: string,
  subscriber: (snapshot: GuildPlaybackSnapshot) => void
): () => void {
  const state = getOrCreateState(guildId);
  state.subscribers.add(subscriber);
  return () => state.subscribers.delete(subscriber);
}
