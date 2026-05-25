import './config/load-env';

import { startApiServer } from './api/server';
import { createDiscordClient } from './discord/client';
import { registerDiscordEvents } from './discord/events';

async function main(): Promise<void> {
  const client = createDiscordClient();

  registerDiscordEvents(client);
  await startApiServer(client);
  await client.login(process.env.DISCORD_TOKEN);
}

process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️ [Unhandled Rejection] em:', promise, 'razão:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('⚠️ [Uncaught Exception]:', error);
});

void main();
