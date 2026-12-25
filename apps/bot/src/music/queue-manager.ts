import {
  createAudioPlayer,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState,
  type AudioPlayer,
  type VoiceConnection
} from '@discordjs/voice';
import type { VoiceBasedChannel } from 'discord.js';

import { getSongLogContext, logOperational } from '../logs/operational-log';
import { getStreamHttpStatus } from './youtube-stream';
import {
  beginGuildPlaybackEpoch,
  publishGuildPlayback,
  type PlaybackStatus
} from './playback-sync';
import type { MixerSnapshot } from './playback-sync';
import { MixerSession } from './mixer/mixer-session';
import { SoundpadChannel } from './mixer/soundpad-channel';
import { SoundpadPlayer } from './mixer/soundpad-player';

export type LoopMode = 'off' | 'song' | 'queue';

const INACTIVITY_DISCONNECT_TIMEOUT_MS = 5 * 60 * 1000;

export type Song = {
  title: string;
  url: string;
  duration: string;
  requester: string;
  thumbnailUrl?: string;
  mix?: { song: Song; volume: number; muted?: boolean }[];
};
type LoggedResource = { song: Song; generation: number };

export type PlayEffectResult = { ok: true; id: string } | { ok: false; code: 'SOUNDPAD_BUSY' | 'EFFECT_LIMIT' };

export type QueueEvents = {
  onNowPlaying?: (song: Song) => void | Promise<void>;
  onQueued?: (song: Song) => void | Promise<void>;
  onFinished?: () => void | Promise<void>;
  onPlaybackError?: (song: Song, error: Error) => void | Promise<void>;
};

// Armazena as filas ativas por Guild ID (servidor)
export const queues = new Map<string, GuildQueue>();

export class GuildQueue {
  guildId: string;
  voiceChannel: VoiceBasedChannel;
  connection: VoiceConnection;
  player: AudioPlayer;
  songs: Song[];
  loop: LoopMode;
  currentSong: Song | null;
  mixer: MixerSnapshot | null = null;
  mode: 'queue' | 'mixer' = 'queue';
  mixerSession: MixerSession | null = null;
  readonly soundpad = new SoundpadChannel(() => this.publish());
  private readonly soundpadPlayer = new SoundpadPlayer(this.soundpad, error => {
    logOperational({ guildId: this.guildId, level: 'error', stage: 'soundpad', code: 'SOUNDPAD_PLAYER_ERROR', message: error.message });
    this.publish();
  });
  private effectId = 0;
  private sessionId = 0;
  private songEvents: WeakMap<Song, QueueEvents>;
  private readonly epoch: number;
  private status: PlaybackStatus = 'idle';
  private generation = 0;
  private destroyed = false;
  private loggedGeneration = -1;
  private suppressNextIdle = false;
  private inactivityTimer: NodeJS.Timeout | null = null;
  private streamAbortController: AbortController | null = null;

  constructor(guildId: string, voiceChannel: VoiceBasedChannel, connection: VoiceConnection) {
    this.guildId = guildId;
    this.voiceChannel = voiceChannel;
    this.connection = connection;
    this.player = createAudioPlayer();
    this.songs = [];
    this.loop = 'off'; // 'off' | 'song' | 'queue'
    this.currentSong = null;
    this.songEvents = new WeakMap();
    this.epoch = beginGuildPlaybackEpoch(guildId);

    // Subscreve a conexão ao reprodutor de áudio
    this.connection.subscribe(this.player);

    // Eventos do Player
    this.player.on(AudioPlayerStatus.Idle, () => {
      this.onPlayerIdle();
    });

    // Music takes the connection back as soon as it starts or resumes, and goes on mixing the effects.
    this.player.on('stateChange', (_previous, next) => {
      if (next.status !== AudioPlayerStatus.Buffering && next.status !== AudioPlayerStatus.Playing) return;
      this.soundpadPlayer.stop();
      this.connection.subscribe(this.player);
    });

    this.player.on(AudioPlayerStatus.Playing, (_previous, next) => {
      const metadata = next.resource.metadata as LoggedResource | null;
      if (!metadata || metadata.generation !== this.generation || metadata.generation === this.loggedGeneration) return;
      this.loggedGeneration = metadata.generation;
      logOperational({ ...getSongLogContext(metadata.song), guildId: this.guildId, level: 'info', stage: 'player',
        code: 'PLAYBACK_STARTED', message: 'Discord audio player started' });
    });

    this.player.on('error', (error) => {
      const metadata = error.resource.metadata as LoggedResource | null;
      if (this.destroyed || (metadata && metadata.generation !== this.generation) || this.streamAbortController?.signal.aborted) return;
      const song = metadata?.song ?? this.currentSong;
      logOperational({ ...getSongLogContext(song), guildId: this.guildId, level: 'error', stage: 'player',
        code: 'DISCORD_PLAYER_ERROR', message: error.message, httpStatus: getStreamHttpStatus(error) });
      if (song) {
        const callback = this.songEvents.get(song)?.onPlaybackError;
        if (callback) void this.notifySongEvent(song, () => callback(song, error));
      }
      this.publish();
      this.onPlayerIdle();
    });

    this.bindVoiceConnectionEvents(this.connection);
    this.publish('idle');
    this.scheduleInactivityDisconnect();
  }

  private scheduleInactivityDisconnect(): void {
    if (this.inactivityTimer || this.destroyed) return;

    this.inactivityTimer = setTimeout(() => {
      this.inactivityTimer = null;

      if (this.player.state.status !== AudioPlayerStatus.Playing) {
        console.log(`[Voice Connection] Desconectando por inatividade no servidor ${this.guildId}`);
        this.destroy();
      }
    }, INACTIVITY_DISCONNECT_TIMEOUT_MS);
  }

  private clearInactivityDisconnect(): void {
    if (!this.inactivityTimer) return;
    clearTimeout(this.inactivityTimer);
    this.inactivityTimer = null;
  }

  private bindVoiceConnectionEvents(connection: VoiceConnection): void {
    connection.on('error', (error) => {
      if (this.destroyed || this.connection !== connection) return;
      logOperational({ ...getSongLogContext(this.currentSong), guildId: this.guildId, level: 'error', stage: 'voice',
        code: 'VOICE_CONNECTION_ERROR', message: error.message });
    });

    // Monitora o estado da conexão para limpeza se o bot for expulso/desconectado
    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        // Aguarda 5 segundos para verificar se foi apenas uma instabilidade e se reconectou automaticamente
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, 5000),
          entersState(connection, VoiceConnectionStatus.Connecting, 5000)
        ]);
      } catch (error) {
        // Se após 5 segundos não se reconectou, limpa a fila
        if (this.connection === connection) {
          logOperational({ ...getSongLogContext(this.currentSong), guildId: this.guildId, level: 'warn', stage: 'voice',
            code: 'VOICE_DISCONNECTED', message: 'Discord voice connection did not recover' });
          this.destroy();
        }
      }
    });
  }

  setVoiceConnection(voiceChannel: VoiceBasedChannel, connection: VoiceConnection): void {
    const previousConnection = this.connection;

    this.voiceChannel = voiceChannel;
    this.connection = connection;
    if (this.soundpadPlayer.active) this.soundpadPlayer.moveTo(connection);
    else this.connection.subscribe(this.player);

    if (previousConnection !== connection) {
      this.bindVoiceConnectionEvents(this.connection);

      try {
        previousConnection.destroy();
      } catch (e) {
        // Ignore errors if the previous connection was already destroyed.
      }
    }

    this.publish();
  }

  private publish(status: PlaybackStatus = this.status): void {
    this.status = status;
    publishGuildPlayback({
      guildId: this.guildId,
      epoch: this.epoch,
      status,
      currentSong: this.currentSong,
      songs: this.songs,
      loop: this.loop,
      mode: this.mode,
      mixer: this.mixer,
      soundpad: this.soundpad.getSnapshot(),
      voiceChannelId: this.destroyed ? null : this.voiceChannel.id
    });
  }

  publishMixer(): void {
    if (this.mixerSession) {
      this.currentSong = this.mixerSession.getSnapshot()[0]?.song ?? null;
      this.mixer = { id: this.mixer?.id ?? `discord-${this.guildId}-${++this.sessionId}`, status: this.mixerSession.state === 'starting' ? 'buffering' : this.mixerSession.state,
        tracks: this.mixerSession.getSnapshot().map(track => ({ id: track.id, song: track.song, volume: track.volume, muted: track.muted, status: track.status })) };
    }
    this.publish(this.mixer?.status === 'paused' ? 'paused' : this.mixer?.status === 'playing' ? 'playing' : 'buffering');
  }

  /** Plays a decoded effect, over the music when there is any. Never touches the queue, current song or loop. */
  playEffect(soundId: string, pcm: Buffer, gain?: number): PlayEffectResult {
    const { status } = this.player.state;
    const mixing = status === AudioPlayerStatus.Playing && this.mixerSession?.state === 'playing';
    // Between songs or while reconnecting, the music player holds the connection without reading any effect.
    if (this.destroyed || (!mixing && status !== AudioPlayerStatus.Idle && status !== AudioPlayerStatus.Paused)) return { ok: false, code: 'SOUNDPAD_BUSY' };
    if (this.soundpad.full) return { ok: false, code: 'EFFECT_LIMIT' };
    const id = `effect-${++this.effectId}`;
    this.soundpad.trigger({ id, soundId, pcm, gain });
    if (!mixing) this.soundpadPlayer.start(this.connection);
    // Using the soundpad counts as activity.
    if (this.inactivityTimer) {
      this.clearInactivityDisconnect();
      this.scheduleInactivityDisconnect();
    }
    return { ok: true, id };
  }

  async playGroup(tracks: { song: Song; volume: number; muted?: boolean }[]): Promise<void> {
    if (!tracks.length || this.destroyed) return;
    this.clearInactivityDisconnect();
    if (this.mixerSession) {
      const session = this.mixerSession;
      if (session.tracks.size + tracks.length > 4) throw new Error('Mixer track limit exceeded');
      const added: string[] = [];
      try {
        for (const [index, track] of tracks.entries()) {
          const id = `track-${Date.now()}-${index}`;
          await session.addTrack({ id, ...track });
          added.push(id);
        }
      } catch (error) {
        for (const id of added) session.removeTrack(id);
        throw error;
      }
      this.publishMixer();
      return;
    }
    this.currentSong = tracks[0]!.song;
    this.mode = 'mixer';
    const session = new MixerSession({ soundpad: this.soundpad, tracks: tracks.map((track, index) => ({ id: `track-${index + 1}`, ...track })),
      onStateChange: () => { if (this.mixerSession === session) this.publishMixer(); },
      onTrackChange: () => { if (this.mixerSession === session) this.publishMixer(); } });
    this.mixerSession = session;
    this.mixer = { id: `discord-${this.guildId}-${++this.sessionId}`, status: 'buffering', tracks: [] };
    this.publishMixer();
    try {
      const resource = await session.start();
      if (this.destroyed || this.mixerSession !== session) { session.stop(); return; }
      const generation = ++this.generation;
      (resource as unknown as { metadata: LoggedResource }).metadata = { song: this.currentSong!, generation };
      this.player.play(resource);
      const callback = this.songEvents.get(this.currentSong!)?.onNowPlaying;
      if (callback) void this.notifySongEvent(this.currentSong!, () => callback(this.currentSong!));
      this.publishMixer();
    } catch (error) {
      if (this.mixerSession !== session) return;
      const song = this.currentSong;
      const playbackError = error instanceof Error ? error : new Error(String(error));
      if (song) {
        logOperational({ ...getSongLogContext(song), guildId: this.guildId, level: 'error', stage: 'stream',
          code: 'STREAM_OPEN_FAILED', message: playbackError.message, httpStatus: getStreamHttpStatus(error) });
        const callback = this.songEvents.get(song)?.onPlaybackError;
        if (callback) void this.notifySongEvent(song, () => callback(song, playbackError));
      }
      this.transitionCurrent(false, false, false);
      throw playbackError;
    }
  }

  private async advanceAfterGroup(group: Song[], skipped = false, applyLoop = true, snapshot?: ReturnType<MixerSession['getSnapshot']>): Promise<void> {
    if (this.destroyed) return;
    const savedGroup = group.length ? { ...group[0]!, mix: snapshot?.length
      ? snapshot.map(track => ({ song: track.song, volume: track.volume, muted: track.muted }))
      : group[0]!.mix } : null;
    if (applyLoop && this.loop === 'queue' && savedGroup) this.songs.push(savedGroup);
    else if (applyLoop && !skipped && this.loop === 'song' && savedGroup) this.songs.unshift(savedGroup);
    const next = this.songs.shift();
    if (next) await this.play(next);
    else this.scheduleInactivityDisconnect();
  }

  /**
   * Toca ou avança para a música fornecida
   */
  async play(song: Song | undefined): Promise<void> {
    if (!song) {
      if (this.currentSong) {
        const finished = this.songEvents.get(this.currentSong)?.onFinished;
        if (finished) void this.notifySongEvent(this.currentSong, finished);
      }
      this.currentSong = null;
      this.publish('idle');
      this.scheduleInactivityDisconnect();
      return;
    }

    try { await this.playGroup(song.mix ?? [{ song, volume: 100 }]); } catch { /* caller handles command validation failures */ }
  }

  /**
   * Lógica executada quando o player fica ocioso (Idle)
   */
  onPlayerIdle(): void {
    if (this.destroyed || !this.mixerSession) {
      this.suppressNextIdle = false;
      return;
    }
    this.transitionCurrent(false, false);
  }

  private transitionCurrent(skipped: boolean, stopPlayer = true, applyLoop = true): void {
    if (this.destroyed) return;
    const session = this.mixerSession;
    const snapshot = session?.getSnapshot();
    const group = snapshot?.map(track => track.song) ?? (this.currentSong ? [this.currentSong] : []);
    const finishedSong = this.currentSong;
    if (session) {
      this.mixerSession = null;
      session.stop();
    }
    this.mixer = null;
    this.mode = 'queue';
    this.currentSong = null;
    if (stopPlayer) this.player.stop(true);
    this.publish('idle');
    const hasNext = this.songs.length > 0 || (this.loop === 'queue' && Boolean(finishedSong));
    void this.advanceAfterGroup(group, skipped, applyLoop, snapshot);
    if (finishedSong && !hasNext && this.loop === 'off') {
      const finished = this.songEvents.get(finishedSong)?.onFinished;
      if (finished) void this.notifySongEvent(finishedSong, finished);
    }
  }

  /**
   * Adiciona uma música à fila
   */
  addSong(song: Song, events?: QueueEvents) {
    this.clearInactivityDisconnect();

    if (events) {
      this.songEvents.set(song, events);
    }

    this.songs.push(song);
    this.publish();

    // Se não há nada tocando no momento, inicia a reprodução imediatamente
    if (!this.currentSong) {
      const nextSong = this.songs.shift();
      this.play(nextSong);
    } else if (events?.onQueued) {
      const { onQueued } = events;
      void this.notifySongEvent(song, () => onQueued(song));
    }
    return true;
  }

  private async notifySongEvent(song: Song, callback: () => void | Promise<void>): Promise<void> {
    try {
      await callback();
    } catch {
      logOperational({ ...getSongLogContext(song), guildId: this.guildId, level: 'warn', stage: 'discord',
        code: 'PLAYBACK_NOTIFICATION_FAILED', message: 'Could not send the Discord playback notification' });
    }
  }

  removeQueuedSong(index: number): Song | null {
    if (!Number.isInteger(index) || index < 0 || index >= this.songs.length) {
      return null;
    }

    const song = this.songs.splice(index, 1)[0] ?? null;
    if (song) this.publish();
    return song;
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
    this.publish();
    return song;
  }

  setLoop(mode: LoopMode): void {
    if (this.loop === mode) return;
    this.loop = mode;
    this.publish();
  }

  playQueuedSongNow(index: number): Song | null {
    const song = this.removeQueuedSong(index);

    if (!song) {
      return null;
    }

    if (this.mode === 'mixer' || this.player.state.status !== AudioPlayerStatus.Idle) {
      this.generation += 1;
      this.mixerSession?.stop(); this.mixerSession = null; this.mixer = null; this.mode = 'queue'; this.currentSong = null;
      this.player.stop(true);
    }
    void this.play(song);
    return song;
  }

  /**
   * Pausa a reprodução
   */
  pause(): boolean {
    if (this.mode === 'mixer') {
      if (this.player.state.status !== AudioPlayerStatus.Playing || !this.player.pause()) return false;
      this.mixerSession?.pause?.();
      this.publish('paused');
      return true;
    }
    if (this.player.state.status === AudioPlayerStatus.Playing) {
      this.player.pause();
      this.publish('paused');
      this.scheduleInactivityDisconnect();
      return true;
    }
    return false;
  }

  /**
   * Retoma a reprodução
   */
  resume(): boolean {
    if (this.mode === 'mixer') {
      if (this.player.state.status !== AudioPlayerStatus.Paused || !this.player.unpause()) return false;
      this.mixerSession?.resume?.();
      this.publish('playing');
      return true;
    }
    if (this.player.state.status === AudioPlayerStatus.Paused) {
      this.player.unpause();
      this.publish('playing');
      this.clearInactivityDisconnect();
      return true;
    }
    return false;
  }

  /**
   * Pula a música atual
   */
  skip(): boolean {
    if (this.destroyed || (!this.currentSong && !this.songs.length)) return false;
    this.generation += 1;
    this.transitionCurrent(true);
    return true;
  }

  async promoteQueueItem(index: number, volume = 100, muted = false): Promise<Song | null> {
    const song = this.removeQueuedSong(index);
    if (!song) return null;
    const tracks = song.mix ?? [{ song, volume, muted }];
    if (this.mixerSession && this.mixerSession.tracks.size + tracks.length > 4) {
      this.songs.splice(index, 0, song); this.publish(); throw new Error('Mixer track limit exceeded');
    }
    try { await this.playGroup(tracks); return song; }
    catch (error) { this.songs.splice(index, 0, song); this.publish(); throw error; }
  }

  /**
   * Para a música, limpa a fila e desconecta do canal de voz
   */
  stop(): void {
    if (this.destroyed) return;
    this.generation += 1;
    this.songs = [];
    this.currentSong = null;
    this.mixerSession?.stop();
    this.mixerSession = null;
    this.mixer = null;
    this.mode = 'queue';
    this.loop = 'off';
    this.streamAbortController?.abort();
    this.streamAbortController = null;
    this.suppressNextIdle = true;
    this.player.stop(true);
    this.destroy();
  }

  /**
   * Destrói a conexão de voz e remove a fila do Map
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.mixerSession?.stop();
    this.mixerSession = null;
    this.mixer = null;
    this.mode = 'queue';
    this.clearInactivityDisconnect();
    this.streamAbortController?.abort();
    this.streamAbortController = null;
    this.generation += 1;
    this.currentSong = null;
    this.songs = [];
    this.soundpad.clear();
    this.soundpadPlayer.stop();
    this.publish('idle');
    try {
      this.connection.destroy();
    } catch (e) {
      // Ignorar erros caso a conexão já esteja destruída
    }
    if (queues.get(this.guildId) === this) {
      queues.delete(this.guildId);
    }
  }
}

// Funções utilitárias exportadas para gerenciar as guildas
export function getQueue(guildId: string): GuildQueue | undefined {
  return queues.get(guildId);
}

export function createQueue(
  guildId: string,
  voiceChannel: VoiceBasedChannel,
  connection: VoiceConnection
): GuildQueue {
  const queue = new GuildQueue(guildId, voiceChannel, connection);
  queues.set(guildId, queue);
  return queue;
}

export function deleteQueue(guildId: string): void {
  const queue = queues.get(guildId);
  if (queue) queue.destroy();
}
