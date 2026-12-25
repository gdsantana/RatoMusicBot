import { ApiError, toApiError } from "@/lib/fetch-json";
import { MAX_SOURCE_BYTES } from "@/lib/soundpad/limits";
import { CHANNELS, encodeWav, MAX_DURATION_MS, SAMPLE_RATE } from "@/lib/soundpad/wav";
import type { SoundpadSound } from "@/types/soundpad";

const MAX_FRAMES = (MAX_DURATION_MS / 1000) * SAMPLE_RATE;
// MP3 and AAC add padding, so a file trimmed to exactly the limit decodes slightly longer.
const PADDING_FRAMES = SAMPLE_RATE / 10;
// Far above the limit because some headers only allow an estimate; the exact check comes after decoding.
const MAX_ESTIMATED_SECONDS = 60;
const ESTIMATE_TIMEOUT_MS = 5_000;
const UPLOAD_TIMEOUT_MS = 60_000;

/**
 * Reads the duration without decoding: a small compressed file can still hold many minutes of audio.
 * Returns null when unknown. Browser recordings report Infinity, and some browsers may not preload metadata.
 */
function estimateDuration(file: File): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const finish = (settle: () => void) => { clearTimeout(timer); URL.revokeObjectURL(url); settle(); };
    const timer = setTimeout(() => finish(() => resolve(null)), ESTIMATE_TIMEOUT_MS);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish(() => resolve(Number.isFinite(audio.duration) ? audio.duration : null));
    audio.onerror = () => finish(() => reject(new ApiError("The browser could not read the file", "DECODE_FAILED", 0)));
    audio.src = url;
  });
}

/** Decodes any audio file the browser supports into the WAV layout the server accepts. */
export async function convertToWav(file: File): Promise<Uint8Array<ArrayBuffer>> {
  if (file.size > MAX_SOURCE_BYTES) throw new ApiError("Source file is too large", "SOURCE_TOO_LARGE", 0);
  const estimate = await estimateDuration(file);
  if (estimate !== null && estimate > MAX_ESTIMATED_SECONDS) throw new ApiError("Sound is too long", "SOUND_TOO_LONG", 0);

  let decoded: AudioBuffer;
  try {
    // decodeAudioData resamples to the rate of its context.
    decoded = await new OfflineAudioContext(CHANNELS, 1, SAMPLE_RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new ApiError("The browser could not decode the file", "DECODE_FAILED", 0);
  }
  if (decoded.length === 0) throw new ApiError("The file has no audio", "DECODE_FAILED", 0);
  if (decoded.length > MAX_FRAMES + PADDING_FRAMES) throw new ApiError("Sound is too long", "SOUND_TOO_LONG", 0);

  // Rendering applies the standard up/down-mix, so mono and surround files become stereo.
  const context = new OfflineAudioContext(CHANNELS, Math.min(decoded.length, MAX_FRAMES), SAMPLE_RATE);
  const source = context.createBufferSource();
  source.buffer = decoded;
  source.connect(context.destination);
  source.start();
  return encodeWav(toPcm16(await context.startRendering()));
}

function toPcm16(audio: AudioBuffer): Uint8Array {
  const pcm = new DataView(new ArrayBuffer(audio.length * CHANNELS * 2));
  for (let channel = 0; channel < CHANNELS; channel++) {
    const samples = audio.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) {
      pcm.setInt16((i * CHANNELS + channel) * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
    }
  }
  return new Uint8Array(pcm.buffer);
}

/** XMLHttpRequest because fetch does not report upload progress. */
export function uploadSound(url: string, input: { category: string; name: string; wav: Uint8Array<ArrayBuffer> }, onProgress: (percent: number) => void): Promise<SoundpadSound> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${url}?${new URLSearchParams({ category: input.category, name: input.name })}`);
    request.setRequestHeader("Content-Type", "audio/wav");
    request.responseType = "json";
    request.timeout = UPLOAD_TIMEOUT_MS;
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100)); };
    request.onload = () => {
      if (request.status === 201 && request.response?.ok) resolve(request.response.data.sound);
      // A proxy in front of the dashboard may refuse the body without our JSON.
      else if (request.status === 413) reject(new ApiError("Sound is too large", "SOUND_TOO_LARGE", 413));
      else reject(toApiError(request.response, request.status));
    };
    request.onerror = () => reject(new ApiError("Network error", null, 0));
    request.ontimeout = () => reject(new ApiError("Upload timed out", null, 0));
    request.send(input.wav);
  });
}
