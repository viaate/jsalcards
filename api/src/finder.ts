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
      let cost = isAll(said, entry) ? 0 : costOf(said, entry);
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

/** Whether a text is a name as it is written and its place: the "in" of "Quenby, IN" is a state too. */
const isAll = (said: Said, entry: Entry): boolean =>
  isWhole(said, entry.name, entry) &&
  (tokenize(entry.name).at(-1) === said.words.at(-1) ||
    said.states.every(({ to, code }) => code === entry.state || to < said.core.length));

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
  // "Quenby Middle School" has a level that was not said: it is no plainer than the campuses.
  if (plain.levels !== said.levels && plain.levels !== part.levels) return false;
  if (plain.state !== part.state) return inTown;
  if (plain.isDistrict || plain.town === part.town)
    return inTown || state !== null || saysState(said, plain);
  return inTown && !saysTown(said, part);
}

/** What a text says beside a state. */
const besideState = ({ core, states }: Said): string[] =>
  core.filter((_, at) => !states.some(({ from, to }) => from <= at && at < to));

/** Whether all that a text says is a town, by its whole name, that `entry` is in. */
const isTownOf = (said: Said, { city }: Entry): boolean =>
  city.length > 0 &&
  [...besideState(said), ...said.soft].every((word) => city.includes(keyOf(word))) &&
  city.every((key) => said.core.some((word) => keyOf(word) === key));

/** Whether it is a district whose name has every word of a text. */
const isNamedSo = (said: Said, { isDistrict, core, soft }: Entry): boolean =>
  isDistrict &&
  [...besideState(said), ...said.soft].every((word) => core.includes(word) || soft.includes(word));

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
  // "Los Angeles Unified" is that district, and none of the schools that have its words too. But
  // "Two Rivers City" is as well the one that is listed as "Two Rivers City 33".
  if (saysDistrict(said)) {
    const isMeant = new Set(order.filter(({ entry }) => isAll(said, entry)));
    if ([...isMeant].some(({ entry }) => entry.isDistrict)) {
      if (!said.district && !said.schools)
        for (const match of order.slice(0, alike))
          if (isNamedSo(said, match.entry)) isMeant.add(match);
      order.sort((x, y) => Number(isMeant.has(y)) - Number(isMeant.has(x)));
      alike = isMeant.size;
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

/**
 * What a question means that asks of a town and names no school in it: "schools closed in Two
 * Rivers" are its district's, and "snow day chance Two Rivers" is not asked of the one school that is
 * called by the town. Which names are towns, and in which states, is known from the schools there.
 */
function ofTown(finding: Finding, { name, subject }: Reading, state: string | null): Finding {
  const said = readAs(name);
  const saysKind = said.levels !== '' || said.school || said.schools || said.district;
  if (subject === null || saysKind) return finding;
  const inTown = finding.found.filter(({ entry }) => isTownOf(said, entry));
  // "Quenby Campus, Quenby" says more than the town.
  const [town] = inTown[0]?.entry.city ?? [];
  if (said.words.filter((word) => keyOf(word) === town).length > 1) return finding;
  const states = inTown.map(({ entry }) => entry.state);
  if (states.length === 0 && subject !== 'place') return finding;
  const districts = finding.found.filter(({ entry, cost }) => entry.isDistrict && cost < CLOSE);
  // "Two Rivers school closings" can be asked of a school called so in another town.
  const isElsewhere = finding.found
    .slice(0, finding.alike)
    .some(({ entry }) => !entry.isDistrict && !isTownOf(said, entry));
  if (subject === 'schools' && finding.match === 'several' && isElsewhere) return finding;
  let meant = finding;
  if (subject !== 'day')
    meant = districts.length === 0 ? nothing(null) : sorted(name, said, state, districts);
  const only = meant.match === 'one' ? meant.found[0]!.entry : null;
  // Another town of that name can be meant as well.
  const isSure =
    only === null || (isNamedSo(said, only) && states.every((at) => at === only.state));
  return isSure ? meant : nothing(null);
}

export async function find(
  text: string,
  state: string | null,
  readFile: ReadFile,
): Promise<Finding> {
  if (text.length > TEXT_MOST) return nothing(text);
  const { names, least, things } = readings(text);
  if (names.length === 0) return nothing(null);
  // A file two words are in is asked for once.
  const had = new Map<string, Promise<string | null>>();
  const read: ReadFile = (name) => {
    let file = had.get(name);
    if (file === undefined) had.set(name, (file = readFile(name)));
    return file;
  };
  const lengthOf = (name: string): number => readAs(name).core.length;
  // The shortest reading is always looked up: without it, "none is called so" could be untrue.
  const last = least.at(-1);
  let words = last === undefined ? 0 : lengthOf(last.name);
  const tried = new Set<string>();
  /** The first reading that fits; one that is only close waits for the others. */
  const firstOf = async (those: readonly Reading[]): Promise<Finding | null> => {
    let close: Finding | null = null;
    let fits: Finding | null = null;
    for (const reading of those) {
      const { name, first } = reading;
      if (tried.has(name)) continue;
      tried.add(name);
      const length = lengthOf(name);
      if (length > WORDS_MOST || (name !== last?.name && (words += length) > READINGS_MOST))
        continue;
      const fit = await asSaid(name, state, read);
      if (fit.match === 'none' || !hasBeside(fit, reading)) continue;
      const finding: Finding = fits === null ? ofTown(fit, reading, state) : fit;
      if (finding.match === 'none') return finding;
      if (finding.match === 'close') {
        close ??= finding;
        continue;
      }
      const { cost } = finding.found[0]!;
      if (fits === null || cost <= fits.found[0]!.cost) fits = finding;
      // With a word that can be the question's it has to be the name: "tomorrow | Pine Hollow".
      if (first !== null && cost > 0) continue;
      // "Pine Hollow | school closed" can be the district's as well.
      if (first !== null || !ENDS_SCHOOL.test(name)) break;
      if (cost === 0 && !(things && finding.match === 'several')) break;
    }
    return fits ?? close;
  };
  const found = (await firstOf(names)) ?? (await firstOf(least));
  if (found !== null) return found;
  return last === undefined ? nothing(null) : withSlip(last.name, state, read);
}
