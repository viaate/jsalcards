/**
 * No voice at all: silence as long as the script would take, with each word at a steady reader's
 * pace. For a quick look, and for tests.
 */
import type { Timed } from '../script.ts';
import type { Engine } from './voice.ts';

/** A lively reader's pace: seconds for each syllable, and the rest after a comma and a stop. */
const SYLLABLE = 0.17;
const COMMA = 0.2;
const STOP = 0.38;
const RATE = 24_000;

const syllables = (word: string): number =>
  Math.max(1, (word.toLowerCase().match(/[aeiouy]+|\d/g) ?? []).length);

export function paced(text: string): Timed[] {
  let at = 0;
  return text.split(' ').map((word) => {
    const start = at;
    const end = start + 0.06 + SYLLABLE * syllables(word);
    at = end + (/[.?]$/.test(word) ? STOP : /[,:]$/.test(word) ? COMMA : 0);
    return { text: word, start, end };
  });
}

/** `seconds` of silence as a WAV file. */
export function silence(seconds: number): Buffer {
  const bytes = Math.round(seconds * RATE) * 2;
  const file = Buffer.alloc(44 + bytes);
  file.write('RIFF', 0, 'latin1');
  file.writeUInt32LE(36 + bytes, 4);
  file.write('WAVEfmt ', 8, 'latin1');
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36, 'latin1');
  file.writeUInt32LE(bytes, 40);
  return file;
}

export const PACED: Engine = {
  name: 'paced',
  settings: { syllable: SYLLABLE, comma: COMMA, stop: STOP },
  synthetic: false,
  speak(text) {
    const words = paced(text);
    return Promise.resolve({ sound: silence(words.at(-1)?.end ?? 0), type: 'wav', words });
  },
};
