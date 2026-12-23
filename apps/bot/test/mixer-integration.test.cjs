const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const prism = require('prism-media');
const { StreamType } = require('@discordjs/voice');

// Feed PCM through the session's normal demux/decode pipeline without external media tools.
class FakePassThrough extends PassThrough {}
prism.opus.OggDemuxer = FakePassThrough;
prism.opus.WebmDemuxer = FakePassThrough;
prism.opus.Decoder = FakePassThrough;

const frame = value => {
  const pcm = Buffer.alloc(3840);
  for (let offset = 0; offset < pcm.length; offset += 2) pcm.writeInt16LE(value, offset);
  return pcm;
};
const song = id => ({ title: id, url: `https://example.test/${id}`, duration: '1:00', requester: 'test' });
const source = () => {
  const stream = new PassThrough();
  return { type: StreamType.OggOpus, stream };
};

test('MixerSession synchronizes local sources, applies per-track volume, isolates failures and aborts on stop', async () => {
  const { MixerSession } = await import('../src/music/mixer/mixer-session.ts');
  const streams = new Map();
  const errors = [];
  const session = new MixerSession({
    tracks: [{ id: 'a', song: song('a'), volume: 100 }, { id: 'b', song: song('b'), volume: 50 }],
    createStream: async track => { const info = source(); streams.set(track.title, info.stream); return info; },
  });
  session.on('error', error => errors.push(error));

  const starting = session.start();
  await new Promise(resolve => setImmediate(resolve));
  streams.get('a').write(frame(10000));
  streams.get('b').write(frame(10000));
  const resource = await starting;
  assert.ok(resource);
  assert.equal(session.state, 'playing');
  assert.equal(streams.size, 2);

  session.setVolume('b', 25);
  assert.equal(session.tracks.get('b').targetGain, 0.25);
  streams.get('a').destroy(new Error('source a failed'));
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(errors.length >= 1);
  assert.equal(session.tracks.get('b').ended, false);

  session.stop();
  assert.equal(session.state, 'stopped');
  assert.equal(session.tracks.get('a').abort.signal.aborted, true);
  assert.equal(session.tracks.get('b').abort.signal.aborted, true);
});

test('adding a track waits for its first frame and rolls it back when its source fails', async t => {
  const { MixerSession } = await import('../src/music/mixer/mixer-session.ts');
  const streams = new Map();
  const session = new MixerSession({
    tracks: [{ id: 'base', song: song('base') }],
    createStream: async track => { const info = source(); streams.set(track.title, info.stream); return info; },
  });
  t.after(() => session.stop());
  const starting = session.start();
  await new Promise(resolve => setImmediate(resolve));
  streams.get('base').write(frame(10000));
  await starting;
  const adding = session.addTrack({ id: 'bad', song: song('bad') });
  await new Promise(resolve => setImmediate(resolve));
  streams.get('bad').end();
  await assert.rejects(adding);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([...session.tracks.keys()], ['base']);
});

test('falha antes do primeiro frame interrompe o início sem aguardar outras fontes', async () => {
  const { MixerSession } = await import('../src/music/mixer/mixer-session.ts');
  let resolveSlow;
  const session = new MixerSession({
    tracks: [{ id: 'bad', song: song('bad') }, { id: 'slow', song: song('slow') }],
    createStream: async track => {
      if (track.title === 'slow') return new Promise(resolve => { resolveSlow = resolve; });
      const info = source();
      queueMicrotask(() => info.stream.end());
      return info;
    },
  });
  await assert.rejects(session.start(), /encerrou antes do primeiro frame/);
  assert.equal(session.state, 'failed');
  assert.equal(session.tracks.get('slow').abort.signal.aborted, true);
  resolveSlow?.(source());
});

test('stop cancela start mesmo com abertura pendente', async () => {
  const { MixerSession } = await import('../src/music/mixer/mixer-session.ts');
  let signal;
  const session = new MixerSession({
    tracks: [{ id: 'a', song: song('a') }, { id: 'b', song: song('b') }],
    createStream: (_track, abortSignal) => { signal = abortSignal; return new Promise(() => {}); },
  });
  const starting = session.start();
  await new Promise(resolve => setImmediate(resolve));
  session.stop();
  await assert.rejects(starting, /interrompido durante a inicialização/);
  assert.equal(signal.aborted, true);
});

test('aguarda frame completo e descarta frames atrasados após underrun', async t => {
  const { MixerSession } = await import('../src/music/mixer/mixer-session.ts');
  const streams = new Map();
  const session = new MixerSession({
    tracks: [{ id: 'a', song: song('a') }, { id: 'b', song: song('b') }],
    createStream: async track => { const info = source(); streams.set(track.title, info.stream); return info; },
  });
  t.after(() => session.stop());
  const starting = session.start();
  await new Promise(resolve => setImmediate(resolve));
  streams.get('a').write(frame(1000).subarray(0, 1000));
  streams.get('b').write(frame(1000));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(session.state, 'starting');
  streams.get('a').write(frame(1000).subarray(1000));
  await starting;
  assert.equal(session.state, 'playing');

  const track = session.tracks.get('a');
  for (let index = 0; index < 10; index++) await new Promise(resolve => setImmediate(resolve));
  session.pauseTrack('a');
  const lostFrames = track.lostFrames;
  assert.ok(lostFrames > 0);
  streams.get('a').write(Buffer.concat([...Array.from({ length: lostFrames }, () => frame(2000)), frame(3000)]));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(track.frames.length, 1);
  assert.equal(track.lostFrames, 0);
  assert.equal(track.frames[0].readInt16LE(0), 3000);
});
