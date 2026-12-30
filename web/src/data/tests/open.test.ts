/**
 * What a link to one school or district reads first: its open file, as the build writes it, and
 * its part of the chances (data/open.ts, tools/open-files.ts). Made-up schools, in the files'
 * shapes.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { openSources, openVersion, writeOpenFiles } from '../../../tools/open-files';
import { recordOf } from '../details';
import type { DetailRow } from '../details-format';
import { createDirectory, districtBounds, parsePoints, schoolLocation } from '../directory';
import type { Directory } from '../directory';
import { readOpenDistrict, readOpenSchool, readPart } from '../open';
import { PREDICTION_PARTS, districtBucket, partOf, partPath, schoolBucket } from '../open-address';
import { jsonResponse, testMeta, testPoints } from './builders';

const SCHOOLS = [
  { id: '290000100001', name: 'ELM ELEM.', lon: -94.588871, lat: 39.03368, district: 0 },
  { id: '290000100002', name: 'OAK HIGH', lon: -94.6, lat: 39.1, district: 0 },
  { id: '290000200001', name: 'ASH MIDDLE', lon: -90.123457, lat: 38.7, district: 1 },
  { id: 'ZZ000001', name: 'THE TEST SCHOOL', lon: -94.5, lat: 39, district: -1 },
];
const DISTRICTS = ['2900001', '2900002', '2900003'];
const META = testMeta(SCHOOLS, DISTRICTS);
const STAMP = { generated_on: META.generated_on, schools: 4, districts: 3 };
const row = (n: number, nearby: DetailRow[15] = []): DetailRow => {
  const school = SCHOOLS[n];
  if (school === undefined) throw new Error('no such school');
  const { id, name, district } = school;
  return [
    ...[id, name, district < 0 ? 1 : 0],
    ...(district < 0
      ? [null, null, null]
      : [district, DISTRICTS[district], `District ${DISTRICTS[district] ?? ''}`]),
    ...['1 MAIN ST', 'SPRINGFIELD', 'MO', '65000', 'Test County', 'KG', '05', 210, null, nearby],
  ] as unknown as DetailRow;
};
const ROWS = [
  row(0, [
    [1, '290000100002', 'OAK HIGH', 812, -94.6, 39.1],
    [3, 'ZZ000001', 'THE TEST SCHOOL', 1500, -94.5, 39],
  ]),
  row(1),
  row(2),
  row(3, [[0, '290000100001', 'ELM ELEM.', 1500, -94.588871, 39.03368]]),
];

/** The whole directory, as the page reads it from its own files. */
const whole = (): Directory => {
  const points = parsePoints(testPoints(SCHOOLS, 3), META);
  if (points === null) throw new Error('the points do not read');
  return createDirectory(META, points);
};

let dir = '';
const written = new Map<string, Uint8Array<ArrayBuffer>>();
const read = (url: string): Promise<Response> => {
  const bytes = written.get(url);
  return Promise.resolve(new Response(bytes ?? null, { status: bytes === undefined ? 404 : 200 }));
};

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'snowlight-open-'));
  mkdirSync(path.join(dir, 'schools/details'), { recursive: true });
  const put = (name: string, bytes: string | Uint8Array): void => {
    writeFileSync(path.join(dir, name), bytes);
  };
  put('schools/meta.json', JSON.stringify(META));
  put('schools/points.bin', new Uint8Array(testPoints(SCHOOLS, 3)));
  put('schools/details/index.json', JSON.stringify({ files: ['0.json', '1.json'] }));
  put('schools/details/0.json', JSON.stringify({ first: 0, rows: ROWS.slice(0, 3) }));
  put('schools/details/1.json', JSON.stringify({ first: 3, rows: ROWS.slice(3) }));
  const sources = openSources([
    'schools/meta.json',
    'schools/points.bin',
    'schools/details/index.json',
  ]);
  if (sources === null) throw new Error('the directory is not whole');
  writeOpenFiles(dir, sources, (name, bytes) => written.set(name, new Uint8Array(bytes)));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const fileOf = (id: string): string =>
  id.length === 7 ? `d${String(districtBucket(id))}.bin` : `s${String(schoolBucket(id))}.bin`;

describe('a school’s open file', () => {
  it('gives every school’s record as its detail shard does, and its place as the directory does', async () => {
    const directory = whole();
    for (const [n, row] of ROWS.entries()) {
      const [id] = row;
      const found = await readOpenSchool(fileOf(id), id, read);
      expect(found?.record).toEqual(recordOf(row, n, STAMP));
      expect({ lon: found?.lon, lat: found?.lat }).toEqual(schoolLocation(directory, id));
    }
  });

  it('is nothing where it did not come, holds no such school, or is not one that reads', async () => {
    const id = '290000100001';
    expect(await readOpenSchool('elsewhere.bin', id, read)).toBeNull();
    expect(await readOpenSchool(fileOf(id), '290000109999', read)).toBeNull();
    expect(await readOpenSchool('', id, () => Promise.reject(new TypeError('off')))).toBeNull();
    const as = (value: unknown) => (): Promise<Response> =>
      Promise.resolve(new Response(new Uint8Array(gzipSync(JSON.stringify(value)))));
    // Another format, no directory, and a file cut short of what it should hold.
    for (const value of [
      null,
      { v: 2, directory: STAMP, t: [], d: {}, r: [] },
      { v: 1, t: [], d: {}, r: [] },
      { v: 1, directory: STAMP },
      { v: 1, directory: STAMP, t: [[0, id, 'A', 0, 0]], d: {}, r: [[0, '2900001']] },
    ]) {
      expect(await readOpenSchool('', id, as(value))).toBeNull();
    }
    // A page of a network's own in its place.
    expect(await readOpenSchool('', id, () => Promise.resolve(new Response('<html>')))).toBeNull();
  });
});

describe('a district’s open file', () => {
  it('gives the directory with that district alone, each school at its own position', async () => {
    const found = await readOpenDistrict(fileOf('2900001'), '2900001', read);
    const own = found?.directory;
    expect(own?.count).toBe(4);
    expect(own?.districtIndex('2900001')).toBe(0);
    expect(own?.districtIndex('2900002')).toBe(-1);
    expect(own?.meta.districts.ids).toHaveLength(3);
    expect([...(own?.district ?? [])]).toEqual([0, 0, -1, -1]);
    for (const { id } of SCHOOLS.slice(0, 2)) {
      expect(own?.schoolIndex(id)).toBe(whole().schoolIndex(id));
      expect(own && schoolLocation(own, id)).toEqual(schoolLocation(whole(), id));
    }
    expect(own?.schoolIndex('ZZ000001')).toBe(-1);
    expect(found?.bounds).toEqual(districtBounds(whole(), '2900001'));
    expect(found?.records.get('290000100002')).toMatchObject({
      index: 1,
      name: 'OAK HIGH',
      private: false,
      grades: { low: 'KG', high: '05' },
      directory: STAMP,
    });
  });

  it('says the state of its schools where its id names none, as its page’s address has it', async () => {
    const first = '590000100001';
    const meta = {
      ...META,
      count: 1,
      ids: [first],
      names: ['ELM ELEM.'],
      districts: { ids: ['5900001'], names: ['Elm'] },
    };
    const own = mkdtempSync(path.join(tmpdir(), 'snowlight-open-'));
    mkdirSync(path.join(own, 'schools/details'), { recursive: true });
    const put = (name: string, bytes: string | Uint8Array): void => {
      writeFileSync(path.join(own, name), bytes);
    };
    const place = [{ id: first, name: 'ELM ELEM.', lon: -94.6, lat: 39, district: 0 }];
    put('schools/meta.json', JSON.stringify(meta));
    put('schools/points.bin', new Uint8Array(testPoints(place, 1)));
    put('schools/details/index.json', JSON.stringify({ files: ['0.json'] }));
    const line = [first, 'ELM ELEM.', 0, 0, '5900001', 'Elm', ...row(0).slice(6)];
    put('schools/details/0.json', JSON.stringify({ first: 0, rows: [line] }));
    const sources = openSources(
      ['meta.json', 'points.bin', 'details/index.json'].map((name) => `schools/${name}`),
    );
    if (sources === null) throw new Error('the directory is not whole');
    writeOpenFiles(own, sources, (name, bytes) => written.set(name, new Uint8Array(bytes)));
    rmSync(own, { recursive: true, force: true });
    const found = await readOpenDistrict(fileOf('5900001'), '5900001', read);
    expect(found?.records.get(first)?.state).toBe('MO');
    // Where the id says it, the file does not.
    const kept = await readOpenDistrict(fileOf('2900001'), '2900001', read);
    expect(kept?.records.get('290000100001')?.state).toBe('');
  });

  it('gives a district with no school no place, and nothing for one it does not hold', async () => {
    expect((await readOpenDistrict(fileOf('2900003'), '2900003', read))?.bounds).toBeNull();
    expect(await readOpenDistrict(fileOf('2900001'), '2900009', read)).toBeNull();
  });
});

describe('the open files’ version', () => {
  it('changes with any file they are made from', () => {
    const sources = { meta: 'a', points: 'b', details: 'c' };
    const versions = [
      sources,
      { ...sources, meta: 'd' },
      { ...sources, points: 'd' },
      { ...sources, details: 'd' },
    ].map(openVersion);
    expect(new Set(versions).size).toBe(4);
    expect(versions[0]).toMatch(/^[0-9a-f]{10}$/);
  });
});

describe('a part of the chances', () => {
  it('is its district’s for a public school, and its own for a private one', () => {
    // The same numbers as the pipeline's (pipeline/tests/predict/test_parts.py).
    expect(partOf('201164001574')).toBe(partOf('2011640'));
    expect(partOf('2011640')).toBe(2_011_640 % PREDICTION_PARTS);
    expect(partOf('A1B2C3D4')).toBe(Number.parseInt('A1B2C3D4', 36) % PREDICTION_PARTS);
    expect(partPath(12)).toBe('predictions/parts/12.json');
  });

  const PART = {
    schema_version: 1,
    generated_at: '2026-01-12T12:00:00Z',
    directory: STAMP,
    days: ['2026-01-12', '2026-01-13'],
    zones: ['America/Chicago'],
    districts: [],
    part: 5,
    parts: 127,
    school_rows: [41],
    outlooks: [{ state: 'no_threat' }],
    schools: [{ school: 3, zone: 0, days: [0, 0] }],
  };
  const url = `https://live.test/v1/${partPath(5)}`;

  it('is read past the browser’s cache, and taken as it is', async () => {
    const get = vi.fn(() => Promise.resolve(jsonResponse(PART)));
    expect(await readPart(url, get)).toEqual(PART);
    expect(get).toHaveBeenCalledWith(url, { cache: 'no-cache' });
  });

  it('is refused where it is another part, says it is gone, or has no rows for its schools', async () => {
    for (const value of [
      { ...PART, part: 15 },
      { ...PART, part: undefined },
      { ...PART, school_rows: [] },
      { ...PART, school_rows: undefined },
      { ...PART, generated_at: 'today' },
      { schema_version: 1, gone: true },
    ]) {
      expect(await readPart(url, () => Promise.resolve(jsonResponse(value)))).toBeNull();
    }
    expect(await readPart(url, () => Promise.resolve(jsonResponse(PART, 404)))).toBeNull();
    expect(await readPart(url, () => Promise.reject(new TypeError('off')))).toBeNull();
  });
});
