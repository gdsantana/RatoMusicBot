const test = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { TOKEN, addSong, directory, publishVideos, songs, startBot, until, videos, ytDlpCalls } = require('./support.cjs');

for (const [index, name] of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].entries()) addSong(name, { frequency: 400 + index * 100, seconds: 1 });
const session = 'browser-session';
let sessions = 0;

/** One listener in the browser. Every session has its own queue. */
async function openBrowser(t) {
  const bot = await startBot(t);
  const id = `${session}-${++sessions}`;
  const send = (name, body) => bot.post(`/browser/${id}/${name}`, body);
  const state = ({ body: { data } }) => [data.currentSong?.title ?? null, data.songs.map(({ title }) => title)];
  return {
    ...bot, id, send, state,
    play: (name, headers) => bot.post(`/browser/${id}/play`, { link: songs[name]?.url ?? name }, headers),
    queue: () => bot.get(`/browser/${id}/queue`),
    stream: (name, headers) => bot.get(`/browser/${id}/stream/${songs[name].id}`, headers),
  };
}

/** Media servers of YouTube. `answer` gets the URL and the headers of each request. */
function mockMedia(t, answer) {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { headers, signal } = {}) => {
    requests.push({ headers: Object.fromEntries(new Headers(headers)), signal, url: String(url) });
    return answer(requests.at(-1));
  });
  return requests;
}
const audio = () => new Response('audio', { headers: { 'accept-ranges': 'bytes', 'content-length': '5', 'content-range': 'bytes 0-4/5', 'content-type': 'audio/webm', 'x-internal': 'google' }, status: 206 });

test('a listening session in the browser, separate from the others', async t => {
  const browser = await openBrowser(t);
  const other = await openBrowser(t);
  const first = await browser.play('A');
  assert.deepEqual([first.status, first.body.data.status], [200, 'started']);
  assert.equal(first.body.data.queue.currentStreamUrl, `/browser/${browser.id}/stream/${songs.A.id}`);
  for (const name of ['B', 'C', 'D']) assert.equal((await browser.play(name)).body.data.status, 'queued');
  assert.deepEqual(browser.state(await browser.queue()), ['A', ['B', 'C', 'D']]);
  assert.equal((await other.queue()).status, 404);

  assert.deepEqual(browser.state(await browser.send('queue-move', { fromIndex: 2, toIndex: 0 })), ['A', ['D', 'B', 'C']]);
  assert.deepEqual(browser.state(await browser.send('queue-remove', { index: 1 })), ['A', ['D', 'C']]);
  for (const [name, body] of [['queue-move', { fromIndex: 0, toIndex: 2 }], ['queue-move', { fromIndex: 2, toIndex: 0 }], ['queue-move', { fromIndex: 0, toIndex: 0 }], ['queue-remove', { index: 2 }], ['queue-play-now', { index: 2 }], ['queue-remove', { index: -1 }], ['loop', { mode: 'forever' }]]) {
    assert.equal((await browser.send(name, body)).status, 400, `${name} ${JSON.stringify(body)}`);
  }
  assert.deepEqual(browser.state(await browser.queue()), ['A', ['D', 'C']]);
  const playing = await browser.send('queue-play-now', { index: 1 });
  assert.deepEqual([playing.body.data.song.title, browser.state(playing)], ['C', ['C', ['D']]]);
  assert.equal(playing.body.data.currentStreamUrl, `/browser/${browser.id}/stream/${songs.C.id}`);

  await browser.send('loop', { mode: 'song' });
  assert.deepEqual(browser.state(await browser.send('skip')), ['C', ['D']]);
  await browser.send('loop', { mode: 'queue' });
  assert.deepEqual(browser.state(await browser.send('skip')), ['D', ['C']]);
  await browser.send('loop', { mode: 'off' });
  await browser.send('skip');
  assert.deepEqual(browser.state(await browser.send('skip')), [null, []]);
  assert.equal((await browser.queue()).status, 404);
  assert.equal((await browser.send('skip')).status, 404);

  await browser.play('A');
  await other.play('B');
  assert.deepEqual(browser.state(await browser.send('stop')), [null, []]);
  assert.equal((await browser.queue()).status, 404);
  assert.deepEqual(browser.state(await other.queue()), ['B', []]);
  for (const [name, body] of [['stop'], ['loop', { mode: 'song' }], ['queue-move', { fromIndex: 0, toIndex: 1 }], ['queue-remove', { index: 0 }], ['queue-play-now', { index: 0 }]]) assert.equal((await browser.send(name, body)).status, 404, name);
});

test('a song that cannot be found is refused and does not start a session', async t => {
  const browser = await openBrowser(t);
  assert.deepEqual([(await browser.play('  ')).status, (await browser.play('no results')).status], [400, 502]);
  assert.equal((await browser.queue()).status, 404);
  for (const id of ['short', 'a'.repeat(81), 'with.dots.inside']) assert.equal((await browser.get(`/browser/${id}/queue`)).status, 400, id);
});

test('the audio of the current song is delivered by parts, without the headers of YouTube', async t => {
  const browser = await openBrowser(t);
  await browser.play('A');
  await browser.play('B');
  const requests = mockMedia(t, audio);
  const response = await browser.stream('A', { range: 'bytes=0-4' });
  assert.deepEqual([response.status, String(response.body)], [206, 'audio']);
  assert.deepEqual([response.headers['content-type'], response.headers['content-range'], response.headers['x-internal'], response.headers['cache-control']], ['audio/webm', 'bytes 0-4/5', undefined, 'no-store']);
  assert.deepEqual([requests[0].headers.range, requests[0].headers['user-agent']], ['bytes=0-4', 'visionos']);

  assert.equal((await browser.stream('B')).status, 400, 'only the current song');
  assert.equal((await browser.get(`/browser/another-session/stream/${songs.A.id}`)).status, 400);
  assert.equal(requests.length, 1);
  await browser.stream('A');
  assert.equal(requests[1].headers.range, 'bytes=0-');
  assert.equal(ytDlpCalls().filter(({ id }) => id === songs.A.id).length, 1, 'the address of the audio is reused');
});

test('an address that expired is renewed, and one past the end of the audio is not an error', async t => {
  const browser = await openBrowser(t);
  await browser.play('C');
  let status = 206;
  const requests = mockMedia(t, () => { const answer = status === 206 ? audio() : new Response('x', { status }); if (status === 403) status = 206; return answer; });
  assert.equal((await browser.stream('C')).status, 206);
  status = 403;
  assert.equal((await browser.stream('C')).status, 206);
  assert.equal(requests.length, 3);
  assert.equal(ytDlpCalls().filter(({ id }) => id === songs.C.id).length, 2);
  status = 416;
  assert.equal((await browser.stream('C')).status, 416);
  assert.equal(requests.length, 4);
});

test('when YouTube refuses the first client, the second one is used', async t => {
  t.after(() => { delete process.env.YOUTUBE_POT_PROVIDER_URL; });
  const browser = await openBrowser(t);
  await browser.play('D');
  process.env.YOUTUBE_POT_PROVIDER_URL = 'http://127.0.0.1:4416/';
  const requests = mockMedia(t, ({ url }) => url.endsWith('visionos') ? new Response(null, { status: 403 }) : audio());
  assert.equal((await browser.stream('D')).status, 206);
  assert.deepEqual(requests.map(({ url }) => url.split('/').at(-1)), ['visionos', 'mweb']);
  assert.ok(ytDlpCalls().at(-1).args.includes('youtubepot-bgutilhttp:base_url=http://127.0.0.1:4416'));
});

test('a failure is explained without secrets, in the answer and in the logs', async t => {
  const browser = await openBrowser(t);
  const playRequestId = '11111111-1111-4111-8111-111111111111';
  const { id } = songs.E;
  Object.assign(videos[id], { error: `HTTP Error 403: Forbidden (https://media.googlevideo.com/secret?sig=abc) ${TOKEN} po_token=hidden\nCookie: SID=hidden`, fails: ['visionos'] });
  publishVideos();
  const played = await browser.play('E', { 'x-play-request-id': playRequestId });
  assert.equal(played.body.data.playRequestId, playRequestId);
  const response = await browser.stream('E');
  assert.deepEqual([response.status, response.body.error.code], [502, 'STREAM_OPEN_FAILED']);
  assert.match(response.body.message, /HTTP Error 403/);
  const logs = () => readdirSync(`${directory}/logs`).flatMap(name => readFileSync(`${directory}/logs/${name}`, 'utf8').trim().split('\n').map(line => JSON.parse(line)));
  const log = await until(() => logs().find(({ code }) => code === 'STREAM_OPEN_FAILED'));
  assert.deepEqual([log.play_request_id, log.video_id, log.http_status, log.level], [playRequestId, id, 403, 'error']);
  for (const text of [response.body.message, JSON.stringify(logs())]) assert.doesNotMatch(text, /secret|hidden|sig=/);
  assert.ok(!JSON.stringify(logs()).includes(TOKEN), 'the token of the API is in the logs');
});

test('audio from an unexpected address is never requested', async t => {
  const browser = await openBrowser(t);
  const requests = mockMedia(t, audio);
  for (const mediaUrl of ['http://media.googlevideo.com/x', 'https://googlevideo.com.evil.test/x', 'https://169.254.169.254/latest']) {
    videos[songs.F.id].mediaUrl = mediaUrl;
    publishVideos();
    await browser.play('F');
    assert.equal((await browser.stream('F')).status, 502, mediaUrl);
  }
  assert.equal(requests.length, 0);
});

test('closing the player stops the download', async t => {
  const browser = await openBrowser(t);
  await browser.play('G');
  await browser.app.listen({ host: '127.0.0.1', port: 0 });
  const realFetch = globalThis.fetch;
  const requests = mockMedia(t, () => new Response(new ReadableStream({ start: controller => controller.enqueue(new Uint8Array(1000)) }), { headers: { 'content-type': 'audio/webm' } }));
  const controller = new AbortController();
  const response = await realFetch(`http://127.0.0.1:${browser.app.server.address().port}/browser/${browser.id}/stream/${songs.G.id}`, { headers: { authorization: `Bearer ${TOKEN}` }, signal: controller.signal });
  assert.equal(response.status, 200);
  assert.equal(requests[0].signal.aborted, false);
  controller.abort();
  await until(() => requests[0].signal.aborted);
});
