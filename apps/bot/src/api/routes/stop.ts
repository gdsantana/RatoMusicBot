import type { FastifyInstance } from 'fastify';

import { executeStop, type StopPlaybackErrorCode } from '../../music/stop-service';

type StopBody = {
  guildId: string;
};

type StopResponse = {
  ok: true;
  message: string;
  data: {
    guildId: string;
    stopped: true;
  };
};

type ErrorResponse = {
  ok: false;
  message: string;
  error: {
    code: StopPlaybackErrorCode;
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
        code: { type: 'string', enum: ['QUEUE_NOT_FOUND'] }
      },
      required: ['code']
    }
  },
  required: ['ok', 'message', 'error']
} as const;

const stopRouteSchema = {
  tags: ['Commands'],
  summary: 'Stop playback and clear the queue for a guild',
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
      description: 'Playback stopped and queue cleared',
      type: 'object',
      properties: {
        ok: { type: 'boolean', const: true },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            guildId: { type: 'string' },
            stopped: { type: 'boolean', const: true }
          },
          required: ['guildId', 'stopped']
        }
      },
      required: ['ok', 'message', 'data']
    },
    404: errorResponseSchema
  }
} as const;

export async function registerStopRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: StopBody }>('/commands/stop', { schema: stopRouteSchema }, async (request, reply) => {
    const result = executeStop({ guildId: request.body.guildId });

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

    const body: StopResponse = {
      ok: true,
      message: result.message,
      data: {
        guildId: result.guildId,
        stopped: result.stopped
      }
    };

    return reply.send(body);
  });
}
