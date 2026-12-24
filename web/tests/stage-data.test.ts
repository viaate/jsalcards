// @vitest-environment node
/**
 * scripts/stage-data.mjs run whole on a tiny synthetic site-data tree (test data
 * only): the edition checks are called where staging stages, not only tested
 * as functions. `uv` is a stand-in that copies the directory's rows, as
 * scripts/directory-rows.py would write them.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cityPoints } from '../scripts/city-points.mjs';
import { detailsShardPath, metresBetween } from '../src/data/details-format';
import type { DetailRow, ShownNames } from '../src/data/details-format';
import { plainPath } from '../src/data/paths';
import { loadIndex } from '../src/search/decode';
import { SearchEngine } from '../src/search/engine';
import { stagedNameFixes } from '../tools/school-names';

const STAGE = path.join(import.meta.dirname, '..', 'scripts', 'stage-data.mjs');
const TIMEOUT = 60_000;

// Written as the pipeline writes meta.json: compact, keys sorted.
const META = {
  count: 2,
  districts: { ids: ['0100005'], names: ['Synthetic District'] },
  generated_on: '2026-10-13',
  ids: ['010000500870', '0000000A'],
  names: ['Synthetic Middle School', 'Synthetic Academy'],
  schema_version: 1,
  school_years: { private: '2023-24', public: '2024-25' },
};
const META_BYTES = Buffer.from(JSON.stringify(META));

/** points.bin (pipeline/snowlight/directory/points.py): a 16-byte header, 13 bytes a school. */
type Point = [lon: number, lat: number, district: number];
const POINTS: readonly Point[] = [
  [-86_100_000, 34_100_000, 0],
  [-86_110_000, 34_110_000, 0xffffffff],
];
function pointsBytes(schools = POINTS): Buffer {
  const bytes = Buffer.alloc(16 + schools.length * 13);
  bytes.write('SLPT', 0, 'latin1');
  bytes.writeUInt16LE(1, 4);
  bytes.writeUInt16LE(13, 6);
  bytes.writeUInt32LE(schools.length, 8);
  bytes.writeUInt32LE(1, 12);
  schools.forEach(([lon, lat, district], i) => {
    const at = 16 + 13 * i;
    bytes.writeInt32LE(lon, at);
    bytes.writeInt32LE(lat, at + 4);
    bytes.writeUInt32LE(district, at + 8);
    bytes.writeUInt8(0, at + 12);
  });
  return bytes;
}
const POINTS_BYTES = pointsBytes();

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

const EDITION = Buffer.from(
  JSON.stringify({
    content_sha256: sha256(
      Buffer.concat([
        Buffer.from(
          META_BYTES.toString().replace('"generated_on":"2026-10-13"', '"generated_on":""'),
        ),
        POINTS_BYTES,
      ]),
    ),
    districts: 1,
    generated_on: '2026-10-13',
    schema_version: 1,
    schools: 2,
  }),
);

function jsonLines(rows: unknown[]): string {
  return rows.map((row) => JSON.stringify(row)).join('\n') + '\n';
}

let root = '';

function write(file: string, bytes: Buffer | string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, bytes);
}

/** The pipeline's outputs for the synthetic directory (or `meta`'s), and a stand-in uv. */
function makeTree(
  edition: Buffer | null,
  manifestOutputs?: Record<string, unknown>,
  meta: typeof META = META,
  points: Buffer = POINTS_BYTES,
): void {
  const site = path.join(root, 'site');
  write(path.join(site, 'schools/meta.json'), JSON.stringify(meta));
  write(path.join(site, 'schools/points.bin'), points);
  const tiles = Buffer.alloc(127);
  tiles.write('PMTiles', 0, 'latin1');
  tiles[7] = 3;
  tiles[99] = 1;
  write(path.join(site, 'schools/schools.pmtiles'), tiles);
  if (edition !== null) write(path.join(site, 'schools/edition.json'), edition);
  if (manifestOutputs !== undefined) {
    write(
      path.join(site, 'schools/manifest.internal.json'),
      JSON.stringify({ outputs: manifestOutputs }),
    );
  }
  write(
    path.join(site, 'search/cities.jsonl'),
    jsonLines([
      {
        geoid: '0100001',
        name: 'Synthville',
        kind: 'city',
        state: 'AL',
        lat: 34.1,
        lon: -86.1,
        population: 100,
      },
    ]),
  );
  write(
    path.join(site, 'search/zips.jsonl'),
    jsonLines([{ zcta: '35000', states: ['AL'], lat: 34.1, lon: -86.1, districts: [] }]),
  );
  const internal = path.join(root, 'internal');
  write(path.join(internal, 'schools.parquet'), '');
  write(path.join(internal, 'districts.parquet'), '');
  const school = (index: number) => ({
    index,
    id: meta.ids[index],
    city: 'Synthville',
    state: 'AL',
    enrollment: 100,
    street: '1 Synthetic Road',
    zip: '35000',
    county_name: 'Synthetic County',
    grade_low: null,
    grade_high: null,
    phone: null,
  });
  write(path.join(internal, 'schools.jsonl'), jsonLines(meta.ids.map((_, i) => school(i))));
  write(
    path.join(internal, 'districts.jsonl'),
    jsonLines([
      { index: 0, id: '0100005', city: 'Synthville', state: 'AL', lat: 34.1, lon: -86.1 },
    ]),
  );
  const uv = path.join(root, 'bin', 'uv');
  write(
    uv,
    '#!/bin/sh\n' +
      'while [ $# -gt 0 ]; do case "$1" in --internal) i=$2;; --out) o=$2;; esac; shift; done\n' +
      'mkdir -p "$o" && cp "$i/schools.jsonl" "$i/districts.jsonl" "$o/"\n',
  );
  chmodSync(uv, 0o755);
}

function stage(): { status: number | null; stdout: string; stderr: string; to: string } {
  const to = path.join(root, 'public-data');
  const run = spawnSync(
    process.execPath,
    [
      STAGE,
      '--site',
      path.join(root, 'site'),
      '--internal',
      path.join(root, 'internal'),
      '--pipeline',
      root,
      '--to',
      to,
    ],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH ?? ''}`,
      },
    },
  );
  return { status: run.status, stdout: run.stdout, stderr: run.stderr, to };
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'snowlight-stage-test-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('stage-data with an edition', () => {
  it(
    'stages edition.json under its plain name, byte for byte',
    () => {
      makeTree(EDITION, { 'edition.json': { sha256: sha256(EDITION) } });
      const run = stage();
      expect(run.stderr).toBe('');
      expect(run.status).toBe(0);
      expect(readFileSync(path.join(run.to, 'schools/edition.json'))).toEqual(EDITION);
      const schools = readdirSync(path.join(run.to, 'schools'));
      expect(schools.filter((name) => name.startsWith('edition'))).toEqual(['edition.json']);
      expect(schools.some((name) => /^meta\.[0-9a-f]{10}\.json$/.test(name))).toBe(true);
      expect(run.stdout).not.toContain('no schools/edition.json');
    },
    TIMEOUT,
  );

  it(
    'refuses an edition that does not name the directory beside it',
    () => {
      const tampered = Buffer.from(EDITION.toString().replace('"schools":2', '"schools":3'));
      makeTree(tampered);
      const run = stage();
      expect(run.status).toBe(1);
      expect(run.stderr).toBe(
        'stage-data: schools/edition.json does not name the schools/meta.json and points.bin beside it\n',
      );
      expect(existsSync(run.to)).toBe(false);
    },
    TIMEOUT,
  );

  it(
    'refuses a staging without the edition its build recorded',
    () => {
      makeTree(null, { 'edition.json': { sha256: sha256(EDITION) } });
      const run = stage();
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('schools/edition.json is missing, but the directory build');
      expect(existsSync(run.to)).toBe(false);
    },
    TIMEOUT,
  );

  it(
    'stages a build older than editions without one, and says so',
    () => {
      makeTree(null);
      const run = stage();
      expect(run.stderr).toBe('');
      expect(run.status).toBe(0);
      expect(existsSync(path.join(run.to, 'schools/edition.json'))).toBe(false);
      expect(run.stdout).toContain('no schools/edition.json: the directory build that wrote');
    },
    TIMEOUT,
  );
});

describe('the search index’s cities', () => {
  it(
    'are where their schools are, when the Census point is out at sea',
    () => {
      // Five schools about 47 km east of Synthville's point, and none nearer.
      const ids = Array.from({ length: 5 }, (_, i) => `01000050087${String(i)}`);
      const points = [-60, -20, 0, 10, 90].map((d): Point => [
        -85_590_000 + d * 1000,
        34_100_000 + d * 100,
        0,
      ]);
      const meta = { ...META, count: 5, ids, names: ids.map((_, i) => `Made Up ${String(i)}`) };
      makeTree(null, undefined, meta, pointsBytes(points));
      const run = stage();
      expect(run.stderr).toBe('');
      expect(run.status).toBe(0);
      const file = readdirSync(run.to).find((name) => name.startsWith('search-index.')) ?? '';
      const index = new SearchEngine(
        loadIndex(new Uint8Array(gunzipSync(readFileSync(path.join(run.to, file))))),
      );
      expect(index.search('synthville').cities[0]).toMatchObject({ lat: 34.1, lon: -85.59 });
      expect(run.stdout).toContain('far from any: Synthville, AL\n');
    },
    TIMEOUT,
  );

  const city = { name: 'Synthville', state: 'AL', lat: 34.1, lon: -86.1 };
  /** Five schools of a town, by it. */
  const schools = (sub: string, lat: number, lon: number) =>
    Array.from({ length: 5 }, (_, i) => ({ sub, lat, lon: lon + i / 1000 }));
  const far = schools('SYNTHVILLE, AL', 34.1, -85.59);

  it('keep their point where a school is near it, any town’s, or too few say where', () => {
    const near = schools('Synthville, AL', 34.1, -86);
    const others = schools('Otherville, AL', 34.1, -86);
    for (const list of [near, [...far, ...near], [...far, ...others], far.slice(1), []]) {
      expect(cityPoints([city], list, metresBetween)).toEqual({ cities: [city], moved: [] });
    }
    expect(cityPoints([city], far, metresBetween).moved).toEqual(['Synthville, AL']);
  });

  it('keep their point when the state has two places of the name', () => {
    const cities = [city, { ...city, lat: 31 }];
    expect(cityPoints(cities, far, metresBetween)).toEqual({ cities, moved: [] });
    // One in another state is no namesake.
    const apart = [city, { ...city, state: 'GA' }];
    expect(cityPoints(apart, far, metresBetween).moved).toEqual(['Synthville, AL']);
  });
});

describe('the shown names staged beside the school details', () => {
  /** The one shard a staging wrote, as JSON. */
  function shardOf(to: string): { rows: DetailRow[]; shown: ShownNames[] } {
    const folder = path.join(to, 'schools/details');
    const name = readdirSync(folder).find(
      (file) => plainPath(`schools/details/${file}`) === detailsShardPath(0),
    );
    if (name === undefined) throw new Error('no shard was staged');
    return JSON.parse(readFileSync(path.join(folder, name), 'utf8')) as {
      rows: DetailRow[];
      shown: ShownNames[];
    };
  }

  it(
    'are each school’s and its district’s, as the page shows them',
    async () => {
      // A name that says only what kind of school it is, which the page puts its district before,
      // and written names in capitals; the second school is outside a district.
      const meta = {
        ...META,
        districts: { ids: ['0100005'], names: ['SYNTHETIC VALLEY PUB SCHS'] },
        names: ['ELEM SCH', 'THE SYNTHETIC HILL SCHOOL - NORTH CAMPUS'],
      };
      makeTree(null, undefined, meta);
      const run = stage();
      expect(run.stderr).toBe('');
      expect(run.status).toBe(0);
      const { rows, shown } = shardOf(run.to);
      expect(rows.map((row) => [row[1], row[5]])).toEqual([
        [meta.names[0], meta.districts.names[0]],
        [meta.names[1], null],
      ]);

      // The page's own functions, with the fixes a build of this staging gives them.
      const fixes = stagedNameFixes(run.to);
      vi.doMock('virtual:snowlight/school-names', () => ({
        SCHOOL_NAME_FIXES: fixes.schools,
        DISTRICT_NAME_FIXES: fixes.districts,
      }));
      const { districtShown, shownName } = await import('../src/app/school');
      expect(fixes.schools).toHaveProperty(META.ids[0] ?? '');
      expect(shown).toEqual(
        rows.map(([id, name, , , districtId, districtName]) => [
          shownName(id, name),
          districtId === null || districtName === null
            ? null
            : districtShown(districtId, districtName),
        ]),
      );
      expect(shown).toEqual([
        ['Synthetic Valley Public Schools - Elementary School', 'Synthetic Valley Public Schools'],
        ['The Synthetic Hill School - North Campus', null],
      ]);
    },
    TIMEOUT,
  );
});
