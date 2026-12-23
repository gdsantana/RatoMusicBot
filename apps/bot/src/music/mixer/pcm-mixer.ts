export const PCM_FRAME_BYTES = 3840;

export function mixPcmFrame(inputs: Array<{ frame?: Buffer; gain: number }>, limiter: { gain: number }): Buffer {
  const output = Buffer.alloc(PCM_FRAME_BYTES);
  let peak = 0;
  const samples = new Float64Array(PCM_FRAME_BYTES / 2);
  for (const input of inputs) {
    if (!input.frame) continue;
    for (let i = 0; i < samples.length; i++) samples[i] += input.frame.readInt16LE(i * 2) * input.gain;
  }
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  const target = peak > 32767 ? 32767 / peak : 1;
  limiter.gain = target < limiter.gain ? target : Math.min(target, limiter.gain + 0.08);
  for (let i = 0; i < samples.length; i++) output.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(samples[i] * limiter.gain))), i * 2);
  return output;
}
