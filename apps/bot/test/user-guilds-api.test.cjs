const assert = require('node:assert/strict');
const test = require('node:test');
const { DiscordAPIError } = require('discord.js');
const fastify = require('fastify');
const { registerBotApiAuth } = require('../src/api/auth.ts');
const { registerUserRoutes } = require('../src/api/routes/users.ts');

const headers = { authorization: 'Bearer test-token' };

function createGuild(id, lookup, available = true, joinedTimestamp = 0) {
  const calls = [];
  return {
    id, available, calls, joinedTimestamp, name: `Guild ${id}`, iconURL: () => null,
    members: { fetch: async (options) => { calls.push(options); return lookup(); } }
  };
}

function discordError(code, status) {
  return new DiscordAPIError({ code, message: 'lookup failed' }, code, status, 'GET', 'https://discord.test', {});
}

async function withApp(client, run) {
  const previousToken = process.env.BOT_API_TOKEN;
  process.env.BOT_API_TOKEN = 'test-token';
  const app = fastify();
  try {
    await app.register(async (scope) => {
      await registerBotApiAuth(scope);
      await registerUserRoutes(scope, { client });
    });
    await run(app);
  } finally {
    await app.close();
    if (previousToken === undefined) delete process.env.BOT_API_TOKEN;
    else process.env.BOT_API_TOKEN = previousToken;
  }
}

function createClient(guilds, ready = true) {
  return { isReady: () => ready, guilds: { cache: new Map(guilds.map((guild) => [guild.id, guild])) } };
}

test('user guilds lists only guilds where Discord confirms the member', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const member = createGuild('1', () => ({}));
  const stranger = createGuild('2', () => { throw discordError(10007, 404); });
  const failing = createGuild('3', () => { throw discordError(50001, 403); });
  const known = createGuild('4', () => ({}));
  const unavailable = createGuild('5', () => ({}), false);

  await withApp(createClient([member, stranger, failing, known, unavailable]), async (app) => {
    const response = await app.inject({ url: '/users/99/guilds?excludeGuildIds=4', headers });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), { ok: true, data: { count: 1, guilds: [{ id: '1', name: 'Guild 1', iconUrl: null }] } });
  });

  assert.deepEqual(member.calls, [{ user: '99', force: true, cache: false }]);
  assert.equal(known.calls.length, 0);
  assert.equal(unavailable.calls.length, 0);
  assert.equal(console.warn.mock.callCount(), 1, 'only unexpected failures are logged');
});

test('a hanging lookup does not discard confirmed guilds, and newest guilds are checked first', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const order = [];
  const hanging = createGuild('1', () => {
    order.push('1');
    setImmediate(() => t.mock.timers.tick(3000));
    return new Promise(() => {});
  }, true, 100);
  const newest = createGuild('2', () => { order.push('2'); return {}; }, true, 200);

  await withApp(createClient([hanging, newest]), async (app) => {
    const response = await app.inject({ url: '/users/99/guilds', headers });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().data.guilds.map((guild) => guild.id), ['2']);
  });
  assert.deepEqual(order, ['2', '1']);
});

test('user guilds accepts an empty exclusion list', async () => {
  await withApp(createClient([createGuild('1', () => ({}))]), async (app) => {
    const response = await app.inject({ url: '/users/99/guilds?excludeGuildIds=', headers });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().data.count, 1);
  });
});

test('user guilds is protected, validates input and requires a ready bot', async () => {
  await withApp(createClient([], false), async (app) => {
    assert.equal((await app.inject({ url: '/users/99/guilds' })).statusCode, 401);
    assert.equal((await app.inject({ url: '/users/abc/guilds', headers })).statusCode, 400);
    assert.equal((await app.inject({ url: '/users/99/guilds?excludeGuildIds=a', headers })).statusCode, 400);
    assert.equal((await app.inject({ url: '/users/99/guilds', headers })).statusCode, 503);
  });
});
