/**
 * The one finder: which schools and districts a text names, as people say them, with or without
 * the town and the state ("washburn hs minneapolis", "Fairfax County Public Schools"). It reads the
 * site's own small files (web/src/search/find-format.ts) by the words of the text and weighs each
 * school filed there with the rule the map's search shares (web/src/search/said.ts).
 *
 * The question around a name is taken off first (question.ts). Then it asks for one file a word, and
 * only where nothing fits for a few more: two words as one, then one letter mistyped. It never picks
 * among several that fit alike: they are all given, and `match` says so. A school whose name has
 * another word than was said is `close`, not found, but for one listed by its campus (part.ts).
 */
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
  HIGH_NAMES,
  keyOf,
  mustHave,
  readSaid,
  reread,
  saysDistrict,
  unsaidIn,
  type Said,
} from '../../web/src/search/said.ts';
import { oneEdit } from '../../web/src/search/one-edit.ts';
import { tokenize } from '../../web/src/search/normalize.ts';
import { onlyPartUnsaid, wholeOf } from './part.ts';
import { readings, type Reading } from './question.ts';

/** One of the finder's files as text, or null where the site has none. */
export type ReadFile = (name: string) => Promise<string | null>;

/** The most of a text that is read: letters with the question around the name; of the name; words. */
export const TEXT_MOST = 200;
export const SAID_MOST = 120;
const WORDS_MOST = 12;
/** A longer text is not read another way: each way goes through all its words' lines again. */
const REREAD_MOST = 8;
/** The most words that all the readings of one question have together: the rest are left out. */
const READINGS_MOST = 28;
/**
 * How many names with a word that was not said are weighed, which can only be close: a text of common
 * words alone ("County Public Schools") has thousands. And how many once one that fits is found.
 */
const CLOSE_MOST = 600;
const BEHIND_MOST = 200;
/** How many that are listed by a campus or a part of the school are read without it as well. */
const PARTS_MOST = 200;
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
const ENDS_SCHOOL = /\bschool$/iu;
/** "Oak Glen High, Valley Center": the comma ends the name, and its "High" is a level. */
const HIGH_ENDS = new RegExp(`\\bhigh\\s*,(?=\\s*(?:${[...HIGH_NAMES].join('|')})\\b)`, 'giu');

/** A name as it is read. */
export const readAs = (name: string): Said => readSaid(name.replace(HIGH_ENDS, 'high school,'));

export interface Match {
  readonly entry: Entry;
  readonly cost: number;
  /** It is listed by its campus, or as a part of the school, and that was not said. */
  readonly part: boolean;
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
  /** The name in the text, without the question around it; null where it asks and names nobody. */
  readonly name: string | null;
}

const nothing = (name: string | null): Finding => ({ match: 'none', found: [], alike: 0, name });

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
  let parts = 0;
  for (const key of keys) {
    const text = files.get(wordFile(bucketOf(key))) ?? null;
    if (text === null) continue;
    linesUnder(text, key, state, must, (line, inState) => {
      const tab = line.indexOf('\t');
      const core = line.slice(0, tab);
      let n = unsaid(core, line.slice(tab + 1, line.indexOf('\t', tab + 1)));
      // What was not said can be its campus: it goes with those that fit.
      if (n > 0 && parts < PARTS_MOST && onlyPartUnsaid(line, core, unsaid)) {
        parts++;
        n = 0;
      }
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
      let cost = isWhole(said, entry.name, entry) ? 0 : costOf(said, entry);
      let part = false;
      if (n === 0 && (cost === null || cost >= CLOSE)) {
        const whole = wholeOf(entry);
        const without = whole === null ? null : costOf(said, whole);
        part = without !== null && (cost === null || without < cost);
        if (part) cost = without;
      }
      if (cost === null || (more > 0 && cost >= HALF)) continue;
      best = Math.min(best, cost);
      const known = into.get(entry.id);
      if (known === undefined || known.cost > cost + more)
        into.set(entry.id, { entry, cost: cost + more, part });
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

/** Whether a text says the town of `entry`, beside its name. */
function saysTown(said: Said, { core, city }: Entry): boolean {
  const outside = city.filter((key) => !core.some((word) => keyOf(word) === key));
  if (outside.length > 0) return outside.every((key) => said.core.some((w) => keyOf(w) === key));
  // "Two Rivers High School, Two Rivers" has it twice.
  return city.length > 0 && said.words.filter((word) => keyOf(word) === city[0]).length > 1;
}

/** Whether it says the state of `entry`, beside its name. */
const saysState = (said: Said, { core, state }: Entry): boolean =>
  said.states.some(
    ({ from, to, code }) =>
      code === state &&
      !said.core.slice(from, to).every((word) => core.some((own) => keyOf(own) === keyOf(word))),
  );

/**
 * Whether the text means `plain`, and not `part`, which is called the same but for its campus: it
 * says where that is. "Pine School, Two Rivers" is that one, and not its Quenby Campus in the same
 * town; without a place either can be meant.
 */
function isRather(plain: Entry, part: Entry, said: Said, state: string | null): boolean {
  const inTown = saysTown(said, plain);
  if (plain.state !== part.state) return inTown;
  if (plain.isDistrict || plain.town === part.town)
    return inTown || state !== null || saysState(said, plain);
  return inTown && !saysTown(said, part);
}

/** What was found, best first, and how sure it is. */
function sorted(name: string, said: Said, state: string | null, found: readonly Match[]): Finding {
  const districtFirst = said.levels === '' && !said.school;
  let order = [...found].sort(
    (a, b) =>
      a.cost - b.cost ||
      Number(a.part) - Number(b.part) ||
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
  const parts = order.slice(0, alike).filter(({ part }) => part);
  const plain = parts.length === 0 ? [] : order.slice(0, alike).filter(({ part }) => !part);
  // Or it says a campus itself.
  const isSaid = plain.some(({ entry }) => wholeOf(entry) !== null);
  const behind = parts.filter(
    ({ entry }) => isSaid || plain.some((other) => isRather(other.entry, entry, said, state)),
  );
  if (behind.length > 0) {
    const kept = order.slice(0, alike).filter((match) => !behind.includes(match));
    order = [...kept, ...behind, ...order.slice(alike)];
    alike = kept.length;
  }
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
    name,
  };
}

/** What a name fits as it is said. */
async function asSaid(name: string, state: string | null, read: ReadFile): Promise<Finding> {
  let said = readAs(name);
  // Cut short it could lose its town, and name a school of another one.
  if (name.length > SAID_MOST || said.core.length === 0) return nothing(name);
  const found = new Map<string, Match>();
  await weigh(said, state, read, 0, found);
  // "Mt. Lebanon SD": a school district, where South Dakota has none of that name.
  if (found.size === 0 && said.levels === '' && !said.school && ENDS_SD.test(name)) {
    said = readAs(name.replace(ENDS_SD, ' School District'));
    await weigh(said, state, read, 0, found);
  }
  return found.size === 0 ? nothing(name) : sorted(name, said, state, [...found.values()]);
}

/** What a name that fits nothing can be with two of its words as one, or one letter mistyped. */
async function withSlip(name: string, state: string | null, read: ReadFile): Promise<Finding> {
  const said = readAs(name);
  if (name.length > SAID_MOST || said.core.length === 0 || said.core.length > REREAD_MOST)
    return nothing(name);
  const found = new Map<string, Match>();
  const pairs = said.core.slice(1).map((word, n) => reread(said, n, said.core[n]! + word, true));
  await Promise.all(pairs.map((pair) => weigh(pair, state, read, 2, found)));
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
  return found.size === 0 ? nothing(name) : sorted(name, said, state, [...found.values()]);
}

/** Whether a school found has the words side by side that the question could have as well. */
function hasBeside({ found, alike }: Finding, { first, last }: Reading): boolean {
  return [first, last].every(
    (pair) =>
      pair === null ||
      found.slice(0, alike).some(({ entry: { name, town } }) => {
        const words = ` ${tokenize(name).join(' ')} , ${tokenize(town ?? '').join(' ')} `;
        return words.includes(` ${tokenize(pair.join(' ')).join(' ')} `);
      }),
  );
}

export async function find(
  text: string,
  state: string | null,
  readFile: ReadFile,
): Promise<Finding> {
  if (text.length > TEXT_MOST) return nothing(text);
  const { names, least, apart, things } = readings(text);
  if (names.length === 0) return nothing(null);
  // A file two words are in is asked for once.
  const had = new Map<string, Promise<string | null>>();
  const read: ReadFile = (name) => {
    let file = had.get(name);
    if (file === undefined) had.set(name, (file = readFile(name)));
    return file;
  };
  /** The first reading that fits is meant; one that is only close waits for the others. */
  let close: Finding | null = null;
  let fits: Finding | null = null;
  let words = 0;
  const fit = async (name: string): Promise<Finding> => {
    const { length } = readAs(name).core;
    if (length > WORDS_MOST || (words += length) > READINGS_MOST) return nothing(name);
    return asSaid(name, state, read);
  };
  const apartToo = apart === null ? [] : [{ name: apart, first: null, last: null }];
  for (const reading of [...names, ...apartToo]) {
    // "Pine Hollow | school closed" can be the district's as well.
    if (fits !== null && !ENDS_SCHOOL.test(fits.name ?? '')) break;
    const finding = await fit(reading.name);
    if (finding.match === 'none' || !hasBeside(finding, reading)) continue;
    if (finding.match === 'close') {
      close ??= finding;
      continue;
    }
    if (fits === null || finding.found[0]!.cost <= fits.found[0]!.cost) fits = finding;
    if (fits.found[0]!.cost === 0 && !(things && fits.match === 'several')) break;
  }
  if (fits !== null || close !== null) return fits ?? close!;
  if (least === null) return nothing(null);
  const left = names.some(({ name }) => name === least) ? null : await fit(least);
  return left !== null && left.match !== 'none' ? left : withSlip(least, state, read);
}
