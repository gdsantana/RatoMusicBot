import type { Client } from 'discord.js';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import fastify from 'fastify';

import { registerApiRoutes } from './routes';

export async function startApiServer(client: Client): Promise<void> {
  const host = process.env.API_HOST || 'localhost';
  const port = Number.parseInt(process.env.API_PORT || '5000', 10);

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid API_PORT: ${process.env.API_PORT}`);
  }

  const app = fastify();

  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'RatoMusicBot API',
        description: 'API HTTP para integração com o bot do Discord.',
        version: '1.0.0'
      },
      servers: [
        {
          url: '/',
          description: 'Current API server'
        }
      ],
      tags: [
        { name: 'Health', description: 'Status da API e do bot' },
        { name: 'Guilds', description: 'Servidores disponíveis para o bot' }
      ]
    }
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
      tryItOutEnabled: true
    }
  });

  await registerApiRoutes(app, { client });
  await app.listen({ host, port });

  console.log(`HTTP API listening on http://${host}:${port}`);
  console.log(`Swagger UI available on http://${host}:${port}/docs`);
}
