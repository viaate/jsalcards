/**
 * A small made-up world for the tests of the API for other people's programs: a directory of
 * invented schools in the site's own files, written by the site's own code, the closings our
 * reader would publish for them, and a host for both that remembers what was asked of it.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { ADMIN_KEY, startApi, type Api } from './harness.ts';
import { signupOn } from './signup.ts';
import {
  PREDICTION_PARTS,
  districtBucket,
  openFolder,
  partOf,
  partPath,
  schoolBucket,
} from '../../web/src/data/open-address.ts';
import { OPEN_FORMAT, packDistrict, packSchools } from '../../web/src/data/open-format.ts';
import {
  FIND_FORMAT,
  bucketOf,
  findFolder,
  packFind,
  wordFile,
} from '../../web/src/search/find-format.ts';
import type { Listed } from '../../web/src/search/find-format.ts';
import { packStates, stateFolder } from '../../web/src/data/state-format.ts';
import type { StateFile } from '../../web/src/data/state-format.ts';
import type { DetailRow } from '../../web/src/data/details-format.ts';
import type { ClosingsFile, DayForecast, PredictionsFile } from '../../web/src/types/generated';

const SITE = 'https://snowlightmap.com';
const LIVE_ROOT = 'https://viaate.github.io/snowlight-live/v1/';
const LIVE = `${LIVE_ROOT}live/closings.json`;
const root = new URL('..', import.meta.url).pathname;

interface School {
  readonly id: string;
  /** As the directory spells it, and as the site shows it. */
  readonly name: string;
  readonly shown: string;
  readonly city: string;
  readonly state: string;
  readonly district: string | null;
  readonly grades: string;
}

const DISTRICTS: Readonly<Record<string, readonly [spelled: string, shown: string]>> = {
  '0699990': ['Sunny Valley Unified', 'Sunny Valley Unified'],
  '2199990': ['TWO ZONES COUNTY', 'Two Zones County'],
  '2699990': ['PINE HOLLOW AREA SCHOOLS', 'Pine Hollow Area Schools'],
  // One of its schools is over the line, in Wisconsin.
  '2699991': ['Two Rivers Schools', 'Two Rivers Schools'],
  '2699992': ['Upper Pine Hollow Schools', 'Upper Pine Hollow Schools'],
  '2699993': ['The Pine Hollow Lakes Schools', 'The Pine Hollow Lakes Schools'],
  '2699994': ['North Pine Hollow Schools', 'North Pine Hollow Schools'],
  '2699995': ['East Pine Hollow Schools', 'East Pine Hollow Schools'],
  '2699996': ['West Pine Hollow Schools', 'West Pine Hollow Schools'],
  '2699997': ['Quiet Lake Schools', 'Quiet Lake Schools'],
  // The Bureau of Indian Education's ids start with 59, which is no state.
  '5999990': ['Blue Mesa Community School', 'Blue Mesa Community School'],
};

/** A district's schools: how many, and the names of the first; the others are numbered. */
const SCHOOLS_OF: readonly [district: string, state: string, city: string, names: string[]][] = [
  ['0699990', 'CA', 'Sunny Valley', ['Sunny Valley Elementary', 'Sunny Valley High']],
  ['2199990', 'KY', 'Two Zones', ['Two Zones Elementary', 'Two Zones High']],
  [
    '2699990',
    'MI',
    'PINE HOLLOW',
    [
      'PINE HOLLOW ELEMENTARY',
      'PINE HOLLOW MIDDLE SCHOOL',
      'PINE HOLLOW HIGH SCHOOL',
      ...['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map((n) => `CREEKSIDE ${n} ELEMENTARY`),
    ],
  ],
  [
    '2699991',
    'MI',
    'Two Rivers',
    ['Two Rivers Elementary', 'Two Rivers West', 'Two Rivers Middle', 'Two Rivers High'],
  ],
  ['2699992', 'MI', 'Upper Pine', ['Upper Pine Elementary']],
  ['2699993', 'MI', 'Pine Lakes', ['The Pine Lakes School']],
  ['2699994', 'MI', 'North Pine', ['North Pine Elementary']],
  ['2699995', 'MI', 'East Pine', ['East Pine Elementary']],
  ['2699996', 'MI', 'West Pine', ['West Pine Elementary']],
  ['2699997', 'MI', 'Quiet Lake', ['Quiet Lake Elementary', 'Quiet Lake High']],
  ['5999990', 'AZ', 'Blue Mesa', ['Blue Mesa Community School']],
];

const title = (text: string): string =>
  /[a-z]/.test(text) ? text : text.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** Every school in the directory's order: public ones by id, then private ones. */
export const SCHOOLS: readonly School[] = [
  ...SCHOOLS_OF.flatMap(([district, state, city, names]) =>
    names.map((name, n) => ({
      id: `${district}${String(n + 1).padStart(5, '0')}`,
      name,
      shown: title(name),
      city: title(city),
      state: name === 'Two Rivers West' ? 'WI' : state,
      district,
      grades: /high/i.test(name) ? '9\u201312' : /middle/i.test(name) ? '6\u20138' : 'K\u20135',
    })),
  ),
  ...(
    [
      ['Z9999901', 'SAINT SOMEWHERE ACADEMY', 'Pine Hollow', 'MI'],
      ['Z9999902', 'Pine Hollow Montessori', 'Pine Hollow', 'MI'],
      ['Z9999903', 'Harbor Light Academy', 'Sunny Valley', 'CA'],
      ['Z9999904', 'Oak Glen School', 'Sunny Valley', 'CA'],
      ['Z9999905', 'The Oak Glen School - Quenby Campus', 'Quenby', 'MI'],
      ['Z9999906', 'Bellmoor Academy - North Campus', 'Quenby', 'MI'],
      ['Z9999907', 'Bellmoor Academy - South Campus', 'Quenby', 'MI'],
      ['Z9999908', 'Bellmoor Academy - East Campus', 'Quenby', 'MI'],
      ['Z9999909', 'Bellmoor Academy - West Campus', 'Quenby', 'MI'],
    ] as const
  ).map(([id, name, city, state]) => ({
    id,
    name,
    shown: title(name),
    city,
    state,
    district: null,
    grades: 'K\u20138',
  })),
];

export const STAMP = {
  generated_on: '2026-10-14',
  schools: SCHOOLS.length,
  districts: Object.keys(DISTRICTS).length,
};
export const positionOf = (id: string): number => {
  const at = SCHOOLS.findIndex((school) => school.id === id);
  if (at < 0) throw new Error(`no school ${id}`);
  return at;
};

// --- The site's files ---------------------------------------------------------------------------

/** The names a build gives the directory's files, each with a digest of its content. */
export const NAMES = {
  'schools/meta.json': 'schools/meta.0000000001.json',
  'schools/points.bin': 'schools/points.0000000002.bin',
  'schools/details/index.json': 'schools/details/index.0000000003.json',
};
export type Names = typeof NAMES;

/** The folder's name, worked out as the site's build does (web/tools/open-files.ts). */
function versionOf(names: Names): string {
  return createHash('sha256')
    .update([OPEN_FORMAT, ...Object.values(names)].join('\n'))
    .digest('hex')
    .slice(0, 10);
}

/** The finder's folder, as the build names it (web/tools/find-files.ts findVersion). */
const findVersionOf = (names: Names): string =>
  createHash('sha256')
    .update(['find', FIND_FORMAT, ...Object.values(names)].join('\n'))
    .digest('hex')
    .slice(0, 10);

/** The directory as the build hands it to the finder's files. */
function listedForFinder(): Listed[] {
  const none = { grades: null, low: null, high: null, district: null, districtName: null };
  const ids = Object.keys(DISTRICTS);
  return [
    ...SCHOOLS.map((school, position) => ({
      id: school.id,
      position,
      name: school.shown,
      city: school.city,
      state: school.state,
      grades: school.grades,
      low: school.grades.startsWith('K') ? 0 : Number(school.grades.split('\u2013')[0]),
      high: Number(school.grades.split('\u2013')[1]),
      district: school.district === null ? null : ids.indexOf(school.district),
      districtName: school.district === null ? null : DISTRICTS[school.district]![1],
      first: null,
      schools: null,
    })),
    ...ids.flatMap((id, position) => {
      const own = SCHOOLS.filter(({ district }) => district === id);
      const first = SCHOOLS.findIndex(({ district }) => district === id);
      return [...new Set(own.map(({ state }) => state))].map((state) => ({
        ...none,
        id,
        position,
        name: DISTRICTS[id]![1],
        city: null,
        state,
        first,
        schools: own.length,
      }));
    }),
  ];
}

function grouped<T, K>(list: readonly T[], keyOf: (each: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const each of list) {
    const key = keyOf(each);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [each]);
    else group.push(each);
  }
  return groups;
}

const place = (): readonly [number, number] => [-84_000_000, 44_000_000];
const rowOf = (school: School): DetailRow => [
  school.id,
  school.name,
  school.district === null ? 1 : 0,
  school.district === null ? null : Object.keys(DISTRICTS).indexOf(school.district),
  school.district,
  school.district === null ? null : DISTRICTS[school.district]![0],
  '1 MAIN ST',
  school.city.toUpperCase(),
  school.state,
  '49999',
  'Invented County',
  'KG',
  '05',
  210,
  null,
  [],
];

export type StateFiles = ReadonlyMap<string, StateFile>;
export const stateFiles = (directory = STAMP): StateFiles =>
  packStates(
    SCHOOLS.map((school, position) => ({
      position,
      id: school.id,
      name: school.shown,
      city: school.city,
      state: school.state,
      district:
        school.district === null
          ? null
          : { id: school.district, name: DISTRICTS[school.district]![1] },
    })),
    directory,
  );

/** Every file the site has for the API, by its address. */
function siteFiles(names: Names, directory: typeof STAMP): Map<string, Uint8Array | string> {
  const files = new Map<string, Uint8Array | string>();
  const data = `${SITE}/data/`;
  const version = versionOf(names);
  const put = (name: string, file: object): void => {
    files.set(data + openFolder(version) + name, gzipSync(JSON.stringify(file)));
  };
  const placed = SCHOOLS.map((school, position) => ({ position, row: rowOf(school), school }));
  for (const [bucket, rows] of grouped(placed, ({ school }) => schoolBucket(school.id)))
    put(`s${bucket}.bin`, packSchools(rows, directory, place));
  for (const [bucket, ids] of grouped(Object.keys(DISTRICTS), districtBucket)) {
    const packed = ids.map((id) => [
      id,
      packDistrict(
        id,
        Object.keys(DISTRICTS).indexOf(id),
        DISTRICTS[id]![0],
        placed.filter(({ school }) => school.district === id),
        place,
      ),
    ]);
    put(`d${bucket}.bin`, { v: OPEN_FORMAT, directory, d: Object.fromEntries(packed) });
  }
  for (const [name, text] of packFind(listedForFinder(), directory))
    files.set(`${data}${findFolder(findVersionOf(names))}${name}`, gzipSync(text));
  for (const [state, file] of stateFiles(directory))
    files.set(`${data}${stateFolder(version)}${state.toLowerCase()}.json`, JSON.stringify(file));
  files.set(
    `${data}files.json`,
    JSON.stringify({ schema_version: 1, directory, files: names, live: {} }),
  );
  // The site's own lists of names (web/src/pages/site-files.ts), by the first two letters.
  const listed = SCHOOLS.flatMap((school) => {
    const slug = school.shown.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const line = `${school.shown} | ${school.city} | ${school.grades} | ${school.district === null ? 'Private' : 'Public'} | ${SITE}/schools/${school.state.toLowerCase()}/${slug}-${school.id}/`;
    const plain = slug.replaceAll('-', '');
    const both = plain.startsWith('the') ? [plain, plain.slice(3)] : [plain];
    return both.map((name) => ({
      file: `${school.state.toLowerCase()}/names/${name.slice(0, 2)}`,
      line,
    }));
  });
  for (const [file, lines] of grouped(listed, (each) => each.file))
    files.set(
      `${SITE}/schools/${file}.txt`,
      [
        'Each line: name | city | grades | Public or Private | page',
        ...lines.map((l) => l.line),
        '',
      ].join('\n'),
    );
  // The id files' lines (site-files.ts idLine), which the search's old fields are cut from.
  for (const [key, members] of grouped(SCHOOLS, ({ id }) => id.slice(0, id.length === 12 ? 7 : 5)))
    files.set(
      `${SITE}/schools/ids/${key}.txt`,
      [
        `Schools whose NCES id starts with ${key}.`,
        ...members.map(
          ({ id, shown, city, state }) =>
            `${id} | ${shown} | ${city}, ${state} | Status line of ${shown} | Chance line of ${shown} | ${SITE}/`,
        ),
        '',
      ].join('\n'),
    );
  return files;
}

// --- The closings ------------------------------------------------------------------------------

export interface Row {
  readonly id: string;
  /** 0 closed, 1 delayed, 2 remote, 3 early dismissal. */
  readonly status: 0 | 1 | 2 | 3;
  readonly reason?: number | null;
  readonly announced?: number | null;
  readonly shift?: number | null;
  readonly clock?: number | null;
}

/** live/closings.json as the reader writes it, for rows in any order. */
export function closings(
  generatedAt: string,
  days: Readonly<Record<string, readonly Row[]>>,
  directory = STAMP,
  at: (id: string) => number = positionOf,
): ClosingsFile {
  return {
    schema_version: 1,
    generated_at: generatedAt,
    directory,
    days: Object.entries(days).map(([day, given]) => {
      const rows = [...given].sort((a, b) => at(a.id) - at(b.id));
      const shifted = rows.filter(({ status }) => status === 1 || status === 3);
      return {
        day,
        gaps: rows.map(({ id }, n) => at(id) - (n === 0 ? -1 : at(rows[n - 1]!.id)) - 1),
        statuses: rows.map(({ status }) => status),
        announced: rows.map(({ announced }) => announced ?? null),
        reasons: rows.map(({ reason }) => reason ?? null),
        shifts: shifted.map(({ shift }) => shift ?? null),
        clocks: shifted.map(({ clock }) => clock ?? null),
        // Two columns the API never tells: what our own team set, and the lists' small print.
        manual: rows.length > 0 ? [0] : [],
        details: rows.length > 0 ? [[0, [1]]] : [],
      };
    }),
  } as unknown as ClosingsFile;
}

// --- The forecast --------------------------------------------------------------------------------

/** A place's chances, one for each day of the forecast: [no school, delay], or null for a day off. */
export interface Outlook {
  readonly zone: string;
  readonly days: readonly (
    readonly [noSchool: number, delay: number, busesAt?: string] | null | undefined
  )[];
}

export const districtPosition = (id: string): number => Object.keys(DISTRICTS).indexOf(id);

/** predictions/latest.json as the pipeline writes it, for districts and private schools by id. */
export function forecast(
  generatedAt: string,
  days: readonly string[],
  places: Readonly<Record<string, Outlook>>,
  directory = STAMP,
): PredictionsFile {
  const dayOf = (chance: Outlook['days'][number]): DayForecast | undefined =>
    chance === undefined
      ? undefined
      : ((chance === null
          ? { state: 'no_threat' }
          : {
              state: 'forecast',
              p_no_school: chance[0],
              p_delay: chance[1],
              reasons: [0],
              ...(chance[2] === undefined ? {} : { buses_at: chance[2] }),
            }) as DayForecast);
  const of = (isPrivate: boolean) =>
    Object.entries(places).filter(([id]) => (id.length === 8) === isPrivate);
  const zones = [...new Set(of(true).map(([, { zone }]) => zone))];
  const outlooks: (DayForecast | undefined)[] = [];
  return {
    schema_version: 1,
    generated_at: generatedAt,
    directory,
    days,
    districts: of(false)
      .map(([id, { zone, days: chances }]) => ({
        district: districtPosition(id),
        time_zone: zone,
        days: chances.map(dayOf),
      }))
      .sort((a, b) => a.district - b.district),
    zones,
    schools: of(true)
      .map(([id, { zone, days: chances }]) => ({
        school: positionOf(id),
        zone: zones.indexOf(zone),
        days: chances.map((chance) => outlooks.push(dayOf(chance)) - 1),
      }))
      .sort((a, b) => a.school - b.school),
    outlooks,
  } as unknown as PredictionsFile;
}

/** One part of it, as the pipeline cuts it (pipeline/snowlight/predict/parts.py). */
export function partFile(file: PredictionsFile, part: number): object {
  const isIn = (id: string | undefined): boolean => id !== undefined && partOf(id) === part;
  return {
    ...file,
    part,
    parts: PREDICTION_PARTS,
    districts: file.districts.filter(({ district }) => isIn(Object.keys(DISTRICTS)[district])),
    schools: file.schools?.filter(({ school }) => isIn(SCHOOLS[school]?.id)),
    school_rows: [],
  };
}

// --- The host ----------------------------------------------------------------------------------

/** What the two hosts have, and every address that was asked of them. */
export class Host {
  /**
   * The closings: a file, a text as it is, or a status to answer with. Null: an empty reading made
   * 73 seconds before the last question.
   */
  closings: ClosingsFile | string | number | null = null;
  now = 0;
  /** The forecast its parts are cut from; null for a host that has none. */
  forecast: PredictionsFile | null = null;
  /** Answers an address its own way: a status, a text, or 'hang' for no answer at all. */
  readonly odd = new Map<string, number | string | 'hang'>();
  readonly asked: { url: string; etag: string | null; answered: number }[] = [];
  files = siteFiles(NAMES, STAMP);

  /** Puts up another build of the site, its files under other names. */
  rebuild(names: Names, directory = STAMP): void {
    this.files = siteFiles(names, directory);
  }

  /** The addresses asked since the last look. */
  look(): string[] {
    return this.asked.splice(0).map(({ url }) => url);
  }

  readonly answer = async (request: Request): Promise<Response> => {
    const etag = request.headers.get('If-None-Match');
    const response = await this.respond(request.url, etag);
    this.asked.push({ url: request.url, etag, answered: response.status });
    everAsked.add(request.url);
    return response;
  };

  private async respond(url: string, sent: string | null): Promise<Response> {
    const odd = this.odd.get(url);
    if (odd === 'hang') {
      await new Promise((done) => setTimeout(done, 12_000).unref());
      return new Response('too late');
    }
    if (typeof odd === 'number') return new Response('no', { status: odd });
    if (typeof odd === 'string') return new Response(odd);
    if (url === LIVE) {
      if (typeof this.closings === 'number') return new Response('no', { status: this.closings });
      const file =
        this.closings ??
        closings(new Date(this.now - 73_000).toISOString().replace(/\.\d+/, ''), {});
      const text = typeof file === 'string' ? file : JSON.stringify(file);
      const etag = `"${createHash('sha256').update(text).digest('hex').slice(0, 16)}"`;
      const headers = { ETag: etag, 'Content-Type': 'application/json' };
      return sent === etag
        ? new Response(null, { status: 304, headers })
        : new Response(text, { headers });
    }
    const part = /\/predictions\/parts\/(\d+)\.json$/.exec(url)?.[1];
    if (part !== undefined && url === LIVE_ROOT + partPath(Number(part)) && this.forecast !== null)
      return new Response(JSON.stringify(partFile(this.forecast, Number(part))));
    const file = this.files.get(url);
    return file === undefined
      ? new Response('no such file', { status: 404 })
      : new Response(file as Uint8Array<ArrayBuffer> | string);
  }
}

/** Every address any test's Worker asked for (the API may only ask our own two hosts). */
export const everAsked = new Set<string>();

/** Where the parts of the forecast are. */
export const PARTS = `${LIVE_ROOT}predictions/parts/`;
export const partAddress = (id: string): string => LIVE_ROOT + partPath(partOf(id));
export const SITE_LIST = `${SITE}/data/files.json`;
export const CLOSINGS = LIVE;
export const stateAddress = (state: string, names = NAMES): string =>
  `${SITE}/data/${stateFolder(versionOf(names))}${state.toLowerCase()}.json`;
/** The finder's file that has a word's lines. */
export const wordAddress = (word: string, names = NAMES): string =>
  `${SITE}/data/${findFolder(findVersionOf(names))}${wordFile(bucketOf(word))}`;
export const districtAddress = (id: string, names = NAMES): string =>
  `${SITE}/data/${openFolder(versionOf(names))}d${districtBucket(id)}.bin`;
export const schoolAddress = (id: string, names = NAMES): string =>
  `${SITE}/data/${openFolder(versionOf(names))}s${schoolBucket(id)}.bin`;

// --- The Worker with it -------------------------------------------------------------------------

export interface Asker {
  readonly key: string;
  readonly token: string;
  readonly userId: string;
}

export interface World {
  readonly api: Api;
  readonly host: Host;
  /** Asks the API something at `at`. */
  ask(
    question: string,
    options: {
      key?: string | null;
      at: number | string;
      ip?: string;
      origin?: string | null;
      method?: string;
    },
  ): Promise<{ status: number; body: any; headers: Headers; rows: number[]; waited: number }>;
  /** One of the site's own calls (keys, the admin's view) at `at`. */
  own(
    method: string,
    path: string,
    options: { token?: string; at: number | string; body?: unknown; origin?: string | null },
  ): Promise<{ status: number; body: any; headers: Headers; rows: number[] }>;
  /** A new account with a key of its own. */
  asker(at: number | string): Promise<Asker>;
  /** The admin's own account, signed in, with a key it made like anybody. */
  owner(at: number | string): Promise<Asker>;
}

/** The admin's login as it is deployed. */
const ADMIN_LOGIN = /^ADMIN_USERNAME = "(\w+)"$/m.exec(
  readFileSync(`${root}wrangler.toml`, 'utf8'),
)![1]!;

export const ms = (at: number | string): number => (typeof at === 'string' ? Date.parse(at) : at);

export async function startWorld(
  bindings: Record<string, string> = {},
  clock = true,
): Promise<World> {
  const host = new Host();
  const api = await startApi(
    { OPEN_API: 'on', ...bindings },
    { clock, outbound: host.answer as never },
  );
  const rowsOf = (headers: Headers): number[] =>
    (headers.get('X-Test-Rows') ?? '').split(',').map(Number);
  let made = 0;
  const keyFor = async (token: string, at: number | string): Promise<string> => {
    const body = { name: 'My board', terms: 1 };
    const r = await world.own('POST', '/open/v1/keys', { token, at, body });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.key as string;
  };
  const world: World = {
    api,
    host,
    async ask(question, { key = null, at, ip, origin = null, method = 'GET' }) {
      host.now = ms(at);
      const r = await api.call(method, `/open/v1/${question}`, {
        origin,
        ...(ip === undefined ? {} : { ip }),
        ...(key === null ? {} : { token: key }),
        headers: { 'X-Test-Now': String(ms(at)) },
      });
      return {
        ...r,
        rows: rowsOf(r.headers),
        waited: Number(r.headers.get('X-Test-Waited') ?? 0),
      };
    },
    async own(method, path, { at, ...options }) {
      const r = await api.call(method, path, {
        ...options,
        headers: { 'X-Test-Now': String(ms(at)) },
      });
      return { ...r, rows: rowsOf(r.headers) };
    },
    async asker(at) {
      const { token, id } = await signupOn(api, 'asker', (made += 1), ms(at));
      return { key: await keyFor(token, at), token, userId: id };
    },
    async owner(at) {
      const r = await world.own('POST', '/v1/login', {
        at,
        body: { login: ADMIN_LOGIN, key: ADMIN_KEY },
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const token = r.body.token as string;
      return { key: await keyFor(token, at), token, userId: r.body.user.id as string };
    },
  };
  return world;
}

/** Runs one of the Worker's own modules here, for a test of a function in it. */
export async function moduleOf<T>(file: string): Promise<T> {
  const { outputFiles } = await build({
    entryPoints: [`${root}src/${file}`],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    platform: 'neutral',
    write: false,
  });
  const code = Buffer.from(outputFiles[0]!.contents).toString('base64');
  return (await import(`data:text/javascript;base64,${code}`)) as T;
}
