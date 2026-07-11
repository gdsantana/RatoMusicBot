import type { FastifyInstance } from 'fastify';
import { Readable } from 'node:stream';

import {
  executeBrowserLoop,
  executeBrowserPlay,
  executeBrowserQueue,
  executeBrowserSkip,
  executeBrowserStop,
  LOOP_MODES,
  type BrowserPlaybackErrorCode
} from '../../music/browser-play-service';
import type { BrowserQueueState } from '../../music/browser-queue-manager';
import type { LoopMode, Song } from '../../music/queue-manager';
import { getYouTubeVideoId, openYouTubeAudioResponse } from '../../music/youtube-stream';

type BrowserParams = {
  sessionId: string;
};

type BrowserStreamParams = BrowserParams & {
  videoId: string;
};

type BrowserGuildQuery = {
  guildId: string;
};

type BrowserPlayBody = {
  guildId: string;
  link: string;
};

type BrowserLoopBody = {
  guildId: string;
  mode: LoopMode;
};

type BrowserCommandBody = {
  guildId: string;
};

type BrowserQueueResponseData = BrowserQueueState & {
  currentStreamUrl: string | null;
};

type BrowserPlayResponse = {
  ok: true;
  message: string;
  data: {
    status: 'started' | 'queued';
    song: Song;
    warnings: string[];
    queue: BrowserQueueResponseData;
  };
};

type BrowserQueueResponse = {
  ok: true;
  message: string;
  data: BrowserQueueResponseData;
};

type ErrorResponse = {
  ok: false;
  message: string;
  error: {
    code: BrowserPlaybackErrorCode | 'STREAM_OPEN_FAILED' | 'INVALID_VIDEO_ID';
  };
};

const sessionParamsSchema = {
  type: 'object',
  properties: {
    sessionId: { type: 'string', minLength: 8, maxLength: 80, pattern: '^[a-zA-Z0-9_-]+$' }
  },
  required: ['sessionId']
} as const;

const streamParamsSchema = {
  type: 'object',
  properties: {
    sessionId: { type: 'string', minLength: 8, maxLength: 80, pattern: '^[a-zA-Z0-9_-]+$' },
    videoId: { type: 'string', minLength: 6, maxLength: 32, pattern: '^[a-zA-Z0-9_-]+$' }
  },
  required: ['sessionId', 'videoId']
} as const;

const guildQuerySchema = {
  type: 'object',
  properties: {
    guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' }
  },
  required: ['guildId']
} as const;

const browserPlayRouteSchema = {
  tags: ['Commands'],
  summary: 'Resolve and queue a song for browser playback',
  security: [{ botApiToken: [] }],
  params: sessionParamsSchema,
  body: {
    type: 'object',
    properties: {
      guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' },
      link: { type: 'string' }
    },
    required: ['guildId', 'link'],
    additionalProperties: false
  }
} as const;

const browserQueueRouteSchema = {
  tags: ['Commands'],
  summary: 'Get browser playback queue',
  security: [{ botApiToken: [] }],
  params: sessionParamsSchema,
  querystring: guildQuerySchema
} as const;

const browserCommandRouteSchema = {
  tags: ['Commands'],
  summary: 'Control browser playback queue',
  security: [{ botApiToken: [] }],
  params: sessionParamsSchema,
  body: {
    type: 'object',
    properties: {
      guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' }
    },
    required: ['guildId'],
    additionalProperties: false
  }
} as const;

const browserLoopRouteSchema = {
  tags: ['Commands'],
  summary: 'Configure browser playback loop mode',
  security: [{ botApiToken: [] }],
  params: sessionParamsSchema,
  body: {
    type: 'object',
    properties: {
      guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' },
      mode: { type: 'string', enum: LOOP_MODES }
    },
    required: ['guildId', 'mode'],
    additionalProperties: false
  }
} as const;

const browserStreamRouteSchema = {
  tags: ['Commands'],
  summary: 'Proxy a YouTube audio stream for browser playback',
  security: [{ botApiToken: [] }],
  params: streamParamsSchema,
  querystring: guildQuerySchema
} as const;

function getBrowserErrorStatusCode(code: ErrorResponse['error']['code']): number {
  switch (code) {
    case 'EMPTY_QUERY':
    case 'INVALID_GUILD_ID':
    case 'INVALID_SESSION_ID':
    case 'INVALID_LOOP_MODE':
    case 'INVALID_VIDEO_ID':
      return 400;
    case 'QUEUE_NOT_FOUND':
      return 404;
    case 'SONG_RESOLVE_FAILED':
    case 'STREAM_OPEN_FAILED':
      return 502;
  }
}

function getSongStreamUrl(sessionId: string, song: Song | null): string | null {
  if (!song) return null;

  const videoId = getYouTubeVideoId(song.url);
  return videoId ? `/browser/${sessionId}/stream/${videoId}` : null;
}

function serializeQueue(sessionId: string, queue: BrowserQueueState): BrowserQueueResponseData {
  return {
    ...queue,
    currentStreamUrl: getSongStreamUrl(sessionId, queue.currentSong)
  };
}

function sendBrowserError(reply: any, code: ErrorResponse['error']['code'], message: string) {
  const body: ErrorResponse = {
    ok: false,
    message,
    error: { code }
  };

  return reply.code(getBrowserErrorStatusCode(code)).send(body);
}

function forwardAudioHeaders(reply: any, response: Response): void {
  const headerNames = ['content-type', 'content-length', 'content-range', 'accept-ranges'];

  for (const name of headerNames) {
    const value = response.headers.get(name);
    if (value) reply.header(name, value);
  }

  reply.header('cache-control', 'no-store');
}

export async function registerBrowserPlaybackRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: BrowserParams; Body: BrowserPlayBody }>(
    '/browser/:sessionId/play',
    { schema: browserPlayRouteSchema },
    async (request, reply) => {
      const result = await executeBrowserPlay({
        guildId: request.body.guildId,
        sessionId: request.params.sessionId,
        query: request.body.link,
        requester: 'Browser'
      });

      if (!result.ok) {
        return sendBrowserError(reply, result.code, result.message);
      }

      const body: BrowserPlayResponse = {
        ok: true,
        message: result.status === 'started' ? 'Browser playback started.' : 'Song added to the browser queue.',
        data: {
          status: result.status,
          song: result.song,
          warnings: result.warnings,
          queue: serializeQueue(request.params.sessionId, result.queue)
        }
      };

      return reply.send(body);
    }
  );

  app.get<{ Params: BrowserParams; Querystring: BrowserGuildQuery }>(
    '/browser/:sessionId/queue',
    { schema: browserQueueRouteSchema },
    async (request, reply) => {
      const result = executeBrowserQueue({ guildId: request.query.guildId, sessionId: request.params.sessionId });

      if (!result.ok) {
        return sendBrowserError(reply, result.code, result.message);
      }

      const body: BrowserQueueResponse = {
        ok: true,
        message: 'Browser queue loaded.',
        data: serializeQueue(request.params.sessionId, result.queue)
      };

      return reply.send(body);
    }
  );

  app.post<{ Params: BrowserParams; Body: BrowserCommandBody }>(
    '/browser/:sessionId/skip',
    { schema: browserCommandRouteSchema },
    async (request, reply) => {
      const result = executeBrowserSkip({ guildId: request.body.guildId, sessionId: request.params.sessionId });

      if (!result.ok) {
        return sendBrowserError(reply, result.code, result.message);
      }

      const body: BrowserQueueResponse = {
        ok: true,
        message: result.queue.currentSong ? 'Browser song skipped.' : 'Browser queue finished.',
        data: serializeQueue(request.params.sessionId, result.queue)
      };

      return reply.send(body);
    }
  );

  app.post<{ Params: BrowserParams; Body: BrowserCommandBody }>(
    '/browser/:sessionId/stop',
    { schema: browserCommandRouteSchema },
    async (request, reply) => {
      const result = executeBrowserStop({ guildId: request.body.guildId, sessionId: request.params.sessionId });

      if (!result.ok) {
        return sendBrowserError(reply, result.code, result.message);
      }

      const body: BrowserQueueResponse = {
        ok: true,
        message: 'Browser queue stopped.',
        data: serializeQueue(request.params.sessionId, result.queue)
      };

      return reply.send(body);
    }
  );

  app.post<{ Params: BrowserParams; Body: BrowserLoopBody }>(
    '/browser/:sessionId/loop',
    { schema: browserLoopRouteSchema },
    async (request, reply) => {
      const result = executeBrowserLoop({ guildId: request.body.guildId, sessionId: request.params.sessionId, mode: request.body.mode });

      if (!result.ok) {
        return sendBrowserError(reply, result.code, result.message);
      }

      const body: BrowserQueueResponse = {
        ok: true,
        message: 'Browser loop configured.',
        data: serializeQueue(request.params.sessionId, result.queue)
      };

      return reply.send(body);
    }
  );

  app.get<{ Params: BrowserStreamParams; Querystring: BrowserGuildQuery }>(
    '/browser/:sessionId/stream/:videoId',
    { schema: browserStreamRouteSchema },
    async (request, reply) => {
      try {
        const rangeHeader = request.headers.range;
        const range = Array.isArray(rangeHeader) ? rangeHeader[0] : rangeHeader;
        const { response } = await openYouTubeAudioResponse(request.params.videoId, range);

        forwardAudioHeaders(reply, response);
        return reply.code(response.status).send(Readable.fromWeb(response.body as any));
      } catch (error) {
        console.error('[Browser Stream API Error]', error);
        const message = error instanceof Error ? error.message : 'Failed to open browser audio stream.';
        return sendBrowserError(reply, 'STREAM_OPEN_FAILED', message);
      }
    }
  );
}
