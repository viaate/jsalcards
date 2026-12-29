/**
 * The one finder: which schools and districts a text names, as people say them, with or without
 * the town and the state ("washburn hs minneapolis", "Fairfax County Public Schools"). It reads the
 * site's own small files (web/src/search/find-format.ts) by the words of the text and weighs each
 * school filed there with the rule the map's search shares (web/src/search/said.ts).
 *
 * It asks for one file a word, and only where nothing fits for a few more: two words as one, then
 * one letter mistyped. It never picks among several that fit alike: they are all given, and
 * `match` says so. A school whose name has another word than was said is `close`, not found.
 */
import { bare } from '../../web/src/search/filed.ts';
import {
  bucketOf,
  entryOf,
  keysFor,
  lettersFile,
  linesUnder,
  wordFile,
  wordsOf,
  type Entry,
} from '../../web/src/search/find-format.ts';
import {
  CLOSE,
  TYPO,
  UNSAID_LEAST,
  costOf,
  isWhole,
  keyOf,
  mustHave,
  readSaid,
  reread,
  saysDistrict,
  unsaidIn,
  type Said,
} from '../../web/src/search/said.ts';
import { oneEdit } from '../../web/src/search/one-edit.ts';

/** One of the finder's files as text, or null where the site has none. */
export type ReadFile = (name: string) => Promise<string | null>;

/** The most of a text that is read: letters, and words. */
export const SAID_MOST = 120;
const WORDS_MOST = 12;
/** A longer text is not read another way: each way goes through all its words' lines again. */
const REREAD_MOST = 8;
/**
 * How many names with a word that was not said are weighed, which can only be close: a text of common
 * words alone ("County Public Schools") has thousands. And how many once one that fits is found.
 */
const CLOSE_MOST = 600;
const BEHIND_MOST = 200;
/** How far apart two may be and still fit alike: a word that may be left out ("Catholic"). */
const ALIKE = 1;
/** Words that may be mistyped, and what each is tried as. A shorter word is too like others. */
const MISTYPED_WORDS = 4;
const MISTYPED_LEAST = 5;
const TRIES = 5;
/** The same where every word is one that names have: a slip is less likely then. */
const TRIES_KNOWN = 2;
/** What a word of a name that was not said costs (said.ts COST.extra). */
const HALF = 10;
const ENDS_SD = /[\s,]+S\.?D\.?\s*$/iu;

export interface Match {
  readonly entry: Entry;
  readonly cost: number;
}

export interface Finding {
  /**
   * one: just this. several: more than one fits alike. close: none has just that name, and these
   * come nearest. none: nothing.
   */
  readonly match: 'one' | 'several' | 'close' | 'none';
  /** Best first; the first `alike` of them fit equally well. */
  readonly found: readonly Match[];
  readonly alike: number;
}

const NOTHING: Finding = { match: 'none', found: [], alike: 0 };

/** Everything filed under the text's words that it can name, best first. */
async function weigh(
  said: Said,
  state: string | null,
  read: ReadFile,
  more: number,
  into: Map<string, Match>,
): Promise<void> {
  const must = mustHave(said);
  const { keys, files: names } = keysFor(said, must);
  const files = new Map(
    await Promise.all(names.map(async (name) => [name, await read(name)] as const)),
  );
  const unsaid = unsaidIn(said);
  /**
   * The lines by how many words of the name were not said, each with its state before it: one is
   * filed under two words, and one of a district that is in two states in both.
   */
  const lines: Set<string>[] = [];
  for (const key of keys) {
    const text = files.get(wordFile(bucketOf(key))) ?? null;
    if (text === null) continue;
    linesUnder(text, key, state, must, (line, inState) => {
      const [core = '', joined = ''] = line.split('\t', 2);
      const n = unsaid(core, joined);
      // Read another way, it has to be the whole name: a slip and half a name are a guess.
      if (more > 0 && n * UNSAID_LEAST >= HALF) return;
      (lines[n] ??= new Set<string>()).add(inState + line);
    });
  }
  let best = Infinity;
  let weighed = 0;
  for (const [n, group] of lines.entries()) {
    if (group === undefined) continue;
    // None of these can fit as well as what is found: they only follow it.
    const most = best + ALIKE < n * UNSAID_LEAST ? BEHIND_MOST : CLOSE_MOST;
    for (const line of group) {
      if (n > 0 && ++weighed > most) return;
      const entry = entryOf(line.slice(2), line.slice(0, 2));
      const cost = isWhole(said, entry.name, entry) ? 0 : costOf(said, entry);
      if (cost === null || (more > 0 && cost >= HALF)) continue;
      best = Math.min(best, cost);
      const known = into.get(entry.id);
      if (known === undefined || known.cost > cost + more)
        into.set(entry.id, { entry, cost: cost + more });
    }
  }
}

/** The words one letter from `word`, most used first. */
async function spelledLike(
  word: string,
  read: ReadFile,
): Promise<{ known: boolean; like: string[] }> {
  const text = (await read(lettersFile(word))) ?? '';
  const like: [string, number][] = [];
  let known = false;
  for (const length of [word.length - 1, word.length, word.length + 1])
    wordsOf(text, length, (other, count) => {
      if (other === word) known = true;
      else if (oneEdit(word, other) && keyOf(other) !== keyOf(word)) like.push([other, count]);
    });
  like.sort((a, b) => b[1] - a[1]);
  return { known, like: like.slice(0, TRIES).map(([other]) => other) };
}

export async function find(
  text: string,
  state: string | null,
  readFile: ReadFile,
): Promise<Finding> {
  // Cut short it could lose its town, and name a school of another one.
  if (text.length > SAID_MOST) return NOTHING;
  const name = bare(text);
  let said = readSaid(name);
  if (said.core.length === 0 || said.core.length > WORDS_MOST) return NOTHING;
  // A file two words are in is asked for once.
  const had = new Map<string, Promise<string | null>>();
  const read: ReadFile = (name) => {
    let file = had.get(name);
    if (file === undefined) had.set(name, (file = readFile(name)));
    return file;
  };
  const found = new Map<string, Match>();
  await weigh(said, state, read, 0, found);
  // "Mt. Lebanon SD": a school district, where South Dakota has none of that name.
  if (found.size === 0 && said.levels === '' && !said.school && ENDS_SD.test(name)) {
    said = readSaid(name.replace(ENDS_SD, ' School District'));
    await weigh(said, state, read, 0, found);
  }
  if (found.size === 0 && said.core.length > REREAD_MOST) return NOTHING;
  if (found.size === 0) {
    const pairs = said.core.slice(1).map((word, n) => reread(said, n, said.core[n]! + word, true));
    await Promise.all(pairs.map((pair) => weigh(pair, state, read, 2, found)));
  }
  if (found.size === 0) {
    const inState = (at: number): boolean => said.states.some((s) => s.from <= at && at < s.to);
    const words = said.core
      .map((word, at) => ({ word, at }))
      .filter(
        ({ word, at }) => /^[a-z]+$/u.test(word) && word.length >= MISTYPED_LEAST && !inState(at),
      )
      .slice(0, MISTYPED_WORDS);
    const spelled = await Promise.all(
      words.map(async ({ word, at }) => ({ at, ...(await spelledLike(word, read)) })),
    );
    // A word no name has is the one mistyped; only where all are known may it be any of them.
    for (const known of [false, true]) {
      const tries = spelled
        .filter((each) => each.known === known)
        .flatMap(({ at, like }) =>
          like.slice(0, known ? TRIES_KNOWN : TRIES).map((word) => reread(said, at, word)),
        );
      await Promise.all(tries.map((again) => weigh(again, state, read, TYPO, found)));
      if (found.size > 0) break;
    }
  }
  if (found.size === 0) return NOTHING;
  const districtFirst = said.levels === '' && !said.school;
  const order = [...found.values()].sort(
    (a, b) =>
      a.cost - b.cost ||
      (a.entry.isDistrict === b.entry.isDistrict
        ? 0
        : a.entry.isDistrict === districtFirst
          ? -1
          : 1) ||
      (a.entry.state < b.entry.state ? -1 : a.entry.state > b.entry.state ? 1 : 0) ||
      a.entry.position - b.entry.position,
  );
  const best = order[0]!.cost;
  const after = order.findIndex(({ cost }) => cost > best + ALIKE);
  let alike = after < 0 ? order.length : after;
  // "Los Angeles Unified" is that district, and none of the schools that have its words too.
  if (saysDistrict(said)) {
    const whole = order.filter(({ entry }) => isWhole(said, entry.name, entry));
    if (whole.some(({ entry }) => entry.isDistrict)) {
      order.sort((x, y) => Number(whole.includes(y)) - Number(whole.includes(x)));
      alike = whole.length;
    }
  }
  return {
    match: best >= CLOSE ? 'close' : alike === 1 ? 'one' : 'several',
    found: order,
    alike,
  };
}
