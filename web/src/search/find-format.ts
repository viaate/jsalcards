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
 *   d<letter>.bin   every word a name or a place has that starts with <letter>, for a word mistyped
 *                   and for one that is no name's
 *     #7                                                   how long the words after it are
 *     <word> <how many names have it>
 *   all.bin         the first line of the others alone: it says that the folder is there
 *
 * A line has all that an answer says of a school but its closing and its chance, so no other file
 * of names is read.
 */
import type { DirectoryStamp } from '../types/generated/index.ts';
import { filedUnder, lookedUpBy, saidFor } from './filed.ts';
import { keyOf, placeKeys, readName } from './said.ts';
import type { Candidate, Said } from './said.ts';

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

/** There whenever the folder is: a word file that is missing beside it holds no word. */
export const FIND_HEAD = 'all.bin';
export const wordFile = (bucket: number): string => `w${String(bucket)}.bin`;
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
}

const number36 = (value: number | null): string => (value === null ? '' : value.toString(36));
const from36 = (text: string): number | null => (text === '' ? null : parseInt(text, 36));
const list = (text: string): string[] => (text === '' ? [] : text.split(' '));
/** A name's text on a line of its own fields. */
const plain = (text: string | null): string => (text ?? '').replace(/[\t\n]+/gu, ' ');

/** Where the directory lost a space: "Pine HollowSchool District". */
const GLUED = /(?<=\p{Ll}{2})(?=(?:School|District)(?!\p{Ll}))/gu;

/** Every file for `listed`, as text, by its name. */
export function packFind(
  listed: readonly Listed[],
  directory: DirectoryStamp,
): Map<string, string> {
  const read = listed
    .map((each) => ({ ...each, name: each.name.replace(GLUED, ' ') }))
    .map((each) => ({
      each,
      name: readName(each.name, each.id.length === 7),
      city: each.city === null ? [] : placeKeys(each.city),
      district: each.districtName === null ? [] : placeKeys(each.districtName),
    }));
  /** How many names have a word; a place's words count as none. */
  const words = new Map<string, number>();
  const placesOf = new Set<string>();
  for (const { name, city, district } of read) {
    for (const word of name.core) words.set(word, (words.get(word) ?? 0) + 1);
    for (const word of [...city, ...district]) placesOf.add(word);
  }
  const keys = new Set([...words.keys()].map(keyOf));

  const byWord = new Map<string, Map<string, string[]>>();
  for (const { each, name, city, district } of read) {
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
      each.id,
      number36(each.position),
      plain(each.name),
      plain(each.city),
      plain(each.grades),
      each.low ?? '',
      each.high ?? '',
      number36(each.id.length === 7 ? each.first : each.district),
      number36(each.schools),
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
  for (const [key, states] of byWord) {
    const text = [...states].map(([state, lines]) => `#${state}\n${lines.join('\n')}\n`).join('');
    add(wordFile(bucketOf(key)), `@${key}\n${text}`, head);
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

/** A line taken apart. */
export function entryOf(line: string, state: string): Entry {
  const [core, joined, city, district, soft, levels, id, position, name, town, grades, ...rest] =
    line.split('\t') as [string, string, string, string, string, string, string, ...string[]];
  const [low = '', high = '', place = '', schools = ''] = rest;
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
  };
}
