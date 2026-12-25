export const SAMPLE_RATE = 48_000;
export const CHANNELS = 2;
export const BYTES_PER_SECOND = SAMPLE_RATE * CHANNELS * 2;
export const MAX_DURATION_MS = 10_000;
export const MAX_WAV_BYTES = 2 * 1024 * 1024;

const MAX_PCM_BYTES = (MAX_DURATION_MS / 1000) * BYTES_PER_SECOND;

export type WavErrorCode = "INVALID_WAV" | "UNSUPPORTED_WAV" | "SOUND_TOO_LONG";

export class WavError extends Error {
  constructor(readonly code: WavErrorCode) {
    super(code);
  }
}

/** Accepts only s16le 48 kHz stereo WAV and returns its samples without the header. */
export function parseWav(bytes: Uint8Array): { durationMs: number; pcm: Uint8Array } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));

  if (bytes.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new WavError("INVALID_WAV");

  let hasFormat = false;
  for (let offset = 12; offset + 8 <= bytes.byteLength; ) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + size > bytes.byteLength) throw new WavError("INVALID_WAV");

    if (id === "fmt ") {
      if (size < 16) throw new WavError("INVALID_WAV");
      const supported = view.getUint16(start, true) === 1 && view.getUint16(start + 2, true) === CHANNELS &&
        view.getUint32(start + 4, true) === SAMPLE_RATE && view.getUint16(start + 14, true) === 16;
      if (!supported) throw new WavError("UNSUPPORTED_WAV");
      hasFormat = true;
    } else if (id === "data") {
      if (!hasFormat || size === 0 || size % (CHANNELS * 2) !== 0) throw new WavError("INVALID_WAV");
      if (size > MAX_PCM_BYTES) throw new WavError("SOUND_TOO_LONG");
      return { durationMs: Math.max(1, Math.round((size / BYTES_PER_SECOND) * 1000)), pcm: bytes.subarray(start, start + size) };
    }
    // Chunks are padded to an even size.
    offset = start + size + (size % 2);
  }

  throw new WavError("INVALID_WAV");
}

/** Wraps s16le 48 kHz stereo samples in the only WAV layout parseWav accepts. */
export function encodeWav(pcm: Uint8Array): Uint8Array<ArrayBuffer> {
  const wav = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(wav.buffer);
  const tag = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) wav[offset + i] = text.charCodeAt(i); };

  tag(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, CHANNELS, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, BYTES_PER_SECOND, true);
  view.setUint16(32, CHANNELS * 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  wav.set(pcm, 44);
  return wav;
}
