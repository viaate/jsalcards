/**
 * The voice of a spoken video: what may be said at all, the take it is made from, and a stand-in
 * for a look at the picture that costs no letters.
 */
import { endingOf } from './script-read.ts';
import { pausesOf } from './voice-plan.ts';
import type { Heard } from './voice-sound.ts';
import { heardIn, loudness, readSound } from './voice-sound.ts';
import { cutOf, wordsOf } from './voice-times.ts';
import type { Cut, Letters, Word } from './voice-times.ts';
import type { Spoken } from './voice.ts';

/** How long a spoken video may be, in seconds. */
const SECONDS = [12, 26] as const;

/** The address is on the picture, and nobody is called to it. */
const ADVERT = /\bdot com\b|\.com\b|\bsee who\b|\blook it up\b|\bgot snow\b/i;

/** Her last sentence, and no other, brings the story back to Snowlight by its name. */
const NAME = /\bsnowlight\b/i;

/** Why `text` is not to be said, whatever it tells. */
export function wrongText(text: string): string[] {
  // A number is one word to her, and neither its marks nor the one in "Presidents' Day" is a pause.
  const plain = text.replaceAll(/\d+(?:[,.:]\d+)*/g, 'many').replaceAll(/s['’](?= )/g, 's');
  const wrong = endingOf(plain);
  if (!/[.!?]$/.test(text)) wrong.push('it ends without a full stop');
  const advert = ADVERT.exec(text)?.[0];
  if (advert !== undefined) wrong.push(`"${advert}" advertises`);
  const sentences = text.split(/(?<=[.!?])\s+/);
  if (!NAME.test(sentences.at(-1) ?? '')) wrong.push('its last sentence does not name Snowlight');
  if (sentences.slice(0, -1).some((one) => NAME.test(one))) {
    wrong.push('it names Snowlight before the end');
  }
  return wrong;
}

/** Why a video of `seconds` is not to be made, or an empty list. */
function wrongLength(seconds: number): string[] {
  const [least, most] = SECONDS;
  return seconds >= least && seconds <= most
    ? []
    : [`${seconds.toFixed(1)} s is not ${String(least)} to ${String(most)}: change the words`];
}

/** A voice ready for its video. */
export interface Take {
  /** The file of the sound, or null for a rehearsal without one. */
  readonly sound: string | null;
  readonly cut: Cut;
  readonly words: readonly Word[];
  /** Why this voice is not to be used, and what a person looks at. */
  readonly wrong: readonly string[];
  readonly look: readonly string[];
}

function takeOf(letters: Letters, heard: Heard, sound: string | null): Take {
  const words = wordsOf(letters);
  const cut = cutOf(words, heard);
  const { wrong, look } = pausesOf(words, heard);
  return { sound, cut, words, wrong: [...wrong, ...wrongLength(cut.seconds)], look };
}

/** What she said (voice.ts), as the video takes it. */
export const said = ({ sound, letters }: Spoken): Take =>
  takeOf(letters, heardIn(loudness(readSound(sound))), sound);

/** How long a letter, a figure and what comes after a word take her: right within 2% for four takes. */
const LETTER = 0.065;
const FIGURE = 0.2;
const BETWEEN = 0.1;
const AFTER_STOP = 0.2;

/** `text` at her pace, with no sound: for a look at the picture before any letter is paid for. */
export function rehearsal(text: string): Take {
  const characters = Array.from(text);
  const [starts, ends]: [number[], number[]] = [[], []];
  let now = 0;
  characters.forEach((letter, i) => {
    starts.push(now);
    if (/\s/.test(letter)) now += /[.!?]/.test(characters[i - 1] ?? '') ? AFTER_STOP : BETWEEN;
    else if (/\d/.test(letter)) now += FIGURE;
    else if (/\p{L}/u.test(letter)) now += LETTER;
    ends.push(now);
  });
  return takeOf({ characters, starts, ends }, { from: 0, to: now, silences: [] }, null);
}

/** Why `text` is not worth its letters: known before any is paid for. */
export const wrongSize = (text: string): string[] => wrongLength(rehearsal(text).cut.seconds);
