const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const prism = require('prism-media');
const { StreamType } = require('@discordjs/voice');

prism.opus.OggDemuxer = PassThrough;
prism.opus.WebmDemuxer = PassThrough;
prism.opus.Decoder = PassThrough;
const pcm = Buffer.alloc(3840);
const makeSong = title => ({ title, url: `https://example.test/${title}`, duration: '1:00', requester: 'test' });
const streamPath = require.resolve('../src/music/youtube-stream.ts');
require.cache[streamPath] = { id: streamPath, filename: streamPath, loaded: true, exports: { createDiscordYouTubeStream: async () => {
  const stream = new PassThrough();
  queueMicrotask(() => stream.write(pcm));
  return { type: StreamType.OggOpus, stream };
}, getStreamHttpStatus: () => undefined } };
delete require.cache[require.resolve('../src/music/mixer/mixer-session.ts')];
delete require.cache[require.resolve('../src/music/queue-manager.ts')];
const { createQueue } = require('../src/music/queue-manager.ts');

const waitFor = async predicate => {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail('Timed out waiting for queue state');
};

test('queue and mixer groups preserve order and loop behavior through skip and player stop', async t => {
  const connection = Object.assign(new (require('node:events').EventEmitter)(), { subscribe: () => ({}), destroy() {} });
  const queue = createQueue('unified-queue', { id: 'voice' }, connection);
  t.after(() => queue.stop());
  await queue.playGroup([{ song: makeSong('A'), volume: 100 }]);
  queue.addSong(makeSong('B'));
  queue.addSong(makeSong('C'));
  await queue.promoteQueueItem(0, 35);
  assert.deepEqual(queue.mixer.tracks.map(track => [track.song.title, track.volume]), [['A', 100], ['B', 35]]);

  queue.setLoop('queue');
  queue.skip();
  await waitFor(() => queue.mixer?.tracks[0]?.song.title === 'C' && queue.mixer.status === 'playing');
  queue.skip();
  await waitFor(() => queue.mixer?.tracks[0]?.song.title === 'A' && queue.mixer.tracks[1]?.song.title === 'B' && queue.mixer.status === 'playing');
  assert.deepEqual(queue.mixer.tracks.map(track => [track.song.title, track.volume]), [['A', 100], ['B', 35]]);
  assert.equal(queue.songs[0].title, 'C');

  queue.setLoop('song');
  const oldSessionId = queue.mixer.id;
  queue.player.stop(true);
  await waitFor(() => queue.mixer?.id !== oldSessionId && queue.mixer?.tracks[0]?.song.title === 'A' && queue.mixer.status === 'playing');
  queue.skip();
  await waitFor(() => queue.currentSong?.title === 'C');
});

test('a single song exposes its mixer session over HTTP and playlist additions play alongside it', async t => {
  const resolver = require.resolve('../src/music/youtube-resolver.ts');
  const original = require.cache[resolver];
  require.cache[resolver] = { id: resolver, filename: resolver, loaded: true, exports: {
    resolveSong: async query => ({ song: makeSong(query), warnings: [] })
  } };
  const app = require('fastify')();
  const connection = Object.assign(new (require('node:events').EventEmitter)(), { subscribe: () => ({}), destroy() {} });
  const queue = createQueue('123', { id: '456' }, connection);
  t.after(async () => {
    queue.stop();
    await app.close();
    if (original) require.cache[resolver] = original;
    else delete require.cache[resolver];
  });
  await require('../src/api/routes/queue.ts').registerQueueRoutes(app);
  await require('../src/api/routes/mixer.ts').registerMixerRoutes(app, { client: {} });
  queue.addSong(makeSong('A'));
  await waitFor(() => queue.mixer?.status === 'playing');
  queue.addSong(makeSong('Next'));
  const readQueue = async () => (await app.inject({ method: 'GET', url: '/guilds/123/queue' })).json().data;
  const before = await readQueue();
  assert.equal(before.mixer.tracks.length, 1);
  assert.equal(before.mixer.tracks[0].song.title, before.currentSong.title);
  const resource = queue.player.state.resource;
  const result = await app.inject({
    method: 'POST', url: '/commands/mixer-add',
    payload: { guildId: '123', sessionId: before.mixer.id, query: 'B' }
  });
  assert.equal(result.statusCode, 200, result.body);
  const after = await readQueue();
  assert.equal(after.mixer.id, before.mixer.id);
  assert.equal(queue.player.state.resource, resource);
  assert.deepEqual(after.mixer.tracks.map(track => track.song.title), ['A', 'B']);
  assert.deepEqual(after.songs.map(song => song.title), ['Next']);
});
