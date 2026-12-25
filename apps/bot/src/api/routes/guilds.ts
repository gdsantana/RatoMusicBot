import type { FastifyInstance } from 'fastify';
import { ChannelType } from 'discord.js';

import type { ApiContext } from '../types';

type GuildParams = {
  guildId: string;
};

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

type VoiceChannelResponse = {
  id: string;
  name: string;
  type: 'GuildVoice';
  parentId: string | null;
  position: number;
  memberCount: number;
  canConnect: boolean;
  canSpeak: boolean;
};

type GuildVoiceChannelsResponse = {
  ok: true;
  data: {
    guildId: string;
    count: number;
    channels: VoiceChannelResponse[];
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

const guildNotFoundResponseSchema = {
  description: 'Guild not found',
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
  security: [{ botApiToken: [] }],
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

const guildVoiceChannelsRouteSchema = {
  tags: ['Guilds'],
  summary: 'List voice channels from a guild',
  security: [{ botApiToken: [] }],
  params: {
    type: 'object',
    properties: {
      guildId: { type: 'string' }
    },
    required: ['guildId']
  },
  response: {
    200: {
      description: 'List of voice channels available in the guild',
      type: 'object',
      properties: {
        ok: { type: 'boolean', const: true },
        data: {
          type: 'object',
          properties: {
            guildId: { type: 'string' },
            count: { type: 'integer' },
            channels: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  type: { type: 'string', const: 'GuildVoice' },
                  parentId: { type: 'string', nullable: true },
                  position: { type: 'integer' },
                  memberCount: { type: 'integer' },
                  canConnect: { type: 'boolean' },
                  canSpeak: { type: 'boolean' }
                },
                required: ['id', 'name', 'type', 'parentId', 'position', 'memberCount', 'canConnect', 'canSpeak']
              }
            }
          },
          required: ['guildId', 'count', 'channels']
        }
      },
      required: ['ok', 'data']
    },
    404: guildNotFoundResponseSchema,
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

  app.get<{ Params: GuildParams }>('/guilds/:guildId/channels', { schema: guildVoiceChannelsRouteSchema }, async (request, reply) => {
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
    const botUser = context.client.user;
    const { guildId } = request.params;

    const guild = context.client.guilds.cache.get(guildId) 
      ?? await context.client.guilds.fetch(guildId).catch(() => null);

    if (!guild) {
      const body: ErrorResponse = {
        ok: false,
        error: {
          code: 'GUILD_NOT_FOUND',
          message: 'Guild not found or bot is not present in it.'
        }
      };

      return reply.code(404).send(body);
    }

    // The gateway keeps this cache current (Guilds intent), so the Discord REST API is only a fallback.
    const fetchedChannels = guild.channels.cache.size > 0
      ? guild.channels.cache
      : await guild.channels.fetch().catch((error: unknown) => {
        console.error('[Guild Channels Fetch Error]', error);
        return null;
      });

    if (!fetchedChannels) {
      const body: ErrorResponse = {
        ok: false,
        error: {
          code: 'DISCORD_CHANNELS_FETCH_FAILED',
          message: 'Failed to fetch guild channels from Discord.'
        }
      };

      return reply.code(502).send(body);
    }

    const channels = Array.from(fetchedChannels.values())
      .flatMap((channel): VoiceChannelResponse[] => {
        if (!channel || channel.type !== ChannelType.GuildVoice) {
          return [];
        }

        const permissions = channel.permissionsFor(botUser);

        return [
          {
            id: channel.id,
            name: channel.name,
            type: 'GuildVoice',
            parentId: channel.parentId,
            position: channel.position,
            memberCount: channel.members.size,
            canConnect: permissions?.has('Connect') ?? false,
            canSpeak: permissions?.has('Speak') ?? false
          }
        ];
      })
      .sort((left, right) => left.position - right.position || left.name.localeCompare(right.name));

    const body: GuildVoiceChannelsResponse = {
      ok: true,
      data: {
        guildId,
        count: channels.length,
        channels
      }
    }

    return reply.send(body);
  });
}
