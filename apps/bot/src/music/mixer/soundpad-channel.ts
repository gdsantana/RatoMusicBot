import { PCM_FRAME_BYTES } from './pcm-mixer';

export const MAX_ACTIVE_EFFECTS = 3;
export const MAX_EFFECT_PCM_BYTES = 48000 * 2 * 2 * 10;

type Effect = { id: string; soundId: string; pcm: Buffer; gain: number; offset: number };
export type EffectInput = { id: string; soundId: string; pcm: Buffer; gain?: number };
export type SoundpadSnapshot = { volume: number; activeEffects: { id: string; soundId: string }[] };

export const isEffectPcm = (pcm: Buffer): boolean => pcm.length > 0 && pcm.length <= MAX_EFFECT_PCM_BYTES && pcm.length % 4 === 0;

/**
 * Plays bounded, already decoded s16le 48 kHz stereo effects.
 * Owned by the guild queue so the volume survives the per-song mixer sessions.
 */
export class SoundpadChannel {
  private readonly effects = new Map<string, Effect>();
  private volume = 100;

  constructor(private readonly onChange?: () => void) {}

  trigger({ id, soundId, pcm, gain = 1 }: EffectInput): void {
    if (!id || !soundId || this.effects.has(id)) throw new Error('Efeito inválido ou duplicado');
    if (!isEffectPcm(pcm)) throw new Error('PCM inválido ou acima de 10 segundos');
    if (!Number.isFinite(gain) || gain < 0 || gain > 1) throw new Error('Ganho deve estar entre 0 e 1');
    if (this.full) throw new Error('Limite de efeitos simultâneos atingido');
    this.effects.set(id, { id, soundId, pcm, gain, offset: 0 });
    this.onChange?.();
  }

  setVolume(volume: number): void {
    if (!Number.isFinite(volume) || volume < 0 || volume > 100) throw new Error('Volume deve estar entre 0 e 100');
    if (volume === this.volume) return;
    this.volume = volume;
    this.onChange?.();
  }

  stop(id: string): void { if (this.effects.delete(id)) this.onChange?.(); }
  /** Silent on purpose: it runs while a session closes, and that transition publishes its own state. */
  clear(): void { this.effects.clear(); }
  get active(): boolean { return this.effects.size > 0; }
  get full(): boolean { return this.effects.size >= MAX_ACTIVE_EFFECTS; }
  get audible(): boolean { return this.volume > 0 && [...this.effects.values()].some(effect => effect.gain > 0); }
  getSnapshot(): SoundpadSnapshot { return { volume: this.volume, activeEffects: [...this.effects.values()].map(({ id, soundId }) => ({ id, soundId })) }; }

  nextFrame(): Array<{ frame: Buffer; gain: number }> {
    const inputs: Array<{ frame: Buffer; gain: number }> = [];
    let finished = false;
    for (const effect of this.effects.values()) {
      const frame = Buffer.alloc(PCM_FRAME_BYTES);
      effect.pcm.copy(frame, 0, effect.offset, effect.offset + PCM_FRAME_BYTES);
      effect.offset += PCM_FRAME_BYTES;
      inputs.push({ frame, gain: effect.gain * this.volume / 100 });
      if (effect.offset >= effect.pcm.length) finished = this.effects.delete(effect.id);
    }
    if (finished) this.onChange?.();
    return inputs;
  }
}
