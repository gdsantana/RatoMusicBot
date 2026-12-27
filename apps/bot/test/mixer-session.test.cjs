const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const prism = require('prism-media');
const { StreamType } = require('@discordjs/voice');
const { FRAME_BYTES } = require('./support.cjs');

// The sources deliver PCM, so a test can choose exactly which frames arrive and when.
prism.opus.OggDemuxer = PassThrough;
prism.opus.Decoder = PassThrough;
const { MixerSession } = require('../src/music/mixer/mixer-session.ts');
const { mixPcmFrame } = require('../src/music/mixer/pcm-mixer.ts');

const frame = value => { const pcm = Buffer.alloc(FRAME_BYTES); for (let offset = 0; offset < pcm.length; offset += 2) pcm.writeInt16LE(value, offset); return pcm; };
const tick = async (times = 1) => { for (let i = 0; i < times; i++) await new Promise(setImmediate); };
/** A session with one controllable source per track. A track in `pending` never opens. */
function makeSession(t, ids, pending = []) {
  const sources = {};
  const signals = {};
  const errors = [];
  const session = new MixerSession({
    createStream: async ({ title }, signal) => {
      signals[title] = signal;
      if (pending.includes(title)) return new Promise(() => {});
      return { stream: sources[title] = new PassThrough(), type: StreamType.OggOpus };
    },
    tracks: ids.map(id => ({ id, song: { title: id } })),
  });
  session.on('error', error => errors.push(error.message));
  t.after(() => session.stop());
  return { errors, session, signals, sources };
}

test('the mix keeps the gain of each song and lowers everything instead of distorting', () => {
  const limiter = { gain: 1 };
  const mix = inputs => mixPcmFrame(inputs.map(([value, gain]) => ({ frame: frame(value), gain })), limiter);
  assert.equal(mix([[10000, 1], [10000, 0.25]]).readInt16LE(0), 12500);
  const loud = mix([[30000, 1], [30000, 1], [-10000, 1]]);
  assert.deepEqual([loud.readInt16LE(0), loud.readInt16LE(FRAME_BYTES - 2)], [32767, 32767]);
  assert.equal(mix([[-32768, 2]]).readInt16LE(0), -32767);
  // The volume comes back slowly after a peak, without jumps.
  const levels = Array.from({ length: 10 }, () => mix([[10000, 1]]).readInt16LE(0));
  assert.ok(levels[0] > 5000 && levels[0] < 6000, `${levels[0]}`);
  assert.deepEqual([levels, levels.at(-1)], [[...levels].sort((a, b) => a - b), 10000]);
});

test('songs start together, only when every one has a complete frame', async t => {
  const { session, sources } = makeSession(t, ['a', 'b']);
  const starting = session.start();
  await tick();
  sources.a.write(frame(1000).subarray(0, 1000));
  sources.b.write(frame(1000));
  await tick();
  assert.equal(session.state, 'starting');
  sources.a.write(frame(1000).subarray(1000));
  await starting;
  assert.equal(session.state, 'playing');
});

test('frames that arrive late are dropped, so the songs stay in sync', async t => {
  const { session, sources } = makeSession(t, ['a', 'b']);
  const starting = session.start();
  await tick();
  sources.a.write(frame(1000));
  sources.b.write(frame(1000));
  await starting;
  await tick(10);
  session.pauseTrack('a');
  const track = session.tracks.get('a');
  const late = track.lostFrames;
  assert.ok(late > 0);
  sources.a.write(Buffer.concat([...Array.from({ length: late }, () => frame(2000)), frame(3000)]));
  await tick();
  assert.deepEqual(track.frames.map(pcm => pcm.readInt16LE(0)), [3000]);
});

test('a song that fails is reported and does not stop the others', async t => {
  const { errors, session, sources } = makeSession(t, ['a', 'b']);
  const starting = session.start();
  await tick();
  for (const id of ['a', 'b']) sources[id].write(frame(1000));
  await starting;
  sources.a.destroy(new Error('source failed'));
  await tick();
  assert.deepEqual(errors, ['source failed']);
  assert.deepEqual(session.getSnapshot().map(({ id, status }) => [id, status]), [['a', 'error'], ['b', 'playing']]);
  assert.equal(session.state, 'playing');

  const adding = session.addTrack({ id: 'c', song: { title: 'c' } });
  await tick();
  sources.c.end();
  await assert.rejects(adding);
  assert.deepEqual([...session.tracks.keys()], ['a', 'b']);
});

test('a start that fails or is canceled closes every source, even those still opening', async t => {
  const failing = makeSession(t, ['bad', 'slow'], ['slow']);
  const starting = failing.session.start();
  await tick();
  failing.sources.bad.end();
  await assert.rejects(starting, /encerrou antes do primeiro frame/);
  assert.deepEqual([failing.session.state, failing.signals.slow.aborted], ['failed', true]);

  const canceled = makeSession(t, ['slow'], ['slow']);
  const canceling = canceled.session.start();
  await tick();
  canceled.session.stop();
  await assert.rejects(canceling, /interrompido durante a inicialização/);
  assert.equal(canceled.signals.slow.aborted, true);
});
