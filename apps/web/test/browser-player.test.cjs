const test = require('node:test');
const assert = require('node:assert/strict');
const { BOT_TOKEN, bot, call, logDirectory, reset, settleAfter, signIn, signedOut } = require('./support.cjs');
const { readLogPage } = require('@rato-music/log-files');

const session = require('../src/app/api/bot/browser/[sessionId]/[command]/route.ts');
const stream = require('../src/app/api/bot/browser/[sessionId]/stream/[videoId]/route.ts');
const telemetry = require('../src/app/api/logs/browser/route.ts');

const sessionId = 'session-0001';
const videoId = 'aaaaaaaaaaa';
const uuidPattern = /^[0-9a-f-]{36}$/;
const send = (browser, command, body = {}, params) => call(browser, session.POST, { body, params: { command, sessionId, ...params } });
const listen = (browser, { params, ...options } = {}) => call(browser, stream.GET, { ...options, params: { sessionId, videoId, ...params } });
const report = (browser, body) => call(browser, telemetry.POST, { body });
/** Codes recorded for one play, which is how an operator follows it in the logs page. */
const logged = async requestId => { await settleAfter(); return (await readLogPage(logDirectory, { requestId })).rows.map(({ code, source }) => [source, code]); };
const audio = (body = 'audio', init = {}) => new Response(body, { ...init, headers: { 'content-type': 'audio/webm', 'x-internal': 'secret', ...init.headers } });

test.beforeEach(async t => {
  t.mock.method(console, 'warn', () => {});
  await reset({ allowed: ['ana', 'bia', 'caio'] });
});

test('a listener controls their own session in the browser', async () => {
  const ana = signIn('ana');
  for (const command of ['loop', 'play', 'queue-move', 'queue-play-now', 'queue-remove', 'skip', 'stop']) {
    assert.equal((await send(ana, command, { value: command })).status, 200, command);
    const { body, headers, method, path } = bot.requests.at(-1);
    assert.deepEqual([method, path, body, headers.get('authorization')], ['POST', `/browser/${sessionId}/${command}`, { value: command }, `Bearer ${BOT_TOKEN}`]);
  }
  assert.equal((await call(ana, session.GET, { params: { command: 'queue', sessionId } })).status, 200);
  assert.equal(bot.requests.at(-1).path, `/browser/${sessionId}/queue`);
});

test('the player is refused without access, for unknown commands and for invalid ids', async () => {
  for (const [browser, status] of [[signedOut(), 401], [signIn('eva'), 403]]) {
    assert.equal((await send(browser, 'play')).status, status);
    assert.equal((await call(browser, session.GET, { params: { command: 'queue', sessionId } })).status, status);
    assert.equal((await listen(browser)).status, status);
    assert.equal((await report(browser, {})).status, status);
  }
  const ana = signIn('ana');
  assert.equal((await send(ana, 'shutdown')).code, 'COMMAND_NOT_FOUND');
  assert.equal((await call(ana, session.GET, { params: { command: 'play', sessionId } })).code, 'COMMAND_NOT_FOUND');
  for (const id of ['short', '../../guilds', 'x'.repeat(81)]) {
    assert.equal((await send(ana, 'play', {}, { sessionId: id })).code, 'INVALID_BROWSER_SESSION', id);
    assert.equal((await listen(ana, { params: { sessionId: id } })).code, 'INVALID_BROWSER_STREAM', id);
  }
  assert.equal((await listen(ana, { params: { videoId: '../queue' } })).status, 400);
  assert.equal(bot.requests.length, 0);
});

test('the audio is delivered with its range and without internal headers', async () => {
  const ana = signIn('ana');
  bot.answer = () => audio('udio', { headers: { 'accept-ranges': 'bytes', 'content-length': '4', 'content-range': 'bytes 1-4/5' }, status: 206 });
  const part = await listen(ana, { headers: { cookie: 'private', range: 'bytes=1-' } });
  assert.deepEqual([part.status, part.headers.get('content-range'), part.headers.get('cache-control'), part.headers.get('x-internal')], [206, 'bytes 1-4/5', 'no-store', null]);
  assert.equal(await part.response.text(), 'udio');
  const [{ headers, path }] = bot.requests;
  assert.deepEqual([path, headers.get('range'), headers.get('cookie')], [`/browser/${sessionId}/stream/${videoId}`, 'bytes=1-', null]);

  bot.answer = () => new Response(null, { headers: { 'content-range': 'bytes */5' }, status: 416 });
  const beyond = await listen(ana, { headers: { range: 'bytes=9-' } });
  assert.deepEqual([beyond.status, beyond.headers.get('content-range')], [416, 'bytes */5']);
});

test('one play can be followed from the click to an error in the browser', async () => {
  const ana = signIn('ana');
  bot.answer = () => Response.json({ data: { song: { title: 'A' } }, ok: true });
  const { data } = await send(ana, 'play', { link: 'A' });
  const { playRequestId, proof } = data.telemetry;
  assert.match(playRequestId, uuidPattern);
  assert.equal(data.song.title, 'A');
  assert.equal(bot.requests[0].headers.get('x-play-request-id'), playRequestId);

  const url = `https://rato.test/?play=${playRequestId}`;
  const failures = [
    [() => { throw new TypeError('fetch failed'); }, 'BOT_STREAM_UNAVAILABLE'],
    [() => new Response('<html>', { headers: { 'content-type': 'text/html' } }), 'BOT_STREAM_INVALID_RESPONSE'],
  ];
  for (const [answer] of failures) {
    bot.answer = answer;
    assert.equal((await listen(ana, { url })).status, 502);
  }
  bot.answer = () => Response.json({ error: { code: 'STREAM_LIMIT' }, ok: false }, { status: 429 });
  const refused = await listen(ana, { url });
  assert.deepEqual([refused.status, refused.code], [429, 'STREAM_LIMIT']);
  assert.equal((await report(ana, { code: 'MEDIA_DECODE_ERROR', playRequestId, proof })).status, 204);
  assert.deepEqual((await logged(playRequestId)).sort(), [['browser', 'MEDIA_DECODE_ERROR'], ...failures.map(([, code]) => ['web_server', code])].sort());
});

test('audio that breaks in the middle is recorded, but a listener who leaves is not', async () => {
  const ana = signIn('ana');
  const start = async () => {
    let source;
    const { data } = await send(ana, 'play');
    const { playRequestId } = data.telemetry;
    bot.answer = () => audio(new ReadableStream({ start(controller) { source = controller; controller.enqueue(Buffer.from('a')); } }));
    const { response } = await listen(ana, { url: `https://rato.test/?play=${playRequestId}` });
    bot.answer = () => Response.json({ ok: true });
    const reader = response.body.getReader();
    await reader.read();
    return { playRequestId, reader, source };
  };
  const broken = await start();
  broken.source.error(new Error('connection lost'));
  await assert.rejects(broken.reader.read());
  assert.deepEqual(await logged(broken.playRequestId), [['web_server', 'BOT_STREAM_INTERRUPTED']]);

  const left = await start();
  await left.reader.cancel();
  assert.deepEqual(await logged(left.playRequestId), []);
  const complete = await start();
  complete.source.close();
  assert.equal((await complete.reader.read()).done, true);
  assert.deepEqual(await logged(complete.playRequestId), []);
});

test('a play that the bot could not answer is an error and is recorded', async () => {
  const ana = signIn('ana');
  for (const [answer, code] of [[() => { throw new TypeError('fetch failed'); }, 'BOT_API_UNAVAILABLE'], [() => Response.json({ ok: true }, { status: 500 }), 'BOT_API_INVALID_RESPONSE']]) {
    bot.answer = answer;
    const failed = await send(ana, 'play');
    assert.deepEqual([failed.status, failed.code], [502, code]);
    assert.deepEqual(await logged(bot.requests.at(-1).headers.get('x-play-request-id')), [['web_server', code]]);
  }
});

test('nobody writes to the logs with an invented play, or without limit', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const [bia, caio] = [signIn('bia'), signIn('caio')];
  const { playRequestId, proof } = (await send(bia, 'play')).data.telemetry;
  const code = 'PLAYBACK_STARTED';
  assert.equal((await report(caio, { code, playRequestId, proof })).status, 403, 'the play of someone else');
  assert.equal((await report(bia, { code, playRequestId, proof: '0'.repeat(64) })).status, 403);
  assert.equal((await report(bia, { code, playRequestId })).status, 403);
  for (const unknown of ['OTHER', 'toString', 1]) assert.equal((await report(bia, { code: unknown, playRequestId, proof })).status, 400);
  assert.equal((await call(bia, telemetry.POST, { body: '{', raw: true })).status, 400);
  assert.equal((await report(bia, { code, playRequestId, proof, text: 'x'.repeat(1024) })).status, 413);
  assert.deepEqual(await logged(playRequestId), []);

  const statuses = [];
  for (let i = 0; i < 30; i++) statuses.push((await report(bia, { code, playRequestId, proof })).status);
  // The 7 refused requests above count too.
  assert.deepEqual([statuses.filter(status => status === 204).length, statuses.at(-1)], [23, 429]);
  assert.equal((await report(caio, {})).status, 400, 'the limit is per user');
  t.mock.timers.tick(60_000);
  assert.equal((await report(bia, { code, playRequestId, proof })).status, 204, 'the limit is per minute');
});
