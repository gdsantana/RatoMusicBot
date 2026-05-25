import type { FastifyInstance } from 'fastify';

import type { ApiContext } from '../types';
import { registerHealthRoutes } from './health';

export async function registerApiRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  await registerHealthRoutes(app, context);
}
