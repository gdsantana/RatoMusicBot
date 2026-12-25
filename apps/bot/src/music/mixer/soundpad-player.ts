import { AudioPlayerStatus, createAudioPlayer, createAudioResource, StreamType, type VoiceConnection } from '@discordjs/voice';
import OpusScript from 'opusscript';
import { Readable } from 'node:stream';

import { mixPcmFrame } from './pcm-mixer';
import type { SoundpadChannel } from './soundpad-channel';

/**
 * Plays the effects of a channel while no music is being sent.
 * It has its own player, so the state of the music player (paused, loading, queue position) is never touched.
 */
export class SoundpadPlayer {
  private readonly player = createAudioPlayer();
  private output: Readable | null = null;

  constructor(private readonly soundpad: SoundpadChannel, onError: (error: Error) => void) {
    this.player.on('error', error => { this.soundpad.clear(); onError(error); });
  }

  get active(): boolean { return this.player.state.status !== AudioPlayerStatus.Idle; }

  /** Takes over the connection, which sends the audio of one player at a time. */
  start(connection: VoiceConnection): void {
    connection.subscribe(this.player);
    // The running output already picks up new effects.
    if (this.output && this.active) return;
    const output = Readable.from(this.render(() => { if (this.output === output) this.output = null; }), { objectMode: true, highWaterMark: 3 });
    this.output = output;
    this.player.play(createAudioResource(output, { inputType: StreamType.Opus }));
  }

  moveTo(connection: VoiceConnection): void { connection.subscribe(this.player); }

  /** Effects still in the channel are kept, so the music can go on mixing them. */
  stop(): void {
    this.output = null;
    this.player.stop(true);
  }

  private async *render(onEnd: () => void): AsyncGenerator<Buffer> {
    const encoder = new OpusScript(48000, 2, OpusScript.Application.AUDIO);
    const limiter = { gain: 1 };
    try {
      while (this.soundpad.active) yield encoder.encode(mixPcmFrame(this.soundpad.nextFrame(), limiter), 960);
    } finally {
      encoder.delete();
      onEnd();
    }
  }
}
