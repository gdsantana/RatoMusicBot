// Runs the real routes, session checks and Supabase client. Only the network is replaced:
// `supabase.test` (Auth and PostgREST over tables in memory), `bot.test`, Discord and YouTube.
const assert = require('node:assert/strict');
const { generateKeyPairSync, randomUUID, sign } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const logDirectory = mkdtempSync(join(tmpdir(), 'rato-web-test-'));
process.on('exit', () => rmSync(logDirectory, { force: true, recursive: true }));
const SECRET = 'server-secret';
const BOT_TOKEN = 'bot-token';
for (const name of ['LOG_OPERATOR_USER_IDS', 'NEXT_PUBLIC_SITE_URL', 'RATO_SUPABASE_PUBLISHABLE_KEY', 'RATO_SUPABASE_URL', 'SUPABASE_JWT_SECRET']) delete process.env[name];
Object.assign(process.env, {
  BOT_API_TOKEN: BOT_TOKEN, BOT_INTERNAL_API_URL: 'http://bot.test', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'publishable', NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
  OPERATIONAL_LOG_DIR: logDirectory, RATO_SITE_URL: 'https://rato.test', SUPABASE_SECRET_KEY: SECRET,
});

const stub = (path, exports) => {
  const filename = require.resolve(path);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
// The real one reads the .env of the developer.
stub('../src/lib/load-root-env.server.ts', { loadRootEnv() {} });
// What Next.js provides to a request: its cookies, and tasks that run after the response.
let cookies = new Map();
const afterTasks = [];
stub('next/headers', { cookies: async () => ({ getAll: () => [...cookies].map(([name, value]) => ({ name, value })), set: (name, value) => { if (value) cookies.set(name, value); else cookies.delete(name); } }) });
stub('next/server', { ...require('next/server'), after: task => { afterTasks.push(Promise.resolve().then(task)); } });
const settleAfter = async () => { while (afterTasks.length) await afterTasks.shift(); };

const newKey = kid => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { jwk: { ...publicKey.export({ format: 'jwk' }), alg: 'ES256', key_ops: ['verify'], kid, use: 'sig' }, kid, privateKey };
};
const key = newKey('current');
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const es256 = ({ kid, privateKey }) => ({ header: { alg: 'ES256', kid, typ: 'JWT' }, sign: data => sign('sha256', Buffer.from(data), { dsaEncoding: 'ieee-p1363', key: privateKey }) });
const makeToken = (claims = {}, signer = es256(key)) => {
  const payload = { aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated', session_id: randomUUID(), sub: people.ana, ...claims };
  const data = `${encode(signer.header)}.${encode(payload)}`;
  return `${data}.${signer.sign(data).toString('base64url')}`;
};

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const people = Object.fromEntries(['ana', 'bia', 'caio', 'davi', 'eva'].map((name, index) => [name, uuid(index + 1)]));

/** What Supabase has. A token is a valid session only while it is in `sessions`. */
const db = {};
const membership = (user, guild, changes) => ({ can_control_player: false, can_read_queue: true, guild_id: guild, role: 'viewer', user_id: people[user] ?? user, ...changes });
const resetDatabase = () => Object.assign(db, {
  authDown: false, down: new Set(), hold: undefined, keys: [key.jwk], maxRows: 1000, sessionChecks: 0, sessions: new Map(),
  tables: { command_audit_logs: [], discord_guilds: [], guild_memberships: [], platform_allowed_users: [], playlist_collaborators: [], playlist_items: [], playlists: [] },
  withoutDiscord: false, writes: [],
});
const primaryKeys = { discord_guilds: ['guild_id'], guild_memberships: ['user_id', 'guild_id'], playlist_collaborators: ['playlist_id', 'user_id'] };

/** Reads of a user follow the policies in supabase/migrations. Writes do not, so only the routes can refuse them. */
function visibleRows(table, user) {
  const rows = db.tables[table];
  if (!user) return rows;
  if (table === 'playlists') return rows.filter(row => row.owner_id === user || db.tables.playlist_collaborators.some(entry => entry.playlist_id === row.id && entry.user_id === user));
  if (table === 'playlist_items') return rows.filter(row => visibleRows('playlists', user).some(({ id }) => id === row.playlist_id));
  return rows.filter(row => row.user_id === user);
}

function answerAuth(path, bearer, grant) {
  if (path === '/.well-known/jwks.json') return Response.json({ keys: db.keys });
  if (path.startsWith('/logout')) { db.sessions.delete(bearer); return new Response(null, { status: 204 }); }
  if (path === '/token' && grant === 'refresh_token') return db.renewed ? Response.json(db.renewed) : Response.json({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }, { status: 400 });
  if (path === '/token') return db.exchange ? Response.json(db.exchange) : Response.json({ code: 'bad_code_verifier', message: 'Invalid code' }, { status: 400 });
  assert.equal(path, '/user');
  if (db.authDown) return Response.json({ message: 'down' }, { status: 500 });
  const id = db.sessions.get(bearer);
  return id ? Response.json(authUser(id)) : Response.json({ code: 'session_not_found', message: 'Session not found' }, { status: 403 });
}
const authUser = id => ({ email: `${id}@test`, id, identities: db.withoutDiscord ? [] : [{ id: `9${id.slice(-3)}`, provider: 'discord' }], user_metadata: { provider_id: 'forged' } });

/** The part of PostgREST that the app uses. */
function answerRest(table, { body, headers, method, params }, bearer) {
  assert.ok(table in db.tables, `Unexpected table ${table}`);
  if (db.down.has(table)) return Response.json({ message: 'down' }, { status: 500 });
  const user = bearer === SECRET ? null : JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url')).sub;
  const prefer = headers.get('prefer') ?? '';
  const filters = [...params].filter(([name]) => !['columns', 'limit', 'offset', 'on_conflict', 'order', 'select'].includes(name));
  const test = (row, [name, filter]) => filter.startsWith('eq.') ? String(row[name]) === filter.slice(3) : row[name].toLowerCase().includes(filter.match(/^ilike\.%(.*)%$/)[1].toLowerCase());
  const matches = rows => rows.filter(row => filters.filter(([name]) => !name.includes('.')).every(filter => test(row, filter)));
  let rows;

  if (method === 'GET') rows = matches(visibleRows(table, user));
  else {
    db.writes.push({ body, method, table, user });
    if (method === 'POST') {
      const keys = primaryKeys[table];
      rows = [body].flat().flatMap(row => {
        const saved = db.tables[table].find(other => keys?.every(name => other[name] === row[name]));
        if (saved) return prefer.includes('ignore-duplicates') ? [] : [Object.assign(saved, row)];
        const now = new Date().toISOString();
        const created = { ...(!keys && { id: randomUUID() }), created_at: now, updated_at: now, ...(table === 'playlists' && { items_count: 0 }), ...row };
        db.tables[table].push(created);
        return [created];
      });
    } else {
      rows = matches(db.tables[table]);
      if (method === 'PATCH') rows.forEach(row => Object.assign(row, body));
      else db.tables[table] = db.tables[table].filter(row => !rows.includes(row));
    }
    if (!prefer.includes('return=representation')) return new Response(null, { status: 204 });
  }

  const total = rows.length;
  for (const order of (params.get('order') ?? '').split(',').filter(Boolean).reverse()) {
    const [name, direction] = order.split('.');
    rows = [...rows].sort((a, b) => (a[name] > b[name] ? 1 : a[name] < b[name] ? -1 : 0) * (direction === 'desc' ? -1 : 1));
  }
  const offset = Number(params.get('offset') ?? 0);
  rows = rows.slice(offset, offset + Math.min(Number(params.get('limit') ?? Infinity), db.maxRows));
  const select = params.get('select') ?? '*';
  const columns = select.replace(/,?\w+\([^)]*\)/g, '').split(',').filter(Boolean);
  rows = rows.map(row => ({
    ...(columns[0] === '*' ? row : Object.fromEntries(columns.map(name => [name, row[name] ?? null]))),
    ...(select.includes('playlist_collaborators(') && {
      playlist_collaborators: visibleRows('playlist_collaborators', user).filter(entry => entry.playlist_id === row.id && filters.filter(([name]) => name.includes('.')).every(([name, filter]) => test(entry, [name.split('.')[1], filter]))),
    }),
  }));
  if (headers.get('accept')?.includes('pgrst.object')) {
    return rows.length === 1 ? Response.json(rows[0]) : Response.json({ code: 'PGRST116', details: `The result contains ${rows.length} rows`, message: 'Not a single row' }, { status: 406 });
  }
  return Response.json(rows, { headers: { 'content-range': `0-${rows.length}/${total}` } });
}

/** Every request to the bot. `bot.answer` decides the response. */
const bot = { answer: () => Response.json({ ok: true }), requests: [] };
/** Other hosts that a test expects, by hostname. */
const hosts = {};
const network = async (input, init) => {
  const request = input instanceof Request ? input : { headers: init?.headers, method: init?.method ?? 'GET', url: String(input) };
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  const bearer = headers.get('authorization')?.replace('Bearer ', '');

  if (url.host === 'supabase.test') {
    if (url.pathname.startsWith('/auth/v1')) {
      if (url.pathname === '/auth/v1/user') { db.sessionChecks++; await db.hold; }
      return answerAuth(url.pathname.replace('/auth/v1', ''), bearer, url.searchParams.get('grant_type'));
    }
    return answerRest(url.pathname.replace('/rest/v1/', ''), { body: init?.body && JSON.parse(init.body), headers, method: request.method, params: url.searchParams }, bearer);
  }
  if (url.host === 'bot.test') {
    const call = { body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body, headers, method: request.method, path: url.pathname + url.search, signal: init?.signal };
    bot.requests.push(call);
    return bot.answer(call);
  }
  assert.ok(hosts[url.hostname], `Unexpected request to ${url}`);
  return hosts[url.hostname]({ headers, url });
};
globalThis.fetch = network;

const { refreshDirectory } = require('../src/lib/auth/directory.ts');

const cookieName = 'sb-supabase-auth-token';
const makeSession = (user, claims) => {
  const access_token = makeToken({ sub: people[user], ...claims });
  db.sessions.set(access_token, people[user]);
  return { access_token, expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, refresh_token: 'refresh', token_type: 'bearer', user: authUser(people[user]) };
};
const sessionCookie = session => `base64-${encode(session)}`;
/** The browser of someone who logged in. Its cookies are sent with each `call`. */
function signIn(user) {
  const session = makeSession(user);
  return { cookies: new Map([[cookieName, sessionCookie(session)]]), session };
}
const signedOut = () => ({ cookies: new Map() });

/** Calls a handler like Next.js does. `params` come from the path of the route. */
async function call(browser, handler, { body, headers, params = {}, raw, signal, url = 'https://rato.test/' } = {}) {
  cookies = browser.cookies;
  const { NextRequest } = require('next/server');
  const response = await handler(new NextRequest(url, { headers, method: handler.name, signal, ...(body !== undefined && { body: raw ? body : JSON.stringify(body), duplex: 'half' }) }), { params: Promise.resolve(params) });
  if (response.headers.get('content-type')?.includes('application/json')) {
    const json = await response.json();
    await settleAfter();
    return { body: json, code: json.error?.code, data: json.data, headers: response.headers, status: response.status };
  }
  return { headers: response.headers, response, status: response.status };
}

/** Empties the database and the memory of the server. */
async function reset({ allowed = ['ana', 'bia', 'caio', 'davi'], memberships = [] } = {}) {
  resetDatabase();
  db.exchange = db.renewed = undefined;
  db.tables.platform_allowed_users = allowed.map(name => ({ can_view_logs: false, user_id: people[name] }));
  db.tables.guild_memberships = memberships;
  bot.requests.length = 0;
  bot.answer = () => Response.json({ ok: true });
  for (const name of Object.keys(hosts)) delete hosts[name];
  globalThis.__ratoAccessCache?.clear();
  globalThis.__ratoPlaylists?.library.clear();
  globalThis.__ratoPlaylists?.items.clear();
  delete globalThis.__ratoDirectory;
  await refreshDirectory();
  assert.ok(globalThis.__ratoDirectory);
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(setImmediate); };

module.exports = { BOT_TOKEN, bot, call, cookieName, db, es256, hosts, key, logDirectory, makeSession, makeToken, membership, newKey, people, reset, sessionCookie, settle, settleAfter, signIn, signedOut, uuid };
