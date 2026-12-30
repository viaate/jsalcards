/**
 * What a text says that is no name: a district's letters ("jcps"), a town's or a city's short name
 * ("philly", "nyc public schools") and a ZIP code. Which there are is in the one list that the post
 * page has too (web/src/search/short-names.ts); where they are, in the finder's files
 * (find-format.ts). Pure: finder.ts looks them up.
 */
import { tokenize } from '../../web/src/search/normalize.ts';
import { keyOf, placeKeys, stateNamed, type Said } from '../../web/src/search/said.ts';
import {
  BOROUGHS,
  DISTRICT_LETTERS,
  DISTRICT_NAMES,
  DISTRICT_WORDS,
  NEW_YORK_WORDS,
  SHORT_NAMES,
  TOWNS,
  type ShortName,
} from '../../web/src/search/short-names.ts';
import type { Entry } from '../../web/src/search/find-format.ts';

/** Words about schools, which say nothing of whose they are. */
const PLAIN = new Set(['the', 'public', 'school', 'schools', 'district', 'districts', 'system']);
export const isPlain = (word: string): boolean => PLAIN.has(word);
/** And those that New York City's own office is called by. */
const OFFICE = new Set(['department', 'dept', 'board', 'of', 'education', 'ed', 'city', 'all']);
/** "New York City", "New Mexico": the most words of a short name, and of a state. */
const WORDS_MOST = 3;

const NEW_YORK = 'NY';
const NYC = 'nyc';
const boroughs = new Set(BOROUGHS.map(({ name }) => tokenize(name).join(' ')));

/** The words that a short name can start with: a text without any has none. */
const STARTS = new Set(
  [
    ...[...DISTRICT_LETTERS].map((line) => line.split(':')[0]!),
    ...[...NEW_YORK_WORDS, ...Object.values(DISTRICT_NAMES), ...DISTRICT_WORDS.map(([w]) => w)],
    // As it is written: "U-46".
    'u 46',
    ...boroughs,
  ].map((words) => tokenize(words)[0]!),
);
export const mayBeShort = (text: string): boolean =>
  tokenize(text).some((word) => STARTS.has(word));

/** A short name in a name that is asked for, and the other words with it, which have to fit. */
export interface Short {
  readonly short: ShortName;
  readonly others: readonly string[];
  /** It says a borough or New York and not the city: others are called so too. */
  readonly isBorough: boolean;
}

const states = (words: readonly string[]): string | null =>
  words.length === 0 ? null : stateNamed(words.join(' '));

/**
 * The short name in `name`, or null. `ofSchools`: the question itself is about all schools of a
 * place ("schools closed in brooklyn").
 */
export function shortIn(name: string, ofSchools: boolean): Short | null {
  const all = tokenize(name);
  // "Public schools in Brooklyn"; at the end it is Indiana.
  const words = all.filter(
    (word, at) => !PLAIN.has(word) && (word !== 'in' || at === all.length - 1),
  );
  const saysSchools = ofSchools || all.includes('schools');
  for (let at = 0; at < words.length; at++) {
    for (let size = Math.min(WORDS_MOST, words.length - at); size > 0; size--) {
      const said = words.slice(at, at + size);
      let others = [...words.slice(0, at), ...words.slice(at + size)];
      // "New York, NY" is the city, as it is on a letter, and so are "schools closed in New York".
      const isNewYork =
        said.join(' ') === 'new york' &&
        (others.length === 0 ? saysSchools : states(others) === NEW_YORK);
      const short = SHORT_NAMES.get(isNewYork ? NYC : said.join(''));
      if (short !== undefined) {
        if (short.kind !== 'city') return { short, others, isBorough: false };
        others = others.filter((word) => !OFFICE.has(word));
        const rest = others.join(' ');
        // "Brooklyn NYC schools" are the city's; "NYC Charter High School" is a school.
        const isCity = rest === '' || states(others) === NEW_YORK || boroughs.has(rest);
        if (isCity) return { short, others: [], isBorough: isNewYork && rest === '' };
        continue;
      }
      const city = SHORT_NAMES.get(NYC);
      if (city === undefined || !boroughs.has(said.join(' '))) continue;
      const state = states(others);
      if (saysSchools && (others.length === 0 || state === NEW_YORK))
        return { short: city, others: [], isBorough: state === null };
    }
  }
  return null;
}

/** Words of a name that say it is of a school up to 12th grade, however it is called. */
const SCHOOL_WORDS = new Set(
  (
    'school schools high middle elementary intermediate primary secondary academy prep preparatory ' +
    'montessori lab laboratory district charter early kindergarten preschool isd usd hs ms es shs jhs'
  ).split(' '),
);
const COLLEGE = new Set(['university', 'univ', 'college']);

/**
 * Whether a name is a college's: "Boston College", "University of Iowa", "Penn State". The directory
 * has none, only schools that are called like one ("Boston College High School"). `found`: the name
 * that comes nearest, which can have the word itself ("University Place").
 */
export function saysCollege(name: string, found: string | null): boolean {
  const words = tokenize(name);
  if (words.some((word, at) => SCHOOL_WORDS.has(word) || (word === 'h' && words[at + 1] === 's')))
    return false;
  // Pennsylvania's town.
  if (words.slice(0, 2).join(' ') === 'state college') return false;
  if (words.length > 1 && words.at(-1) === 'state' && states(words) === null) return true;
  const own = ` ${tokenize(found ?? '').join(' ')} `;
  return words.some((word, at) => {
    const next = words[at + 1];
    const isOwn = next !== undefined && next !== 'of' && own.includes(` ${word} ${next} `);
    return COLLEGE.has(word) && !isOwn;
  });
}

/** What "ISD" and "CISD" stand for: other kinds ("Union", "Central") are the names of districts too. */
const ONLY_KIND = new Set(['independent', 'consolidated']);
/** Whether a text says a kind of district and at most its number ("ISD 196"), and no name. */
export const saysKind = ({ core, soft, district }: Said): boolean =>
  district &&
  core.length > 0 &&
  soft.length === 0 &&
  core.every((word) => ONLY_KIND.has(word) || /^\d+[a-z]?$/u.test(word));

/**
 * What one entry of the directory is called and most people say of another that it does not have: New
 * York's Long Island (a district in Maine) and day cares with over a hundred places.
 */
const OF_MANY = new Set(['long island', 'kindercare', 'kids r kids']);
/** Whether a name is just one of those, with no place that says which. */
export const isOfMany = (name: string): boolean =>
  OF_MANY.has(
    tokenize(name)
      .filter((word) => !PLAIN.has(word))
      .join(' '),
  );

/** Whether the other words said with a short name are a district's: its state, its towns, its name. */
export function isThere(others: readonly string[], { core, soft, city, state }: Entry): boolean {
  const own = new Set([...core.map(keyOf), ...soft.map(keyOf), ...city]);
  for (let at = 0; at < others.length;) {
    let took = placeKeys(others[at]!).every((key) => own.has(key)) ? 1 : 0;
    for (let size = WORDS_MOST; size > 0 && took === 0; size--)
      if (at + size <= others.length && states(others.slice(at, at + size)) === state) took = size;
    if (took === 0) return false;
    at += took;
  }
  return true;
}

/** Between two words, or at an end. */
const alone = (words: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, 'iu');
const LETTERS = alone(
  [...SHORT_NAMES.values()].flatMap(({ key, kind }) => (kind === 'letters' ? [key] : [])).join('|'),
);
const SHORT_TOWNS = alone(
  // New York City is read as a town already (said.ts).
  TOWNS.flatMap(([short]) => (short.startsWith(NYC) ? [] : [short])).join('|'),
);

/** A text with a town's short name written out ("central high philly"), or null where it has none. */
export function townWritten(text: string): string | null {
  const short = SHORT_TOWNS.exec(text)?.[0];
  const known = TOWNS.find(([each]) => each === short?.toLowerCase());
  if (short === undefined || known === undefined) return null;
  const [, first, other] = known;
  const [town = '', state = ''] = first ?? [];
  // Two towns of a name are told by their name alone.
  return text.replace(SHORT_TOWNS, other === undefined ? `${town} ${state}` : town);
}

/** A text without a district's letters in it, and those: "fern creek high jcps". */
export function withoutLetters(text: string): { rest: string; short: ShortName } | null {
  const said = LETTERS.exec(text)?.[0];
  const short = said === undefined ? undefined : SHORT_NAMES.get(said.toLowerCase());
  return short === undefined ? null : { rest: text.replace(LETTERS, ' '), short };
}

/**
 * Five digits by themselves, with or without the four after them, and what says what they are. In
 * brackets they are Arizona's number for a district.
 */
const ZIP =
  /(?<![\p{L}\p{N}#./(-])(?:(?:in|at|near|around|for|of)\s+)?(?:(?:my|the)\s+)?(?:(?:zip|postal)\s*(?:code)?\s*(?:is|of|:)?\s*)?(\d{5})(?:-\d{4})?(?![\p{L}\p{N}]|[./-]\d)(?:\s+(?:zip|postal)(?:\s*code)?\b|\s+area\b)?/iu;

/** The ZIP code in a text, and the text without it. */
export function zipIn(text: string): { zip: string; rest: string } | null {
  const found = ZIP.exec(text);
  if (found === null) return null;
  const { 0: all, 1: zip = '', index } = found;
  return { zip, rest: `${text.slice(0, index)} ${text.slice(index + all.length)}` };
}
