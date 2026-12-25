// @vitest-environment node
/**
 * Planning a day's reels (video/reels.ts): which areas get one, when it goes out, what is written
 * under it and the hashtags that place it. Every day, school and count here is made up.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { BAR, LATES, choose, hardest } from '../video/area.ts';
import type { Choice } from '../video/area.ts';
import {
  MOST_TAGS,
  TWIN_CITIES,
  captionOf,
  cityTag,
  sentences,
  stateTag,
  tagsOf,
} from '../video/caption.ts';
import { dayIn } from '../video/day.ts';
import type { Day } from '../video/day.ts';
import { REGIONS, placeOf } from '../video/place.ts';
import { CLOSED, LATE } from '../video/record.ts';
import type { Shown } from '../video/record.ts';
import { STATES } from '../src/search/states.ts';
import { citiesOf, townsOf } from '../video/towns.ts';
import type { City, Row } from '../video/towns.ts';
import { dayToPlan, isTold, lastTold, outAt, tooSoon } from '../video/when.ts';

/** The house style, a plain Node module (src/copy.test.ts). */
const checkCopy = pathToFileURL(resolve(import.meta.dirname, '../scripts/check-copy.mjs')).href;
const { problems } = (await import(/* @vite-ignore */ checkCopy)) as {
  problems: (text: string) => string[];
};

const DAY = '2027-02-03';

/** Public school ids name their state by its FIPS code; a private one here is on no map. */
const FIPS: Readonly<Record<string, string>> = {
  AR: '05', CO: '08', CT: '09', IN: '18', KY: '21', MA: '25', ME: '23', MI: '26', MO: '29',
  NH: '33', NV: '32', OH: '39', RI: '44', TX: '48', VT: '50', WA: '53', WI: '55',
}; // prettier-ignore

/** `count` schools of `state`, in `districts` districts, all with one status. */
interface Part {
  state: string | null;
  count: number;
  status?: Shown;
  minute?: number;
  districts?: number;
  zone?: string;
  /** How many of them closed for a power cut. */
  cut?: number;
  /** The minute all of them went remote. */
  remote?: number;
  /** What all of them turned into at 10 AM. */
  after?: Shown;
}

function chosen(parts: readonly Part[]): Choice {
  const all = parts.flatMap((part, p) =>
    Array.from({ length: part.count }, (_, i) => ({
      ...part,
      district: p * 1000 + (i % (part.districts ?? 20)),
      // The second half comes on a minute after the first: something to build up.
      minute: (part.minute ?? 330) - (i % 2),
      other: i < (part.cut ?? 0),
    })),
  );
  const lit = all.flatMap((one, school) => (one.other ? [] : [{ ...one, school }]));
  const day: Day = dayIn(
    {
      day: DAY,
      final: true,
      written: new Date(`${DAY}T23:59:00Z`),
      directory: { generated_on: '2026-10-14', schools: all.length, districts: 9 },
      runs: lit.map(({ status = CLOSED, minute, remote, after, school }) => {
        const gone = remote === undefined ? [] : [{ minute: remote, status: null }];
        const changes = [
          { minute, status },
          ...gone.map((change) => ({ ...change, turned: true as const })),
          ...(after === undefined ? [] : [{ minute: 600, status: after }]),
        ];
        return { school, changes, raw: changes, cause: null };
      }),
      others: all.flatMap(({ other, minute }, school) => (other ? [{ school, minute }] : [])),
    },
    {
      ids: all.map(({ state }) => (state === null ? 'A0000001' : `${FIPS[state] ?? ''}0000100001`)),
      lngLat: new Float64Array(all.length * 2),
      zoneOf: (school) => all[school]?.zone ?? 'America/New_York',
    },
    [],
  );
  return choose(day, (school) => all[school]?.district ?? -1);
}
const slugs = ({ reels }: Choice): string[] => reels.map((hit) => hit.told.place.slug);

describe('which reels a day gets', () => {
  it('gives a quiet day none', () => {
    expect(slugs(chosen([]))).toEqual([]);
    expect(slugs(chosen([{ state: 'MI', count: 1 }]))).toEqual([]);
    expect(slugs(chosen([{ state: 'MI', count: BAR - 1 }]))).toEqual([]);
  });

  it('gives the hardest hit states one each, two at most', () => {
    const { reels } = chosen([
      { state: 'OH', count: 150 },
      { state: 'MI', count: 700 },
      { state: 'IN', count: 200 },
    ]);
    expect(reels.map((hit) => hit.told.place.slug)).toEqual(['michigan', 'indiana']);
    expect(reels[0]?.told).toMatchObject({
      story: { closed: 700, late: 0 },
      clock: 'America/New_York',
    });
  });

  it('takes no area whose closings turned into late starts by noon', () => {
    const turning = (turned: number): string[] =>
      slugs(chosen([{ state: 'OH', count: 200 - turned }, { state: 'OH', count: turned, after: LATE }])); // prettier-ignore
    expect(turning(20)).toEqual(['ohio']);
    expect(turning(21)).toEqual([]);
  });

  it('gives two states far apart a reel each, and no region', () => {
    expect(slugs(chosen([{ state: 'ME', count: 120 }, { state: 'CO', count: 180 }]))) // prettier-ignore
      .toEqual(['colorado', 'maine']);
  });

  it('counts a day of late starts only when it is big', () => {
    const late = (count: number): Part[] => [{ state: 'IN', count, status: LATE }];
    expect(slugs(chosen(late(LATES * BAR - 1)))).toEqual([]);
    const { reels } = chosen(late(LATES * BAR));
    expect(reels[0]?.told.story).toMatchObject({ lead: LATE, closed: 0, late: 400 });
  });

  it('takes the region when many of its states were hit alike', () => {
    const some = (count: number): Part[] =>
      ['MA', 'CT', 'NH', 'VT', 'ME', 'RI'].map((state) => ({ state, count }));
    // No state is big enough alone.
    expect(slugs(chosen(some(60)))).toEqual(['new-england']);
    expect(slugs(chosen(some(30)))).toEqual([]);
    // All of them are: the region, then the hardest hit.
    expect(slugs(chosen([...some(200), { state: 'MA', count: 10 }]))).toEqual([
      'new-england',
      'massachusetts',
    ]);
  });

  it('takes the country when big storms are all over it, never when a few closings are', () => {
    const over = (count: number): Part[] =>
      ['ME', 'OH', 'MO', 'TX', 'CO', 'WA'].map((state) => ({ state, count }));
    expect(slugs(chosen([...over(200), { state: 'OH', count: 5 }]))).toEqual(['us', 'ohio']);
    expect(slugs(chosen(over(60)))).toEqual([]);
  });

  it('leaves out what is not weather over a state', () => {
    const one = chosen([{ state: 'NV', count: 300, districts: 1 }]);
    expect(slugs(one)).toEqual([]);
    expect(one.refused).toEqual([{ area: 'nevada', why: 'only a few districts closed' }]);
    // Shut by a power cut: a few do not matter, many do, and they never lift a state over the bar.
    const cut = (count: number, n: number): Choice => chosen([{ state: 'MI', count, cut: n }]);
    expect(slugs(cut(200, 10))).toEqual(['michigan']);
    expect(cut(200, 10).reels[0]?.told.story.closed).toBe(190);
    expect(cut(200, 50)).toMatchObject({ reels: [], refused: [{ area: 'michigan' }] });
    expect(slugs(cut(105, 10))).toEqual([]);
  });

  it('leaves out a state the video could not build up', () => {
    const flat = Array.from({ length: 30 }, (): Part => ({ state: 'MI', count: 1, minute: 300 }));
    const { reels, refused } = chosen(flat.flatMap((part) => [part, part, part, part]));
    expect(reels).toEqual([]);
    expect(refused).toMatchObject([{ why: expect.stringMatching(/stand still/) as string }]);
  });

  it('leaves out schools shown closed only after noon', () => {
    const parts = [{ state: 'WI', count: 200, minute: 800 }];
    expect(chosen(parts)).toMatchObject({ reels: [], refused: [{ area: 'wisconsin' }] });
  });

  it('is not stopped by a state whose only school was late and then went remote', () => {
    const { reels, states } = chosen([
      { state: 'MI', count: 300 },
      { state: 'OH', count: 1, status: LATE, minute: 360, remote: 420 },
    ]);
    expect(reels.map((hit) => hit.told.place.slug)).toEqual(['michigan']);
    expect(states).toHaveLength(1);
  });

  it('counts no school without a state', () => {
    const { reels, states } = chosen([{ state: null, count: 300 }, { state: 'MI', count: 110 }]); // prettier-ignore
    expect(reels[0]?.told.story.closed).toBe(110);
    expect(states).toHaveLength(1);
  });

  it('goes by the clock most of its schools keep', () => {
    const { reels } = chosen([
      { state: 'KY', count: 90, zone: 'America/Chicago' },
      { state: 'KY', count: 60, zone: 'America/New_York' },
    ]);
    expect(reels[0]?.told.clock).toBe('America/Chicago');
  });

  it('names a state alone, and the hardest hit three of anything bigger', () => {
    const { reels, states } = chosen(
      [['OH', 110], ['MO', 190], ['TX', 200], ['ME', 180], ['WA', 170]] // prettier-ignore
        .map(([state, count]) => ({ state: String(state), count: Number(count) })),
    );
    expect(reels.map((hit) => hardest(hit, states))).toEqual([['TX', 'MO', 'ME'], ['TX']]);
  });
});

describe('when a reel goes out', () => {
  const early = Date.parse(`${DAY}T22:00:00Z`);

  it('is 7:15 the next morning, on the area’s own clock', () => {
    expect(outAt(DAY, 'America/New_York', early)).toBe('2027-02-04T07:15:00-05:00');
    expect(outAt(DAY, 'America/Chicago', early)).toBe('2027-02-04T07:15:00-06:00');
    expect(outAt(DAY, 'America/Phoenix', early)).toBe('2027-02-04T07:15:00-07:00');
    expect(outAt(DAY, 'America/Los_Angeles', early)).toBe('2027-02-04T07:15:00-08:00');
    // A Friday's goes out on Saturday, the last of a month's on the first.
    expect(outAt('2027-02-26', 'America/New_York', early)).toBe('2027-02-27T07:15:00-05:00');
    expect(outAt('2026-12-31', 'America/New_York', 0)).toBe('2027-01-01T07:15:00-05:00');
  });

  it('stays 7:15 over the clock change', () => {
    // The clocks go forward on Sunday, Mar 14, 2027 and back on Sunday, Nov 7.
    for (const [zone, winter, summer] of [
      ['America/New_York', '-05:00', '-04:00'],
      ['America/Los_Angeles', '-08:00', '-07:00'],
    ] as const) {
      expect(outAt('2027-03-12', zone, 0)).toBe(`2027-03-13T07:15:00${winter}`);
      expect(outAt('2027-03-13', zone, 0)).toBe(`2027-03-14T07:15:00${summer}`);
      expect(outAt('2027-11-06', zone, 0)).toBe(`2027-11-07T07:15:00${winter}`);
    }
  });

  it('goes at once when planned late, and not at all from noon on', () => {
    const at = (time: string): string | null =>
      outAt(DAY, 'America/Chicago', Date.parse(`2027-02-04T${time}-06:00`));
    expect(at('07:14:00')).toBe('2027-02-04T07:15:00-06:00');
    expect(at('09:40:30')).toBe('2027-02-04T09:40:30-06:00');
    expect(at('11:59:59')).toBe('2027-02-04T11:59:59-06:00');
    expect(at('12:00:00')).toBeNull();
  });

  it('is planned from a record written once the map shows the next day everywhere', () => {
    const at = (time: string): boolean =>
      isTold({ day: DAY, written: new Date(`${DAY}T${time}-08:00`) });
    expect(at('15:29:00')).toBe(false);
    expect(at('15:30:00')).toBe(true);
  });

  it('names the day to plan by the map, not by the date of the machine', () => {
    const at = (time: string): string => lastTold(Date.parse(time));
    // 6:29 and 6:30 PM in the East, and past midnight there.
    expect(at('2026-12-15T23:29:00Z')).toBe('2026-12-14');
    expect(at('2026-12-15T23:30:00Z')).toBe('2026-12-15');
    expect(at('2026-12-16T00:00:00Z')).toBe('2026-12-15');
    expect(at('2026-12-16T05:30:00Z')).toBe('2026-12-15');
    expect(at('2027-01-01T12:00:00Z')).toBe('2026-12-31');
  });

  it('stops between noon and the evening, when no day is named', () => {
    expect(dayToPlan(Date.parse('2026-12-15T23:30:00Z'))).toBe('2026-12-15');
    expect(dayToPlan(Date.parse('2026-12-16T16:59:00Z'))).toBe('2026-12-15');
    expect(() => dayToPlan(Date.parse('2026-12-16T23:20:00Z'))).toThrow(
      'It is Wed, Dec 16, 6:20 PM ET: too late for the reels of 2026-12-15, and too early for',
    );
  });

  it('says why a record is too young, and what to do', () => {
    const early = { day: '2026-12-15', written: new Date('2026-12-15T23:25:00Z') };
    const say = (now: string): string => tooSoon(early, Date.parse(now));
    expect(say('2026-12-15T23:31:00Z')).toBe(
      'the record of 2026-12-15 can still change: the site wrote it Tue, Dec 15, 6:25 PM ET, and it ' +
        'is whole once written after 6:30 PM ET on 2026-12-15. It is Tue, Dec 15, 6:31 PM ET, and the ' +
        'site writes a day anew about every 5 minutes: run the same command again in a few minutes',
    );
    // The machine is in UTC, where it is the next day already.
    const next = { day: '2026-12-16', written: new Date('2026-12-16T00:25:00Z') };
    expect(tooSoon(next, Date.parse('2026-12-16T00:30:00Z'))).toContain(
      'It is Tue, Dec 15, 7:30 PM ET: the day to plan now is 2026-12-15',
    );
  });
});

describe('the caption', () => {
  const say = (asked: string, closed: number, late: number, lead: Shown = CLOSED): string =>
    sentences({ place: placeOf(asked), story: { closed, late, lead } }, DAY);

  it('says what the video ends on, in the past', () => {
    expect(say('michigan', 1673, 55)).toBe(
      '1,673 schools in Michigan closed for weather on Wednesday, Feb 3. Another 55 opened late.',
    );
    expect(say('indiana', 1, 545, LATE)).toBe(
      '545 schools in Indiana opened late for weather on Wednesday, Feb 3. One more closed.',
    );
    expect(say('south', 190, 0)).toBe(
      '190 schools in the South closed for weather on Wednesday, Feb 3.',
    );
    expect(say('us', 929, 1)).toBe(
      '929 schools across the country closed for weather on Wednesday, Feb 3. One more opened late.',
    );
    expect(say('ohio', 1, 0)).toBe('1 school in Ohio closed for weather on Wednesday, Feb 3.');
  });

  it('never takes a state for a city', () => {
    expect(say('new york', 200, 0)).toContain('in New York State closed');
    expect(say('washington', 200, 0)).toContain('in Washington State closed');
    expect(say('dc', 200, 0)).toContain('in Washington, D.C. closed');
  });

  it('keeps the house style', () => {
    // The lint knows no place names but a few, so each stands as one it knows.
    const places = ['us', ...Object.keys(REGIONS), ...placeOf('us').states];
    for (const asked of places) {
      const { name } = placeOf(asked);
      for (const [closed, late, lead] of [
        [1, 0, CLOSED],
        [900, 1, CLOSED],
        [2, 900, LATE],
      ] as const) {
        // prettier-ignore
        const words = say(asked, closed, late, lead).replace(
          /in (?:the )?(?:[A-Z][A-Za-z.-]+,? ?)+(?=closed|opened)/,
          'in Ohio ',
        );
        expect([name, problems(words)]).toEqual([name, []]);
      }
    }
  });

  it('is the words, the address and the hashtags', () => {
    expect(captionOf('Words.', ['#Ohio', '#SnowDay'])).toBe(
      'Words.\n\nsnowlightmap.com\n\n#Ohio #SnowDay',
    );
  });
});

describe('the hashtags', () => {
  const city = (name: string, state: string, onMap = true) => ({ name, state, onMap });

  it('are the states, two cities and two that say what it is', () => {
    const cities = [city('Ann Arbor', 'MI'), city('Flint', 'MI'), city('Lansing', 'MI')];
    const of = { states: ['MI'], cities, lead: CLOSED, day: DAY, warm: false } as const;
    expect(tagsOf(of)).toEqual(['#Michigan', '#AnnArbor', '#FlintMI', '#SnowDay', '#SchoolClosings']); // prettier-ignore
    expect(tagsOf({ ...of, lead: LATE }).at(-1)).toBe('#SchoolDelays');
    // Floods, heat or a day in May are no snow day: a third city takes the place.
    const none = ['#Michigan', '#AnnArbor', '#FlintMI', '#Lansing', '#SchoolClosings'];
    expect(tagsOf({ ...of, warm: true })).toEqual(none);
    expect(tagsOf({ ...of, day: '2027-05-03' })).toEqual(none);
  });

  it('are one plain word each, whatever the place', () => {
    const names = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../public/geo/us-names.02509ac47d.json'), 'utf8'),
    ) as unknown;
    const cities = citiesOf(names, () => 'OH');
    expect(cities.length).toBeGreaterThan(200);
    const tags = [
      ...STATES.map(([code]) => stateTag(code)),
      ...cities.map(({ name, state }) => cityTag(city(name, state))),
    ];
    for (const tag of tags) expect(tag).toMatch(/^#[A-Za-z]+$/);
    expect(tags.length).toBeGreaterThan(MOST_TAGS);
  });

  it('say the state where a name alone is another place, and never twice the same', () => {
    expect(cityTag(city('Portland', 'ME'))).toBe('#PortlandME');
    expect(cityTag(city('Portland', 'OR'))).toBe('#PortlandOR');
    expect(cityTag(city('London', 'KY', false))).toBe('#LondonKY');
    expect(cityTag(city('St. Louis', 'MO'))).toBe('#StLouis');
    expect(cityTag(city('New York', 'NY'))).toBe('#NYC');
    expect(stateTag('NY')).toBe('#NewYorkState');
    const dc = { states: ['DC'], cities: [city('Washington', 'DC')], day: DAY, warm: false };
    expect(tagsOf({ ...dc, lead: CLOSED })).toEqual(['#WashingtonDC', '#SnowDay', '#SchoolClosings']); // prettier-ignore
  });

  it('say the state for every name two of the map’s cities have, as the posts on X do', () => {
    const storm = readFileSync(
      resolve(import.meta.dirname, '../../pipeline/snowlight/social/storm.py'),
      'utf8',
    );
    const list = /^TWIN_CITIES: Final = frozenset\(\s*\{([^}]+)\}/m.exec(storm)?.[1] ?? '';
    expect(new Set([...list.matchAll(/"([^"]+)"/g)].map(([, name]) => name))).toEqual(TWIN_CITIES);
    const names = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../public/geo/us-names.02509ac47d.json'), 'utf8'),
    ) as unknown;
    const cities = citiesOf(names, (lon) => String(lon)).map(({ name }) => name);
    const twice = cities.filter((name, i) => cities.indexOf(name) !== i);
    expect(twice.length).toBeGreaterThan(3);
    expect(twice.filter((name) => !TWIN_CITIES.has(name))).toEqual([]);
  });
});

describe('the cities a reel names', () => {
  const cities: City[] = [
    { name: 'Springfield', state: 'MO', lon: -93, lat: 37 },
    { name: 'St. Louis', state: 'MO', lon: -90, lat: 38.6 },
    { name: "O'Fallon", state: 'MO', lon: -90.5, lat: 38.7 },
    { name: 'Memphis', state: 'TN', lon: -90, lat: 35.1 },
  ];
  const rows = (count: number, lon: number, lat: number, town: string | null, students = 500): Row[] =>
    Array.from({ length: count }, () => ({ lon, lat, town, students })); // prettier-ignore
  const of = (lit: Row[], open: Row[] = []): string[] =>
    townsOf(lit, { state: 'MO', cities, all: [...lit, ...open], most: 3 }).map(cityTag);

  it('are those with the most students, never two beside each other', () => {
    expect(
      of([
        ...rows(20, -93, 37.1, 'OZARK'),
        ...rows(30, -90, 38.6, 'ST LOUIS'),
        ...rows(25, -90.5, 38.7, 'O FALLON'),
      ]),
    ).toEqual(['#StLouis', '#SpringfieldMO']);
  });

  it('leave out a city nearly all of whose schools were open', () => {
    expect(of(rows(12, -90, 38.6, 'A'), rows(400, -90, 38.6, 'A'))).toEqual(['#AMO']);
    expect(of(rows(12, -90, 38.6, 'A'), rows(100, -90, 38.6, 'A'))).toEqual(['#StLouis']);
  });

  it('leave out a city that was open, whatever closed in the towns around it', () => {
    // 20 to 25 miles out, and nearest to no other city.
    const out = rows(40, -90, 38.93, 'FAR TOWN');
    expect(of(out, rows(100, -90, 38.6, 'A'))).toEqual(['#FarTownMO']);
    expect(of([...out, ...rows(12, -90, 38.6, 'A')], rows(100, -90, 38.6, 'A'))).toEqual([
      '#StLouis',
    ]);
  });

  it('leave out a city that was open under the name its addresses give it too', () => {
    const around = rows(40, -91.9, 36.7, null);
    // Too few of the city's own schools closed, though more than enough for a town.
    const own = (town: string): Row[] => [...around, ...rows(12, -90, 38.6, town, 1000)];
    expect(of(own('ST LOUIS'), rows(300, -90, 38.6, 'ST LOUIS'))).toEqual([]);
    expect(of(own('SAINT LOUIS'), rows(300, -90, 38.6, 'A'))).toEqual([]);
    expect(of(own('LADUE'), rows(300, -90, 38.6, 'A'))).toEqual(['#LadueMO']);
  });

  it('take a town of the addresses when the map names none, but no small one', () => {
    const far = (count: number, students: number): string[] =>
      of(rows(count, -91.9, 36.7, 'WEST PLAINS', students));
    expect(far(12, 600)).toEqual(['#WestPlainsMO']);
    expect(far(12, 100)).toEqual([]);
    expect(far(3, 3000)).toEqual([]);
    expect(of(rows(20, -91.9, 36.7, null))).toEqual([]);
  });

  it('never take a city of the next state', () => {
    expect(of(rows(20, -90, 35.2, 'STEELE'))).toEqual(['#SteeleMO']);
  });
});
