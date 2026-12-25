/**
 * When each word of a storm's story is heard, and what the picture's clock shows then. Pure: the
 * sound itself is read by voice-sound.ts, and paid for by voice.ts.
 */
import type { Placed } from './script-check.ts';
import { FPS } from './story.ts';

/** The time of every letter of a text, in seconds of its sound, as ElevenLabs gives them. */
export interface Letters {
  readonly characters: readonly string[];
  readonly starts: readonly number[];
  readonly ends: readonly number[];
}

export interface Word {
  readonly word: string;
  readonly start: number;
  readonly end: number;
}

/** A stretch of sound, in seconds. */
export interface Stretch {
  readonly from: number;
  readonly to: number;
}

/** Letters may overlap by this many seconds: the times are measured by a machine. */
const ROUGH = 0.1;

/** The letters' times in an answer of ElevenLabs, checked. Throws when they are not there. */
export function readLetters(value: unknown): Letters {
  const {
    characters,
    character_start_times_seconds: starts,
    character_end_times_seconds: ends,
  } = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const isTimes = (list: unknown): list is number[] =>
    Array.isArray(list) && list.every((time) => Number.isFinite(time) && (time as number) >= 0);
  if (
    !Array.isArray(characters) ||
    !characters.every((letter) => typeof letter === 'string') ||
    !isTimes(starts) ||
    !isTimes(ends) ||
    characters.length === 0 ||
    starts.length !== characters.length ||
    ends.length !== characters.length
  ) {
    throw new Error('the times of the letters do not read');
  }
  starts.forEach((start, i) => {
    if ((ends[i] ?? 0) < start - ROUGH || start < (starts[i - 1] ?? 0) - ROUGH) {
      throw new Error('the times of the letters run backwards');
    }
  });
  return { characters, starts, ends };
}

/** Whether the letters are those of `text`, one for one. */
export const isOf = ({ characters }: Letters, text: string): boolean =>
  characters.join('') === text;

export function wordsOf({ characters, starts, ends }: Letters): Word[] {
  const text = characters.join('');
  // One item of the list can be more than one letter of the text.
  const at = characters.flatMap((letters, i) => Array.from(letters, () => i));
  return [...text.matchAll(/\S+/g)].map((match) => ({
    word: match[0],
    start: starts[at[match.index] ?? 0] ?? 0,
    end: ends[at[match.index + match[0].length - 1] ?? 0] ?? 0,
  }));
}

/** When the letter at `index` of the text starts to be heard. */
function startOf({ characters, starts }: Letters, index: number): number {
  let seen = 0;
  const i = characters.findIndex((letters) => (seen += letters.length) > index);
  return starts[i] ?? 0;
}

/** When the last letter before `index` is over. */
function endOf({ characters, ends }: Letters, index: number): number {
  let seen = 0;
  const i = characters.findIndex((letters) => (seen += letters.length) >= index);
  return ends[i] ?? 0;
}

/** A pause longer than this is told; one longer than the second is not taken. */
export const LONG_GAP = 0.5;
export const MOST_GAP = 0.8;

export interface Gap extends Stretch {
  /** The words around it, when it is known between which ones it is. */
  readonly between?: string;
}

/** The pauses between the words that are longer than `LONG_GAP`, by the words' own times. */
export function gapsOf(words: readonly Word[]): Gap[] {
  return words.flatMap((word, i) => {
    const before = words[i - 1];
    if (before === undefined || word.start - before.end <= LONG_GAP) return [];
    return [{ from: before.end, to: word.start, between: `${before.word} ... ${word.word}` }];
  });
}

/** After her last word the video runs on for this long. */
export const TAIL = 0.2;
/** The words' times may be off by this much against the sound itself. */
const OFF = 0.6;

export interface Cut {
  /** What is left out of the sound before the video's first frame, in seconds. */
  readonly skip: number;
  /** How long the video is, in whole frames. */
  readonly seconds: number;
  /** When her last word is over, in seconds of the video. */
  readonly over: number;
}

/**
 * Where the video starts and ends in the sound. `heard` is where the voice itself starts and ends
 * (voice-sound.ts): the times of the letters go on after her last sound, and start before the first.
 */
export function cutOf(words: readonly Word[], heard: Stretch): Cut {
  const [first, last] = [words[0], words.at(-1)];
  if (first === undefined || last === undefined) throw new Error('there is no word in it');
  if (Math.abs(heard.from - first.start) > OFF || Math.abs(heard.to - last.end) > OFF) {
    throw new Error(
      `the sound runs from ${heard.from.toFixed(2)} to ${heard.to.toFixed(2)} s and its words from ` +
        `${first.start.toFixed(2)} to ${last.end.toFixed(2)} s: they are not of one take`,
    );
  }
  const over = heard.to - heard.from;
  return { skip: heard.from, seconds: Math.round((over + TAIL) * FPS) / FPS, over };
}

/**
 * A video with a voice opens on the full map for a blink and runs back fast, for she is speaking
 * already; and the full map stands again from a little before her last word is over. In seconds.
 */
export const OPEN = 0.2;
export const BACK = 0.3;
const HOLD = 0.3;

/** [second of the video, minute of the picture's clock]. */
export type Pair = readonly [second: number, minute: number];

/**
 * What the picture's clock shows as she speaks: at each moment's first word its own time, and
 * straight on between two of them. A stretch of time runs by while its words are said. The clock
 * runs from the end of the opening, on the story's first light, and is on its last minute HOLD
 * before her last word is over. What she says earlier or later than that is shown then.
 */
export function pairsOf(
  letters: Letters,
  moments: readonly Placed[],
  { skip, over }: Cut,
  { start, end }: { readonly start: number; readonly end: number },
): Pair[] {
  const [first, last] = [OPEN + BACK, over - HOLD];
  const pairs: Pair[] = [[first, start]];
  const add = (heard: number, minute: number): void => {
    const second = Math.min(last, Math.max(first, heard - skip));
    const [before, shown] = pairs.at(-1) ?? [first, start];
    if (minute < shown) throw new Error('the clock would run back: moments go in order of time');
    if (second <= before) pairs.pop();
    pairs.push([second, minute]);
  };
  for (const { from, to, minute, since } of moments) {
    // A stretch of time runs while she tells it.
    if (since !== null) add(startOf(letters, from), since);
    add(since === null ? startOf(letters, from) : endOf(letters, to), minute);
  }
  add(over + skip, end);
  return pairs;
}

/** The minute the clock shows at `second`: on the straight line between two pairs. */
export function minuteAt(pairs: readonly Pair[], second: number): number {
  const next = pairs.findIndex(([at]) => at > second);
  if (next === 0) return pairs[0]?.[1] ?? 0;
  const [a, from] = pairs.at(next < 0 ? -1 : next - 1) ?? [0, 0];
  const [b, to] = pairs[next] ?? [a, from];
  return b === a ? from : from + ((to - from) * (second - a)) / (b - a);
}

/** When the letters from `from` to `to` of the text are heard, in seconds of the video. */
export function heardAt(letters: Letters, { from, to }: Stretch, { skip }: Cut): Stretch {
  return { from: startOf(letters, from) - skip, to: endOf(letters, to) - skip };
}
