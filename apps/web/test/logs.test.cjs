const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { rmSync, writeFileSync } = require('node:fs');
const { appendLog } = require('@rato-music/log-files');
const { call, db, logDirectory, people, reset, signIn, signedOut } = require('./support.cjs');

const logs = require('../src/app/api/logs/route.ts');
const events = require('../src/app/api/logs/events/route.ts');

const entry = { code: 'STREAM_OPEN_FAILED', level: 'error', message: 'HTTP 403', source: 'bot', stage: 'stream' };
const read = (browser, query = {}) => call(browser, logs.GET, { url: `https://rato.test/api/logs?${new URLSearchParams(query)}` });
const codes = ({ body }) => body.rows.map(({ code }) => code);
test.beforeEach(async () => {
  rmSync(logDirectory, { force: true, recursive: true });
  await reset({ allowed: ['ana', 'bia'] });
  db.tables.platform_allowed_users.find(({ user_id }) => user_id === people.ana).can_view_logs = true;
  delete globalThis.__ratoDirectory;
});

test('only operators read the logs, as a page or live', async () => {
  for (const [browser, status] of [[signIn('ana'), 200], [signIn('bia'), 403], [signIn('eva'), 403], [signedOut(), 401]]) {
    assert.equal((await read(browser)).status, status);
    const live = await call(browser, events.GET);
    await live.response?.body?.cancel();
    assert.equal(live.status, status);
  }
});

test('an operator finds a failure by its filters and goes through older pages', async () => {
  const ana = signIn('ana');
  assert.deepEqual(codes(await read(ana)), []);
  const requestId = randomUUID();
  await appendLog(logDirectory, { ...entry, play_request_id: requestId });
  await appendLog(logDirectory, { ...entry, code: 'STARTED', level: 'info', source: 'browser' });
  assert.deepEqual(codes(await read(ana, { level: 'error' })), ['STREAM_OPEN_FAILED']);
  assert.deepEqual(codes(await read(ana, { source: 'browser' })), ['STARTED']);
  assert.deepEqual(codes(await read(ana, { requestId: requestId.toUpperCase() })), ['STREAM_OPEN_FAILED']);
  assert.deepEqual(codes(await read(ana, { since: new Date(Date.now() + 60_000).toISOString() })), []);

  for (let i = 0; i < 60; i++) await appendLog(logDirectory, entry);
  const first = await read(ana);
  const last = first.body.rows.at(-1);
  const second = await read(ana, { beforeId: last.id, beforeTime: last.created_at });
  assert.deepEqual([first.body.rows.length, first.body.hasMore, second.body.rows.length, second.body.hasMore], [50, true, 12, false]);
  assert.equal(new Set([...first.body.rows, ...second.body.rows].map(({ id }) => id)).size, 62);
  assert.equal(first.headers.get('cache-control'), 'private, no-store');
});

test('an invalid filter is refused instead of ignored', async () => {
  const ana = signIn('ana');
  const now = new Date().toISOString();
  for (const query of [{ level: 'debug' }, { source: 'web' }, { requestId: '1' }, { since: 'yesterday' }, { beforeTime: now }, { beforeId: randomUUID() }, { beforeId: '1', beforeTime: now }]) {
    assert.deepEqual([(await read(ana, query)).status, (await read(ana, query)).code], [400, 'INVALID_LOG_QUERY'], JSON.stringify(query));
  }
});

test('logs that cannot be read are an error, not an empty page', async () => {
  const ana = signIn('ana');
  writeFileSync(logDirectory, 'not a folder');
  assert.deepEqual([(await read(ana)).code, (await call(ana, events.GET)).code], ['LOG_STORAGE_UNAVAILABLE', 'LOG_STORAGE_UNAVAILABLE']);
});

test('a new record reaches the open logs page, which reconnects every minute', async t => {
  const { response } = await call(signIn('ana'), events.GET);
  const reader = response.body.getReader();
  const next = async () => Buffer.from((await reader.read()).value).toString();
  assert.equal(await next(), ': connected\n\n');
  await appendLog(logDirectory, entry);
  assert.match(await next(), /^event: changed\n/);
  await reader.cancel();

  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const again = (await call(signIn('ana'), events.GET)).response.body.getReader();
  await again.read();
  t.mock.timers.tick(15_000);
  assert.equal(Buffer.from((await again.read()).value).toString(), ': heartbeat\n\n');
  // Then the permission of the operator is checked again.
  t.mock.timers.tick(45_000);
  while (!(await again.read()).done);

  const controller = new AbortController();
  const closed = (await call(signIn('ana'), events.GET, { signal: controller.signal })).response.body.getReader();
  await closed.read();
  controller.abort();
  assert.equal((await closed.read()).done, true);
});
