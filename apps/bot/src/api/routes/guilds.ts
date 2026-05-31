import type { FastifyInstance } from 'fastify';

import type { ApiContext } from '../types';

type GuildResponse = {
  id: string;
  name: string;
  iconUrl: string | null;
  memberCount: number;
  available: boolean;
};

type GuildsResponse = {
  guilds: GuildResponse[];
};

const botNotReadyResponseSchema = {
  description: 'Bot ainda não está pronto',
  type: 'object',
  properties: {
    error: { type: 'string' }
  },
  required: ['error']
} as const;

const guildsRouteSchema = {
  tags: ['Guilds'],
  summary: 'Lista servidores disponíveis para o bot',
  response: {
    200: {
      description: 'Lista de servidores em que o bot está presente',
      type: 'object',
      properties: {
        guilds: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              iconUrl: { type: 'string', nullable: true },
              memberCount: { type: 'number' },
              available: { type: 'boolean' }
            },
            required: ['id', 'name', 'iconUrl', 'memberCount', 'available']
          }
        }
      },
      required: ['guilds']
    },
    503: botNotReadyResponseSchema
  }
} as const;

export async function registerGuildServerRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  app.get('/guilds', { schema: guildsRouteSchema }, async (_request, reply) => {
    if (!context.client.isReady()) {
      return reply.code(503).send({
        error: 'bot its not ready.'
      });
    }

    const guilds = context.client.guilds.cache
      .map((guild): GuildResponse => ({
        id: guild.id,
        name: guild.name,
        iconUrl: guild.iconURL(),
        memberCount: guild.memberCount,
        available: guild.available
      }))
      .sort((left, right) => left.name.localeCompare(right.name));

    const body: GuildsResponse = { guilds };

    return reply.send(body);
  });
}
