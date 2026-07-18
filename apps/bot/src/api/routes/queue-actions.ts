import type { FastifyInstance } from 'fastify';

import {
  executeQueueMove,
  executeQueuePlayNow,
  executeQueueRemove,
  type QueueActionErrorCode
} from '../../music/queue-actions-service';
import type { LoopMode, Song } from '../../music/queue-manager';

type QueueRemoveBody = {
  guildId: string;
  index: number;
};

type QueueMoveBody = {
  guildId: string;
  fromIndex: number;
  toIndex: number;
};

type QueueActionResponse = {
  ok: true;
  message: string;
  data: {
    guildId: string;
    currentSong: Song | null;
    songs: Song[];
    loop: LoopMode;
    song: Song;
  };
};

type ErrorResponse = {
  ok: false;
  message: string;
  error: {
    code: QueueActionErrorCode;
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
        code: { type: 'string', enum: ['QUEUE_NOT_FOUND', 'INVALID_QUEUE_INDEX', 'INVALID_QUEUE_MOVE'] }
      },
      required: ['code']
    }
  },
  required: ['ok', 'message', 'error']
} as const;

const queueActionResponseSchema = {
  description: 'Queue action completed',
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
        loop: { type: 'string', enum: ['off', 'song', 'queue'] },
        song: songResponseSchema
      },
      required: ['guildId', 'currentSong', 'songs', 'loop', 'song']
    }
  },
  required: ['ok', 'message', 'data']
} as const;

const queueIndexBodySchema = {
  type: 'object',
  properties: {
    guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' },
    index: { type: 'integer', minimum: 0 }
  },
  required: ['guildId', 'index'],
  additionalProperties: false
} as const;

const queueMoveBodySchema = {
  type: 'object',
  properties: {
    guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' },
    fromIndex: { type: 'integer', minimum: 0 },
    toIndex: { type: 'integer', minimum: 0 }
  },
  required: ['guildId', 'fromIndex', 'toIndex'],
  additionalProperties: false
} as const;

function getQueueActionErrorStatusCode(code: QueueActionErrorCode): number {
  switch (code) {
    case 'QUEUE_NOT_FOUND':
      return 404;
    case 'INVALID_QUEUE_INDEX':
    case 'INVALID_QUEUE_MOVE':
      return 400;
  }
}

function sendQueueActionError(reply: any, code: QueueActionErrorCode, message: string) {
  const body: ErrorResponse = {
    ok: false,
    message,
    error: { code }
  };

  return reply.code(getQueueActionErrorStatusCode(code)).send(body);
}

function sendQueueActionResponse(reply: any, result: Extract<ReturnType<typeof executeQueueRemove>, { ok: true }>) {
  const body: QueueActionResponse = {
    ok: true,
    message: result.message,
    data: {
      ...result.data,
      song: result.song
    }
  };

  return reply.send(body);
}

export async function registerQueueActionRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: QueueRemoveBody }>(
    '/commands/queue-remove',
    {
      schema: {
        tags: ['Commands'],
        summary: 'Remove a queued song by index',
        security: [{ botApiToken: [] }],
        body: queueIndexBodySchema,
        response: { 200: queueActionResponseSchema, 400: errorResponseSchema, 404: errorResponseSchema }
      }
    },
    async (request, reply) => {
      const result = executeQueueRemove(request.body);
      return result.ok ? sendQueueActionResponse(reply, result) : sendQueueActionError(reply, result.code, result.message);
    }
  );

  app.post<{ Body: QueueMoveBody }>(
    '/commands/queue-move',
    {
      schema: {
        tags: ['Commands'],
        summary: 'Move a queued song to another index',
        security: [{ botApiToken: [] }],
        body: queueMoveBodySchema,
        response: { 200: queueActionResponseSchema, 400: errorResponseSchema, 404: errorResponseSchema }
      }
    },
    async (request, reply) => {
      const result = executeQueueMove(request.body);
      return result.ok ? sendQueueActionResponse(reply, result) : sendQueueActionError(reply, result.code, result.message);
    }
  );

  app.post<{ Body: QueueRemoveBody }>(
    '/commands/queue-play-now',
    {
      schema: {
        tags: ['Commands'],
        summary: 'Play a queued song immediately by index',
        security: [{ botApiToken: [] }],
        body: queueIndexBodySchema,
        response: { 200: queueActionResponseSchema, 400: errorResponseSchema, 404: errorResponseSchema }
      }
    },
    async (request, reply) => {
      const result = executeQueuePlayNow(request.body);
      return result.ok ? sendQueueActionResponse(reply, result) : sendQueueActionError(reply, result.code, result.message);
    }
  );
}
