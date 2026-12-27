const test = require('node:test');
const assert = require('node:assert/strict');
const { NextRequest } = require('next/server');
const { bot, call, cookieName, db, hosts, makeSession, membership, people, reset, sessionCookie, signIn, signedOut } = require('./support.cjs');

const { config, middleware } = require('../src/middleware.ts');
const login = require('../src/app/auth/login/route.ts');
const callback = require('../src/app/auth/callback/route.ts');
const logout = require('../src/app/auth/logout/route.ts');
const guilds = require('../src/app/api/bot/guilds/route.ts');

test.beforeEach(async t => {
  t.mock.method(console, 'info', () => {});
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});
  await reset({ allowed: ['ana'], memberships: [membership('ana', '1')] });
});
/** Opens a page and returns where the browser ends: the page itself, or a redirect. */
const open = async (path, browser = signedOut()) => {
  const cookie = [...browser.cookies].map(pair => pair.join('=')).join('; ');
  const response = await middleware(new NextRequest(`https://rato.test${path}`, { headers: { cookie } }));
  return response.headers.get('location')?.replace('https://rato.test', '') ?? path;
};
const verifier = [`${cookieName}-code-verifier`, `base64-${Buffer.from('"verifier"').toString('base64url')}`];
const returnFromDiscord = (query, browser = { cookies: new Map([verifier]) }) => call(browser, callback.GET, { url: `https://rato.test/auth/callback?${query}` });
const location = ({ headers }) => headers.get('location');

test('the dashboard asks for a login, and remembers the page and the language', async () => {
  assert.equal(await open('/dashboard'), '/login?next=%2Fdashboard');
  assert.equal(await open('/pt/dashboard/logs?level=error'), '/pt/login?next=%2Fdashboard%2Flogs%3Flevel%3Derror');
  for (const path of ['/', '/pt', '/login', '/es/docs']) assert.equal(await open(path), path);
  // Pages are matched by the middleware. The API checks the session by itself.
  const matcher = new RegExp(`^${config.matcher[0]}$`);
  assert.deepEqual(['/dashboard', '/pt/dashboard/logs', '/api/playlists', '/auth/login', '/logo.png'].map(path => matcher.test(path)), [true, true, false, false, false]);
});

test('the dashboard opens only for people with access to the platform', async () => {
  assert.equal(await open('/dashboard', signIn('ana')), '/dashboard');
  assert.equal(await open('/es/dashboard', signIn('ana')), '/es/dashboard');
  assert.equal(await open('/pt/dashboard', signIn('bia')), '/pt/access-denied');
  const forged = { cookies: new Map([[cookieName, sessionCookie({ ...makeSession('ana'), access_token: 'forged.token.here' })]]) };
  assert.equal(await open('/dashboard', forged), '/login?next=%2Fdashboard');
  db.authDown = true;
  delete globalThis.__ratoDirectory;
  assert.equal(await open('/dashboard', signIn('ana')), '/login?next=%2Fdashboard', 'nobody enters while the session cannot be checked');
});

test('an expired session is renewed on the way to the page, or asks for a new login', async () => {
  const past = Math.floor(Date.now() / 1000) - 60;
  const expired = { ...makeSession('ana', { exp: past }), expires_at: past };
  const visit = () => middleware(new NextRequest('https://rato.test/dashboard', { headers: { cookie: `${cookieName}=${sessionCookie(expired)}` } }));
  assert.match((await visit()).headers.get('location'), /\/login\?next=/);

  db.renewed = makeSession('ana');
  const response = await visit();
  assert.equal(response.headers.get('location'), null);
  const renewed = response.cookies.get(cookieName).value;
  assert.equal(await open('/dashboard', { cookies: new Map([[cookieName, renewed]]) }), '/dashboard');
  assert.equal(JSON.parse(Buffer.from(renewed.replace('base64-', ''), 'base64url')).access_token, db.renewed.access_token);
});

test('login goes to Discord and comes back to the requested page, never to another site', async () => {
  const start = async fields => {
    const { status, headers } = await call({ cookies: new Map() }, login.POST, { body: new URLSearchParams(fields), raw: true });
    assert.equal(status, 303);
    return new URL(headers.get('location'));
  };
  const url = await start({ locale: 'pt', next: '/dashboard/logs' });
  assert.deepEqual([url.host, url.pathname, url.searchParams.get('provider')], ['supabase.test', '/auth/v1/authorize', 'discord']);
  assert.equal(url.searchParams.get('redirect_to'), 'https://rato.test/auth/callback?locale=pt&next=%2Fdashboard%2Flogs');
  for (const next of ['https://evil.test', '//evil.test', 'javascript:alert(1)', '']) {
    assert.match((await start({ locale: 'xx', next })).searchParams.get('redirect_to'), /\?locale=en&next=%2Fdashboard$/, next);
    db.exchange = makeSession('ana');
    assert.equal(location(await returnFromDiscord(new URLSearchParams({ code: 'code', next }))), 'https://rato.test/dashboard', next);
  }
});

test('the first login adds the guilds shared with the bot, without changing roles already given', async () => {
  const guild = (id, changes) => ({ available: true, icon: null, iconUrl: null, id, name: `Guild ${id}`, ...changes });
  db.tables.guild_memberships = [membership('ana', '1', { can_control_player: true, role: 'dj' })];
  bot.answer = ({ path }) => Response.json({ data: { guilds: path === '/guilds' ? [guild('1'), guild('2'), guild('3')] : [] }, ok: true });
  hosts['discord.com'] = ({ headers }) => { assert.equal(headers.get('authorization'), 'Bearer discord-token'); return Response.json([guild('1'), guild('2'), guild('9'), { id: 3 }]); };
  db.exchange = { ...makeSession('ana'), provider_token: 'discord-token' };
  const browser = { cookies: new Map([verifier]) };
  assert.equal(location(await returnFromDiscord('code=code&locale=pt&next=/dashboard', browser)), 'https://rato.test/pt/dashboard');
  assert.deepEqual(db.tables.guild_memberships.map(row => [row.guild_id, row.role, row.can_control_player]), [['1', 'dj', true], ['2', 'viewer', false]]);
  assert.equal(await open('/dashboard', browser), '/dashboard');
  assert.deepEqual((await call(browser, guilds.GET)).data.guilds.map(({ id }) => id), ['1', '2']);
});

test('a login still works when Discord fails, and someone without access gets no guilds', async () => {
  hosts['discord.com'] = () => new Response(null, { status: 429 });
  db.exchange = { ...makeSession('ana'), provider_token: 'discord-token' };
  assert.equal(location(await returnFromDiscord('code=code')), 'https://rato.test/dashboard');
  hosts['discord.com'] = () => Response.json([{ icon: null, id: '1', name: 'Guild 1' }]);
  bot.answer = () => Response.json({ data: { guilds: [{ available: true, id: '1', name: 'Guild 1' }] }, ok: true });
  db.exchange = { ...makeSession('bia'), provider_token: 'discord-token' };
  await returnFromDiscord('code=code');
  assert.deepEqual(db.tables.guild_memberships.map(({ user_id }) => user_id), [people.ana]);
});

test('a login that was refused goes back to the login page with an error', async () => {
  const broken = await call(signedOut(), login.POST, { body: 'not a form', headers: { 'content-type': 'text/plain' }, raw: true });
  assert.deepEqual([broken.status, location(broken).startsWith('https://rato.test/login?error=')], [303, true]);
  for (const query of ['error=access_denied&locale=es', 'code=invalid&locale=es']) {
    assert.match(location(await returnFromDiscord(query)), /^https:\/\/rato\.test\/es\/login\?error=/, query);
  }
});

test('after a logout the session does not open anything, even with a copy of its cookie', async () => {
  const browser = signIn('ana');
  const copy = { cookies: new Map(browser.cookies) };
  bot.answer = () => Response.json({ data: { guilds: [] }, ok: true });
  assert.equal((await call(browser, guilds.GET)).status, 200);
  const left = await call(browser, logout.POST, { url: 'https://rato.test/auth/logout?locale=pt' });
  assert.deepEqual([left.status, location(left)], [303, 'https://rato.test/pt/login']);
  assert.equal(browser.cookies.size, 0);
  assert.equal(await open('/dashboard', copy), '/login?next=%2Fdashboard');
  assert.equal((await call(copy, guilds.GET)).status, 401);
});
