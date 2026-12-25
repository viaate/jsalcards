/** What is heard in a voice's file: where it starts and ends, and how long it is silent between. */
import { spawnSync } from 'node:child_process';

import { LONG_GAP } from './voice-times.ts';
import type { Stretch } from './voice-times.ts';

const RATE = 16_000;
/** The sound is looked at in steps of this many seconds. */
const STEP = 0.01;
/** Silence is this much quieter than the loudest step: a breath is, the end of a word is not. */
const QUIET_DB = 40;
/** A click shorter than this is no voice. */
const SHORT = 0.03;

/** How loud each step of `samples` is, in dB below the loudest one (0 and less). */
export function loudness(samples: Float32Array, rate = RATE): number[] {
  const size = Math.round(rate * STEP);
  const power = Array.from({ length: Math.ceil(samples.length / size) }, (_, i) => {
    const step = samples.subarray(i * size, (i + 1) * size);
    return step.reduce((sum, value) => sum + value * value, 0) / step.length;
  });
  const most = power.reduce((a, b) => Math.max(a, b), 1e-12);
  return power.map((each) => 10 * Math.log10(Math.max(each, 1e-12) / most));
}

export interface Heard extends Stretch {
  /** The silences between, longest first. */
  readonly silences: readonly Stretch[];
}

/** Where the voice is in a sound of this `loud`ness by step. Throws when there is none. */
export function heardIn(loud: readonly number[]): Heard {
  const spoken: { from: number; to: number }[] = [];
  loud.forEach((db, i) => {
    if (db < -QUIET_DB) return;
    const last = spoken.at(-1);
    if (last?.to === i) last.to = i + 1;
    else spoken.push({ from: i, to: i + 1 });
  });
  const voice = spoken.filter(({ from, to }) => to - from >= SHORT / STEP);
  const [first, last] = [voice[0], voice.at(-1)];
  if (first === undefined || last === undefined) throw new Error('nothing is heard in the sound');
  const silences = voice
    .flatMap(({ from }, i) => {
      const before = voice[i - 1];
      return before === undefined ? [] : [{ from: before.to * STEP, to: from * STEP }];
    })
    .sort((a, b) => b.to - b.from - (a.to - a.from));
  return { from: first.from * STEP, to: last.to * STEP, silences };
}

/** The silences longer than `LONG_GAP`. */
export const longIn = ({ silences }: Heard): Stretch[] =>
  silences.filter(({ from, to }) => to - from > LONG_GAP);

/** The sound of `file`, one channel, `rate` steps a second. */
export function readSound(file: string, rate = RATE): Float32Array {
  const run = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'],
    { maxBuffer: 1 << 28 },
  );
  if (run.error !== undefined) throw new Error('ffmpeg is not installed', { cause: run.error });
  if (run.status !== 0) throw new Error(`the sound does not read: ${run.stderr.toString().trim()}`);
  const { buffer, byteOffset, length } = run.stdout;
  // A copy, for its bytes may start anywhere and numbers may not.
  return new Float32Array(buffer.slice(byteOffset, byteOffset + length - (length % 4)));
}
