import type { FastifyInstance } from 'fastify';

import type { ApiContext } from '../types';
import { registerGuildServerRoutes } from './guilds';
import { registerHealthRoutes } from './health';

export async function registerApiRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  await registerHealthRoutes(app, context);
  await registerGuildServerRoutes(app, context);
}
