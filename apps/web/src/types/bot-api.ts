import type { SoundpadState } from "@/types/soundpad";

export type BotHealthResponse = {
  ok: boolean;
  bot: {
    ready: boolean;
    user: string | null;
  };
  error?: string;
};

export type BotApiErrorResponse = {
  ok: false;
  message?: string;
  error?: {
    code?: string;
    message?: string;
  };
};

export type BotGuild = {
  available: boolean;
  iconUrl: string | null;
  id: string;
  memberCount: number;
  name: string;
};

export type BotGuildsResponse = {
  ok: true;
  data: {
    count: number;
    guilds: BotGuild[];
  };
};

export type BotVoiceChannel = {
  canConnect: boolean;
  canSpeak: boolean;
  id: string;
  memberCount: number;
  name: string;
  parentId: string | null;
  position: number;
  type: "GuildVoice";
};

export type BotVoiceChannelsResponse = {
  ok: true;
  data: {
    channels: BotVoiceChannel[];
    count: number;
    guildId: string;
  };
};

export type LoopMode = "off" | "song" | "queue";
export type PlaybackTarget = "discord" | "browser";

export type Song = {
  duration: string;
  requester: string;
  thumbnailUrl?: string;
  title: string;
  url: string;
  mix?: { song: Song; volume: number; muted?: boolean }[];
};

export type BotQueueResponse = {
  ok: true;
  data: {
    currentSong: Song | null;
    mixer?: MixerState | null;
    guildId: string;
    loop: LoopMode;
    songs: Song[];
  };
  message: string;
};

/**
 * Expected payload for the `snapshot` event from
 * GET /guilds/:guildId/playback/events. The bot owns this stream contract;
 * the dashboard accepts only complete snapshots so it never merges partial
 * queue updates.
 */
export type BotPlaybackSnapshotEvent = {
  currentSong: Song | null;
  epoch: number;
  guildId: string;
  loop: LoopMode;
  mode: "queue" | "mixer";
  mixer: MixerState | null;
  revision: number;
  songs: Song[];
  soundpad?: SoundpadState;
  status: "idle" | "buffering" | "playing" | "paused";
  updatedAt: string;
  voiceChannelId: string | null;
};

export type MixerTrack = { id: string; song: Song; muted: boolean; status: "buffering" | "playing" | "paused" | "ended" | "error"; volume: number };
export type MixerState = { id: string; status: "buffering" | "playing" | "paused"; tracks: MixerTrack[] };

export type BotQueueActionResponse = {
  ok: true;
  data: BotQueueResponse["data"] & {
    song: Song;
  };
  message: string;
};

export type BotCommandResponse<TData = unknown> = {
  ok: true;
  data: TData;
  message: string;
};

export type BotBrowserQueue = {
  currentSong: Song | null;
  currentStreamUrl: string | null;
  currentPlayRequestId?: string | null;
  loop: LoopMode;
  sessionId: string;
  songs: Song[];
};

export type BotBrowserQueueResponse = {
  ok: true;
  data: BotBrowserQueue;
  message: string;
};

export type BotBrowserQueueActionResponse = {
  ok: true;
  data: BotBrowserQueue & {
    song: Song;
  };
  message: string;
};

export type BotBrowserPlayResponse = {
  ok: true;
  data: {
    queue: BotBrowserQueue;
    telemetry?: { playRequestId: string; proof: string };
    song: Song;
    status: "started" | "queued";
    warnings: string[];
  };
  message: string;
};
