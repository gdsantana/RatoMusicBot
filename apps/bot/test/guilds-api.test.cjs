const assert = require('node:assert/strict');
const test = require('node:test');
const { DiscordAPIError } = require('discord.js');
const { startBot } = require('./support.cjs');

function createGuild(id, lookup, { available = true, joinedTimestamp = 0 } = {}) {
  const calls = [];
  return {
    id, available, calls, joinedTimestamp, memberCount: 3, name: `Guild ${id}`, iconURL: () => null,
    members: { fetch: async (options) => { calls.push(options); return lookup(); } }
  };
}

const discordError = (code, status) => new DiscordAPIError({ code, message: 'lookup failed' }, code, status, 'GET', 'https://discord.test', {});
const inGuilds = (bot, guilds) => { bot.client.guilds.cache.clear(); for (const guild of guilds) bot.client.guilds.cache.set(guild.id, guild); };

test('the dashboard lists the guilds and voice channels that Discord already sent to the bot', async (t) => {
  const bot = await startBot(t);
  bot.client.guild.channels.fetch = () => { throw new Error('The REST API of Discord is slow'); };
  assert.deepEqual((await bot.get('/guilds')).body.data, { count: 1, guilds: [{ available: true, iconUrl: null, id: '10', memberCount: 3, name: 'Guild 10' }] });
  bot.client.granted.delete('Speak');
  const { body } = await bot.get('/guilds/10/channels');
  assert.deepEqual(body.data.channels.map(({ canConnect, canSpeak, id }) => ({ canConnect, canSpeak, id })), ['20', '21'].map((id) => ({ canConnect: true, canSpeak: false, id })));
  assert.equal((await bot.get('/guilds/99/channels')).status, 404);
  bot.client.ready = false;
  for (const url of ['/guilds', '/guilds/10/channels', '/users/99/guilds']) assert.equal((await bot.get(url)).status, 503, url);
});

test('only guilds where Discord confirms the user are listed', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const bot = await startBot(t);
  const member = createGuild('1', () => ({}));
  const stranger = createGuild('2', () => { throw discordError(10007, 404); });
  const failing = createGuild('3', () => { throw discordError(50001, 403); });
  const known = createGuild('4', () => ({}));
  const unavailable = createGuild('5', () => ({}), { available: false });
  inGuilds(bot, [member, stranger, failing, known, unavailable]);

  const response = await bot.get('/users/99/guilds?excludeGuildIds=4');
  assert.deepEqual(response.body, { ok: true, data: { count: 1, guilds: [{ id: '1', name: 'Guild 1', iconUrl: null }] } });
  assert.deepEqual(member.calls, [{ user: '99', force: true, cache: false }]);
  assert.deepEqual([known.calls.length, unavailable.calls.length], [0, 0]);
  assert.equal(console.warn.mock.callCount(), 1, 'only unexpected failures are logged');
  assert.equal((await bot.get('/users/99/guilds?excludeGuildIds=')).body.data.count, 2);
  for (const url of ['/users/abc/guilds', '/users/99/guilds?excludeGuildIds=a']) assert.equal((await bot.get(url)).status, 400, url);
});

test('a lookup that hangs does not discard confirmed guilds, and the newest guilds are checked first', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const bot = await startBot(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const order = [];
  inGuilds(bot, [
    createGuild('1', () => { order.push('1'); setImmediate(() => t.mock.timers.tick(3000)); return new Promise(() => {}); }, { joinedTimestamp: 100 }),
    createGuild('2', () => { order.push('2'); return {}; }, { joinedTimestamp: 200 })
  ]);
  assert.deepEqual((await bot.get('/users/99/guilds')).body.data.guilds.map(({ id }) => id), ['2']);
  assert.deepEqual(order, ['2', '1']);
});
