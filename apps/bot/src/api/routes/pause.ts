import type { FastifyInstance } from 'fastify';

import { executePause, type PausePlaybackErrorCode } from '../../music/pause-service';

type PauseBody = {
  guildId: string;
};

type PauseResponse = {
  ok: true;
  message: string;
  data: {
    guildId: string;
    paused: true;
  };
};

type ErrorResponse = {
  ok: false;
  message: string;
  error: {
    code: PausePlaybackErrorCode;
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
        code: { type: 'string', enum: ['QUEUE_NOT_FOUND', 'PLAYER_NOT_PLAYING'] }
      },
      required: ['code']
    }
  },
  required: ['ok', 'message', 'error']
} as const;

const pauseRouteSchema = {
  tags: ['Commands'],
  summary: 'Pause playback for a guild',
  security: [{ botApiToken: [] }],
  body: {
    type: 'object',
    properties: {
      guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' }
    },
    required: ['guildId'],
    additionalProperties: false
  },
  response: {
    200: {
      description: 'Playback paused',
      type: 'object',
      properties: {
        ok: { type: 'boolean', const: true },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            guildId: { type: 'string' },
            paused: { type: 'boolean', const: true }
          },
          required: ['guildId', 'paused']
        }
      },
      required: ['ok', 'message', 'data']
    },
    404: errorResponseSchema,
    409: errorResponseSchema
  }
} as const;

function getPauseErrorStatusCode(code: PausePlaybackErrorCode): number {
  switch (code) {
    case 'QUEUE_NOT_FOUND':
      return 404;
    case 'PLAYER_NOT_PLAYING':
      return 409;
  }
}

export async function registerPauseRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: PauseBody }>('/commands/pause', { schema: pauseRouteSchema }, async (request, reply) => {
    const result = executePause({ guildId: request.body.guildId });

    if (!result.ok) {
      const body: ErrorResponse = {
        ok: false,
        message: result.message,
        error: {
          code: result.code
        }
      };

      return reply.code(getPauseErrorStatusCode(result.code)).send(body);
    }

    const body: PauseResponse = {
      ok: true,
      message: result.message,
      data: {
        guildId: result.guildId,
        paused: result.paused
      }
    };

    return reply.send(body);
  });
}
