import {
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState,
  type AudioPlayer,
  type VoiceConnection
} from '@discordjs/voice';
import type { VoiceBasedChannel } from 'discord.js';

import { getSongLogContext, logOperational } from '../logs/operational-log';
import { createDiscordYouTubeStream, getStreamHttpStatus } from './youtube-stream';
import {
  beginGuildPlaybackEpoch,
  publishGuildPlayback,
  type PlaybackStatus
} from './playback-sync';
import type { MixerSnapshot } from './playback-sync';

export type LoopMode = 'off' | 'song' | 'queue';

const INACTIVITY_DISCONNECT_TIMEOUT_MS = 5 * 60 * 1000;
type LoggedResource = { song: Song; generation: number };

export type Song = {
  title: string;
  url: string;
  duration: string;
  requester: string;
  thumbnailUrl?: string;
};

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
  mixerSession: { stop(): void; pause?(): void; resume?(): void } | null = null;
  private songEvents: WeakMap<Song, QueueEvents>;
  private readonly epoch: number;
  private status: PlaybackStatus = 'idle';
  private generation = 0;
  private destroyed = false;
  private advancing = false;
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
    this.connection.subscribe(this.player);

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
      voiceChannelId: this.destroyed ? null : this.voiceChannel.id
    });
  }

  publishMixer(): void {
    this.publish(this.mixer?.status === 'paused' ? 'paused' : this.mixer?.status === 'playing' ? 'playing' : 'buffering');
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

    const generation = ++this.generation;
    this.streamAbortController?.abort();
    const streamAbortController = new AbortController();
    this.streamAbortController = streamAbortController;
    this.currentSong = song;
    this.publish('buffering');

    try {
      // Extrai o stream de áudio do YouTube
      const streamInfo = await createDiscordYouTubeStream(song, streamAbortController.signal);

      if (this.destroyed || generation !== this.generation || this.currentSong !== song) {
        streamInfo.stream.destroy();
        return;
      }

      const resource = createAudioResource(streamInfo.stream, {
        metadata: { song, generation } satisfies LoggedResource,
        inputType: streamInfo.type
      });

      streamInfo.stream.once('close', () => {
        if (this.streamAbortController === streamAbortController) this.streamAbortController = null;
      });

      logOperational({ ...getSongLogContext(song), guildId: this.guildId, level: 'info', stage: 'stream',
        code: 'STREAM_OPENED', message: 'Discord audio stream opened' });
      this.player.play(resource);
      this.publish('playing');
      const callback = this.songEvents.get(song)?.onNowPlaying;
      if (callback) void this.notifySongEvent(song, () => callback(song));
    } catch (error) {
      if (this.streamAbortController === streamAbortController) this.streamAbortController = null;
      if (this.destroyed || generation !== this.generation || this.currentSong !== song) return;
      if (!streamAbortController.signal.aborted) {
        logOperational({ ...getSongLogContext(song), guildId: this.guildId, level: 'error', stage: 'stream',
          code: 'STREAM_OPEN_FAILED', message: error instanceof Error ? error.message : 'Discord audio stream failed',
          httpStatus: getStreamHttpStatus(error) });
      }
      const playbackError = error instanceof Error ? error : new Error(String(error));
      const callback = this.songEvents.get(song)?.onPlaybackError;
      if (callback) void this.notifySongEvent(song, () => callback(song, playbackError));
      this.publish();
      // A failed automatic transition still needs to advance to the next song.
      this.advancing = false;
      this.onPlayerIdle();
    }
  }

  /**
   * Lógica executada quando o player fica ocioso (Idle)
   */
  onPlayerIdle(): void {
    if (this.mode === 'mixer') {
      if (this.mixerSession && this.player.state.status === AudioPlayerStatus.Idle) {
        this.mixerSession.stop();
        this.mixerSession = null;
        this.mixer = null;
        this.mode = 'queue';
        this.currentSong = null;
        this.publish('idle');
        this.scheduleInactivityDisconnect();
      }
      return;
    }
    if (this.destroyed || this.suppressNextIdle) {
      this.suppressNextIdle = false;
      return;
    }
    if (this.advancing) return;
    this.advancing = true;

    let nextSong: Song | undefined;
    if (this.loop === 'song' && this.currentSong) {
      // Modo repetir música atual
      nextSong = this.currentSong;
    } else if (this.loop === 'queue' && this.currentSong) {
      // Modo repetir fila: re-insere a música atual no final da fila
      this.songs.push(this.currentSong);
      nextSong = this.songs.shift();
    } else {
      // Sem repetição: toca a próxima música da fila
      nextSong = this.songs.shift();
    }

    if (!nextSong) {
      if (this.currentSong) {
        const finished = this.songEvents.get(this.currentSong)?.onFinished;
        if (finished) void this.notifySongEvent(this.currentSong, finished);
      }
      this.currentSong = null;
      this.advancing = false;
      this.publish('idle');
      this.scheduleInactivityDisconnect();
      return;
    }

    this.publish('idle');
    void this.play(nextSong).finally(() => {
      this.advancing = false;
    });
  }

  /**
   * Adiciona uma música à fila
   */
  addSong(song: Song, events?: QueueEvents) {
    if (this.mode === 'mixer') return false;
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
    if (this.mode === 'mixer') return;
    if (this.loop === mode) return;
    this.loop = mode;
    this.publish();
  }

  playQueuedSongNow(index: number): Song | null {
    const song = this.removeQueuedSong(index);

    if (!song) {
      return null;
    }

    if (this.player.state.status !== AudioPlayerStatus.Idle) {
      this.suppressNextIdle = true;
      this.player.stop();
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
    if (this.mode === 'mixer') return false;
    if (this.player.state.status !== AudioPlayerStatus.Idle) {
      // Parar o player dispara o evento Idle automaticamente, que chama a próxima música
      this.player.stop();
      return true;
    }
    return false;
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
    this.player.stop();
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
