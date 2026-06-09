import type { FastifyInstance } from 'fastify';

import type { ApiContext } from '../types';
import { registerGuildServerRoutes } from './guilds';
import { registerHealthRoutes } from './health';
import { registerJoinChannelRoutes } from './join-channel';
import { registerPlayRoutes } from './play';
import { registerStopRoutes } from './stop';
import { registerResumeRoutes } from './resume';
import { registerPauseRoutes } from './pause';
import { registerSkipRoutes } from './skip';
import { registerLoopRoutes } from './loop';
import { registerQueueRoutes } from './queue';


export async function registerApiRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  await registerHealthRoutes(app, context);
  await registerGuildServerRoutes(app, context);
  await registerJoinChannelRoutes(app, context);
  await registerPlayRoutes(app, context);
  await registerStopRoutes(app);
  await registerLoopRoutes(app);
  await registerResumeRoutes(app);
  await registerPauseRoutes(app);
  await registerSkipRoutes(app);
  await registerQueueRoutes(app);
}
