import './config/load-env';

import { startApiServer } from './api/server';
import { createDiscordClient } from './discord/client';
import { registerDiscordEvents } from './discord/events';

const client = createDiscordClient();

registerDiscordEvents(client);
startApiServer(client);

process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️ [Unhandled Rejection] em:', promise, 'razão:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('⚠️ [Uncaught Exception]:', error);
});

client.login(process.env.DISCORD_TOKEN);
