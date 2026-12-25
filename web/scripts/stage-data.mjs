#!/usr/bin/env node
// @ts-check
/**
 * Stages the pipeline's outputs as the site's data: "npm run stage".
 *
 * Reads what the pipeline wrote and puts the site's data in public/data/,
 * which Vite serves in dev and preview and copies into every build as data/
 * (tools/data-files.ts lists it for the page). Staging again replaces the
 * folder whole, so it only ever holds one staging. Nothing is made up and
 * nothing is filled in: a missing or inconsistent input stops the staging.
 *
 * Needs (the README at the repository root has the commands):
 *
 *   pipeline/out/site-data/schools/      meta.json, points.bin, schools.pmtiles,
 *                                        edition.json (snowlight directory build)
 *   pipeline/out/internal/directory/     schools.parquet, districts.parquet
 *                                        (the same build's own tables)
 *   pipeline/out/site-data/search/       cities.jsonl, zips.jsonl
 *                                        (snowlight places build)
 *   uv, to read the tables with the pipeline's environment
 *
 * Writes public/data/:
 *
 *   schools/meta.<hash>.json          the directory, as the pipeline wrote it
 *   schools/points.<hash>.bin
 *   schools/schools.<hash>.pmtiles
 *   schools/edition.json              the directory named by its content, under its
 *                                     plain name: the page never reads it; the live
 *                                     ingest and the next deploy's build read it
 *                                     from the live deploy. It is checked against
 *                                     meta.json and points.bin first (scripts/
 *                                     edition.mjs). Staging stops when the build
 *                                     recorded one that is missing; a build older
 *                                     than editions stages without one and says so.
 *   schools/details/<n>.<hash>.json   what the directory says about each school, with its
 *                                     name and its district's as the page shows them,
 *                                     256 schools a file, and index.<hash>.json,
 *                                     where each file starts (src/data/details-format.ts)
 *   schools/areas/<n>.<hash>.json     the schools around each ZIP code, 128 ZIP codes
 *                                     a file, and index.<hash>.json, where each file
 *                                     starts (src/data/areas-format.ts)
 *   search-index.<hash>.bin           built by scripts/build-search-index.mjs from
 *                                     the directory's schools and districts and
 *                                     the places build's cities and ZIP codes, a
 *                                     city whose point is out at sea put at the
 *                                     middle of its schools (scripts/city-points.mjs)
 *   replays/<id>.<hash>.json          each replay day, as the pipeline wrote it
 *                                     (snowlight replays publish), named by its
 *                                     content: every deploy stamps it for its own
 *                                     directory, and the worker keeps it cache-first;
 *                                     a day stamped for another directory than the
 *                                     one staged stops the staging
 *                                     (scripts/stage-published.mjs)
 *   everything else the pipeline published under site-data (live/, and any
 *   predictions/, stats/, replays/index.json or track-record.json), as written;
 *   with no replay published there is no replays/ folder, and none is staged
 *
 * <hash> is the first 10 hex digits of the file's SHA-256 (src/data/paths.ts):
 * those files can be cached for good, and a new staging gets new names. The
 * pipeline's own records (*.internal.json) and hidden files are never staged;
 * the search index's inputs are not published themselves.
 *
 * Search records, one per school and district of the directory:
 *
 *   school    its NCES id and name (meta.json), where it is (points.bin), its
 *             town and state as NCES lists them ("Kansas City, MO"), and its
 *             enrollment as weight (0 where NCES reports none)
 *   district  its NCES id and name, its office's town, state and place, and
 *             its schools' enrollment together as weight; a district that is
 *             one school of the same name (most charter schools) is found as
 *             that school
 *
 * School details, for the detail panel: each school's id, name, kind flags
 * and district (meta.json, points.bin), and its street, town, state, ZIP
 * code, county, lowest and highest grade, enrollment and phone number, as
 * NCES lists them in the directory's own tables, each null where NCES gives
 * none (a grade code the page does not know, a phone number that is not ten
 * digits). Nothing is filled in. Each also lists the schools nearest it, by
 * the directory's places: up to four within five miles, virtual schools
 * aside, and a school listed twice at one place (the same name within 50 m)
 * not listed as its own neighbor. Beside the rows, each file gives each
 * school's name and its district's as the page shows them (src/app/school.ts
 * shownName, districtShown), for readers without the page's name rules, such
 * as the iPhone app; the page works them out itself and never reads them.
 *
 * The schools around each ZIP code the places build lists, for the area
 * panel: the schools the directory gives that ZIP code, and with fewer than
 * six of them the nearest others within two miles of its point, as
 * src/data/areas-format.ts says. A school's ZIP code is the directory's;
 * nothing is filled in where it gives none.
 *
 * Each also carries its name as the page shows it (src/text/names.ts, with
 * the directory's fixes, src/text/school-names.ts) where that reads with
 * words the written name is not found by, or with more or fewer of them:
 * "MIDDLE SCHOOL" of Citizens of the World Charter is also found as "Citizens
 * of the World Charter - Middle School", and "ALLEN VILLAGE ELEMENTARY ACADE"
 * as "Allen Village Elementary Academy". Staging again after the name rules
 * change keeps the two in step.
 *
 *   node scripts/stage-data.mjs [--site DIR] [--internal DIR] [--pipeline DIR] [--to DIR]
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { checkEdition, checkEditionPresent, EDITION, EditionError } from './edition.mjs';

// The site's own TypeScript modules; this hook lets their extensionless relative imports resolve.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (/^\.\.?\//.test(specifier) && !/\.[cm]?[jt]s$/.test(specifier)) {
        return nextResolve(`${specifier}.ts`, context);
      }
      throw error;
    }
  },
});

const { casedName, displayName } = await import('../src/text/names.ts');
const { nameFixes, stateOfId } = await import('../src/text/school-names.ts');
const { hashedOnStaging, hashedPath } = await import('../src/data/paths.ts');
const { cityPoints } = await import('./city-points.mjs');
const { checkStamps, stageOthers } = await import('./stage-published.mjs');
const { STATE_INDEX } = await import('../src/search/states.ts');
const { canonicalLength, indexTokens, tokenize } = await import('../src/search/normalize.ts');
const {
  DETAILS_INDEX_PATH,
  GRADE_CODES,
  KIND_FLAGS,
  NEARBY_COUNT,
  NEARBY_MAX_METRES,
  SCHOOLS_PER_SHARD,
  compareSchoolIds,
  detailsShardPath,
  isDetailRow,
  metresBetween,
  phoneDigits,
} = await import('../src/data/details-format.ts');
const {
  AREAS_INDEX_PATH,
  AREA_MIN_SCHOOLS,
  AREA_NEAR_METRES,
  AREA_OWN_METRES,
  ZIPS_PER_SHARD,
  areasShardPath,
  isAreaRow,
} = await import('../src/data/areas-format.ts');

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The directory files, as the pipeline names them under site-data. */
const META = 'schools/meta.json';
const POINTS = 'schools/points.bin';
const TILES = 'schools/schools.pmtiles';
/** The places build's records, which go into the search index. */
const CITY_INPUT = 'search/cities.jsonl';
/** Its ZIP codes, which the schools around each are staged for. */
const ZIP_INPUT = 'search/zips.jsonl';
const SEARCH_INPUTS = [CITY_INPUT, ZIP_INPUT];
/** The search index, as the page asks for it. */
const SEARCH_INDEX = 'search-index.bin';
/** Under site-data, what staging handles itself rather than copying as written. */
const HANDLED = new Set([META, POINTS, TILES, EDITION, ...SEARCH_INPUTS, SEARCH_INDEX]);

/** The directory build's record of what it wrote (never published). */
const MANIFEST = 'schools/manifest.internal.json';

/** points.bin (pipeline/snowlight/directory/points.py; src/data/directory.ts). */
const POINTS_MAGIC = 'SLPT';
const POINTS_HEADER = 16;
const POINTS_RECORD = 13;
const NO_DISTRICT = 0xffffffff;

class StageError extends Error {}

/** @param {string[]} argv */
function parseArgs(argv) {
  const args = {
    site: resolve(WEB, '../pipeline/out/site-data'),
    internal: resolve(WEB, '../pipeline/out/internal/directory'),
    pipeline: resolve(WEB, '../pipeline'),
    to: resolve(WEB, 'public/data'),
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i] ?? '';
    const key = flag.replace(/^--/, '');
    if (flag === '--help' || flag === '-h') {
      process.stdout.write(
        'usage: stage-data.mjs [--site DIR] [--internal DIR] [--pipeline DIR] [--to DIR]\n',
      );
      process.exit(0);
    }
    if (!(key in args) || !flag.startsWith('--')) throw new StageError(`unknown option ${flag}`);
    const value = argv[++i];
    if (value === undefined || value === '') throw new StageError(`${flag} needs a folder`);
    args[/** @type {keyof typeof args} */ (key)] = resolve(value);
  }
  return args;
}

/** A path relative to the working directory when it is inside it. */
function shortPath(/** @type {string} */ path) {
  const rel = relative(process.cwd(), path);
  return rel.startsWith('..') ? path : rel;
}

/** @param {string} file */
function need(file) {
  if (!existsSync(file)) throw new StageError(`${shortPath(file)} is missing`);
  return file;
}

/** @param {Buffer} bytes */
function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * @typedef {{ ids: string[], names: string[], count: number, generated_on: string,
 *   districts: { ids: string[], names: string[] } }} Meta
 */

/** @param {string} file @returns {Meta} */
function readMeta(file) {
  /** @type {any} */
  const meta = JSON.parse(readFileSync(file, 'utf8'));
  const strings = (/** @type {unknown} */ list, /** @type {number} */ length) =>
    Array.isArray(list) && list.length === length && list.every((s) => typeof s === 'string');
  if (meta?.schema_version !== 1) throw new StageError(`${META}: not schema version 1`);
  if (!Number.isSafeInteger(meta.count) || meta.count <= 0) {
    throw new StageError(`${META}: no schools`);
  }
  if (!strings(meta.ids, meta.count) || !strings(meta.names, meta.count)) {
    throw new StageError(`${META}: ids and names do not match the count`);
  }
  const districts = meta.districts ?? {};
  if (!Array.isArray(districts.ids) || !strings(districts.names, districts.ids.length)) {
    throw new StageError(`${META}: district ids and names do not match`);
  }
  return meta;
}

/**
 * Each school's place and district, from points.bin.
 * @param {Buffer} bytes @param {Meta} meta
 */
function readPoints(bytes, meta) {
  const districts = meta.districts.ids.length;
  if (
    bytes.length < POINTS_HEADER ||
    bytes.toString('latin1', 0, 4) !== POINTS_MAGIC ||
    bytes.readUInt16LE(4) !== 1 ||
    bytes.readUInt16LE(6) !== POINTS_RECORD ||
    bytes.readUInt32LE(8) !== meta.count ||
    bytes.readUInt32LE(12) !== districts ||
    bytes.length !== POINTS_HEADER + POINTS_RECORD * meta.count
  ) {
    throw new StageError(`${POINTS}: not the points of ${META}`);
  }
  const lon = new Float64Array(meta.count);
  const lat = new Float64Array(meta.count);
  const district = new Int32Array(meta.count);
  const flags = new Uint8Array(meta.count);
  for (let i = 0; i < meta.count; i++) {
    const at = POINTS_HEADER + POINTS_RECORD * i;
    lon[i] = bytes.readInt32LE(at) / 1e6;
    lat[i] = bytes.readInt32LE(at + 4) / 1e6;
    const index = bytes.readUInt32LE(at + 8);
    if (index !== NO_DISTRICT && index >= districts) {
      throw new StageError(`${POINTS}: school ${String(i)} points past the districts`);
    }
    district[i] = index === NO_DISTRICT ? -1 : index;
    flags[i] = bytes.readUInt8(at + 12);
  }
  return { lon, lat, district, flags };
}

/**
 * Checks the directory files against the build's own record of them, when it
 * kept one: a file changed or swapped since is not the build's output.
 * Returns the record, or null when the build kept none.
 * @param {string} site @param {Record<string, Buffer>} files by path under site-data
 */
function checkManifest(site, files) {
  const file = join(site, MANIFEST);
  if (!existsSync(file)) return null;
  /** @type {{ outputs?: Record<string, { sha256?: unknown }> }} */
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  for (const [path, bytes] of Object.entries(files)) {
    const recorded = manifest.outputs?.[basename(path)]?.sha256;
    if (recorded !== undefined && recorded !== sha256(bytes)) {
      throw new StageError(`${path} is not the file the directory build wrote (${MANIFEST})`);
    }
  }
  return manifest;
}

/** @param {string} file */
function checkTiles(file) {
  const bytes = readFileSync(file);
  // PMTiles version 3, vector tiles (src/map/basemap/mask/pmtiles.ts reads them).
  if (
    bytes.length < 127 ||
    bytes.toString('latin1', 0, 7) !== 'PMTiles' ||
    bytes[7] !== 3 ||
    bytes[99] !== 1
  ) {
    throw new StageError(`${TILES}: not a PMTiles v3 vector tileset`);
  }
  return bytes;
}

/**
 * The directory's own columns, read with the pipeline's environment (scripts/directory-rows.py).
 * @param {{ internal: string, pipeline: string }} args @param {string} work
 */
function readTables(args, work) {
  need(join(args.internal, 'schools.parquet'));
  need(join(args.internal, 'districts.parquet'));
  const out = join(work, 'rows');
  const run = spawnSync(
    'uv',
    [
      'run',
      '--frozen',
      '--project',
      args.pipeline,
      'python',
      join(WEB, 'scripts/directory-rows.py'),
      '--internal',
      args.internal,
      '--out',
      out,
    ],
    { encoding: 'utf8' },
  );
  if (run.error !== undefined) {
    throw new StageError(`could not run uv to read the directory's tables: ${run.error.message}`);
  }
  if (run.status !== 0) {
    throw new StageError(`reading the directory's tables failed:\n${run.stderr.trim()}`);
  }
  /** @param {string} name */
  const rows = (name) =>
    readFileSync(join(out, name), 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => /** @type {Record<string, unknown>} */ (JSON.parse(line)));
  return { schools: rows('schools.jsonl'), districts: rows('districts.jsonl') };
}

/** @param {unknown} value */
const isText = (value) => typeof value === 'string' && value.trim() !== '';

/**
 * "Kansas City, MO": the town as NCES lists it, in the page's case, and the state.
 * @param {unknown} city @param {string} state
 */
const townOf = (city, state) => `${casedName(String(city).trim())}, ${state}`;

/**
 * The names the page shows another way: cut off by NCES, or only generic words.
 * @param {Meta} meta
 * @param {ReturnType<typeof readPoints>} points
 */
const fixesOf = (meta, points) =>
  nameFixes({
    ids: meta.ids,
    names: meta.names,
    districtOf: points.district,
    districts: meta.districts,
  });

/**
 * A school's or district's name as the page shows it (src/app/school.ts shownName, districtShown).
 * @param {string} id @param {string} name @param {import('../src/text/names.ts').NameFix | undefined} fix
 * @param {boolean} district
 */
const shownName = (id, name, fix, district) =>
  displayName(name, { state: stateOfId(id), district }, fix ?? {});

/**
 * The name a school or district is shown by, when search needs it: when it
 * has a word the written name is not found by, or a different number of
 * words (search.ts SearchRecord.shown). Otherwise undefined.
 * @param {string} id @param {string} name @param {import('../src/text/names.ts').NameFix | undefined} fix
 * @param {boolean} district
 */
function shownFor(id, name, fix, district) {
  const shown = shownName(id, name, fix, district);
  const written = tokenize(name);
  const found = new Set(indexTokens(written));
  const words = tokenize(shown);
  const differs =
    words.some((word) => !found.has(word)) || canonicalLength(words) !== canonicalLength(written);
  return differs ? shown : undefined;
}

/** Whitespace and case aside, whether two names are the same. */
const sameName = (/** @type {string} */ a, /** @type {string} */ b) =>
  a.trim().replace(/\s+/g, ' ').toUpperCase() === b.trim().replace(/\s+/g, ' ').toUpperCase();

/**
 * Search records for the directory's schools and districts.
 * @param {Meta} meta
 * @param {ReturnType<typeof readPoints>} points
 * @param {ReturnType<typeof readTables>} tables
 * @param {ReturnType<typeof fixesOf>} fixes
 */
function directoryRecords(meta, points, tables, fixes) {
  const { schools, districts } = tables;
  if (schools.length !== meta.count || districts.length !== meta.districts.ids.length) {
    throw new StageError(
      `the directory's tables (${String(schools.length)} schools, ${String(districts.length)} ` +
        `districts) are not those of ${META}; build the directory again`,
    );
  }
  const enrollment = new Float64Array(districts.length);
  const members = new Int32Array(districts.length);
  /** The school each district has, while it has only one. */
  const onlySchool = new Int32Array(districts.length).fill(-1);
  const schoolRecords = schools.map((row, i) => {
    const id = meta.ids[i] ?? '';
    if (row.index !== i || row.id !== id) {
      throw new StageError(`school ${String(i)} (${id}) is not in the tables' place ${String(i)}`);
    }
    const state = String(row.state);
    if (!STATE_INDEX.has(state) || !isText(row.city)) {
      throw new StageError(`school ${id} has no town or state`);
    }
    const students = row.enrollment ?? 0;
    if (typeof students !== 'number' || !Number.isFinite(students) || students < 0) {
      throw new StageError(`school ${id} has enrollment ${String(row.enrollment)}`);
    }
    const district = points.district[i] ?? -1;
    if (district >= 0) {
      enrollment[district] = (enrollment[district] ?? 0) + students;
      members[district] = (members[district] ?? 0) + 1;
      onlySchool[district] = i;
    }
    const name = meta.names[i] ?? '';
    const shown = shownFor(id, name, fixes.schools[id], false);
    return {
      kind: 'school',
      id,
      name,
      ...(shown === undefined ? {} : { shown }),
      sub: townOf(row.city, state),
      state,
      lat: points.lat[i] ?? 0,
      lon: points.lon[i] ?? 0,
      weight: students,
    };
  });
  let merged = 0;
  const districtRecords = [];
  for (const [d, row] of districts.entries()) {
    const id = meta.districts.ids[d] ?? '';
    const name = meta.districts.names[d] ?? '';
    if (row.index !== d || row.id !== id) {
      throw new StageError(
        `district ${String(d)} (${id}) is not in the tables' place ${String(d)}`,
      );
    }
    const state = String(row.state);
    const { lat, lon } = row;
    if (!STATE_INDEX.has(state) || !isText(row.city)) {
      throw new StageError(`district ${id} has no town or state`);
    }
    if (typeof lat !== 'number' || typeof lon !== 'number') {
      throw new StageError(`district ${id} has no place`);
    }
    const only = members[d] === 1 ? (onlySchool[d] ?? -1) : -1;
    if (only >= 0 && sameName(meta.names[only] ?? '', name)) {
      merged++;
      continue;
    }
    const shown = shownFor(id, name, fixes.districts[id], true);
    districtRecords.push({
      kind: 'district',
      id,
      name,
      ...(shown === undefined ? {} : { shown }),
      sub: townOf(row.city, state),
      state,
      lat,
      lon,
      weight: enrollment[d] ?? 0,
    });
  }
  return { schoolRecords, districtRecords, merged };
}

/** @param {unknown} value */
const textOrNull = (value) => (isText(value) ? String(value).trim() : null);

/** @param {unknown} value */
const gradeOrNull = (value) =>
  typeof value === 'string' && GRADE_CODES.includes(value) ? value : null;

/** @param {unknown} value */
const zipOrNull = (value) => {
  const match = typeof value === 'string' ? /^(\d{5})(?:-\d{4})?$/.exec(value.trim()) : null;
  return match === null ? null : (match[1] ?? null);
};

/** Degrees of latitude and longitude a grid cell spans, for finding each school's neighbors. */
const NEARBY_CELL = 0.1;
/** Metres in a degree of latitude, at least, and of longitude at the equator. */
const METRES_PER_DEGREE_LAT = 110_574;
const METRES_PER_DEGREE_LON = 111_320;
/** Within this many metres, a school of the same name is the same school listed twice. */
const SAME_PLACE_METRES = 50;

/**
 * Each school's nearest other schools, nearest first (ties by position):
 * up to NEARBY_COUNT within NEARBY_MAX_METRES, never a virtual school, as
 * details-format.ts rows list them.
 * @param {Meta} meta
 * @param {ReturnType<typeof readPoints>} points
 */
function nearbyOf(meta, points) {
  /** @type {Map<string, number[]>} */
  const cells = new Map();
  const cellOf = (/** @type {number} */ lon, /** @type {number} */ lat) => [
    Math.floor(lon / NEARBY_CELL),
    Math.floor(lat / NEARBY_CELL),
  ];
  for (let i = 0; i < meta.count; i++) {
    if (((points.flags[i] ?? 0) & KIND_FLAGS.virtual) !== 0) continue;
    const [x, y] = cellOf(points.lon[i] ?? 0, points.lat[i] ?? 0);
    const key = `${String(x)},${String(y)}`;
    const cell = cells.get(key);
    if (cell === undefined) cells.set(key, [i]);
    else cell.push(i);
  }
  const rad = Math.PI / 180;
  const spanY = Math.ceil(NEARBY_MAX_METRES / (NEARBY_CELL * METRES_PER_DEGREE_LAT));
  return meta.ids.map((_id, i) => {
    const lon = points.lon[i] ?? 0;
    const lat = points.lat[i] ?? 0;
    const name = (meta.names[i] ?? '').toUpperCase();
    const [x, y] = cellOf(lon, lat);
    const spanX = Math.ceil(
      NEARBY_MAX_METRES /
        (NEARBY_CELL * METRES_PER_DEGREE_LON * Math.max(0.2, Math.cos((Math.abs(lat) + 1) * rad))),
    );
    /** @type {{ j: number, metres: number }[]} */
    const best = [];
    for (let dx = -spanX; dx <= spanX; dx++) {
      for (let dy = -spanY; dy <= spanY; dy++) {
        for (const j of cells.get(`${String(x + dx)},${String(y + dy)}`) ?? []) {
          if (j === i) continue;
          const metres = metresBetween(lon, lat, points.lon[j] ?? 0, points.lat[j] ?? 0);
          if (metres > NEARBY_MAX_METRES) continue;
          if (metres < SAME_PLACE_METRES && (meta.names[j] ?? '').toUpperCase() === name) continue;
          const worst = best[best.length - 1];
          if (
            best.length === NEARBY_COUNT &&
            worst !== undefined &&
            (metres > worst.metres || (metres === worst.metres && j > worst.j))
          ) {
            continue;
          }
          best.push({ j, metres });
          best.sort((a, b) => a.metres - b.metres || a.j - b.j);
          if (best.length > NEARBY_COUNT) best.pop();
        }
      }
    }
    return best.map(({ j, metres }) => [
      j,
      meta.ids[j] ?? '',
      meta.names[j] ?? '',
      Math.min(NEARBY_MAX_METRES, Math.round(metres)),
      points.lon[j] ?? 0,
      points.lat[j] ?? 0,
    ]);
  });
}

/**
 * The school detail files (src/data/details-format.ts): one row per school,
 * in the directory's order, SCHOOLS_PER_SHARD a file, and the index of where
 * each file starts, all stamped with the directory they point into. Beside
 * its rows a file gives their names as the page shows them.
 * @param {Meta} meta
 * @param {ReturnType<typeof readPoints>} points
 * @param {ReturnType<typeof readTables>} tables
 * @param {ReturnType<typeof fixesOf>} fixes
 * @returns {{ path: string, bytes: Buffer }[]}
 */
function detailFiles(meta, points, tables, fixes) {
  const stamp = {
    generated_on: meta.generated_on,
    schools: meta.count,
    districts: meta.districts.ids.length,
  };
  const nearby = nearbyOf(meta, points);
  const rows = tables.schools.map((row, i) => {
    const id = meta.ids[i] ?? '';
    if (i > 0 && compareSchoolIds(meta.ids[i - 1] ?? '', id) >= 0) {
      throw new StageError(`${META}: school ${id} is out of the directory's order`);
    }
    const enrollment = row.enrollment ?? null;
    const district = points.district[i] ?? -1;
    const detail = [
      id,
      meta.names[i] ?? '',
      points.flags[i] ?? 0,
      district < 0 ? null : district,
      district < 0 ? null : (meta.districts.ids[district] ?? null),
      district < 0 ? null : (meta.districts.names[district] ?? null),
      textOrNull(row.street),
      textOrNull(row.city),
      String(row.state),
      zipOrNull(row.zip),
      textOrNull(row.county_name),
      gradeOrNull(row.grade_low),
      gradeOrNull(row.grade_high),
      typeof enrollment === 'number' ? enrollment : null,
      phoneDigits(row.phone),
      nearby[i] ?? [],
    ];
    if (!isDetailRow(detail)) {
      throw new StageError(`school ${meta.ids[i] ?? String(i)} has details the page cannot read`);
    }
    return detail;
  });
  const districtsShown = meta.districts.ids.map((id, d) =>
    shownName(id, meta.districts.names[d] ?? '', fixes.districts[id], true),
  );
  /** @type {import('../src/data/details-format.ts').ShownNames[]} */
  const shown = meta.ids.map((id, i) => [
    shownName(id, meta.names[i] ?? '', fixes.schools[id], false),
    districtsShown[points.district[i] ?? -1] ?? null,
  ]);
  const files = [];
  const firstIds = [];
  for (let first = 0; first < rows.length; first += SCHOOLS_PER_SHARD) {
    firstIds.push(meta.ids[first] ?? '');
    files.push({
      path: detailsShardPath(first / SCHOOLS_PER_SHARD),
      bytes: Buffer.from(
        JSON.stringify({
          schema_version: 1,
          directory: stamp,
          first,
          rows: rows.slice(first, first + SCHOOLS_PER_SHARD),
          shown: shown.slice(first, first + SCHOOLS_PER_SHARD),
        }),
      ),
    });
  }
  // The index names each shard's file as it is published, with its content hash.
  const names = files.map(({ path, bytes }) => basename(hashedPath(path, sha256(bytes))));
  files.push({
    path: DETAILS_INDEX_PATH,
    bytes: Buffer.from(
      JSON.stringify({
        schema_version: 1,
        directory: stamp,
        shards: files.length,
        first_ids: firstIds,
        files: names,
      }),
    ),
  });
  return files;
}

/**
 * The places build's ZIP codes: each code, its point and its states.
 * @param {string} file
 * @returns {{ zip: string, lon: number, lat: number, states: string[] }[]}
 */
function readZips(file) {
  const zips = readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line, n) => {
      /** @type {Record<string, unknown>} */
      const row = JSON.parse(line);
      const { zcta, lon, lat, states } = row;
      if (
        typeof zcta !== 'string' ||
        !/^\d{5}$/.test(zcta) ||
        typeof lon !== 'number' ||
        typeof lat !== 'number' ||
        !Array.isArray(states) ||
        states.length === 0 ||
        !states.every((state) => typeof state === 'string' && STATE_INDEX.has(state))
      ) {
        throw new StageError(`${ZIP_INPUT}:${String(n + 1)} is not a ZIP code with a place`);
      }
      return { zip: zcta, lon, lat, states: /** @type {string[]} */ (states) };
    });
  zips.sort((a, b) => (a.zip < b.zip ? -1 : a.zip > b.zip ? 1 : 0));
  zips.forEach(({ zip }, i) => {
    if (i > 0 && zips[i - 1]?.zip === zip) throw new StageError(`${ZIP_INPUT}: ${zip} twice`);
  });
  return zips;
}

/**
 * The places build's cities. The search index's build checks each whole (scripts/
 * build-search-index.mjs); here only what puts one on the map.
 * @param {string} file
 */
function readCities(file) {
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line, n) => {
      /** @type {Record<string, unknown>} */
      const row = JSON.parse(line);
      const { name, state, lat, lon } = row;
      if (
        typeof name !== 'string' ||
        typeof state !== 'string' ||
        typeof lat !== 'number' ||
        typeof lon !== 'number'
      ) {
        throw new StageError(`${CITY_INPUT}:${String(n + 1)} is not a city with a place`);
      }
      return { ...row, name, state, lat, lon };
    });
}

/**
 * The area files (src/data/areas-format.ts): the schools around each ZIP
 * code, ZIPS_PER_SHARD codes a file in order of their codes, and the index of
 * where each file starts, all stamped with the directory they point into.
 * @param {Meta} meta
 * @param {ReturnType<typeof readPoints>} points
 * @param {ReturnType<typeof readTables>} tables
 * @param {ReturnType<typeof readZips>} zips
 * @returns {{ path: string, bytes: Buffer }[]}
 */
function areaFiles(meta, points, tables, zips) {
  const stamp = {
    generated_on: meta.generated_on,
    schools: meta.count,
    districts: meta.districts.ids.length,
  };
  const virtual = (/** @type {number} */ i) => ((points.flags[i] ?? 0) & KIND_FLAGS.virtual) !== 0;
  /** Each ZIP code's schools, and every school by grid cell, virtual schools aside. */
  /** @type {Map<string, number[]>} */
  const byZip = new Map();
  /** @type {Map<string, number[]>} */
  const cells = new Map();
  const cellKey = (/** @type {number} */ lon, /** @type {number} */ lat) =>
    `${String(Math.floor(lon / NEARBY_CELL))},${String(Math.floor(lat / NEARBY_CELL))}`;
  tables.schools.forEach((row, i) => {
    if (virtual(i)) return;
    const zip = zipOrNull(row.zip);
    if (zip !== null) byZip.set(zip, [...(byZip.get(zip) ?? []), i]);
    const key = cellKey(points.lon[i] ?? 0, points.lat[i] ?? 0);
    const cell = cells.get(key);
    if (cell === undefined) cells.set(key, [i]);
    else cell.push(i);
  });
  /** @param {number} i @param {number} metres */
  const entry = (i, metres) => [
    i,
    meta.ids[i] ?? '',
    metres,
    points.lon[i] ?? 0,
    points.lat[i] ?? 0,
  ];
  /** Nearest first, ties by position. */
  const nearest = (/** @type {{ i: number, metres: number }[]} */ found) =>
    found.sort((a, b) => a.metres - b.metres || a.i - b.i);
  const rows = zips.map(({ zip, lon, lat, states }) => {
    // In whole metres, as written, so the order is the order the file gives.
    const away = (/** @type {number} */ i) =>
      Math.round(metresBetween(lon, lat, points.lon[i] ?? 0, points.lat[i] ?? 0));
    const own = nearest(
      (byZip.get(zip) ?? [])
        .map((i) => ({ i, metres: away(i) }))
        .filter(({ metres }) => metres <= Math.floor(AREA_OWN_METRES)),
    );
    /** @type {{ i: number, metres: number }[]} */
    let near = [];
    if (own.length < AREA_MIN_SCHOOLS) {
      const mine = new Set(own.map(({ i }) => i));
      const [x, y] = [Math.floor(lon / NEARBY_CELL), Math.floor(lat / NEARBY_CELL)];
      /** @type {{ i: number, metres: number }[]} */
      const found = [];
      // A cell is wider than two miles everywhere in the contiguous US: the cells around reach.
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const i of cells.get(`${String(x + dx)},${String(y + dy)}`) ?? []) {
            if (mine.has(i)) continue;
            const metres = away(i);
            if (metres <= Math.floor(AREA_NEAR_METRES)) found.push({ i, metres });
          }
        }
      }
      near = nearest(found).slice(0, AREA_MIN_SCHOOLS - own.length);
    }
    const area = [
      zip,
      lon,
      lat,
      states,
      own.map(({ i, metres }) => entry(i, metres)),
      near.map(({ i, metres }) => entry(i, metres)),
    ];
    if (!isAreaRow(area)) throw new StageError(`ZIP code ${zip} has an area the page cannot read`);
    return area;
  });
  const files = [];
  const firstZips = [];
  for (let first = 0; first < rows.length; first += ZIPS_PER_SHARD) {
    firstZips.push(zips[first]?.zip ?? '');
    files.push({
      path: areasShardPath(first / ZIPS_PER_SHARD),
      bytes: Buffer.from(
        JSON.stringify({
          schema_version: 1,
          directory: stamp,
          first: zips[first]?.zip ?? '',
          areas: rows.slice(first, first + ZIPS_PER_SHARD),
        }),
      ),
    });
  }
  const names = files.map(({ path, bytes }) => basename(hashedPath(path, sha256(bytes))));
  files.push({
    path: AREAS_INDEX_PATH,
    bytes: Buffer.from(
      JSON.stringify({
        schema_version: 1,
        directory: stamp,
        shards: files.length,
        first_zips: firstZips,
        files: names,
      }),
    ),
  });
  return files;
}

/** @param {string} file @param {readonly object[]} records */
function writeJsonLines(file, records) {
  writeFileSync(file, records.map((record) => JSON.stringify(record)).join('\n') + '\n');
}

/** Refuses to empty a folder that does not look like a data folder. @param {string} to */
function clear(to) {
  if (existsSync(to)) {
    const empty = readdirSync(to).length === 0;
    if (!empty && basename(to) !== 'data') {
      throw new StageError(`${shortPath(to)} is not empty and not a data folder; not replacing it`);
    }
    rmSync(to, { recursive: true, force: true });
  }
  mkdirSync(to, { recursive: true });
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const work = mkdtempSync(join(tmpdir(), 'snowlight-stage-'));
  try {
    const metaBytes = readFileSync(need(join(args.site, META)));
    const pointsBytes = readFileSync(need(join(args.site, POINTS)));
    const tilesBytes = checkTiles(need(join(args.site, TILES)));
    for (const input of SEARCH_INPUTS) need(join(args.site, input));
    const editionFile = join(args.site, EDITION);
    const editionBytes = existsSync(editionFile) ? readFileSync(editionFile) : null;
    const manifest = checkManifest(args.site, {
      [META]: metaBytes,
      [POINTS]: pointsBytes,
      [TILES]: tilesBytes,
      ...(editionBytes === null ? {} : { [EDITION]: editionBytes }),
    });
    checkEditionPresent(manifest, editionBytes !== null);

    const meta = readMeta(join(args.site, META));
    if (editionBytes !== null) checkEdition(editionBytes, metaBytes, pointsBytes, meta);
    const points = readPoints(pointsBytes, meta);
    const tables = readTables(args, work);
    const fixes = fixesOf(meta, points);
    const { schoolRecords, districtRecords, merged } = directoryRecords(
      meta,
      points,
      tables,
      fixes,
    );
    const details = detailFiles(meta, points, tables, fixes);
    const areas = areaFiles(meta, points, tables, readZips(join(args.site, ZIP_INPUT)));
    const schoolsFile = join(work, 'schools.jsonl');
    const districtsFile = join(work, 'districts.jsonl');
    writeJsonLines(schoolsFile, schoolRecords);
    writeJsonLines(districtsFile, districtRecords);
    const citiesFile = join(work, 'cities.jsonl');
    const { cities, moved } = cityPoints(
      readCities(join(args.site, CITY_INPUT)),
      schoolRecords,
      metresBetween,
    );
    writeJsonLines(citiesFile, cities);

    const indexFile = join(work, SEARCH_INDEX);
    const built = spawnSync(
      process.execPath,
      [
        join(WEB, 'scripts/build-search-index.mjs'),
        '--json',
        '--out',
        indexFile,
        schoolsFile,
        districtsFile,
        citiesFile,
        join(args.site, ZIP_INPUT),
      ],
      { encoding: 'utf8' },
    );
    if (built.status !== 0) throw new StageError(`search index: ${built.stderr.trim()}`);

    /** The pipeline's other published files, and the directory each replay day must name. */
    const others = {
      site: args.site,
      skip: (/** @type {string} */ path) => HANDLED.has(path) || path.startsWith('search/'),
      stamp: {
        generated_on: meta.generated_on,
        schools: meta.count,
        districts: meta.districts.ids.length,
      },
      hashed: hashedOnStaging,
      fail: (/** @type {string} */ message) => {
        throw new StageError(message);
      },
    };
    // A replay day stamped for another directory stops the staging before anything is replaced.
    checkStamps(others);
    clear(args.to);
    /** @type {[string, number][]} */
    const staged = [];
    /** @param {string} path @param {Buffer} bytes */
    const putHashed = (path, bytes) => {
      const name = hashedPath(path, sha256(bytes));
      mkdirSync(dirname(join(args.to, name)), { recursive: true });
      writeFileSync(join(args.to, name), bytes);
      staged.push([name, bytes.length]);
    };
    putHashed(META, metaBytes);
    putHashed(POINTS, pointsBytes);
    putHashed(TILES, tilesBytes);
    putHashed(SEARCH_INDEX, readFileSync(indexFile));
    if (editionBytes !== null) {
      writeFileSync(join(args.to, EDITION), editionBytes);
      staged.push([EDITION, editionBytes.length]);
    }
    // One line each for the school details and the areas: there are over a hundred files.
    for (const [folder, sharded] of /** @type {const} */ ([
      ['schools/details/', details],
      ['schools/areas/', areas],
    ])) {
      const before = staged.length;
      for (const { path, bytes } of sharded) putHashed(path, bytes);
      const bytes = staged.splice(before).reduce((sum, [, size]) => sum + size, 0);
      staged.push([`${folder} (${String(sharded.length)} files)`, bytes]);
    }
    // Everything else as written; each replay day hashed, its stamp checked before.
    staged.push(...stageOthers({ ...others, to: args.to, putHashed }));

    staged.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const lines = staged.map(
      ([name, size]) => `  ${name.padEnd(44)} ${(size / 1e6).toFixed(2).padStart(7)} MB`,
    );
    /** @type {{ records: number, byKind: Record<string, number> }} */
    const index = JSON.parse(built.stdout);
    const kinds = Object.entries(index.byKind)
      .map(([kind, count]) => `${String(count)} ${kind}`)
      .join(', ');
    process.stdout.write(
      `staged ${shortPath(args.to)}:\n${lines.join('\n')}\n` +
        `search index: ${String(index.records)} records (${kinds}); ` +
        `${String(merged)} one-school districts are found as their school\n` +
        (moved.length > 0
          ? `put at the middle of their schools, their points being far from any: ${moved.join('; ')}\n`
          : '') +
        (editionBytes === null
          ? `no ${EDITION}: the directory build that wrote ${META} is older than editions, ` +
            'so a live ingest cannot check this staging\n'
          : ''),
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(
    `stage-data: ${error instanceof Error ? error.message : String(error)}\n` +
      (error instanceof StageError || error instanceof EditionError
        ? ''
        : `${String(error instanceof Error ? error.stack : '')}\n`),
  );
  process.exit(1);
}
