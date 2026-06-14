import type { FastifyInstance } from 'fastify';

import { executeSkip, type SkipPlaybackErrorCode } from '../../music/skip-service';

type SkipBody = {
  guildId: string;
};

type SkipResponse = {
  ok: true;
  message: string;
  data: {
    guildId: string;
    skipped: true;
  };
};

type ErrorResponse = {
  ok: false;
  message: string;
  error: {
    code: SkipPlaybackErrorCode;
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
        code: { type: 'string', enum: ['QUEUE_NOT_FOUND', 'SKIP_FAILED'] }
      },
      required: ['code']
    }
  },
  required: ['ok', 'message', 'error']
} as const;

const skipRouteSchema = {
  tags: ['Commands'],
  summary: 'Skip the current song for a guild',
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
      description: 'Current song skipped',
      type: 'object',
      properties: {
        ok: { type: 'boolean', const: true },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            guildId: { type: 'string' },
            skipped: { type: 'boolean', const: true }
          },
          required: ['guildId', 'skipped']
        }
      },
      required: ['ok', 'message', 'data']
    },
    404: errorResponseSchema,
    409: errorResponseSchema
  }
} as const;

function getSkipErrorStatusCode(code: SkipPlaybackErrorCode): number {
  switch (code) {
    case 'QUEUE_NOT_FOUND':
      return 404;
    case 'SKIP_FAILED':
      return 409;
  }
}

export async function registerSkipRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: SkipBody }>('/commands/skip', { schema: skipRouteSchema }, async (request, reply) => {
    const result = executeSkip({ guildId: request.body.guildId });

    if (!result.ok) {
      const body: ErrorResponse = {
        ok: false,
        message: result.message,
        error: {
          code: result.code
        }
      };

      return reply.code(getSkipErrorStatusCode(result.code)).send(body);
    }

    const body: SkipResponse = {
      ok: true,
      message: result.message,
      data: {
        guildId: result.guildId,
        skipped: result.skipped
      }
    };

    return reply.send(body);
  });
}
