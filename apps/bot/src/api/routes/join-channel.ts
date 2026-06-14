import type { FastifyInstance } from 'fastify';

import { connectToVoiceChannelById, VoiceConnectionServiceError } from '../../music/voice-connection-service';
import type { ApiContext } from '../types';

type JoinChannelParams = {
  guildId: string;
  channelId: string;
};

type JoinChannelBody = {
  textChannelId?: string;
};

type JoinChannelResponse = {
  ok: true;
  message: string;
  data: {
    guildId: string;
    channelId: string;
    channelName: string;
  };
};

type ErrorResponse = {
  ok: false;
  message: string;
};

const errorResponseSchema = {
  type: 'object',
  properties: {
    ok: { type: 'boolean', const: false },
    message: { type: 'string' }
  },
  required: ['ok', 'message']
} as const;

const joinChannelRouteSchema = {
  tags: ['Guilds'],
  summary: 'Connect the bot to a voice channel',
  security: [{ botApiToken: [] }],
  params: {
    type: 'object',
    properties: {
      guildId: { type: 'string' },
      channelId: { type: 'string' }
    },
    required: ['guildId', 'channelId']
  },
  body: {
    type: 'object',
    properties: {
      textChannelId: { type: 'string' }
    }
  },
  response: {
    200: {
      description: 'Bot connected to the voice channel',
      type: 'object',
      properties: {
        ok: { type: 'boolean', const: true },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            guildId: { type: 'string' },
            channelId: { type: 'string' },
            channelName: { type: 'string' }
          },
          required: ['guildId', 'channelId', 'channelName']
        }
      },
      required: ['ok', 'message', 'data']
    },
    400: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
    502: errorResponseSchema,
    503: errorResponseSchema
  }
} as const;

export async function registerJoinChannelRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  app.post<{ Params: JoinChannelParams; Body: JoinChannelBody }>(
    '/guilds/:guildId/channels/:channelId/join',
    { schema: joinChannelRouteSchema },
    async (request, reply) => {
      const { guildId, channelId } = request.params;

      try {
        const result = await connectToVoiceChannelById(context.client, guildId, channelId);
        const body: JoinChannelResponse = {
          ok: true,
          message: 'Bot connected to the voice channel.',
          data: {
            guildId: result.guildId,
            channelId: result.channelId,
            channelName: result.channelName
          }
        };

        return reply.send(body);
      } catch (error) {
        if (error instanceof VoiceConnectionServiceError) {
          const body: ErrorResponse = {
            ok: false,
            message: error.message
          };

          return reply.code(error.statusCode).send(body);
        }

        console.error('[Join Channel API Error]', error);
        const body: ErrorResponse = {
          ok: false,
          message: 'Failed to connect to the voice channel.'
        };

        return reply.code(502).send(body);
      }
    }
  );
}
