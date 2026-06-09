import type { FastifyInstance } from 'fastify';

import type { ApiContext } from '../types';
import { registerGuildServerRoutes } from './guilds';
import { registerHealthRoutes } from './health';
import { registerJoinChannelRoutes } from './join-channel';
import { registerLoopRoutes } from './loop';
import { registerPauseRoutes } from './pause';
import { registerPlayRoutes } from './play';
import { registerStopRoutes } from './stop';
import { registerQueueRoutes } from './queue';
import { registerResumeRoutes } from './resume';
import { registerSkipRoutes } from './skip';


export async function registerApiRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  await registerHealthRoutes(app, context);
  await registerGuildServerRoutes(app, context);
  await registerJoinChannelRoutes(app, context);
  await registerLoopRoutes(app);
  await registerPlayRoutes(app, context);
  await registerStopRoutes(app);
  await registerQueueRoutes(app);
  await registerSkipRoutes(app);
  await registerPauseRoutes(app);
  await registerResumeRoutes(app);
}
