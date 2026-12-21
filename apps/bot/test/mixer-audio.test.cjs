const test = require('node:test');
const assert = require('node:assert/strict');

test('mixagem soma fontes, preserva ganho independente e limita picos', async () => {
  const { mixPcmFrame, PCM_FRAME_BYTES } = await import('../src/music/mixer/pcm-mixer.ts');
  const a = Buffer.alloc(PCM_FRAME_BYTES);
  const b = Buffer.alloc(PCM_FRAME_BYTES);
  for (let i = 0; i < PCM_FRAME_BYTES; i += 2) { a.writeInt16LE(10000, i); b.writeInt16LE(10000, i); }
  const limiter = { gain: 1 };
  const first = mixPcmFrame([{ frame: a, gain: 1 }, { frame: b, gain: 1 }], limiter);
  assert.ok(first.readInt16LE(0) <= 32767);
  assert.ok(first.readInt16LE(0) > 19000);
  const second = mixPcmFrame([{ frame: a, gain: 1 }, { frame: b, gain: 0.25 }], limiter);
  assert.equal(second.readInt16LE(0), 12500);
  const negative = Buffer.alloc(PCM_FRAME_BYTES);
  for (let i = 0; i < PCM_FRAME_BYTES; i += 2) negative.writeInt16LE(-32768, i);
  const clipped = mixPcmFrame([{ frame: negative, gain: 2 }], { gain: 1 });
  assert.equal(clipped.readInt16LE(0), -32767);
  assert.equal(clipped.readInt16LE(PCM_FRAME_BYTES - 2), -32767);
  const recovery = mixPcmFrame([{ frame: a, gain: 0.1 }], { gain: 0.5 });
  assert.ok(recovery.readInt16LE(0) > 500);
});
