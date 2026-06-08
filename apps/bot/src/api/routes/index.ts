import type { FastifyInstance } from 'fastify';

import type { ApiContext } from '../types';
import { registerGuildServerRoutes } from './guilds';
import { registerHealthRoutes } from './health';
import { registerJoinChannelRoutes } from './join-channel';
import { registerPlayRoutes } from './play';
import { registerStopRoutes } from './stop';

export async function registerApiRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  await registerHealthRoutes(app, context);
  await registerGuildServerRoutes(app, context);
  await registerJoinChannelRoutes(app, context);
  await registerPlayRoutes(app, context);
  await registerStopRoutes(app);
}
