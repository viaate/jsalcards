/**
 * The clock of an "In this town" video: the song's beats and bars, and the shots cut on them.
 * Pure, and the same in the command (town.ts) and on the page (looks/town-look.ts).
 *
 * The song has 93.8 beats a minute, its first at 0.07 s. A story is 10 or 12 bars of it, and starts
 * at the song's own start. The line that follows every story (town-night.ts) has its own bars after
 * these, and ends on a beat too.
 */
import type { Phrase } from './phrases.ts';
import { FPS } from './story.ts';

/** Seconds from one beat to the next, and when the first one is. A bar is four. */
export const BEAT = 0.63963;
const FIRST = 0.07;
export const BAR = 4 * BEAT;

/** What a shot stands on. `play` is a shot of the story's own (looks/town-play.ts). */
export type Scene = 'town' | 'real' | 'end' | 'play';

/** One line of the video, as the picture needs it. */
export interface Line {
  /** The bar its shot begins on, from 0; a quarter is a beat. */
  readonly bar: number;
  readonly scene: Scene;
  /** It goes on in the shot of the line before: no cut. */
  readonly stay: boolean;
  /** The pause before it, in seconds, where the block sets it: her first word may then be a little before the cut. */
  readonly after?: number;
}
/** So long before its own cut a line may start; its caption waits for the picture. */
export const LEAD = 0.2;

/** How long a video of `bars` bars is: whole frames. */
export const lengthOf = (bars: number): number => Math.round(bars * BAR * FPS) / FPS;

/** When beat `n` is: on the frame nearest to it, for a cut can be nowhere else. */
export const beatAt = (n: number): number =>
  n <= 0 ? 0 : Math.round((FIRST + n * BEAT) * FPS) / FPS;

/** When the shot of `bar` begins. */
export const cutAt = (bar: number): number => beatAt(bar * 4);

export interface Shot {
  /** Its lines, by their number from 0: the first one names the shot. */
  readonly lines: readonly number[];
  readonly scene: Scene;
  /** Seconds: its first frame, and the next shot's. */
  readonly from: number;
  readonly to: number;
}

/** The shots of `lines`, one after the other with no hole between. */
export function shotsOf(lines: readonly Line[], seconds: number): Shot[] {
  const shots: { lines: number[]; scene: Scene; from: number }[] = [];
  lines.forEach(({ bar, scene, stay }, i) => {
    const last = shots.at(-1);
    if (stay && last !== undefined) last.lines.push(i);
    else shots.push({ lines: [i], scene, from: cutAt(bar) });
  });
  return shots.map((shot, i) => ({ ...shot, to: shots[i + 1]?.from ?? seconds }));
}

/** The shot that is on, and how far it is. */
export interface Now {
  /** Seconds from the video's start. */
  readonly t: number;
  /** The number of the shot's first line. */
  readonly line: number;
  readonly shot: Shot;
  /** Seconds since its cut, seconds left of it, and the share of it that is over, 0 to 1. */
  readonly since: number;
  readonly left: number;
  readonly share: number;
  /** Beats since the shot's first frame: 1.5 is halfway to the third one. */
  readonly beats: number;
  /** 1 on each beat of the song, gone before the next: for what moves with the tune. */
  readonly pulse: number;
  /**
   * At the ending: how far the picture all these videos share has the place (looks/town-night.ts), 0 to
   * 1 at its cut and 0 again in the last half second, and how much of the small lines under our name stands.
   */
  readonly aside: number;
  readonly small: number;
}

export interface TownClock {
  readonly seconds: number;
  /** Every beat and every bar of the video, in seconds. */
  readonly beats: readonly number[];
  readonly bars: readonly number[];
  readonly shots: readonly Shot[];
  /** When each line is said, first word to last. */
  readonly lines: readonly { readonly from: number; readonly to: number }[];
  readonly now: (t: number) => Now;
  /** When she says this: the first word, from `line` on, that starts so. Throws when she does not. */
  readonly said: (words: string, line?: number) => number;
}

const plain = (text: string): string => text.toLowerCase().replaceAll(/[^\p{L}\p{N} ]/gu, '');

export function clockOf(
  lines: readonly Line[],
  bars: number,
  phrases: readonly Phrase[],
): TownClock {
  const seconds = lengthOf(bars);
  const shots = shotsOf(lines, seconds);
  const beats = Array.from({ length: bars * 4 }, (_, n) => beatAt(n));
  const words = phrases.flatMap(({ line, words: all }) => all.map((word) => ({ ...word, line })));
  return {
    seconds,
    beats,
    bars: beats.filter((_, n) => n % 4 === 0),
    shots,
    lines: lines.map((_, i) => {
      const mine = words.filter(({ line }) => line === i);
      return { from: mine[0]?.from ?? 0, to: mine.at(-1)?.to ?? 0 };
    }),
    now: (t) => {
      const shot =
        shots.findLast(({ from }) => t >= from - 1e-6) ??
        shots[0] ??
        ({ lines: [0], scene: 'town', from: 0, to: seconds } satisfies Shot);
      const since = Math.max(0, t - shot.from);
      const last = beats.findLast((at) => at <= t + 1e-6) ?? 0;
      return {
        t,
        line: shot.lines[0] ?? 0,
        shot,
        since,
        left: shot.to - t,
        share: Math.min(1, since / Math.max(1e-6, shot.to - shot.from)),
        beats: since / BEAT,
        pulse: Math.exp(-(t - last) * 9),
        aside: 0,
        small: 1,
      };
    },
    said: (what, line = 0) => {
      const from = plain(what).trim();
      const found = words.find(
        (word, i) =>
          word.line >= line &&
          words
            .slice(i, i + from.split(' ').length)
            .map(({ text }) => plain(text).trim())
            .join(' ')
            .startsWith(from),
      );
      if (found === undefined) throw new Error(`she does not say "${what}"`);
      return found.from;
    },
  };
}

/** How much larger the picture is on the three frames from a cut: a push that is over at once. */
const PUSH = [0.02, 0.008, 0.002];

/** What a hard cut does to the picture at `t`: 1 is nothing. No cut pushes at the video's start. */
export function pushAt(shots: readonly Pick<Shot, 'from'>[], t: number): number {
  const cut = shots.findLast(({ from }) => from > 0 && t >= from - 1e-6);
  return 1 + (cut === undefined ? 0 : (PUSH[Math.round((t - cut.from) * FPS)] ?? 0));
}
