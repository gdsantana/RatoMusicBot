import { StreamType } from '@discordjs/voice';
import OpusScript from 'opusscript';
import prism from 'prism-media';
import { pipeline } from 'node:stream/promises';
import { setImmediate } from 'node:timers/promises';

import { logOperational } from '../logs/operational-log';
import { createDiscordYouTubeStream, getStreamHttpStatus } from './youtube-stream';

export const MAX_CLIP_START_MS = 10 * 60 * 1000;
export const MIN_CLIP_DURATION_MS = 500;
export const MAX_CLIP_DURATION_MS = 10_000;

const SAMPLES_PER_MS = 48;
const BYTES_PER_SAMPLE = 4;
// The decoder needs some earlier packets to reach the right output after a jump.
const PREROLL_SAMPLES = 80 * SAMPLES_PER_MS;
// Cutting in the middle of a sound clicks without a short fade.
const FADE_SAMPLES = 5 * SAMPLES_PER_MS;
// Below the 60 s that proxies in front of the dashboard usually wait.
const CLIP_TIMEOUT_MS = 50_000;
// Downloads share a limit with the music, so imports may use only part of it.
const MAX_CONCURRENT_CLIPS = 2;
// YouTube refuses some downloads at random, and a new attempt gets a new address.
const MAX_ATTEMPTS = 5;
let activeClips = 0;

export type YouTubeClipRequest = { videoId: string; startMs: number; durationMs: number };
export type YouTubeClipResult = { ok: true; pcm: Buffer } | { ok: false; code: 'IMPORT_BUSY' | 'START_AFTER_END' | 'YOUTUBE_FAILED' };

/** Downloads a video up to the end of the excerpt and returns it as s16le 48 kHz stereo. Shorter when the video ends first. */
export async function extractYouTubeClip(request: YouTubeClipRequest, timeoutMs = CLIP_TIMEOUT_MS): Promise<YouTubeClipResult> {
  if (activeClips >= MAX_CONCURRENT_CLIPS) return { ok: false, code: 'IMPORT_BUSY' };
  activeClips += 1;
  try {
    const pcm = await readClipWithRetry(request, AbortSignal.timeout(timeoutMs));
    if (!pcm.length) return { ok: false, code: 'START_AFTER_END' };
    fadeEdges(pcm);
    return { ok: true, pcm };
  } catch (error) {
    logOperational({ videoId: request.videoId, level: 'warn', stage: 'soundpad', code: 'YOUTUBE_CLIP_FAILED', message: error instanceof Error ? error.message : String(error) });
    return { ok: false, code: 'YOUTUBE_FAILED' };
  } finally {
    activeClips -= 1;
  }
}

async function readClipWithRetry(request: YouTubeClipRequest, signal: AbortSignal): Promise<Buffer> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await readClip(request, signal);
    } catch (error) {
      if (attempt === MAX_ATTEMPTS || signal.aborted || getStreamHttpStatus(error) !== 403) throw error;
    }
  }
}

async function readClip({ videoId, startMs, durationMs }: YouTubeClipRequest, signal: AbortSignal): Promise<Buffer> {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const info = await createDiscordYouTubeStream({ title: videoId, url, duration: '', requester: 'soundpad' }, signal);
  const demuxer = info.type === StreamType.WebmOpus ? new prism.opus.WebmDemuxer() : info.type === StreamType.OggOpus ? new prism.opus.OggDemuxer() : null;
  if (!demuxer) {
    info.stream.destroy();
    throw new Error(`Formato de áudio não suportado: ${info.type}`);
  }

  const start = startMs * SAMPLES_PER_MS;
  const end = start + durationMs * SAMPLES_PER_MS;
  const chunks: Buffer[] = [];
  let position = 0;
  const decoder = new OpusScript(48000, 2, OpusScript.Application.AUDIO);
  try {
    await pipeline(info.stream, demuxer, async (packets: AsyncIterable<Buffer>) => {
      for await (const packet of packets) {
        const packetStart = position;
        position += getOpusPacketSamples(packet);
        // Decoding minutes of audio just to discard it would delay the music being mixed in this process.
        if (position <= start - PREROLL_SAMPLES) continue;
        const pcm = decoder.decode(packet);
        const from = Math.max(0, start - packetStart) * BYTES_PER_SAMPLE;
        const to = (end - packetStart) * BYTES_PER_SAMPLE;
        if (from < pcm.length) chunks.push(pcm.subarray(from, to));
        if (position >= end) return;
        // Lets the music send its frames between packets.
        await setImmediate();
      }
    }, { signal });
  } catch (error) {
    // Leaving the loop early closes the download, which the pipeline may report as an error.
    if (position < end) throw error;
  } finally {
    info.stream.destroy();
    decoder.delete();
  }
  return Buffer.concat(chunks);
}

/** Duration declared in the packet header (RFC 6716, section 3.1), in samples at 48 kHz. */
export function getOpusPacketSamples(packet: Buffer): number {
  if (!packet.length) return 0;
  const config = packet[0] >> 3;
  const frameMs = config < 12 ? [10, 20, 40, 60][config & 3] : config < 16 ? [10, 20][config & 1] : [2.5, 5, 10, 20][config & 3];
  const countCode = packet[0] & 3;
  const frames = countCode === 0 ? 1 : countCode < 3 ? 2 : (packet[1] ?? 0) & 63;
  return frameMs * frames * SAMPLES_PER_MS;
}

function fadeEdges(pcm: Buffer): void {
  const samples = pcm.length / BYTES_PER_SAMPLE;
  const length = Math.min(FADE_SAMPLES, Math.floor(samples / 2));
  for (let i = 0; i < length; i++) {
    for (const sample of [i, samples - 1 - i]) {
      for (const offset of [sample * BYTES_PER_SAMPLE, sample * BYTES_PER_SAMPLE + 2]) {
        pcm.writeInt16LE(Math.round(pcm.readInt16LE(offset) * (i / length)), offset);
      }
    }
  }
}
