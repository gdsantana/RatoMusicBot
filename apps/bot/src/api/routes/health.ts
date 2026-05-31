import type { FastifyInstance } from 'fastify';

import type { ApiContext } from '../types';

type HealthResponse = {
  ok: boolean;
  bot: {
    ready: boolean;
    user: string | null;
  };
};

const healthRouteSchema = {
  tags: ['Health'],
  summary: 'Verifica o status da API e do bot',
  response: {
    200: {
      description: 'Bot pronto',
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        bot: {
          type: 'object',
          properties: {
            ready: { type: 'boolean' },
            user: { type: 'string', nullable: true }
          },
          required: ['ready', 'user']
        }
      },
      required: ['ok', 'bot']
    },
    503: {
      description: 'Bot ainda não pronto',
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        bot: {
          type: 'object',
          properties: {
            ready: { type: 'boolean' },
            user: { type: 'string', nullable: true }
          },
          required: ['ready', 'user']
        }
      },
      required: ['ok', 'bot']
    }
  }
} as const;

export async function registerHealthRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  app.get('/health', { schema: healthRouteSchema }, async (_request, reply) => {
    const ready = context.client.isReady();
    const body: HealthResponse = {
      ok: ready,
      bot: {
        ready,
        user: context.client.user?.tag ?? null
      }
    };

    return reply.code(ready ? 200 : 503).send(body);
  });
}
