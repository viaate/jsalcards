/**
 * The rows for what is typed on the post page: the map's own search, and on top of it the places
 * a short name, a district's number or a ZIP code means, which that search does not know
 * (search/short-names.ts). The first row is what Enter takes, so it is the place most people mean.
 */
import { LIST_ROWS, RETRY_TIMES, searchOptions } from '../app/search';
import type { SearchOption } from '../app/search';
import { DISTRICT_NAMES, townName } from '../copy-post';
import type { SchoolRecord } from '../data/details';
import type { Directory } from '../data/directory';
import type { SearchHit, SearchResults } from '../search';
import { tokenize } from '../search/normalize';
import { BOROUGHS, DISTRICT_LETTERS, DISTRICT_WORDS, TOWNS } from '../search/short-names';
import type { Town } from '../search/short-names';
import { STATES } from '../search/states';
import { casedName } from '../text/names';
import { stateOfId } from '../text/school-names';
import NUMBERS from './district-numbers.json';
import { unitsOf } from './names';
import { miles } from './place';
import type { Spot } from './place';

/** Where the rows are looked up. A null from `lookup` is a search given up for newer text. */
export interface Finder {
  lookup(text: string): Promise<SearchResults | null>;
  directory(): Promise<Directory | null>;
  school(id: string): Promise<SchoolRecord | null>;
}

/** A district number this many districts have names none of them. */
const MANY = 20;
/** The most districts of one number to show. */
const SHOWN = 5;
/** The schools nearest a ZIP code that are asked for its town. */
const NEAREST = 6;
/** A town farther than this from its ZIP code is another of its name. */
const TOWN_MILES = 30;

/** Words that say a place is about schools, not where it is. */
const PLAIN = new Set(['public', 'school', 'schools']);
const SHORTENED: Readonly<Record<string, string>> = {
  ft: 'fort',
  mt: 'mount',
  st: 'saint',
  ste: 'sainte',
};

const stateNames = new Map(STATES);

const LETTERS = new Map(
  DISTRICT_LETTERS.map((line) => {
    const [letters = '', ids = ''] = line.split(': ');
    return [letters, ids.split(' ')];
  }),
);

/** A district of the letters or the number typed, and the other words, which have to fit it. */
interface Meant {
  readonly ids: readonly string[];
  readonly others: readonly string[];
}

/** Letters known for a district anywhere in the text: "cps", "cps cincinnati", "u-46". */
function byLetters(words: readonly string[]): Meant | null {
  for (let at = 0; at < words.length; at++) {
    for (const size of [1, 2]) {
      const ids = LETTERS.get(words.slice(at, at + size).join(''));
      if (ids !== undefined)
        return { ids, others: [...words.slice(0, at), ...words.slice(at + size)] };
    }
  }
  return null;
}

/** A number the directory's name for a district says is its own: "Township HSD 211", "... No. 11". */
const NUMBERED =
  /(?:\b(?:[a-z]*[su]d|chd|cesd|ed|d|district|dist)|#)[\s.:#]*(?:re\b[\s.:]*)?(?:no|n)?[\s.:#]*0*(\d{1,4})(?![\w-])/iu;
/** The states whose districts go by a town and a number: "Spartanburg 02", "Adams 12". */
const TOWN_NUMBER_STATES = new Set(['CO', 'ND', 'SC']);
const TOWN_NUMBER = /\s0*(\d{1,4})(?![\w-])/u;

function numberOf(name: string, state: string | null): string | null {
  if (/charter|academy\W*\d/iu.test(name)) return null;
  const said = NUMBERED.exec(name)?.[1];
  if (said !== undefined) return said;
  return TOWN_NUMBER_STATES.has(state ?? '') ? (TOWN_NUMBER.exec(name)?.[1] ?? null) : null;
}

const numbered = new WeakMap<Directory, ReadonlyMap<string, readonly string[]>>();

/** Every district by its number: the one in its name, or the state's own (district-numbers.json). */
function numbersOf(directory: Directory): ReadonlyMap<string, readonly string[]> {
  const known = numbered.get(directory);
  if (known !== undefined) return known;
  const all = new Map<string, Set<string>>();
  const add = (number: string, id: string): void => {
    const ids = all.get(number) ?? new Set();
    all.set(number, ids.add(id));
  };
  const { ids, names } = directory.meta.districts;
  const units = unitsOf(directory);
  ids.forEach((id, district) => {
    // New York City's 32 are told as one, never by number.
    if (units.city(district)) return;
    const number = numberOf(names[district] ?? '', stateOfId(id));
    if (number !== null) add(number, id);
  });
  for (const state of Object.values(NUMBERS)) {
    for (const [number, id] of Object.entries(state)) {
      if (directory.districtIndex(id) >= 0) add(number, id);
    }
  }
  const made = new Map([...all].map(([number, each]) => [number, [...each]]));
  numbered.set(directory, made);
  return made;
}

/** Whether each word typed starts one of the words said of a district, its state's among them. */
function fits(typed: readonly string[], id: string, ...said: readonly string[]): boolean {
  const state = stateOfId(id) ?? '';
  const words = tokenize([...said, state, stateNames.get(state) ?? ''].join(' '));
  return typed.every((word) => PLAIN.has(word) || words.some((each) => each.startsWith(word)));
}

const TYPED_NUMBER =
  /(?:^| )(usd|isd|(?:school )?(?:district|dist)|d) ?(?:(?:no|number) )?0*(\d{1,4})(?= |$)/u;

/** A district's number: "District 211", "D211", Kansas's "USD 259", Minnesota's "ISD 196". */
function byNumber(words: readonly string[], directory: Directory): Meant | null {
  const text = words.join(' ');
  const typed = TYPED_NUMBER.exec(text);
  if (typed === null) return null;
  const [all, kind, number = ''] = typed;
  const own = (ids: Readonly<Record<string, string>>): string[] =>
    [ids[number] ?? ''].filter((id) => directory.districtIndex(id) >= 0);
  const ids =
    kind === 'usd'
      ? own(NUMBERS.KS)
      : kind === 'isd'
        ? own(NUMBERS.MN)
        : (numbersOf(directory).get(number) ?? []);
  const others = `${text.slice(0, typed.index)} ${text.slice(typed.index + all.length)}`
    .split(' ')
    .filter(Boolean);
  if (ids.length <= MANY) return { ids, others };
  // Too many to look up: those the directory's own words fit ("Spartanburg District 2").
  const { names } = directory.meta.districts;
  const fit = ids.filter((id) => fits(others, id, names[directory.districtIndex(id)] ?? ''));
  return fit.length <= MANY ? { ids: fit, others } : null;
}

/** The words that say a text means a district, not its town. */
const ABOUT_SCHOOLS = new Set([...PLAIN, 'district']);

/**
 * The district of a name in use that the directory does not have ("West Ada", "D.C. Public
 * Schools"): its words, with or without those about schools and its state's name.
 */
function byName(
  words: readonly string[],
): { readonly id: string; readonly schools: boolean } | null {
  const without = (all: readonly string[]): string =>
    all.filter((word) => !ABOUT_SCHOOLS.has(word)).join(' ');
  const said = without(words);
  const schools = words.some((word) => ABOUT_SCHOOLS.has(word));
  for (const [name, id] of [
    ...Object.entries(DISTRICT_NAMES).map(([id, name]) => [name, id] as const),
    ...DISTRICT_WORDS,
  ]) {
    const own = without(tokenize(name));
    const state = stateOfId(id) ?? '';
    const full = without(tokenize(stateNames.get(state) ?? ''));
    if ([own, `${own} ${state.toLowerCase()}`, `${own} ${full}`].includes(said)) {
      return { id, schools };
    }
  }
  return null;
}

/** Whether `words` say `name` and nothing more than schools, or a state: its code, null for none. */
function saysTown(words: readonly string[], name: string): { state: string | null } | null {
  const own = tokenize(name).join('');
  for (let size = 1; size <= 2; size++) {
    if (words.slice(0, size).join('') !== own) continue;
    const rest = words.slice(size).filter((word) => !PLAIN.has(word));
    if (rest.length === 0) return { state: null };
    const said = rest.join(' ');
    const state = STATES.find(
      ([code, full]) => code.toLowerCase() === said || tokenize(full).join(' ') === said,
    );
    return state === undefined ? null : { state: state[0] };
  }
  return null;
}

const NEW_YORK = 'NY';

/** The towns a short name means: "philly", "kc ks", "d.c.". */
function townsOf(words: readonly string[]): Town[] {
  for (const [short, ...towns] of TOWNS) {
    const said = saysTown(words, short);
    if (said !== null) {
      return towns.filter(([, state]) => said.state === null || said.state === state);
    }
  }
  return [];
}

const spelled = (name: string): string =>
  tokenize(name)
    .map((word) => SHORTENED[word] ?? word)
    .join(' ');

/** The schools nearest a spot, by position, nearest first. */
function nearest(directory: Directory, spot: Spot): number[] {
  const found: { school: number; away: number }[] = [];
  const wide = Math.cos((spot.lat * Math.PI) / 180);
  for (let school = 0; school < directory.count; school++) {
    const lon = directory.lngLat[school * 2] ?? 0;
    const lat = directory.lngLat[school * 2 + 1] ?? 0;
    const away = Math.hypot(lat - spot.lat, (lon - spot.lon) * wide);
    if (found.length === NEAREST && away >= (found[NEAREST - 1]?.away ?? 0)) continue;
    const at = found.findIndex((each) => each.away > away);
    found.splice(at < 0 ? found.length : at, 0, { school, away });
    found.length = Math.min(found.length, NEAREST);
  }
  return found.map(({ school }) => school);
}

/** A row's name: a town's and a district's are the ones in use ("West Ada School District"). */
function shownName({ hit, name }: SearchOption): string {
  if (hit.kind === 'city') return townName(name, hit.state);
  const known = hit.kind === 'district' ? DISTRICT_NAMES[hit.id] : undefined;
  if (known === undefined) return name;
  return known.endsWith(' Schools') ? known : `${known} School District`;
}

/** The search's rows for this page: no ZIP codes, and each place by the name in use. */
function rowsOf(results: SearchResults): SearchOption[] {
  return searchOptions(results, 'place')
    .filter(({ hit }) => hit.kind !== 'zip')
    .map((option) => ({ ...option, name: shownName(option) }));
}

/** A row for a place the search index does not have. */
function ownRow(id: string, name: string, state: string, { lat, lon }: Spot): SearchOption {
  const sub = stateNames.get(state) ?? state;
  const hit: SearchHit = {
    kind: 'city',
    id,
    name,
    sub,
    state,
    lat,
    lon,
    match: 'exact',
    highlight: [],
  };
  return { id, hit, name, parts: [], sub, section: 'city' };
}

/** A search given up for newer text. */
class Stopped extends Error {}

/** The rows for a text, or null where the search gave it up for a newer one. */
export async function rowsFor(text: string, find: Finder): Promise<SearchOption[] | null> {
  const ask = async (each: string): Promise<SearchResults> => {
    const results = await find.lookup(each);
    if (results === null) throw new Stopped();
    return results;
  };

  /** The districts meant that fit the other words typed, the one with most schools first. */
  const districtRows = async (directory: Directory, { ids, others }: Meant, most: number) => {
    const { names } = directory.meta.districts;
    const sizes = new Map(ids.map((id) => [directory.districtIndex(id), 0]));
    for (const each of directory.district) {
      const size = sizes.get(each);
      if (size !== undefined) sizes.set(each, size + 1);
    }
    const size = (id: string): number => sizes.get(directory.districtIndex(id)) ?? 0;
    const rows: SearchOption[] = [];
    for (const id of [...ids].sort((a, b) => size(b) - size(a))) {
      if (rows.length === most) break;
      const name = names[directory.districtIndex(id)];
      if (name === undefined) continue;
      // "SD U-46, IL" finds nothing: a name with SD in it reads as South Dakota's.
      for (const each of [`${name}, ${stateOfId(id) ?? ''}`, name]) {
        const results = await ask(each);
        const hit = results.schools.find((found) => found.id === id);
        if (hit === undefined) continue;
        const [row] = rowsOf({ ...results, schools: [hit], cities: [], zips: [] });
        if (row !== undefined && fits(others, id, name, row.name, row.sub)) rows.push(row);
        break;
      }
    }
    return rows;
  };

  const townRow = async (name: string, state: string, near?: Spot) => {
    const results = await ask(`${name}, ${state}`);
    const own = spelled(name);
    const away = (hit: SearchHit): number => (near === undefined ? 0 : miles(near, hit));
    const [hit] = results.cities
      .filter((each) => each.state === state && away(each) <= TOWN_MILES)
      .filter((each) => [each.name, townName(each.name, state)].some((it) => spelled(it) === own))
      .sort((a, b) => away(a) - away(b));
    return hit && rowsOf({ ...results, schools: [], cities: [hit], zips: [] })[0];
  };

  /** A ZIP code's town, by the addresses of the schools nearest it: its own, or the nearest one's. */
  const zipRow = async (directory: Directory, zip: SearchHit) => {
    const { ids } = directory.meta;
    const records = await Promise.all(
      nearest(directory, zip).map((school) => find.school(ids[school] ?? '').catch(() => null)),
    );
    const schools = records.filter((record) => record !== null && record.city !== null);
    const school =
      schools.find((each) => each?.zip === zip.name) ??
      schools.find((each) => each?.state === zip.state) ??
      schools[0];
    if (!school?.city) return undefined;
    const town = casedName(school.city).replace(/\s+/gu, ' ');
    return (
      (await townRow(town, school.state, zip)) ?? ownRow(`zip-${zip.name}`, town, school.state, zip)
    );
  };

  const topRows = async (plain: SearchResults): Promise<SearchOption[]> => {
    const zipTyped = /^\s*(\d{5})(?:-\d{4})?\s*$/u.exec(text)?.[1];
    const zip = plain.zips.find(({ name }) => name === zipTyped);
    if (zip !== undefined) {
      const directory = await find.directory();
      const row = directory === null ? undefined : await zipRow(directory, zip);
      return row === undefined ? [] : [row];
    }
    const typed = tokenize(text);
    const words = typed[0] === 'the' ? typed.slice(1) : typed;
    const borough = BOROUGHS.find(({ name }) => {
      const said = saysTown(words, name);
      return said !== null && (said.state ?? NEW_YORK) === NEW_YORK;
    });
    if (borough !== undefined) return [ownRow(borough.name, borough.name, NEW_YORK, borough)];
    const towns: SearchOption[] = [];
    for (const [name, state] of townsOf(words)) {
      const row = await townRow(name, state);
      if (row !== undefined) towns.push(row);
    }
    // "Denver" alone is the town. "Denver schools" is its district, as "West Ada" is, no town's name.
    const named = byName(words);
    if (named !== null && (named.schools || towns.length + plain.cities.length === 0)) {
      const directory = await find.directory();
      const meant = { ids: [named.id], others: [] };
      return [...(directory === null ? [] : await districtRows(directory, meant, 1)), ...towns];
    }
    if (towns.length > 0) return towns;
    const letters = byLetters(words);
    if (letters === null && !TYPED_NUMBER.test(words.join(' '))) return [];
    const directory = await find.directory();
    if (directory === null) return [];
    if (letters !== null) return districtRows(directory, letters, letters.ids.length);
    const number = byNumber(words, directory);
    return number === null ? [] : districtRows(directory, number, SHOWN);
  };

  try {
    const plain = await ask(text);
    const top = await topRows(plain);
    const same = ({ hit, name, sub }: SearchOption): string =>
      hit.kind === 'city' ? `${name}, ${sub}` : hit.id;
    const above = new Set(top.map(same));
    return [...top, ...rowsOf(plain).filter((row) => !above.has(same(row)))]
      .slice(0, LIST_ROWS)
      .map((row, i) => ({ ...row, id: `place-${String(i)}` }));
  } catch (error) {
    if (error instanceof Stopped) return null;
    throw error;
  }
}

/**
 * Asks for a text's rows until there are some, while `current` holds: a search whose index did not
 * load has none, and nothing on the page would say so. The waits are the map's own search's.
 */
export async function untilFound(
  ask: () => Promise<SearchOption[] | null>,
  current: () => boolean,
  onRows: (rows: SearchOption[] | null) => void,
): Promise<void> {
  let wait: number = RETRY_TIMES.wait;
  while (current()) {
    const rows = await ask();
    if (!current()) return;
    onRows(rows);
    if (rows !== null) return;
    await new Promise((resolve) => setTimeout(resolve, wait));
    wait = Math.min(wait * 2, RETRY_TIMES.longest);
  }
}
