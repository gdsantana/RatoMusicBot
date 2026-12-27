const test = require('node:test');
const assert = require('node:assert/strict');
const { clearCached, loadPlaylistData, prefetchPlaylistData, readCached } = require('../src/lib/playlists/client.ts');
const { fetchJson } = require('../src/lib/fetch-json.ts');

// What the pages use in the browser. `answers` are the responses of the server, in order.
let answers;
let requests;
test.beforeEach(t => {
  clearCached();
  answers = [];
  requests = 0;
  t.mock.method(globalThis, 'fetch', async () => { requests++; return answers.shift()(); });
});
const data = value => () => Response.json({ data: value, ok: true });

test('a playlist opens from memory for a short time, and a change discards what was loaded before it', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  answers = [data('old')];
  assert.deepEqual(await Promise.all([loadPlaylistData('/a'), loadPlaylistData('/a')]), ['old', 'old']);
  prefetchPlaylistData('/a');
  assert.deepEqual([requests, readCached('/a').data, readCached('/a').fresh], [1, 'old', true]);
  t.mock.timers.tick(10_000);
  assert.equal(readCached('/a').fresh, false);

  let answer;
  answers = [() => new Promise(resolve => { answer = resolve; }), data('new')];
  const reading = loadPlaylistData('/a');
  clearCached();
  assert.equal(await loadPlaylistData('/a'), 'new');
  answer(data('old')());
  await reading;
  assert.equal(readCached('/a').data, 'new', 'an answer from before the change was kept');
});

test('a refusal shows the message of the server and is not kept', async () => {
  const refuse = body => () => Response.json({ ok: false, ...body }, { status: 409 });
  answers = [refuse({ error: { code: 'FORBIDDEN', message: 'No access' } }), refuse({ error: { code: 'FORBIDDEN' } }), () => new Response('<html>', { status: 502 })];
  for (const message of ['No access', 'FORBIDDEN', 'Playlist API returned HTTP 502']) await assert.rejects(loadPlaylistData('/a'), { message });
  assert.equal(readCached('/a'), null);

  answers = [refuse({ error: { code: 'EFFECT_LIMIT' }, message: 'Limite atingido' }), () => Response.json({ ok: false }), () => new Response('<html>', { status: 502 }), data(1)];
  await assert.rejects(fetchJson('/b'), { code: 'EFFECT_LIMIT', message: 'Limite atingido', status: 409 });
  await assert.rejects(fetchJson('/b'), { code: null, status: 200 });
  await assert.rejects(fetchJson('/b'), { message: 'Bot API returned HTTP 502' });
  assert.deepEqual(await fetchJson('/b'), { data: 1, ok: true });
});
