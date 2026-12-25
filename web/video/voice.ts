/**
 * The voice that tells a storm: ElevenLabs' Jessica, with the time of every letter she says.
 *
 * Letters are paid for, so nothing is asked for twice. The sound and its times are kept beside the
 * script under a name made from the text; an answer is written down before it is looked at; and
 * when one is lost on the way, it is fetched from ElevenLabs' own list of what was made, which
 * costs nothing. Only an answer that surely was not paid for is asked for again.
 *
 * The key: where the network adds it, none is sent. With ELEVENLABS_API_KEY set, that one is.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { isOf, readLetters } from './voice-times.ts';
import type { Letters } from './voice-times.ts';
import { numberText } from './words.ts';

export const VOICE = 'Jessica';
export const MODEL = 'eleven_v4';
const API = 'https://api.elevenlabs.io';
const FORMAT = 'mp3_44100_128';

const ANSWER_MS = 120_000;
const TIMEOUT_MS = 30_000;
/** How long to wait before asking again, each time. */
const PAUSES_MS = [5_000, 15_000];
/** A run that asked this long ago and left no answer is over. */
const ASKING_MS = 3 * 60_000;

/** What reaches the network, so a test can stand in for it. */
export interface Outside {
  readonly fetch: typeof fetch;
  /** ELEVENLABS_API_KEY, or nothing where the network adds the key itself. */
  readonly key?: string | undefined;
  readonly wait: (ms: number) => Promise<void>;
  readonly now: () => number;
}

export interface Spoken {
  /** The file of the sound, and the times of its letters. */
  readonly sound: string;
  readonly letters: Letters;
  /** Letters paid for now: 0 when the voice was there already. */
  readonly paid: number;
}

const BUSY = 'another run is asking for this voice right now: try again in a few minutes';

/** ElevenLabs said no: asking the same again would not help. */
class Refused extends Error {}
/** It was turned away at the door, so nothing was paid for. */
class Busy extends Error {}
/** It may have been paid for, and what came back is no answer. */
class Lost extends Error {
  /** Nothing came in time: it may still be at work, so nothing says yet that it is not paid for. */
  readonly slow: boolean;
  constructor(message: string, slow = false) {
    super(message);
    this.slow = slow;
  }
}

/** The first cause: "fetch failed" says nothing, the proxy's answer under it does. */
function rootOf(error: unknown): string {
  let at = error;
  while (at instanceof Error && at.cause instanceof Error) at = at.cause;
  return at instanceof Error ? at.message : 'no answer';
}
const isSlow = (error: unknown): boolean => error instanceof Error && error.name === 'TimeoutError';

/** The names a text's files have in `folder`. */
export function filesOf(
  text: string,
  folder: string,
): { sound: string; times: string; answer: string; asking: string } {
  const hash = createHash('sha256').update(`${VOICE}\n${MODEL}\n${text}`).digest('hex');
  const file = (end: string): string => join(folder, `voice-${hash.slice(0, 12)}.${end}`);
  return {
    sound: file('mp3'),
    times: file('json'),
    answer: file('answer.json'),
    asking: file('asking.json'),
  };
}

/** Whole or not at all, for a run can be stopped at any moment. */
function write(file: string, bytes: string | Uint8Array): void {
  writeFileSync(`${file}.part`, bytes);
  renameSync(`${file}.part`, file);
}

/**
 * Adds the letters just paid for to the note of every other voice still waited for in `folder`, so
 * they are not taken for that one's (its note says how many were used when it was asked for).
 */
function countIn(folder: string, own: string, cost: number): void {
  for (const name of readdirSync(folder)) {
    const file = join(folder, name);
    if (!name.endsWith('.asking.json') || file === own) continue;
    const { used } = recordOf(parse(readFileSync(file, 'utf8')));
    if (typeof used !== 'number') continue;
    const { atime, mtime } = statSync(file);
    write(file, `${JSON.stringify({ used: used + cost })}\n`);
    // Its age says whether the run that asked is still at it.
    utimesSync(file, atime, mtime);
  }
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

const isThere = (value: unknown): boolean => value !== null && value !== undefined;

const recordOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** The sound and the letters' times of an answer to with-timestamps, held to `text`. */
export function readAnswer(value: unknown, text: string): { sound: Buffer; letters: Letters } {
  const answer = recordOf(value);
  const sound = Buffer.from(
    typeof answer.audio_base64 === 'string' ? answer.audio_base64 : '',
    'base64',
  );
  const isMp3 =
    sound.toString('latin1', 0, 3) === 'ID3' || (sound[0] === 0xff && (sound[1] ?? 0) >= 0xe0);
  if (sound.length < 1000 || !isMp3) throw new Error('there is no sound in the answer');
  // Its own reading of numbers and the like is in the second one.
  const both = [answer.alignment, answer.normalized_alignment].filter(isThere);
  const read = both.map(readLetters);
  const letters = read.find((each) => isOf(each, text));
  if (letters === undefined) {
    const said = read[0]?.characters.join('');
    throw new Error(
      said === undefined
        ? 'the answer has no times for the letters'
        : `the times are for other letters than the text's: "${firstOther(text, said)}"`,
    );
  }
  return { sound, letters };
}

/** Where `said` starts to differ from `text`, with a few letters around it. */
function firstOther(text: string, said: string): string {
  let i = 0;
  while (i < said.length && said[i] === text[i]) i++;
  return said.slice(Math.max(0, i - 15), i + 15);
}

/**
 * The list of what was made gives for each letter how long it is, under the name of when it ends
 * (seen on Dec 24, 2026, for this model): the ends worked out, as an answer has them.
 */
function endsOf(times: Record<string, unknown>): Record<string, unknown> {
  const whole = (value: unknown): unknown => {
    const row = recordOf(value);
    const { character_start_times_seconds: starts, character_end_times_seconds: ends } = row;
    if (!Array.isArray(starts) || !Array.isArray(ends)) return value;
    const [last, over] = [Number(starts.at(-1)), Number(ends.at(-1))];
    if (starts.length < 2 || over >= last) return value;
    const added = ends.map((long, i) => Number(starts[i]) + Number(long));
    return { ...row, character_end_times_seconds: added };
  };
  return Object.fromEntries(Object.entries(times).map(([name, value]) => [name, whole(value)]));
}

/** The voice of `text` already in `folder`, or null. */
export function keptVoice(text: string, folder: string): Spoken | null {
  const files = filesOf(text, folder);
  if (!existsSync(files.times) || !existsSync(files.sound)) return null;
  const kept = recordOf(parse(readFileSync(files.times, 'utf8')));
  if (kept.text !== text) throw new Error(`${files.times} is not of this text: move it away`);
  return { sound: files.sound, letters: readLetters(kept.alignment), paid: 0 };
}

/** Keeps a voice in `folder`: the sound first, for the times say that it is whole. */
export function keepVoice(
  text: string,
  folder: string,
  { sound, letters }: { readonly sound: Uint8Array; readonly letters: Letters },
): void {
  if (!isOf(letters, text)) throw new Error("the times are for other letters than the text's");
  const files = filesOf(text, folder);
  mkdirSync(folder, { recursive: true });
  write(files.sound, sound);
  const alignment = {
    characters: letters.characters,
    character_start_times_seconds: letters.starts,
    character_end_times_seconds: letters.ends,
  };
  write(files.times, `${JSON.stringify({ text, voice: VOICE, model: MODEL, alignment })}\n`);
}

/**
 * The voice of `text`, from `folder` when it is there. `free` never pays: it only takes what was
 * paid for before. `steady`, 0 to 1, is how evenly she reads it: 1 is flat.
 */
export async function speak(
  text: string,
  folder: string,
  outside: Outside,
  { free = false, steady }: { readonly free?: boolean; readonly steady?: number } = {},
): Promise<Spoken> {
  const kept = keptVoice(text, folder);
  if (kept !== null) return kept;
  const files = filesOf(text, folder);
  mkdirSync(folder, { recursive: true });
  const { fetch, key, wait, now } = outside;
  const headers = key === undefined || key === '' ? {} : { 'xi-api-key': key };
  /** No message shows the key, whoever wrote it. */
  const clean = (words: string): string =>
    key === undefined || key === '' ? words : words.replaceAll(key, '(the key)');

  const done = (value: unknown): Spoken => {
    const { sound, letters } = readAnswer(value, text);
    keepVoice(text, folder, { sound, letters });
    rmSync(files.answer, { force: true });
    rmSync(files.asking, { force: true });
    return { sound: files.sound, letters, paid: 0 };
  };

  /** What ElevenLabs says went wrong, in its own words. */
  const why = async (response: Response): Promise<string> => {
    const body = await response.text().catch(() => '');
    const { detail } = recordOf(parse(body));
    const { message, status } = recordOf(detail);
    const words = [detail, status, message].filter((each) => typeof each === 'string');
    return clean([String(response.status), ...words].join(', '));
  };
  const refusal = async (response: Response): Promise<Refused> => {
    const words = await why(response);
    return new Refused(
      response.status === 401 && !/quota|credit/i.test(words)
        ? `ElevenLabs does not take the key (${words}): the network adds none, and ELEVENLABS_API_KEY is ${
            key === undefined || key === '' ? 'not set' : 'not right'
          }`
        : `ElevenLabs refused: ${words}`,
    );
  };

  /** Reads something that costs nothing, so it is asked for again when it fails. */
  const get = async <T>(path: string, read: (response: Response) => Promise<T>): Promise<T> => {
    for (let go = 0; ; go++) {
      let last: unknown;
      try {
        const response = await fetch(`${API}${path}`, {
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.ok) return await read(response);
        if (response.status < 500 && response.status !== 429) throw await refusal(response);
        last = new Error(await why(response));
      } catch (error) {
        if (error instanceof Refused) throw error;
        last = error;
      }
      const pause = PAUSES_MS[go];
      if (pause === undefined) {
        const said = clean(rootOf(last));
        throw new Error(`ElevenLabs does not answer (${said}): try again in a few minutes`);
      }
      await wait(pause);
    }
  };
  const getJson = (path: string): Promise<Record<string, unknown>> =>
    get(path, async (response) => recordOf(await response.json()));

  const letters = async (): Promise<{ used: number; left: number; again: string }> => {
    const plan = await getJson('/v1/user/subscription');
    const {
      character_count: used,
      character_limit: most,
      next_character_count_reset_unix: at,
    } = plan;
    if (typeof used !== 'number' || typeof most !== 'number') {
      throw new Error(
        'ElevenLabs does not say how many letters are left, so nothing was asked for',
      );
    }
    const again = typeof at === 'number' ? new Date(at * 1000).toISOString().slice(0, 10) : '';
    return { used, left: Math.max(0, most - used), again };
  };

  const voice = async (): Promise<string> => {
    const { voices } = await getJson('/v1/voices');
    const all = (Array.isArray(voices) ? (voices as unknown[]) : []).map(recordOf);
    // "Jessica - Playful, Bright, Warm".
    const named = all.filter(({ name }) => {
      return typeof name === 'string' && name.split(' - ')[0]?.trim() === VOICE;
    });
    const own = named.filter(({ category }) => category === 'premade');
    const [found, another] = own.length > 0 ? own : named;
    if (typeof found?.voice_id !== 'string') {
      throw new Error(`there is no voice named ${VOICE} in this ElevenLabs account`);
    }
    if (another !== undefined) throw new Error(`there are two voices named ${VOICE}`);
    return found.voice_id;
  };

  /** The same words said before, from ElevenLabs' own list: they are paid for. */
  const saidBefore = async (id: string): Promise<unknown> => {
    const list = await getJson('/v1/history?page_size=100');
    const items = (Array.isArray(list.history) ? (list.history as unknown[]) : []).map(recordOf);
    // This model's words are in the list's "dialogue", an older one's beside it. Newest first.
    const item = items.find((each) => {
      const { dialogue } = each;
      const [part, more] = Array.isArray(dialogue) ? (dialogue as unknown[]).map(recordOf) : [each];
      return (
        more === undefined &&
        part?.text === text &&
        part.voice_id === id &&
        each.model_id === MODEL &&
        each.output_format === FORMAT
      );
    });
    if (typeof item?.history_item_id !== 'string') return undefined;
    const path = `/v1/history/${encodeURIComponent(item.history_item_id)}`;
    const whole = await getJson(path);
    const times = endsOf(recordOf(whole.alignments ?? item.alignments));
    if (![times.alignment, times.normalized_alignment].some(isThere)) return undefined;
    const sound = await get(`${path}/audio`, async (response) =>
      Buffer.from(await response.arrayBuffer()),
    );
    return { ...times, audio_base64: sound.toString('base64') };
  };
  /** The voice out of that list, or null when it has none that reads. */
  const recovered = async (id: string): Promise<Spoken | null> => {
    const found = await saidBefore(id);
    try {
      return found === undefined ? null : done(found);
    } catch {
      return null;
    }
  };

  /** Asks once, and pays. Throws Refused, Busy or Lost. */
  const pay = async (id: string): Promise<{ answer: string; cost: number }> => {
    let response: Response;
    try {
      response = await fetch(
        `${API}/v1/text-to-speech/${encodeURIComponent(id)}/with-timestamps?output_format=${FORMAT}`,
        {
          method: 'POST',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({
            text,
            model_id: MODEL,
            ...(steady === undefined ? {} : { voice_settings: { stability: steady } }),
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(ANSWER_MS),
        },
      );
    } catch (error) {
      throw new Lost(clean(rootOf(error)), isSlow(error));
    }
    if (response.status === 429) throw new Busy(await why(response));
    if (response.status >= 500) throw new Lost(await why(response));
    if (!response.ok) throw await refusal(response);
    const answer = await response.text().catch((error: unknown) => {
      throw new Lost('the answer broke off', isSlow(error));
    });
    return { answer, cost: Number(response.headers.get('character-cost') ?? text.length) };
  };

  // An answer that came and was not read to its end.
  let broken = '';
  if (existsSync(files.answer)) {
    try {
      return done(parse(readFileSync(files.answer, 'utf8')));
    } catch (error) {
      broken = error instanceof Error ? error.message : '';
    }
  }
  const asked = existsSync(files.asking)
    ? recordOf(parse(readFileSync(files.asking, 'utf8')))
    : null;
  if (asked !== null && now() - statSync(files.asking).mtimeMs < ASKING_MS) {
    throw new Error(BUSY);
  }

  const id = await voice();
  const before = await recovered(id);
  if (before !== null) return before;
  if (broken !== '') {
    throw new Error(
      `${files.answer} is paid for and does not read: ${broken}. Change a word of the text, or ` +
        'move that file away to pay for the same text again',
    );
  }
  if (free) throw new Error('this text was never said before, so it would have to be paid for');
  let { used, left, again } = await letters();
  if (asked !== null && used !== asked.used) {
    throw new Error(
      `a run was stopped while it asked for this voice, and letters were used since: it may be ` +
        `paid for. Move ${files.asking} away to pay for it again`,
    );
  }
  rmSync(files.asking, { force: true });

  for (let go = 0; ; go++) {
    if (left < text.length) {
      throw new Error(
        `${numberText(left)} letters are left at ElevenLabs this month and the text has ` +
          `${numberText(text.length)}: no voice${again === '' ? '' : ` until ${again}`}`,
      );
    }
    try {
      // Of two runs at the same moment, one writes this file and the other stops here.
      writeFileSync(files.asking, `${JSON.stringify({ used })}\n`, { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      throw new Error(BUSY, { cause: error });
    }
    const meanwhile = keptVoice(text, folder);
    if (meanwhile !== null) {
      rmSync(files.asking, { force: true });
      return meanwhile;
    }
    try {
      const { answer, cost } = await pay(id);
      // Written down before anything can go wrong with it.
      write(files.answer, answer);
      countIn(folder, files.asking, cost);
      try {
        return { ...done(parse(answer)), paid: cost };
      } catch (error) {
        const back = await recovered(id);
        if (back !== null) return { ...back, paid: cost };
        rmSync(files.asking, { force: true });
        const what = error instanceof Error ? error.message : '';
        throw new Refused(
          `the voice came and does not read: ${what}. It is kept in ${files.answer}`,
        );
      }
    } catch (error) {
      if (error instanceof Refused) rmSync(files.asking, { force: true });
      // Anything else, a full disk say, came after the answer: the next run looks for it.
      if (!(error instanceof Busy || error instanceof Lost)) throw error;
      const pause = PAUSES_MS[go];
      if (error instanceof Lost) {
        // It may have been made and paid for all the same.
        await wait(PAUSES_MS[0] ?? 0);
        const back = await recovered(id);
        if (back !== null) return { ...back, paid: text.length };
        // The next run finds the note of this one, and the voice in the list by then.
        if (error.slow) {
          throw new Error(
            'the voice was asked for and did not come in time, and may still be made and paid for: ' +
              'run the same command again in 3 minutes, it looks for that one first',
            { cause: error },
          );
        }
        const since = await letters();
        if (since.used !== used) {
          throw new Error(
            `the voice was asked for and did not come (${error.message}), and letters were used: ` +
              `run it again in some minutes, it may be in ElevenLabs' list by then`,
            { cause: error },
          );
        }
        ({ used, left, again } = since);
      }
      rmSync(files.asking, { force: true });
      if (pause === undefined) {
        throw new Error('ElevenLabs does not say it, and nothing was paid for', { cause: error });
      }
      await wait(pause);
    }
  }
}
