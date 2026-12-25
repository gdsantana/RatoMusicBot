const test = require('node:test');
const assert = require('node:assert/strict');

// In-memory stand-ins for the session, the database and the bot.
const state = {};
const guild = id => ({ available: true, id, name: `Guild ${id}` });
const membership = id => ({ can_control_player: false, can_read_queue: true, guild_id: id, role: 'viewer' });
const access = confirmed => ({
  ok: true, canViewLogs: false, memberships: new Map(state.memberships.map(id => [id, membership(id)])), supabase: {},
  user: { id: state.user, user_metadata: { provider_id: 'forged' }, ...(confirmed && { discordUserId: state.discordUserId }) },
});
const admin = { from: table => ({
  upsert: rows => {
    state.writes.push({ rows, table });
    if (table === 'guild_memberships') state.memberships.push(...rows.map(row => row.guild_id));
    return Object.assign(Promise.resolve({ error: null }), { select: async () => ({ data: rows, error: null }) });
  },
}) };
const stub = (path, exports) => {
  const filename = require.resolve(path);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
stub('../src/lib/supabase/server.ts', { createSupabaseServerClient: async () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 'token', expires_at: 0 } } }) } }) });
stub('../src/lib/supabase/admin.ts', { createSupabaseAdminClient: () => admin });
// Like the real one: only an answer from Supabase (maxAgeMs 0) has the Discord ID.
stub('../src/lib/auth/access.ts', { getAccess: async (_token, maxAgeMs) => { if (maxAgeMs === 0) state.confirmations++; return access(maxAgeMs === 0); } });
stub('../src/lib/auth/directory.ts', { refreshDirectory: async () => { state.refreshes++; } });
stub('../src/lib/bot-api.ts', { fetchBotApi: async path => {
  if (path === '/guilds') return Response.json({ ok: true, data: { count: state.botGuilds.length, guilds: state.botGuilds } });
  state.lookups.push(path);
  return state.lookupFails ? new Response(null, { status: 503 }) : Response.json({ ok: true, data: { guilds: state.joined.map(guild) } });
} });
const { GET } = require('../src/app/api/bot/guilds/route.ts');
const listGuilds = async () => (await (await GET()).json()).data.guilds.map(({ id }) => id);

let user = 0;
test.beforeEach(() => {
  Object.assign(state, { botGuilds: [guild('1')], confirmations: 0, discordUserId: '42', joined: [], lookupFails: false, lookups: [], memberships: ['1'], refreshes: 0, user: `user-${++user}`, writes: [] });
});

test('nobody is looked up while the user already has every guild of the bot', async () => {
  assert.deepEqual(await listGuilds(), ['1']);
  assert.equal(state.lookups.length, 0);
  assert.equal(state.confirmations, 0);
});

test('a guild joined after login is saved as viewer and its permissions are loaded again', async () => {
  state.botGuilds = [guild('1'), guild('2'), guild('3')];
  state.joined = ['2'];
  assert.deepEqual(await listGuilds(), ['1', '2']);
  // The Discord ID comes from Supabase Auth, never from the metadata that the user can edit.
  assert.deepEqual(state.lookups, ['/users/42/guilds?excludeGuildIds=1']);
  const { rows } = state.writes.find(({ table }) => table === 'guild_memberships');
  assert.deepEqual(rows, [{ ...membership('2'), user_id: state.user }]);
  assert.equal(state.refreshes, 1);
});

test('guilds the user is not in are not looked up again on every visit, but a new guild is', async () => {
  state.botGuilds = [guild('1'), guild('2')];
  assert.deepEqual(await listGuilds(), ['1']);
  assert.deepEqual(await listGuilds(), ['1']);
  assert.equal(state.lookups.length, 1);

  state.botGuilds.push(guild('3'));
  state.joined = ['3'];
  assert.deepEqual(await listGuilds(), ['1', '3']);
  assert.equal(state.lookups.length, 2);
});

test('a failed lookup keeps the known guilds and is tried again', async () => {
  state.botGuilds = [guild('1'), guild('2')];
  state.lookupFails = true;
  assert.deepEqual(await listGuilds(), ['1']);
  state.lookupFails = false;
  state.joined = ['2'];
  assert.deepEqual(await listGuilds(), ['1', '2']);
});

test('without a Discord identity nothing is looked up', async () => {
  state.botGuilds = [guild('1'), guild('2')];
  state.discordUserId = undefined;
  assert.deepEqual(await listGuilds(), ['1']);
  assert.equal(state.lookups.length, 0);
});
