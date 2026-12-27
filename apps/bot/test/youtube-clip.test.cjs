const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough, Readable } = require('node:stream');
const prism = require('prism-media');
const OpusScript = require('opusscript');
const { StreamType } = require('@discordjs/voice');
require('./support.cjs');

// The fake download already delivers Opus packets, so there is no container to open.
prism.opus.WebmDemuxer = class extends PassThrough { constructor() { super({ objectMode: true }); } };

let open;
const streamPath = require.resolve('../src/music/youtube-stream.ts');
require.cache[streamPath] = { id: streamPath, filename: streamPath, loaded: true, exports: { createDiscordYouTubeStream: (song, signal) => open(song, signal), getStreamHttpStatus: error => error.message.includes('403') ? 403 : undefined } };
const { extractYouTubeClip, getOpusPacketSamples } = require('../src/music/youtube-clip.ts');

const videoId = 'dQw4w9WgXcQ';
const MS = 192;
// One second of silence and then one second of a 440 Hz tone.
const encoder = new OpusScript(48000, 2, OpusScript.Application.AUDIO);
const packets = Array.from({ length: 100 }, (_, frame) => {
  const pcm = Buffer.alloc(3840);
  if (frame >= 50) for (let i = 0; i < 960; i++) for (const channel of [0, 2]) pcm.writeInt16LE(Math.round(12000 * Math.sin((2 * Math.PI * 440 * (frame * 960 + i)) / 48000)), i * 4 + channel);
  return encoder.encode(pcm, 960);
});
const level = (pcm, fromMs, toMs) => {
  let peak = 0;
  for (let offset = fromMs * MS; offset < toMs * MS; offset += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(offset)));
  return peak;
};
const video = () => ({ type: StreamType.WebmOpus, stream: Readable.from(packets) });

test('clip starts at the requested time, has the exact length and stops the download', async () => {
  let info;
  open = async song => { assert.equal(song.url, `https://www.youtube.com/watch?v=${videoId}`); return info = video(); };
  const result = await extractYouTubeClip({ videoId, startMs: 905, durationMs: 505 });
  assert.equal(result.ok, true);
  assert.equal(result.pcm.length, 505 * MS);
  assert.ok(level(result.pcm, 0, 80) < 300, 'silence before the tone');
  assert.ok(level(result.pcm, 120, 480) > 9000, 'tone after it');
  assert.equal(result.pcm.readInt16LE(0), 0);
  assert.equal(result.pcm.readInt16LE(result.pcm.length - 2), 0);
  assert.equal(info.stream.destroyed, true);
});

test('clip is cut where the video ends and refused past it', async () => {
  open = async () => video();
  const result = await extractYouTubeClip({ videoId, startMs: 1500, durationMs: 5000 });
  assert.equal(result.pcm.length, 500 * MS);
  assert.deepEqual(await extractYouTubeClip({ videoId, startMs: 2000, durationMs: 1000 }), { ok: false, code: 'START_AFTER_END' });
});

test('failures are reported, never returned as a short clip, and free their slot', async () => {
  const failures = [
    async () => { throw new Error('HTTP Error 403'); },
    async () => ({ type: StreamType.Arbitrary, stream: Readable.from([]) }),
    async () => ({ type: StreamType.WebmOpus, stream: Readable.from((async function* () { yield* packets.slice(0, 70); throw new Error('connection lost'); })()) }),
  ];
  for (const failure of failures) {
    open = failure;
    assert.deepEqual(await extractYouTubeClip({ videoId, startMs: 1000, durationMs: 1000 }), { ok: false, code: 'YOUTUBE_FAILED' });
  }

  // Never delivers anything, so only the time limit ends it.
  const stalled = [];
  open = async () => { const stream = new PassThrough({ objectMode: true }); stalled.push(stream); return { type: StreamType.WebmOpus, stream }; };
  const waiting = [1, 2].map(() => extractYouTubeClip({ videoId, startMs: 0, durationMs: 1000 }, 50));
  assert.deepEqual(await extractYouTubeClip({ videoId, startMs: 0, durationMs: 1000 }), { ok: false, code: 'IMPORT_BUSY' });
  assert.deepEqual(await Promise.all(waiting), Array(2).fill({ ok: false, code: 'YOUTUBE_FAILED' }));
  assert.ok(stalled.every(stream => stream.destroyed));
  open = async () => video();
  assert.equal((await extractYouTubeClip({ videoId, startMs: 0, durationMs: 1000 })).ok, true);
});

test('a random 403 is retried a few times, other failures are not', async () => {
  let attempts = 0;
  const failing = (times, message) => async () => { if (++attempts <= times) throw new Error(message); return video(); };
  const run = () => extractYouTubeClip({ videoId, startMs: 0, durationMs: 1000 });
  open = failing(4, 'HTTP Error 403: Forbidden');
  assert.equal((await run()).ok, true);
  assert.equal(attempts, 5);
  attempts = 0;
  open = failing(9, 'HTTP Error 403: Forbidden');
  assert.deepEqual(await run(), { ok: false, code: 'YOUTUBE_FAILED' });
  assert.equal(attempts, 5);
  attempts = 0;
  open = failing(9, 'Private video');
  assert.equal((await run()).ok, false);
  assert.equal(attempts, 1);
});

test('packet duration follows the Opus header', () => {
  assert.equal(getOpusPacketSamples(packets[0]), 960);
  assert.equal(getOpusPacketSamples(Buffer.from([16 << 3])), 120);
  assert.equal(getOpusPacketSamples(Buffer.from([(1 << 3) | 1])), 1920);
  assert.equal(getOpusPacketSamples(Buffer.from([(31 << 3) | 3, 3])), 2880);
  assert.equal(getOpusPacketSamples(Buffer.alloc(0)), 0);
});

test('clip route validates the request and returns PCM or the reason', async t => {
  const app = require('fastify')();
  t.after(() => app.close());
  await require('../src/api/routes/soundpad.ts').registerSoundpadRoutes(app);
  const post = payload => app.inject({ method: 'POST', url: '/soundpad/youtube-clip', payload });
  const valid = { videoId, startMs: 0, durationMs: 1000 };
  open = async () => { throw new Error('must not download'); };
  for (const change of [{ videoId: '../../etc' }, { videoId: 'aaaaaaaaaa&' }, { startMs: -1 }, { startMs: 600001 }, { durationMs: 499 }, { durationMs: 10001 }]) {
    assert.equal((await post({ ...valid, ...change })).statusCode, 400);
  }
  assert.equal((await post(valid)).statusCode, 502);
  open = async () => video();
  const response = await post(valid);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['content-type'], 'application/octet-stream');
  assert.equal(response.rawPayload.length, 1000 * MS);
  assert.equal((await post({ ...valid, startMs: 5000 })).json().error.code, 'START_AFTER_END');
});
