/**
 * The last line of an "In this town" video, the same in all of them: "It tells you the chance at your
 * school the night before." (NIGHT in town-words.ts). It is a take of its own, kept beside the
 * stories' takes under a name made from its text, so it is bought once and used by all; a story's own
 * take and everything it lays on the bars stay as they are. Its shot is cut on the first beat after
 * the story's bars (looks/town-night.ts).
 */
import { join } from 'node:path';

import { ffmpeg } from './ffmpeg.ts';
import { lineTimes, phrases } from './phrases.ts';
import type { NightJob } from './spoken-job.ts';
import { rehearsal } from './spoken-voice.ts';
import { cutAt, lengthOf } from './town-time.ts';
import { LAG, assemble, wordsAt, writeSound } from './town-voice.ts';
import { NIGHT, captionsOf, readNight } from './town-words.ts';
import { heardIn, loudness, readSound } from './voice-sound.ts';
import { wordsOf } from './voice-times.ts';
import type { Stretch, Word } from './voice-times.ts';
import type { Spoken } from './voice.ts';

/** The most silence between the story's last word and this line. */
const MOST_PAUSE = 0.6;
/** Her last word is over this long before the end: time to see it whole, and no hole. */
const END = [0.3, 0.6] as const;
const RATE = 48_000;
/** The line is made at most this much louder or quieter, in dB: more would be another take's sound. */
const MOST_GAIN = 4;

/** What stands in front of it: the story's bars, when its last line is said, and its sound. */
export interface Before {
  readonly bars: number;
  readonly last: Stretch;
  /** The story's voice laid on its bars, or null for a look without her. */
  readonly sound: string | null;
}

export interface Night extends NightJob {
  /** How long the whole video is now. */
  readonly seconds: number;
  readonly said: Stretch;
  /** The story's voice and this line after it, in one file. */
  readonly sound: string | null;
  readonly wrong: readonly string[];
}

/** How loud she is in `samples` while she speaks, in dB: her pauses do not count. */
export function speakingLevel(samples: Float32Array, rate = RATE): number {
  const size = Math.round(rate * 0.01);
  const power = Array.from({ length: Math.floor(samples.length / size) }, (_, i) =>
    samples.subarray(i * size, (i + 1) * size).reduce((sum, value) => sum + value * value, 0),
  );
  const most = power.reduce((a, b) => Math.max(a, b), 1e-12);
  const spoken = power.filter((each) => each > most / 1000);
  const mean = spoken.reduce((sum, each) => sum + each, 0) / Math.max(1, spoken.length) / size;
  return 10 * Math.log10(Math.max(mean, 1e-12));
}

/** Where the line lies after the story, and what is wrong with it there. `words` are in seconds of the video. */
export function placeNight(
  { bars, last }: Pick<Before, 'bars' | 'last'>,
  words: readonly Word[],
  to: number,
): Omit<Night, 'sound'> {
  const from = cutAt(bars);
  const seconds = lengthOf(bars + NIGHT.bars);
  const { script, hot } = readNight();
  const shown = phrases(script, words);
  const said = { from: lineTimes(shown, 0).from, to };
  const wrong: string[] = [];
  const pause = said.from - last.to;
  if (pause > MOST_PAUSE + 1e-6) {
    wrong.push(`a pause of ${pause.toFixed(2)} s before the last line: the story ends too early`);
  }
  const left = seconds - to;
  if (left < END[0] - 1e-6 || left > END[1] + 1e-6) {
    wrong.push(
      `the last line is over ${left.toFixed(2)} s before the end, not ${String(END[0])} to ${String(END[1])}`,
    );
  }
  const [, chance, school, before] = shown.map((one) => one.from);
  if (chance === undefined || school === undefined || before === undefined) {
    throw new Error('the last line has too few captions: its picture waits for four of them');
  }
  return {
    from,
    seconds,
    captions: captionsOf(shown, hot, [from], seconds),
    chance,
    school,
    before,
    said,
    wrong,
  };
}

/** The story's voice and the line after it as one sound, the line made as loud as the sentence before it. */
export function joinNight(
  own: Float32Array,
  line: Float32Array,
  { last, said }: { last: Stretch; said: Stretch },
  rate = RATE,
): Float32Array {
  const part = (sound: Float32Array, { from, to }: Stretch): Float32Array =>
    sound.subarray(Math.round(from * rate), Math.round(to * rate));
  const off = speakingLevel(part(own, last), rate) - speakingLevel(part(line, said), rate);
  const gain = 10 ** (Math.min(MOST_GAIN, Math.max(-MOST_GAIN, off)) / 20);
  return line.map((value, i) => value * gain + (own[i] ?? 0));
}

/** The line after a story: at her pace without a sound, or the take `kept` under the story's voice. */
export function layNight(story: Before, kept: Spoken | null, folder: string): Night {
  const start = cutAt(story.bars) + LAG;
  const { script } = readNight();
  if (kept === null || story.sound === null) {
    const { words, cut } = rehearsal(script.text);
    const said = wordsAt(words, cut.over / NIGHT.long).map(({ word, start: a, end: b }) => ({
      word,
      start: a + start,
      end: b + start,
    }));
    return { ...placeNight(story, said, start + NIGHT.long), sound: null };
  }
  const paced = join(folder, 'night.wav');
  const tempo = `atempo=${String(NIGHT.pace)}`;
  ffmpeg(['-i', kept.sound, '-ac', '1', '-ar', String(RATE), '-af', tempo, paced]);
  const heard = heardIn(loudness(readSound(paced)));
  const words = wordsAt(wordsOf(kept.letters), NIGHT.pace).map(({ word, start: a, end: b }) => ({
    word,
    // The letters' times start a little before the sound and go on a little after it.
    start: Math.max(a, heard.from) - heard.from + start,
    end: Math.max(a, Math.min(b, heard.to)) - heard.from + start,
  }));
  const placed = placeNight(story, words, start + heard.to - heard.from);

  const own = readSound(story.sound, RATE);
  const line = assemble(
    readSound(paced, RATE),
    [{ from: heard.from, to: heard.to, at: start }],
    placed.seconds,
  );
  const file = join(folder, 'whole.wav');
  writeSound(file, joinNight(own, line, { last: story.last, said: placed.said }));
  return { ...placed, sound: file };
}
