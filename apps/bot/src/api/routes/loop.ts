import type { FastifyInstance } from 'fastify';

import { executeLoop, LOOP_MODES, type LoopPlaybackErrorCode } from '../../music/loop-service';
import type { LoopMode } from '../../music/queue-manager';

type LoopBody = {
  guildId: string;
  mode: LoopMode;
};

type LoopResponse = {
  ok: true;
  message: string;
  data: {
    guildId: string;
    mode: LoopMode;
  };
};

type ErrorResponse = {
  ok: false;
  message: string;
  error: {
    code: LoopPlaybackErrorCode;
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
        code: { type: 'string', enum: ['INVALID_GUILD_ID', 'INVALID_LOOP_MODE', 'QUEUE_NOT_FOUND', 'MIXER_ACTIVE'] }
      },
      required: ['code']
    }
  },
  required: ['ok', 'message', 'error']
} as const;

const loopRouteSchema = {
  tags: ['Commands'],
  summary: 'Configure playback loop mode for a guild queue',
  security: [{ botApiToken: [] }],
  body: {
    type: 'object',
    properties: {
      guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' },
      mode: { type: 'string', enum: LOOP_MODES }
    },
    required: ['guildId', 'mode'],
    additionalProperties: false
  },
  response: {
    200: {
      description: 'Loop mode configured',
      type: 'object',
      properties: {
        ok: { type: 'boolean', const: true },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            guildId: { type: 'string' },
            mode: { type: 'string', enum: LOOP_MODES }
          },
          required: ['guildId', 'mode']
        }
      },
      required: ['ok', 'message', 'data']
    },
    400: errorResponseSchema,
    404: errorResponseSchema,
    409: errorResponseSchema
  }
} as const;

function getLoopErrorStatusCode(code: LoopPlaybackErrorCode): number {
  switch (code) {
    case 'INVALID_GUILD_ID':
    case 'INVALID_LOOP_MODE':
      return 400;
    case 'QUEUE_NOT_FOUND':
      return 404;
    case 'MIXER_ACTIVE':
      return 409;
  }
}

export async function registerLoopRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: LoopBody }>('/commands/loop', { schema: loopRouteSchema, attachValidation: true }, async (request, reply) => {
    const result = executeLoop({
      guildId: request.body?.guildId,
      mode: request.body?.mode
    });

    if (!result.ok) {
      const body: ErrorResponse = {
        ok: false,
        message: result.message,
        error: {
          code: result.code
        }
      };

      return reply.code(getLoopErrorStatusCode(result.code)).send(body);
    }

    const body: LoopResponse = {
      ok: true,
      message: result.message,
      data: {
        guildId: result.guildId,
        mode: result.mode
      }
    };

    return reply.send(body);
  });
}
