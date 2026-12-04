import type { FastifyInstance } from 'fastify';
import { Readable } from 'node:stream';

import { getPlayRequestId, getSongLogContext, logOperational } from '../../logs/operational-log';
import {
  executeBrowserLoop,
  executeBrowserPlay,
  executeBrowserQueue,
  executeBrowserQueueMove,
  executeBrowserQueuePlayNow,
  executeBrowserQueueRemove,
  executeBrowserSkip,
  executeBrowserStop,
  LOOP_MODES,
  type BrowserPlaybackErrorCode
} from '../../music/browser-play-service';
import { getBrowserQueue, type BrowserQueueState } from '../../music/browser-queue-manager';
import type { LoopMode, Song } from '../../music/queue-manager';
import { getStreamHttpStatus, getYouTubeVideoId, openYouTubeAudioResponse } from '../../music/youtube-stream';

const openedBrowserStreams = new WeakSet<Song>();

type BrowserParams = {
  sessionId: string;
};

type BrowserStreamParams = BrowserParams & {
  videoId: string;
};

type BrowserPlayBody = {
  link: string;
};

type BrowserLoopBody = {
  mode: LoopMode;
};

type BrowserQueueIndexBody = {
  index: number;
};

type BrowserQueueMoveBody = {
  fromIndex: number;
  toIndex: number;
};

type BrowserQueueResponseData = BrowserQueueState & {
  currentStreamUrl: string | null;
  currentPlayRequestId: string | null;
};

type BrowserPlayResponse = {
  ok: true;
  message: string;
  data: {
    status: 'started' | 'queued';
    playRequestId: string;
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

type BrowserQueueActionResponse = {
  ok: true;
  message: string;
  data: BrowserQueueResponseData & {
    song: Song;
  };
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

const browserPlayRouteSchema = {
  tags: ['Commands'],
  summary: 'Resolve and queue a song for browser playback',
  security: [{ botApiToken: [] }],
  params: sessionParamsSchema,
  body: {
    type: 'object',
    properties: {
      link: { type: 'string' }
    },
    required: ['link'],
    additionalProperties: false
  }
} as const;

const browserQueueRouteSchema = {
  tags: ['Commands'],
  summary: 'Get browser playback queue',
  security: [{ botApiToken: [] }],
  params: sessionParamsSchema
} as const;

const browserCommandRouteSchema = {
  tags: ['Commands'],
  summary: 'Control browser playback queue',
  security: [{ botApiToken: [] }],
  params: sessionParamsSchema,
  body: {
    type: 'object',
    properties: {},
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
      mode: { type: 'string', enum: LOOP_MODES }
    },
    required: ['mode'],
    additionalProperties: false
  }
} as const;

const browserQueueIndexRouteSchema = {
  tags: ['Commands'],
  summary: 'Manipulate a browser playback queue item by index',
  security: [{ botApiToken: [] }],
  params: sessionParamsSchema,
  body: {
    type: 'object',
    properties: {
      index: { type: 'integer', minimum: 0 }
    },
    required: ['index'],
    additionalProperties: false
  }
} as const;

const browserQueueMoveRouteSchema = {
  tags: ['Commands'],
  summary: 'Move a browser playback queue item',
  security: [{ botApiToken: [] }],
  params: sessionParamsSchema,
  body: {
    type: 'object',
    properties: {
      fromIndex: { type: 'integer', minimum: 0 },
      toIndex: { type: 'integer', minimum: 0 }
    },
    required: ['fromIndex', 'toIndex'],
    additionalProperties: false
  }
} as const;

const browserStreamRouteSchema = {
  tags: ['Commands'],
  summary: 'Proxy a YouTube audio stream for browser playback',
  security: [{ botApiToken: [] }],
  params: streamParamsSchema
} as const;

function getBrowserErrorStatusCode(code: ErrorResponse['error']['code']): number {
  switch (code) {
    case 'EMPTY_QUERY':
    case 'INVALID_SESSION_ID':
    case 'INVALID_LOOP_MODE':
    case 'INVALID_VIDEO_ID':
    case 'INVALID_QUEUE_INDEX':
    case 'INVALID_QUEUE_MOVE':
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
    currentStreamUrl: getSongStreamUrl(sessionId, queue.currentSong),
    currentPlayRequestId: getSongLogContext(queue.currentSong)?.playRequestId ?? null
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
      const playRequestId = getPlayRequestId(request.headers['x-play-request-id']);
      const result = await executeBrowserPlay({
        sessionId: request.params.sessionId,
        query: request.body.link,
        requester: 'Browser',
        playRequestId
      });

      if (!result.ok) {
        return sendBrowserError(reply, result.code, result.message);
      }

      const body: BrowserPlayResponse = {
        ok: true,
        message: result.status === 'started' ? 'Browser playback started.' : 'Song added to the browser queue.',
        data: {
          status: result.status,
          playRequestId,
          song: result.song,
          warnings: result.warnings,
          queue: serializeQueue(request.params.sessionId, result.queue)
        }
      };

      return reply.send(body);
    }
  );

  app.get<{ Params: BrowserParams }>(
    '/browser/:sessionId/queue',
    { schema: browserQueueRouteSchema },
    async (request, reply) => {
      const result = executeBrowserQueue({ sessionId: request.params.sessionId });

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

  app.post<{ Params: BrowserParams; Body: Record<string, never> }>(
    '/browser/:sessionId/skip',
    { schema: browserCommandRouteSchema },
    async (request, reply) => {
      const result = executeBrowserSkip({ sessionId: request.params.sessionId });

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

  app.post<{ Params: BrowserParams; Body: Record<string, never> }>(
    '/browser/:sessionId/stop',
    { schema: browserCommandRouteSchema },
    async (request, reply) => {
      const result = executeBrowserStop({ sessionId: request.params.sessionId });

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
      const result = executeBrowserLoop({ sessionId: request.params.sessionId, mode: request.body.mode });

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

  app.post<{ Params: BrowserParams; Body: BrowserQueueIndexBody }>(
    '/browser/:sessionId/queue-remove',
    { schema: browserQueueIndexRouteSchema },
    async (request, reply) => {
      const result = executeBrowserQueueRemove({ sessionId: request.params.sessionId, index: request.body.index });

      if (!result.ok) {
        return sendBrowserError(reply, result.code, result.message);
      }

      const body: BrowserQueueActionResponse = {
        ok: true,
        message: 'Browser queue item removed.',
        data: {
          ...serializeQueue(request.params.sessionId, result.queue),
          song: result.song
        }
      };

      return reply.send(body);
    }
  );

  app.post<{ Params: BrowserParams; Body: BrowserQueueMoveBody }>(
    '/browser/:sessionId/queue-move',
    { schema: browserQueueMoveRouteSchema },
    async (request, reply) => {
      const result = executeBrowserQueueMove({
        sessionId: request.params.sessionId,
        fromIndex: request.body.fromIndex,
        toIndex: request.body.toIndex
      });

      if (!result.ok) {
        return sendBrowserError(reply, result.code, result.message);
      }

      const body: BrowserQueueActionResponse = {
        ok: true,
        message: 'Browser queue order updated.',
        data: {
          ...serializeQueue(request.params.sessionId, result.queue),
          song: result.song
        }
      };

      return reply.send(body);
    }
  );

  app.post<{ Params: BrowserParams; Body: BrowserQueueIndexBody }>(
    '/browser/:sessionId/queue-play-now',
    { schema: browserQueueIndexRouteSchema },
    async (request, reply) => {
      const result = executeBrowserQueuePlayNow({ sessionId: request.params.sessionId, index: request.body.index });

      if (!result.ok) {
        return sendBrowserError(reply, result.code, result.message);
      }

      const body: BrowserQueueActionResponse = {
        ok: true,
        message: 'Browser queue item selected for playback.',
        data: {
          ...serializeQueue(request.params.sessionId, result.queue),
          song: result.song
        }
      };

      return reply.send(body);
    }
  );

  app.get<{ Params: BrowserStreamParams }>(
    '/browser/:sessionId/stream/:videoId',
    { schema: browserStreamRouteSchema },
    async (request, reply) => {
      const abortController = new AbortController();
      reply.raw.once('close', () => {
        if (!reply.raw.writableFinished) abortController.abort();
      });

      const song = getBrowserQueue(request.params.sessionId)?.currentSong;
      const context = getSongLogContext(song);
      try {
        const currentVideoId = song ? getYouTubeVideoId(song.url) : null;

        if (currentVideoId !== request.params.videoId) {
          return sendBrowserError(reply, 'INVALID_VIDEO_ID', 'Video is not active in this browser session.');
        }

        const rangeHeader = request.headers.range;
        const range = Array.isArray(rangeHeader) ? rangeHeader[0] : rangeHeader;
        const { response } = await openYouTubeAudioResponse(request.params.videoId, range, abortController.signal, context);

        if (response.ok && song && !openedBrowserStreams.has(song)) {
          openedBrowserStreams.add(song);
          logOperational({ ...context, videoId: request.params.videoId, level: 'info', stage: 'stream',
            code: 'STREAM_OPENED', message: 'Browser audio stream opened', httpStatus: response.status });
        }
        forwardAudioHeaders(reply, response);
        const body = response.body ? Readable.fromWeb(response.body as any) : null;
        body?.once('error', () => {
          if (abortController.signal.aborted) return;
          logOperational({ ...context, level: 'error', stage: 'stream', code: 'STREAM_INTERRUPTED',
            message: 'YouTube audio transfer ended unexpectedly' });
        });
        return reply.code(response.status).send(body);
      } catch (error) {
        if (abortController.signal.aborted) return reply;
        logOperational({ ...context, videoId: request.params.videoId, level: 'error', stage: 'stream',
          code: 'STREAM_OPEN_FAILED', message: error instanceof Error ? error.message : 'Browser audio stream failed',
          httpStatus: getStreamHttpStatus(error) });
        const message = error instanceof Error ? error.message : 'Failed to open browser audio stream.';
        return sendBrowserError(reply, 'STREAM_OPEN_FAILED', message);
      }
    }
  );
}
