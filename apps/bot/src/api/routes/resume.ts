import type { FastifyInstance } from 'fastify';

import { executeResume, type ResumePlaybackErrorCode } from '../../music/resume-service';

type ResumeBody = {
  guildId: string;
};

type ResumeResponse = {
  ok: true;
  message: string;
  data: {
    guildId: string;
    resumed: true;
  };
};

type ErrorResponse = {
  ok: false;
  message: string;
  error: {
    code: ResumePlaybackErrorCode;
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
        code: { type: 'string', enum: ['QUEUE_NOT_FOUND', 'PLAYER_NOT_PAUSED'] }
      },
      required: ['code']
    }
  },
  required: ['ok', 'message', 'error']
} as const;

const resumeRouteSchema = {
  tags: ['Commands'],
  summary: 'Resume paused playback for a guild',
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
      description: 'Playback resumed',
      type: 'object',
      properties: {
        ok: { type: 'boolean', const: true },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            guildId: { type: 'string' },
            resumed: { type: 'boolean', const: true }
          },
          required: ['guildId', 'resumed']
        }
      },
      required: ['ok', 'message', 'data']
    },
    404: errorResponseSchema,
    409: errorResponseSchema
  }
} as const;

function getResumeErrorStatusCode(code: ResumePlaybackErrorCode): number {
  switch (code) {
    case 'QUEUE_NOT_FOUND':
      return 404;
    case 'PLAYER_NOT_PAUSED':
      return 409;
  }
}

export async function registerResumeRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: ResumeBody }>('/commands/resume', { schema: resumeRouteSchema }, async (request, reply) => {
    const result = executeResume({ guildId: request.body.guildId });

    if (!result.ok) {
      const body: ErrorResponse = {
        ok: false,
        message: result.message,
        error: {
          code: result.code
        }
      };

      return reply.code(getResumeErrorStatusCode(result.code)).send(body);
    }

    const body: ResumeResponse = {
      ok: true,
      message: result.message,
      data: {
        guildId: result.guildId,
        resumed: result.resumed
      }
    };

    return reply.send(body);
  });
}
