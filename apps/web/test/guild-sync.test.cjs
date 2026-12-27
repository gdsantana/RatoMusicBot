const test = require('node:test');
const assert = require('node:assert/strict');
const { bot, call, db, membership, people, reset, signIn } = require('./support.cjs');
const guilds = require('../src/app/api/bot/guilds/route.ts');

const guild = (id, available = true) => ({ available, iconUrl: null, id, name: `Guild ${id}` });
/** What the bot knows: its guilds, and the ones where Discord confirms the user. */
const discord = {};
const lookups = () => bot.requests.filter(({ path }) => path.startsWith('/users/')).map(({ path }) => decodeURIComponent(path));
const listGuilds = async browser => (await call(browser, guilds.GET)).data.guilds.map(({ id }) => id);

test.beforeEach(async t => {
  t.mock.method(console, 'info', () => {});
  t.mock.method(console, 'warn', () => {});
  await reset({ memberships: ['ana', 'bia', 'caio', 'davi'].map(name => membership(name, '1')) });
  Object.assign(discord, { down: false, guilds: [guild('1')], joined: [] });
  bot.answer = ({ path }) => path === '/guilds' ? Response.json({ data: { count: discord.guilds.length, guilds: discord.guilds }, ok: true })
    : discord.down ? new Response(null, { status: 503 }) : Response.json({ data: { guilds: discord.joined.map(id => guild(id)) }, ok: true });
});

test('a guild joined after the login appears on the next visit, as a viewer', async () => {
  const ana = signIn('ana');
  assert.deepEqual([await listGuilds(ana), lookups()], [['1'], []], 'nothing to look up yet');
  discord.guilds = [guild('1'), guild('2'), guild('3'), guild('4', false)];
  discord.joined = ['2'];
  assert.deepEqual(await listGuilds(ana), ['1', '2']);
  // The Discord ID comes from Supabase Auth, never from the metadata that the user can edit.
  assert.deepEqual(lookups(), ['/users/9001/guilds?excludeGuildIds=1']);
  const { can_control_player, role, user_id } = db.tables.guild_memberships.find(({ guild_id }) => guild_id === '2');
  assert.deepEqual([user_id, role, can_control_player], [people.ana, 'viewer', false]);
  discord.guilds = [guild('1'), guild('2')];
  assert.deepEqual([await listGuilds(ana), lookups().length], [['1', '2'], 1], 'the new permission is already in memory');
});

test('guilds the user is not in are not looked up on every visit, but a new guild is', async () => {
  const bia = signIn('bia');
  discord.guilds = [guild('1'), guild('2')];
  assert.deepEqual([await listGuilds(bia), await listGuilds(bia), lookups().length], [['1'], ['1'], 1]);
  discord.guilds.push(guild('3'));
  discord.joined = ['3'];
  assert.deepEqual([await listGuilds(bia), lookups().length], [['1', '3'], 2]);
});

test('a failed lookup keeps the known guilds and is tried again', async () => {
  const caio = signIn('caio');
  discord.guilds = [guild('1'), guild('2')];
  discord.down = true;
  assert.deepEqual(await listGuilds(caio), ['1']);
  Object.assign(discord, { down: false, joined: ['2'] });
  assert.deepEqual(await listGuilds(caio), ['1', '2']);
  bot.answer = () => Response.json({ error: { code: 'BOT_NOT_READY' }, ok: false }, { status: 503 });
  assert.equal((await call(caio, guilds.GET)).status, 503);
});

test('without a Discord identity nothing is looked up', async () => {
  db.withoutDiscord = true;
  discord.guilds = [guild('1'), guild('2')];
  assert.deepEqual([await listGuilds(signIn('davi')), lookups()], [['1'], []]);
});
