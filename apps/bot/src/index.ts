import './config/load-env';

import { logFatal, logOperational, registerOperationalLogRetention } from './logs/operational-log';
import { startApiServer } from './api/server';
import { createDiscordClient } from './discord/client';
import { registerDiscordEvents } from './discord/events';

async function main(): Promise<void> {
  const client = createDiscordClient();

  registerDiscordEvents(client);
  await startApiServer(client);
  await client.login(process.env.DISCORD_TOKEN);
  logOperational({ level: 'info', stage: 'process', code: 'BOT_STARTED', message: 'Bot initialized' });
}

let exiting = false;
function exitAfterFatal(code: string, reason: unknown): void {
  if (exiting) return;
  exiting = true;
  void logFatal(code, reason);
}

process.on('unhandledRejection', (reason) => exitAfterFatal('UNHANDLED_REJECTION', reason));
process.on('uncaughtException', (error) => exitAfterFatal('UNCAUGHT_EXCEPTION', error));

registerOperationalLogRetention();
void main().catch((error) => exitAfterFatal('BOT_START_FAILED', error));
