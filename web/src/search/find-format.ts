/**
 * The finder's files: every school and district filed under the words of its name, a few KB to a
 * file, so the Worker can find one from a name as people say it with a handful of small reads
 * (api/src/finder.ts). Written by the build (tools/find-files.ts) into
 * data/schools/find/<version>/, gzipped, as plain text:
 *
 *   w<bucket>.bin   the words whose bucketOf is <bucket>
 *     <format>\t<generated_on>\t<schools>\t<districts>     the directory its positions are of
 *     @pioneer                                             a word's key (said.ts keyOf)
 *     #MI                                                  the state of the lines after it
 *     <school or district>                                 a line each, LINE's fields between tabs
 *     @:jcps                                               a short name (short-names.ts) and its
 *                                                          districts, with the towns of their schools
 *     @:town boulder                                       a town (townKey), and on one line how
 *                                                          many schools each state has in towns so
 *                                                          called; then the districts that run them
 *     @:48104                                              a ZIP code, in the file of its first three
 *                                                          digits: the districts there, then the
 *                                                          schools nearest, without their words
 *   d<letter>.bin   every word a name or a place has that starts with <letter>, for a word mistyped
 *                   and for one that is no name's
 *     #7                                                   how long the words after it are
 *     <word> <how many names have it>
 *   i<bucket>.bin   every school and district by its NCES id, a line each without its words, the
 *                   schools of a district with it (idFile)
 *   all.bin         the first line of the others alone: it says that the folder is there
 *
 * A line has all that an answer says of a school but its closing and its chance, so no other file
 * of names is read. A district's ends with the towns of its schools ("pine hollow,oak glen"): code that
 * is older than this does not see them, and files that are older have none.
 */
import type { DirectoryStamp } from '../types/generated/index.ts';
import { filedUnder, lookedUpBy, saidFor } from './filed.ts';
import { tokenize } from './normalize.ts';
import { keyOf, placeKeys, readName } from './said.ts';
import type { Candidate, NameRead, Said } from './said.ts';
import { NEW_YORK_PART, SHORT_NAMES } from './short-names.ts';

/** Names what the files hold; a change of form or of what said.ts reads makes other addresses. */
export const FIND_FORMAT = 1;
/** How many files the words go in: a prime. */
export const FIND_BUCKETS = 2039;

export const findFolder = (version: string): string => `schools/find/${version}/`;

/** The bucket of a word's key. */
export function bucketOf(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
  return (hash >>> 0) % FIND_BUCKETS;
}

/** Under what a short name or a ZIP code stands: no word of a name starts so. */
export const shortKey = (short: string): string => `:${short}`;
export const shortFile = (short: string): string => wordFile(bucketOf(shortKey(short)));
/** ZIP codes that start alike have the same schools near them: together they pack to less. */
export const zipFile = (zip: string): string => wordFile(bucketOf(shortKey(zip.slice(0, 3))));

/** What people and the directory write for short in a town's name: "St. Rowan", "N Two Rivers". */
const TOWN_WORDS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    ...{ st: 'saint', ste: 'saint', sainte: 'saint', mt: 'mount', ft: 'fort' },
    ...{ n: 'north', s: 'south', e: 'east', w: 'west', hts: 'heights', twp: 'township' },
  }),
);
/**
 * Under what the towns of a name stand, by its words as they are said: Edmonds is not Edmond. In one
 * piece, as La Porte is Laporte in the next line of the directory.
 */
export const townKey = (words: readonly string[]): string =>
  `town ${words
    .filter((word) => word !== 'the')
    .map((word) => TOWN_WORDS.get(word) ?? word)
    .join('')}`;

/** How many schools each state has in the towns under `key`, in the text of its file. */
export function schoolsInTowns(text: string, key: string): Map<string, number> {
  const title = `\n@${shortKey(key)}\n`;
  const at = text.indexOf(title);
  const from = at + title.length;
  const line = at < 0 ? '' : text.slice(from, text.indexOf('\n', from));
  return new Map(list(line).map((each) => [each.slice(0, 2), Number(each.slice(2))]));
}

/** There whenever the folder is: a word file that is missing beside it holds no word. */
export const FIND_HEAD = 'all.bin';
export const wordFile = (bucket: number): string => `w${String(bucket)}.bin`;
/** The file that has the line of an id: a school's first 7 digits are its district's. */
export const idFile = (id: string): string => `i${String(bucketOf(id.slice(0, 7)))}.bin`;
/** The file of the words that start as `word` does. */
export const lettersFile = (word: string): string => `d${word.charAt(0)}.bin`;

/** One school or district as the build has it. */
export interface Listed {
  readonly id: string;
  /** Its place in the directory: a district's among the districts. */
  readonly position: number;
  readonly name: string;
  readonly city: string | null;
  readonly state: string;
  readonly grades: string | null;
  readonly low: number | null;
  readonly high: number | null;
  /** A school's district, by its place and its name. */
  readonly district: number | null;
  readonly districtName: string | null;
  /** A district's first school's place, and how many it has. */
  readonly first: number | null;
  readonly schools: number | null;
  /** A school's pupils, where they are known, and its kind: they tell who runs a town's schools. */
  readonly pupils?: number | null;
  readonly charter?: boolean;
  readonly online?: boolean;
}

/** One school or district as a line gives it. */
export interface Entry extends Candidate {
  readonly id: string;
  readonly position: number;
  readonly name: string;
  readonly town: string | null;
  readonly grades: string | null;
  readonly districtPosition: number | null;
  readonly first: number;
  readonly schools: number;
  /**
   * A district's: the towns its schools stand in, each by its words' keys, a comma between them. Its
   * name's own is not here. In one piece, as most lines that are read are looked at for their names alone.
   */
  readonly towns: string;
}

const number36 = (value: number | null): string => (value === null ? '' : value.toString(36));
const from36 = (text: string): number | null => (text === '' ? null : parseInt(text, 36));
const list = (text: string): string[] => (text === '' ? [] : text.split(' '));
/** A name's text on a line of its own fields. */
const plain = (text: string | null): string => (text ?? '').replace(/[\t\n]+/gu, ' ');

/** Where the directory lost a space: "Pine HollowSchool District". */
const GLUED = /(?<=\p{Ll}{2})(?=(?:School|District)(?!\p{Ll}))/gu;

/**
 * The letters for a district's kind that the search's abbreviations do not have ("New Trier Township
 * HSD 203"): hardly anybody says them. Not a grade school district's (GSD): the town it is called
 * by has a high school district too, as an elementary one's has (ESD).
 */
const KIND_LETTERS = /^(?:ch|cu|h|c|ce|p|jv|u)sd$/u;
const ANY_KIND_LETTERS = /^(?:ch|cu|h|c|ce|p|jv|u|g|e)sd$/u;

/** A district's name whose kind may be left out, where nothing else is called what is left. */
function withoutKind(name: NameRead, others: ReadonlySet<string>): NameRead {
  const core = name.core.filter((word) => !KIND_LETTERS.test(word));
  if (core.length === 0 || core.length === name.core.length || others.has(coreKey(core)))
    return name;
  return { ...name, core, soft: [...name.soft, ...name.core.filter((w) => KIND_LETTERS.test(w))] };
}
/**
 * Florida's districts are its 67 counties, whose ids go up by 30; the directory calls them "Orange"
 * and everybody "Orange County Schools".
 */
const isFloridaCounty = (id: string): boolean =>
  /^12\d{5}$/u.test(id) && id <= '1202010' && Number(id.slice(2)) % 30 === 0;
const withCounty = (name: NameRead, id: string): NameRead =>
  !isFloridaCounty(id) || name.soft.includes('county')
    ? name
    : { ...name, soft: [...name.soft, 'county'] };
const coreKey = (core: readonly string[]): string => core.map(keyOf).sort().join(' ');

/** The schools in the towns of one name in one state, and those of each district there, by its place. */
interface Town {
  readonly name: string;
  schools: number;
  readonly runs: Map<number, { pupils: number; isPlain: boolean }>;
}
/** The districts that run a town's schools have at least one in so many of the pupils of the biggest. */
const SHARE = 4;
/** The same of the one that is called by the town: beside a county's it can be small. */
const OWN_SHARE = 12;
/** And the biggest has one in so many of all: a city of charter schools can have one arts school beside. */
const LEAST_SHARE = 50;

/** How a town's own district is called where most of its schools are charter schools. */
const TOWNS_OWN = /^(?!.*charter school).* (?:school district|union|isd|elementary charter)\b/iu;
/**
 * Who has schools of one kind for many towns, or a state's: they run no town's. Asked with the state
 * before the name, as an ISD in Michigan is not one in Texas. More of it: NO_TOWN in
 * pipeline/snowlight/social/storm.py.
 */
const AGENCY = new RegExp(
  '\\b(?:(?:department|dept|division|office) of|corrections?|juvenile|youth|boces|roe|rop|resa|jvsd?|' +
    'careers?|vocational|technical|technology|services?|special education|state (?:schools|specialty))\\b' +
    '|^.. special |^(?:MI|OR|WA) .* (?:ISD|ESD)$',
  'iu',
);

type StateLine = readonly [state: string, line: string];
/** Lines of a part, with a state before each that is not in the one of the line before. */
const withStates = (lines: readonly StateLine[]): string =>
  lines
    .map(([state, line], n) => `${state === lines[n - 1]?.[0] ? '' : `#${state}\n`}${line}\n`)
    .join('');

/**
 * Every file for `listed`, as text, by its name; `zips` are the districts and schools at each ZIP
 * code, in the order to tell them.
 */
export function packFind(
  listed: readonly Listed[],
  directory: DirectoryStamp,
  zips: ReadonlyMap<string, readonly Listed[]> = new Map(),
): Map<string, string> {
  const said = listed
    .map((each) => ({ ...each, name: each.name.replace(GLUED, ' ') }))
    .map((each) => ({
      each,
      name: readName(each.name, each.id.length === 7),
      city: each.city === null ? [] : placeKeys(each.city),
      district: each.districtName === null ? [] : placeKeys(each.districtName),
    }));
  /** What a name is, by its words, and what more than one is without a district's kind. */
  const called = new Set<string>();
  const kinds = new Map<string, Set<string>>();
  for (const { each, name } of said) {
    called.add(coreKey(name.core));
    const bare = coreKey(name.core.filter((word) => !ANY_KIND_LETTERS.test(word)));
    kinds.set(bare, (kinds.get(bare) ?? new Set()).add(each.id));
  }
  for (const [bare, ids] of kinds) if (ids.size > 1) called.add(bare);
  const read = said.map((one) =>
    one.each.id.length === 7
      ? { ...one, name: withCounty(withoutKind(one.name, called), one.each.id) }
      : one,
  );
  /** How many names have a word; a place's words count as none. */
  const words = new Map<string, number>();
  const placesOf = new Set<string>();
  for (const { name, city, district } of read) {
    for (const word of name.core) words.set(word, (words.get(word) ?? 0) + 1);
    for (const word of [...city, ...district]) placesOf.add(word);
  }
  const keys = new Set([...words.keys()].map(keyOf));

  /** What of a line is not its words. */
  const factsOf = (each: Listed): (string | number)[] => [
    each.id,
    number36(each.position),
    plain(each.name),
    plain(each.city),
    plain(each.grades),
    each.low ?? '',
    each.high ?? '',
    number36(each.id.length === 7 ? each.first : each.district),
    number36(each.schools),
  ];
  /** The line of one that nobody looks for by its words. */
  const factsAlone = (each: Listed): string =>
    ['', '', '', '', '', '', ...factsOf(each)].join('\t');
  /** The towns that the schools of a district stand in, by its place, each with the states it is in. */
  const townsOf = new Map<number, Map<string, Set<string>>>();
  for (const { each, city } of read) {
    if (each.id.length === 7 || each.district === null || city.length === 0) continue;
    const towns = townsOf.get(each.district) ?? new Map<string, Set<string>>();
    townsOf.set(each.district, towns);
    const town = city.join(' ');
    towns.set(town, (towns.get(town) ?? new Set()).add(each.state));
  }
  /** Those in one state that say more than its name: a text with "Two Rivers" in it has that already. */
  const townsBeside = ({ each, name }: (typeof read)[number]): string[] => {
    const own = new Set([...name.core, ...name.soft].map(keyOf));
    return [...(townsOf.get(each.position) ?? [])].flatMap(([town, states]) =>
      states.has(each.state) && !town.split(' ').every((key) => own.has(key)) ? [town] : [],
    );
  };
  const byWord = new Map<string, Map<string, string[]>>();
  for (const one of read) {
    const { each, name, city, district } = one;
    // Two words written as one, where another name has them so: Lake View and Lakeview.
    const joined = name.core
      .slice(1)
      .map((word, n) => keyOf((name.core[n] ?? '') + word))
      .filter((word) => keys.has(word));
    const same = district.length > 0 && district.every((key) => city.includes(key));
    const line = [
      name.core.join(' '),
      joined.join(' '),
      city.join(' '),
      same ? '=' : district.join(' '),
      name.soft.join(' '),
      name.levels,
      ...factsOf(each),
      ...(each.id.length === 7 ? [townsBeside(one).join(',')] : []),
    ].join('\t');
    for (const key of new Set([...filedUnder(name, city), ...joined])) {
      let states = byWord.get(key);
      if (states === undefined) byWord.set(key, (states = new Map<string, string[]>()));
      const lines = states.get(each.state);
      if (lines === undefined) states.set(each.state, [line]);
      else lines.push(line);
    }
  }

  const files = new Map<string, string>();
  const add = (file: string, text: string, first = ''): void => {
    files.set(file, (files.get(file) ?? first) + text);
  };
  const { generated_on, schools, districts } = directory;
  const head = `${[FIND_FORMAT, generated_on, schools, districts].join('\t')}\n`;
  add(FIND_HEAD, head);
  for (const each of listed)
    add(idFile(each.id), `#${each.state}\n${'\t'.repeat(6)}${factsOf(each).join('\t')}\n`, head);
  for (const [key, states] of byWord) {
    const text = [...states].map(([state, lines]) => `#${state}\n${lines.join('\n')}\n`).join('');
    add(wordFile(bucketOf(key)), `@${key}\n${text}`, head);
  }
  const addShort = (file: string, short: string, lines: readonly StateLine[]): void => {
    if (lines.length > 0) add(file, `@${shortKey(short)}\n${withStates(lines)}`, head);
  };
  /** Each district once, though it is listed in every state it has schools in: its own is first. */
  const districtsById = new Map<string, (typeof read)[number]>();
  for (const one of read)
    if (one.each.id.length === 7 && !districtsById.has(one.each.id))
      districtsById.set(one.each.id, one);
  const city = [...districtsById.values()].filter(({ each }) => NEW_YORK_PART.test(each.name));
  for (const { key, kind, ids } of SHORT_NAMES.values()) {
    const own = kind === 'city' ? city : ids.flatMap((id) => districtsById.get(id) ?? []);
    addShort(
      shortFile(key),
      key,
      own.map(({ each, name }) => {
        const all = [...(townsOf.get(each.position)?.keys() ?? [])];
        const towns = [...new Set(all.flatMap((town) => town.split(' ')))].join(' ');
        const { core, soft, levels } = name;
        const words = [core.join(' '), '', towns, '', soft.join(' '), levels];
        return [each.state, [...words, ...factsOf(each)].join('\t')];
      }),
    );
  }
  for (const [zip, there] of zips)
    addShort(
      zipFile(zip),
      zip,
      there.map((each) => [each.state, factsAlone(each)]),
    );
  const towns = new Map<string, Map<string, Town>>();
  /** How many more of a district's schools are charter schools than are not. */
  const charters = new Map<number, number>();
  for (const { each } of read) {
    const { city: name, state, district, pupils, charter, online } = each;
    if (district !== null)
      charters.set(district, (charters.get(district) ?? 0) + (charter === true ? 1 : -1));
    if (name === null) continue;
    const key = townKey(tokenize(name));
    const states = towns.get(key) ?? new Map<string, Town>();
    towns.set(key, states);
    const town: Town = states.get(state) ?? { name, schools: 0, runs: new Map() };
    states.set(state, town);
    town.schools++;
    if (district === null || online === true) continue;
    const run = town.runs.get(district) ?? { pupils: 0, isPlain: false };
    town.runs.set(district, run);
    // Where nobody counted the pupils, the schools tell.
    run.pupils += (pupils ?? 0) + 1;
    run.isPlain ||= charter !== true;
  }
  const districtAt = new Map([...districtsById.values()].map((one) => [one.each.position, one]));
  /**
   * The districts that run the public schools of a town, the one with most pupils there first. A
   * charter school's own and an agency are none of them, nor one that has only charter schools there,
   * beside another.
   */
  const runBy = ({ name, runs }: Town): Listed[] => {
    const town = placeKeys(name);
    const isCalledSo = ({ core, soft }: NameRead): boolean => {
      const all = placeKeys([...core, ...soft].join(' '));
      return (
        town.every((key) => all.includes(key)) &&
        placeKeys(core.join(' ')).every((key) => town.includes(key))
      );
    };
    const those = [...runs]
      .flatMap(([position, run]) => {
        const one = districtAt.get(position);
        if (one === undefined) return [];
        const { each } = one;
        const isCharter = (charters.get(position) ?? 0) > 0;
        if (isCharter && !TOWNS_OWN.test(each.name)) return [];
        if (AGENCY.test(`${each.state} ${each.name}`)) return [];
        const share = isCalledSo(one.name) ? OWN_SHARE : SHARE;
        return [{ each, share, pupils: run.pupils, isPlain: run.isPlain || isCharter }];
      })
      .sort((a, b) => b.pupils - a.pupils || a.each.position - b.each.position);
    const most = those[0]?.pupils ?? 0;
    const all = [...runs.values()].reduce((sum, { pupils }) => sum + pupils, 0);
    if (most * LEAST_SHARE < all) return [];
    const hasPlain = those.some(({ isPlain }) => isPlain);
    return those
      .filter(({ pupils, share, isPlain }) => pupils * share >= most && (isPlain || !hasPlain))
      .map(({ each }) => each);
  };
  for (const [key, states] of towns) {
    const counts = [...states].map(([state, { schools: n }]) => state + String(n)).join(' ');
    const lines = [...states].flatMap(([state, town]) =>
      runBy(town).map((each): StateLine => [state, factsAlone({ ...each, city: town.name })]),
    );
    add(shortFile(key), `@${shortKey(key)}\n${counts}\n${withStates(lines)}`, head);
  }
  for (const word of placesOf) if (!words.has(word)) words.set(word, 0);
  const spelled = [...words]
    .flatMap(([name, count]) => saidFor(name).map((word) => [word, count] as const))
    .filter(([word]) => /^[a-z]{2,}$/u.test(word))
    .sort((a, b) => a[0].length - b[0].length);
  const longest = new Map<string, number>();
  for (const [word, count] of spelled) {
    const file = lettersFile(word);
    if (longest.get(file) !== word.length) add(file, `#${String(word.length)}\n`);
    longest.set(file, word.length);
    add(file, `${word} ${String(count)}\n`);
  }
  return files;
}

/** A file's directory, or null for one of another form. */
export function stampOfFind(text: string): DirectoryStamp | null {
  const [format, on, schools, districts] = text.slice(0, text.indexOf('\n')).split('\t');
  return format === String(FIND_FORMAT) && on !== undefined
    ? { generated_on: on, schools: Number(schools), districts: Number(districts) }
    : null;
}

/**
 * The most words a text is looked up by. Whatever it names has every one of them, in its name or
 * its place, and no place has as many: some word of its name is among any eight.
 */
const KEYS_MOST = 8;

/** The keys a text is looked up by, and the names of the files they are in. */
export function keysFor(said: Said, must: readonly string[]): { keys: string[]; files: string[] } {
  const all = lookedUpBy(said);
  const keys =
    all.length <= KEYS_MOST
      ? all
      : [...all].sort((a, b) => Number(must.includes(b)) - Number(must.includes(a)));
  const kept = keys.slice(0, KEYS_MOST);
  return { keys: kept, files: [...new Set(kept.map((key) => wordFile(bucketOf(key))))] };
}

/**
 * Hands `each` every line filed under `key` that has all of `must` in it, whole and with its state.
 * A common word has over a thousand lines and a request 10 ms: it goes from one line that has the
 * longest of those words to the next, and few lines are taken apart (entryOf).
 * How many letters it went through.
 */
export function linesUnder(
  text: string,
  key: string,
  state: string | null,
  must: readonly string[],
  each: (line: string, state: string) => void,
): number {
  const title = `\n@${key}\n`;
  const at = text.indexOf(title);
  if (at < 0) return text.length;
  const next = text.indexOf('\n@', at + 1);
  const end = next < 0 ? text.length : next + 1;
  const own = text.slice(at + title.length - 1, end);
  // Every line here has the key.
  const [rare, ...others] = must.filter((word) => word !== key).sort((a, b) => b.length - a.length);
  /** Where the next line starts that can have them all. */
  const after = (from: number): number => {
    const found = rare === undefined ? from : own.indexOf(rare, from);
    return found < 0 ? own.length : own.lastIndexOf('\n', found) + 1;
  };
  let from = after(1);
  for (let head = 0; head >= 0 && from < own.length;) {
    const other = own.indexOf('\n#', head + 1);
    const inState = own.slice(head + 2, own.indexOf('\n', head + 1));
    const to = other < 0 ? own.length : other + 1;
    if (from === head + 1) from = after(from + inState.length + 2);
    if (state !== null && inState !== state) from = Math.max(from, to);
    while (from < to) {
      const line = own.slice(from, own.indexOf('\n', from));
      if (others.every((word) => line.includes(word))) each(line, inState);
      from = after(from + line.length + 1);
    }
    head = other;
  }
  return end;
}

/** Hands `each` every word of a file of letters that is `length` long, and how many names have it. */
export function wordsOf(
  text: string,
  length: number,
  each: (word: string, count: number) => void,
): void {
  const head = `#${String(length)}\n`;
  let from = text.startsWith(head) ? 0 : text.indexOf(`\n${head}`) + 1;
  if (from === 0 && !text.startsWith(head)) return;
  for (from += head.length; from < text.length && text.charCodeAt(from) !== 0x23;) {
    const end = text.indexOf('\n', from);
    each(text.slice(from, from + length), Number(text.slice(from + length + 1, end)));
    from = end + 1;
  }
}

/** The school or district of `id` in the text of its file: for `state` alone, or in its own first. */
export function entryOfId(text: string, id: string, state: string | null): Entry | null {
  for (let at = -1; (at = text.indexOf(`\t${id}\t`, at + 1)) >= 0;) {
    const from = text.lastIndexOf('\n#', at) + 2;
    const inState = text.slice(from, from + 2);
    if (state === null || state === inState)
      return entryOf(text.slice(from + 3, text.indexOf('\n', at)), inState);
  }
  return null;
}

/** A line taken apart. */
export function entryOf(line: string, state: string): Entry {
  const [core, joined, city, district, soft, levels, id, position, name, town, grades, ...rest] =
    line.split('\t') as [string, string, string, string, string, string, string, ...string[]];
  const [low = '', high = '', place = '', schools = '', towns = ''] = rest;
  const isDistrict = id.length === 7;
  const at = from36(position ?? '') ?? 0;
  const cityKeys = list(city);
  return {
    core: list(core),
    joined: list(joined),
    city: cityKeys,
    district: district === '=' ? cityKeys : list(district),
    soft: list(soft),
    levels,
    id,
    isDistrict,
    state,
    position: at,
    name: name ?? '',
    town: town === '' ? null : (town ?? null),
    grades: grades === '' ? null : (grades ?? null),
    low: low === '' ? null : Number(low),
    high: high === '' ? null : Number(high),
    districtPosition: isDistrict ? at : from36(place),
    first: isDistrict ? (from36(place) ?? 0) : at,
    schools: isDistrict ? (from36(schools) ?? 0) : 1,
    towns,
  };
}
