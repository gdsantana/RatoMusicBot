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

export async function registerGuildServerRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  app.get('/guilds', async (_request, reply) => {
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
