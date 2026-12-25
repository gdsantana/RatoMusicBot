import type { FastifyInstance } from 'fastify';

import { executePlay, type PlayErrorCode } from '../../music/play-service';
import type { Song } from '../../music/queue-manager';
import { prefetchSong, type SongMetadata } from '../../music/youtube-resolver';
import type { ApiContext } from '../types';

type PlayBody = {
  guildId: string;
  voiceChannelId: string;
  link: string;
  metadata?: SongMetadata;
};

type PlayResponse = {
  ok: true;
  message: string;
  data: {
    status: 'started' | 'queued';
    song: Song;
    warnings: string[];
  };
};

type ErrorResponse = {
  ok: false;
  message: string;
  error: {
    code: PlayErrorCode;
  };
};

const errorResponseSchema = {
  type: 'object',
  properties: {
    ok: { type: 'boolean', const: false },
    message: { type: 'string' },
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' }
      },
      required: ['code']
    }
  },
  required: ['ok', 'message', 'error']
} as const;

const playRouteSchema = {
  tags: ['Commands'],
  summary: 'Play a song in a voice channel',
  security: [{ botApiToken: [] }],
  body: {
    type: 'object',
    properties: {
      guildId: { type: 'string' },
      voiceChannelId: { type: 'string' },
      link: { type: 'string' },
      metadata: {
        type: 'object',
        description: 'Known video details. When present, the song is queued without waiting for YouTube.',
        properties: {
          title: { type: 'string', minLength: 1, maxLength: 300 },
          duration: { type: 'string', pattern: '^[0-9]{1,3}(:[0-9]{2}){1,2}$' }
        },
        required: ['title', 'duration'],
        additionalProperties: false
      }
    },
    required: ['guildId', 'voiceChannelId', 'link']
  },
  response: {
    200: {
      description: 'Song accepted for playback',
      type: 'object',
      properties: {
        ok: { type: 'boolean', const: true },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['started', 'queued'] },
            song: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                url: { type: 'string' },
                duration: { type: 'string' },
                requester: { type: 'string' }
              },
              required: ['title', 'url', 'duration', 'requester']
            },
            warnings: {
              type: 'array',
              items: { type: 'string' }
            }
          },
          required: ['status', 'song', 'warnings']
        }
      },
      required: ['ok', 'message', 'data']
    },
    400: errorResponseSchema,
    409: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
    502: errorResponseSchema,
    503: errorResponseSchema
  }
} as const;

function getPlayErrorStatusCode(code: PlayErrorCode): number {
  switch (code) {
    case 'EMPTY_QUERY':
    case 'INVALID_VOICE_CHANNEL':
    case 'SONG_RESOLVE_FAILED':
      return 400;
    case 'MISSING_VOICE_PERMISSIONS':
      return 403;
    case 'GUILD_NOT_FOUND':
    case 'VOICE_CHANNEL_NOT_FOUND':
      return 404;
    case 'VOICE_CONNECTION_FAILED':
      return 502;
    case 'BOT_NOT_READY':
      return 503;
  }
}

const prefetchRouteSchema = {
  tags: ['Commands'],
  summary: 'Load video details before a play command',
  security: [{ botApiToken: [] }],
  body: {
    type: 'object',
    properties: {
      guildId: { type: 'string' },
      link: { type: 'string', minLength: 1, maxLength: 2048 }
    },
    required: ['guildId', 'link']
  },
  response: {
    202: {
      type: 'object',
      properties: { ok: { type: 'boolean', const: true }, message: { type: 'string' } },
      required: ['ok', 'message']
    }
  }
} as const;

export async function registerPlayRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  app.post<{ Body: { guildId: string; link: string } }>('/commands/prefetch', { schema: prefetchRouteSchema }, async (request, reply) => {
    prefetchSong(request.body.link);
    return reply.code(202).send({ ok: true, message: 'Prefetch accepted.' });
  });

  app.post<{ Body: PlayBody }>('/commands/play', { schema: playRouteSchema }, async (request, reply) => {
    const result = await executePlay({
      client: context.client,
      guildId: request.body.guildId,
      voiceChannelId: request.body.voiceChannelId,
      query: request.body.link,
      requester: 'API',
      metadata: request.body.metadata,
      playRequestId: typeof request.headers['x-play-request-id'] === 'string' ? request.headers['x-play-request-id'] : undefined
    });

    if (!result.ok) {
      const body: ErrorResponse = {
        ok: false,
        message: result.message,
        error: {
          code: result.code
        }
      };

      return reply.code(getPlayErrorStatusCode(result.code)).send(body);
    }

    const body: PlayResponse = {
      ok: true,
      message: result.status === 'started' ? 'Playback started.' : 'Song added to the queue.',
      data: {
        status: result.status,
        song: result.song,
        warnings: result.warnings
      }
    };

    return reply.send(body);
  });
}
