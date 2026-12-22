// Short sounds made in code, so there are no audio files to download or license.
import { settings } from '../state/app';

let audio: AudioContext | undefined;

export function playSound(kind: 'move' | 'right' | 'wrong'): void {
  if (!settings.get().sound) return;
  try {
    audio ??= new AudioContext();
    void audio.resume();
    if (kind === 'move') knock(audio, audio.currentTime);
    if (kind === 'right') [523, 784].forEach((f, i) => tone(audio!, f, audio!.currentTime + i * 0.09));
    if (kind === 'wrong') tone(audio, 196, audio.currentTime);
  } catch {
    // Sound is a nicety; never let it break a move.
  }
}

/** A wooden knock: a very short burst of filtered noise. */
function knock(ctx: AudioContext, at: number): void {
  const length = Math.floor(ctx.sampleRate * 0.05);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length / 7));
  const source = new AudioBufferSourceNode(ctx, { buffer });
  const filter = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 900, Q: 1.2 });
  source.connect(filter).connect(new GainNode(ctx, { gain: 0.5 })).connect(ctx.destination);
  source.start(at);
}

function tone(ctx: AudioContext, frequency: number, at: number): void {
  const oscillator = new OscillatorNode(ctx, { type: 'triangle', frequency });
  const gain = new GainNode(ctx, { gain: 0 });
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.16, at + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(at);
  oscillator.stop(at + 0.3);
}
