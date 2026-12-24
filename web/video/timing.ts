/**
 * How a video's time runs: it opens on the most exciting moment, every light on, runs back to
 * the start in a blink, then builds up again to where it opened. Its last frame is its first,
 * so the app's loop has no seam.
 */
import type { Beat } from './design.ts';
import { FPS, beatFrames, pace } from './story.ts';
import type { Story } from './story.ts';

export interface Parts {
  /** Seconds in all. */
  readonly seconds: number;
  /** Seconds of the full map first, then of the run back, and of the full map at the end. */
  readonly open: number;
  readonly back: number;
  readonly hold: number;
  /** Beats per minute the bursts fall on, or null for the record's own pace. */
  readonly bpm: number | null;
}

const ease = (t: number): number => t * t * (3 - 2 * t);

export interface Timing {
  readonly beats: readonly Beat[];
  /** The frame the build starts on, and the one it is done on. */
  readonly from: number;
  readonly to: number;
}

export function timing(story: Story, { seconds, open, back, hold, bpm }: Parts): Timing {
  const total = Math.round(seconds * FPS);
  const turn = Math.round(open * FPS);
  let from = turn + Math.round(back * FPS);
  let to = total - 1 - Math.round(hold * FPS);
  if (to - from < FPS) throw new Error('the video is too short for its parts');
  // The beats are counted from the first frame, where the music starts. The build starts and
  // ends on one, so the first burst and the last fall on it too.
  const ticks = bpm === null ? [] : beatFrames(bpm, 0, to).filter((frame) => frame >= from);
  if (ticks.length > 1) {
    from = ticks[0] ?? from;
    to = ticks.at(-1) ?? to;
  }
  const minuteAt = pace(story);
  const { start, end } = story;
  const minute = (frame: number): number => minuteAt((frame - from) / (to - from));
  const beats: Beat[] = [];
  let tick = 0;
  for (let frame = 0; frame < total; frame++) {
    if (frame < turn || frame > to) {
      beats.push({ minute: end, pulse: false });
    } else if (frame < from) {
      const now = end - (end - start) * ease((frame - turn + 1) / (from - turn));
      beats.push({ minute: now, pulse: false });
    } else {
      // On a beat the clock waits with the lights, so it never shows a count from another time.
      while ((ticks[tick + 1] ?? Infinity) <= frame) tick++;
      const now = minute(ticks.length > 1 ? (ticks[tick] ?? from) : frame);
      beats.push({ minute: now, pulse: true });
    }
  }
  return { beats, from, to };
}
