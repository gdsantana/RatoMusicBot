import './config/load-env';

import { logFatal, logOperational, registerOperationalLogRetention } from './logs/operational-log';
import { startApiServer } from './api/server';
import { createDiscordClient } from './discord/client';
import { registerDiscordEvents } from './discord/events';
import { queues } from './music/queue-manager';

async function main(): Promise<void> {
  const client = createDiscordClient();

  registerDiscordEvents(client);
  await startApiServer(client);
  await client.login(process.env.DISCORD_TOKEN);
  logOperational({ level: 'info', stage: 'process', code: 'BOT_STARTED', message: 'Bot initialized' });
}

let exiting = false;
function stopPlaybackSessions(signal: NodeJS.Signals): void {
  for (const queue of queues.values()) queue.stop();
  process.kill(process.pid, signal);
}
process.once('SIGTERM', () => stopPlaybackSessions('SIGTERM'));
process.once('SIGINT', () => stopPlaybackSessions('SIGINT'));
function exitAfterFatal(code: string, reason: unknown): void {
  if (exiting) return;
  exiting = true;
  for (const queue of queues.values()) queue.stop();
  void logFatal(code, reason);
}

process.on('unhandledRejection', (reason) => exitAfterFatal('UNHANDLED_REJECTION', reason));
process.on('uncaughtException', (error) => exitAfterFatal('UNCAUGHT_EXCEPTION', error));

registerOperationalLogRetention();
void main().catch((error) => exitAfterFatal('BOT_START_FAILED', error));
