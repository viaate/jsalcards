/**
 * Where the answers come from (docs/open-api.md, For us): live/closings.json on our live host, one
 * small file of names from the site, and for a chance the place's part of the forecast, each made for
 * this or for the site's own links. Never a station's, a district's or a state's page: however fresh
 * a caller asks for, our reader keeps its own pace.
 *
 * What was read is kept in this running copy of the Worker for the next caller: plain values only,
 * never a promise or a response, which belong to the request that made them. Every limit holds
 * without it.
 */

import { parsePredictions } from '../../../web/src/data/map-day.ts';
import {
  districtBucket,
  openFolder,
  partOf,
  partPath,
  schoolBucket,
} from '../../../web/src/data/open-address.ts';
import { OPEN_FORMAT } from '../../../web/src/data/open-format.ts';
import type { DistrictsFile, OpenStamp, SchoolsFile } from '../../../web/src/data/open-format.ts';
import {
  FIND_FORMAT,
  FIND_HEAD,
  findFolder,
  stampOfFind,
} from '../../../web/src/search/find-format.ts';
import { STATE_FORMAT, stateFolder } from '../../../web/src/data/state-format.ts';
import type { StateFile } from '../../../web/src/data/state-format.ts';
import type { ClosingsFile, PredictionsFile } from '../../../web/src/types/generated';
import { casedName, displayName } from '../../../web/src/text/names.ts';
import { find, type Finding } from '../finder';
import { sha256 } from '../util';
import { isRecord } from '../validate';
import { SITE, TOO_OLD, Unreadable, placesOf, readAtOf } from './answer';
import type { DistrictPlace, SchoolPlace, StatePlaces } from './answer';
import { OpenError } from './errors';
import { ONE_BYTES, STATE_BYTES } from './plans';
import { stateOf } from './zones';

const DATA = `${SITE}/data/`;
/** The live host, as the site reads it (.github/workflows/preview.yml VITE_SNOWLIGHT_LIVE_ROOT). */
export const LIVE = 'https://viaate.github.io/snowlight-live/v1/';
export const CLOSINGS = `${LIVE}live/closings.json`;

const MINUTE = 60_000;
/** The longest one file may take, and all of one answer's together. */
const FILE_MS = 4_000;
const ALL_MS = 8_000;
/** How long the site's list of its files is believed, and a copy of the closings. */
const SITE_MS = 5 * MINUTE;
const CLOSINGS_MS = MINUTE;
/** How many files of names are kept: a state's is up to 220 KB, one school's or district's 60. */
const KEEP_STATES = 8;
const KEEP_SMALL = 32;
/** How many files of words the finder keeps: 5 KB each, the commonest words' up to 300. */
const KEEP_WORDS = 32;
/**
 * The most files one search asks for, both tries together where the first folder was gone: a request
 * may ask for 50 in all. One try asks for FILES_MOST at most (src/finder.ts).
 */
const WORD_FILES = 31;
/** How many parts of the forecast are kept, for a minute: each is 40 to 90 KB. */
const KEEP_PARTS = 8;

/** One answer's reading: the time it was asked at, and how long it may still take. */
export class Reader {
  private readonly ends = Date.now() + ALL_MS;
  constructor(readonly now: number) {}

  async get(url: string, headers: Record<string, string> = {}): Promise<Response> {
    const left = Math.min(FILE_MS, this.ends - Date.now());
    if (left <= 0) throw new Unreadable('out of time');
    return fetch(url, {
      cache: 'no-store',
      headers,
      signal: AbortSignal.timeout(left),
    });
  }
}

// --- What is kept between requests ---------------------------------------------------------

interface Site {
  readonly at: number;
  /** The folders of the open files, and of the finder's. */
  readonly version: string;
  readonly find: string;
  readonly directory: OpenStamp;
}
interface Closings {
  readonly etag: string | null;
  at: number;
  readonly bytes: number;
  /** The text until somebody needs it parsed, then the file. */
  text: string | null;
  file: ClosingsFile | null;
}

let site: Site | null = null;
let closings: Closings | null = null;
const states = new Map<string, StatePlaces>();
const small = new Map<string, SchoolsFile | DistrictsFile>();
const words = new Map<string, string>();
const parts = new Map<number, { readonly at: number; readonly file: PredictionsFile }>();

/** What a map keeps, the least lately used dropped first. */
function remember<K, T>(map: Map<K, T>, most: number, key: K, value: T): T {
  map.delete(key);
  map.set(key, value);
  if (map.size > most) map.delete(map.keys().next().value!);
  return value;
}

const young = (at: number, most: number, now: number): boolean => at <= now && now - at < most;

// --- The site's files -----------------------------------------------------------------------

function stampOf(value: unknown): OpenStamp {
  if (
    !isRecord(value) ||
    typeof value.generated_on !== 'string' ||
    typeof value.schools !== 'number' ||
    typeof value.districts !== 'number'
  )
    throw new Unreadable('no directory named');
  return value as unknown as OpenStamp;
}

const sameStamp = (a: OpenStamp, b: OpenStamp): boolean =>
  a.generated_on === b.generated_on && a.schools === b.schools && a.districts === b.districts;

/**
 * Which directory the site has now, and the folder its small files are in: the name is made from
 * the directory's own files' names, as the build makes it (web/tools/open-files.ts openVersion).
 */
async function readSite(reader: Reader, again: boolean): Promise<Site> {
  if (!again && site !== null && young(site.at, SITE_MS, reader.now)) return site;
  const response = await reader.get(`${DATA}files.json`);
  if (!response.ok) throw new Unreadable('files.json');
  const list: unknown = await response.json();
  const files = isRecord(list) && isRecord(list.files) ? list.files : {};
  const names = ['schools/meta.json', 'schools/points.bin', 'schools/details/index.json'].map(
    (name) => files[name],
  );
  if (!isRecord(list) || names.some((name) => typeof name !== 'string'))
    throw new Unreadable('files.json');
  // The finder's are named the same way (web/tools/find-files.ts findVersion).
  const [version, find] = await Promise.all(
    [[OPEN_FORMAT], ['find', FIND_FORMAT]].map(async (form) => {
      const digest = await sha256([...form, ...names].join('\n'));
      return [...digest.subarray(0, 5)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    }),
  );
  site = {
    at: reader.now,
    version: version!,
    find: find!,
    directory: stampOf(list.directory),
  };
  return site;
}

/** A file of the site's under its version, or null where the site has none (404). */
type Load<T> = (reader: Reader, version: string) => Promise<T | null>;

function inflated(response: Response): Response {
  if (response.body === null) throw new Unreadable('an empty file');
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip')));
}

const unpacked = (response: Response): Promise<unknown> => inflated(response).json();

function loadSmall<T extends SchoolsFile | DistrictsFile>(name: string): Load<T> {
  return async (reader, version) => {
    const path = `${openFolder(version)}${name}`;
    const known = small.get(path);
    if (known !== undefined) return remember(small, KEEP_SMALL, path, known) as T;
    const response = await reader.get(DATA + path);
    if (response.status === 404) return null;
    if (!response.ok) throw new Unreadable('a file of names');
    const file = await unpacked(response);
    if (!isRecord(file) || file.v !== OPEN_FORMAT) throw new Unreadable('a file of names');
    stampOf(file.directory);
    return remember(small, KEEP_SMALL, path, file as unknown as T) as T;
  };
}

function loadState(state: string): Load<StatePlaces> {
  return async (reader, version) => {
    const path = `${stateFolder(version)}${state.toLowerCase()}.json`;
    const known = states.get(path);
    if (known !== undefined) return remember(states, KEEP_STATES, path, known);
    const response = await reader.get(DATA + path);
    if (response.status === 404) return null;
    if (!response.ok) throw new Unreadable('a state file');
    const file: unknown = await response.json();
    if (!isRecord(file) || file.v !== STATE_FORMAT) throw new Unreadable('a state file');
    stampOf(file.directory);
    return remember(states, KEEP_STATES, path, placesOf(file as unknown as StateFile));
  };
}

interface Named<T> {
  /** Null: the site has no such file, so nobody of that name. */
  readonly file: T | null;
  readonly directory: OpenStamp;
}

/** A file of names from the site as it is now: a 404 can mean that it was just put up anew. */
async function named<T extends { readonly directory: OpenStamp } | StatePlaces>(
  reader: Reader,
  load: Load<T>,
  again: boolean,
): Promise<Named<T>> {
  let from = await readSite(reader, again);
  let file = await load(reader, from.version);
  if (file === null && !again) {
    from = await readSite(reader, true);
    file = await load(reader, from.version);
  }
  if (file === null) return { file, directory: from.directory };
  return { file, directory: 'directory' in file ? file.directory : file.file.directory };
}

// --- The closings --------------------------------------------------------------------------

/** The closings, asked of the live host again when `fresh`, or when the copy is a minute old. */
async function readClosings(reader: Reader, fresh: boolean): Promise<Closings> {
  const known = closings;
  if (!fresh && known !== null && young(known.at, CLOSINGS_MS, reader.now)) return known;
  const response = await reader.get(
    CLOSINGS,
    known?.etag == null ? {} : { 'If-None-Match': known.etag },
  );
  const etag = response.headers.get('ETag');
  if (
    known !== null &&
    (response.status === 304 || (response.ok && etag !== null && etag === known.etag))
  ) {
    await response.body?.cancel();
    // Another request may have read a newer file while this one waited: it stays.
    known.at = reader.now;
    return known;
  }
  if (response.status !== 200) throw new Unreadable('closings.json');
  const bytes = await response.arrayBuffer();
  closings = {
    etag,
    at: reader.now,
    bytes: bytes.byteLength,
    // Too large for any question: its length is all that is kept.
    text: bytes.byteLength > ONE_BYTES ? null : new TextDecoder().decode(bytes),
    file: null,
  };
  return closings;
}

/** The file's own form, as far as an answer leans on it: anything else is not read at all. */
function checked(value: unknown): ClosingsFile {
  const bad = new Unreadable('closings.json');
  if (!isRecord(value) || value.schema_version !== 1 || !Array.isArray(value.days)) throw bad;
  stampOf(value.directory);
  if (typeof value.generated_at !== 'string') throw bad;
  for (const day of value.days as unknown[]) {
    if (!isRecord(day) || typeof day.day !== 'string') throw bad;
    const { gaps, statuses, announced, reasons, shifts, clocks } = day;
    const rows = [gaps, statuses, announced, reasons];
    if (![...rows, shifts, clocks].every(Array.isArray)) throw bad;
    if (rows.some((column) => (column as unknown[]).length !== (gaps as unknown[]).length))
      throw bad;
    if ((shifts as unknown[]).length !== (clocks as unknown[]).length) throw bad;
  }
  return value as unknown as ClosingsFile;
}

/** The parsed closings, if they are small enough for this question and new enough to be told. */
function usable(held: Closings, whole: 'state' | 'one', now: number): ClosingsFile {
  if (held.bytes > (whole === 'state' ? STATE_BYTES : ONE_BYTES))
    throw new OpenError(
      'too_many_today',
      whole === 'state' && held.bytes <= ONE_BYTES
        ? "So many schools are closed that we can't list a whole state at once. Ask by district or by school."
        : `Too many schools are closed for this to work right now. The map shows them: ${SITE}`,
      now + 15 * MINUTE,
    );
  if (held.file === null) {
    held.file = checked(JSON.parse(held.text ?? ''));
    held.text = null;
  }
  if (now - readAtOf(held.file) > TOO_OLD)
    throw new OpenError(
      'no_fresh_data',
      'Our last reading is too old to trust. Try again later.',
      now + 10 * MINUTE,
    );
  return held.file;
}

const updating = (now: number): OpenError =>
  new OpenError(
    'updating',
    'We are changing our list of schools. Try again in 10 minutes.',
    now + 10 * MINUTE,
  );

/**
 * The names and the closings, both of one directory: a row of the closings is a place in the
 * directory and nothing else, so with names of another one it would be another school's.
 */
async function matched<T extends { readonly directory: OpenStamp } | StatePlaces>(
  reader: Reader,
  load: Load<T>,
  whole: 'state' | 'one',
  fresh: boolean,
): Promise<{ names: T | null; file: ClosingsFile }> {
  for (const again of [false, true]) {
    const [names, held] = await Promise.all([
      named(reader, load, again),
      readClosings(reader, fresh || again),
    ]);
    const file = usable(held, whole, reader.now);
    if (sameStamp(names.directory, file.directory)) return { names: names.file, file };
  }
  throw updating(reader.now);
}

// --- What a question needs -------------------------------------------------------------------

/** A school by its id, with the closings; null when the directory has no such school. */
export async function readSchool(reader: Reader, id: string, fresh: boolean) {
  const load = loadSmall<SchoolsFile>(`s${schoolBucket(id)}.bin`);
  const { names, file } = await matched(reader, load, 'one', fresh);
  return { school: names === null ? null : schoolOf(names, id), file };
}

function schoolOf(file: SchoolsFile, id: string): SchoolPlace | null {
  // A row for each of the file's own schools; the ones after them are only named as neighbors.
  const n = file.t.findIndex((each) => each[1] === id);
  const own = file.t[n];
  const row = file.r[n];
  if (own === undefined || row === undefined) return null;
  const [position, , written] = own;
  const [, districtId, , city, state] = row;
  const district = districtId === null ? undefined : file.d[districtId];
  if (districtId !== null && district === undefined) throw new Unreadable('no such district');
  return {
    id,
    position,
    name: displayName(written, { state: stateOf(id) }),
    city: city === null ? null : casedName(city),
    state,
    district:
      districtId === null
        ? null
        : { id: districtId, name: displayName(district![1], districtHint(districtId)) },
    districtPosition: district?.[0] ?? null,
  };
}

const districtHint = (id: string) => ({ state: stateOf(id), district: true });

/** A district by its id, with the closings; null when the directory has no such district. */
export async function readDistrict(reader: Reader, id: string, fresh: boolean) {
  const load = loadSmall<DistrictsFile>(`d${districtBucket(id)}.bin`);
  const { names, file } = await matched(reader, load, 'one', fresh);
  const found = names?.d[id];
  if (found === undefined) return { district: null, file };
  const hint = { state: stateOf(id) };
  const district: DistrictPlace = {
    id,
    name: displayName(found.name, districtHint(id)),
    state: stateOf(id),
    position: found.index,
    first: found.first,
    ids: found.ids.map((rest) => id + rest),
    nameOf: (n) => displayName(found.names[n] ?? '', hint),
  };
  return { district, file };
}

/**
 * The part of the forecast that a school's or a district's chance is in. A part the pipeline took
 * back reads as none (docs/predict.md, The parts), and the whole file is too large for a request.
 */
async function readPart(reader: Reader, id: string): Promise<PredictionsFile> {
  const part = partOf(id);
  const known = parts.get(part);
  if (known !== undefined && young(known.at, MINUTE, reader.now)) return known.file;
  const response = await reader.get(LIVE + partPath(part));
  if (!response.ok) throw new Unreadable('a part of the forecast');
  const value: unknown = await response.json();
  const file = parsePredictions(value);
  if (file === null || (value as { part?: unknown }).part !== part)
    throw new Unreadable('a part of the forecast');
  return remember(parts, KEEP_PARTS, part, { at: reader.now, file }).file;
}

/** What `read` gives of a place, with its part of the forecast, all of one directory. */
export async function withChances<T extends { readonly file: ClosingsFile }>(
  reader: Reader,
  id: string,
  read: (reader: Reader, id: string, fresh: boolean) => Promise<T>,
): Promise<T & { chances: PredictionsFile }> {
  const [found, chances] = await Promise.all([read(reader, id, false), readPart(reader, id)]);
  if (!sameStamp(found.file.directory, chances.directory)) throw updating(reader.now);
  return { ...found, chances };
}

/** A state's places, with the closings. */
export async function readState(reader: Reader, state: string, fresh: boolean) {
  const { names, file } = await matched(reader, loadState(state), 'state', fresh);
  if (names === null) throw new Unreadable('no state file');
  return { places: names, file };
}

/** What a text names, and the directory its positions are of. */
export interface Placed {
  readonly finding: Finding;
  readonly directory: OpenStamp;
}

/** The schools and districts a text names (src/finder.ts), from the site as it is now. */
export async function readPlaces(
  reader: Reader,
  text: string,
  state: string | null,
  again = false,
  /** How many files the first try asked for. */
  before = 0,
): Promise<Placed> {
  const from = await readSite(reader, again);
  let asked = 0;
  let had = 0;
  const finding = await find(text, state, async (name) => {
    const path = `${findFolder(from.find)}${name}`;
    const known = words.get(path);
    // One that is kept is no sign that its folder is still there.
    if (known !== undefined) return remember(words, KEEP_WORDS, path, known);
    // "None is called so" would not be known.
    if (before + asked >= WORD_FILES) throw new Unreadable('too many files of words');
    asked++;
    const response = await reader.get(DATA + path);
    // No name has a word of this file.
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok) throw new Unreadable('a file of words');
    const file = await inflated(response).text();
    if (name.startsWith('w') && stampOfFind(file) === null) throw new Unreadable('a file of words');
    had++;
    return remember(words, KEEP_WORDS, path, file);
  });
  // Not one of them is there: no name has such words, or the site was put up anew, or has none yet.
  if (asked > 0 && had === 0) {
    const head = await reader.get(`${DATA}${findFolder(from.find)}${FIND_HEAD}`);
    await head.body?.cancel();
    if (head.status !== 200) {
      if (!again) return readPlaces(reader, text, state, true, asked);
      throw new Unreadable('no files of words');
    }
  }
  return { finding, directory: from.directory };
}

/** The closings of `directory`, for the schools a search found. */
export async function closingsOf(reader: Reader, directory: OpenStamp): Promise<ClosingsFile> {
  for (const again of [false, true]) {
    const file = usable(await readClosings(reader, again), 'one', reader.now);
    if (sameStamp(directory, file.directory)) return file;
  }
  throw updating(reader.now);
}

/** The part of the forecast `id` is in, of `directory`. */
export async function chancesOf(
  reader: Reader,
  directory: OpenStamp,
  id: string,
): Promise<PredictionsFile> {
  const file = await readPart(reader, id);
  if (!sameStamp(directory, file.directory)) throw updating(reader.now);
  return file;
}
