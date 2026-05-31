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
  ok: true;
  data: {
    count: number;
    guilds: GuildResponse[];
  };
};

type ErrorResponse = {
  ok: false;
  error: {
    code: string;
    message: string;
  };
};

const botNotReadyResponseSchema = {
  description: 'Bot is not ready yet',
  type: 'object',
  properties: {
    ok: { type: 'boolean', const: false },
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        message: { type: 'string' }
      },
      required: ['code', 'message']
    }
  },
  required: ['ok', 'error']
} as const;

const guildsRouteSchema = {
  tags: ['Guilds'],
  summary: 'List guilds available to the bot',
  response: {
    200: {
      description: 'List of guilds where the bot is present',
      type: 'object',
      properties: {
        ok: { type: 'boolean', const: true },
        data: {
          type: 'object',
          properties: {
            count: { type: 'integer' },
            guilds: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  iconUrl: { type: 'string', nullable: true },
                  memberCount: { type: 'integer' },
                  available: { type: 'boolean' }
                },
                required: ['id', 'name', 'iconUrl', 'memberCount', 'available']
              }
            },
          },
          required: ['count', 'guilds']
        }
      },
      required: ['ok', 'data']
    },
    503: botNotReadyResponseSchema
  }
} as const;

export async function registerGuildServerRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  app.get('/guilds', { schema: guildsRouteSchema }, async (_request, reply) => {
    if (!context.client.isReady()) {
      const body: ErrorResponse = {
        ok: false,
        error: {
          code: 'BOT_NOT_READY',
          message: 'Bot is not ready yet.'
        }
      };

      return reply.code(503).send(body);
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

    const body: GuildsResponse = {
      ok: true,
      data: {
        count: guilds.length,
        guilds
      }
    };

    return reply.send(body);
  });
}
