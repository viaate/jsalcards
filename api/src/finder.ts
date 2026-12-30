/**
 * The one finder: which schools and districts a text names, as people say them, with or without
 * the town and the state ("washburn hs minneapolis", "Fairfax County Public Schools"). It reads the
 * site's own small files (web/src/search/find-format.ts) by the words of the text and weighs each
 * school filed there with the rule the map's search shares (web/src/search/said.ts).
 *
 * The question around a name is taken off first (question.ts). Then it asks for one file a word, and
 * only where nothing fits for a few more: two words as one, then one letter mistyped, then without
 * the words at its ends that no name has. It never picks among several that fit alike: they are all
 * given, and `match` says so. A school whose name has another word than was said is `close`, not
 * found, but for one listed by its campus (part.ts).
 *
 * What is no name at all is looked for beside that (short.ts): a district's letters, a city of many
 * districts, a ZIP code. Each is one more file, and only for a text that has one. An NCES id settles
 * alone which one is meant (byId): each school's page on the site links its own answer with it.
 */
import {
  bucketOf,
  entryOf,
  entryOfId,
  idFile,
  keysFor,
  lettersFile,
  linesUnder,
  schoolsInTowns,
  shortFile,
  shortKey,
  townKey,
  wordFile,
  wordsOf,
  zipFile,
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
  placeKeys,
  readName,
  readSaid,
  reread,
  saysDistrict,
  stateNamed,
  unsaidIn,
  type Said,
} from '../../web/src/search/said.ts';
import { oneEdit } from '../../web/src/search/one-edit.ts';
import { tokenize } from '../../web/src/search/normalize.ts';
import { onlyPartUnsaid, wholeOf } from './part.ts';
import { isSmall, readings, type Pair, type Reading, type Word } from './question.ts';
import {
  isOfMany,
  isPlain,
  isThere,
  mayBeShort,
  saysCollege,
  saysKind,
  shortIn,
  townWritten,
  withoutLetters,
  zipIn,
} from './short.ts';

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
 * The most work that one text may be, counted in letters of the files that are gone through, a
 * million of which are about 1 ms: a name that is looked at takes as long as so many of them, and one
 * that is weighed. The shortest way to read a text is looked up whatever is left.
 */
const WORK_MOST = 3_000_000;
const LOOK = 800;
const WEIGHING = 4500;
/** The most files that are read for one text. */
const FILES_MOST = 26;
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
/** Words for schools that are not a district's, or not all of its schools. */
const OTHER_SCHOOLS = new Set(['catholic', 'parochial', 'charter', 'magnet', 'preschool']);
/** Kinds of districts that stand beside each other: "Quenby City" is not Quenby County. */
const KINDS = new Set(
  'unified independent consolidated community city county parish local village township union'.split(
    ' ',
  ),
);
const COUNTIES = new Set(['county', 'parish']);
/** Where a district that is a county is listed without the word: "Quenby", "Quenby 01". */
const COUNTIES_UNSAID = new Set(['FL', 'NV', 'SC', 'UT']);
/** With no state said, a town is meant that has so many times the schools of each other of its name. */
const TOWN_TIMES = 30;
/**
 * The same of a town that is asked about by itself: what has a tenth of its schools is hardly meant,
 * as one wrong answer is worse than ten questions back.
 */
const FAR_BIGGER = 10;
/** Words that may be mistyped, and what each is tried as. A shorter word is too like others. */
const MISTYPED_WORDS = 4;
const MISTYPED_LEAST = 5;
const TRIES = 5;
/** The same where every word is one that names have: a slip is less likely then. */
const TRIES_KNOWN = 2;
/** How many words at the two ends of a text may be left out, as nothing in the directory has them. */
const STRANGE_MOST = 2;
/** "New York", "J H": the most words that say a state or a level. */
const KIND_WORDS = 3;
/** Shorter words are in the files of letters only since they tell which words are none. */
const LETTERS_LEAST = 4;
/** What a word of a name that was not said costs (said.ts COST.extra). */
const HALF = 10;
const ENDS_SD = /[\s,]+S\.?D\.?\s*$/iu;
const ENDS_SCHOOL = /\bschool$/iu;
/** Many districts call themselves so, and the directory leaves it out or writes "School Corp". */
const SCHOOL_SYSTEM = /\bschool (?:system|(corp)oration)\b/iu;
/** All schools of a level: "Wrenwood County high schools". */
const LEVEL_SCHOOLS = /\b(?:high|middle|elementary|primary|intermediate) schools\b/u;
/** A place is next: "closed tomorrow in | Quenby". */
const AT_PLACE = /(?:^|\s)(?:in|at|near|around|of|from)\s*$/iu;
/** "Oak Glen High, Valley Center": the comma ends the name, and its "High" is a level. */
const HIGH_ENDS = new RegExp(`\\bhigh\\s*,(?=\\s*(?:${[...HIGH_NAMES].join('|')})\\b)`, 'giu');

/** The name that was read last, as each step of an answer asks for the same one. */
let lastRead: { readonly name: string; readonly said: Said } | null = null;
/** A name as it is read. */
export function readAs(name: string): Said {
  if (lastRead?.name !== name)
    lastRead = { name, said: readSaid(name.replace(HIGH_ENDS, 'high school,')) };
  return lastRead.said;
}

export interface Match {
  readonly entry: Entry;
  readonly cost: number;
  /** It is listed by its campus, or as a part of the school, and that was not said. */
  readonly part: boolean;
  /** A district that fits only by a town of its schools, which `entry` then has as its city. */
  readonly byTown: boolean;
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
  /** none: it was not looked up in every way it can be read, so there may be one. */
  readonly isCut: boolean;
  /** close: the words it was found without, as no name and no town has them. */
  readonly without: readonly string[];
  /** Those of them that stand beside the name, where more of it or its place would. */
  readonly strange: readonly string[];
  /** A ZIP code: what is found is there or nearest to it, and nothing was said by its name. */
  readonly near: string | null;
  /** A city whose schools are many districts: the first `cityCount` found are its, all of them. */
  readonly city: string | null;
  readonly cityCount: number;
  /** The text says a college, which the directory has none of: what is found is only called alike. */
  readonly college: boolean;
  /**
   * The town that was asked about, where what fits are the districts that run its schools: all in one
   * state, or in each where a town or a district is called so, the biggest first. With nothing found,
   * and no name: one that the files know no district of.
   */
  readonly town: string | null;
  /** Other towns of that name are not among them, as one is far bigger. */
  readonly isMore: boolean;
}

const NO_PLACE = {
  ...{ near: null, city: null, cityCount: 0, college: false, town: null, isMore: false },
} as const;
const nothing = (name: string | null, isCut = false): Finding => ({
  ...{ match: 'none', found: [], alike: 0 },
  ...{ name, isCut, without: [], strange: [], ...NO_PLACE },
});

/** One text being looked up. */
interface Search {
  /** Only what is in it. */
  state: string | null;
  /** A file, asked for once however many words are in it; null too where it is one too many. */
  readonly read: ReadFile;
  /** What is left of WORK_MOST and FILES_MOST. */
  work: number;
  files: number;
  /** Something was left out, as it was too much. */
  isCut: boolean;
}

function searchOf(state: string | null, readFile: ReadFile): Search {
  const had = new Map<string, Promise<string | null>>();
  const search: Search = {
    ...{ state, work: WORK_MOST, files: FILES_MOST, isCut: false },
    read: (name) => {
      const known = had.get(name);
      if (known !== undefined) return known;
      if (search.files === 0) {
        search.isCut = true;
        return Promise.resolve(null);
      }
      search.files--;
      const file = readFile(name);
      had.set(name, file);
      return file;
    },
  };
  return search;
}

/** How a text is weighed. */
interface Way {
  /** What it costs that it was read another way than it was said. */
  readonly more: number;
  /** Whatever it costs. */
  readonly always?: boolean;
}

/** Everything filed under the text's words that it can name, best first. */
async function weigh(
  said: Said,
  search: Search,
  { more, always = false }: Way,
  into: Map<string, Match>,
): Promise<void> {
  const must = mustHave(said);
  const { keys, files: names } = keysFor(said, must);
  const files = new Map(
    await Promise.all(names.map(async (name) => [name, await search.read(name)] as const)),
  );
  const unsaid = unsaidIn(said);
  const isForSchool = asksOneLevel(said);
  /**
   * The lines by how many words of the name were not said, each with its state before it: one is
   * filed under two words, and one of a district that is in two states in both.
   */
  const lines: Set<string>[] = [];
  let parts = 0;
  for (const key of keys) {
    // Half of them could be `one` where all are several.
    if (!always && search.work < 0) {
      search.isCut = true;
      return;
    }
    const text = files.get(wordFile(bucketOf(key))) ?? null;
    if (text === null) continue;
    search.work -= linesUnder(text, key, search.state, must, (line, inState) => {
      search.work -= LOOK;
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
      search.work -= WEIGHING;
      let entry = entryOf(line.slice(2), line.slice(0, 2));
      let cost = costAt(said, entry);
      let byTown = false;
      if (cost === null && entry.towns !== '' && !isForSchool(entry)) {
        const there = inTown(said, entry, unsaid, search.state);
        byTown = there !== null;
        if (there !== null) ({ entry, cost } = there);
      }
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
        into.set(entry.id, { entry, cost: cost + more, part, byTown });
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

/** How far a text is from one school or district, or null where it is another one. */
const costAt = (said: Said, entry: Entry): number | null =>
  isAll(said, entry) ? 0 : costOf(said, entry);

/**
 * A district with the town of its schools that a text says as its city, and how far the text is from
 * that, or null where it says none of its towns. All words of the town must be said: West Quenby is
 * not Quenby.
 */
function inTown(
  said: Said,
  entry: Entry,
  unsaid: ReturnType<typeof unsaidIn>,
  state: string | null,
) {
  let best: { entry: Entry; cost: number } | null = null;
  for (const town of entry.towns.split(',')) {
    if (unsaid(town, '') > 0) continue;
    const there = { ...entry, city: town.split(' ') };
    if (!saysName(said, there, state) || isAnother(said, there)) continue;
    const cost = costAt(said, there);
    if (cost !== null && (best === null || cost < best.cost)) best = { entry: there, cost };
  }
  return best;
}

/**
 * Whether a text asks for a school by its level, and a line is a district of all levels: "Wrenwood
 * County Schools Quenby High", but not "Wrenwood County high schools", nor "Quenby MS" in Mississippi.
 */
function asksOneLevel({ levels, words }: Said): (entry: Entry) => boolean {
  const isOne = levels !== '' && !LEVEL_SCHOOLS.test(words.join(' '));
  const isState = levels === 'M' && words.at(-1) === 'ms';
  return (entry) => isOne && entry.levels === '' && !(isState && entry.state === 'MS');
}

/**
 * Whether a text that says a town of a district says its name as well, by a word of its own.
 *   - "Pine Hollow Lakes schools" are not said to be Pine Hollow's, though it has a school there.
 *   - A state's name is the state: "Ohio schools closed in Quenby" are not Ohio County's. But it is
 *     "Ohio County", or another state is said.
 */
function saysName(said: Said, entry: Entry, state: string | null): boolean {
  const { core, soft, levels, city } = entry;
  const isSaid = state !== null || said.states.some(({ code }) => code === entry.state);
  const states = said.states.filter(({ code }) => !isSaid || code === entry.state);
  const beside = [...besideState({ ...said, states }), ...said.soft].map(keyOf);
  const words = [...said.core, ...said.soft];
  const own = core.map(keyOf).filter((key) => words.some((word) => keyOf(word) === key));
  const outside = own.filter((key) => !city.includes(key));
  // "Pine Hollow schools, Pine Hollow Lakes" has it twice.
  if (outside.length === 0)
    return own.some((key) => said.words.filter((word) => keyOf(word) === key).length > 1);
  return (
    outside.some((key) => beside.includes(key)) ||
    (levels !== '' && levels === said.levels) ||
    words.some((word) => KINDS.has(word) || (word !== 'public' && soft.includes(word)))
  );
}

/** Words as they are typed, each by its key: "St." is Saint. But "schools" are not one school. */
const keysOf = (words: readonly string[]): string[] =>
  words.map((word) => (word === 'schools' ? word : (placeKeys(word)[0] ?? word)));

/** What stands after a town each time that a text says it, one word or "school district". */
function afterTown({ words }: Said, { city }: Entry): string[] {
  const keys = keysOf(words);
  const ends = words.flatMap((_, n) =>
    city.every((key, more) => keys[n + more] === key) ? [n + city.length] : [],
  );
  return ends.map((end) => {
    const next = words[end] ?? '';
    if (next === 'school' && /^(?:district|system)$/u.test(words[end + 1] ?? '')) return 'district';
    // Not a state ("CO").
    return stateNamed(next) === null ? (readAs(next).core[0] ?? next) : '';
  });
}

/**
 * Whether a text that fits a district by its town says a word of another one, or of a school.
 *   - "Quenby County Catholic schools" are not the district's, and "Quenby Schools 180 Program" is one.
 *   - "Quenby City schools, Wrenwood" is not Quenby County.
 *   - A town and then a kind name another one too: "Quenby Wrenwood ISD" is Wrenwood ISD, of which a
 *     school can stand in Quenby.
 */
function isAnother(said: Said, entry: Entry): boolean {
  // "Quenby Community Outreach Academy" is one that is called Community Outreach.
  const [first] = tokenize(entry.name);
  const isKind = (next: string): boolean => KINDS.has(next) && next !== first;
  if (afterTown(said, entry).some(isKind)) return true;
  const own = [...entry.core, ...entry.soft];
  const words = [...said.core, ...said.soft];
  const more = words.filter((word) => !own.includes(word) && !entry.city.includes(keyOf(word)));
  if (more.some((word) => OTHER_SCHOOLS.has(word) || (!said.district && /^\d/u.test(word))))
    return true;
  const isUnsaid = own.some((word) => KINDS.has(word) && !words.includes(word));
  return more.some(
    (word) =>
      KINDS.has(word) &&
      // A school that is a district by itself has no kind.
      (isUnsaid || entry.levels !== '' || (word === 'county' && !COUNTIES_UNSAID.has(entry.state))),
  );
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

/** Whether it is a district whose name has every word of a text; "public" is said of any. */
const isCalledSo = (said: Said, { isDistrict, core, soft }: Entry): boolean =>
  isDistrict &&
  [...besideState(said), ...said.soft].every(
    (word) => word === 'public' || core.includes(word) || soft.includes(word),
  );

/** The words that a text says the town of `entry` by. */
const townSaid = (said: Said, { city }: Entry): string[] =>
  said.core.filter((word) => city.includes(keyOf(word)));

/** The same for its name and, where it is found by one, its town. */
const isNamedSo = (said: Said, entry: Entry): boolean =>
  isCalledSo(said, { ...entry, core: [...entry.core, ...townSaid(said, entry)] });

/**
 * Whether a school is meant rather than a district that fits only by a town: it is called just what
 * was said (a school that is a district by itself, "Quenby Academy"), or it fits better and the text
 * has no word of the district's kind, nor "district".
 */
function isBefore(school: Match, { cost, entry }: Match, said: Said): boolean {
  const isKindSaid = [...said.core, ...said.soft].some((word) => entry.soft.includes(word));
  if (school.cost < cost && !isKindSaid && !said.district) return true;
  const own = readName(school.entry.name, true);
  const isSame = own.levels === said.levels && own.core.join(' ') === entry.core.join(' ');
  return (own.schools || !said.schools) && (own.district || !said.district) && isSame;
}

/**
 * Whether a text says a school by its whole name beside that of the district `of`: "Quenby Academies
 * Quenby Wrenwood" is that one of them, and not all that are in Wrenwood. The words of the town alone
 * are the town.
 */
function isWritten(school: Entry, of: Entry, said: Said): boolean {
  if (school.isDistrict) return false;
  const words = tokenize(school.name);
  const [text, name] = [said.words, words].map((each) => ` ${each.join(' ')} `);
  const at = text!.indexOf(name!);
  if (at === -1 || words.every((word) => of.city.includes(keyOf(word)))) return false;
  const others = [...tokenize(of.name), ...of.core, ...of.soft, 'school'];
  // One that is called like its district is said twice.
  return words.some((word) => !others.includes(word)) || text!.lastIndexOf(name!) > at;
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
  const least = order[0]!.cost;
  // Most say "public schools", whatever the district is called.
  const isPublic = said.schools && said.soft.includes('public');
  // One that has all of it in its name, and at most a word more, is meant rather than one that has a
  // part of it for its town. So is a school that is written out.
  const isBehind = (match: Match): boolean =>
    match.byTown &&
    found.some(
      (other) =>
        (!other.byTown && other.cost < 2 * HALF && isCalledSo(said, other.entry)) ||
        isWritten(other.entry, match.entry, said) ||
        (!other.entry.isDistrict && other.cost <= least + ALIKE && isBefore(other, match, said)),
    );
  const best = order.find((match) => !isBehind(match))!.cost;
  const isNear = (match: Match): boolean =>
    match.cost <= best + ALIKE + Number(isPublic && isNamedSo(said, match.entry)) &&
    !isBehind(match);
  const fits = order.filter(isNear);
  order = [...fits, ...order.filter((match) => !isNear(match))];
  let alike = fits.length;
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
  // "Two Rivers City" is as well the one of another state that is listed as "Two Rivers City 33".
  if (saysDistrict(said)) {
    const isMeant = new Set(order.filter((match) => isAll(said, match.entry) && !isBehind(match)));
    if ([...isMeant].some(({ entry }) => entry.isDistrict)) {
      const there = new Set([...isMeant].map(({ entry }) => entry.state));
      for (const match of order.slice(0, alike))
        if (!there.has(match.entry.state) && isNamedSo(said, match.entry)) isMeant.add(match);
      order.sort((x, y) => Number(isMeant.has(y)) - Number(isMeant.has(x)));
      alike = isMeant.size;
    }
  }
  return {
    match: best >= CLOSE ? 'close' : alike === 1 ? 'one' : 'several',
    found: order,
    ...{ alike, name, isCut: false, without: [], strange: [], ...NO_PLACE },
  };
}

/**
 * Whether a text says a school's name with its own word again for the place, and the school is not
 * there: "Quenby Elementary, Quenby" is not the one that is called so in Wrenwood.
 */
function isElsewhere(said: Said, { isDistrict, name, city, district }: Entry): boolean {
  const keys = said.words.map(keyOf);
  const ofState = said.states.flatMap(({ from, to }) => said.core.slice(from, to)).map(keyOf);
  const own = tokenize(name).map(keyOf);
  const isOnce = (all: readonly string[], key: string): boolean =>
    all.indexOf(key) === all.lastIndexOf(key);
  // A district's own words are kept without "school" and with both ways to write some.
  const all = placeKeys(said.words.join(' '));
  const isIts = district.every((key) => all.includes(key));
  const isPlace = (key: string): boolean => city.includes(key) || (isIts && district.includes(key));
  return (
    !isDistrict &&
    besideState(said)
      .map(keyOf)
      .some(
        (key) =>
          // Not "ND School, ND", nor "Columbia School, D.C."
          !ofState.includes(key) &&
          !isOnce(keys, key) &&
          own.includes(key) &&
          isOnce(own, key) &&
          !isPlace(key),
      )
  );
}

/**
 * What fits a text that says a word twice, as a name and as its place. A school of that name has to
 * be there. A district that is called so with its kind ("Oak Glen Elementary, Oak Glen") is meant where
 * no school is: its own town is not among those that its line has.
 */
function withPlace(said: Said, found: readonly Match[]): readonly Match[] {
  const words = [...new Set(said.words)];
  if (words.length === said.words.length) return found;
  const once = readAs(words.join(' '));
  const there = found.map((match) =>
    isElsewhere(said, match.entry) ? { ...match, cost: match.cost + 3 * CLOSE } : match,
  );
  const hasSchool = (at: string): boolean =>
    there.some(({ entry, cost }) => !entry.isDistrict && entry.state === at && cost < CLOSE);
  // Where all that fit best are somewhere else, one that fits less well has to be in that very town:
  // "Lakes Pine" is not Pine Lake.
  const least = Math.min(...found.map(({ cost }) => cost));
  const isNone = there.every(({ cost }) => cost > least);
  const isAgain = (word: string): boolean =>
    said.words.indexOf(word) < said.words.lastIndexOf(word);
  const place = townKey(words.filter(isAgain));
  return there.map((match) => {
    const { entry, cost } = match;
    if (entry.isDistrict && isAll(once, entry) && !hasSchool(entry.state))
      return { ...match, cost: 0 };
    const isThere = entry.town !== null && townKey(tokenize(entry.town)) === place;
    return isNone && !isThere ? { ...match, cost: Math.max(cost, CLOSE) } : match;
  });
}

/** What a name fits as it is said. */
async function asSaid(name: string, search: Search, always: boolean): Promise<Finding> {
  let said = readAs(name);
  // Cut short it could lose its town, and name a school of another one.
  if (name.length > SAID_MOST) search.isCut = true;
  if (name.length > SAID_MOST || said.core.length === 0) return nothing(name);
  const found = new Map<string, Match>();
  await weigh(said, search, { more: 0, always }, found);
  // "Mt. Lebanon SD": a school district, where South Dakota has none of that name.
  if (found.size === 0 && said.levels === '' && !said.school && ENDS_SD.test(name)) {
    said = readAs(name.replace(ENDS_SD, ' School District'));
    await weigh(said, search, { more: 0, always }, found);
  }
  if (SCHOOL_SYSTEM.test(name) && [...found.values()].every(({ cost }) => cost >= CLOSE)) {
    said = readAs(name.replace(SCHOOL_SYSTEM, 'School $1 District'));
    await weigh(said, search, { more: 0, always }, found);
  }
  if (found.size === 0) return nothing(name);
  return sorted(name, said, search.state, withPlace(said, [...found.values()]));
}

/**
 * Whether a name or a town in the directory has a word, by the files of letters. True where they
 * don't say: of a number, a state, or a file that was one too many.
 */
async function isKnown(word: string, search: Search): Promise<boolean> {
  const key = keyOf(word);
  if (!/^[a-z]{2,}$/u.test(key) || stateNamed(word) !== null) return true;
  const text = (await search.read(lettersFile(key))) ?? '';
  if (text === '' && search.files === 0) return true;
  // Not one short word is in it: the site's files are older than this code, for some minutes.
  if (key.length < LETTERS_LEAST && !/^#[23]\n/u.test(text)) return true;
  return text.includes(`\n${key} `) || text.includes(`\n${key}s `);
}

/** What a name that fits nothing can be with two of its words as one, or one letter mistyped. */
async function withSlip(name: string, search: Search): Promise<Finding> {
  const said = readAs(name);
  if (name.length > SAID_MOST || said.core.length === 0 || said.core.length > REREAD_MOST)
    return nothing(name);
  const found = new Map<string, Match>();
  await Promise.all(
    said.core.slice(1).map(async (word, n) => {
      const joined = said.core[n]! + word;
      if (await isKnown(joined, search))
        await weigh(reread(said, n, joined, true), search, { more: 2 }, found);
    }),
  );
  if (found.size === 0) {
    const inState = (at: number): boolean => said.states.some((s) => s.from <= at && at < s.to);
    const words = said.core
      .map((word, at) => ({ word, at }))
      .filter(
        ({ word, at }) => /^[a-z]+$/u.test(word) && word.length >= MISTYPED_LEAST && !inState(at),
      )
      .slice(0, MISTYPED_WORDS);
    const spelled = await Promise.all(
      words.map(async ({ word, at }) => ({ at, ...(await spelledLike(word, search.read)) })),
    );
    // A word no name has is the one mistyped; only where all are known may it be any of them.
    for (const known of [false, true]) {
      const tries = spelled
        .filter((each) => each.known === known)
        .flatMap(({ at, like }) =>
          like.slice(0, known ? TRIES_KNOWN : TRIES).map((word) => reread(said, at, word)),
        );
      await Promise.all(tries.map((again) => weigh(again, search, { more: TYPO }, found)));
      if (found.size > 0) break;
    }
  }
  return found.size === 0 ? nothing(name) : sorted(name, said, search.state, [...found.values()]);
}

/** Whether a school found has the words side by side that the question could have as well. */
function hasBeside({ found, alike }: Finding, pairs: readonly (Pair | null)[]): boolean {
  return pairs.every(
    (pair) =>
      pair === null ||
      found.slice(0, alike).some(({ entry: { name, town } }) => {
        const words = ` ${tokenize(name).join(' ')} , ${tokenize(town ?? '').join(' ')} `;
        return words.includes(` ${tokenize(pair.join(' ')).join(' ')} `);
      }),
  );
}

/** What fits a reading, with the name as it was typed: never sure where a word of it was left out. */
const saidBack = (fit: Finding, { said, isLess }: Reading): Finding => ({
  ...fit,
  name: said,
  match: isLess && fit.match !== 'none' ? 'close' : fit.match,
});

/** What fits a text that two names are read from, one as likely as the other. */
function either(one: Finding, other: Finding): Finding {
  if (!isSure(other)) return one;
  const mine = isSure(one) ? one.found.slice(0, one.alike) : [];
  const others = other.found.slice(0, other.alike);
  const found = [
    ...mine,
    ...others.filter(({ entry }) => !mine.some((match) => match.entry.id === entry.id)),
  ];
  return { ...other, match: found.length === 1 ? 'one' : 'several', found, alike: found.length };
}

/** The town of a name in one state, or a district there that is called so. */
interface Town {
  readonly state: string;
  /** How many schools stand there. */
  readonly schools: number;
  /** The districts that run the public ones, the biggest first. */
  readonly districts: readonly Entry[];
  readonly isTown: boolean;
}

/** The biggest first; of two as big, one whose district nobody knows, as it is as likely meant. */
const bySize = (a: Town, b: Town): number =>
  b.schools - a.schools || a.districts.length - b.districts.length;

/** "The Quenby area", "downtown Quenby": what else a town is said with. */
const AROUND = new Set(['area', 'downtown', 'greater', 'metro']);

/**
 * The towns that a text says, where it has no other word but "schools" and the state: the biggest
 * first. `isPlaced`: it says the state.
 */
async function townsSaid({ words: said }: Said, search: Search) {
  const words = said.filter((word) => !isPlain(word) && !AROUND.has(word));
  const townsAt = async (some: readonly string[], state: string | null): Promise<Town[]> => {
    const key = townKey(some);
    const text = (await search.read(shortFile(key))) ?? '';
    const districts: Entry[] = [];
    linesUnder(text, shortKey(key), state, [], (line, at) => districts.push(entryOf(line, at)));
    return [...schoolsInTowns(text, key)]
      .filter(([at]) => state === null || at === state)
      .map(([at, schools]) => {
        const own = districts.filter((entry) => entry.state === at);
        return { state: at, schools, districts: own, isTown: true };
      })
      .sort(bySize);
  };
  if (stateNamed(words.join(' ')) !== null) return { towns: [], isPlaced: false };
  for (let n = Math.min(KIND_WORDS, words.length - 1); n > 0; n--) {
    const state = stateNamed(words.slice(-n).join(' '));
    if (state === null || (search.state !== null && search.state !== state)) continue;
    const towns = await townsAt(words.slice(0, -n), state);
    if (towns.length > 0) return { towns, isPlaced: true };
  }
  return { towns: await townsAt(words, search.state), isPlaced: search.state !== null };
}

/** Whether a district that is called X is "X" or "X schools" for those who say it: no county is. */
const isPlainly = (said: Said, { soft }: Entry): boolean =>
  soft.every(
    (word) => said.words.includes(word) || !(OTHER_SCHOOLS.has(word) || COUNTIES.has(word)),
  );

/**
 * What a text means that says a town and no school in it: the districts that run its schools.
 *   - "Schools closed in Two Rivers" and "Two Rivers, MI" ask of the town.
 *   - "Two Rivers public schools" is what a district is called: where the biggest town of that name
 *     has one that is called so, that is it. Else the town's are told beside those.
 *   - "Two Rivers", "snow day chance Two Rivers" and "Two Rivers school closings" can be asked of a
 *     school called so somewhere else: the town has to outweigh all of those.
 * Of towns of one name in several states all are given but those that another is far bigger than.
 */
async function ofTown(
  finding: Finding,
  reading: Reading,
  { text, things }: { readonly text: string; readonly things: boolean },
  search: Search,
): Promise<Finding> {
  const { name, said: typed, subject } = reading;
  const said = readAs(name);
  if (said.levels !== '' || (said.school && !said.district && !things)) return finding;
  const isOfSchools = said.schools || said.district;
  const isAsked = tokenize(text).length > said.words.length;
  const only = finding.match === 'one' ? finding.found[0]!.entry : null;
  // Few are listed with it: "are Quenby Schools closed" says the one that is.
  const isListedSo =
    only !== null && isAll(said, only) && tokenize(only.name).includes('schools') && said.schools;
  const isArea = said.words.includes('area');
  const isName =
    isOfSchools && (!isAsked || said.district || said.soft.length > 0 || isArea || isListedSo);
  // A whole name with its state, or with its place, is what is listed so: no file more is read.
  const isListed = only?.isDistrict
    ? isName && (said.states.length > 0 || search.state !== null)
    : only !== null && besideState(said).length > only.core.length;
  if (isListed && isAll(said, only!)) return finding;
  const called = finding.found
    .filter(({ entry, cost, byTown }) => !byTown && cost < CLOSE && isCalledSo(said, entry))
    .map(({ entry }) => entry)
    // The District of Columbia is called by its state, and not Columbia.
    .filter((entry) => stateNamed(tokenize(entry.name).slice(0, KIND_WORDS).join(' ')) === null);
  const isPlace = !isName && (subject === 'place' || (subject === 'schools' && !things));
  const { towns, isPlaced } = await townsSaid(said, search);
  const [biggest] = towns;
  if (biggest === undefined) {
    if (subject !== 'place' || isOfSchools || finding.match === 'none') return finding;
    // "Schools closed in Quenby County" are its district's.
    const meant = finding.found.filter(({ entry, cost }) => entry.isDistrict && cost < CLOSE);
    if (meant.length === 0) return nothing(null);
    const fit = sorted(typed, said, search.state, meant);
    return fit.match === 'one' && !isNamedSo(said, fit.found[0]!.entry) ? nothing(null) : fit;
  }
  const isWeak = !isPlace && !isName && !isPlaced && (things || !isOfSchools);
  const isIts = biggest.districts.some(({ id }) => id === only?.id);
  // A district that is called after no town of its state is called so for itself, and a school that
  // is listed as "Quenby Schools" too.
  const isItself = only?.isDistrict
    ? isAll(said, only) && !towns.some(({ state }) => state === only.state)
    : isListedSo;
  // All the schools of the place, and not those of one level.
  const isAt = (each: Entry): boolean =>
    towns.some(({ state, schools }) => state === each.state && schools === biggest.schools) &&
    each.levels === '' &&
    isPlainly(said, each);
  const isSaid = (each: Entry): boolean => isAt(each) || (isArea && isAll(said, each));
  if (isName && (isIts || isItself || called.some(isSaid))) return finding;
  // And what is called like the town and is somewhere else, where that is as likely meant.
  const others = called.flatMap((entry): Town[] => {
    const { id, state, schools } = entry;
    // "Quenby City, Kansas" is not the one of Missouri.
    if (isPlaced && state !== biggest.state) return [];
    const known = towns.find((town) => town.state === state)?.districts ?? [];
    if (known.some((own) => own.id === id)) return [];
    // Who runs the schools of the town there is known: only a name can say a smaller one.
    const isWhole = isName ? isAll(said, entry) : known.length === 0 && isPlainly(said, entry);
    const isMeant = isWhole || schools > biggest.schools;
    return isMeant ? [{ state, schools, districts: [entry], isTown: false }] : [];
  });
  // "Quenby city schools" can be those of a Quenby that is far bigger than Quenby City.
  if (isOfSchools && /\bcity\b/iu.test(name)) {
    const [city] = (await townsSaid(readAs(name.replace(/\bcity\b/iu, ' ')), search)).towns;
    if (city !== undefined && city.schools > FAR_BIGGER * biggest.schools)
      others.push({ ...city, isTown: false });
  }
  const all = [...towns, ...others].sort(bySize);
  const kept = all.filter(
    (each) =>
      each.schools * FAR_BIGGER > (each.isTown ? biggest : all[0]!).schools ||
      (isName && (!each.isTown || each.districts.some((entry) => isAll(said, entry)))),
  );
  const those = kept.flatMap(({ districts }) => districts).map(matched);
  const isKnown = kept.some((each) => each.isTown && each.districts.length > 0);
  // A town of charter or private schools alone, which is the biggest of its name, or files older than
  // this code: what is called so there is told as just that, and not as who runs its schools.
  if (!isKnown || (kept[0]!.districts.length === 0 && those.length < 2)) {
    const own = those.filter(({ entry }) => isPlainly(said, entry));
    const hasOwn = ({ state }: Town): boolean => own.some(({ entry }) => entry.state === state);
    if (kept.every(hasOwn)) return several(typed, own);
    if (isPlace || (finding.match === 'none' && isPlaced && !isOfSchools))
      return { ...nothing(null), town: isPlaced || !isKnown ? typed : null };
    // One of its schools is not what a snow day in the town is asked of.
    return subject === 'day' && only !== null && !only.isDistrict ? nothing(null) : finding;
  }
  if (isWeak && isSure(finding)) {
    const isOne = ({ entry }: Match, of: readonly Match[]): boolean =>
      of.some((match) => match.entry.id === entry.id);
    const alike = alikeOf(finding);
    const beside = alike.filter(
      (match) =>
        !isOne(match, those) &&
        !(isTownOf(said, match.entry) && kept.some(({ state }) => state === match.entry.state)),
    );
    // A district that is called just so counts whole: many of its schools stand under a name of a part
    // of the town.
    const sizeOf = ({ schools, districts }: Town): number => {
      const isOwn = (entry: Entry): boolean =>
        isPlainly(said, entry) && districts.some(({ id }) => id === entry.id);
      return Math.max(schools, ...called.filter(isOwn).map((entry) => entry.schools));
    };
    const schools = kept.reduce((sum, each) => sum + sizeOf(each), 0);
    if (beside.length * FAR_BIGGER > schools) {
      const own = kept[0]!.districts
        .map((entry) => matched({ ...entry, town: null }))
        .filter((match) => !isOne(match, alike));
      return { ...finding, ...several(typed, [...own, ...alike]) };
    }
  }
  // Else its state does not tell which: "Two Rivers Local" is not in Two Rivers.
  const isByState = kept.length === 1 || kept.some(({ state }) => state !== kept[0]!.state);
  const town = isByState ? (those.find(({ entry }) => entry.town)?.entry.town ?? name) : null;
  // A district is in no one town.
  const districts = those.map((match) => ({ ...match, entry: { ...match.entry, town: null } }));
  const rest = finding.found.filter(
    ({ entry }) => !those.some((match) => match.entry.id === entry.id),
  );
  const isMore = all.length > kept.length;
  return { ...several(typed, districts), found: [...districts, ...rest], town, isMore };
}

/** Whether a word says a level, a kind of school or a state: "high", "j h", "academy", "MI". */
function isKind(words: string): boolean {
  const said = readAs(words);
  const isCommon = keysFor(said, []).keys.every((key) => key.startsWith('='));
  return (
    stateNamed(words) !== null ||
    mustHave(said).length === 0 ||
    (isCommon && !said.core.includes('saint'))
  );
}

/** Whether no name and no town has one of some words. */
async function isStrange(words: readonly string[], at: number, search: Search): Promise<boolean> {
  // "Mc Quenby" is one word, and an abbreviation can be some.
  const before = /^(?:mc|o)$/u.exec(words[at - 1] ?? '')?.[0] ?? '';
  const { core } = readAs(before + words[at]!);
  const known = await Promise.all(core.map((word) => isKnown(word, search)));
  return known.every((is) => !is) && core.length > 0;
}

/**
 * The words at the two ends of a name that nothing in the directory has: those before the rest and
 * those after it, or before its state. "Zorp High" is not High: what a kind is said of is the name.
 */
async function strangeIn(kept: readonly Word[], search: Search): Promise<[Word[], Word[]]> {
  const words = kept.map(({ text }) => text);
  const saysKind = (from: number, to: number): boolean => isKind(words.slice(from, to).join(' '));
  let end = words.length;
  for (let n = KIND_WORDS; n > 0; n--)
    if (end === words.length && stateNamed(words.slice(-n).join(' ')) !== null) end -= n;
  let [from, to] = [0, end];
  const isLeft = (): boolean => from + end - to < STRANGE_MOST && to - from > 1;
  while (isLeft() && (await isStrange(words, to - 1, search))) to--;
  // "Lmai is ..." is no intermediate school.
  const isNamed = (at: number): boolean =>
    !isSmall(words[at + 1]!) &&
    [1, 2, KIND_WORDS].some((n) => at + n < to && saysKind(at + 1, at + 1 + n));
  while (isLeft() && !isNamed(from) && (await isStrange(words, from, search))) from++;
  return [kept.slice(0, from), kept.slice(to, end)];
}

/** Whether a word that was left out of a text stands beside the name, or where a place is said. */
function isBeside(left: string, { from, to }: Word): boolean {
  const { kept } = readings(left);
  const [first, last] = [kept[0], kept.at(-1)];
  if (first === undefined || last === undefined) return false;
  const between = to <= first.from ? left.slice(to, first.from) : left.slice(last.to, from);
  return !/[\p{L}\p{N}]/u.test(between) || AT_PLACE.test(left.slice(0, from));
}

/**
 * What a text that fits nothing comes close to without the words at its ends that nothing in the
 * directory has: slang, a slip, a place the site has no school in. It is never sure, and says which
 * of them stands where a place would. Null where that is nothing either.
 */
async function withoutStrange(text: string, name: string, search: Search): Promise<Finding | null> {
  const [first, last] = await strangeIn(readings(text).kept, search);
  let asks: Finding | null = null;
  // One of both can be a slip in the name.
  const isBoth = first.length > 0 && last.length > 0;
  for (const without of [[...first, ...last], ...(isBoth ? [last, first] : [])]) {
    if (without.length === 0) break;
    // Every other word keeps its place.
    let left = text;
    for (const { from, to } of without)
      left = left.slice(0, from) + ' '.repeat(to - from) + left.slice(to);
    const found = await lookUp(left, search, false);
    if (found.match === 'none') {
      if (found.name === null) asks = found;
      continue;
    }
    const strange = without.filter((word) => isBeside(left, word));
    const said = (words: readonly Word[]) => words.map(({ from, to }) => text.slice(from, to));
    return { ...found, match: 'close', name, without: said(without), strange: said(strange) };
  }
  return asks;
}

/**
 * What a text names, read with and without the question around it. `always`: its shortest reading is
 * looked up whatever is left. Without that, "none is called so" could be untrue.
 */
async function lookUp(text: string, search: Search, always: boolean): Promise<Finding> {
  const { names, least, things } = readings(text);
  if (names.length === 0) return nothing(null);
  const lengthOf = (name: string): number => readAs(name).core.length;
  const last = least.at(-1);
  let words = last === undefined ? 0 : lengthOf(last.name);
  const tried = new Set<string>();
  const look = async (name: string, isLast: boolean): Promise<Finding> => {
    if (tried.has(name)) return nothing(name);
    tried.add(name);
    const length = lengthOf(name);
    if (length <= WORDS_MOST && (isLast || (words += length) <= READINGS_MOST))
      return asSaid(name, search, always && isLast);
    search.isCut = true;
    return nothing(name);
  };
  /** The first reading that fits; one that is only close, or asks, waits for the others. */
  const firstOf = async (those: readonly Reading[]): Promise<Finding | null> => {
    let waits: Finding | null = null;
    let fits: Finding | null = null;
    for (const reading of those) {
      const { name, first, last: end, or } = reading;
      let fit = await look(name, name === last?.name);
      if (!hasBeside(fit, [first, end])) fit = nothing(name);
      if (or !== null && (or.pair !== null || fit.match === 'none' || fit.match === 'close')) {
        const other = await look(or.name, false);
        if (hasBeside(other, [first, end, or.pair])) fit = either(fit, other);
      }
      if (fit.match === 'none' && fits !== null) continue;
      const isNone = fit.match === 'none';
      fit = saidBack(fit, reading);
      const isFirst = fits === null || things;
      const finding: Finding = isFirst ? await ofTown(fit, reading, { text, things }, search) : fit;
      if (finding.match === 'none' && isNone && finding.name !== null) continue;
      if (finding.match !== 'none' && finding.town !== null) return saidBack(finding, reading);
      if (finding.match === 'none' || finding.match === 'close') {
        waits ??= finding;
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
    return fits ?? waits;
  };
  const found = (await firstOf(names)) ?? (await firstOf(least));
  if (found !== null) return found;
  if (last === undefined) return nothing(null);
  // What is left out from here on is only other ways to spell it.
  const { isCut } = search;
  return { ...saidBack(await withSlip(last.name, search), last), isCut };
}

/** What stands under a short name or a ZIP code in a file, in its order. */
async function under(file: string, short: string, search: Search, state: string | null) {
  const text = await search.read(file);
  const entries: Entry[] = [];
  if (text !== null)
    linesUnder(text, shortKey(short), state, [], (line, inState) =>
      entries.push(entryOf(line, inState)),
    );
  return entries;
}

const matched = (entry: Entry): Match => ({ entry, cost: 0, part: false, byTown: false });
const isSure = ({ match }: Finding): boolean => match === 'one' || match === 'several';
const alikeOf = ({ found, alike }: Finding): readonly Match[] => found.slice(0, alike);
const several = (name: string, found: readonly Match[]): Finding => ({
  ...nothing(name),
  ...{ match: found.length === 1 ? 'one' : 'several', found, alike: found.length },
});

/** How the city of many districts is called. */
const NEW_YORK_CITY = 'New York City';
/** The matches an answer shows (ask.ts MATCHES), and how many towns called like a borough are in them. */
const SHOWN = 8;
const BESIDE_CITY = 3;

/**
 * The districts that a text says by their letters or by a city's short name, or null. A school or a
 * district that has just that name is as likely: then both are told.
 */
async function byShort(text: string, search: Search): Promise<Finding | null> {
  if (!mayBeShort(text)) return null;
  const { names, least } = readings(text);
  const all = [...names, ...least].map(({ name, said, subject }) => ({
    ...{ name, said, short: shortIn(name, subject !== null) },
  }));
  const tried = new Set<string>();
  for (const { name, said, short } of all) {
    if (short === null || tried.has(name)) continue;
    tried.add(name);
    const { key, kind } = short.short;
    const own = (await under(shortFile(key), key, search, search.state))
      .filter((entry) => isThere(short.others, entry))
      .map(matched);
    // Another district, or files older than this code.
    if (own.length === 0) continue;
    // "APS Online" is a school, and its "online" could be the question's.
    const most = kind === 'city' ? TEXT_MOST : short.others.length;
    const isMore =
      !short.isBorough && all.some((each) => (each.short?.others.length ?? Infinity) > most);
    const typed = isMore ? await lookUp(text, search, false) : await asSaid(name, search, false);
    if (isMore && isSure(typed)) return typed;
    if (kind === 'name') return isSure(typed) ? null : several(said, own);
    const others = isSure(typed)
      ? alikeOf(typed).filter(({ entry }) => !own.some((match) => match.entry.id === entry.id))
      : [];
    if (kind === 'letters') return several(said, [...own, ...others]);
    // "Brooklyn schools" are another state's as well, but not one school's that is called so.
    const towns = others
      .filter(
        ({ entry, cost }) =>
          short.isBorough &&
          entry.isDistrict &&
          entry.state !== own[0]!.entry.state &&
          cost <= ALIKE,
      )
      .slice(0, BESIDE_CITY);
    const parts = bigFirst(own);
    const first = SHOWN - towns.length;
    return {
      ...several(said, [...parts.slice(0, first), ...towns, ...parts.slice(first)]),
      ...{ match: 'several', city: NEW_YORK_CITY, cityCount: own.length },
    };
  }
  return null;
}

/**
 * What a ZIP code says: with a school's name, which one it is; alone, the districts there and the
 * schools nearest. Those are never `one`, however few: nobody said their name.
 */
async function byZip(text: string, search: Search): Promise<Finding | null> {
  const said = zipIn(text);
  if (said === null) return null;
  const { zip, rest } = said;
  const there = await under(zipFile(zip), zip, search, null);
  // "48104 MI" and "48104 or 48105" say no name.
  const words = tokenize(rest).filter((word) => !/^\d{5}$/u.test(word));
  const isMore = !words.every(isSmall) && stateNamed(words.join(' ')) === null;
  const named = isMore ? await doubted(await byName(rest, search, true), search) : nothing(null);
  if (named.college && named.match !== 'none') return named;
  const near: Finding = {
    ...several(zip, there.map(matched)),
    // One is what comes nearest, and no answer to which.
    ...{ match: (['none', 'close'] as const)[there.length] ?? 'several', near: zip },
  };
  if (named.name === null) return near;
  if (named.match === 'none') {
    if (there.length === 0) return named;
    return { ...near, match: 'close', name: named.name };
  }
  /** The one that a name fits, but the ZIP code is somewhere else: another one can be meant. */
  const elsewhere = (fit: Finding): Finding => ({
    ...fit,
    match: 'close',
    name: `${(named.name ?? '').replace(/[\s,]+$/u, '')}, ${zip}`,
  });
  if (named.match === 'one') {
    const { state } = named.found[0]!.entry;
    const isNear = there.length === 0 || there.some((entry) => entry.state === state);
    return isNear ? named : elsewhere(named);
  }
  // In a state's own list the name may be just one's.
  let fits = named;
  const [state, ...others] = new Set(there.map((entry) => entry.state));
  if (state !== undefined && others.length === 0 && search.state === null) {
    search.state = state;
    const inState = await byName(rest, search, false);
    search.state = null;
    if (isSure(inState)) fits = inState;
  }
  if (!isSure(fits) || fits.city !== null) return fits;
  // And in the districts there: "Lincoln High 98408".
  const ids = new Set(there.flatMap(({ districtPosition: at }) => at ?? []));
  const inIt = alikeOf(fits).filter(({ entry }) => ids.has(entry.districtPosition ?? -1));
  if (fits.match === 'one') {
    // The only one of its name in the state can be at its other end.
    const { id, town } = fits.found[0]!.entry;
    const isNear = there.some((entry) => entry.id === id || (town !== null && entry.town === town));
    return isNear || inIt.length > 0 ? fits : elsewhere(fits);
  }
  return inIt.length === 1 ? { ...fits, match: 'one', found: inIt, alike: 1 } : fits;
}

/** What a text names by a name, a short one among them. `always`: see lookUp. */
async function byName(text: string, search: Search, always: boolean): Promise<Finding> {
  const short = await byShort(text, search);
  if (short !== null) return short;
  const found = await lookUp(text, search, always);
  if (isSure(found) || found.name === null) return found;
  // "Fern Creek High JCPS": a school of that district.
  const letters = withoutLetters(text);
  if (letters !== null) {
    const { key } = letters.short;
    const own = await under(shortFile(key), key, search, search.state);
    const ids = new Set(own.map(({ position }) => position));
    const all = ids.size === 0 ? nothing(null) : await lookUp(letters.rest, search, false);
    const inIt = alikeOf(all).filter(
      ({ entry }) => entry.districtPosition !== null && ids.has(entry.districtPosition),
    );
    if (inIt.length > 0) {
      const { match } = several('', inIt);
      return {
        ...all,
        name: found.name,
        found: inIt,
        alike: inIt.length,
        match: isSure(all) ? match : 'close',
      };
    }
  }
  const town = townWritten(text);
  if (town !== null) {
    const there = (await byShort(town, search)) ?? (await lookUp(town, search, false));
    if (isSure(there) || (found.match === 'none' && there.match === 'close'))
      return { ...there, name: found.name };
  }
  if (found.match !== 'none') return found;
  return (await withoutStrange(text, found.name, search)) ?? found;
}

/**
 * Of several districts that fit by a town of one name, each in another state, the one whose town is by
 * far the biggest (TOWN_TIMES). All of them where none is, or where a state was said.
 */
async function inBigTown(found: Finding, search: Search): Promise<Finding> {
  const { match, name } = found;
  const alike = alikeOf(found);
  const first = alike[0]?.entry;
  if (match !== 'several' || name === null || first === undefined) return found;
  const town = first.city.join(' ');
  if (!alike.every(({ byTown, entry }) => byTown && entry.city.join(' ') === town)) return found;
  const key = townKey(townSaid(readAs(name), first));
  const inState = schoolsInTowns((await search.read(shortFile(key))) ?? '', key);
  // "St. Quenby" is not filed as it is said.
  if (!alike.every(({ entry }) => inState.has(entry.state))) return found;
  const schoolsBeside = ({ entry }: Match): number => inState.get(entry.state)!;
  const [most] = [...alike].sort((a, b) => schoolsBeside(b) - schoolsBeside(a));
  const kept = alike.filter(
    (match) =>
      match.entry.state === most!.entry.state ||
      schoolsBeside(match) * TOWN_TIMES > schoolsBeside(most!),
  );
  if (kept.length === alike.length) return found;
  const others = found.found.filter((match) => !kept.includes(match));
  return { ...found, ...several(name, kept), found: [...kept, ...others] };
}

/**
 * With what is called by the town that a district was found by, where the text can mean it as well.
 *   - "Quenby schools, Wrenwood County" and "Quenby, Wrenwood County" are Quenby's own district, if it
 *     has one, as likely as the county's there. "Wrenwood County schools, Quenby" are not, and
 *     "Wrenwood County, Quenby" is a name and its town. One that says more, as "Quenby-Pine Hollow",
 *     is Quenby's too, but for a single school's.
 *   - But that can be the school that is called Quenby.
 */
async function withTownsOwn(name: string, found: Finding, search: Search): Promise<Finding> {
  const alike = alikeOf(found);
  const byTown = alike.filter((match) => match.byTown).map(({ entry }) => entry);
  const [first] = byTown;
  if (first === undefined) return found;
  const said = readAs(name);
  const isPlace = !said.schools && !said.district && COUNTIES.has(besideState(said).at(-1) ?? '');
  const those = byTown.filter(
    (entry) =>
      isPlace || afterTown(said, entry).some((next) => /^(?:public|schools|district)$/u.test(next)),
  );
  const town = townSaid(said, first).join(' ');
  const states = [...new Set(those.map(({ state }) => state))];
  const own = await Promise.all(
    states.map(async (state) => {
      const text = `${town} schools ${state}`;
      return alikeOf(await asSaid(text, search, false)).filter(
        ({ cost, entry }) =>
          isCalledSo(readAs(text), entry) &&
          entry.state === state &&
          (cost < CLOSE || entry.schools > 1) &&
          !entry.soft.some((word) => OTHER_SCHOOLS.has(word) || COUNTIES.has(word)),
      );
    }),
  );
  const more = [
    ...own.flat(),
    ...found.found.filter(
      ({ entry: { isDistrict, name: called } }) =>
        !isDistrict &&
        !said.schools &&
        !said.district &&
        keysOf(tokenize(called)).join(' ') === first.city.join(' '),
    ),
  ].filter(({ entry }) => !alike.some((match) => match.entry.id === entry.id));
  return more.length === 0 ? found : { ...found, ...several(name, [...more, ...alike]) };
}

/**
 * Whether a text says a state and then one word of the name of `entry`, and no town: "Ohio Valley High"
 * is hardly Valley High in Ohio. Two letters are nothing else than the state.
 */
function saysStateFirst(said: Said, entry: Entry): boolean {
  const [state] = said.states;
  if (state?.from !== 0 || state.code !== entry.state || saysTown(said, entry)) return false;
  const own = new Set(entry.core.map(keyOf));
  const words = said.core.slice(0, state.to);
  const rest = said.core.slice(state.to);
  return (
    words.join('').length > 2 &&
    !words.every((word) => own.has(keyOf(word))) &&
    rest.length === 1 &&
    own.has(keyOf(rest[0]!))
  );
}

/** What is found, but never sure of one that a text only seems to say. */
async function doubted(found: Finding, search: Search): Promise<Finding> {
  const { name, match } = found;
  if (name === null) return found;
  if (found.town !== null) return isOfMany(name) ? nothing(null) : found;
  const entry = found.found[0]?.entry;
  if (saysCollege(name, entry?.name ?? null))
    return { ...found, match: match === 'none' ? match : 'close', college: true };
  if (!isSure(found) || entry === undefined) return found;
  // "ISD 196" is not the district called "Independent Elementary", but its own number says one.
  const said = readAs(name);
  const own = tokenize(entry.name);
  if (saysKind(said) && !said.core.some((word) => /\d/u.test(word) && own.includes(word)))
    return nothing(name);
  if (alikeOf(found).every((each) => saysStateFirst(said, each.entry)))
    return { ...found, match: 'close' };
  if (match === 'one' && isOfMany(name)) return nothing(null);
  return withTownsOwn(name, found, search);
}

/** The districts in their places among the schools, those with more schools before the others. */
function bigFirst(found: readonly Match[]): Match[] {
  const districts = districtsOf(found);
  let next = 0;
  return found.map((match) => (match.entry.isDistrict ? districts[next++]! : match));
}
const districtsOf = (found: readonly Match[]): Match[] =>
  found.filter(({ entry }) => entry.isDistrict).sort((a, b) => b.entry.schools - a.entry.schools);

/** The same in the order of an answer: a text that says no school or level asks for a district. */
function inOrder(name: string, found: readonly Match[]): Match[] {
  const said = readAs(name);
  if (!said.district && !said.schools && (said.levels !== '' || said.school))
    return bigFirst(found);
  return [...districtsOf(found), ...found.filter(({ entry }) => !entry.isDistrict)];
}

/**
 * An NCES id: a school's 12 digits, a district's 7, a private school's 8 letters and digits. Arizona's
 * own number stands in brackets in a district's name.
 */
const NCES_ID = /(?<![0-9a-z(])(?:\d{12}|\d{7}|[0-9a-z]{2}\d{6})(?![0-9a-z])/iu;

/** What an id in the text says, whatever is around it; an id that none has is as if not said. */
async function byId(
  text: string,
  state: string | null,
  readFile: ReadFile,
): Promise<Finding | null> {
  const [said] = NCES_ID.exec(text) ?? [];
  if (said === undefined) return null;
  const id = said.toUpperCase();
  const entry = entryOfId((await readFile(idFile(id))) ?? '', id, state);
  if (entry !== null) {
    const found = [{ entry, cost: 0, part: false, byTown: false }];
    return { ...nothing(entry.name), match: 'one', found, alike: 1 };
  }
  const rest = text.replace(said, ' ').trim();
  return rest === '' ? nothing(text) : find(rest, state, readFile);
}

export async function find(
  text: string,
  state: string | null,
  readFile: ReadFile,
): Promise<Finding> {
  if (text.length > TEXT_MOST) return nothing(text, true);
  const own = await byId(text, state, readFile);
  if (own !== null) return own;
  const search = searchOf(state, readFile);
  const found =
    (await byZip(text, search)) ??
    (await inBigTown(await doubted(await byName(text, search, true), search), search));
  // Those of a ZIP code, of a city and of a town have an order of their own.
  if (found.near !== null || found.city !== null || found.town !== null) return found;
  const { alike, name } = found;
  return { ...found, found: [...inOrder(name ?? '', alikeOf(found)), ...found.found.slice(alike)] };
}
