/**
 * How a video's time runs: it opens on the most exciting moment, every light on, runs back to
 * the start in a blink, then builds up again to where it opened. Its last frame is its first,
 * so the app's loop has no seam.
 */
import type { Beat } from './design.ts';
import { FPS, beatFrames, pace } from './story.ts';
import type { Story } from './story.ts';
import { minuteAt } from './voice-times.ts';
import type { Pair } from './voice-times.ts';

export interface Parts {
  /** Seconds in all. */
  readonly seconds: number;
  /** Seconds of the full map first, then of the run back, and of the full map at the end. */
  readonly open: number;
  readonly back: number;
  readonly hold: number;
  /** Beats per minute of the music the build starts and ends on, or null for none. */
  readonly bpm: number | null;
  /** What the clock shows over the build, or null for the storm's own pace (story.ts). */
  readonly clock: readonly Pair[] | null;
}

const ease = (t: number): number => t * t * (3 - 2 * t);

export interface Timing {
  readonly beats: readonly Beat[];
  /** The frame the build starts on, and the one it is done on. */
  readonly from: number;
  readonly to: number;
}

export function timing(story: Story, { seconds, open, back, hold, bpm, clock }: Parts): Timing {
  const total = Math.round(seconds * FPS);
  const turn = Math.round(open * FPS);
  let from = turn + Math.round(back * FPS);
  let to = total - 1 - Math.round(hold * FPS);
  if (to - from < FPS) throw new Error('the video is too short for its parts');
  // The beats are counted from the first frame, where the music starts. The build starts on one
  // and ends on one; between them the lights come on in their own time, not beat by beat.
  const ticks = bpm === null ? [] : beatFrames(bpm, 0, to).filter((frame) => frame >= from);
  if (ticks.length > 1) {
    from = ticks[0] ?? from;
    to = ticks.at(-1) ?? to;
  }
  const paced = pace(story);
  const minute = (frame: number): number =>
    clock === null ? paced((frame - from) / (to - from)) : minuteAt(clock, frame / FPS);
  const [start, end] = [minute(from), story.end];
  const beats: Beat[] = [];
  for (let frame = 0; frame < total; frame++) {
    if (frame < turn || frame > to) {
      beats.push({ minute: end, pulse: false });
    } else if (frame < from) {
      const now = end - (end - start) * ease((frame - turn + 1) / (from - turn));
      beats.push({ minute: now, pulse: false });
    } else {
      beats.push({ minute: minute(frame), pulse: true });
    }
  }
  return { beats, from, to };
}
