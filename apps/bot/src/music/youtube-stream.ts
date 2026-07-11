import { demuxProbe } from '@discordjs/voice';
import { Readable } from 'node:stream';

import type { Song } from './queue-manager';

type YouTubeClientConfig = {
  type: string;
  headers: Record<string, string>;
};

type YouTubeFormatOptions = {
  type: 'audio';
  quality: 'best' | 'bestefficiency';
  format: 'webm' | 'mp4';
};

export type YouTubeAudioResponse = {
  response: Response;
  headers: Record<string, string>;
};

export type YouTubeStreamInfo = Awaited<ReturnType<typeof demuxProbe>>;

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

export function getYouTubeVideoId(url: string): string | null {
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
  } catch (error) {
    return null;
  }
}

export async function openYouTubeAudioResponse(videoId: string, range?: string): Promise<YouTubeAudioResponse> {
  if (!/^[a-zA-Z0-9_-]{6,}$/.test(videoId)) {
    throw new Error(`ID de vídeo do YouTube inválido para stream: ${videoId}`);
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

        const headers = range ? { ...client.headers, range } : client.headers;
        const response = await fetch(format.url, { headers });
        if (!response.ok || !response.body) {
          throw new Error(`HTTP ${response.status}`);
        }

        return { response, headers };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${client.type} ${formatOptions.format}/${formatOptions.quality}: ${message}`);
      }
    }
  }

  throw new Error(`Falha ao abrir stream do YouTube (${errors.join('; ')})`);
}

export async function createDiscordYouTubeStream(song: Song): Promise<YouTubeStreamInfo> {
  if (!song?.url || typeof song.url !== 'string') {
    throw new Error(`URL da música ausente ou inválida: ${song?.url}`);
  }

  const videoId = getYouTubeVideoId(song.url);

  if (!videoId) {
    throw new Error(`URL do YouTube inválida para stream: ${song.url}`);
  }

  const { response } = await openYouTubeAudioResponse(videoId);
  return demuxProbe(Readable.fromWeb(response.body as any));
}
