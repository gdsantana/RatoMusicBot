// Regenerates apps/web/assets/soundpad. Run: node apps/web/scripts/generate-default-sounds.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const RATE = 48_000;
const out = new URL("../assets/soundpad/", import.meta.url);

// Deterministic noise, so running the script again yields identical files.
let seed = 1;
const noise = () => {
  seed = (seed * 16_807) % 2_147_483_647;
  return (seed / 2_147_483_647) * 2 - 1;
};
const saw = (phase) => 2 * (phase - Math.floor(phase + 0.5));
const sine = (phase) => Math.sin(2 * Math.PI * phase);
/** Oscillator whose frequency may change over time. */
const osc = (wave, frequency) => {
  let phase = 0;
  return (t) => wave((phase += frequency(t) / RATE));
};
const decay = (t, start, rate) => (t < start ? 0 : Math.exp(-(t - start) * rate));

function render(id, seconds, sample) {
  const frames = Math.round(seconds * RATE);
  const values = Float64Array.from({ length: frames }, (_, i) => {
    const t = i / RATE;
    // Short edges avoid clicks.
    return sample(t) * Math.min(1, t / 0.004, (seconds - t) / 0.02);
  });
  const peak = values.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  const wav = Buffer.alloc(44 + frames * 4);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + frames * 4, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(frames * 4, 40);
  values.forEach((value, i) => {
    const pcm = Math.round((value / peak) * 26_000);
    wav.writeInt16LE(pcm, 44 + i * 4);
    wav.writeInt16LE(pcm, 46 + i * 4);
  });
  writeFileSync(new URL(`${id}.wav`, out), wav);
}

mkdirSync(out, { recursive: true });

const horn = [311, 392, 466].map((f) => osc(saw, (t) => f * (1 - 0.12 * Math.exp(-t * 40))));
render("airhorn", 1.1, (t) => {
  const gate = t < 0.16 || (t > 0.22 && t < 0.38) || t > 0.44 ? 1 : 0;
  return gate * Math.tanh(horn.reduce((sum, wave) => sum + wave(t), 0));
});

const chime = [osc(sine, () => 988), osc(sine, () => 1319)];
render("correct", 0.7, (t) => chime[0](t) * decay(t, 0, 12) + chime[1](t) * decay(t, 0.1, 6));

const buzz = [osc(saw, () => 110), osc(saw, () => 116)];
render("wrong", 0.8, (t) => Math.tanh(2 * (buzz[0](t) + buzz[1](t))));

const toms = [osc(sine, (t) => 120 + 110 * decay(t, 0, 25)), osc(sine, (t) => 80 + 90 * decay(t, 0.18, 25))];
let previous = 0;
render("rimshot", 1.3, (t) => {
  const white = noise();
  const hiss = white - previous; // crude high-pass for the cymbal
  previous = white;
  return toms[0](t) * decay(t, 0, 14) + toms[1](t) * decay(t, 0.18, 14) + 0.5 * white * decay(t, 0.18, 40) + 0.6 * hiss * decay(t, 0.45, 5);
});

const notes = [[0, 233], [0.4, 220], [0.8, 208], [1.2, 196]];
const trombone = osc(saw, (t) => {
  const [start, frequency] = notes.findLast(([from]) => t >= from);
  const wobble = start === 1.2 ? 1 + 0.03 * Math.sin(2 * Math.PI * 5 * t) - 0.05 * (t - 1.2) : 1;
  return frequency * wobble;
});
let muffled = 0;
render("sad-trombone", 2.2, (t) => {
  muffled += 0.12 * (trombone(t) - muffled); // low-pass softens the saw
  const start = notes.findLast(([from]) => t >= from)[0];
  return muffled * Math.min(1, (t - start) / 0.03) * (start === 1.2 ? decay(t, 1.2, 1.5) : decay(t, start, 2));
});

const beam = osc(saw, (t) => 180 + 1900 * Math.exp(-t * 9));
render("laser", 0.5, (t) => beam(t) * decay(t, 0, 6));
