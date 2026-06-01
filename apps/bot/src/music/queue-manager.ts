import {
  createAudioPlayer,
  createAudioResource,
  demuxProbe,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState,
  type AudioPlayer,
  type VoiceConnection
} from '@discordjs/voice';
import { Readable } from 'node:stream';
import type { VoiceBasedChannel } from 'discord.js';

export type LoopMode = 'off' | 'song' | 'queue';

export type Song = {
  title: string;
  url: string;
  duration: string;
  requester: string;
};

export type QueueEvents = {
  onNowPlaying?: (song: Song) => void | Promise<void>;
  onQueued?: (song: Song) => void | Promise<void>;
  onFinished?: () => void | Promise<void>;
  onPlaybackError?: (song: Song, error: Error) => void | Promise<void>;
};

type YouTubeClientConfig = {
  type: string;
  headers: Record<string, string>;
};

type YouTubeFormatOptions = {
  type: 'audio';
  quality: 'best' | 'bestefficiency';
  format: 'webm' | 'mp4';
};

type YouTubeStreamInfo = Awaited<ReturnType<typeof demuxProbe>>;

// Armazena as filas ativas por Guild ID (servidor)
export const queues = new Map<string, GuildQueue>();
const youtubeClientPromises = new Map<string, Promise<unknown>>();
const youtubeClients: YouTubeClientConfig[] = [
  {
    type: 'ANDROID',
    headers: { 'user-agent': 'com.google.android.youtube/21.03.36(Linux; U; Android 16; en_US; SM-S908E Build/TP1A.220624.014) gzip' }
  },
  {
    type: 'ANDROID_VR',
    headers: { 'user-agent': 'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip' }
  },
  {
    type: 'IOS',
    headers: { 'user-agent': 'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)' }
  },
  {
    type: 'MWEB',
    headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_7_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.7 Mobile/15E148 Safari/604.1' }
  }
];
const youtubeAudioFormats: YouTubeFormatOptions[] = [
  { type: 'audio', quality: 'best', format: 'webm' },
  { type: 'audio', quality: 'best', format: 'mp4' },
  { type: 'audio', quality: 'bestefficiency', format: 'webm' }
];

async function getYouTubeClient(clientType: string): Promise<any> {
  if (!youtubeClientPromises.has(clientType)) {
    youtubeClientPromises.set(clientType, import('youtubei.js').then(({ Innertube }) => Innertube.create({
      client_type: clientType as any,
      retrieve_player: false
    })));
  }

  return youtubeClientPromises.get(clientType);
}

function getYouTubeVideoId(url: string): string | null {
  const parsedUrl = new URL(url);

  if (parsedUrl.hostname === 'youtu.be') {
    return parsedUrl.pathname.split('/').filter(Boolean)[0];
  }

  if (parsedUrl.pathname === '/watch') {
    return parsedUrl.searchParams.get('v');
  }

  const [, videoId] = parsedUrl.pathname.match(/^\/(?:shorts|embed)\/([^/?#]+)/) || [];
  return videoId || null;
}

async function createYouTubeStream(song: Song): Promise<YouTubeStreamInfo> {
  if (!song?.url || typeof song.url !== 'string') {
    throw new Error(`URL da música ausente ou inválida: ${song?.url}`);
  }

  // Valida cedo para evitar passar `undefined`/strings inválidas ao stream.
  const videoId = getYouTubeVideoId(song.url);

  if (!videoId) {
    throw new Error(`URL do YouTube inválida para stream: ${song.url}`);
  }

  const errors = [];

  for (const client of youtubeClients) {
    const youtube = await getYouTubeClient(client.type);

    for (const formatOptions of youtubeAudioFormats) {
      try {
        const format = await youtube.getStreamingData(videoId, formatOptions);
        if (!format?.url) {
          throw new Error('formato sem URL de stream');
        }

        const response = await fetch(format.url, { headers: client.headers });
        if (!response.ok || !response.body) {
          throw new Error(`HTTP ${response.status}`);
        }

        return demuxProbe(Readable.fromWeb(response.body as any));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${client.type} ${formatOptions.format}/${formatOptions.quality}: ${message}`);
      }
    }
  }

  throw new Error(`Falha ao abrir stream do YouTube (${errors.join('; ')})`);
}

export class GuildQueue {
  guildId: string;
  voiceChannel: VoiceBasedChannel;
  connection: VoiceConnection;
  player: AudioPlayer;
  songs: Song[];
  loop: LoopMode;
  currentSong: Song | null;
  private songEvents: WeakMap<Song, QueueEvents>;

  constructor(guildId: string, voiceChannel: VoiceBasedChannel, connection: VoiceConnection) {
    this.guildId = guildId;
    this.voiceChannel = voiceChannel;
    this.connection = connection;
    this.player = createAudioPlayer();
    this.songs = [];
    this.loop = 'off'; // 'off' | 'song' | 'queue'
    this.currentSong = null;
    this.songEvents = new WeakMap();

    // Subscreve a conexão ao reprodutor de áudio
    this.connection.subscribe(this.player);

    // Eventos do Player
    this.player.on(AudioPlayerStatus.Idle, () => {
      this.onPlayerIdle();
    });

    this.player.on('error', (error) => {
      console.error(`[Player Error] Servidor ${this.guildId}:`, error);
      if (this.currentSong) {
        void this.songEvents.get(this.currentSong)?.onPlaybackError?.(this.currentSong, error);
      }
      this.onPlayerIdle();
    });

    this.bindVoiceConnectionEvents(this.connection);
  }

  private bindVoiceConnectionEvents(connection: VoiceConnection): void {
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
          console.log(`[Voice Connection] Desconectado do servidor ${this.guildId}`);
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
  }

  /**
   * Toca ou avança para a música fornecida
   */
  async play(song: Song | undefined) {
    if (!song) {
      if (this.currentSong) {
        void this.songEvents.get(this.currentSong)?.onFinished?.();
      }
      this.currentSong = null;
      this.destroy();
      return;
    }

    this.currentSong = song;

    try {
      // Extrai o stream de áudio do YouTube
      const streamInfo = await createYouTubeStream(song);

      const resource = createAudioResource(streamInfo.stream, {
        inputType: streamInfo.type
      });

      this.player.play(resource);
      void this.songEvents.get(song)?.onNowPlaying?.(song);
    } catch (error) {
      console.error(`[Play Stream Error] Servidor ${this.guildId}:`, error);
      const playbackError = error instanceof Error ? error : new Error(String(error));
      void this.songEvents.get(song)?.onPlaybackError?.(song, playbackError);
      this.skip();
    }
  }

  /**
   * Lógica executada quando o player fica ocioso (Idle)
   */
  onPlayerIdle() {
    if (this.loop === 'song' && this.currentSong) {
      // Modo repetir música atual
      this.play(this.currentSong);
    } else if (this.loop === 'queue' && this.currentSong) {
      // Modo repetir fila: re-insere a música atual no final da fila
      this.songs.push(this.currentSong);
      const nextSong = this.songs.shift();
      this.play(nextSong);
    } else {
      // Sem repetição: toca a próxima música da fila
      const nextSong = this.songs.shift();
      this.play(nextSong);
    }
  }

  /**
   * Adiciona uma música à fila
   */
  addSong(song: Song, events?: QueueEvents) {
    if (events) {
      this.songEvents.set(song, events);
    }

    this.songs.push(song);
    
    // Se não há nada tocando no momento, inicia a reprodução imediatamente
    if (!this.currentSong) {
      const nextSong = this.songs.shift();
      this.play(nextSong);
    } else {
      void events?.onQueued?.(song);
    }
  }

  /**
   * Pausa a reprodução
   */
  pause(): boolean {
    if (this.player.state.status === AudioPlayerStatus.Playing) {
      this.player.pause();
      return true;
    }
    return false;
  }

  /**
   * Retoma a reprodução
   */
  resume(): boolean {
    if (this.player.state.status === AudioPlayerStatus.Paused) {
      this.player.unpause();
      return true;
    }
    return false;
  }

  /**
   * Pula a música atual
   */
  skip(): boolean {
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
    this.songs = [];
    this.currentSong = null;
    this.loop = 'off';
    this.player.stop();
    this.destroy();
  }

  /**
   * Destrói a conexão de voz e remove a fila do Map
   */
  destroy(): void {
    try {
      this.connection.destroy();
    } catch (e) {
      // Ignorar erros caso a conexão já esteja destruída
    }
    queues.delete(this.guildId);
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
