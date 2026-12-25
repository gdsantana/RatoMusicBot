import type { FastifyInstance } from 'fastify';
import { DiscordAPIError, type Guild, RESTJSONErrorCodes } from 'discord.js';

import type { ApiContext } from '../types';

// Must stay below the web app's timeout, so a slow lookup does not discard the guilds already confirmed.
const MEMBER_LOOKUP_DEADLINE_MS = 3_000;

type UserParams = {
  userId: string;
};

type UserGuildsQuery = {
  excludeGuildIds?: string;
};

type UserGuildResponse = {
  id: string;
  name: string;
  iconUrl: string | null;
};

const errorResponseSchema = {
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

const userGuildsRouteSchema = {
  tags: ['Guilds'],
  summary: 'List bot guilds that a Discord user belongs to',
  security: [{ botApiToken: [] }],
  params: {
    type: 'object',
    properties: {
      userId: { type: 'string', pattern: '^[0-9]{1,24}$' }
    },
    required: ['userId']
  },
  querystring: {
    type: 'object',
    properties: {
      excludeGuildIds: {
        type: 'string',
        pattern: '^([0-9]{1,24}(,[0-9]{1,24})*)?$',
        description: 'Comma-separated guild IDs to skip, e.g. guilds whose membership is already known.'
      }
    }
  },
  response: {
    200: {
      description: 'Bot guilds shared with the user',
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
                  iconUrl: { type: 'string', nullable: true }
                },
                required: ['id', 'name', 'iconUrl']
              }
            }
          },
          required: ['count', 'guilds']
        }
      },
      required: ['ok', 'data']
    },
    503: { description: 'Bot is not ready yet', ...errorResponseSchema }
  }
} as const;

export async function registerUserRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  app.get<{ Params: UserParams; Querystring: UserGuildsQuery }>('/users/:userId/guilds', { schema: userGuildsRouteSchema }, async (request, reply) => {
    if (!context.client.isReady()) {
      return reply.code(503).send({
        ok: false,
        error: {
          code: 'BOT_NOT_READY',
          message: 'Bot is not ready yet.'
        }
      });
    }

    const { userId } = request.params;
    const excludedGuildIds = new Set(request.query.excludeGuildIds?.split(','));
    // Newest first: recently added guilds are the ones most likely to be missing, and lookups may be queued by rate limits.
    const candidates = [...context.client.guilds.cache.values()]
      .filter((guild) => guild.available && !excludedGuildIds.has(guild.id))
      .sort((left, right) => right.joinedTimestamp - left.joinedTimestamp);
    const memberships = await Promise.all(candidates.map((guild) => isGuildMember(guild, userId)));
    const guilds = candidates
      .filter((_guild, index) => memberships[index])
      .map((guild): UserGuildResponse => ({
        id: guild.id,
        name: guild.name,
        iconUrl: guild.iconURL()
      }));

    return reply.send({ ok: true, data: { count: guilds.length, guilds } });
  });
}

async function isGuildMember(guild: Guild, userId: string): Promise<boolean> {
  let deadline: NodeJS.Timeout | undefined;

  try {
    // Without the GuildMembers intent the member cache misses departures, so always ask Discord.
    await Promise.race([
      guild.members.fetch({ user: userId, force: true, cache: false }),
      new Promise<never>((_resolve, reject) => {
        deadline = setTimeout(() => reject(new Error('Member lookup timed out.')), MEMBER_LOOKUP_DEADLINE_MS);
      })
    ]);
    return true;
  } catch (error) {
    const isUnknown = error instanceof DiscordAPIError
      && (error.code === RESTJSONErrorCodes.UnknownMember || error.code === RESTJSONErrorCodes.UnknownUser);

    if (!isUnknown) {
      console.warn(`[User Guild Lookup Failed] guild=${guild.id}`, error instanceof Error ? error.message : error);
    }

    return false;
  } finally {
    clearTimeout(deadline);
  }
}
