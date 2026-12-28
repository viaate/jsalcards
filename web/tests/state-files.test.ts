/**
 * The files of names by state (tools/state-files.ts, src/data/state-format.ts): every school of the
 * directory in one of them, once, where its position says. Made-up schools.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { packStates, stateFolder } from '../src/data/state-format';
import type { StateFile, StateSchool } from '../src/data/state-format';
import { STATE_BYTES_MOST, writeStateFiles } from '../tools/state-files';

const STAMP = { generated_on: '2026-10-14', schools: 7, districts: 2 };
const META = {
  generated_on: STAMP.generated_on,
  count: STAMP.schools,
  districts: { ids: ['2699990', '2699991'] },
};
const SOURCES = {
  meta: 'schools/meta.json',
  points: 'schools/points.bin',
  details: 'schools/details/index.json',
};
/** [id, name as the directory has it, as shown, district, city, state] in the directory's order. */
const ROWS = [
  ['269999000001', 'PINE HOLLOW ELEM', 'Pine Hollow Elementary', 0, 'PINE HOLLOW', 'MI'],
  ['269999000002', 'PINE HOLLOW HIGH', 'Pine Hollow High', 0, 'PINE HOLLOW', 'MI'],
  // A district with a school over the line, and one after it.
  ['269999100001', 'BORDER ELEM', 'Border Elementary', 1, 'Two Rivers', 'MI'],
  ['269999100002', 'BORDER MIDDLE', 'Border Middle', 1, 'Two Rivers', 'WI'],
  ['269999100003', 'BORDER HIGH', 'Border High', 1, 'Two Rivers', 'MI'],
  ['Z9999901', 'SAINT SOMEWHERE ACAD', 'Saint Somewhere Academy', null, 'PINE HOLLOW', 'MI'],
  ['Z9999902', 'LAKE SCHOOL', 'Lake School', null, null, 'WI'],
] as const;
const DISTRICTS = [
  ['2699990', 'PINE HOLLOW AREA SCHOOLS', 'Pine Hollow Area Schools'],
  ['2699991', 'BORDER SCHOOLS', 'Border Schools'],
] as const;

let folder = '';
afterEach(() => {
  if (folder !== '') rmSync(folder, { recursive: true, force: true });
  folder = '';
});

/** A staged directory of these rows, two files of details; `shown` as the pipeline writes it. */
function stage(rows: readonly (typeof ROWS)[number][] = ROWS): string {
  folder = mkdtempSync(path.join(tmpdir(), 'snowlight-state-files-'));
  mkdirSync(path.join(folder, 'schools/details'), { recursive: true });
  const put = (name: string, value: unknown): void => {
    writeFileSync(path.join(folder, name), JSON.stringify(value));
  };
  put('schools/meta.json', META);
  put('schools/details/index.json', { files: ['0.json', '1.json'] });
  const shard = (first: number, part: readonly (typeof ROWS)[number][]): unknown => ({
    first,
    rows: part.map(([id, name, , district, city, state]) => {
      const [leaid, called] = district === null ? [null, null] : DISTRICTS[district];
      const own = [id, name, 0, district, leaid, called, '1 MAIN ST', city, state];
      return [...own, null, null, null, null, null, null, []];
    }),
    shown: part.map(([, , shown, district]) => [
      shown,
      district === null ? null : DISTRICTS[district][2],
    ]),
  });
  put('schools/details/0.json', shard(0, rows.slice(0, 4)));
  put('schools/details/1.json', shard(4, rows.slice(4)));
  return folder;
}

function written(dir: string): Map<string, StateFile> {
  const files = new Map<string, StateFile>();
  writeStateFiles(dir, SOURCES, (name, text) => files.set(name, JSON.parse(text) as StateFile));
  return files;
}

describe('the state files', () => {
  it('name every school’s place, with the names the page shows', () => {
    const files = written(stage());
    expect([...files.keys()].sort()).toEqual(['mi.json', 'wi.json']);
    expect(files.get('mi.json')).toEqual({
      v: 1,
      directory: STAMP,
      state: 'MI',
      districts: {
        // The second district's own run is cut by its school in the next state: two rows of it.
        gap: [0, 0, 1],
        count: [2, 1, 1],
        ids: '2699990\n2699991\n2699991',
        names: 'Pine Hollow Area Schools\nBorder Schools\nBorder Schools',
      },
      others: {
        at: [5],
        ids: 'Z9999901',
        names: 'Saint Somewhere Academy',
        cities: 'Pine Hollow',
      },
    });
    expect(files.get('wi.json')).toEqual({
      v: 1,
      directory: STAMP,
      state: 'WI',
      districts: { gap: [3], count: [1], ids: '2699991', names: 'Border Schools' },
      others: { at: [6], ids: 'Z9999902', names: 'Lake School', cities: '' },
    });
  });

  it('are under an address made of the format and the directory’s version', () => {
    expect(stateFolder('0123456789')).toBe('schools/states/1/0123456789/');
  });

  it('are not written at all when a school is in none', () => {
    const files: string[] = [];
    const dir = stage(ROWS.slice(0, 6));
    expect(() => {
      writeStateFiles(dir, SOURCES, (name) => files.push(name));
    }).toThrow('the state files hold 6 schools, not 7');
    expect(files).toEqual([]);
  });

  it('are refused when they would not read as columns', () => {
    const school: StateSchool = {
      position: 0,
      id: 'Z9999901',
      name: 'Two\nlines',
      city: '',
      state: 'MI',
      district: null,
    };
    expect(() => packStates([school], STAMP)).toThrow('a name of two lines');
    const plain = { ...school, name: 'One line' };
    expect(() => packStates([plain, plain], STAMP)).toThrow('not in the directory’s order');
  });

  it('are refused when they are larger together than the site has room for', () => {
    const last = ROWS[6];
    const dir = stage([
      ...ROWS.slice(0, 6),
      [last[0], last[1], 'x'.repeat(STATE_BYTES_MOST), ...last.slice(3)] as unknown as typeof last,
    ]);
    expect(() => written(dir)).toThrow(/^the state files hold \d+ bytes, over 3000000$/u);
  });
});
