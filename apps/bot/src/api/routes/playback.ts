import type { ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';

import {
  getGuildPlaybackSnapshot,
  subscribeToGuildPlayback,
  type GuildPlaybackSnapshot
} from '../../music/playback-sync';

type GuildParams = { guildId: string };

const guildParamsSchema = {
  type: 'object',
  properties: { guildId: { type: 'string', minLength: 1, pattern: '^[0-9]+$' } },
  required: ['guildId']
} as const;

const snapshotSchema = {
  type: 'object',
  properties: {
    guildId: { type: 'string' },
    epoch: { type: 'integer', minimum: 0 },
    revision: { type: 'integer', minimum: 0 },
    status: { type: 'string', enum: ['idle', 'buffering', 'playing', 'paused'] },
    mode: { type: 'string', enum: ['queue', 'mixer'] },
    mixer: { type: 'object', nullable: true, additionalProperties: true },
    soundpad: { type: 'object', additionalProperties: true },
    currentSong: { type: 'object', nullable: true, additionalProperties: true },
    songs: { type: 'array', items: { type: 'object', additionalProperties: true } },
    loop: { type: 'string', enum: ['off', 'song', 'queue'] },
    voiceChannelId: { type: 'string', nullable: true },
    updatedAt: { type: 'string', format: 'date-time' }
  },
  required: ['guildId', 'epoch', 'revision', 'status', 'mode', 'mixer', 'soundpad', 'currentSong', 'songs', 'loop', 'voiceChannelId', 'updatedAt']
} as const;

function writeSseEvent(reply: { raw: ServerResponse }, snapshot: GuildPlaybackSnapshot): void {
  reply.raw.write(`id: ${snapshot.epoch}:${snapshot.revision}\nevent: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
}

export async function registerPlaybackRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: GuildParams }>('/guilds/:guildId/playback', {
    schema: {
      tags: ['Guilds'],
      summary: 'Get the canonical playback snapshot for a guild',
      security: [{ botApiToken: [] }],
      params: guildParamsSchema,
      response: { 200: snapshotSchema }
    }
  }, async (request) => getGuildPlaybackSnapshot(request.params.guildId));

  app.get<{ Params: GuildParams }>('/guilds/:guildId/playback/events', {
    schema: {
      tags: ['Guilds'],
      summary: 'Subscribe to canonical guild playback snapshots using SSE',
      security: [{ botApiToken: [] }],
      params: guildParamsSchema,
      response: { 200: { type: 'string' } }
    }
  }, async (request, reply) => {
    const { guildId } = request.params;
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    reply.raw.write(': connected\n\n');

    const unsubscribe = subscribeToGuildPlayback(guildId, (snapshot) => writeSseEvent(reply, snapshot));
    writeSseEvent(reply, getGuildPlaybackSnapshot(guildId));

    const heartbeat = setInterval(() => {
      if (!reply.raw.destroyed) reply.raw.write(': heartbeat\n\n');
    }, 25_000);
    heartbeat.unref();

    const cleanup = (): void => {
      clearInterval(heartbeat);
      unsubscribe();
    };
    request.raw.once('close', cleanup);
    request.raw.once('aborted', cleanup);
  });
}
