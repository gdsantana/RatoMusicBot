import play from 'play-dl';

import type { Song } from './queue-manager';
import { getYouTubeLiveId, getYouTubeVideoId } from './youtube-stream';

export type ResolveSongResult = {
  song: Song;
  warnings: string[];
};

/** Details the caller already knows, such as those of a saved playlist item. */
export type SongMetadata = {
  title: string;
  duration: string;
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

/** Search and playlist results usually include everything the queue needs. */
function getListedVideoDetails(video: VideoDetails, url: string): VideoDetails | Promise<VideoDetails> {
  return video.title && video.durationRaw ? { title: video.title, url, durationRaw: video.durationRaw } : loadVideoDetails(url);
}

const VIDEO_DETAILS_TTL_MS = 60 * 60 * 1000;
const VIDEO_DETAILS_MAX_ENTRIES = 500;
const MAX_PENDING_PREFETCHES = 4;
const videoDetails = new Map<string, { details: Promise<VideoDetails>; expiresAt: number }>();
let pendingPrefetches = 0;

/** Concurrent and repeated requests for a video share one YouTube request. */
function loadVideoDetails(url: string): Promise<VideoDetails> {
  const key = getYouTubeVideoId(url) ?? url;
  const cached = videoDetails.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.details;

  const details = play.video_info(url).then(getVideoDetails);
  const entry = { details, expiresAt: Date.now() + VIDEO_DETAILS_TTL_MS };
  videoDetails.delete(key);
  if (videoDetails.size >= VIDEO_DETAILS_MAX_ENTRIES) videoDetails.delete(videoDetails.keys().next().value!);
  videoDetails.set(key, entry);
  details.catch(() => {
    if (videoDetails.get(key) === entry) videoDetails.delete(key);
  });
  return details;
}

function toWatchUrl(query: string): string {
  const liveId = getYouTubeLiveId(query);
  return liveId ? `https://www.youtube.com/watch?v=${liveId}` : query;
}

/** Loads video details before the play command arrives. Failures are reported by the command itself. */
export function prefetchSong(link: string): void {
  const url = toWatchUrl(link.trim());
  if (pendingPrefetches >= MAX_PENDING_PREFETCHES || !getYouTubeVideoId(url) || play.yt_validate(url) !== 'video') return;

  pendingPrefetches += 1;
  const finish = (): void => { pendingPrefetches -= 1; };
  void loadVideoDetails(url).then(finish, finish);
}

export async function resolveSong(query: string, requester: string, metadata?: SongMetadata): Promise<ResolveSongResult> {
  let details: VideoDetails;
  let resolvedUrl: string | null = null;
  const warnings: string[] = [];

  query = toWatchUrl(query);

  const validationType = play.yt_validate(query);

  if (validationType === 'video') {
    resolvedUrl = query;
    details = metadata && getYouTubeVideoId(query)
      ? { title: metadata.title, durationRaw: metadata.duration }
      : await loadVideoDetails(query);
  } else if (validationType === 'playlist') {
    const playlist = await play.playlist_info(query, { incomplete: true });
    const [firstVideo] = await playlist.all_videos();

    if (!firstVideo?.url) {
      throw new Error('Não foi possível carregar músicas desta playlist.');
    }

    resolvedUrl = firstVideo.url;
    details = await getListedVideoDetails(firstVideo, resolvedUrl);
    warnings.push('Links de Playlist não são totalmente suportados. Adicionando a primeira música da playlist à fila.');
  } else {
    const searchResults = await play.search(query, { limit: 1 });

    if (searchResults.length === 0 || !searchResults[0]?.url) {
      throw new Error(`Nenhuma música encontrada para: \`${query}\``);
    }

    resolvedUrl = searchResults[0].url;
    details = await getListedVideoDetails(searchResults[0], resolvedUrl);
  }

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
