/**
 * The finder's files as the build writes them (tools/find-files.ts), from a staged directory of
 * made-up schools. What is in a file: src/search/tests/said.test.ts.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

import { afterEach, describe, expect, it } from 'vitest';

import { KIND_FLAGS } from '../src/data/details-format';
import {
  FIND_HEAD,
  bucketOf,
  findFolder,
  entryOf,
  entryOfId,
  idFile,
  linesUnder,
  shortKey,
  stampOfFind,
  wordFile,
  zipFile,
} from '../src/search/find-format';
import type { Entry } from '../src/search/find-format';
import { findVersion, listedIn, writeFindFiles } from '../tools/find-files';

const STAMP = { generated_on: '2026-10-14', schools: 4, districts: 1 };
const SOURCES = {
  meta: 'schools/meta.json',
  points: 'schools/points.bin',
  details: 'schools/details/index.json',
};

let folder = '';
afterEach(() => {
  if (folder !== '') rmSync(folder, { recursive: true, force: true });
  folder = '';
});

/** Three schools of a district, one of them over the state's line, and one of none. */
function stage({ shown = true } = {}): string {
  folder = mkdtempSync(path.join(tmpdir(), 'snowlight-find-files-'));
  mkdirSync(path.join(folder, 'schools/details'), { recursive: true });
  const put = (name: string, value: unknown): void => {
    writeFileSync(path.join(folder, name), JSON.stringify(value));
  };
  put('schools/meta.json', {
    generated_on: STAMP.generated_on,
    count: STAMP.schools,
    districts: { ids: ['2699990'] },
  });
  put('schools/details/index.json', { files: ['0.json', '1.json'] });
  const row = (id: string, city: string | null, state: string, low: string, high: string) => {
    const own = id.startsWith('2') ? [0, '2699990', 'WRENWOOD SCHOOLS'] : [null, null, null];
    return [id, 'AS WRITTEN', 0, ...own, '1 MAIN ST', city, state, null, null, low, high, null, []];
  };
  put('schools/details/0.json', {
    first: 0,
    rows: [
      row('269999000001', 'WRENWOOD', 'MI', 'PK', '05'),
      row('269999000002', 'WRENWOOD', 'MI', '09', '12'),
    ],
    ...(shown && {
      shown: [
        ['Quenby Elementary', 'Wrenwood Schools'],
        ['Wrenwood High School', 'Wrenwood Schools'],
      ],
    }),
  });
  put('schools/details/1.json', {
    first: 2,
    rows: [
      row('269999000003', 'Two Rivers', 'WI', 'KG', '08'),
      row('Z9999901', null, 'WI', '01', '03'),
    ],
    ...(shown && {
      shown: [
        ['Border School', 'Wrenwood Schools'],
        ['Quenby Academy', null],
      ],
    }),
  });
  return folder;
}

describe('the finder’s files', () => {
  it('list every school as the page names it, and a district in each of its states', () => {
    const listed = listedIn(stage(), SOURCES);
    expect(listed.map(({ id, state, name }) => [id, state, name])).toEqual([
      ['269999000001', 'MI', 'Quenby Elementary'],
      ['269999000002', 'MI', 'Wrenwood High School'],
      ['269999000003', 'WI', 'Border School'],
      ['Z9999901', 'WI', 'Quenby Academy'],
      ['2699990', 'MI', 'Wrenwood Schools'],
      ['2699990', 'WI', 'Wrenwood Schools'],
    ]);
    expect(listed[0]).toMatchObject({ city: 'Wrenwood', low: -1, high: 5, position: 0 });
    expect(listed[2]).toMatchObject({ low: 0, high: 8, position: 2 });
    expect(listed[4]).toMatchObject({ first: 0, schools: 3, grades: null });
  });

  it('have a directory’s own names where it has none for the site', () => {
    const listed = listedIn(stage({ shown: false }), SOURCES);
    expect(listed[0]).toMatchObject({ name: 'AS WRITTEN', districtName: 'WRENWOOD SCHOOLS' });
    expect(listed[4]).toMatchObject({ id: '2699990', name: 'WRENWOOD SCHOOLS' });
  });

  it('are written gzipped, with one that says the folder is there', () => {
    const files = new Map<string, string>();
    writeFindFiles(stage(), SOURCES, (name, bytes) => {
      files.set(name, gunzipSync(bytes).toString());
    });
    expect(stampOfFind(files.get(FIND_HEAD) ?? '')).toEqual(STAMP);
    const found: Entry[] = [];
    linesUnder(
      files.get(wordFile(bucketOf('wrenwood'))) ?? '',
      'wrenwood',
      null,
      [],
      (line, state) => found.push(entryOf(line, state)),
    );
    expect(found.map(({ id, state }) => `${id} ${state}`).sort()).toEqual([
      '2699990 MI',
      '2699990 WI',
      '269999000002 MI',
    ]);
    // A district has the towns of its schools in the state it is listed in.
    const towns = found.map(({ id, state, towns: own }) => [`${id} ${state}`, own]);
    expect(Object.fromEntries(towns)).toEqual({
      ...{ '2699990 MI': '', '2699990 WI': '2 river', '269999000002 MI': '' },
    });
  });

  it('have the district and the schools of a ZIP code, and the nearest where it has none', () => {
    const dir = stage();
    const put = (name: string, value: unknown): void => {
      writeFileSync(path.join(dir, name), JSON.stringify(value));
    };
    // A school's place, its kind (one of the four is online alone) and how far apart they are.
    const points = Buffer.alloc(16 + 13 * 4);
    [
      [-84_000_000, 44_000_000, 0],
      [-84_100_000, 44_000_000, 0],
      [-84_010_000, 44_000_000, KIND_FLAGS.virtual],
      [-90_000_000, 44_000_000, 0],
    ].forEach(([lon = 0, lat = 0, flags = 0], n) => {
      points.writeInt32LE(lon, 16 + 13 * n);
      points.writeInt32LE(lat, 20 + 13 * n);
      points.writeUInt8(flags, 28 + 13 * n);
    });
    writeFileSync(path.join(dir, SOURCES.points), points);
    mkdirSync(path.join(dir, 'schools/areas'));
    put('schools/areas/index.json', { files: ['4.json'] });
    const areas = [
      // One of its own and one beside it.
      ['49998', -84, 44, 1, [[1, 100]], [[2, 200]]],
      // None within two miles, and none for twenty.
      ['49997', -84.05, 44.1, 1, [], []],
      ['49996', -120, 40, 1, [], []],
    ];
    put('schools/areas/4.json', { areas });
    const files = new Map<string, string>();
    const write = (name: string, bytes: Uint8Array): void => {
      files.set(name, gunzipSync(bytes).toString());
    };
    writeFindFiles(dir, SOURCES, write, 'schools/areas/index.json');
    const at = (zip: string): string[] => {
      const found: string[] = [];
      linesUnder(files.get(zipFile(zip)) ?? '', shortKey(zip), null, [], (line, state) =>
        found.push(`${entryOf(line, state).id} ${state}`),
      );
      return found;
    };
    expect(at('49998')).toEqual(['2699990 MI', '269999000002 MI', '269999000003 WI']);
    expect(at('49997')).toEqual(['2699990 MI', '269999000001 MI', '269999000002 MI']);
    expect(at('49996')).toEqual([]);
    // The other files are what they are without ZIP codes.
    const without = new Map<string, string>();
    writeFindFiles(dir, SOURCES, (name, bytes) => {
      without.set(name, gunzipSync(bytes).toString());
    });
    expect([...files.keys()].filter((name) => !without.has(name))).toEqual(
      without.has(zipFile('49998')) ? [] : [zipFile('49998')],
    );
    expect(without.get(FIND_HEAD)).toBe(files.get(FIND_HEAD));
  });

  it('have every school and district by its id alone, a district’s schools beside it', () => {
    const files = new Map<string, string>();
    writeFindFiles(stage(), SOURCES, (name, bytes) => {
      files.set(name, gunzipSync(bytes).toString());
    });
    expect(idFile('269999000003')).toBe(idFile('2699990'));
    for (const listed of listedIn(folder, SOURCES)) {
      const { id, name, state, position } = listed;
      const text = files.get(idFile(id)) ?? '';
      expect(stampOfFind(text)).toEqual(STAMP);
      expect(entryOfId(text, id, state)).toMatchObject({ id, name, state, position });
    }
    const own = files.get(idFile('2699990')) ?? '';
    // Without a state, a district of two is in its own.
    expect(entryOfId(own, '2699990', null)).toMatchObject({ state: 'MI', first: 0, schools: 3 });
    expect(entryOfId(own, '269999000003', 'MI')).toBeNull();
    expect(entryOfId(own, '26999900000', null)).toBeNull();
  });

  it('are under a version made from the directory’s own files', () => {
    const version = findVersion(SOURCES);
    expect(version).toMatch(/^[0-9a-f]{10}$/);
    expect(findVersion({ ...SOURCES, meta: 'schools/meta.other.json' })).not.toBe(version);
    expect(findFolder(version)).toBe(`schools/find/${version}/`);
  });
});
