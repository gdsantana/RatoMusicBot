export function getYouTubeVideoId(url: string): string | null {
  try {
    const parsedUrl = new URL(url);
    const hostname = parsedUrl.hostname.replace(/^www\./, "");

    if (hostname === "youtu.be") {
      return parsedUrl.pathname.split("/").filter(Boolean)[0] ?? null;
    }

    if (hostname === "youtube.com" || hostname === "m.youtube.com" || hostname === "music.youtube.com") {
      if (parsedUrl.pathname === "/watch") {
        return parsedUrl.searchParams.get("v");
      }

      if (parsedUrl.pathname.startsWith("/live/")) {
        return parsedUrl.pathname.match(/^\/live\/([\w-]{11})\/?$/)?.[1] ?? null;
      }

      const [, videoId] = parsedUrl.pathname.match(/^\/(?:shorts|embed)\/([^/?#]+)/) || [];
      return videoId || null;
    }

    return null;
  } catch {
    return null;
  }
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

export type YouTubeVideoMetadata = {
  duration: string | null;
  thumbnailUrl: string;
  title: string;
};

type PlayerResponse = {
  videoDetails?: {
    lengthSeconds?: string;
    thumbnail?: {
      thumbnails?: Array<{
        url?: string;
      }>;
    };
    title?: string;
  };
};

type OEmbedResponse = {
  thumbnail_url?: string;
  title?: string;
};

export async function resolveYouTubeVideoMetadata(youtubeUrl: string, videoId: string): Promise<YouTubeVideoMetadata> {
  const fallbackThumbnailUrl = getYouTubeThumbnailUrl(videoId);

  const playerMetadata = await resolveFromWatchPage(videoId).catch(() => null);

  if (playerMetadata?.title) {
    return {
      duration: playerMetadata.duration,
      thumbnailUrl: playerMetadata.thumbnailUrl || fallbackThumbnailUrl,
      title: playerMetadata.title,
    };
  }

  const oembedMetadata = await resolveFromOEmbed(youtubeUrl).catch(() => null);

  return {
    duration: null,
    thumbnailUrl: oembedMetadata?.thumbnailUrl || fallbackThumbnailUrl,
    title: oembedMetadata?.title || `YouTube video ${videoId}`,
  };
}

async function resolveFromWatchPage(videoId: string): Promise<YouTubeVideoMetadata | null> {
  const response = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
    headers: {
      "Accept-Language": "en-US,en;q=0.8",
      "User-Agent": "Mozilla/5.0 (compatible; RatoMusicBot/1.0)",
    },
    next: { revalidate: 60 * 60 },
  });

  if (!response.ok) {
    return null;
  }

  const html = await response.text();
  const playerResponse = parseInitialPlayerResponse(html);
  const details = playerResponse?.videoDetails;

  if (!details?.title) {
    return null;
  }

  const thumbnails = details.thumbnail?.thumbnails ?? [];
  const thumbnailUrl = thumbnails.findLast((thumbnail) => Boolean(thumbnail.url))?.url ?? getYouTubeThumbnailUrl(videoId);

  return {
    duration: formatDuration(details.lengthSeconds),
    thumbnailUrl,
    title: details.title,
  };
}

async function resolveFromOEmbed(youtubeUrl: string): Promise<Pick<YouTubeVideoMetadata, "thumbnailUrl" | "title"> | null> {
  const params = new URLSearchParams({ format: "json", url: youtubeUrl });
  const response = await fetch(`https://www.youtube.com/oembed?${params.toString()}`, {
    next: { revalidate: 60 * 60 },
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json().catch(() => null)) as OEmbedResponse | null;

  if (!data?.title) {
    return null;
  }

  return {
    thumbnailUrl: data.thumbnail_url ?? "",
    title: data.title,
  };
}

function parseInitialPlayerResponse(html: string): PlayerResponse | null {
  const marker = "ytInitialPlayerResponse = ";
  const markerIndex = html.indexOf(marker);

  if (markerIndex === -1) {
    return null;
  }

  const jsonStart = html.indexOf("{", markerIndex + marker.length);

  if (jsonStart === -1) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = jsonStart; index < html.length; index += 1) {
    const char = html[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }

      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;

      if (depth === 0) {
        return JSON.parse(html.slice(jsonStart, index + 1)) as PlayerResponse;
      }
    }
  }

  return null;
}

function formatDuration(lengthSeconds: string | undefined): string | null {
  const totalSeconds = Number(lengthSeconds);

  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return null;
  }

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
