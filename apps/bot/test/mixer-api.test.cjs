const assert = require('node:assert/strict');
const test = require('node:test');
const fastify = require('fastify');
const { registerBotApiAuth } = require('../src/api/auth.ts');
const { registerMixerRoutes } = require('../src/api/routes/mixer.ts');

test('mixer routes are protected and validate payloads before execution', async () => {
  const previousToken = process.env.BOT_API_TOKEN;
  process.env.BOT_API_TOKEN = 'test-token';
  const app = fastify();
  try {
    await app.register(async (scope) => {
      await registerBotApiAuth(scope);
      await registerMixerRoutes(scope, { client: {} });
    });

    const unauthorized = await app.inject({ method: 'POST', url: '/commands/mixer-start', payload: {} });
    assert.equal(unauthorized.statusCode, 401);

    const invalid = await app.inject({ method: 'POST', url: '/commands/mixer-volume', headers: { authorization: 'Bearer test-token' }, payload: { guildId: '123', sessionId: 's1', trackId: 't1', volume: 101 } });
    assert.equal(invalid.statusCode, 400, invalid.body);

    const incomplete = await app.inject({ method: 'POST', url: '/commands/mixer-start', headers: { authorization: 'Bearer test-token' }, payload: { guildId: '123', voiceChannelId: '456', tracks: [] } });
    assert.equal(incomplete.statusCode, 400, incomplete.body);
    const bothAddSources = await app.inject({ method: 'POST', url: '/commands/mixer-add', headers: { authorization: 'Bearer test-token' }, payload: { guildId: '123', sessionId: 's1', query: 'a', queueIndex: 0 } });
    assert.equal(bothAddSources.statusCode, 400, bothAddSources.body);
  } finally {
    await app.close();
    if (previousToken === undefined) delete process.env.BOT_API_TOKEN;
    else process.env.BOT_API_TOKEN = previousToken;
  }
});
