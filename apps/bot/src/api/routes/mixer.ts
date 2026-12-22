import type { FastifyInstance } from 'fastify';
import { executeMixer, type MixerCommand, type MixerInput } from '../../music/mixer-service';
import { getGuildPlaybackSnapshot } from '../../music/playback-sync';
import type { ApiContext } from '../types';

const commands: MixerCommand[] = ['mixer-start', 'mixer-add', 'mixer-remove', 'mixer-volume', 'mixer-mute', 'mixer-pause', 'mixer-resume', 'mixer-stop'];
const bodySchema = {
  type: 'object', additionalProperties: false,
  properties: {
    guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' }, voiceChannelId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' },
    requester: { type: 'string' }, query: { type: 'string', minLength: 1 }, queueIndex: { type: 'integer', minimum: 0 }, sessionId: { type: 'string', minLength: 1 }, trackId: { type: 'string', minLength: 1 },
    volume: { type: 'number', minimum: 0, maximum: 100 }, muted: { type: 'boolean' },
    tracks: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'object', additionalProperties: false, properties: { query: { type: 'string', minLength: 1 }, volume: { type: 'number', minimum: 0, maximum: 100 }, muted: { type: 'boolean' } }, required: ['query', 'volume'] } }
  }, required: ['guildId']
} as const;
const responseSchema = { type: 'object', properties: { ok: { type: 'boolean' }, message: { type: 'string' }, data: { type: 'object', additionalProperties: true }, error: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] } }, required: ['ok', 'message'] } as const;
const status: Record<string, number> = { PLAYBACK_ACTIVE: 409, MIXER_NOT_ACTIVE: 404, STALE_SESSION: 409, TRACK_REQUIRED: 400, EMPTY_QUERY: 400, INVALID_TRACKS: 400, INVALID_VOLUME: 400, INVALID_MUTED: 400, MIXER_CANCELLED: 409, MIXER_START_FAILED: 502, MIXER_COMMAND_FAILED: 400 };

export async function registerMixerRoutes(app: FastifyInstance, context: ApiContext): Promise<void> {
  for (const command of commands) {
    const required: Record<MixerCommand, string[]> = {
      'mixer-start': ['guildId', 'voiceChannelId', 'tracks'], 'mixer-add': ['guildId', 'sessionId'],
      'mixer-remove': ['guildId', 'trackId', 'sessionId'], 'mixer-volume': ['guildId', 'trackId', 'sessionId', 'volume'],
      'mixer-mute': ['guildId', 'trackId', 'sessionId', 'muted'], 'mixer-pause': ['guildId', 'sessionId'],
      'mixer-resume': ['guildId', 'sessionId'], 'mixer-stop': ['guildId', 'sessionId']
    };
    const properties = { ...bodySchema.properties };
    delete (properties as Record<string, unknown>).requester;
    if (command === 'mixer-start') delete (properties as Record<string, unknown>).sessionId;
    if (command === 'mixer-add') {
      properties.query = { type: 'string', minLength: 1 } as never;
      properties.queueIndex = { type: 'integer', minimum: 0 } as never;
    }
    app.post<{ Body: MixerInput }>(`/commands/${command}`, { attachValidation: true, schema: { tags: ['Commands'], summary: `Execute ${command}`, security: [{ botApiToken: [] }], body: { ...bodySchema, properties, required: required[command], ...(command === 'mixer-add' ? { oneOf: [{ required: ['query'] }, { required: ['queueIndex'] }] } : {}) }, response: { 200: responseSchema, 400: responseSchema, 404: responseSchema, 409: responseSchema, 502: responseSchema } } }, async (request, reply) => {
      if (request.validationError) return reply.code(400).send({ ok: false, message: 'Requisição inválida.', error: { code: 'INVALID_REQUEST' } });
      if (command === 'mixer-stop' && getGuildPlaybackSnapshot(request.body.guildId).mixer?.id !== request.body.sessionId) return reply.code(409).send({ ok: false, message: 'A sessão do mixer mudou.', error: { code: 'STALE_SESSION' } });
      const result = await executeMixer(context.client, command, request.body);
      if (!result.ok) return reply.code(status[result.code] ?? 400).send({ ok: false, message: result.message, error: { code: result.code } });
      return reply.send({ ok: true, message: result.message });
    });
  }
}
