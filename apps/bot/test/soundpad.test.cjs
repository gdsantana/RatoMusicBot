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

test('queue publishes effects and keeps the volume between songs', async t => {
  const connection = Object.assign(new EventEmitter(), { subscribe: () => ({}), destroy() {} });
  const queue = createQueue('soundpad-queue', { id: 'voice' }, connection);
  const player = { state: { status: 'playing' }, play() {}, stop() {}, pause() { this.state.status = 'paused'; return true; }, unpause() { this.state.status = 'playing'; return true; } };
  queue.player = player;
  t.after(() => queue.stop());
  const snapshot = () => getGuildPlaybackSnapshot(queue.guildId);
  const horn = pcm(1000, 2);

  await queue.playGroup([{ song: makeSong('A'), volume: 100 }]);
  queue.songs.push(makeSong('B'));
  const sessionId = queue.mixer.id;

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

// Behaves like a real voice connection: one player at a time, and packets only flow while it is ready.
function makeConnection(status = 'ready') {
  const connection = Object.assign(new EventEmitter(), {
    state: { status },
    packets: [],
    subscription: null,
    subscribe(player) {
      const subscription = player.subscribe(this);
      if (this.subscription && this.subscription !== subscription) this.subscription.unsubscribe();
      return this.subscription = subscription;
    },
    onSubscriptionRemoved(subscription) { if (this.subscription === subscription) this.subscription = null; },
    prepareAudioPacket(packet) { if (packet.length === FRAME) this.packets.push(packet.readInt16LE(0)); },
    dispatchAudio() {},
    setSpeaking() {},
    become(next) { this.state = { status: next }; this.emit(next); },
    destroy() { this.state = { status: 'destroyed' }; this.subscription?.unsubscribe(); },
  });
  return connection;
}
const until = async (check, message) => {
  for (let i = 0; i < 300; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
  assert.fail(message);
};
const withLongMusic = t => {
  const exported = require.cache[streamPath].exports;
  exported.createDiscordYouTubeStream = async () => { const stream = new PassThrough({ highWaterMark: FRAME * 1000 }); stream.write(pcm(10000, 900)); return { type: StreamType.OggOpus, stream }; };
  t.after(() => { exported.createDiscordYouTubeStream = createStream; });
};

test('effects play without music and leave the queue idle', async t => {
  const connection = makeConnection();
  const queue = createQueue('alone', { id: 'voice' }, connection);
  t.after(() => queue.stop());
  assert.equal(queue.playEffect('horn', pcm(1000, 10), 0.5).ok, true);
  assert.equal(queue.playEffect('horn', pcm(200, 10)).ok, true);
  const snapshot = getGuildPlaybackSnapshot('alone');
  assert.deepEqual([snapshot.status, snapshot.currentSong, snapshot.soundpad.activeEffects.length], ['idle', null, 2]);
  await until(() => connection.packets.length >= 10, 'effect was not sent');
  assert.deepEqual(connection.packets.slice(0, 10), Array(10).fill(700));
  await until(() => !queue.soundpadPlayer.active, 'player did not finish');
  assert.equal(queue.player.state.status, 'idle');

  // Works again after the first one ended.
  connection.packets.length = 0;
  queue.playEffect('horn', pcm(300, 5));
  await until(() => connection.packets.includes(300), 'second effect was not sent');
});

test('an effect started before the music continues over it, and its end does not skip the song', async t => {
  withLongMusic(t);
  const connection = makeConnection();
  const queue = createQueue('handover', { id: 'voice' }, connection);
  t.after(() => queue.stop());
  queue.playEffect('horn', pcm(1000, 40));
  await until(() => connection.packets.includes(1000), 'effect was not sent');
  await queue.playGroup([{ song: makeSong('A'), volume: 100 }]);
  await until(() => connection.packets.some(value => value > 8000 && value !== 10000), 'effect was not mixed over the music');
  assert.equal(queue.soundpadPlayer.active, false);
  await until(() => connection.packets.at(-1) === 10000, 'music did not recover its volume');
  assert.equal(queue.currentSong.title, 'A');
  assert.equal(queue.mixer.status, 'playing');
});

test('an effect that ends while the song loads does not cancel the song', async t => {
  withLongMusic(t);
  const exported = require.cache[streamPath].exports;
  const open = exported.createDiscordYouTubeStream;
  let release;
  exported.createDiscordYouTubeStream = async () => { await new Promise(resolve => { release = resolve; }); return open(); };
  const connection = makeConnection();
  const queue = createQueue('loading', { id: 'voice' }, connection);
  t.after(() => queue.stop());
  const started = queue.playGroup([{ song: makeSong('A'), volume: 100 }]);
  assert.equal(queue.playEffect('horn', pcm(1000, 5)).ok, true);
  await until(() => connection.packets.includes(1000) && !queue.soundpadPlayer.active, 'effect did not play while loading');
  assert.equal(queue.currentSong.title, 'A');
  release();
  await started;
  await until(() => connection.packets.includes(10000), 'song did not start');
});

test('effects play over paused music without resuming or losing it', async t => {
  withLongMusic(t);
  const connection = makeConnection();
  const queue = createQueue('paused', { id: 'voice' }, connection);
  t.after(() => queue.stop());
  await queue.playGroup([{ song: makeSong('A'), volume: 100 }]);
  await until(() => connection.packets.includes(10000), 'song did not start');
  queue.pause();
  connection.packets.length = 0;
  assert.equal(queue.playEffect('horn', pcm(1000, 5)).ok, true);
  await until(() => connection.packets.includes(1000) && !queue.soundpadPlayer.active, 'effect did not play while paused');
  assert.equal(connection.packets.includes(10000), false);
  assert.equal(getGuildPlaybackSnapshot('paused').status, 'paused');
  assert.equal(queue.resume(), true);
  await until(() => connection.packets.includes(10000), 'music did not resume');
  assert.equal(queue.currentSong.title, 'A');
});

test('disconnecting stops the effects', async () => {
  const connection = makeConnection();
  const queue = createQueue('leaving', { id: 'voice' }, connection);
  queue.playEffect('horn', pcm(1000, 100));
  queue.stop();
  assert.equal(queue.soundpadPlayer.active, false);
  assert.deepEqual(getGuildPlaybackSnapshot('leaving').soundpad.activeEffects, []);
  assert.equal(getGuildPlaybackSnapshot('leaving').voiceChannelId, null);
});

test('playing a sound joins the channel first, and only when the bot is in none', async t => {
  const voicePath = require.resolve('../src/music/voice-connection-service.ts');
  const { VoiceConnectionServiceError } = require(voicePath);
  const joins = [];
  let connection;
  const original = require.cache[voicePath].exports;
  require.cache[voicePath].exports = { VoiceConnectionServiceError, connectToVoiceChannelById: async (_client, guildId, channelId) => {
    joins.push(channelId);
    if (channelId === '403') throw new VoiceConnectionServiceError('MISSING_VOICE_PERMISSIONS', 403, 'no');
    connection = makeConnection('connecting');
    return { queue: createQueue(guildId, { id: channelId }, connection) };
  } };
  delete require.cache[require.resolve('../src/music/soundpad-service.ts')];
  const { playSound } = require('../src/music/soundpad-service.ts');
  const { getQueue } = require('../src/music/queue-manager.ts');
  t.after(() => { require.cache[voicePath].exports = original; delete require.cache[require.resolve('../src/music/soundpad-service.ts')]; getQueue('77')?.stop(); });
  const play = (fields, timeout) => playSound({}, { guildId: '77', soundId: 'horn', pcm: pcm(1000, 5), gain: 1, ...fields }, timeout);

  assert.equal((await play({ pcm: Buffer.alloc(3), voiceChannelId: '5' })).code, 'INVALID_PCM');
  assert.equal((await play({})).code, 'VOICE_CHANNEL_REQUIRED');
  assert.deepEqual(joins, []);
  assert.equal((await play({ voiceChannelId: '403' })).code, 'MISSING_VOICE_PERMISSIONS');

  // Never becomes ready: the bot must not stay behind in the channel.
  assert.equal((await play({ voiceChannelId: '5' }, 30)).code, 'VOICE_CONNECTION_FAILED');
  assert.equal(getQueue('77'), undefined);
  assert.equal(connection.state.status, 'destroyed');

  const playing = play({ voiceChannelId: '5' });
  await until(() => getQueue('77'), 'bot did not join');
  assert.deepEqual(getQueue('77').soundpad.getSnapshot().activeEffects, []);
  connection.become('ready');
  assert.equal((await playing).ok, true);
  await until(() => connection.packets.includes(1000), 'effect was not sent after joining');

  // Already connected: plays there, whatever channel is selected in the dashboard.
  joins.length = 0;
  assert.equal((await play({ voiceChannelId: '6' })).ok, true);
  assert.deepEqual(joins, []);
  assert.equal(getQueue('77').voiceChannel.id, '5');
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
  const connection = Object.assign(new EventEmitter(), { state: { status: 'ready' }, subscribe: () => ({}), destroy() {} });
  const queue = createQueue('4321', { id: 'voice' }, connection);
  queue.player = { state: { status: 'autopaused' }, play() { this.state.status = 'playing'; }, stop() {} };
  t.after(async () => {
    queue.stop();
    await app.close();
    if (previousToken === undefined) delete process.env.BOT_API_TOKEN;
    else process.env.BOT_API_TOKEN = previousToken;
  });
  await app.register(async scope => { await registerBotApiAuth(scope); await registerSoundpadRoutes(scope, { client: { isReady: () => false } }); });

  const post = (url, payload, type = 'application/octet-stream') => app.inject({ method: 'POST', url, payload, headers: { authorization: 'Bearer test-token', 'content-type': type } });
  const play = '/guilds/4321/soundpad/play?soundId=horn';
  assert.equal((await app.inject({ method: 'POST', url: play, payload: pcm(1) })).statusCode, 401);

  const refused = await post(play, pcm(1000));
  assert.equal(refused.statusCode, 409);
  assert.equal(refused.json().error.code, 'SOUNDPAD_BUSY');
  const elsewhere = '/guilds/999/soundpad/play?soundId=horn';
  assert.equal((await post(elsewhere, pcm(1))).json().error.code, 'VOICE_CHANNEL_REQUIRED');
  assert.equal((await post(`${elsewhere}&voiceChannelId=x`, pcm(1))).statusCode, 400);
  assert.equal((await post(`${elsewhere}&voiceChannelId=5`, pcm(1))).json().error.code, 'BOT_NOT_READY');
  assert.equal((await post('/guilds/999/soundpad/volume', '{"volume":30}', 'application/json')).json().error.code, 'NOT_CONNECTED');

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
