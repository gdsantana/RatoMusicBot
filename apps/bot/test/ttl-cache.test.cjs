const assert = require('node:assert/strict');
const test = require('node:test');
const { TtlCache } = require('../../web/src/lib/ttl-cache.ts');

const deferred = () => Promise.withResolvers();

test('leituras simultâneas compartilham uma carga e o valor expira pelo TTL', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const cache = new TtlCache({ maxEntries: 2, ttlMs: 100 });
  let loads = 0;
  const load = async () => ++loads;
  assert.deepEqual(await Promise.all([cache.get('a', load), cache.get('a', load)]), [1, 1]);
  t.mock.timers.tick(99);
  assert.equal(await cache.get('a', load), 1);
  assert.equal(await cache.get('a', load, 50), 2, 'maxAgeMs exige um valor mais novo');
  t.mock.timers.tick(100);
  assert.equal(await cache.get('a', load), 3);
});

test('valor antigo é servido durante a atualização, e uma negação o remove', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const cache = new TtlCache({ maxEntries: 2, refreshAfterMs: 50, shouldStore: (value) => value.ok, ttlMs: 100 });
  await cache.get('a', async () => ({ ok: true }));
  t.mock.timers.tick(60);
  assert.equal((await cache.get('a', async () => { throw new Error('offline'); })).ok, true);
  await new Promise(setImmediate);
  assert.equal((await cache.get('a', async () => ({ ok: false }))).ok, true);
  await new Promise(setImmediate);
  let reloaded = false;
  await cache.get('a', async () => { reloaded = true; return { ok: false }; });
  assert.equal(reloaded, true);
});

test('carga iniciada antes de uma invalidação não é armazenada', async () => {
  const cache = new TtlCache({ maxEntries: 2, ttlMs: 1000 });
  const old = deferred();
  const reading = cache.get('a', () => old.promise);
  cache.clear();
  assert.equal(await cache.get('a', async () => 'new'), 'new');
  old.resolve('old');
  assert.equal(await reading, 'old');
  assert.equal(await cache.get('a', async () => 'unused'), 'new');
});

test('falhas não são armazenadas e o limite descarta a entrada mais antiga', async () => {
  const cache = new TtlCache({ maxEntries: 1, ttlMs: 1000 });
  await assert.rejects(cache.get('a', async () => { throw new Error('offline'); }));
  assert.equal(await cache.get('a', async () => 1), 1);
  await cache.get('b', async () => 2);
  assert.equal(await cache.get('a', async () => 3), 3);
});

test('deleteWhere remove só as chaves escolhidas e descarta a carga em andamento delas', async () => {
  const cache = new TtlCache({ maxEntries: 5, ttlMs: 1000 });
  cache.set('a:1', 'velho');
  cache.set('b:1', 'mantido');
  const slow = deferred();
  const running = cache.get('a:2', () => slow.promise);
  cache.deleteWhere((key) => key.startsWith('a:'));
  slow.resolve('velho');
  await running;
  assert.deepEqual(['a:1', 'a:2', 'b:1'].map((key) => cache.has(key)), [false, false, true]);
});

test('set prevalece sobre uma carga que já estava em andamento', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const cache = new TtlCache({ maxEntries: 5, ttlMs: 100 });
  const slow = deferred();
  const running = cache.get('a', () => slow.promise);
  cache.set('a', 'novo');
  slow.resolve('velho');
  await running;
  assert.equal(await cache.get('a', async () => 'outro'), 'novo');
  t.mock.timers.tick(100);
  assert.equal(cache.has('a'), false);
});
