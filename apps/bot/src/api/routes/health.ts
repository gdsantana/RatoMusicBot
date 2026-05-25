import type { FastifyInstance } from 'fastify';

import type { ApiContext } from '../types';

type HealthResponse = {
  ok: boolean;
  bot: {
    ready: boolean;
    user: string | null;
  };
};

export async function registerHealthRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  app.get('/health', async (_request, reply) => {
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
