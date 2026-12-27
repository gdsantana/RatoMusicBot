const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtemp, readFile, readdir, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { appendLog, pruneLogFiles, readLogPage } = require('./log-files.cjs');

const entry = { source: 'bot', level: 'error', stage: 'stream', code: 'STREAM_OPEN_FAILED', message: 'HTTP 403' };

async function directoryFor(t) {
  const directory = await mkdtemp(join(tmpdir(), 'rato-log-files-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test('concurrent producers create daily files and the history paginates without gaps', async (t) => {
  const directory = await directoryFor(t);
  const playRequestId = randomUUID();
  await Promise.all(Array.from({ length: 62 }, (_, index) => appendLog(directory, {
    ...entry,
    source: index % 2 ? 'bot' : 'browser',
    play_request_id: playRequestId,
  })));

  const files = await readdir(directory);
  assert.ok(files.some((name) => /^bot-\d{4}-\d{2}-\d{2}\.jsonl$/.test(name)));
  assert.ok(files.some((name) => /^web-\d{4}-\d{2}-\d{2}\.jsonl$/.test(name)));

  const first = await readLogPage(directory, { requestId: playRequestId });
  const next = await readLogPage(directory, { requestId: playRequestId, before: first.rows.at(-1) });
  assert.equal(first.hasMore, true);
  assert.equal(next.hasMore, false);
  assert.equal(new Set([...first.rows, ...next.rows].map((row) => row.id)).size, 62);
  const web = await readLogPage(directory, { source: 'browser' });
  assert.equal(web.rows.length, 31);
  assert.ok(web.rows.every((row) => row.source === 'browser'));
});

test('retention hides expired rows immediately and trims the oldest UTC day', async (t) => {
  const directory = await directoryFor(t);
  const now = Date.parse('2026-12-03T15:00:00.000Z');
  const expired = { ...entry, id: randomUUID(), created_at: '2026-11-26T14:59:59.999Z' };
  const retained = { ...entry, id: randomUUID(), created_at: '2026-11-26T15:00:00.000Z' };
  const file = join(directory, 'bot-2026-11-26.jsonl');
  await writeFile(file, [JSON.stringify(expired), 'bad row', JSON.stringify(retained), '{"partial":'].join('\n'));
  await writeFile(join(directory, 'web-2026-11-25.jsonl'), 'expired file\n');
  await writeFile(join(directory, 'unrelated.jsonl'), 'unrelated\n');
  // Left behind by a process that ended while trimming a file.
  await writeFile(join(directory, `web-2026-11-25.jsonl.${randomUUID()}.tmp`), 'partial');

  assert.deepEqual((await readLogPage(directory, {}, now)).rows, [retained]);
  await pruneLogFiles(directory, now);
  await pruneLogFiles(directory, now);
  assert.deepEqual((await readdir(directory)).sort(), ['bot-2026-11-26.jsonl', 'unrelated.jsonl']);
  assert.equal(await readFile(file, 'utf8'), JSON.stringify(retained) + '\n');
});
