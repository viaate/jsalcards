/**
 * A spoken script ready for its video: which part of the sound it takes, how long it is, what the
 * picture's clock shows at every second, and whether the number on the picture is the one she
 * says while she says it.
 */
import { totalOf } from './script-check.ts';
import type { Checked } from './script-check.ts';
import { countAt } from './script-scene.ts';
import type { Scene } from './script-scene.ts';
import type { Heard } from './voice-sound.ts';
import { longIn } from './voice-sound.ts';
import { MOST_GAP, cutOf, gapsOf, heardAt, minuteAt, pairsOf, wordsOf } from './voice-times.ts';
import type { Cut, Gap, Letters, Pair, Word } from './voice-times.ts';
import { clockText, numberText } from './words.ts';

/** So many times more than a "few" is on the picture cannot pass for a few. */
const FAR = 2;

/** Less of a word than this, in seconds, is only how finely the sound is measured (voice-sound.ts). */
const HEARD = 0.02;

/** A reel is about 14 to 19 seconds: a voice this far off it is told. */
const SECONDS = [13, 20] as const;

export interface VoicePlan {
  readonly cut: Cut;
  /** What the picture follows, in seconds of the video. */
  readonly pairs: readonly Pair[];
  /** Every pause longer than half a second, in seconds of the sound. */
  readonly gaps: readonly Gap[];
  /** The words of each number and of each moment, and the second each is said, in order. */
  readonly said: readonly { readonly second: number; readonly words: string }[];
  /** What each number and moment looks like on the picture, one line each. */
  readonly lines: readonly string[];
  /** Why this voice is not to be used, and what a person looks at. */
  readonly wrong: readonly string[];
  readonly look: readonly string[];
}

/** Every pause longer than half a second: the ones too long for a video, and the ones to look at. */
export function pausesOf(
  words: readonly Word[],
  heard: Heard,
): { gaps: Gap[]; wrong: string[]; look: string[] } {
  // The words' times say between which two a pause is; the sound says how long it really is.
  const gaps: Gap[] = longIn(heard).map((silence) => {
    const before = words.findLast(({ start }) => start <= silence.from);
    const next = words.find(({ start }) => start > silence.from);
    return { ...silence, between: `${before?.word ?? ''} ... ${next?.word ?? ''}` };
  });
  for (const gap of gapsOf(words)) {
    if (!gaps.some(({ from, to }) => from < gap.to && gap.from < to)) gaps.push(gap);
  }
  const [wrong, look]: [string[], string[]] = [[], []];
  for (const { from, to, between = '' } of gaps) {
    const line = `a pause of ${(to - from).toFixed(2)} s at ${from.toFixed(1)} s: ${between}`;
    if (to - from > MOST_GAP) wrong.push(`${line}: change the text there`);
    else look.push(line);
  }
  return { gaps, wrong, look };
}

export function voicePlan(
  { placed, counts, times }: Pick<Checked, 'placed' | 'counts' | 'times'>,
  scene: Scene,
  letters: Letters,
  heard: Heard,
): VoicePlan {
  const words = wordsOf(letters);
  const cut = cutOf(words, heard);
  const pairs = pairsOf(letters, placed, cut, scene);
  const wrong: string[] = [];
  const look: string[] = [];

  // The sound may stop before the times say it does, and the video ends where it stops.
  const last = words.at(-1);
  if (last !== undefined && heard.to <= last.start + HEARD) {
    wrong.push(`her last word "${last.word}" is not heard: change a word of the text`);
  } else if (last !== undefined && heard.to < (last.start + last.end) / 2) {
    look.push(
      `her last word "${last.word}" is cut off: listen to it, or change a word of the text`,
    );
  }

  const { gaps, ...pauses } = pausesOf(words, heard);
  wrong.push(...pauses.wrong);
  look.push(...pauses.look);
  if (cut.seconds < SECONDS[0] || cut.seconds > SECONDS[1]) {
    look.push(`the video is ${cut.seconds.toFixed(1)} s long: 14 to 19 are right`);
  }

  const lines = placed.map((moment) => {
    const { from } = heardAt(letters, moment, cut);
    const { closed, late } = countAt(scene, moment.minute);
    return (
      `${Math.max(0, from).toFixed(2).padStart(5)} s  ${clockText(moment.minute).padStart(8)}  ` +
      `${numberText(closed)} closed, ${numberText(late)} late  "${moment.words}"`
    );
  });
  for (const { words: said, kind, part, low, high, until, ...span } of counts) {
    const { from, to } = heardAt(letters, span, cut);
    const [first, last] = [from, to].map((second) =>
      totalOf(countAt(scene, minuteAt(pairs, second), part), kind),
    );
    lines.push(
      `${said} is heard from ${from.toFixed(2)} to ${to.toFixed(2)} s, with ` +
        `${numberText(first ?? 0)} to ${numberText(last ?? 0)} on the picture`,
    );
    if ((first ?? 0) < low) {
      wrong.push(`the picture shows only ${numberText(first ?? 0)} when she says ${said}`);
    } else if ((last ?? 0) < low) {
      wrong.push(
        `the picture is down to ${numberText(last ?? 0)} before she has said ${said}: give the ` +
          'words a "from" and an "at" of their own. The voice stays as it is',
      );
    } else if ((last ?? 0) > high) {
      look.push(`the picture is at ${numberText(last ?? 0)} before she has said ${said}`);
    }
    if (until === undefined) continue;
    const over = heardAt(letters, { from: span.from, to: until }, cut).to;
    const all = totalOf(countAt(scene, minuteAt(pairs, over)), kind);
    if (all <= high) continue;
    (all > FAR * high ? wrong : look).push(
      `the big number is at ${numberText(all)} by the end of the words around ${said}: give them a ` +
        '"from" and an "at" close to each other, so the clock waits. The voice stays as it is',
    );
  }
  for (const { words: said, low, high, ...span } of times) {
    const { from, to } = heardAt(letters, span, cut);
    const [first, last] = [minuteAt(pairs, from), minuteAt(pairs, to)];
    if (first < low || last > high) {
      look.push(
        `the picture's clock runs from ${clockText(first)} to ${clockText(last)} as she says ` +
          `${said}: give the words a "from" and an "at" of their own`,
      );
    }
  }
  // A number is over when it is understood, so its frame is the one its last letter ends on.
  const said = [
    ...placed.map((moment) => ({
      second: heardAt(letters, moment, cut).from,
      words: moment.words,
    })),
    ...counts.map((count) => ({
      second: heardAt(letters, count, cut).to,
      words: count.words.replaceAll('"', ''),
    })),
  ].sort((a, b) => a.second - b.second);
  return { cut, pairs, gaps, said, lines, wrong, look };
}
