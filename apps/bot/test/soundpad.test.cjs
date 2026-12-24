const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const prism = require('prism-media');
const OpusScript = require('opusscript');
const { StreamType } = require('@discordjs/voice');

prism.opus.OggDemuxer = PassThrough;
prism.opus.WebmDemuxer = PassThrough;
prism.opus.Decoder = PassThrough;
// Expose the mixed PCM instead of Opus so the tests can check sample values.
OpusScript.prototype.encode = pcm => Buffer.from(pcm);

const FRAME = 3840;
const pcm = (value, frames = 1) => {
  const buffer = Buffer.alloc(FRAME * frames);
  for (let offset = 0; offset < buffer.length; offset += 2) buffer.writeInt16LE(value, offset);
  return buffer;
};
const makeSong = title => ({ title, url: `https://example.test/${title}`, duration: '1:00', requester: 'test' });

const createStream = async () => {
  const stream = new PassThrough();
  stream.write(pcm(10000));
  return { type: StreamType.OggOpus, stream };
};
const streamPath = require.resolve('../src/music/youtube-stream.ts');
require.cache[streamPath] = { id: streamPath, filename: streamPath, loaded: true, exports: { createDiscordYouTubeStream: createStream, getStreamHttpStatus: () => undefined } };
const { MixerSession } = require('../src/music/mixer/mixer-session.ts');
const { SoundpadChannel } = require('../src/music/mixer/soundpad-channel.ts');
const { createQueue } = require('../src/music/queue-manager.ts');
const { getGuildPlaybackSnapshot, subscribeToGuildPlayback } = require('../src/music/playback-sync.ts');

// Preloads an already ended track, so render() can be stepped frame by frame without a player reading ahead.
function makeSession(musicFrames, soundpad) {
  const session = new MixerSession({ tracks: [{ id: 'music', song: makeSong('music') }], soundpad });
  const track = session.tracks.get('music');
  track.frames.push(...Array.from({ length: musicFrames }, () => pcm(10000)));
  track.ended = true;
  session.state = 'playing';
  return session;
}
const readFrames = async (iterator, count) => {
  const samples = [];
  for (let i = 0; i < count; i++) samples.push((await iterator.next()).value.readInt16LE(0));
  return samples;
};

test('effect mixes over the music, ducks it and lets it recover', async t => {
  const session = makeSession(25);
  t.after(() => session.stop());
  const output = session.render();
  assert.deepEqual(await readFrames(output, 1), [10000]);

  session.soundpad.trigger({ id: 'e', soundId: 'horn', pcm: pcm(1000, 6) });
  const during = await readFrames(output, 6);
  assert.equal(during[0], 10200); // first ramp step: 9200 + 1000
  assert.equal(during[5], 8000); // fully ducked: 7000 + 1000
  assert.equal(session.soundpad.getSnapshot().activeEffects.length, 0);

  const after = await readFrames(output, 6);
  assert.equal(after[5], 10000);
  assert.equal(session.getSnapshot()[0].volume, 100);
});

test('soundpad volume and sound gain change only the effect, and a silent soundpad does not duck', async t => {
  const session = makeSession(20);
  t.after(() => session.stop());
  const output = session.render();
  session.soundpad.setVolume(50);
  session.soundpad.trigger({ id: 'a', soundId: 'horn', pcm: pcm(4000, 6), gain: 0.5 });
  assert.equal((await readFrames(output, 6))[5], 8000); // 7000 + 4000 * 0.5 * 0.5
  await readFrames(output, 5);

  session.soundpad.setVolume(0);
  session.soundpad.trigger({ id: 'b', soundId: 'horn', pcm: pcm(4000, 2) });
  assert.deepEqual(await readFrames(output, 2), [10000, 10000]);

  session.soundpad.setVolume(100);
  session.soundpad.trigger({ id: 'c', soundId: 'horn', pcm: pcm(4000, 2), gain: 0 });
  assert.deepEqual(await readFrames(output, 2), [10000, 10000]);
});

test('repeated effects do not hold the session open after the music ends', async () => {
  const session = makeSession(5);
  let frames = 0;
  let id = 0;
  for await (const _ of session.render()) {
    frames++;
    if (!session.soundpad.full) session.soundpad.trigger({ id: `e${id++}`, soundId: 'horn', pcm: pcm(1000, 50) });
    assert.ok(frames <= 5, 'session outlived its music');
  }
  assert.equal(frames, 5);
  assert.equal(session.state, 'stopped');
  assert.equal(session.soundpad.getSnapshot().activeEffects.length, 0);
});

test('a stopped session does not clear effects of the session that replaced it', async t => {
  const soundpad = new SoundpadChannel();
  const first = makeSession(5, soundpad);
  const output = first.render();
  await output.next();
  first.stop();
  const second = makeSession(5, soundpad);
  t.after(() => second.stop());
  soundpad.trigger({ id: 'e', soundId: 'horn', pcm: pcm(1000, 5) });
  await output.return();
  assert.equal(soundpad.getSnapshot().activeEffects.length, 1);
});

test('channel rejects invalid effects and reports each change once', () => {
  let changes = 0;
  const channel = new SoundpadChannel(() => { changes++; });
  const effect = { id: 'a', soundId: 'horn', pcm: pcm(1) };
  assert.throws(() => channel.trigger({ ...effect, pcm: Buffer.alloc(0) }));
  assert.throws(() => channel.trigger({ ...effect, pcm: Buffer.alloc(48000 * 4 * 10 + 4) }));
  assert.throws(() => channel.trigger({ ...effect, gain: 1.5 }));
  assert.throws(() => channel.setVolume(101));
  assert.equal(changes, 0);

  channel.trigger(effect);
  assert.throws(() => channel.trigger(effect));
  channel.trigger({ ...effect, id: 'b' });
  channel.trigger({ ...effect, id: 'c' });
  assert.throws(() => channel.trigger({ ...effect, id: 'd' }));
  assert.equal(changes, 3);
  channel.nextFrame();
  assert.equal(changes, 4);
});

test('queue publishes effects, refuses them unless playing and keeps the volume between songs', async t => {
  const connection = Object.assign(new EventEmitter(), { subscribe: () => ({}), destroy() {} });
  const queue = createQueue('soundpad-queue', { id: 'voice' }, connection);
  const player = { state: { status: 'playing' }, play() {}, stop() {}, pause() { this.state.status = 'paused'; return true; }, unpause() { this.state.status = 'playing'; return true; } };
  queue.player = player;
  t.after(() => queue.stop());
  const snapshot = () => getGuildPlaybackSnapshot(queue.guildId);
  const horn = pcm(1000, 2);

  assert.deepEqual(queue.playEffect('horn', horn), { ok: false, code: 'NOT_PLAYING' });
  await queue.playGroup([{ song: makeSong('A'), volume: 100 }]);
  queue.songs.push(makeSong('B'));
  const sessionId = queue.mixer.id;

  queue.pause();
  assert.deepEqual(queue.playEffect('horn', horn), { ok: false, code: 'NOT_PLAYING' });
  queue.resume();

  const played = queue.playEffect('horn', horn);
  assert.equal(played.ok, true);
  assert.deepEqual(snapshot().soundpad.activeEffects, [{ id: played.id, soundId: 'horn' }]);
  assert.equal(snapshot().currentSong.title, 'A');
  assert.deepEqual(snapshot().songs.map(song => song.title), ['B']);
  queue.playEffect('horn', horn);
  queue.playEffect('horn', horn);
  assert.deepEqual(queue.playEffect('horn', horn), { ok: false, code: 'EFFECT_LIMIT' });

  const published = [];
  const unsubscribe = subscribeToGuildPlayback(queue.guildId, value => published.push(value.soundpad.activeEffects.length));
  queue.soundpad.nextFrame();
  queue.soundpad.nextFrame();
  unsubscribe();
  assert.deepEqual(published, [0]);
  assert.equal(queue.mixer.id, sessionId);

  queue.soundpad.setVolume(20);
  queue.playEffect('horn', horn);
  queue.skip();
  assert.deepEqual(snapshot().soundpad, { volume: 20, activeEffects: [] });
  for (let i = 0; i < 100 && queue.mixer?.status !== 'playing'; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(snapshot().currentSong.title, 'B');
  assert.equal(snapshot().soundpad.volume, 20);
  assert.equal(queue.playEffect('horn', horn).ok, true);
});

test('playback route exposes the soundpad state', async t => {
  const app = require('fastify')();
  t.after(() => app.close());
  await require('../src/api/routes/playback.ts').registerPlaybackRoutes(app);
  const response = await app.inject({ method: 'GET', url: '/guilds/987/playback' });
  assert.deepEqual(response.json().soundpad, { volume: 100, activeEffects: [] });
});

test('soundpad routes require the token, validate input and report refusals as conflicts', async t => {
  const { registerBotApiAuth } = require('../src/api/auth.ts');
  const { registerSoundpadRoutes } = require('../src/api/routes/soundpad.ts');
  const previousToken = process.env.BOT_API_TOKEN;
  process.env.BOT_API_TOKEN = 'test-token';
  const app = require('fastify')();
  const connection = Object.assign(new EventEmitter(), { subscribe: () => ({}), destroy() {} });
  const queue = createQueue('4321', { id: 'voice' }, connection);
  queue.player = { state: { status: 'idle' }, play() { this.state.status = 'playing'; }, stop() {} };
  t.after(async () => {
    queue.stop();
    await app.close();
    if (previousToken === undefined) delete process.env.BOT_API_TOKEN;
    else process.env.BOT_API_TOKEN = previousToken;
  });
  await app.register(async scope => { await registerBotApiAuth(scope); await registerSoundpadRoutes(scope); });

  const post = (url, payload, type = 'application/octet-stream') => app.inject({ method: 'POST', url, payload, headers: { authorization: 'Bearer test-token', 'content-type': type } });
  const play = '/guilds/4321/soundpad/play?soundId=horn';
  assert.equal((await app.inject({ method: 'POST', url: play, payload: pcm(1) })).statusCode, 401);

  const refused = await post(play, pcm(1000));
  assert.equal(refused.statusCode, 409);
  assert.equal(refused.json().error.code, 'NOT_PLAYING');
  assert.equal((await post('/guilds/999/soundpad/play?soundId=horn', pcm(1))).statusCode, 409);

  await queue.playGroup([{ song: makeSong('routes'), volume: 100 }]);
  assert.equal((await post(play, Buffer.alloc(0))).statusCode, 400);
  assert.equal((await post(play, Buffer.alloc(5))).statusCode, 400);
  assert.equal((await post(`${play}&gain=2`, pcm(1))).statusCode, 400);
  assert.equal((await post('/guilds/4321/soundpad/play?soundId=..%2Fx', pcm(1))).statusCode, 400);
  assert.equal((await post(play, '{}', 'application/json')).statusCode, 400);
  assert.equal((await post(play, Buffer.alloc(2 * 1024 * 1024 + 4))).statusCode, 413);

  // A full 10 s effect is above Fastify's default body limit.
  const longest = await post(`${play}&gain=0.5`, Buffer.alloc(48000 * 4 * 10));
  assert.equal(longest.statusCode, 200, longest.body);
  assert.equal(queue.soundpad.nextFrame()[0].gain, 0.5);
  await post(play, pcm(1));
  await post(play, pcm(1));
  assert.equal((await post(play, pcm(1))).json().error.code, 'EFFECT_LIMIT');

  const volume = '/guilds/4321/soundpad/volume';
  assert.equal((await post(volume, '{"volume":101}', 'application/json')).statusCode, 400);
  assert.equal((await post(volume, '{"volume":30}', 'application/json')).statusCode, 200);
  assert.equal(getGuildPlaybackSnapshot('4321').soundpad.volume, 30);
});
