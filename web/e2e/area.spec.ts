/**
 * The schools around a ZIP code: the area panel a ZIP code opens, picked in
 * search, typed and entered, or linked.
 *
 * Two builds with data staged in temporary folders, as app.spec.ts makes its
 * own. Both hold twelve schools as the pipeline's directory has them (their
 * ids, names, places, districts and students; one private school made up), the
 * schools around 64130 and 64112 as scripts/stage-data.mjs stages them
 * (src/data/areas-format.ts), and those two ZIP codes copied from the places
 * build's records for search. Their closings file is SYNTHETIC, and so is the
 * predictions file the first build ships: no real closings or forecasts exist
 * in September, so the statuses and chances are made up for this test and live
 * only in the temporary folders while it runs. The second build ships no
 * predictions, as the site does today.
 *
 * The wordmark's way back to the opening view is tested here too: this build
 * has a school's panel, a ZIP code's area and search to go back from.
 *
 * So is a district's panel, which a link to a district or a district picked in
 * search opens (the same directory, closings and predictions; one district's
 * search record added to the two ZIP codes').
 *
 * Runs once, under the desktop project; tests set their own viewports. The
 * calendar is fixed alone (as app.spec.ts fixDate does): a faked clock would
 * stretch the map's flights by the frames it draws.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { devices, expect } from '@playwright/test';
import type { Browser, BrowserContextOptions, Page } from '@playwright/test';
import { build, preview } from 'vite';
import type { PreviewServer } from 'vite';

import { copy } from '../src/copy';
import { answerCopy } from '../src/copy-answer';
import { chanceFormat } from '../src/copy-chance';
import { pagesFormat } from '../src/copy-pages';
import { test } from './streets';
import { fontsReady } from './waits';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const GPU_DRIVER_NOISE =
  /GL Driver Message|GPU stall due to ReadPixels|Automatic fallback to software WebGL/;
const BLOCKED_WORKER = 'Service Worker registration blocked by Playwright';
/** How long the map's first flight into streets may take under software WebGL (app.spec.ts). */
const FIRST_FLIGHT_MS = 90_000;

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'Sets its own viewports; runs once.');
});

// The two builds are made once in each worker that runs these tests. Each test opens its own
// context and only reads them, so the tests are dealt out to every worker (app.spec.ts does the
// same).
test.describe.configure({ timeout: 180_000, mode: 'parallel' });

const DESKTOP: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
const PHONE: BrowserContextOptions = devices['Pixel 7'];

/**
 * SYNTHETIC: Monday Jan 12, 2026, 4:45 AM in Kansas City, the morning of a made-up storm, before
 * the day is under way at 7:30 AM (its chance is then spent).
 */
const NOW = new Date('2026-01-12T10:45:00Z');
const TODAY = '2026-01-12';

/** The directory's districts, in its order (by id). */
const DISTRICTS = [
  ['2011640', 'Shawnee Mission Pub Sch'],
  ['2900014', 'HOGAN PREPARATORY ACADEMY'],
  ['2900016', 'GENESIS SCHOOL INC.'],
  ['2900024', 'BROOKSIDE CHARTER SCH.'],
  ['2900025', 'ALLEN VILLAGE'],
  ['2916400', 'KANSAS CITY 33'],
] as const;

interface School {
  readonly id: string;
  readonly name: string;
  /** Kind flags: 0x01 private, 0x02 charter. */
  readonly kind: number;
  readonly district: number | null;
  readonly street: string;
  readonly city: string;
  readonly state: string;
  readonly zip: string;
  readonly county: string;
  readonly grades: readonly [string, string];
  readonly students: number;
  readonly phone: string;
  readonly lon: number;
  readonly lat: number;
}

/**
 * Twelve schools as the pipeline's directory has them (but for one made-up private school), in
 * its order: public by id, then private.
 */
const SCHOOLS: readonly School[] = [
  {
    id: '201164001563',
    name: 'Westwood View Elem',
    kind: 0,
    district: 0,
    street: '4935 Belinder Ave',
    city: 'Westwood',
    state: 'KS',
    zip: '66205',
    county: 'Johnson County',
    grades: ['PK', '06'],
    students: 321,
    phone: '9139935800',
    lon: -94.615622,
    lat: 39.038229,
  },
  {
    id: '290001403222',
    name: 'HOGAN PREPARATORY ACADEMY ELEM',
    kind: 2,
    district: 1,
    street: '2803 E 51ST ST',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64130',
    county: 'Jackson County',
    grades: ['PK', '06'],
    students: 391,
    phone: '8164445010',
    lon: -94.552097,
    lat: 39.033134,
  },
  {
    id: '290001602746',
    name: 'GENESIS SCHOOL INC.',
    kind: 2,
    district: 2,
    street: '3800 E 44TH ST',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64130',
    county: 'Jackson County',
    grades: ['PK', '08'],
    students: 180,
    phone: '8169210775',
    lon: -94.539573,
    lat: 39.046492,
  },
  {
    id: '290002402838',
    name: 'BROOKSIDE CHARTER ELEMENTARY',
    kind: 2,
    district: 3,
    street: '1815 EAST 63RD STREET',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64130',
    county: 'Jackson County',
    grades: ['PK', '05'],
    students: 575,
    phone: '8165312192',
    lon: -94.563663,
    lat: 39.012349,
  },
  {
    id: '290002403184',
    name: 'BROOKSIDE CHARTER MIDDLE SCHL',
    kind: 2,
    district: 3,
    street: '1815 EAST 63RD STREET',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64130',
    county: 'Jackson County',
    grades: ['06', '08'],
    students: 225,
    phone: '8165312192',
    lon: -94.563663,
    lat: 39.012349,
  },
  {
    id: '290002502748',
    name: 'ALLEN VILLAGE ELEMENTARY ACADE',
    kind: 2,
    district: 4,
    street: '706 W 42ND ST',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64111',
    county: 'Jackson County',
    grades: ['03', '05'],
    students: 87,
    phone: '8169310177',
    lon: -94.594845,
    lat: 39.052917,
  },
  {
    id: '290002503233',
    name: 'ALLEN VILLAGE HIGH SCHOOL',
    kind: 2,
    district: 4,
    street: '706 WEST 42ND STREET',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64111',
    county: 'Jackson County',
    grades: ['09', '12'],
    students: 130,
    phone: '8169310177',
    lon: -94.592616,
    lat: 39.051364,
  },
  {
    id: '291640000818',
    name: 'CARVER DUAL LANGUAGE SCHOOL',
    kind: 0,
    district: 5,
    street: '4600 ELMWOOD AVE',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64130',
    county: 'Jackson County',
    grades: ['PK', '06'],
    students: 468,
    phone: '8164184925',
    lon: -94.532128,
    lat: 39.042024,
  },
  {
    id: '291640000826',
    name: 'GEORGE MELCHER ELEMENTARY',
    kind: 0,
    district: 5,
    street: '3958 CHELSEA',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64130',
    county: 'Jackson County',
    grades: ['PK', '06'],
    students: 341,
    phone: '8164186735',
    lon: -94.52821,
    lat: 39.053673,
  },
  {
    id: '00753531',
    name: "ST TERESA'S ACADEMY",
    kind: 1,
    district: null,
    street: '5600 MAIN ST',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64113',
    county: 'Jackson County',
    grades: ['09', '12'],
    students: 570,
    phone: '8165010011',
    lon: -94.588971,
    lat: 39.02586,
  },
  {
    id: '00753542',
    name: 'VISITATION CATHOLIC SCHOOL',
    kind: 1,
    district: null,
    street: '5134 BALTIMORE AVE',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64112',
    county: 'Jackson County',
    grades: ['KG', '08'],
    students: 447,
    phone: '8165316200',
    lon: -94.588871,
    lat: 39.03368,
  },
  {
    id: 'A1900000',
    name: 'THE WRENWOOD HILL SCHOOL - FOXMERE CAMPUS',
    kind: 1,
    district: null,
    street: '100 W 1ST ST',
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64112',
    county: 'Jackson County',
    grades: ['PK', '12'],
    students: 1180,
    phone: '8165550142',
    lon: -94.580311,
    lat: 39.033929,
  },
];
const at = (id: string): number => SCHOOLS.findIndex((school) => school.id === id);

/** The two ZIP codes as the places build writes them (pipeline/out/site-data/search/zips.jsonl). */
const ZIP_RECORDS = [
  '{"districts":[{"leaid":"2916400","name":"Kansas City 33 School District","share":1.0}],"lat":39.036004,"lon":-94.59525,"states":["MO"],"zcta":"64112"}',
  '{"districts":[{"leaid":"2916400","name":"Kansas City 33 School District","share":1.0}],"lat":39.034782,"lon":-94.542049,"states":["MO"],"zcta":"64130"}',
];

/**
 * Brookside Charter's search record, as the places build writes a district's
 * (src/search/types.ts): its name as the panel shows it, where its schools are.
 */
const DISTRICT_RECORD = JSON.stringify({
  kind: 'district',
  id: '2900024',
  name: 'Brookside Charter School',
  sub: 'Kansas City, MO',
  state: 'MO',
  lat: 39.012349,
  lon: -94.563663,
  weight: 800,
});

/** Each ZIP code's own schools and the others taken in, nearest first, metres as staged. */
const AREAS = {
  '64112': {
    lon: -94.59525,
    lat: 39.036004,
    own: [
      ['A1900000', 194],
      ['00753542', 609],
    ],
    near: [
      ['00753531', 1252],
      ['290002503233', 1723],
      ['201164001563', 1777],
      ['290002502748', 1881],
    ],
  },
  '64130': {
    lon: -94.542049,
    lat: 39.034782,
    own: [
      ['290001403222', 887],
      ['291640000818', 1176],
      ['290001602746', 1320],
      ['291640000826', 2417],
      ['290002402838', 3116],
      ['290002403184', 3116],
    ],
    near: [],
  },
} as const;

const STAMP = { generated_on: '2026-09-25', schools: SCHOOLS.length, districts: DISTRICTS.length };

/** SYNTHETIC: today's statuses. Kansas City 33's two schools and Wrenwood Hill closed, Westwood View remote. */
const POSTED: readonly (readonly [id: string, status: number])[] = [
  ['201164001563', 2],
  ['291640000818', 0],
  ['291640000826', 0],
  ['A1900000', 0],
];

/** SYNTHETIC: each district's chance of no school today; Genesis has no threat. */
const CHANCES: Readonly<Record<string, number | null>> = {
  '2011640': 0.35,
  '2900014': 0.55,
  '2900016': null,
  '2900024': 0.4,
  '2900025': 0.7,
  '2916400': 0.64,
};

function meta(): string {
  return JSON.stringify({
    schema_version: 1,
    generated_on: STAMP.generated_on,
    count: SCHOOLS.length,
    ids: SCHOOLS.map((school) => school.id),
    names: SCHOOLS.map((school) => school.name),
    districts: { ids: DISTRICTS.map(([id]) => id), names: DISTRICTS.map(([, name]) => name) },
    school_years: { public: '2024-2025', private: '2023-2024' },
  });
}

function points(): Buffer {
  const bytes = Buffer.alloc(16 + 13 * SCHOOLS.length);
  bytes.write('SLPT', 0, 'latin1');
  bytes.writeUInt16LE(1, 4);
  bytes.writeUInt16LE(13, 6);
  bytes.writeUInt32LE(SCHOOLS.length, 8);
  bytes.writeUInt32LE(DISTRICTS.length, 12);
  SCHOOLS.forEach((school, i) => {
    const offset = 16 + 13 * i;
    bytes.writeInt32LE(Math.round(school.lon * 1e6), offset);
    bytes.writeInt32LE(Math.round(school.lat * 1e6), offset + 4);
    bytes.writeUInt32LE(school.district ?? 0xffffffff, offset + 8);
    bytes.writeUInt8(school.kind, offset + 12);
  });
  return bytes;
}

/** The detail files (src/data/details-format.ts): one shard and its index. */
function details(): { index: string; shard: string } {
  const rows = SCHOOLS.map((school) => {
    const district = school.district === null ? null : DISTRICTS[school.district];
    return [
      school.id,
      school.name,
      school.kind,
      school.district,
      district?.[0] ?? null,
      district?.[1] ?? null,
      school.street,
      school.city,
      school.state,
      school.zip,
      school.county,
      school.grades[0],
      school.grades[1],
      school.students,
      school.phone,
      [],
    ];
  });
  return {
    index: JSON.stringify({
      schema_version: 1,
      directory: STAMP,
      shards: 1,
      first_ids: [SCHOOLS[0]?.id],
      files: ['0.json'],
    }),
    shard: JSON.stringify({ schema_version: 1, directory: STAMP, first: 0, rows }),
  };
}

/** The area files (src/data/areas-format.ts): one shard and its index. */
function areas(): { index: string; shard: string } {
  const entry = ([id, metres]: readonly [string, number]): unknown[] => {
    const school = SCHOOLS[at(id)];
    return [at(id), id, metres, school?.lon, school?.lat];
  };
  const rows = Object.entries(AREAS).map(([zip, area]) => [
    zip,
    area.lon,
    area.lat,
    ['MO'],
    area.own.map(entry),
    area.near.map(entry),
  ]);
  return {
    index: JSON.stringify({
      schema_version: 1,
      directory: STAMP,
      shards: 1,
      first_zips: ['64112'],
      files: ['0.json'],
    }),
    shard: JSON.stringify({ schema_version: 1, directory: STAMP, first: '64112', areas: rows }),
  };
}

/** SYNTHETIC: the live file at 4:30 AM. */
function closings(): string {
  const posted = [...POSTED].sort((a, b) => at(a[0]) - at(b[0]));
  let before = -1;
  const gaps = posted.map(([id]) => {
    const gap = at(id) - before - 1;
    before = at(id);
    return gap;
  });
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-12T10:30:00Z',
    directory: STAMP,
    days: [
      {
        day: TODAY,
        gaps,
        statuses: posted.map(([, status]) => status),
        announced: posted.map((_, i) => 60 - i * 5),
        reasons: posted.map(() => 0),
        shifts: [],
        clocks: [],
      },
    ],
  });
}

/** SYNTHETIC: the chances made at 4:30 AM, in the shape the prediction engine is to write. */
function predictions(): string {
  const forecast = (chance: number): unknown => ({
    state: 'forecast',
    p_no_school: chance,
    p_delay: 0.1,
    reasons: [0],
    previous: null,
    announces_at: '2026-01-12T09:30:00Z',
    buses_at: '2026-01-12T13:00:00Z',
    hours: {
      kind: 'snow_total',
      start: '2026-01-12T01:00:00Z',
      values: [0, 0, 0.2, 0.6, 1.1, 1.8, 2.6, 3.3, 4.8, 6.3, 7.1, 7.5, 7.6],
      low: 6,
      high: 9,
      heavy: { first: 8, last: 10 },
    },
    why: {
      base: {
        kind: 'similar_days',
        points: Math.round(chance * 100),
        borrowed: false,
        live: false,
      },
      reasons: [],
    },
    record: null,
    events: [],
  });
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-12T10:30:00Z',
    directory: STAMP,
    days: [TODAY, '2026-01-13'],
    districts: DISTRICTS.map(([id], district) => {
      const chance = CHANCES[id] ?? null;
      return {
        district,
        time_zone: 'America/Chicago',
        neighbors: [],
        days: [chance === null ? { state: 'no_threat' } : forecast(chance), { state: 'no_threat' }],
      };
    }),
  });
}

function filesIn(folder: string, prefix = ''): string[] {
  return readdirSync(path.join(folder, prefix), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesIn(folder, `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`],
  );
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => {
        resolve(port);
      });
    });
  });
}

/** Console errors and warnings, page errors and failed or non-2xx requests. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    const type = message.type();
    const text = message.text();
    if ((type === 'error' || type === 'warning') && !GPU_DRIVER_NOISE.test(text)) {
      if (text !== BLOCKED_WORKER) problems.push(`console.${type}: ${text}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') {
      problems.push(`requestfailed: ${request.url()}`);
    }
  });
  page.on('response', (response) => {
    if (response.status() >= 400)
      problems.push(`HTTP ${String(response.status())}: ${response.url()}`);
  });
  return problems;
}

/** Stops the page's calendar at `now`, and nothing else (app.spec.ts fixDate). */
async function fixDate(page: Page, now: Date): Promise<void> {
  await page.addInitScript((time: number) => {
    class FixedDate extends Date {
      constructor(...args: unknown[]) {
        super(...((args.length === 0 ? [time] : args) as [number]));
      }

      static override now(): number {
        return time;
      }
    }
    globalThis.Date = FixedDate as unknown as DateConstructor;
  }, now.getTime());
}

/** Resolves once the map is at rest with every tile in. */
async function settleMap(page: Page, timeout = FIRST_FLIGHT_MS): Promise<void> {
  await page.waitForFunction(
    () => {
      const map = window.snowlightMap;
      return map !== undefined && map.loaded() && map.areTilesLoaded() && !map.isMoving();
    },
    null,
    { timeout, polling: 200 },
  );
}

/** Where each school lands on the screen, in CSS pixels. */
async function onScreen(
  page: Page,
  places: readonly { lon: number; lat: number }[],
): Promise<{ x: number; y: number }[]> {
  return page.evaluate((list) => {
    const map = window.snowlightMap;
    if (map === undefined) throw new Error('no map');
    const box = map.getContainer().getBoundingClientRect();
    return list.map(({ lon, lat }) => {
      const point = map.project([lon, lat]);
      return { x: box.left + point.x, y: box.top + point.y };
    });
  }, places);
}

/** The schools around a ZIP code, as the fixture places them. */
function areaSchools(zip: keyof typeof AREAS): School[] {
  const area = AREAS[zip];
  return [...area.own, ...area.near].map(([id]) => SCHOOLS[at(id)]).filter((s) => s !== undefined);
}

/** Every school of the area sits on the map clear of the panel, or above the sheet, and below the field. */
async function expectFramed(page: Page, zip: keyof typeof AREAS): Promise<void> {
  await settleMap(page);
  const panel = await page.locator('aside.detail').boundingBox();
  const bar = await page.locator('header.bar').boundingBox();
  const size = page.viewportSize();
  if (panel === null || bar === null || size === null) throw new Error('no layout');
  const phone = size.width < 720;
  const spots = await onScreen(page, areaSchools(zip));
  for (const spot of spots) {
    expect(spot.y).toBeGreaterThan(bar.y + bar.height);
    expect(spot.x).toBeGreaterThan(phone ? 0 : panel.x + panel.width);
    expect(spot.x).toBeLessThan(size.width);
    expect(spot.y).toBeLessThan(phone ? panel.y : size.height);
  }
}

/**
 * The area's chance as the panel must give it: its students' average, closed or
 * remote as 100%, a district with no weather threat as 0, a school with no chance
 * given left out.
 */
function expectedChance(zip: keyof typeof AREAS): number {
  let students = 0;
  let sum = 0;
  for (const school of areaSchools(zip)) {
    const status = POSTED.find(([id]) => id === school.id)?.[1];
    const district = school.district === null ? null : (DISTRICTS[school.district]?.[0] ?? null);
    const chance =
      status === 0 || status === 2
        ? 1
        : status !== undefined
          ? 0
          : district === null
            ? null
            : (CHANCES[district] ?? 0);
    if (chance === null) continue;
    students += school.students;
    sum += school.students * chance;
  }
  return Math.round((sum / students) * 100);
}

interface Site {
  root: string;
  server: PreviewServer;
  url: string;
}

/** A build with this fixture staged, and with predictions or without, served. */
async function stage(withPredictions: boolean): Promise<Site> {
  const root = mkdtempSync(path.join(tmpdir(), 'snowlight-area-e2e-'));
  const publicDir = path.join(root, 'public');
  for (const file of filesIn(path.join(WEB, 'public'))) {
    if (file.startsWith('data/')) continue;
    mkdirSync(path.dirname(path.join(publicDir, file)), { recursive: true });
    writeFileSync(path.join(publicDir, file), readFileSync(path.join(WEB, 'public', file)));
  }
  const data = path.join(publicDir, 'data');
  for (const folder of ['schools/details', 'schools/areas', 'live', 'predictions']) {
    mkdirSync(path.join(data, folder), { recursive: true });
  }
  const records = path.join(root, 'records.jsonl');
  writeFileSync(records, `${[...ZIP_RECORDS, DISTRICT_RECORD].join('\n')}\n`);
  execFileSync(
    process.execPath,
    ['scripts/build-search-index.mjs', '--out', path.join(data, 'search-index.bin'), records],
    { cwd: WEB, stdio: 'pipe' },
  );
  writeFileSync(path.join(data, 'schools/meta.json'), meta());
  writeFileSync(path.join(data, 'schools/points.bin'), points());
  const detail = details();
  writeFileSync(path.join(data, 'schools/details/index.json'), detail.index);
  writeFileSync(path.join(data, 'schools/details/0.json'), detail.shard);
  const area = areas();
  writeFileSync(path.join(data, 'schools/areas/index.json'), area.index);
  writeFileSync(path.join(data, 'schools/areas/0.json'), area.shard);
  writeFileSync(path.join(data, 'live/closings.json'), closings());
  if (withPredictions) writeFileSync(path.join(data, 'predictions/latest.json'), predictions());
  const outDir = path.join(root, 'site');
  await build({
    root: WEB,
    publicDir,
    cacheDir: path.join(root, 'vite-cache'),
    logLevel: 'warn',
    build: { outDir, emptyOutDir: true },
  });
  const port = await freePort();
  const server = await preview({
    root: WEB,
    logLevel: 'warn',
    build: { outDir },
    preview: { host: '127.0.0.1', port, strictPort: true },
  });
  return { root, server, url: `http://127.0.0.1:${String(port)}/` };
}

let forecast: Site | undefined;
let calm: Site | undefined;

test.beforeAll(async () => {
  test.setTimeout(300_000);
  if (test.info().project.name !== 'desktop') return;
  forecast = await stage(true);
  calm = await stage(false);
});

test.afterAll(async () => {
  for (const site of [forecast, calm]) {
    await site?.server.close();
    if (site !== undefined) rmSync(site.root, { recursive: true, force: true });
  }
});

/**
 * A page on `site`, its calendar at the fixture's morning, its problems watched; `setup` runs
 * before it loads.
 */
async function visit(
  browser: Browser,
  site: Site | undefined,
  options: BrowserContextOptions,
  query = '',
  setup?: (page: Page) => Promise<void>,
) {
  if (site === undefined) throw new Error('no site');
  const context = await browser.newContext({
    ...options,
    timezoneId: 'America/Chicago',
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const problems = watch(page);
  await fixDate(page, NOW);
  await setup?.(page);
  await page.goto(`${site.url}${query}`);
  await page.waitForFunction(() => document.querySelector('svg.still') === null, null, {
    timeout: 60_000,
  });
  return { context, page, problems };
}

/** Types a ZIP code into the search field and picks its result. */
async function pickZip(page: Page, zip: string): Promise<void> {
  const input = page.locator('input.search-input');
  await input.click();
  await input.pressSequentially(zip, { delay: 20 });
  const option = page.getByRole('option', { name: new RegExp(zip, 'u') });
  await option.click();
}

/** The search worker's answers, held back on the page's side while `on` (holdableSearch). */
interface SearchHold {
  on: boolean;
  /** How many answers were held back. */
  held: number;
  release: () => void;
}

/**
 * Lets the test hold back the search worker's answers (window.searchHold), as a slow phone
 * keeps them a while: until they come, the list still shows the results of the text before.
 * Set up before the page loads; each answer held is handed over, in order, on release.
 */
async function holdableSearch(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const waiting: (() => void)[] = [];
    const hold: SearchHold = {
      on: false,
      held: 0,
      release() {
        hold.on = false;
        for (const deliver of waiting.splice(0)) deliver();
      },
    };
    (window as unknown as { searchHold: SearchHold }).searchHold = hold;
    window.Worker = new Proxy(window.Worker, {
      construct(Target, args: ConstructorParameters<typeof Worker>) {
        const worker = new Target(...args);
        if (args[1]?.name !== 'snowlight-search') return worker;
        const listen = worker.addEventListener.bind(worker);
        worker.addEventListener = ((
          type: string,
          listener: (event: Event) => void,
          options?: boolean | AddEventListenerOptions,
        ) => {
          listen(
            type,
            type === 'message'
              ? (event: Event) => {
                  if (!hold.on) {
                    listener(event);
                    return;
                  }
                  hold.held += 1;
                  waiting.push(() => {
                    listener(event);
                  });
                }
              : listener,
            options,
          );
        }) as typeof worker.addEventListener;
        return worker;
      },
    });
  });
}

/** Holds back the search worker's answers from now on (holdableSearch). */
async function holdSearch(page: Page): Promise<void> {
  await page.evaluate(() => {
    const hold = (window as unknown as { searchHold: SearchHold }).searchHold;
    hold.on = true;
    hold.held = 0;
  });
}

/** How many of the search worker's answers are held back (holdableSearch). */
async function searchHeld(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { searchHold: SearchHold }).searchHold.held);
}

/** Hands over the search worker's answers held back, and holds no more (holdableSearch). */
async function releaseSearch(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { searchHold: SearchHold }).searchHold.release();
  });
}

const panelOf = (page: Page) => page.locator('aside.detail');

test('a ZIP code picked opens its area beside the map, where the school panel opens, its schools framed clear of it', async ({
  browser,
}) => {
  const { context, page, problems } = await visit(browser, calm, DESKTOP);
  await pickZip(page, '64130');
  await expect.poll(() => new URL(page.url()).searchParams.get('zip')).toBe('64130');
  const panel = panelOf(page);
  // The panel's code comes once a ZIP code first opens: on a slow machine, after a while. It is
  // fetched, then compiled and run in the gaps between the frames the map draws as it flies to the
  // pick, each a fifth of a second or more in software WebGL.
  await expect(panel).toHaveAttribute('aria-label', 'Schools around 64130', { timeout: 30_000 });
  await expect(panel).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
  await expect(panel.locator('h2')).toHaveText('64130');
  await expect(panel.locator('.place')).toHaveText('Kansas City, MO');
  await expect(panel.locator('h3.heading')).toHaveText('6 schools');
  await expect(panel.locator('button.school')).toHaveCount(6);
  // The panel takes the focus, as after a pick of a school.
  await expect(panel).toBeFocused();
  // Today's statuses counted over the list, and lit on each row.
  await expect(panel.locator('.counts')).toHaveText('2 closed');
  await expect(panel.locator('button.school .glyph.is-closed')).toHaveCount(2);
  // A screen reader hears each row's status in words, as the light shows it.
  await expect(panel.getByRole('button', { name: /Carver Dual Language/u })).toHaveAccessibleName(
    /\bCarver Dual Language\b.* Closed\b/u,
  );
  await expectFramed(page, '64130');
  const area = await panel.boundingBox();

  // A row opens its school, as a pick of it would, one step on, with a way back.
  const entries = await page.evaluate(() => history.length);
  await panel.getByRole('button', { name: /Carver Dual Language/u }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('school')).toBe('291640000818');
  expect(await page.evaluate(() => history.length)).toBe(entries + 1);
  await expect(panel.locator('h2.name')).toContainText('Carver Dual Language', { timeout: 30_000 });
  // Measured once the panel has risen into place: it enters with a short rise, and the school
  // panel can be ready while that is still running.
  await expect.poll(async () => (await panel.boundingBox())?.y).toBe(area?.y);
  const school = await panel.boundingBox();
  // The same place and width as the school's panel.
  expect(school?.x).toBe(area?.x);
  expect(school?.y).toBe(area?.y);
  expect(school?.width).toBe(area?.width);
  const back = panel.getByRole('button', { name: 'Back to 64130' });
  await back.click();
  await expect.poll(() => new URL(page.url()).searchParams.get('zip')).toBe('64130');
  await expect(panel.locator('h2')).toHaveText('64130');
  // The area takes the focus back, as its panel did when it was picked.
  await expect(panel).toBeFocused();
  expect(await page.evaluate(() => history.length)).toBe(entries + 1);
  await expectFramed(page, '64130');
  // Escape closes it.
  await page.locator('body').press('Escape');
  await expect(panel).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get('zip')).toBeNull();
  expect(problems).toEqual([]);
  await context.close();
});

test('with no predictions file, as the site is today, there is no chance, no number for one and no word about it', async ({
  browser,
}) => {
  const { context, page, problems } = await visit(browser, calm, DESKTOP, '?zip=64130');
  const panel = panelOf(page);
  await expect(panel).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
  await expect(panel.locator('button.school')).toHaveCount(6);
  await expect(panel.locator('.number, .meaning, .why, .chart')).toHaveCount(0);
  // What the page says of itself, in its heading and in words (index.html), names the chances the
  // site gives, and no number; every other word on the page is read without it.
  const own = page.locator('#words, h1 > .sr-only');
  await expect(own).toHaveCount(2);
  for (const words of await own.allTextContents()) expect(words).not.toMatch(/enough data|%/iu);
  await own.evaluateAll((parts) => {
    for (const part of parts) part.setAttribute('hidden', '');
  });
  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/enough data|chance|%/iu);
  expect(problems).toEqual([]);
  await context.close();
});

test('with a predictions file, the chance is the students’ average over the counted schools, a closed one 100% and one with no weather threat 0', async ({
  browser,
}) => {
  const { context, page, problems } = await visit(browser, forecast, DESKTOP, '?zip=64130');
  const panel = panelOf(page);
  await expect(panel).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
  const expected = expectedChance('64130');
  expect(expected).toBe(62);
  await expect(panel.locator('.number')).toHaveText(`${String(expected)}%`);
  await expect(panel.locator('.meaning')).toContainText('Chance of no school Monday');
  // Who decides, most students first: Kansas City 33 closed both its schools here, so 100%.
  await expect(panel.locator('.why .row .label')).toHaveText(['100%', '40%', '55%', '0%']);
  await expect(panel.locator('.why .row p').first()).toHaveText(
    'Kansas City 33 canceled Monday at 2 schools here.',
  );
  // Genesis has no weather threat today: it counts as no chance at all, and none is left out.
  await expect(panel.locator('.why .row p').last()).toHaveText(
    /^Genesis School\b.* has no weather threat Monday at 1 school here\.$/u,
  );
  await expect(panel.locator('.left')).toHaveCount(0);
  await expect(panel.locator('.chart')).toHaveCount(1);
  // The chart is one district's forecast, of the three here: the one with the most students.
  await expect(panel.locator('.whose')).toHaveText(/^Brookside Charter\b.*’s? forecast$/u);
  await expectFramed(page, '64130');
  expect(problems).toEqual([]);
  await context.close();
});

test('a ZIP code with few schools takes in the nearest others within 2 miles, and says so', async ({
  browser,
}) => {
  const { context, page, problems } = await visit(browser, forecast, DESKTOP, '?zip=64112');
  const panel = panelOf(page);
  await expect(panel).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
  await expect(panel.locator('.heading')).toHaveText(['2 schools', '4 more within 2 miles']);
  await expect(panel.locator('button.school .label')).toHaveText([
    '0.1 mi',
    '0.4 mi',
    '0.8 mi',
    '1.1 mi',
    '1.1 mi',
    '1.2 mi',
  ]);
  await expect(panel.locator('button.school').first()).toContainText('Wrenwood Hill');
  await expect(panel.locator('.number')).toHaveText(`${String(expectedChance('64112'))}%`);
  await expectFramed(page, '64112');
  expect(problems).toEqual([]);
  await context.close();
});

test('on a phone a ZIP code picked opens in the sheet, half up, its schools framed above it', async ({
  browser,
}) => {
  const { context, page, problems } = await visit(browser, forecast, PHONE);
  await pickZip(page, '64130');
  await expect.poll(() => new URL(page.url()).searchParams.get('zip')).toBe('64130');
  const panel = panelOf(page);
  await expect(panel).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
  await expect(panel.locator('h2')).toHaveText('64130');
  await expect(panel.locator('.number')).toHaveText(`${String(expectedChance('64130'))}%`);
  // The sheet opens half up, over the foot of the map.
  await expect
    .poll(async () => {
      const box = await panel.boundingBox();
      const size = page.viewportSize();
      return box === null || size === null ? null : Math.round(size.height - box.y);
    })
    .toBeGreaterThan(300);
  await expectFramed(page, '64130');
  expect(problems).toEqual([]);
  await context.close();
});

test('a ZIP code typed whole opens with Enter, before its result shows or after', async ({
  browser,
}) => {
  const { context, page, problems } = await visit(browser, calm, DESKTOP);
  const input = page.locator('input.search-input');
  // At once, while the search index is still on its way: it opens once search finds it.
  await input.click();
  await input.fill('64112');
  await input.press('Enter');
  await expect
    .poll(() => new URL(page.url()).searchParams.get('zip'), { timeout: 30_000 })
    .toBe('64112');
  const panel = panelOf(page);
  // The panel's code comes once a ZIP code first opens: on a slow machine, after a while.
  await expect(panel.locator('h2')).toHaveText('64112', { timeout: 30_000 });
  await expect(panel).toBeFocused();
  // With its result listed, Enter picks it.
  await input.click();
  await input.fill('');
  await input.pressSequentially('64130', { delay: 20 });
  await expect(page.getByRole('option', { name: /64130/u })).toBeVisible();
  await input.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('zip')).toBe('64130');
  await expect(panel.locator('h2')).toHaveText('64130');
  // Text that is not a ZIP code opens nothing.
  await input.click();
  await input.fill('6413');
  await input.press('Enter');
  await page.waitForTimeout(1000);
  expect(new URL(page.url()).searchParams.get('zip')).toBe('64130');
  expect(problems).toEqual([]);
  await context.close();
});

test('Enter goes by the text typed, never by a list still showing the text before', async ({
  browser,
}) => {
  const { context, page, problems } = await visit(
    browser,
    calm,
    DESKTOP,
    '?zip=64112',
    holdableSearch,
  );
  const panel = panelOf(page);
  await expect(panel.locator('h2')).toHaveText('64112', { timeout: 30_000 });
  const input = page.locator('input.search-input');
  const options = page.getByRole('option');
  const zip = (): string | null => new URL(page.url()).searchParams.get('zip');
  await input.click();
  await input.pressSequentially('641', { delay: 20 });
  // Both ZIP codes begin so, the open one first: the best match, which Enter picks.
  await expect(options).toHaveText([/64112/u, /64130/u]);
  await expect(options.first()).toHaveClass(/is-target/u);
  // The next keys' results are slow to come: the list still shows 641's.
  await holdSearch(page);
  await input.pressSequentially('30', { delay: 20 });
  await expect.poll(() => searchHeld(page)).toBeGreaterThan(0);
  await expect(options).toHaveText([/64112/u, /64130/u]);
  // A ZIP code typed whole opens once search finds it: the one typed, never 641's first.
  await input.press('Enter');
  await expect(input).toHaveValue('64130');
  await expect(input).toBeFocused();
  expect(zip()).toBe('64112');
  // Meanwhile the list marks no option as the one Enter picks, and highlights none.
  await expect(page.locator('[role="option"].is-target')).toHaveCount(0);
  await expect(input).not.toHaveAttribute('aria-activedescendant');
  await releaseSearch(page);
  await expect.poll(zip).toBe('64130');
  await expect(panel.locator('h2')).toHaveText('64130');
  await expect(panel).toBeFocused();
  await expect(input).toHaveValue('64130');
  // Text that is no ZIP code opens nothing from such a list: 6413, while it shows 641's.
  await input.click();
  await input.fill('');
  await input.pressSequentially('641', { delay: 20 });
  await expect(options).toHaveCount(2);
  await holdSearch(page);
  await input.press('3');
  await expect.poll(() => searchHeld(page)).toBeGreaterThan(0);
  await input.press('Enter');
  await expect(input).toHaveValue('6413');
  await expect(input).toBeFocused();
  await releaseSearch(page);
  await expect(options).toHaveText([/64130/u]);
  expect(zip()).toBe('64130');
  await expect(input).toHaveValue('6413');
  expect(problems).toEqual([]);
  await context.close();
});

test('a link to a ZIP code opens its area and takes in its schools', async ({ browser }) => {
  const { context, page, problems } = await visit(browser, calm, DESKTOP, '?zip=64112');
  const panel = panelOf(page);
  await expect(panel).toHaveAttribute('aria-label', 'Schools around 64112');
  await expect(panel.locator('button.school')).toHaveCount(6);
  await expectFramed(page, '64112');
  // The address keeps the view it took in.
  await expect.poll(() => new URL(page.url()).searchParams.get('at')).not.toBeNull();
  expect(problems).toEqual([]);
  await context.close();
});

// Each request a ZIP code's area needs, failed once, as a phone on a poor connection or a host
// having a bad moment fails one: refused (no answer at all), answered with a server's error (a
// 503), or for a style sheet never answered (app.spec.ts does the same for a school's panel and a
// district's). The area comes all the same, a while later, as each part is asked for again
// (src/app/late-code.ts, src/app/area.ts), and every style sheet the page holds is in. The
// page's worker is blocked, so its routes see every request.
for (const [what, failedAs, how] of [
  [
    'the area panel’s code (ui/AreaPanel.svelte)',
    /\/assets\/AreaPanel-[\w-]{7}\.js(?:\?|$)/u,
    'refused',
  ],
  ['the area panel’s style sheet', /\/assets\/AreaPanel-[\w-]{7}\.css(?:\?|$)/u, 'refused'],
  ['the area’s view code (app/area.ts)', /\/assets\/area-[\w-]{7}\.js(?:\?|$)/u, 'refused'],
  ['the areas’ index', /\/data\/schools\/areas\/index\.json(?:\?|$)/u, 'refused'],
  ['the areas’ shard', /\/data\/schools\/areas\/0\.json(?:\?|$)/u, 'refused'],
  ['the closings file', /\/data\/live\/closings\.json(?:\?|$)/u, 'refused'],
  ['the predictions file', /\/data\/predictions\/latest\.json(?:\?|$)/u, 'refused'],
  ['the areas’ index', /\/data\/schools\/areas\/index\.json(?:\?|$)/u, 'server error'],
  ['the areas’ shard', /\/data\/schools\/areas\/0\.json(?:\?|$)/u, 'server error'],
  ['the closings file', /\/data\/live\/closings\.json(?:\?|$)/u, 'server error'],
  ['the predictions file', /\/data\/predictions\/latest\.json(?:\?|$)/u, 'server error'],
  ['the area panel’s style sheet', /\/assets\/AreaPanel-[\w-]{7}\.css(?:\?|$)/u, 'stalled'],
] as const) {
  const failing =
    how === 'refused'
      ? `${what} is refused once`
      : how === 'server error'
        ? `the server answers ${what} with an error once`
        : `${what} never answers the first time`;
  test(`a link to a ZIP code opens its area, its statuses and its chance when ${failing}`, async ({
    browser,
  }) => {
    const failures: string[] = [];
    const requests: string[] = [];
    const { context, page, problems } = await visit(
      browser,
      forecast,
      DESKTOP,
      '?zip=64130',
      async (setup) => {
        setup.on('request', (request) => requests.push(request.url()));
        await setup.route(failedAs, async (route) => {
          if (failures.length > 0) {
            await route.fallback();
            return;
          }
          failures.push(route.request().url());
          if (how === 'refused') await route.abort('failed');
          else if (how === 'server error') await route.fulfill({ status: 503, body: '' });
          // Never answered: held for as long as the page is open.
          else await new Promise<never>(() => undefined);
        });
      },
    );
    const panel = panelOf(page);
    // A part asked for again comes a second later (app/tries.ts TRY_TIMES.wait), or a sheet that
    // never answered three (past a try's deadline), and the page loads its code anew then, under
    // software WebGL: some seconds in all.
    await expect(panel).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
    await expect(panel.locator('h3.heading')).toHaveText('6 schools');
    await expect(panel.locator('.counts')).toHaveText('2 closed');
    await expect(panel.locator('.number')).toHaveText(`${String(expectedChance('64130'))}%`);
    // It failed, and was asked for again: a retry that fetches anew, not a kept failure.
    expect(failures).toHaveLength(1);
    await expect
      .poll(() => requests.filter((url) => failedAs.test(url)).length)
      .toBeGreaterThanOrEqual(2);
    // Every style sheet the page holds has loaded: the panel is drawn as it should be.
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
            .filter((link) => link.sheet === null)
            .map((link) => link.href),
        ),
      )
      .toEqual([]);
    expect(await panel.evaluate((element) => getComputedStyle(element).position)).not.toBe(
      'static',
    );
    // Nothing failed but the request failed here (and the browser's line for it), and no
    // promise was left failing unheard. (A sheet the page no longer waits for it calls off
    // itself.)
    expect(
      problems.filter(
        (problem) =>
          problem !== 'console.error: Failed to load resource: net::ERR_FAILED' &&
          problem !==
            'console.error: Failed to load resource: the server responded with a status of 503 (Service Unavailable)',
      ),
    ).toEqual(
      failures.flatMap((url) =>
        how === 'refused'
          ? [`requestfailed: ${url}`]
          : how === 'server error'
            ? [`HTTP 503: ${url}`]
            : [],
      ),
    );
    await context.close();
  });
}

/** A school of the fixture in 64130, for a link to its panel. */
const HOGAN = '290001403222';

interface View {
  lat: number;
  lon: number;
  zoom: number;
}

/** Where the map is looking. */
async function mapView(page: Page): Promise<View> {
  return page.evaluate(() => {
    const map = window.snowlightMap;
    if (map === undefined) throw new Error('no map');
    const center = map.getCenter();
    return { lat: center.lat, lon: center.lng, zoom: map.getZoom() };
  });
}

/** The view a first visit opens on with this screen, once the map is at rest. */
async function openingView(browser: Browser, options: BrowserContextOptions): Promise<View> {
  const { context, page } = await visit(browser, calm, options);
  await settleMap(page);
  const view = await mapView(page);
  await context.close();
  return view;
}

/**
 * Counts the map's moves from here on, the zoom of each frame of them, how long each glide asked
 * of it was to take, and how long the last move took, in milliseconds.
 */
async function recordMoves(page: Page): Promise<void> {
  await page.evaluate(() => {
    const map = window.snowlightMap;
    if (map === undefined) throw new Error('no map');
    const record = { starts: 0, zooms: [] as number[], glides: [] as number[], took: 0 };
    let started = 0;
    (window as unknown as { moves: typeof record }).moves = record;
    map.on('movestart', () => {
      record.starts += 1;
      started = performance.now();
    });
    map.on('moveend', () => {
      record.took = performance.now() - started;
    });
    map.on('move', () => {
      record.zooms.push(map.getZoom());
    });
    const ease = map.easeTo.bind(map);
    map.easeTo = (options, data) => {
      record.glides.push(options.animate === false ? 0 : (options.duration ?? 500));
      return ease(options, data);
    };
  });
}

interface Moves {
  starts: number;
  zooms: number[];
  glides: number[];
  took: number;
}

async function moves(page: Page): Promise<Moves> {
  return page.evaluate(() => (window as unknown as { moves: Moves }).moves);
}

/** The map at the opening view, at rest, nothing open, the field empty and the address bare. */
async function expectOpening(page: Page, opening: View): Promise<void> {
  await expect(panelOf(page)).toHaveCount(0);
  await expect(page.locator('input.search-input')).toHaveValue('');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.locator('.menu')).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).search, { timeout: 30_000 }).toBe('');
  await page.waitForFunction(() => window.snowlightMap?.isMoving() === false, null, {
    timeout: 30_000,
  });
  const view = await mapView(page);
  expect(Math.abs(view.zoom - opening.zoom)).toBeLessThan(0.01);
  expect(Math.abs(view.lat - opening.lat)).toBeLessThan(0.01);
  expect(Math.abs(view.lon - opening.lon)).toBeLessThan(0.01);
  // Nothing written over it once it is there.
  await page.waitForTimeout(800);
  expect(new URL(page.url()).search).toBe('');
}

const wordmarkOf = (page: Page) => page.getByRole('button', { name: copy.home.label, exact: true });

test.describe('the wordmark', () => {
  test('from a school, glides out to the opening view in one leg, everything closed; Back returns to the school', async ({
    browser,
  }) => {
    const opening = await openingView(browser, DESKTOP);
    const { context, page, problems } = await visit(browser, calm, DESKTOP, `?school=${HOGAN}`);
    await expect(panelOf(page)).toBeVisible();
    await settleMap(page);
    const school = await mapView(page);
    await recordMoves(page);
    const entries = await page.evaluate(() => history.length);
    await wordmarkOf(page).click();
    await expectOpening(page, opening);
    // One leg, out all the way: never a stop, never back in.
    const { starts, zooms, glides, took } = await moves(page);
    expect(starts).toBe(1);
    // A glide, not a jump: by the time it was given and took, as a slow machine may draw few
    // frames of it.
    expect(glides).toHaveLength(1);
    expect(glides[0]).toBeGreaterThan(100);
    expect(took).toBeGreaterThan((glides[0] ?? Infinity) - 100);
    expect(zooms.length).toBeGreaterThan(0);
    for (let i = 1; i < zooms.length; i++) {
      expect(zooms[i]).toBeLessThanOrEqual((zooms[i - 1] ?? Infinity) + 1e-6);
    }
    expect(await page.evaluate(() => history.length)).toBe(entries + 1);
    // Back: the school again, where it was.
    await page.goBack();
    await expect.poll(() => new URL(page.url()).searchParams.get('school')).toBe(HOGAN);
    await expect(panelOf(page)).toBeVisible();
    await expect
      .poll(async () => Math.abs((await mapView(page)).zoom - school.zoom))
      .toBeLessThan(0.01);
    await page.waitForFunction(() => window.snowlightMap?.isMoving() === false);
    expect(Math.abs((await mapView(page)).zoom - school.zoom)).toBeLessThan(0.01);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('from a ZIP code’s area, on a laptop and in a phone’s sheet, closes it and clears the field', async ({
    browser,
  }) => {
    for (const options of [DESKTOP, PHONE]) {
      const opening = await openingView(browser, options);
      const { context, page, problems } = await visit(browser, calm, options);
      await pickZip(page, '64130');
      // The panel's code comes once a ZIP code first opens: on a slow machine, after a while.
      await expect(panelOf(page)).toHaveAttribute('aria-label', 'Schools around 64130', {
        timeout: 30_000,
      });
      await expect(page.locator('input.search-input')).not.toHaveValue('');
      await wordmarkOf(page).click();
      await expectOpening(page, opening);
      await expect(page.locator('input.search-input')).not.toBeFocused();
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('from a link to a ZIP code, and from an open search, and at the opening view, where it changes nothing', async ({
    browser,
  }) => {
    const opening = await openingView(browser, DESKTOP);
    const { context, page, problems } = await visit(browser, calm, DESKTOP, '?zip=64130');
    await expect(panelOf(page)).toHaveAttribute('aria-label', 'Schools around 64130');
    await wordmarkOf(page).click();
    await expectOpening(page, opening);
    // An open search: its list closes, its text goes.
    const input = page.locator('input.search-input');
    await input.click();
    await input.pressSequentially('6411', { delay: 20 });
    await expect(page.getByRole('option', { name: /64112/u })).toBeVisible();
    await wordmarkOf(page).click();
    await expectOpening(page, opening);
    // Already there: no step, no move.
    await recordMoves(page);
    const entries = await page.evaluate(() => history.length);
    await wordmarkOf(page).click();
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => history.length)).toBe(entries);
    expect((await moves(page)).starts).toBe(0);
    await expectOpening(page, opening);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('works from the keyboard, Enter and Space, with a ring as the other buttons have, and a pointer', async ({
    browser,
  }) => {
    const opening = await openingView(browser, DESKTOP);
    const { context, page, problems } = await visit(browser, calm, DESKTOP, `?school=${HOGAN}`);
    await expect(panelOf(page)).toBeVisible();
    const wordmark = wordmarkOf(page);
    const heading = page.locator('h1.wordmark');
    await expect(heading).toHaveText(`${copy.appName}: ${answerCopy.headline}`);
    expect(await wordmark.evaluate((element) => getComputedStyle(element).cursor)).toBe('pointer');
    // Reached with Tab, as the first thing on the page.
    await page.locator('body').focus();
    for (let i = 0; i < 6; i++) {
      if (await wordmark.evaluate((element) => element === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(wordmark).toBeFocused();
    expect(await heading.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe(
      'solid',
    );
    await page.keyboard.press('Enter');
    await expectOpening(page, opening);
    await expect(wordmark).toBeFocused();
    await page.goBack();
    await expect(panelOf(page)).toBeVisible();
    await wordmark.focus();
    await page.keyboard.press('Space');
    await expectOpening(page, opening);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('with reduced motion, goes straight there: no glide', async ({ browser }) => {
    const options = { ...DESKTOP, reducedMotion: 'reduce' as const };
    const opening = await openingView(browser, options);
    const { context, page, problems } = await visit(browser, calm, options, `?zip=64130`);
    await expect(panelOf(page)).toBeVisible();
    await settleMap(page);
    await recordMoves(page);
    await wordmarkOf(page).click();
    await expectOpening(page, opening);
    // Every frame drawn is the opening view's: no zoom on the way.
    const { zooms } = await moves(page);
    expect(zooms.length).toBeGreaterThan(0);
    for (const zoom of zooms) expect(Math.abs(zoom - opening.zoom)).toBeLessThan(0.01);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('sits where the first frame put it, on a laptop and a phone: the live button moves nothing', async ({
    browser,
  }) => {
    for (const options of [DESKTOP, PHONE]) {
      const boxes = async (javaScriptEnabled: boolean) => {
        if (calm === undefined) throw new Error('no site');
        const context = await browser.newContext({ ...options, javaScriptEnabled });
        const page = await context.newPage();
        await page.goto(calm.url);
        if (javaScriptEnabled) {
          await page.waitForFunction(() => document.querySelector('svg.still') === null, null, {
            timeout: 60_000,
          });
          await expect(wordmarkOf(page)).toBeVisible();
        }
        // A page with its scripts off runs no timer, and has no work of its own to wait behind.
        if (javaScriptEnabled) await fontsReady(page);
        else await page.evaluate(() => document.fonts.ready);
        const found = await Promise.all(
          ['h1.wordmark', 'form.search'].map((selector) => page.locator(selector).boundingBox()),
        );
        await context.close();
        return found;
      };
      expect(await boxes(true)).toEqual(await boxes(false));
    }
  });
});

test.describe('a district', () => {
  /** Brookside Charter: two schools, no status posted, a 40% chance of no school today. */
  const BROOKSIDE = '2900024';
  const BROOKSIDE_NAME = 'Brookside Charter School';
  const BROOKSIDE_SCHOOLS = ['Brookside Charter Elementary', 'Brookside Charter Middle School'];

  /** The district's schools, as the fixture places them. */
  const schoolsOf = (district: string): School[] =>
    SCHOOLS.filter((school) => DISTRICTS[school.district ?? -1]?.[0] === district);

  /** Every school of the district sits on the map clear of its panel, or above the sheet. */
  async function expectDistrictFramed(page: Page, district: string): Promise<void> {
    // Once the map is up it takes in the district's schools, and the address keeps that view.
    await expect
      .poll(() => new URL(page.url()).searchParams.get('at'), { timeout: FIRST_FLIGHT_MS })
      .not.toBeNull();
    await settleMap(page);
    const panel = await panelOf(page).boundingBox();
    const bar = await page.locator('header.bar').boundingBox();
    const size = page.viewportSize();
    if (panel === null || bar === null || size === null) throw new Error('no layout');
    const phone = size.width < 720;
    for (const spot of await onScreen(page, schoolsOf(district))) {
      expect(spot.y).toBeGreaterThan(bar.y + bar.height);
      expect(spot.x).toBeGreaterThan(phone ? 0 : panel.x + panel.width);
      expect(spot.x).toBeLessThan(size.width);
      expect(spot.y).toBeLessThan(phone ? panel.y : size.height);
    }
  }

  test('a link opens its panel straight there, with no flight: its name, its schools and its chance, its schools framed clear of it', async ({
    browser,
  }) => {
    if (forecast === undefined) throw new Error('no site');
    const context = await browser.newContext({
      ...DESKTOP,
      timezoneId: 'America/Chicago',
      serviceWorkers: 'block',
    });
    // Every zoom the map is at, from the moment it exists (app.spec.ts, a linked school).
    await context.addInitScript(() => {
      const zooms: number[] = [];
      Object.assign(window, { snowlightZooms: zooms });
      const find = (): void => {
        const map = window.snowlightMap;
        if (map === undefined) {
          requestAnimationFrame(find);
          return;
        }
        zooms.push(map.getZoom());
        map.on('move', () => zooms.push(map.getZoom()));
      };
      find();
    });
    const page = await context.newPage();
    const problems = watch(page);
    await fixDate(page, NOW);
    // The map's own title and description, before anything opens.
    await page.goto(forecast.url);
    const title = await page.title();
    const description = await page.locator('meta[name="description"]').getAttribute('content');
    await page.goto(`${forecast.url}?district=${BROOKSIDE}`);
    const panel = panelOf(page);
    await expect(panel).toHaveAttribute('aria-label', BROOKSIDE_NAME, { timeout: 60_000 });
    await expect(panel).toHaveAttribute('aria-busy', 'false');
    await expect(panel.locator('h2')).toHaveText(BROOKSIDE_NAME);
    await expect(panel.locator('.place')).toHaveText('School district in Missouri · 2 schools');
    await expect(panel.locator('h3.heading')).toHaveText('2 schools');
    await expect(panel.locator('button.school .name-text')).toHaveText(BROOKSIDE_SCHOOLS);
    await expect(panel.locator('button.school .kind').first()).toHaveText(/^Charter school · /u);
    // Its chance, as a school of it shows it: the number, the day, and the why built up.
    const chance = panel.locator('section.chance');
    await expect(chance.locator('.number')).toHaveText('40%');
    await expect(chance.locator('.meaning')).toContainText(chanceFormat.chanceOn(TODAY));
    await expect(chance.locator('.why-card')).toBeVisible();
    // No school has posted a status: none is said.
    await expect(panel.locator('.status, .said, .counts')).toHaveCount(0);
    // The tab and the description name the district, as its own page does.
    await expect(page).toHaveTitle(pagesFormat.districtTitle(BROOKSIDE_NAME, 'MO'));
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      pagesFormat.districtDescription(BROOKSIDE_NAME, 'Missouri', 2),
    );
    await expectDistrictFramed(page, BROOKSIDE);
    // The map is made at its schools: then only its settle in, never the country, nor a flight's
    // way in from it.
    const seen = await page.evaluate(
      () => (window as unknown as { snowlightZooms: number[] }).snowlightZooms,
    );
    const final = (await mapView(page)).zoom;
    expect(seen.length).toBeGreaterThan(0);
    for (const zoom of seen) expect(zoom).toBeGreaterThanOrEqual(final - 0.7 - 1e-3);
    // Closed: the address holds nothing, and the title and description are the map's again.
    await panel.getByRole('button', { name: copy.detail.close }).click();
    await expect(panel).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.get('district')).toBeNull();
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      description ?? '',
    );
    expect(problems).toEqual([]);
    await context.close();
  });

  test('a school picked from its list opens that school’s panel; Back returns to the district, Forward to the school', async ({
    browser,
  }) => {
    const { context, page, problems } = await visit(
      browser,
      forecast,
      DESKTOP,
      `?district=${BROOKSIDE}`,
    );
    const panel = panelOf(page);
    await expect(panel.locator('h2')).toHaveText(BROOKSIDE_NAME, { timeout: 60_000 });
    await panel.getByRole('button', { name: /Brookside Charter Middle School/u }).click();
    await expect(panel.locator('h2')).toHaveText('Brookside Charter Middle School', {
      timeout: 30_000,
    });
    await expect.poll(() => new URL(page.url()).searchParams.get('school')).toBe('290002403184');
    await expect(panel).toHaveCount(1);
    // The school's own panel, its chance its district's.
    await expect(panel.locator('section.chance .number')).toHaveText('40%');
    await expect(page).toHaveTitle(/^Brookside Charter Middle School, /u);
    await page.goBack();
    await expect(panel.locator('h2')).toHaveText(BROOKSIDE_NAME, { timeout: 30_000 });
    await expect(panel.locator('button.school')).toHaveCount(2);
    await expect(page).toHaveTitle(pagesFormat.districtTitle(BROOKSIDE_NAME, 'MO'));
    // And Forward to the school again.
    await page.goForward();
    await expect(panel.locator('h2')).toHaveText('Brookside Charter Middle School', {
      timeout: 30_000,
    });
    await expect(panel).toHaveCount(1);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('picked in search, it opens the same panel, which takes the focus', async ({ browser }) => {
    const { context, page, problems } = await visit(browser, forecast, DESKTOP);
    const input = page.locator('input.search-input');
    await input.click();
    await input.pressSequentially('Brookside', { delay: 20 });
    await page.getByRole('option', { name: new RegExp(BROOKSIDE_NAME, 'u') }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('district')).toBe(BROOKSIDE);
    const panel = panelOf(page);
    await expect(panel.locator('h2')).toHaveText(BROOKSIDE_NAME, { timeout: 30_000 });
    await expect(panel.locator('button.school .name-text')).toHaveText(BROOKSIDE_SCHOOLS);
    await expect(panel).toBeFocused();
    await expectDistrictFramed(page, BROOKSIDE);
    // Escape closes it, as it closes a school.
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('where its schools say the same but posted it at different minutes, the day is said once and each row its time; a day they all decided gives no chance', async ({
    browser,
  }) => {
    // Kansas City 33: both its schools closed today, each posted at its own minute.
    const { context, page, problems } = await visit(
      browser,
      forecast,
      DESKTOP,
      '?district=2916400',
    );
    const panel = panelOf(page);
    await expect(panel.locator('h2')).toHaveText('Kansas City 33', { timeout: 60_000 });
    await expect(panel.locator('button.school .name-text')).toHaveText([
      'Carver Dual Language School',
      'George Melcher Elementary',
    ]);
    await expect(panel.locator('.counts')).toHaveText('2 closed');
    // Both say the same, posted at different minutes: the day said once, each row its posted time.
    await expect(panel.locator('.status .headline')).toHaveText('Closed today');
    await expect(panel.locator('.status .line-note')).toHaveText('Winter storm');
    for (const row of await panel.locator('button.school').all()) {
      await expect(row.locator('.said')).toHaveText(/^Posted /u);
      await expect(row.locator('.glyph.is-closed')).toHaveCount(1);
    }
    await expect(panel.locator('.status .as-of')).toHaveText(/^Updated /u);
    // Every school has decided today and tomorrow has no weather threat: no chance, no word of one.
    await expect(panel.locator('section.chance')).toHaveCount(0);
    await expect(panel).not.toContainText('%');
    expect(problems).toEqual([]);
    await context.close();
  });

  test('with no predictions file, there is no chance and no word about it', async ({ browser }) => {
    const { context, page, problems } = await visit(
      browser,
      calm,
      DESKTOP,
      `?district=${BROOKSIDE}`,
    );
    const panel = panelOf(page);
    await expect(panel.locator('h2')).toHaveText(BROOKSIDE_NAME, { timeout: 60_000 });
    await expect(panel.locator('button.school')).toHaveCount(2);
    await expect(panel.locator('section.chance, .number, .meaning')).toHaveCount(0);
    await expect(panel).not.toContainText(/%|chance|forecast/iu);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('on a phone a link opens it in the sheet, its schools framed above it', async ({
    browser,
  }) => {
    const { context, page, problems } = await visit(
      browser,
      forecast,
      PHONE,
      `?district=${BROOKSIDE}`,
    );
    const panel = panelOf(page);
    await expect(panel.locator('h2')).toHaveText(BROOKSIDE_NAME, { timeout: 60_000 });
    await expect(panel.locator('section.chance .number')).toHaveText('40%');
    await expectDistrictFramed(page, BROOKSIDE);
    expect(problems).toEqual([]);
    await context.close();
  });
});
