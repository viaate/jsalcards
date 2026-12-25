/**
 * What the post page calls a town and a district, and which districts a closings post names. The
 * places round Elmford, their closings and their chances are invented for these tests.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import {
  DISTRICT_NAMES,
  districtName,
  pictureWords,
  postText,
  replyText,
  townName,
  wordsOf,
} from '../../copy-post';
import type { ChanceStory, ClosingsStory } from '../../copy-post';
import { KIND_FLAGS } from '../../data/details-format';
import { createDirectory } from '../../data/directory';
import type { Directory } from '../../data/directory';
import type {
  ClosingsFile,
  DirectoryStamp,
  PredictionsFile,
  SchoolDirectoryMeta,
} from '../../types/generated';
import { bestKnown, foundFor, townTag } from '../find';
import { nameOf } from '../names';
import { storiesFor } from '../story';
import type { Stories } from '../story';

/** Three whose words another district of their state shares, so their short names keep their numbers. */
vi.mock('virtual:snowlight/district-names', () => ({
  ALIKE_DISTRICTS: ['1720580', '4503360', '2700025'],
}));

/** Made-up accounts, "Of" and the district's NCES id, for all but the one named "none". */
vi.mock('../accounts', () => ({
  accountOf: (id: string) => (id === '1801999' ? null : `Of${id}`),
}));

const STORM = readFileSync(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../../pipeline/snowlight/social/storm.py',
  ),
  'utf8',
);
/** One of storm.py's tables, as it is written there. */
function table(name: string, close: string): string {
  const from = STORM.indexOf(`\n${name}: Final`);
  expect(from).toBeGreaterThan(0);
  return STORM.slice(from, STORM.indexOf(`\n${close}`, from + 1));
}

const [CLOSED, DELAYED, REMOTE] = [0, 1, 2];
const DAY = '2027-01-07';
const MORNING = new Date('2027-01-07T11:40:00Z');
const EVENING = new Date('2027-01-06T22:10:00Z');
const SPOT = { lat: 41, lon: -85 };
/** Some minutes before a time, as the live files write it. */
const before = (now: Date, minutes: number): string =>
  new Date(now.getTime() - minutes * 60_000).toISOString().replace('.000Z', 'Z');

const times = (count: number, status: number | null = null): (number | null)[] =>
  Array.from({ length: count }, () => status);

/** A made-up district: its schools each with a status (null for an open one), and its chance. */
interface Made {
  readonly name: string;
  readonly id?: string;
  readonly schools: readonly (number | null)[];
  /** More of its schools, a county away. */
  readonly far?: readonly (number | null)[];
  /** How many online ones it has, open. */
  readonly online?: number;
  readonly chance?: number;
}
/** Every school of the made-up districts, in the directory's order. */
function schoolsOf(districts: readonly Made[]) {
  return districts.flatMap(({ schools, far = [], online = 0 }, district) => [
    ...schools.map((status) => ({ district, status, lon: SPOT.lon, kind: 0 })),
    ...far.map((status) => ({ district, status, lon: SPOT.lon + 1, kind: 0 })),
    ...times(online).map((status) => ({
      district,
      status,
      lon: SPOT.lon,
      kind: KIND_FLAGS.virtual,
    })),
  ]);
}

function directoryOf(districts: readonly Made[]): Directory {
  const schools = schoolsOf(districts);
  const meta = {
    schema_version: 1,
    generated_on: '2026-10-14',
    count: schools.length,
    ids: schools.map((_, i) => `18000000${String(1000 + i)}`),
    names: schools.map((_, i) => `School ${String(i)}`),
    districts: {
      ids: districts.map(({ id }, i) => id ?? `180${String(1000 + i)}`),
      names: districts.map(({ name }) => name),
    },
  } as unknown as SchoolDirectoryMeta;
  return createDirectory(meta, {
    lngLat: Float64Array.from(schools.flatMap(({ lon }, i) => [lon, SPOT.lat + i / 10_000])),
    district: Int32Array.from(schools.map(({ district }) => district)),
    kind: Uint8Array.from(schools.map(({ kind }) => kind)),
  });
}

/** What the page tells of a town amid these districts, at `now`. */
function toldOf(
  districts: readonly Made[],
  now = MORNING,
  town: { readonly name: string; readonly state: string } = { name: 'Elmford', state: 'IN' },
  school: Parameters<typeof storiesFor>[0]['school'] = null,
): Stories {
  const directory = directoryOf(districts);
  const stamp: DirectoryStamp = {
    generated_on: '2026-10-14',
    schools: directory.count,
    districts: districts.length,
  };
  const lit = schoolsOf(districts).flatMap(({ status }, school) =>
    status === null ? [] : [{ status, school }],
  );
  const timed = lit.filter(({ status }) => status === DELAYED);
  const closings = {
    schema_version: 1,
    generated_at: before(now, 4),
    directory: stamp,
    days: [
      {
        day: DAY,
        gaps: lit.map(({ school }, i) => school - (lit[i - 1]?.school ?? -1) - 1),
        statuses: lit.map(({ status }) => status),
        announced: lit.map(() => 60),
        reasons: lit.map(() => 0),
        shifts: timed.map(() => 120),
        clocks: timed.map(() => null),
        manual: [],
        details: [],
      },
    ],
  } as unknown as ClosingsFile;
  const none = { state: 'no_threat' };
  const predictions = {
    schema_version: 1,
    generated_at: before(now, 20),
    days: ['2027-01-06', DAY],
    directory: stamp,
    zones: ['America/New_York'],
    districts: districts.map(({ chance }, district) => ({
      district,
      neighbors: [],
      time_zone: 'America/New_York',
      days: [
        none,
        chance === undefined
          ? none
          : {
              state: 'forecast',
              p_no_school: chance,
              p_delay: 0.05,
              reasons: [0],
              why: {
                base: {
                  kind: 'alert',
                  points: 30,
                  alert: 'winter_storm_warning',
                  borrowed: false,
                  live: false,
                },
                reasons: [],
              },
            },
      ],
    })),
    schools: [],
    outlooks: [],
  } as unknown as PredictionsFile;
  const hit = { kind: 'city', id: '1', state: town.state, ...SPOT } as const;
  const found = foundFor(directory, hit, { name: town.name, sub: '' }, true);
  if (found === null) throw new Error('no schools');
  const live = { closings, covered: null, predictions };
  return storiesFor({ directory, live, now, school, ...found });
}
const closingsOf = (...args: Parameters<typeof toldOf>): ClosingsStory => {
  const story = toldOf(...args).closings?.story;
  if (story === undefined) throw new Error('no closings');
  return story;
};
const chanceOf = (...args: Parameters<typeof toldOf>): ChanceStory => {
  const story = toldOf(...args).chance?.story;
  if (story === undefined) throw new Error('no chance');
  return story;
};

const story = <T>(told: { readonly story: T } | null): T => {
  if (told === null) throw new Error('nothing told');
  return told.story;
};

describe('the districts a closings post names', () => {
  const closed: Made = { name: 'Birch Community Schools', schools: times(6, CLOSED) };
  const delayed: Made = { name: 'Oak Community Schools', schools: times(5, DELAYED) };
  const remote: Made = { name: 'Pine Community Schools', schools: times(4, REMOTE) };

  it('are those with the status it counts, however big the others are', () => {
    const more = { name: 'Ash Community Schools', schools: times(3, CLOSED) };
    const story = closingsOf([delayed, more, remote, closed]);
    expect(story.counts).toEqual([9, 5, 4, 0]);
    expect(story.districts).toEqual(['Birch', 'Ash']);
    expect(postText(story)).toContain(
      '• 9 schools closed (50% of area schools)\n• 5 delayed\n• 4 remote\n• Includes Birch and Ash\n',
    );
  });

  it('have it whole: not one school of theirs is told otherwise, nor many not at all', () => {
    const mixed = { name: 'Ash Community Schools', schools: [...times(9, CLOSED), DELAYED] };
    const partly = { name: 'Elm Community Schools', schools: [...times(8, CLOSED), ...times(2)] };
    const nearly = { name: 'Fir Community Schools', schools: [...times(9, CLOSED), null] };
    expect(closingsOf([mixed, partly, nearly, closed]).districts).toEqual(['Fir', 'Birch']);
  });

  it('have it in the schools past the area too, the online ones aside', () => {
    const ash = { name: 'Ash Community Schools', schools: times(4, CLOSED) };
    expect(closingsOf([closed, { ...ash, far: times(4) }]).districts).toEqual(['Birch']);
    expect(closingsOf([closed, { ...ash, far: [REMOTE] }]).districts).toEqual(['Birch']);
    expect(closingsOf([closed, { ...ash, far: [CLOSED], online: 3 }]).districts).toEqual([
      'Birch',
      'Ash',
    ]);
  });

  it('are none where no district has it whole, and the post has no such line', () => {
    const story = closingsOf([
      { name: 'Ash Community Schools', schools: [...times(9, CLOSED), ...times(9)] },
      { name: 'Elm Community Schools', schools: [...times(8, CLOSED), ...times(3, DELAYED)] },
    ]);
    expect(story.districts).toEqual([]);
    expect(postText(story)).not.toContain('Includes');
  });

  it('come with their accounts, in the same order', () => {
    const more = { name: 'Ash Community Schools', id: '1801999', schools: times(3, CLOSED) };
    const told = toldOf([delayed, more, remote, closed]).closings;
    expect(told?.story.districts).toEqual(['Birch', 'Ash']);
    expect(told?.accounts).toEqual(['Of1801003', null]);
    expect(wordsOf('post', story(told)).named).toBeGreaterThanOrEqual(2);
    expect(wordsOf('reply', story(told)).named).toBe(0);
    // One clear district: its own, in every kind of words.
    const one = toldOf([closed]).closings;
    expect(one?.accounts).toEqual(['Of1801000']);
    expect([wordsOf('post', story(one)).named, wordsOf('reply', story(one)).named]).toEqual([1, 1]);
    const open = [
      { ...closed, schools: times(6), chance: 0.4 },
      { ...more, schools: times(3), chance: 0.5 },
    ];
    const chances = toldOf(open, EVENING).chance;
    expect(chances?.story.districts.map(({ name }) => name)).toEqual(['Birch', 'Ash']);
    expect(chances?.accounts).toEqual(['Of1801000', null]);
  });

  it('are at most three, the most schools first', () => {
    const four = [3, 6, 5, 4].map((count, i) => ({
      name: `${['Ash', 'Birch', 'Oak', 'Pine'][i] ?? ''} Community Schools`,
      schools: times(count, CLOSED),
    }));
    expect(closingsOf(four).districts).toEqual(['Birch', 'Oak', 'Pine']);
  });

  it('say the state of one across the line with the same name', () => {
    const own = { name: 'Elmford Community Schools', schools: times(6, CLOSED) };
    const other = { name: 'Elmford City', id: '3901000', schools: times(5, CLOSED) };
    const twins = [own, { ...other, name: 'Elmford Community Schools' }];
    expect(closingsOf(twins).districts).toEqual(['Elmford', 'Elmford (Ohio)']);
    // The town's own name, on a district that is not in its state.
    const alone = [{ ...own, name: 'Birch Community Schools' }, twins[1] ?? own];
    expect(closingsOf(alone).districts).toEqual(['Birch', 'Elmford (Ohio)']);
    expect(closingsOf([closed, { ...remote, id: '3901000' }]).districts).toEqual(['Birch']);
  });

  it('say both schools of two', () => {
    const two = closingsOf([{ ...closed, schools: times(2, CLOSED) }]);
    expect(postText(two)).toContain('• Birch: both schools closed\n');
    const three = closingsOf([{ ...closed, schools: times(3, CLOSED) }]);
    expect(postText(three)).toContain('• Birch: all 3 schools closed\n');
  });
});

describe('the schools here with no closings post', () => {
  const on = { day: DAY, when: 'today' } as const;
  const birch = (...lit: number[]): Made => ({
    name: 'Birch Community Schools',
    schools: [...lit, ...times(20 - lit.length)],
  });
  const oak: Made = { name: 'Oak Community Schools', schools: times(20), chance: 0.6 };

  it('are counted where one or two of them show a status', () => {
    const one = toldOf([birch(CLOSED), oak]);
    expect(one.closings).toBeNull();
    expect(one.here).toEqual({ school: null, few: { counts: [1, 0, 0, 0], ...on } });
    // It is the page's to say: the words of the chance have none of it.
    expect(story(one.chance)).not.toHaveProperty('few');
    const two = toldOf([birch(CLOSED, DELAYED), oak]).here;
    expect(two.few).toEqual({ counts: [1, 1, 0, 0], ...on });
    expect(toldOf([birch(CLOSED), oak], EVENING).here.few).toEqual({
      counts: [1, 0, 0, 0],
      day: DAY,
      when: 'tomorrow',
    });
  });

  it('are none where none of them does, and not told where there is a post', () => {
    expect(toldOf([birch(), oak]).here.few).toBe('none');
    const three = toldOf([birch(CLOSED, CLOSED, CLOSED), oak]);
    expect(three.closings).not.toBeNull();
    expect(three.here.few).toBeNull();
    // One of a small place's is enough for a post.
    expect(toldOf([birch(CLOSED)]).here.few).toBeNull();
  });

  it('have the picked one’s own status beside them, where it shows one', () => {
    const named = { name: 'Elmford Day School' };
    const here = (at: number, ...lit: number[]) =>
      toldOf([birch(...lit), oak], MORNING, undefined, { at, ...named }).here;
    expect(here(1, CLOSED, REMOTE)).toEqual({
      school: { ...named, status: REMOTE, ...on },
      few: { counts: [1, 0, 1, 0], ...on },
    });
    expect(here(2, CLOSED, REMOTE).school).toBeNull();
    expect(here(0, CLOSED, CLOSED, CLOSED)).toEqual({
      school: { ...named, status: CLOSED, ...on },
      few: null,
    });
  });
});

describe('New York City', () => {
  const part = (number: number, count: number, status: number | null, chance = 0.2): Made => ({
    name: `NEW YORK CITY GEOGRAPHIC DISTRICT #${String(number).padStart(2)}`,
    id: `36${String(10_000 + number)}`,
    schools: times(count, status),
    chance,
  });
  const town = { name: 'New York', state: 'NY' };
  const beside: Made = { name: 'Birch Community Schools', schools: times(5), chance: 0.5 };

  it('is one district of the numbered ones, with the lower middle of their chances', () => {
    const story = chanceOf(
      [
        part(1, 4, null),
        part(2, 3, null, 0.9),
        part(3, 5, null, 0.4),
        part(4, 2, null, 0.6),
        beside,
      ],
      EVENING,
      town,
    );
    // 14 schools: the 7th of them, from the lowest chance up, has 40%.
    expect(story.districts).toEqual([
      { name: 'New York City', number: '40' },
      { name: 'Birch', number: '50' },
    ]);
    expect(postText(story)).toMatch(
      /^New York City area: 40 to 50% chance of a snow day tomorrow\n\n• New York City 40%, Birch 50%\n/u,
    );
    expect(replyText(story)).toMatch(/^Schools in the New York City area have a 40 to 50% chance/u);
    expect(pictureWords(story).place).toBe('New York City area');
    expect(postText(story)).toContain('\n#NYwx #NYC #SnowDay');
  });

  it('is named once, and only when all of it has the status', () => {
    const next = { ...beside, schools: times(5, CLOSED) };
    const parts = [part(1, 4, CLOSED), part(2, 3, CLOSED), part(3, 5, CLOSED)];
    expect(closingsOf([...parts, next], MORNING, town).districts).toEqual([
      'New York City',
      'Birch',
    ]);
    const one = [part(1, 4, CLOSED), part(2, 3, DELAYED), part(3, 5, CLOSED)];
    expect(closingsOf([...one, next], MORNING, town).districts).toEqual(['Birch']);
  });
});

describe('the name of a town', () => {
  it.each([
    // A city joined with its county is the part before it.
    ['Louisville/Jefferson County metro government (balance)', 'KY', 'Louisville'],
    ['Nashville-Davidson metropolitan government (balance)', 'TN', 'Nashville'],
    ['Indianapolis city (balance)', 'IN', 'Indianapolis'],
    ['Augusta-Richmond County consolidated government (balance)', 'GA', 'Augusta'],
    ['Athens-Clarke County unified government (balance)', 'GA', 'Athens'],
    ['Milford city (balance)', 'CT', 'Milford'],
    ['Butte-Silver Bow (balance)', 'MT', 'Butte'],
    ['Macon-Bibb County', 'GA', 'Macon'],
    // One known by another name says it.
    ['San Buenaventura (Ventura)', 'CA', 'Ventura'],
    ['El Paso de Robles (Paso Robles)', 'CA', 'Paso Robles'],
    // By hand.
    ['Boise City', 'ID', 'Boise'],
    ['Lexington-Fayette', 'KY', 'Lexington'],
    ['New York', 'NY', 'New York City'],
    ['Washington', 'DC', 'Washington, D.C.'],
  ])('is the one in use: %s, %s', (name, state, inUse) => {
    expect(townName(name, state)).toBe(inUse);
    // Said once, it stays.
    expect(townName(inUse, state)).toBe(inUse);
  });

  it.each([
    ['Oklahoma City', 'OK'],
    ['Kansas City', 'MO'],
    ['Kansas City', 'KS'],
    ['Garden City', 'KS'],
    ['Iowa City', 'IA'],
    ['Salt Lake City', 'UT'],
    ['Boise City', 'OK'],
    ['Winston-Salem', 'NC'],
    ['Washington', 'PA'],
    ['Chapel Hill', 'NC'],
  ])('is left alone where it is in use: %s, %s', (name, state) => {
    expect(townName(name, state)).toBe(name);
  });

  it('is what the words, the tag and the picture say', () => {
    const schools = times(4, CLOSED);
    const legal = { name: 'Louisville/Jefferson County metro government (balance)', state: 'KY' };
    const story = closingsOf([{ name: 'Birch County', schools }], MORNING, legal);
    expect(postText(story)).toMatch(/^Louisville, Kentucky: school closings today\n/u);
    expect(postText(story)).toContain('• Birch County: all 4 schools closed\n');
    expect(postText(story)).toContain('\n#KYwx #Louisville #BirchCounty ');
    expect(replyText(story)).toMatch(/^Louisville \(Birch County district\): 4 schools closed/u);
    expect(pictureWords(story)).toMatchObject({
      place: 'Louisville, Kentucky',
      of: 'All of the Birch County district',
    });
  });

  it("stands with no state after it where it is the state's own", () => {
    const capital = { name: 'Washington', state: 'DC' };
    const story = chanceOf(
      [{ name: 'District of Columbia Public Schools', schools: times(4), chance: 0.4 }],
      EVENING,
      capital,
    );
    expect(postText(story)).toMatch(/^Washington, D\.C\.: 40% chance of a snow day tomorrow\n/u);
    const picked = { ...story, place: 'District of Columbia', district: null };
    expect(postText(picked)).toMatch(/^District of Columbia: 40% chance of a snow day tomorrow\n/u);
  });

  it("is never the whole city for D.C.'s own schools", () => {
    const name = 'District of Columbia Public Schools';
    const own = { name, id: '1100030', schools: times(4, CLOSED) };
    const story = closingsOf([own], MORNING, { name: 'Washington', state: 'DC' });
    expect(postText(story)).toMatch(/^Washington, D\.C\.: school closings today\n/u);
    expect(postText(story)).toContain('• D.C. Public Schools: all 4 schools closed\n');
    expect(postText(story)).toContain('\n#DCwx #WashingtonDC #DCPublicSchools ');
    expect(replyText(story)).toMatch(
      /^Washington, D\.C\. \(D\.C\. Public Schools\): 4 schools closed/u,
    );
    expect(pictureWords(story).of).toBe('All of D.C. Public Schools');
    // The district itself, picked in the search.
    const picked = { ...story, place: 'D.C. Public Schools', district: null };
    expect(postText(picked)).toMatch(/^D\.C\. Public Schools: school closings today\n/u);
  });

  it('tells which town is the best known of its name', () => {
    const nashville = {
      id: '1',
      name: 'Nashville-Davidson metropolitan government (balance)',
      state: 'TN',
    };
    const small = { id: '2', name: 'Nashville', state: 'IN' };
    expect(bestKnown([nashville, small], nashville)).toBe(true);
    expect(bestKnown([nashville, small], small)).toBe(false);
    const boise = { id: '3', name: 'Boise City', state: 'ID' };
    const panhandle = { id: '4', name: 'Boise City', state: 'OK' };
    expect(bestKnown([boise, panhandle], boise)).toBe(true);
    expect(bestKnown([boise, panhandle], panhandle)).toBe(false);
    // The search's exact match comes first; the one people mean is the other.
    const iowa = { id: '5', name: 'Ventura', state: 'IA' };
    const california = { id: '6', name: 'San Buenaventura (Ventura)', state: 'CA' };
    expect(bestKnown([iowa, california], iowa)).toBe(false);
    expect(bestKnown([iowa, california], california)).toBe(false);
    expect(bestKnown([], small)).toBe(false);
  });
});

describe('the name of a district', () => {
  it.each([
    ['1720580', 'JOLIET PSD 86', 'Joliet District 86'],
    ['4503360', 'Richland 01', 'Richland District 1'],
    ['2700025', 'Intermediate School District 287', 'Intermediate District 287'],
    ['2311520', 'RSU 03/MSAD 03', 'RSU 3/MSAD 3'],
    ['2314773', 'RSU 21', 'RSU 21'],
    ['1805670', 'MSD LAWRENCE TOWNSHIP', 'Lawrence Township'],
    ['3600089', 'BROOKLYN CHARTER SCHOOL (THE)', 'Brooklyn Charter School'],
    ['1800001', 'Birch Community Schools', 'Birch'],
  ])('is the one in use, a number said to be its own: %s, %s', (id, name, said) => {
    const one = directoryOf([{ name, id, schools: [null] }]);
    expect(nameOf(one, 0)).toBe(said);
  });

  it('reads in a sentence', () => {
    const story = closingsOf([{ name: 'JOLIET PSD 86', id: '1720580', schools: times(3, CLOSED) }]);
    expect(replyText(story)).toMatch(/^Elmford \(Joliet District 86\): 3 schools closed/u);
    expect(pictureWords(story).of).toBe('All of Joliet District 86');
    const { of } = pictureWords({ ...story, schools: 9 });
    expect(of).toBe('Joliet District 86');
  });

  it("is the automatic posts' own where the directory's says no place", () => {
    const pairs = [...table('KNOWN_AS', '}').matchAll(/"(\d{7})": "([^"]+)"/gu)];
    expect(Object.fromEntries(pairs.map(([, id, name]) => [id, name]))).toEqual(DISTRICT_NAMES);
    for (const [, id, name] of pairs) expect(districtName(id ?? '', 'Joint 2')).toBe(name);
  });
});

describe('the tag of a town', () => {
  it("has its state's letters for every name on the automatic posts' list", () => {
    const names = [...table('TWIN_CITIES', '"""').matchAll(/"([^"]+)"/gu)].map(([, name]) => name);
    expect(names.length).toBeGreaterThanOrEqual(68);
    const bare = names.filter((name) => townTag(name ?? '', 'ZZ', true)?.endsWith('ZZ') !== true);
    expect(bare).toEqual([]);
  });

  it.each([
    ['Greece', 'NY'],
    ['Poland', 'OH'],
    ['Mexico', 'MO'],
    ['Paris', 'TX'],
    ['Normal', 'IL'],
    ['Liberty', 'MO'],
    ['Surprise', 'AZ'],
    ['Indiana', 'PA'],
  ])('has them where the name is a country, another place or a word: %s, %s', (name, state) => {
    expect(townTag(name, state, true)).toBe(`#${name}${state}`);
  });

  it('is of the name in use', () => {
    expect(townTag('Boise City', 'ID', true)).toBe('#Boise');
    expect(townTag('Augusta-Richmond County consolidated government (balance)', 'GA', true)).toBe(
      '#AugustaGA',
    );
    expect(townTag('Kansas City', 'MO', true)).toBe('#KansasCity');
    expect(townTag('Kansas City', 'KS', false)).toBe('#KansasCityKS');
    expect(townTag('Washington', 'DC', true)).toBe('#WashingtonDC');
    expect(townTag('New York', 'NY', true)).toBe('#NYC');
  });
});
