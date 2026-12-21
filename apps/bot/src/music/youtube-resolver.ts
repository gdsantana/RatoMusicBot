import play from 'play-dl';

import type { Song } from './queue-manager';
import { getYouTubeLiveId, getYouTubeVideoId } from './youtube-stream';

export type ResolveSongResult = {
  song: Song;
  warnings: string[];
};

type VideoDetails = {
  title?: string;
  url?: string;
  durationRaw?: string;
};

function getYouTubeThumbnailUrl(url: string): string | undefined {
  const videoId = getYouTubeVideoId(url);
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined;
}

function getVideoDetails(videoInfo: unknown): VideoDetails {
  const info = videoInfo as { video_details?: VideoDetails } & VideoDetails;
  return info.video_details || info;
}

export async function resolveSong(query: string, requester: string): Promise<ResolveSongResult> {
  let videoInfo: unknown = null;
  let resolvedUrl: string | null = null;
  const warnings: string[] = [];

  const liveId = getYouTubeLiveId(query);
  if (liveId) query = `https://www.youtube.com/watch?v=${liveId}`;

  const validationType = play.yt_validate(query);

  if (validationType === 'video') {
    resolvedUrl = query;
    videoInfo = await play.video_info(query);
  } else if (validationType === 'playlist') {
    const playlist = await play.playlist_info(query, { incomplete: true });
    const [firstVideo] = await playlist.all_videos();

    if (!firstVideo?.url) {
      throw new Error('Não foi possível carregar músicas desta playlist.');
    }

    resolvedUrl = firstVideo.url;
    videoInfo = await play.video_info(resolvedUrl);
    warnings.push('Links de Playlist não são totalmente suportados. Adicionando a primeira música da playlist à fila.');
  } else {
    const searchResults = await play.search(query, { limit: 1 });

    if (searchResults.length === 0 || !searchResults[0]?.url) {
      throw new Error(`Nenhuma música encontrada para: \`${query}\``);
    }

    resolvedUrl = searchResults[0].url;
    videoInfo = await play.video_info(resolvedUrl);
  }

  const details = getVideoDetails(videoInfo);
  const song: Song = {
    title: details.title || 'Música do YouTube',
    url: details.url || resolvedUrl || '',
    duration: details.durationRaw || '00:00',
    requester,
    thumbnailUrl: getYouTubeThumbnailUrl(details.url || resolvedUrl || '')
  };

  if (!song.url) {
    throw new Error('Não foi possível obter uma URL válida para tocar esta música.');
  }

  return { song, warnings };
}
