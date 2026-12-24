import type { FastifyInstance } from 'fastify';

import { getQueue } from '../../music/queue-manager';
import { extractYouTubeClip, MAX_CLIP_DURATION_MS, MAX_CLIP_START_MS, MIN_CLIP_DURATION_MS, type YouTubeClipRequest } from '../../music/youtube-clip';

type GuildParams = { guildId: string };

const params = {
  type: 'object',
  properties: { guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' } },
  required: ['guildId']
} as const;
const response = {
  type: 'object',
  properties: { ok: { type: 'boolean' }, message: { type: 'string' }, data: { type: 'object', additionalProperties: true }, error: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] } },
  required: ['ok', 'message']
} as const;
const base = { tags: ['Commands'], security: [{ botApiToken: [] }], params, response: { 200: response, 400: response, 409: response } };
// Fastify defaults to 1 MiB, less than a 10 s effect.
const EFFECT_BODY_LIMIT = 2 * 1024 * 1024;

const failure = (code: string, message: string) => ({ ok: false, message, error: { code } });
const notPlaying = failure('NOT_PLAYING', 'Não há reprodução ativa para receber o efeito.');
const invalidRequest = failure('INVALID_REQUEST', 'Requisição inválida.');
const clipFailures = {
  IMPORT_BUSY: [429, 'Há outras importações em andamento.'],
  START_AFTER_END: [422, 'O início do trecho passa do fim do vídeo.'],
  YOUTUBE_FAILED: [502, 'Não foi possível baixar o áudio do vídeo.']
} as const;

export async function registerSoundpadRoutes(parent: FastifyInstance): Promise<void> {
  // Own scope, so only these routes accept binary bodies.
  await parent.register(async (app) => {
    app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));

    app.post<{ Params: GuildParams; Querystring: { soundId: string; gain: number }; Body: unknown }>('/guilds/:guildId/soundpad/play', {
      attachValidation: true,
      bodyLimit: EFFECT_BODY_LIMIT,
      schema: {
        ...base,
        summary: 'Mix a decoded s16le 48 kHz stereo effect into the current playback',
        consumes: ['application/octet-stream'],
        querystring: {
          type: 'object',
          properties: { soundId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }, gain: { type: 'number', minimum: 0, maximum: 1, default: 1 } },
          required: ['soundId']
        }
      }
    }, async (request, reply) => {
      if (request.validationError) return reply.code(400).send(invalidRequest);
      if (!Buffer.isBuffer(request.body)) return reply.code(400).send(failure('INVALID_PCM', 'Envie o áudio em PCM.'));
      const queue = getQueue(request.params.guildId);
      if (!queue) return reply.code(409).send(notPlaying);

      let result: ReturnType<typeof queue.playEffect>;
      try {
        result = queue.playEffect(request.query.soundId, request.body, request.query.gain);
      } catch {
        return reply.code(400).send(failure('INVALID_PCM', 'O áudio do efeito é inválido.'));
      }
      if (result.ok) return reply.send({ ok: true, message: 'Efeito disparado.', data: { id: result.id } });
      return reply.code(409).send(result.code === 'NOT_PLAYING' ? notPlaying : failure(result.code, 'Limite de efeitos simultâneos atingido.'));
    });

    app.post<{ Params: GuildParams; Body: { volume: number } }>('/guilds/:guildId/soundpad/volume', {
      attachValidation: true,
      schema: {
        ...base,
        summary: 'Set the soundpad volume for the current voice session',
        body: { type: 'object', additionalProperties: false, properties: { volume: { type: 'number', minimum: 0, maximum: 100 } }, required: ['volume'] }
      }
    }, async (request, reply) => {
      if (request.validationError) return reply.code(400).send(invalidRequest);
      const queue = getQueue(request.params.guildId);
      if (!queue) return reply.code(409).send(notPlaying);
      queue.soundpad.setVolume(request.body.volume);
      return reply.send({ ok: true, message: 'Volume do soundpad atualizado.', data: { volume: request.body.volume } });
    });

    app.post<{ Body: YouTubeClipRequest }>('/soundpad/youtube-clip', {
      attachValidation: true,
      schema: {
        tags: ['Commands'],
        security: [{ botApiToken: [] }],
        summary: 'Extract a short excerpt of a YouTube video as s16le 48 kHz stereo PCM',
        produces: ['application/octet-stream'],
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            videoId: { type: 'string', pattern: '^[A-Za-z0-9_-]{11}$' },
            startMs: { type: 'integer', minimum: 0, maximum: MAX_CLIP_START_MS },
            durationMs: { type: 'integer', minimum: MIN_CLIP_DURATION_MS, maximum: MAX_CLIP_DURATION_MS }
          },
          required: ['videoId', 'startMs', 'durationMs']
        },
        response: { 400: response, 422: response, 429: response, 502: response }
      }
    }, async (request, reply) => {
      if (request.validationError) return reply.code(400).send(invalidRequest);
      const result = await extractYouTubeClip(request.body);
      if (result.ok) return reply.type('application/octet-stream').send(result.pcm);
      const [status, message] = clipFailures[result.code];
      return reply.code(status).send(failure(result.code, message));
    });
  });
}
