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
        description: 'HTTP API for Discord bot integration.',
        version: '1.0.0'
      },
      servers: [
        {
          url: '/',
          description: 'Current API server'
        }
      ],
      components: {
        securitySchemes: {
          botApiToken: {
            type: 'http',
            scheme: 'bearer',
            description: 'Internal token used by the web app to call protected bot routes.'
          }
        }
      },
      tags: [
        { name: 'Health', description: 'API and bot status' },
        { name: 'Guilds', description: 'Guilds available to the bot' },
        { name: 'Commands', description: 'Music playback commands' }
      ]
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    await app.register(swaggerUi, {
      routePrefix: '/docs',
      uiConfig: {
        docExpansion: 'list',
        deepLinking: true,
        tryItOutEnabled: true,
        persistAuthorization: true
      }
    });
  }

  await registerApiRoutes(app, { client });
  await app.listen({ host, port });

  console.log(`HTTP API listening on http://${host}:${port}`);
  if (process.env.NODE_ENV !== 'production') {
    console.log(`Swagger UI available on http://${host}:${port}/docs`);
  }
}
