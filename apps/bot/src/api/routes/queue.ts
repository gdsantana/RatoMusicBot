import type { FastifyInstance } from 'fastify';

import type { LoopMode, Song } from '../../music/queue-manager';
import { executeQueue, type QueueErrorCode } from '../../music/queue-service';

type QueueParams = {
  guildId: string;
};

type QueueResponse = {
  ok: true;
  message: string;
  data: {
    guildId: string;
    currentSong: Song | null;
    songs: Song[];
    loop: LoopMode;
  };
};

type ErrorResponse = {
  ok: false;
  message: string;
  error: {
    code: QueueErrorCode;
  };
};

const songResponseSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    url: { type: 'string' },
    duration: { type: 'string' },
    requester: { type: 'string' },
    thumbnailUrl: { type: 'string' }
  },
  required: ['title', 'url', 'duration', 'requester']
} as const;

const errorResponseSchema = {
  type: 'object',
  properties: {
    ok: { type: 'boolean', const: false },
    message: { type: 'string' },
    error: {
      type: 'object',
      properties: {
        code: { type: 'string', enum: ['QUEUE_NOT_FOUND'] }
      },
      required: ['code']
    }
  },
  required: ['ok', 'message', 'error']
} as const;

const queueRouteSchema = {
  tags: ['Guilds'],
  summary: 'Get the current music queue for a guild',
  security: [{ botApiToken: [] }],
  params: {
    type: 'object',
    properties: {
      guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' }
    },
    required: ['guildId']
  },
  response: {
    200: {
      description: 'Current guild queue',
      type: 'object',
      properties: {
        ok: { type: 'boolean', const: true },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            guildId: { type: 'string' },
            currentSong: { ...songResponseSchema, nullable: true },
            songs: {
              type: 'array',
              items: songResponseSchema
            },
            loop: { type: 'string', enum: ['off', 'song', 'queue'] }
          },
          required: ['guildId', 'currentSong', 'songs', 'loop']
        }
      },
      required: ['ok', 'message', 'data']
    },
    404: errorResponseSchema
  }
} as const;

export async function registerQueueRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: QueueParams }>('/guilds/:guildId/queue', { schema: queueRouteSchema }, async (request, reply) => {
    const result = executeQueue(request.params.guildId);

    if (!result.ok) {
      const body: ErrorResponse = {
        ok: false,
        message: result.message,
        error: {
          code: result.code
        }
      };

      return reply.code(404).send(body);
    }

    const body: QueueResponse = {
      ok: true,
      message: result.message,
      data: result.data
    };

    return reply.send(body);
  });
}
