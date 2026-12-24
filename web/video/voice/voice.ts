/**
 * The voice, as one step that can be replaced: text in, a sound file and the time of each word
 * out. Every answer is kept under a name worked out from all that made it (the engine, its
 * settings, the text), with the sound's own hash, so the same script is never made, or paid for,
 * twice, and a kept file that was cut short or changed is never used.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Timed } from '../script.ts';

/** What an engine answers: the sound, its file type, and every word of the text in order. */
export interface Answer {
  readonly sound: Buffer;
  readonly type: 'mp3' | 'wav';
  readonly words: readonly Timed[];
  /** What the service said of it, to find it again there: never a key. */
  readonly note?: string;
}

/** Where a paid answer is written as it came, before anything reads it, so none is ever lost. */
export interface Raw {
  read(): string | null;
  write(answer: string): void;
}

export interface Engine {
  readonly name: string;
  /** Everything but the text that changes how it sounds. */
  readonly settings: Readonly<Record<string, string | number | boolean>>;
  /** Whether people must be told the voice is not a person's (docs/video.md). */
  readonly synthetic: boolean;
  speak(text: string, raw: Raw): Promise<Answer>;
}

export interface Speech {
  readonly key: string;
  /** The sound file. */
  readonly file: string;
  readonly words: readonly Timed[];
}

const sha = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');

/** The name a text's sound is kept under. */
export function keyOf(engine: Pick<Engine, 'name' | 'settings'>, text: string): string {
  const settings = Object.entries(engine.settings).sort(([a], [b]) => (a < b ? -1 : 1));
  return sha(JSON.stringify([engine.name, settings, text])).slice(0, 32);
}

interface Kept {
  readonly engine: string;
  readonly settings: Engine['settings'];
  readonly text: string;
  readonly sound: string;
  readonly sha256: string;
  readonly words: readonly Timed[];
  readonly note?: string | undefined;
}

/** The kept sound of `key` in `folder`, or null when there is none whole. */
export function kept(folder: string, key: string): Speech | null {
  const note = join(folder, `${key}.json`);
  if (!existsSync(note)) return null;
  const was = JSON.parse(readFileSync(note, 'utf8')) as Kept;
  const file = join(folder, was.sound);
  if (!existsSync(file) || sha(readFileSync(file)) !== was.sha256) return null;
  return { key, file, words: was.words };
}

/** The sound of `text`: the kept one, else a new one, kept before anything else is done with it. */
export async function speech(engine: Engine, text: string, folder: string): Promise<Speech> {
  const key = keyOf(engine, text);
  const before = kept(folder, key);
  if (before !== null) return before;
  // Before the engine is asked: a folder that cannot be written costs nothing then.
  mkdirSync(folder, { recursive: true });
  const raw = join(folder, `${key}.raw`);
  const { sound, type, words, note } = await engine.speak(text, {
    read: () => (existsSync(raw) ? readFileSync(raw, 'utf8') : null),
    write: (answer) => {
      writeFileSync(`${raw}.part`, answer);
      renameSync(`${raw}.part`, raw);
    },
  });
  const name = `${key}.${type}`;
  writeFileSync(join(folder, name), sound);
  const said: Kept = {
    engine: engine.name,
    settings: engine.settings,
    text,
    sound: name,
    sha256: sha(sound),
    words,
    note,
  };
  // The note last and whole: without it the sound is not taken for a finished one.
  writeFileSync(join(folder, `${key}.part`), `${JSON.stringify(said, null, 1)}\n`);
  renameSync(join(folder, `${key}.part`), join(folder, `${key}.json`));
  rmSync(raw, { force: true });
  if (words.map((word) => word.text).join(' ') !== text) {
    throw new Error(`${engine.name} did not say the whole script (kept as ${key})`);
  }
  return { key, file: join(folder, name), words };
}

/**
 * The words of `text` from the time of each of its characters: a word runs from the start of its
 * first to the end of its last.
 */
export function wordsOf(text: string, starts: readonly number[], ends: readonly number[]): Timed[] {
  if (starts.length !== text.length || ends.length !== text.length) {
    throw new Error('the times are not those of the text');
  }
  return [...text.matchAll(/\S+/g)].map((found) => ({
    text: found[0],
    start: starts[found.index] ?? 0,
    end: ends[found.index + found[0].length - 1] ?? 0,
  }));
}
