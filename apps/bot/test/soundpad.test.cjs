const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const prism = require('prism-media');
const OpusScript = require('opusscript');
const { StreamType } = require('@discordjs/voice');
const { FRAME_BYTES: FRAME, joins, makeClient, makeConnection, startBot, until } = require('./support.cjs');

// The packets carry PCM instead of Opus, so the tests can check sample values.
prism.opus.OggDemuxer = PassThrough;
prism.opus.Decoder = PassThrough;
OpusScript.prototype.encode = pcm => Buffer.from(pcm);

const pcm = (value, frames = 1) => {
  const buffer = Buffer.alloc(FRAME * frames);
  for (let offset = 0; offset < buffer.length; offset += 2) buffer.writeInt16LE(value, offset);
  return buffer;
};
/** The value of each frame sent to the voice channel. */
const heard = connection => connection.packets.filter(packet => packet.length === FRAME).map(packet => packet.readInt16LE(0));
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
  const queue = createQueue('soundpad-queue', { id: 'voice' }, makeConnection());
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

const withLongMusic = t => {
  const exported = require.cache[streamPath].exports;
  exported.createDiscordYouTubeStream = async () => { const stream = new PassThrough({ highWaterMark: FRAME * 1000 }); stream.write(pcm(10000, 900)); return { type: StreamType.OggOpus, stream }; };
  t.after(() => { exported.createDiscordYouTubeStream = createStream; });
};

test('effects play without music, leave the queue idle and end with the connection', async () => {
  const connection = makeConnection();
  const queue = createQueue('alone', { id: 'voice' }, connection);
  assert.equal(queue.playEffect('horn', pcm(1000, 10), 0.5).ok, true);
  assert.equal(queue.playEffect('horn', pcm(200, 10)).ok, true);
  const snapshot = getGuildPlaybackSnapshot('alone');
  assert.deepEqual([snapshot.status, snapshot.currentSong, snapshot.soundpad.activeEffects.length], ['idle', null, 2]);
  await until(() => heard(connection).length >= 10, 'effect was not sent');
  assert.deepEqual(heard(connection).slice(0, 10), Array(10).fill(700));
  await until(() => !queue.soundpadPlayer.active, 'player did not finish');
  assert.equal(queue.player.state.status, 'idle');

  // Works again after the first one ended.
  connection.packets.length = 0;
  queue.playEffect('horn', pcm(300, 100));
  await until(() => heard(connection).includes(300), 'second effect was not sent');
  queue.stop();
  assert.deepEqual([queue.soundpadPlayer.active, getGuildPlaybackSnapshot('alone').soundpad.activeEffects], [false, []]);
});

test('an effect started before the music continues over it, and its end does not skip the song', async t => {
  withLongMusic(t);
  const connection = makeConnection();
  const queue = createQueue('handover', { id: 'voice' }, connection);
  t.after(() => queue.stop());
  queue.playEffect('horn', pcm(1000, 40));
  await until(() => heard(connection).includes(1000), 'effect was not sent');
  await queue.playGroup([{ song: makeSong('A'), volume: 100 }]);
  await until(() => heard(connection).some(value => value > 8000 && value !== 10000), 'effect was not mixed over the music');
  assert.equal(queue.soundpadPlayer.active, false);
  await until(() => heard(connection).at(-1) === 10000, 'music did not recover its volume');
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
  await until(() => heard(connection).includes(1000) && !queue.soundpadPlayer.active, 'effect did not play while loading');
  assert.equal(queue.currentSong.title, 'A');
  release();
  await started;
  await until(() => heard(connection).includes(10000), 'song did not start');
});

test('effects play over paused music without resuming or losing it', async t => {
  withLongMusic(t);
  const connection = makeConnection();
  const queue = createQueue('paused', { id: 'voice' }, connection);
  t.after(() => queue.stop());
  await queue.playGroup([{ song: makeSong('A'), volume: 100 }]);
  await until(() => heard(connection).includes(10000), 'song did not start');
  queue.pause();
  connection.packets.length = 0;
  assert.equal(queue.playEffect('horn', pcm(1000, 5)).ok, true);
  await until(() => heard(connection).includes(1000) && !queue.soundpadPlayer.active, 'effect did not play while paused');
  assert.equal(heard(connection).includes(10000), false);
  assert.equal(getGuildPlaybackSnapshot('paused').status, 'paused');
  assert.equal(queue.resume(), true);
  await until(() => heard(connection).includes(10000), 'music did not resume');
  assert.equal(queue.currentSong.title, 'A');
});

test('playing a sound joins the channel first, and only when the bot is in none', async t => {
  const { playSound } = require('../src/music/soundpad-service.ts');
  const { getQueue } = require('../src/music/queue-manager.ts');
  const client = makeClient();
  joins.length = 0;
  joins.status = 'connecting';
  t.after(() => { joins.status = 'ready'; getQueue('10')?.stop(); });
  const play = (fields, timeout) => playSound(client, { guildId: '10', soundId: 'horn', pcm: pcm(1000, 5), gain: 1, ...fields }, timeout);

  assert.equal((await play({ pcm: Buffer.alloc(3), voiceChannelId: '20' })).code, 'INVALID_PCM');
  assert.equal((await play({})).code, 'VOICE_CHANNEL_REQUIRED');
  client.granted.delete('Speak');
  assert.equal((await play({ voiceChannelId: '20' })).code, 'MISSING_VOICE_PERMISSIONS');
  client.granted.add('Speak');
  assert.equal(joins.length, 0);

  // Never becomes ready: the bot must not stay behind in the channel.
  assert.equal((await play({ voiceChannelId: '20' }, 30)).code, 'VOICE_CONNECTION_FAILED');
  assert.deepEqual([getQueue('10'), joins[0].connection.state.status], [undefined, 'destroyed']);

  const playing = play({ voiceChannelId: '20' });
  await until(() => getQueue('10'), 'bot did not join');
  assert.deepEqual(getQueue('10').soundpad.getSnapshot().activeEffects, []);
  joins[1].connection.become('ready');
  assert.equal((await playing).ok, true);
  await until(() => heard(joins[1].connection).includes(1000), 'effect was not sent after joining');

  // Someone asked for a song while the bot was still joining: that session is not ours to close.
  getQueue('10').stop();
  const late = play({ voiceChannelId: '20' }, 30);
  await until(() => getQueue('10'), 'bot did not join');
  const queue = getQueue('10');
  queue.songs.push(makeSong('waiting'));
  assert.equal((await late).code, 'VOICE_CONNECTION_FAILED');
  assert.equal(getQueue('10'), queue);
  joins[2].connection.become('ready');

  // Already connected: plays there, whatever channel is selected in the dashboard.
  assert.equal((await play({ voiceChannelId: '21' })).ok, true);
  assert.deepEqual([joins.length, getQueue('10').voiceChannel.id], [3, '20']);
});

test('the soundpad API validates every request and reports refusals as conflicts', async t => {
  const { getQueue } = require('../src/music/queue-manager.ts');
  const bot = await startBot(t);
  const send = (url, body, type = 'application/octet-stream') => bot.post(url, body, { 'content-type': type });
  const play = '/guilds/10/soundpad/play?soundId=horn';
  const volume = '/guilds/10/soundpad/volume';
  const code = ({ body, status }) => [status, body.error?.code];
  assert.deepEqual((await bot.state()).soundpad, { activeEffects: [], volume: 100 });
  assert.deepEqual(code(await send(play, pcm(1))), [409, 'VOICE_CHANNEL_REQUIRED']);
  assert.equal((await send(`${play}&voiceChannelId=x`, pcm(1))).status, 400);
  assert.deepEqual(code(await bot.post(volume, { volume: 30 })), [409, 'NOT_CONNECTED']);

  await bot.post('/guilds/10/channels/20/join');
  for (const body of [Buffer.alloc(0), Buffer.alloc(5)]) assert.equal((await send(play, body)).status, 400);
  for (const url of [`${play}&gain=2`, '/guilds/10/soundpad/play?soundId=..%2Fx']) assert.equal((await send(url, pcm(1))).status, 400, url);
  assert.equal((await send(play, '{}', 'application/json')).status, 400);
  assert.equal((await send(play, Buffer.alloc(2 * 1024 * 1024 + 4))).status, 413);
  assert.deepEqual((await bot.state()).soundpad.activeEffects, []);

  // A full 10 s effect is above Fastify's default body limit.
  assert.equal((await send(`${play}&gain=0.5`, pcm(1000, 500))).status, 200);
  await until(() => heard(bot.connection).includes(500), 'the gain was not applied');
  assert.equal((await bot.post(volume, { volume: 101 })).status, 400);
  assert.equal((await bot.post(volume, { volume: 30 })).status, 200);
  await until(() => heard(bot.connection).includes(150), 'the volume was not applied');
  // Between two songs nothing reads the effects.
  const { player } = getQueue('10');
  const idle = player.state;
  Object.defineProperty(player, 'state', { configurable: true, value: { status: 'buffering' } });
  assert.deepEqual(code(await send(play, pcm(1))), [409, 'SOUNDPAD_BUSY']);
  delete player.state;
  assert.equal(player.state, idle);
  await send(play, pcm(1, 100));
  await send(play, pcm(1, 100));
  assert.deepEqual(code(await send(play, pcm(1))), [409, 'EFFECT_LIMIT']);
  assert.deepEqual([(await bot.state()).soundpad.volume, (await bot.state()).soundpad.activeEffects.length], [30, 3]);
});
