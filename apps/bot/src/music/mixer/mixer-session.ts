import { createAudioResource, StreamType } from '@discordjs/voice';
import prism from 'prism-media';
import OpusScript from 'opusscript';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createDiscordYouTubeStream } from '../youtube-stream';
import type { Song } from '../queue-manager';
import { mixPcmFrame, PCM_FRAME_BYTES } from './pcm-mixer';
import { SoundpadChannel } from './soundpad-channel';

const DUCKED_MUSIC_GAIN = 0.7;
const GAIN_STEP = 0.08;
const approach = (current: number, target: number) => current + Math.sign(target - current) * Math.min(Math.abs(target - current), GAIN_STEP);

export type MixerSessionState = 'idle' | 'starting' | 'playing' | 'paused' | 'stopped' | 'failed';
export type MixerTrackInput = { id: string; song: Song; volume?: number; muted?: boolean };
type Track = MixerTrackInput & { frames: Buffer[]; partial: Buffer; lostFrames: number; consumed: boolean; gain: number; targetGain: number; muted: boolean; paused: boolean; ended: boolean; notified: boolean; error?: string; abort: AbortController; source?: Readable; decoder?: NodeJS.ReadableStream & { pause(): unknown; resume(): unknown }; ready?: () => void };
export type MixerSessionOptions = { tracks: MixerTrackInput[]; soundpad?: SoundpadChannel; onStateChange?: (state: MixerSessionState) => void; onTrackChange?: (track: ReturnType<MixerSession['getSnapshot']>[number]) => void; createStream?: typeof createDiscordYouTubeStream };

export class MixerSession {
  readonly tracks = new Map<string, Track>();
  readonly soundpad: SoundpadChannel;
  state: MixerSessionState = 'idle';
  resource: ReturnType<typeof createAudioResource> | null = null;
  private output: Readable | null = null;
  private limiter = { gain: 1 };
  private duck = 1;
  private stopped = false;
  private stopStart!: () => void;
  private readonly startStopped = new Promise<void>(resolve => { this.stopStart = resolve; });
  private listeners: Array<(error: Error) => void> = [];

  constructor(private readonly options: MixerSessionOptions) {
    this.soundpad = options.soundpad ?? new SoundpadChannel();
    for (const input of options.tracks) this.addTrackRecord(input);
  }
  on(event: 'error', listener: (error: Error) => void): this { if (event === 'error') this.listeners.push(listener); return this; }
  private emitError(error: Error): void { for (const listener of this.listeners) listener(error); }
  private setState(state: MixerSessionState): void { this.state = state; this.options.onStateChange?.(state); }
  private addTrackRecord(input: MixerTrackInput): Track {
    if (!input.id || this.tracks.has(input.id)) throw new Error(`Track inválida ou duplicada: ${input.id}`);
    const volume = input.volume ?? 100;
    if (!Number.isFinite(volume) || volume < 0 || volume > 100) throw new Error('Volume deve estar entre 0 e 100');
    const track: Track = { ...input, frames: [], partial: Buffer.alloc(0), lostFrames: 0, consumed: false, gain: volume / 100, targetGain: volume / 100, muted: input.muted ?? false, paused: false, ended: false, notified: false, abort: new AbortController() };
    this.tracks.set(input.id, track); return track;
  }
  private async open(track: Track): Promise<void> {
    try {
      const info = await (this.options.createStream ?? createDiscordYouTubeStream)(track.song, track.abort.signal);
      if (this.stopped || track.abort.signal.aborted) { info.stream.destroy(); return; }
      const demuxer = info.type === StreamType.WebmOpus ? new prism.opus.WebmDemuxer() : info.type === StreamType.OggOpus ? new prism.opus.OggDemuxer() : null;
      if (!demuxer) { info.stream.destroy(); throw new Error(`Formato de áudio não suportado: ${info.type}`); }
      const decoder = new prism.opus.Decoder({ rate: 48000, channels: 2, frameSize: 960 });
      track.decoder = decoder;
      track.source = info.stream;
      void pipeline(info.stream, demuxer, decoder).catch(error => {
        if (track.ended) return;
        track.ended = true; track.ready?.();
        if (!track.abort.signal.aborted) this.failTrack(track, error);
      });
      decoder.on('data', (chunk: Buffer) => {
        const bytes = Buffer.concat([track.partial, chunk]);
        let offset = 0;
        while (bytes.length - offset >= PCM_FRAME_BYTES) {
          if (track.lostFrames) track.lostFrames--;
          else track.frames.push(Buffer.from(bytes.subarray(offset, offset + PCM_FRAME_BYTES)));
          offset += PCM_FRAME_BYTES;
        }
        track.partial = Buffer.from(bytes.subarray(offset));
        if (track.frames.length) track.ready?.();
        if (track.frames.length >= 30) decoder.pause();
      }).on('end', () => { track.ended = true; track.ready?.(); }).on('error', (error: Error) => { if (track.ended) return; track.ended = true; track.ready?.(); this.failTrack(track, error); });
    } catch (error) { if (!track.abort.signal.aborted) this.failTrack(track, error); track.ended = true; track.ready?.(); }
  }
  async start() {
    if (this.state !== 'idle' || !this.tracks.size) throw new Error('Mixer precisa de uma track e pode iniciar uma vez');
    this.setState('starting');
    const initialTracks = [...this.tracks.values()];
    let timeout: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        Promise.all(initialTracks.map(track => this.open(track).then(() => this.waitForFrame(track)))),
        this.startStopped.then(() => { throw new Error('Mixer interrompido durante a inicialização'); }),
        new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('Timeout ao preparar tracks do mixer')), 65_000); }),
      ]);
      if (this.stopped) throw new Error('Mixer interrompido durante a inicialização');
    } catch (error) {
      for (const track of initialTracks) this.closeTrack(track);
      if (!this.stopped) this.setState('failed');
      throw error;
    } finally { if (timeout) clearTimeout(timeout); }
    this.output = Readable.from(this.render(), { objectMode: true, highWaterMark: 3 });
    this.resource = createAudioResource(this.output, { inputType: StreamType.Opus });
    this.setState('playing');
    return this.resource;
  }
  private waitForFrame(track: Track): Promise<void> {
    if (track.frames.length) return Promise.resolve();
    if (track.ended || track.abort.signal.aborted) return Promise.reject(new Error(`Track ${track.id} encerrou antes do primeiro frame`));
    return new Promise((resolve, reject) => {
      track.ready = () => { if (track.frames.length) resolve(); else if (track.ended || track.abort.signal.aborted) reject(new Error(`Track ${track.id} encerrou antes do primeiro frame`)); };
    });
  }
  private async *render(): AsyncGenerator<Buffer> {
    const encoder = new OpusScript(48000, 2, OpusScript.Application.AUDIO);
    try { while (!this.stopped) {
      const tracks = [...this.tracks.values()];
      // Effects never keep the session alive: repeated triggers would hold back the next song.
      if (!tracks.length || tracks.every(track => track.ended && !track.frames.length)) break;
      for (const track of tracks) if (track.ended && !track.frames.length) this.notifyTrack(track);
      for (const track of tracks) track.gain = approach(track.gain, track.targetGain);
      this.duck = approach(this.duck, this.soundpad.audible ? DUCKED_MUSIC_GAIN : 1);
      const music = tracks.map(track => {
        const pcm = track.paused ? undefined : track.frames.shift();
        if (pcm) track.consumed = true;
        else if (!track.paused && track.consumed && !track.ended) track.lostFrames++;
        if (pcm && track.frames.length < 10) track.decoder?.resume();
        return { frame: track.muted ? undefined : pcm, gain: track.gain * this.duck };
      });
      const frame = mixPcmFrame([...music, ...this.soundpad.nextFrame()], this.limiter);
      yield encoder.encode(frame, 960);
    } } finally {
      encoder.delete();
      // stop() already cleared it, and the shared channel may belong to the next session by now.
      if (!this.stopped) this.soundpad.clear();
      for (const track of this.tracks.values()) this.closeTrack(track);
      if (!this.stopped) this.setState('stopped');
    }
  }
  async addTrack(input: MixerTrackInput): Promise<void> {
    const track = this.addTrackRecord(input);
    if (this.state !== 'playing' && this.state !== 'paused') return;
    try { await this.open(track); await this.waitForFrame(track); }
    catch (error) { this.closeTrack(track); this.tracks.delete(track.id); throw error; }
  }
  removeTrack(id: string): void { const track = this.requireTrack(id); this.closeTrack(track); this.tracks.delete(id); }
  setVolume(id: string, volume: number): void { if (!Number.isFinite(volume) || volume < 0 || volume > 100) throw new Error('Volume deve estar entre 0 e 100'); const track = this.requireTrack(id); track.targetGain = volume / 100; }
  setMuted(id: string, muted: boolean): void { this.requireTrack(id).muted = muted; }
  pauseTrack(id: string): void { this.requireTrack(id).paused = true; }
  resumeTrack(id: string): void { this.requireTrack(id).paused = false; }
  pause(): void { if (this.state === 'playing') this.setState('paused'); }
  resume(): void { if (this.state === 'paused') this.setState('playing'); }
  stop(): void { if (this.stopped) return; this.stopped = true; this.stopStart(); this.soundpad.clear(); for (const track of this.tracks.values()) this.closeTrack(track); this.output?.destroy(); this.setState('stopped'); }
  getSnapshot() { return [...this.tracks.values()].map(({ id, song, targetGain, muted, paused, ended, frames, error }) => ({ id, song, volume: Math.round(targetGain * 100), muted, paused, status: error ? 'error' : ended && !frames.length ? 'ended' : paused ? 'paused' : 'playing', error })); }
  private notifyTrack(track: Track): void { if (this.tracks.get(track.id) !== track || track.notified) return; track.notified = true; const snapshot = this.getSnapshot().find(item => item.id === track.id); if (snapshot) this.options.onTrackChange?.(snapshot); }
  private failTrack(track: Track, error: unknown): void { track.error = error instanceof Error ? error.message : String(error); this.notifyTrack(track); this.emitError(error instanceof Error ? error : new Error(track.error)); }
  private closeTrack(track: Track): void {
    track.abort.abort(); track.source?.destroy();
    (track.decoder as (NodeJS.ReadableStream & { destroy?: () => void }) | undefined)?.destroy?.();
    track.ready?.(); track.frames.length = 0;
  }
  private requireTrack(id: string): Track { const track = this.tracks.get(id); if (!track) throw new Error(`Track inexistente: ${id}`); return track; }
}
