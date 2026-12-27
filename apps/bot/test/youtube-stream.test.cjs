const test = require('node:test');
const assert = require('node:assert/strict');
const { addSong, songs, until, ytDlpCalls } = require('./support.cjs');
const { createDiscordYouTubeStream, getYouTubeLiveId, getYouTubeVideoId } = require('../src/music/youtube-stream.ts');

addSong('A', { frequency: 400, seconds: 1 });
addSong('blocked', { error: 'HTTP Error 403: Forbidden https://media.googlevideo.com/secret', fails: ['visionos'], frequency: 700, seconds: 1 });
addSong('refused', { error: 'Video unavailable', fails: ['visionos', 'mweb'], frequency: 700, seconds: 1 });
addSong('stalled', { frequency: 700, seconds: 1, stalls: true });
const running = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const callsFor = name => ytDlpCalls().filter(({ id }) => id === songs[name].id);

test('the second client is only used when it is configured', async t => {
  t.after(() => { delete process.env.YOUTUBE_POT_PROVIDER_URL; });
  await assert.rejects(createDiscordYouTubeStream(songs.blocked), error => /403/.test(error.message) && /YOUTUBE_POT_PROVIDER_URL não configurada/.test(error.message) && !/secret/.test(error.message));
  process.env.YOUTUBE_POT_PROVIDER_URL = 'http://user:password@127.0.0.1:4416';
  await assert.rejects(createDiscordYouTubeStream(songs.blocked), error => /YOUTUBE_POT_PROVIDER_URL inválida/.test(error.message) && !/password@/.test(error.message));
  assert.deepEqual(callsFor('blocked').map(({ client }) => client), ['visionos', 'visionos']);

  process.env.YOUTUBE_POT_PROVIDER_URL = 'http://127.0.0.1:4416';
  const { stream, type } = await createDiscordYouTubeStream(songs.blocked);
  assert.equal(type, 'ogg/opus');
  stream.destroy();
  assert.deepEqual(callsFor('blocked').slice(2).map(({ client }) => client), ['visionos', 'mweb']);
  await assert.rejects(createDiscordYouTubeStream(songs.refused), /visionos: .*mweb: /);
});

test('a missing yt-dlp is named in the error', async t => {
  const path = process.env.YTDLP_PATH;
  t.after(() => { process.env.YTDLP_PATH = path; });
  process.env.YTDLP_PATH = '/missing/yt-dlp';
  await assert.rejects(createDiscordYouTubeStream(songs.A), /yt-dlp não encontrado/);
});

test('canceling ends the download, and frees its place among the eight allowed', async () => {
  const open = () => { const controller = new AbortController(); return { controller, stream: createDiscordYouTubeStream(songs.stalled, controller.signal) }; };
  const downloads = Array.from({ length: 8 }, open);
  await until(() => callsFor('stalled').length === 8);
  await assert.rejects(createDiscordYouTubeStream(songs.A), /limite temporário/);
  const processes = callsFor('stalled').map(({ pid }) => pid);
  assert.ok(processes.every(running));
  for (const { controller } of downloads) controller.abort();
  await Promise.all(downloads.map(({ stream }) => assert.rejects(stream, /cancelada/)));
  await until(() => !processes.some(running), 'yt-dlp was left running');
  const { stream } = await until(() => createDiscordYouTubeStream(songs.A).catch(() => null));
  const { pid } = callsFor('A').at(-1);
  stream.destroy();
  await until(() => !running(pid));
});

test('the video of each kind of link is recognized', () => {
  const id = 'pMsvr55cTZ0';
  for (const url of [`https://www.youtube.com/watch?v=${id}&list=PL1`, `https://youtu.be/${id}?t=5`, `https://youtube.com/shorts/${id}`, `https://www.youtube.com/embed/${id}`, `https://www.youtube.com/live/${id}?si=shared`, `https://m.youtube.com/live/${id}/#t=30`]) assert.equal(getYouTubeVideoId(url), id, url);
  for (const url of [`https://example.com/live/${id}`, 'https://youtube.com/live/incomplete', 'https://youtu.be/', 'a search']) assert.equal(getYouTubeVideoId(url), null, url);
  // Only live links are rewritten before the search.
  assert.equal(getYouTubeLiveId(`https://youtube.com/watch?v=${id}`), null);
});
