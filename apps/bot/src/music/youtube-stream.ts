import { getSongLogContext, logOperational, type PlayLogContext } from '../logs/operational-log';
import { demuxProbe } from '@discordjs/voice';
import { execFile, spawn } from 'node:child_process';
import { PassThrough, Readable } from 'node:stream';

import type { Song } from './queue-manager';

type YtDlpAudioInfo = {
  url: string;
  http_headers?: Record<string, unknown>;
  protocol?: string;
};

type YtDlpStrategy = {
  client: 'visionos' | 'mweb';
  providerUrl?: string;
};

type CachedAudioInfo = {
  expiresAt: number;
  info: YtDlpAudioInfo;
};

export type YouTubeAudioResponse = {
  response: Response;
  headers: Record<string, string>;
};

export type YouTubeStreamInfo = Awaited<ReturnType<typeof demuxProbe>>;

const YTDLP_TIMEOUT_MS = 30_000;
const YTDLP_OUTPUT_LIMIT_BYTES = 1_000_000;
const AUDIO_INFO_CACHE_TTL_MS = 5 * 60 * 1000;
const AUDIO_INFO_CACHE_MAX_ENTRIES = 100;
const YTDLP_MAX_CONCURRENT_RESOLUTIONS = 8;
const YTDLP_MAX_CONCURRENT_DOWNLOADS = 8;
const PROCESS_STOP_GRACE_MS = 5000;
const audioInfoCache = new Map<string, CachedAudioInfo>();
const audioInfoPromises = new Map<string, Promise<YtDlpAudioInfo>>();
let activeYtDlpDownloads = 0;

function sanitizeDiagnostic(value: string): string {
  return value
    .replace(/https?:\/\/[^\s'"<>]+/gi, '[URL removida]')
    .replace(/\b(?:authorization|cookie)\s*[:=]\s*[^\r\n]+/gi, '[credencial removida]')
    .replace(/\b(?:po[_-]?token|pot|visitor[_-]?data)\s*[:=+]\s*[^\s,;]+/gi, '[token removido]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(-4000);
}

function getPotProviderUrl(): string | null {
  const value = process.env.YOUTUBE_POT_PROVIDER_URL?.trim();
  if (!value) return null;

  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('use HTTP/HTTPS sem credenciais na URL');
    }
    return url.toString().replace(/\/$/, '');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`YOUTUBE_POT_PROVIDER_URL inválida: ${reason}`);
  }
}

function getYtDlpStrategies(): { strategies: YtDlpStrategy[]; providerConfigurationError: string | null } {
  let providerUrl: string | null = null;
  let providerConfigurationError: string | null = null;

  try {
    providerUrl = getPotProviderUrl();
  } catch (error) {
    providerConfigurationError = error instanceof Error ? error.message : String(error);
  }

  return {
    strategies: [
      { client: 'visionos' },
      ...(providerUrl ? [{ client: 'mweb' as const, providerUrl }] : [])
    ],
    providerConfigurationError
  };
}

function runYtDlp(args: string[]): Promise<string> {
  const executable = process.env.YTDLP_PATH?.trim() || 'yt-dlp';

  return new Promise((resolve, reject) => {
    execFile(
      executable,
      args,
      {
        encoding: 'utf8',
        maxBuffer: YTDLP_OUTPUT_LIMIT_BYTES,
        timeout: YTDLP_TIMEOUT_MS,
        windowsHide: true
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve(stdout);
          return;
        }

        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          reject(new Error(`yt-dlp não encontrado: ${executable}`));
          return;
        }

        const diagnostic = sanitizeDiagnostic(stderr || error.message);
        reject(new Error(diagnostic || 'yt-dlp terminou sem fornecer detalhes'));
      }
    );
  });
}

function getYtDlpArgs(videoId: string, strategy: YtDlpStrategy): string[] {
  const extractorArgs = strategy.client === 'mweb'
    ? 'youtube:player_client=mweb;fetch_pot=always'
    : 'youtube:player_client=visionos';
  const args = [
    '--ignore-config',
    '--no-playlist',
    '--no-progress',
    '--simulate',
    '--js-runtimes',
    'node',
    '--retries',
    '1',
    '--extractor-retries',
    '1',
    '--socket-timeout',
    '20',
    '--extractor-args',
    extractorArgs,
    '--format',
    'bestaudio[acodec=opus][protocol=https]/bestaudio[protocol=https]',
    '--print',
    '%(.{url,http_headers,protocol})j'
  ];

  if (strategy.providerUrl) {
    args.push('--extractor-args', `youtubepot-bgutilhttp:base_url=${strategy.providerUrl}`);
  }

  args.push('--', `https://www.youtube.com/watch?v=${videoId}`);
  return args;
}

function getYtDlpDownloadArgs(videoId: string, strategy: YtDlpStrategy): string[] {
  const extractorArgs = strategy.client === 'mweb'
    ? 'youtube:player_client=mweb;fetch_pot=always'
    : 'youtube:player_client=visionos';
  const args = [
    '--ignore-config',
    '--no-playlist',
    '--no-progress',
    '--js-runtimes',
    'node',
    '--retries',
    '3',
    '--fragment-retries',
    '3',
    '--extractor-retries',
    '2',
    '--socket-timeout',
    '20',
    '--extractor-args',
    extractorArgs,
    '--format',
    'bestaudio[acodec=opus][protocol=https]',
    '--output',
    '-'
  ];

  if (strategy.providerUrl) {
    args.push('--extractor-args', `youtubepot-bgutilhttp:base_url=${strategy.providerUrl}`);
  }

  args.push('--', `https://www.youtube.com/watch?v=${videoId}`);
  return args;
}

function stopProcess(child: ReturnType<typeof spawn>): void {
  if (child.exitCode !== null || child.signalCode !== null || child.killed) return;

  try {
    child.kill('SIGTERM');
  } catch {
    return;
  }

  const killTimer = setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill('SIGKILL');
      } catch {
        // The process may have exited between the state check and kill.
      }
    }
  }, PROCESS_STOP_GRACE_MS);
  killTimer.unref();
  child.once('close', () => clearTimeout(killTimer));
}

async function createYtDlpDownloadStream(
  videoId: string,
  strategy: YtDlpStrategy,
  signal?: AbortSignal
): Promise<Readable> {
  if (signal?.aborted) throw new Error('Abertura do stream do YouTube cancelada');
  if (activeYtDlpDownloads >= YTDLP_MAX_CONCURRENT_DOWNLOADS) {
    throw new Error('limite temporário de downloads simultâneos do YouTube atingido');
  }

  const executable = process.env.YTDLP_PATH?.trim() || 'yt-dlp';
  activeYtDlpDownloads += 1;

  let child: ReturnType<typeof spawn>;
  try {
    child = spawn(executable, getYtDlpDownloadArgs(videoId, strategy), {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
  } catch (error) {
    activeYtDlpDownloads -= 1;
    throw error;
  }

  const output = new PassThrough();
  let stderr = '';
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeYtDlpDownloads -= 1;
    signal?.removeEventListener('abort', abort);
  };
  const createProcessError = (fallback: string) => {
    const diagnostic = sanitizeDiagnostic(stderr) || fallback;
    return new Error(`${strategy.client}: ${diagnostic}`);
  };
  const abort = () => {
    output.destroy(new Error('Abertura do stream do YouTube cancelada'));
    stopProcess(child);
  };

  output.on('error', () => {});
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr = `${stderr}${chunk.toString()}`.slice(-YTDLP_OUTPUT_LIMIT_BYTES);
  });
  child.stdout?.pipe(output, { end: false });

  child.once('error', (error) => {
    release();
    const message = (error as NodeJS.ErrnoException).code === 'ENOENT'
      ? `yt-dlp não encontrado: ${executable}`
      : error.message;
    output.destroy(createProcessError(message));
  });
  child.once('close', (code, childSignal) => {
    release();
    if (code === 0 && !childSignal) {
      output.end();
      return;
    }

    output.destroy(createProcessError(
      `yt-dlp terminou com código ${code ?? 'nulo'}${childSignal ? ` (${childSignal})` : ''}`
    ));
  });
  output.once('close', () => {
    child.stdout?.unpipe(output);
    stopProcess(child);
  });

  const started = new Promise<Readable>((resolve, reject) => {
    const timeout = setTimeout(() => {
      output.destroy(createProcessError('tempo limite aguardando o início do áudio'));
      stopProcess(child);
    }, YTDLP_TIMEOUT_MS);
    timeout.unref();

    const cleanup = () => {
      clearTimeout(timeout);
      output.off('readable', onReadable);
      output.off('error', onError);
    };
    const onReadable = () => {
      cleanup();
      resolve(output);
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };

    output.once('readable', onReadable);
    output.once('error', onError);
    if (output.readableLength > 0) onReadable();
  });

  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  return started;
}

function parseYtDlpAudioInfo(output: string): YtDlpAudioInfo {
  const line = output.trim().split(/\r?\n/).at(-1);
  if (!line) throw new Error('yt-dlp não retornou informações do formato de áudio');

  let info: YtDlpAudioInfo;
  try {
    info = JSON.parse(line) as YtDlpAudioInfo;
  } catch {
    throw new Error('yt-dlp retornou informações de áudio inválidas');
  }

  if (!info.url || typeof info.url !== 'string') {
    throw new Error('yt-dlp retornou um formato sem URL de áudio');
  }

  const mediaUrl = new URL(info.url);
  if (mediaUrl.protocol !== 'https:' || !/(^|\.)googlevideo\.com$/i.test(mediaUrl.hostname)) {
    throw new Error('yt-dlp retornou uma origem de áudio inesperada');
  }

  return info;
}

function cacheAudioInfo(cacheKey: string, info: YtDlpAudioInfo): void {
  audioInfoCache.delete(cacheKey);

  while (audioInfoCache.size >= AUDIO_INFO_CACHE_MAX_ENTRIES) {
    const oldestKey = audioInfoCache.keys().next().value;
    if (typeof oldestKey !== 'string') break;
    audioInfoCache.delete(oldestKey);
  }

  const entry = { info, expiresAt: Date.now() + AUDIO_INFO_CACHE_TTL_MS };
  audioInfoCache.set(cacheKey, entry);

  const expirationTimer = setTimeout(() => {
    if (audioInfoCache.get(cacheKey) === entry) audioInfoCache.delete(cacheKey);
  }, AUDIO_INFO_CACHE_TTL_MS);
  expirationTimer.unref();
}

async function resolveYtDlpAudioInfo(
  videoId: string,
  strategy: YtDlpStrategy,
  forceRefresh = false
): Promise<{ info: YtDlpAudioInfo; fromCache: boolean }> {
  const cacheKey = `${strategy.client}:${videoId}`;
  const cached = audioInfoCache.get(cacheKey);

  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return { info: cached.info, fromCache: true };
  }

  audioInfoCache.delete(cacheKey);
  let infoPromise = audioInfoPromises.get(cacheKey);

  if (!infoPromise) {
    if (audioInfoPromises.size >= YTDLP_MAX_CONCURRENT_RESOLUTIONS) {
      throw new Error('limite temporário de resoluções simultâneas do YouTube atingido');
    }

    infoPromise = runYtDlp(getYtDlpArgs(videoId, strategy)).then(parseYtDlpAudioInfo);
    audioInfoPromises.set(cacheKey, infoPromise);
    const clearPromise = () => {
      if (audioInfoPromises.get(cacheKey) === infoPromise) audioInfoPromises.delete(cacheKey);
    };
    void infoPromise.then(clearPromise, clearPromise);
  }

  const info = await infoPromise;
  cacheAudioInfo(cacheKey, info);
  return { info, fromCache: false };
}

function getRequestHeaders(info: YtDlpAudioInfo, range?: string): Headers {
  const headers = new Headers();

  for (const [name, value] of Object.entries(info.http_headers || {})) {
    if (typeof value === 'string') headers.set(name, value);
  }

  headers.set('range', range || 'bytes=0-');
  return headers;
}

export function getYouTubeLiveId(url: string): string | null {
  return url.match(/^(?:https?:\/\/)?(?:(?:www|m|music)\.)?youtube\.com\/live\/([\w-]{11})\/?(?:[?#].*)?$/i)?.[1] ?? null;
}

export function getYouTubeVideoId(url: string): string | null {
  const liveId = getYouTubeLiveId(url);
  if (liveId) return liveId;

  try {
    const parsedUrl = new URL(url);

    if (parsedUrl.hostname === 'youtu.be') {
      return parsedUrl.pathname.split('/').filter(Boolean)[0] || null;
    }

    if (parsedUrl.pathname === '/watch') {
      return parsedUrl.searchParams.get('v');
    }

    const [, videoId] = parsedUrl.pathname.match(/^\/(?:shorts|embed)\/([^/?#]+)/) || [];
    return videoId || null;
  } catch {
    return null;
  }
}

export function getStreamHttpStatus(error: unknown): number | undefined {
  if (!(error instanceof Error)) return undefined;
  const status = error.message.match(/HTTP(?: Error)?\s+([45][0-9]{2})\b/i)?.[1];
  return status ? Number(status) : undefined;
}

export async function openYouTubeAudioResponse(
  videoId: string,
  range?: string,
  signal?: AbortSignal,
  context?: PlayLogContext
): Promise<YouTubeAudioResponse> {
  if (!/^[a-zA-Z0-9_-]{6,}$/.test(videoId)) {
    throw new Error(`ID de vídeo do YouTube inválido para stream: ${videoId}`);
  }

  const { strategies, providerConfigurationError } = getYtDlpStrategies();
  const errors: string[] = [];

  for (const strategy of strategies) {
    let forceRefresh = false;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      let usedCachedInfo = false;

      try {
        const resolved = await resolveYtDlpAudioInfo(videoId, strategy, forceRefresh);
        usedCachedInfo = resolved.fromCache;
        const headers = getRequestHeaders(resolved.info, range);
        const response = await fetch(resolved.info.url, { headers, signal });

        if (response.ok && response.body) {
          if (errors.length || forceRefresh) {
            logOperational({ ...context, videoId, level: 'warn', stage: 'stream', code: 'STREAM_FALLBACK_RECOVERED',
              strategy: strategy.client, message: errors.join(' | ') || 'Refreshed cached media information' });
          }
          return { response, headers: Object.fromEntries(headers.entries()) };
        }

        if (response.status === 416) {
          return { response, headers: Object.fromEntries(headers.entries()) };
        }

        await response.body?.cancel();
        audioInfoCache.delete(`${strategy.client}:${videoId}`);

        if (resolved.fromCache && !forceRefresh) {
          forceRefresh = true;
          continue;
        }

        throw new Error(`servidor de mídia respondeu HTTP ${response.status}`);
      } catch (error) {
        audioInfoCache.delete(`${strategy.client}:${videoId}`);

        if (signal?.aborted) {
          throw new Error('Abertura do stream do YouTube cancelada');
        }

        if (usedCachedInfo && !forceRefresh) {
          forceRefresh = true;
          continue;
        }

        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${strategy.client}: ${sanitizeDiagnostic(message)}`);
        break;
      }
    }
  }

  if (strategies.length === 1) {
    errors.push(`mweb: ${providerConfigurationError || 'YOUTUBE_POT_PROVIDER_URL não configurada'}`);
  }

  throw new Error(`Falha ao abrir stream do YouTube (${errors.join('; ')})`);
}

export async function createDiscordYouTubeStream(song: Song, signal?: AbortSignal): Promise<YouTubeStreamInfo> {
  if (!song?.url || typeof song.url !== 'string') {
    throw new Error(`URL da música ausente ou inválida: ${song?.url}`);
  }

  const videoId = getYouTubeVideoId(song.url);

  if (!videoId) {
    throw new Error(`URL do YouTube inválida para stream: ${song.url}`);
  }

  const { strategies, providerConfigurationError } = getYtDlpStrategies();
  const errors: string[] = [];

  for (const strategy of strategies) {
    let stream: Readable | null = null;

    try {
      stream = await createYtDlpDownloadStream(videoId, strategy, signal);
      const streamInfo = await demuxProbe(stream);
      if (errors.length) {
        logOperational({ ...getSongLogContext(song), videoId, level: 'warn', stage: 'stream',
          code: 'STREAM_FALLBACK_RECOVERED', strategy: strategy.client, message: errors.join(' | ') });
      }
      streamInfo.stream.once('close', () => stream?.destroy());
      return streamInfo;
    } catch (error) {
      stream?.destroy();
      if (signal?.aborted) throw new Error('Abertura do stream do YouTube cancelada');
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${strategy.client}: ${sanitizeDiagnostic(message)}`);
    }
  }

  if (strategies.length === 1) {
    errors.push(`mweb: ${providerConfigurationError || 'YOUTUBE_POT_PROVIDER_URL não configurada'}`);
  }

  throw new Error(`Falha ao transmitir áudio do YouTube (${errors.join('; ')})`);
}
