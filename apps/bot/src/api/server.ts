import type { Client } from 'discord.js';
import fastify from 'fastify';

import { registerApiRoutes } from './routes';

export async function startApiServer(client: Client): Promise<void> {
  const host = process.env.API_HOST || 'localhost';
  const port = Number.parseInt(process.env.API_PORT || '5000', 10);

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid API_PORT: ${process.env.API_PORT}`);
  }

  const app = fastify();

  await registerApiRoutes(app, { client });
  await app.listen({ host, port });

  console.log(`HTTP API listening on http://${host}:${port}`);
}
