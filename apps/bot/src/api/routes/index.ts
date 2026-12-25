import type { FastifyInstance } from 'fastify';

import { registerBotApiAuth } from '../auth';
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
import { registerQueueActionRoutes } from './queue-actions';
import { registerBrowserPlaybackRoutes } from './browser';
import { registerPlaybackRoutes } from './playback';
import { registerMixerRoutes } from './mixer';
import { registerUserRoutes } from './users';
import { registerSoundpadRoutes } from './soundpad';


export async function registerApiRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  await registerHealthRoutes(app, context);

  await app.register(async (protectedApp) => {
    await registerBotApiAuth(protectedApp);
    await registerGuildServerRoutes(protectedApp, context);
    await registerUserRoutes(protectedApp, context);
    await registerJoinChannelRoutes(protectedApp, context);
    await registerPlayRoutes(protectedApp, context);
    await registerStopRoutes(protectedApp);
    await registerLoopRoutes(protectedApp);
    await registerResumeRoutes(protectedApp);
    await registerPauseRoutes(protectedApp);
    await registerSkipRoutes(protectedApp);
    await registerQueueRoutes(protectedApp);
    await registerQueueActionRoutes(protectedApp);
    await registerBrowserPlaybackRoutes(protectedApp);
    await registerPlaybackRoutes(protectedApp);
    await registerMixerRoutes(protectedApp, context);
    await registerSoundpadRoutes(protectedApp, context);
  });
}
