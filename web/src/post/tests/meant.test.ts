// @vitest-environment node
/**
 * The post page's rows for short names, district numbers and ZIP codes: the lists they are kept
 * in, and what comes first for each, over a small index of places as the directory writes them.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SchoolRecord } from '../../data/details';
import { createDirectory } from '../../data/directory';
import { SearchEngine } from '../../search/engine';
import { encodeIndex } from '../../search/encode';
import { loadIndex } from '../../search/decode';
import { BOROUGHS, DISTRICT_LETTERS, TOWNS } from '../../search/short-names';
import type { SearchRecord } from '../../search/types';
import { stateOfId } from '../../text/school-names';
import type { SchoolDirectoryMeta } from '../../types/generated';
import NUMBERS from '../district-numbers.json';
import { rowsFor, untilFound } from '../meant';
import type { Finder } from '../meant';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const kansas = readFileSync(
  path.join(HERE, '../../../../pipeline/snowlight/match/numbers.py'),
  'utf8',
);

describe('the lists', () => {
  const letters = DISTRICT_LETTERS.map((line) => {
    const [short = '', ids = ''] = line.split(': ');
    return { short, ids: ids.split(' ') };
  });

  it('have every district by an id of the directory’s form, once under its letters', () => {
    for (const { short, ids } of letters) {
      expect(short).toMatch(/^[a-z]{3,5}$|^u46$/u);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) {
        expect(id).toMatch(/^\d{7}$/u);
        expect(stateOfId(id)).not.toBeNull();
      }
    }
  });

  it('have no short name twice, whatever it is short for', () => {
    const all = [
      ...letters.map(({ short }) => short),
      ...TOWNS.map(([short]) => short),
      ...BOROUGHS.map(({ name }) => name.toLowerCase()),
    ];
    expect(new Set(all).size).toBe(all.length);
    expect(letters.map(({ short }) => short)).toEqual(letters.map(({ short }) => short).sort());
    expect(letters.length).toBeGreaterThanOrEqual(60);
  });

  it('have Kansas’s numbers as the closing lists’ reader has them', () => {
    const own = [...kansas.matchAll(/"(\d{7})": "(\d+)"/gu)].map(([, id, number]) => [number, id]);
    expect(own.length).toBeGreaterThan(200);
    expect(NUMBERS.KS).toEqual(Object.fromEntries(own));
  });

  it('have every numbered district in its own state', () => {
    for (const [state, ids] of Object.entries(NUMBERS)) {
      expect(new Set(Object.values(ids)).size).toBe(Object.keys(ids).length);
      for (const [number, id] of Object.entries(ids)) {
        expect(number).toMatch(/^[1-9]\d{0,3}$/u);
        expect(stateOfId(id)).toBe(state);
      }
    }
  });
});

/** Districts as the directory writes them: id, name, town, schools. */
const DISTRICTS: readonly (readonly [string, string, string, number])[] = [
  ['1709930', 'Chicago Public Schools Dist 299', 'Chicago, IL', 9],
  ['3904375', 'Cincinnati Public Schools', 'Cincinnati, OH', 6],
  ['2901000', 'COLUMBIA 93', 'Columbia, MO', 4],
  ['4400240', 'Cranston', 'Cranston, RI', 3],
  ['5101260', 'Fairfax County Public Schools', 'Falls Church, VA', 5],
  ['2400330', 'Frederick County Public Schools', 'Frederick, MD', 3],
  ['1730450', 'Township HSD 211', 'Palatine, IL', 7],
  ['1735460', 'Scales Mound CUSD 211', 'Scales Mound, IL', 2],
  ['2012990', 'Wichita', 'Wichita, KS', 5],
  ['2732390', 'Rosemount-Apple Valley-Eagan', 'Rosemount, MN', 4],
  ['1713710', 'SD U-46', 'Elgin, IL', 5],
  [
    '0801920',
    'Academy School District No. 20 in the county of El Paso an',
    'Colorado Springs, CO',
    4,
  ],
  ['0803360', 'School District No. 1 in the county of Denver and State of C', 'Denver, CO', 8],
  ['1602100', 'JOINT SCHOOL DISTRICT NO. 2', 'Meridian, ID', 5],
  ['1100030', 'District of Columbia Public Schools', 'Washington, DC', 6],
];
/** Each district's first school's place, and what the rest are near. */
const at = (district: number): { lat: number; lon: number } => ({
  lat: 35 + district,
  lon: -80 - district,
});

const place = (
  id: string,
  name: string,
  sub: string,
  state: string,
  weight: number,
  lat = 40,
  lon = -90,
): SearchRecord => ({ kind: 'city', id, name, sub, state, lat, lon, weight });
const zip = (id: string, sub: string, state: string, lat: number, lon: number): SearchRecord => ({
  ...place(id, id, sub, state, 1, lat, lon),
  kind: 'zip',
});

const engine = new SearchEngine(
  loadIndex(
    encodeIndex([
      ...DISTRICTS.map(([id, name, sub, schools], i): SearchRecord => ({
        kind: 'district',
        id,
        name,
        sub,
        state: sub.slice(-2),
        ...at(i),
        weight: schools,
      })),
      place('3651000', 'New York', 'New York', 'NY', 8_000_000, 40.66, -73.94),
      place('1150000', 'Washington', 'District of Columbia', 'DC', 680_000),
      place('0820000', 'Denver', 'Colorado', 'CO', 720_000),
      place('4260000', 'Philadelphia', 'Pennsylvania', 'PA', 1_600_000),
      place('3458350', 'Phillipsburg', 'New Jersey', 'NJ', 15_000),
      place('2938000', 'Kansas City', 'Missouri', 'MO', 508_000),
      place('2036000', 'Kansas City', 'Kansas', 'KS', 156_000),
      place('1836003', 'Indianapolis city (balance)', 'Indiana', 'IN', 880_000),
      place('3909288', 'Brooklyn', 'Ohio', 'OH', 11_000),
      place('2044250', 'Manhattan', 'Kansas', 'KS', 54_000),
      place('1825000', 'Fort Wayne', 'Indiana', 'IN', 264_000, 41.09, -85.14),
      place('2965000', 'St. Louis', 'Missouri', 'MO', 300_000, 38.64, -90.24),
      place('4900000', 'Fort Wayne', 'Utah', 'UT', 10, 41.09, -85.14),
      zip('46802', 'Indiana', 'IN', 41.07, -85.15),
      zip('63101', 'Missouri', 'MO', 38.63, -90.19),
      zip('11201', 'New York', 'NY', 40.69, -73.99),
      zip('12345', 'New York', 'NY', 42.8, -73.9),
    ]).bytes,
  ),
);

/** Schools with an address, near the ZIP codes: town, state, ZIP code, place. */
const ADDRESSED: readonly (readonly [string, string, string, number, number])[] = [
  ['NEW HAVEN', 'IN', '46774', 41.071, -85.151],
  ['FORT WAYNE', 'IN', '46802', 41.08, -85.16],
  ['SAINT LOUIS', 'MO', '63101', 38.631, -90.191],
  ['BROOKLYN', 'NY', '11201', 40.691, -73.991],
];

const schools = [
  ...DISTRICTS.flatMap(([, , , count], district) =>
    Array.from({ length: count }, () => ({ district, ...at(district) })),
  ),
  ...ADDRESSED.map(([, , , lat, lon]) => ({ district: -1, lat, lon })),
];
const directory = createDirectory(
  {
    schema_version: 1,
    generated_on: '2026-10-14',
    count: schools.length,
    ids: schools.map((_, i) => `18000000${String(1000 + i)}`),
    names: schools.map((_, i) => `School ${String(i)}`),
    districts: { ids: DISTRICTS.map(([id]) => id), names: DISTRICTS.map(([, name]) => name) },
  } as unknown as SchoolDirectoryMeta,
  {
    lngLat: Float64Array.from(schools.flatMap(({ lat, lon }) => [lon, lat])),
    district: Int32Array.from(schools.map(({ district }) => district)),
    kind: new Uint8Array(schools.length),
  },
);

const finder: Finder = {
  lookup: (text) => Promise.resolve(text.trim() === '' ? null : engine.search(text, 16)),
  directory: () => Promise.resolve(directory),
  school: (id) => {
    const own = ADDRESSED[directory.schoolIndex(id) - (schools.length - ADDRESSED.length)];
    if (own === undefined) return Promise.reject(new Error('no answer'));
    const [city, state, zip] = own;
    return Promise.resolve({ city, state, zip } as SchoolRecord);
  },
};
const rows = async (text: string, find = finder): Promise<string[]> =>
  ((await rowsFor(text, find)) ?? ['none']).map((row) =>
    typeof row === 'string' ? row : `${row.name} / ${row.sub}`,
  );

describe('the letters of a district', () => {
  it('show every district known by them, with its town, the biggest first', async () => {
    const all = [
      'Chicago Public Schools District 299 / Chicago, IL',
      'Cincinnati Public Schools / Cincinnati, OH',
      'Columbia 93 / Columbia, MO',
      'Cranston / Cranston, RI',
    ];
    for (const text of ['CPS', 'cps', ' cps ', 'cps schools']) {
      expect((await rows(text)).slice(0, 4)).toEqual(all);
    }
  });

  it('with a town or a state show the ones there', async () => {
    expect(await rows('cps cincinnati')).toEqual(['Cincinnati Public Schools / Cincinnati, OH']);
    expect(await rows('Chicago CPS')).toEqual([
      'Chicago Public Schools District 299 / Chicago, IL',
    ]);
    expect((await rows('fcps va'))[0]).toBe('Fairfax County Public Schools / Falls Church, VA');
    expect((await rows('FCPS Maryland'))[0]).toBe(
      'Frederick County Public Schools / Frederick, MD',
    );
    // A name with other words in it is the search's own.
    expect(await rows('cps transition center')).toEqual([]);
  });

  it('are found with a sign in them, and where the name starts like a state', async () => {
    for (const text of ['U-46', 'u46', 'District U-46']) {
      expect(await rows(text)).toEqual(['SD U-46 / Elgin, IL']);
    }
  });

  it('leave the search as it is where the directory did not load', async () => {
    const without = { ...finder, directory: () => Promise.resolve(null) };
    expect(await rows('cps', without)).toEqual([]);
    expect((await rows('philly', without))[0]).toBe('Philadelphia / Pennsylvania');
  });
});

describe('the name of a district the directory writes another way', () => {
  const denver = 'Denver School District / Denver, CO';
  const westAda = 'West Ada School District / Meridian, ID';
  const dc = 'D.C. Public Schools / Washington, DC';
  const washington = 'Washington, D.C. / District of Columbia';

  it('finds it with any word for schools, before the town', async () => {
    for (const text of [
      'denver schools',
      'Denver Public Schools',
      'denver school district',
      'denver public schools co',
      'Denver schools, Colorado',
    ]) {
      expect((await rows(text))[0]).toBe(denver);
    }
    for (const text of ['west ada schools', 'West Ada School District', 'west ada idaho']) {
      expect((await rows(text))[0]).toBe(westAda);
    }
    for (const text of ['dc schools', 'DC Public Schools', 'd.c. public schools']) {
      expect((await rows(text)).slice(0, 2)).toEqual([dc, washington]);
    }
    expect((await rows('Washington, D.C. public schools'))[0]).toBe(dc);
  });

  it('alone finds it only where no town has it', async () => {
    expect((await rows('west ada'))[0]).toBe(westAda);
    expect((await rows('denver'))[0]).toBe('Denver / Colorado');
    expect((await rows('dc'))[0]).toBe(washington);
  });

  it('is not it in another state, or with other words', async () => {
    expect(await rows('denver schools pa')).not.toContain(denver);
    expect(await rows('denver public library')).not.toContain(denver);
  });

  it('is how its row is named however it was found', async () => {
    expect((await rows('joint school district no. 2'))[0]).toBe(westAda);
    expect((await rows('dcps'))[0]).toBe(dc);
  });

  it('leaves the search as it is where the directory did not load', async () => {
    const without = { ...finder, directory: () => Promise.resolve(null) };
    expect((await rows('dc schools', without))[0]).toBe(washington);
  });
});

describe('the number of a district', () => {
  it('shows the districts of that number, the biggest first', async () => {
    const both = ['Township HSD 211 / Palatine, IL', 'Scales Mound CUSD 211 / Scales Mound, IL'];
    for (const text of ['District 211', 'district #211', 'Dist. 211', 'D211', 'D-211']) {
      expect((await rows(text)).slice(0, 2)).toEqual(both);
    }
    expect((await rows('Scales Mound District 211'))[0]).toBe(both[1]);
    expect((await rows('District 20'))[0]).toMatch(/^Academy School District No\. 20/u);
  });

  it('is Kansas’s after USD and Minnesota’s after ISD, whose names do not say it', async () => {
    expect(await rows('USD 259')).toEqual(['Wichita / Wichita, KS']);
    expect(await rows('usd259')).toEqual(['Wichita / Wichita, KS']);
    expect((await rows('ISD 196'))[0]).toBe('Rosemount-Apple Valley-Eagan / Rosemount, MN');
    expect((await rows('District 196'))[0]).toBe('Rosemount-Apple Valley-Eagan / Rosemount, MN');
    expect(await rows('USD 211')).not.toContain('Township HSD 211 / Palatine, IL');
  });
});

describe('a town by its short name', () => {
  it('comes first, by the name in use', async () => {
    for (const [text, first] of [
      ['nyc', 'New York City / New York'],
      ['NYC DOE', 'New York City / New York'],
      ['NYC schools', 'New York City / New York'],
      ['dc', 'Washington, D.C. / District of Columbia'],
      ['D.C.', 'Washington, D.C. / District of Columbia'],
      ['philly', 'Philadelphia / Pennsylvania'],
      ['indy', 'Indianapolis / Indiana'],
      ['kc ks', 'Kansas City / Kansas'],
    ] as const) {
      expect((await rows(text))[0]).toBe(first);
    }
    expect((await rows('kc')).slice(0, 2)).toEqual([
      'Kansas City / Missouri',
      'Kansas City / Kansas',
    ]);
  });

  it('is a borough of New York City before a town of its name, which stays below', async () => {
    expect(await rows('Brooklyn')).toEqual(['Brooklyn / New York', 'Brooklyn / Ohio']);
    expect(await rows('manhattan')).toEqual(['Manhattan / New York', 'Manhattan / Kansas']);
    for (const text of ['bronx', 'the Bronx', 'Bronx, NY', 'bronx new york']) {
      expect(await rows(text)).toEqual(['Bronx / New York']);
    }
    expect((await rows('staten island'))[0]).toBe('Staten Island / New York');
    expect((await rows('Queens NY'))[0]).toBe('Queens / New York');
    // Another state's is what it says.
    expect(await rows('brooklyn oh')).toEqual(['Brooklyn / Ohio']);
    expect(await rows('Manhattan, Kansas')).toEqual(['Manhattan / Kansas']);
  });

  it('gives each row an id of its own', async () => {
    const ids = ((await rowsFor('brooklyn', finder)) ?? []).map(({ id }) => id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe('a ZIP code', () => {
  it('is its town, by the address of a school with that code, never the number', async () => {
    // The nearest school is in the next town.
    for (const text of ['46802', ' 46802 ', '46802-1234']) {
      expect(await rows(text)).toEqual(['Fort Wayne / Indiana']);
    }
    // As the index spells it.
    expect(await rows('63101')).toEqual(['St. Louis / Missouri']);
  });

  it('is its own place under the town’s name where the search has no such town', async () => {
    const [row] = (await rowsFor('11201', finder)) ?? [];
    expect(row).toMatchObject({ name: 'Brooklyn', sub: 'New York' });
    expect(row?.hit).toMatchObject({ kind: 'city', state: 'NY', lat: 40.69, lon: -73.99 });
  });

  it('is no match where it is not one, or its town cannot be read', async () => {
    expect(await rows('00000')).toEqual([]);
    const silent = { ...finder, school: () => Promise.reject(new Error('no answer')) };
    expect(await rows('46802', silent)).toEqual([]);
  });
});

describe('a text', () => {
  it('that is no short name has the search’s own rows, in its order', async () => {
    for (const text of ['philidelphia', 'fort wane', 'phill', 'kansas city', 'cincinatti', 'the']) {
      const results = engine.search(text, 16);
      const plain = [...results.cities, ...results.schools].map(({ id }) => id);
      const got = ((await rowsFor(text, finder)) ?? []).map(({ hit }) => hit.id);
      expect([...got].sort()).toEqual(plain.sort());
    }
  });

  it('given up for a newer one has none, whichever of its lookups that ended', async () => {
    for (const last of [0, 1, 2]) {
      let asked = 0;
      const lookup: Finder['lookup'] = (text) =>
        asked++ < last ? finder.lookup(text) : Promise.resolve(null);
      expect(await rowsFor('cps', { ...finder, lookup })).toBeNull();
      expect(asked).toBe(last + 1);
    }
  });
});

describe('a text with no rows', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is asked for again, less and less often, until the search answers', async () => {
    vi.useFakeTimers();
    const got: unknown[] = [];
    let asked = 0;
    const ask = vi.fn(() => Promise.resolve(++asked < 3 ? null : []));
    const done = untilFound(
      ask,
      () => true,
      (rows) => got.push(rows),
    );
    await vi.advanceTimersByTimeAsync(999);
    expect(got).toEqual([null]);
    await vi.advanceTimersByTimeAsync(1);
    expect(got).toEqual([null, null]);
    await vi.advanceTimersByTimeAsync(2000);
    await done;
    expect(got).toEqual([null, null, []]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it('is asked for no more once a newer one is typed', async () => {
    vi.useFakeTimers();
    let current = true;
    const ask = vi.fn(() => Promise.resolve(null));
    const onRows = vi.fn();
    const done = untilFound(ask, () => current, onRows);
    await vi.advanceTimersByTimeAsync(10);
    current = false;
    await vi.advanceTimersByTimeAsync(5000);
    await done;
    expect(ask).toHaveBeenCalledTimes(1);
    expect(onRows).toHaveBeenCalledTimes(1);
  });
});
