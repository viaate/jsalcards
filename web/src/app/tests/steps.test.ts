// @vitest-environment node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { chanceFormat, trialSaid } from '../../copy-chance';
import type { Zones } from '../../copy-chance';
import { NO_DETAIL } from '../../data/forecast-detail';
import type { ForecastDetail, ReasonDetail, WhyDetail } from '../../data/forecast-detail';
import type { StandingFile } from '../../types/generated';
import type { Habit } from '../../data/habit';
import { amountOf, pickOf, stepsView } from '../steps';
import type { PlainWhyView, StepsInput, StepsSource } from '../steps';
import { bannedIn, measure, unnamedDenials } from './plain-reading';

// The house style lives in scripts/check-copy.mjs, a plain Node module (see src/copy.test.ts).
const checkCopy = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../scripts/check-copy.mjs',
);
const { problems } = (await import(/* @vite-ignore */ checkCopy)) as {
  problems: (text: string, file?: string) => string[];
};

const NAMES = [
  'Tahoe-Truckee',
  'Creekside Charter',
  'Lake Tahoe School',
  // The forecast agency, named whole (DECISIONS2 12): a name reads as one word, as the others.
  'National Weather Service',
  // The state the test step's row names (stage 2).
  'California',
  // States whose own level an alert day can start from.
  'North Dakota',
  'South Carolina',
];
/** The copy rules' problems with a text, a name read as "the district" (a name keeps its case). */
function rules(text: string): string[] {
  let plainText = text;
  for (const name of NAMES) plainText = plainText.replaceAll(name, 'the district');
  return problems(plainText.replace(/^the district/, 'The district'), 'src/copy-chance.ts');
}

// A made-up standing file for two districts and one private school, in the shape the pipeline
// writes (pipeline/snowlight/predict/standing.py). Every number is synthetic.
const LEVEL = { prior: 45, fit: 45, now: 45, storms: 0, q: 0.11, alpha: -0.28, tau: 1.5 };
const FILE: StandingFile = {
  schema_version: 1,
  generated_at: '2026-11-18T20:07:00Z',
  directory: { generated_on: '2026-10-24', schools: 3, districts: 2 },
  stamp: '7c4cc6e710a6',
  ref: { advisory: 4, warning: 1.4, cold: 0.3 },
  nodes: 20,
  winters: [2015, 2024],
  climate_winters: [2018, 2025],
  record_winters: [2015, 2025],
  climate_window: 'whole',
  levels: { advisory: { ...LEVEL, now: 10, prior: 10, fit: 10 }, warning: LEVEL, cold: LEVEL },
  region_delta: { advisory: [], warning: [], cold: [] },
  winter: [
    [5.7, 11.2, 0.3],
    [0, 0, 0],
  ],
  // District 0: several schools; district 1: one school, its county's middle.
  flags: [0, 1 | 4],
  usual: { advisory: [91, 120], warning: [562, 177] },
  alone: { advisory: [80, null], warning: [null, null] },
  own: { advisory: [34, 0], warning: [80, 0] },
  region: { advisory: [], warning: [], cold: [] },
  held: { advisory: [], warning: [], cold: [] },
  record: { advisory: [], warning: [[0, 3, 1, 5]], cold: [] },
  record_sum: { advisory: [495, 93, 667], warning: [1027, 10, 1071], cold: [24, 6, 32] },
  private: {
    rows: [[[5, 0, 0], 0, 0]],
    of: [0],
    record: { advisory: [], warning: [], cold: [] },
    record_sum: { advisory: [226, 0, 248], warning: [231, 0, 237], cold: [4, 0, 4] },
    held: { advisory: [], warning: [], cold: [] },
  },
} as unknown as StandingFile;

const ZONES: Zones = { school: 'America/Los_Angeles', viewer: 'America/Los_Angeles' };
const NBSP = ' ';

function detail(why: WhyDetail): ForecastDetail {
  return { ...NO_DETAIL, why };
}

function classDay(
  points: number,
  reasons: readonly ReasonDetail[],
  read: WhyDetail['read'],
  options: { of?: 'districts' | 'private_schools'; alert?: string; standing?: string } = {},
): WhyDetail {
  return {
    base: {
      kind: 'class',
      points,
      alert: options.alert ?? 'winter_storm_warning',
      standing: options.standing ?? 'usual',
      of: options.of ?? 'districts',
      borrowed: false,
      live: false,
    },
    reasons,
    read,
  } as unknown as WhyDetail;
}

function input(why: WhyDetail, chance: number, source: Partial<StepsSource> = {}): StepsInput {
  return {
    detail: detail(why),
    chance,
    day: '2026-11-19',
    district: 'Tahoe-Truckee',
    zones: ZONES,
    state: 'MO',
    source: { file: FILE, unit: { kind: 'district', index: 0 }, forecastCheck: [], ...source },
    lines: why.reasons.map(() => null),
  };
}

/** All a why holds: no box of the district's past days, no verdict on them and no ending. */
const WHY_PARTS = ['title', 'headline', 'rows', 'still', 'total'];

/** Every sentence a view shows, folds open. */
function strings(view: PlainWhyView): string[] {
  return [
    ...(view.headline === null ? [] : [view.headline]),
    ...(view.still === null ? [] : [view.still]),
    ...view.rows.flatMap((row) => (row.text === '' ? [] : [row.text])),
  ];
}

/** Every label a view shows: its titles, amounts and keys, short noun phrases with no period. */
function labels(view: PlainWhyView): string[] {
  return [
    view.title,
    ...view.rows.flatMap((row) => [
      row.number,
      row.title,
      ...(row.parts ?? []).flatMap((part) => [part.label, part.number]),
    ]),
    view.total.label,
    view.total.number,
  ];
}

/** Every sentence passes the reading test, the banned words and the house style; every label
 * (a title has no sentence for the grade to read) is short, banned-word free and in the style. */
function readsPlain(view: PlainWhyView): void {
  for (const text of strings(view)) {
    const { grade, longest } = measure(text, NAMES);
    expect([text, grade === null || grade <= 6]).toEqual([text, true]);
    expect([text, longest]).toEqual([text, Math.min(longest, 15)]);
    expect([text, bannedIn(text)]).toEqual([text, []]);
    expect([text, rules(text)]).toEqual([text, []]);
    expect(text).not.toMatch(/like most/u);
  }
  for (const text of labels(view)) {
    expect([text, text.split(/\s+/u).length <= 9, /[.!?]$/u.test(text)]).toEqual([
      text,
      true,
      false,
    ]);
    expect([text, bannedIn(text)]).toEqual([text, []]);
    expect([text, rules(text)]).toEqual([text, []]);
  }
}

/** No two rows in one panel start with the same three words (WHY-V2 V2). */
function expectNoTwoAlike(view: PlainWhyView): void {
  const starts = view.rows.map((row) =>
    row.title.split(/\s+/u).slice(0, 3).join(' ').toLowerCase(),
  );
  expect(new Set(starts).size).toBe(starts.length);
}

const WAIT = { fc: 0, snow: null, feels: null, ice: null, held: null } as const;
const snow = (points: number) =>
  ({
    kind: 'snow_total',
    points,
    low: null,
    high: null,
    against: 'here',
  }) as unknown as ReasonDetail;
const ice = (points: number) =>
  ({ kind: 'ice', points, inches: 0.12, at: null }) as unknown as ReasonDetail;
const cold = (points: number, feels: number) =>
  ({ kind: 'wind_chill', points, feelsLike: feels, at: null }) as unknown as ReasonDetail;

describe('the why in plain words', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads a Tahoe-Truckee storm warning day as the build-up: the start, two rows and the total', () => {
    const read = { fc: null, snow: 4.7, feels: 12, ice: null, held: 'low' } as const;
    const view = stepsView(input(classDay(30, [snow(-9), cold(1, 12)], read), 0.22));
    expect(view).not.toBeNull();
    if (view === null) return;
    expect(view.title).toBe('Why 22%');
    expect(view.headline).toBe(
      'Tahoe-Truckee gets more storm warnings than a typical district. Places like that close less often when one comes.',
    );
    expect(view.rows.map((row) => [row.key, row.number, row.points, row.title, row.parts])).toEqual(
      [
        ['start', '45%', 45, 'Winter storm warning', null],
        ['place', '−15', -15, 'Storm warnings are common here', null],
        ['snow', '−8', -8, `About 4.7 inches of snow by 10${NBSP}AM`, null],
      ],
    );
    expect(view.rows[0]?.text).toBe('The chance starts at 45% on a storm warning day.');
    // The hero already says why, so the place row does not say it again.
    expect(view.rows[1]?.text).toBe(
      'About 11 school days a winter. That is 8 times as many as a typical district gets.',
    );
    expect(view.rows[2]?.text).toBe(
      'About 1 inch less than usual here. At 7 AM it will feel like 12 degrees or colder. The National Weather Service forecast can lower the chance only this far. The cold does not bring it back up.',
    );
    expect(view.still).toBeNull();
    expect(view.total).toEqual({ label: 'All together', number: '22%' });
    // The panel's one word on the district's past storms is the habit block's (data/habit.ts).
    expect(Object.keys(view)).toEqual(WHY_PARTS);
    readsPlain(view);
  });

  it('says the forecast is not in the chance yet in the quiet line, never a row, and names no hour', () => {
    // An alert day in an older file, made while such a day waited for its 9 PM read (fc 0): true
    // of that file whenever it is read, and no hour is promised.
    const view = stepsView(input(classDay(30, [], WAIT), 0.3));
    expect(view?.rows.map((row) => row.key)).toEqual(['start', 'place']);
    expect(view?.still).toBe('The National Weather Service forecast is not in this chance yet.');
    if (view !== null) readsPlain(view);
  });

  it('names no hour the forecast starts at on any day, with an alert or without one', () => {
    const day = (base: object, reasons: readonly object[] = []): WhyDetail =>
      ({ base, reasons }) as unknown as WhyDetail;
    const mine = { borrowed: false, live: false };
    const calm = day({ kind: 'similar_days', points: 1, ...mine });
    const record = day({ kind: 'state_record', points: 32, state: 'MO', ...mine });
    const after = day({ kind: 'day_after', points: 1, live: false });
    // A day with no alert and no line says nothing of the forecast: it had no snow or ice to add.
    for (const [why, chance] of [
      [calm, 0.01],
      [record, 0.32],
      [after, 0.01],
    ] as const) {
      const view = stepsView(input(why, chance));
      expect(view?.rows.map((row) => row.key)).toEqual(['start']);
      expect(view?.still).toBeNull();
      if (view !== null) readsPlain(view);
    }
    const pooled = { kind: 'pooled', points: 1, scope: 'state', alert: null, ...mine };
    const views = [
      stepsView({
        ...input(day({ ...pooled, of: 'private_schools' }), 0.01, {
          unit: { kind: 'school', index: 0 },
        }),
        district: 'Lake Tahoe School',
      }),
      // A Missouri advisory day on the state's own list (its alert as the pipeline writes it).
      stepsView(
        input(
          day({
            kind: 'state_record',
            points: 20,
            state: 'MO',
            alert: 'advisory',
            floor: null,
            ...mine,
          }),
          0.2,
        ),
      ),
      stepsView(input(day({ kind: 'similar_days', points: 3, weather: 'cold', ...mine }), 0.03)),
      stepsView(
        input(
          day({ kind: 'similar_days', points: 2, ...mine }, [{ kind: 'said_open', points: -1 }]),
          0.01,
        ),
      ),
      ...[0, 1, 2, 3, 4, 5, 7, 8, 9].map((fc) =>
        stepsView(input(classDay(30, [], { ...WAIT, fc }), 0.3)),
      ),
    ];
    for (const view of views) {
      expect(view).not.toBeNull();
      expect(view?.still ?? '').not.toMatch(/We add it|\d\s?[AP]M|this evening|tonight/u);
    }
  });

  it('names the day the forecast’s snow ends on in its title while today’s same hour is still to come', () => {
    // From 7:30 AM the page heads tomorrow: "by 10 AM" alone would read as this morning's.
    const read = { fc: null, snow: 4.7, feels: 12, ice: null, held: 'low' } as const;
    const why = classDay(30, [snow(-9), cold(1, 12)], read);
    const title = (now?: string): string | undefined =>
      stepsView({
        ...input(why, 0.22),
        ...(now === undefined ? {} : { now: new Date(now) }),
      })?.rows.find((row) => row.key === 'snow')?.title;
    const plain = `About 4.7 inches of snow by 10${NBSP}AM`;
    expect(title()).toBe(plain);
    expect(title('2026-11-18T16:00:00Z')).toBe(`${plain} Thu`); // 8 AM Wednesday there
    expect(title('2026-11-18T18:00:00Z')).toBe(`${plain} Thu`); // 10 AM, the hour itself
    expect(title('2026-11-18T18:01:00Z')).toBe(plain);
    expect(title('2026-11-19T04:30:00Z')).toBe(plain); // 8:30 PM
    expect(title('2026-11-19T14:00:00Z')).toBe(plain); // 6 AM Thursday
  });

  it('names the day of its 7 AM while today’s 7 AM is still to come, in the title, the line and the headline', () => {
    // A Sunday, or a morning whose own school day is already posted: the panel heads the next
    // school day before 7 AM, and "Cold at 7 AM" alone would read as this morning's.
    const day = { alert: 'winter_weather_advisory', standing: 'usual' } as const;
    const file = {
      ...FILE,
      winter: [
        [4, 1.4, 0.3],
        [0, 0, 0],
      ],
      region: { advisory: [], warning: [], cold: [] },
    } as unknown as StandingFile;
    const seven = new Date('2026-11-19T15:00:00Z'); // 7 AM Thursday there
    const read = { fc: null, snow: 0.4, feels: 5, ice: null, held: null } as const;
    const said = (now?: string): (string | undefined)[] => {
      const view = stepsView({
        ...input(classDay(10, [cold(2, 5)], read, day), 0.12, { file }),
        ...(now === undefined ? {} : { now: new Date(now), seven }),
      });
      if (view !== null) readsPlain(view);
      const mine = view?.rows.find((one) => one.key === 'cold');
      return [mine?.title, mine?.text.split('.')[0], view?.headline ?? undefined];
    };
    const plain = [
      'Cold at 7 AM',
      'At 7 AM it will feel like 5 degrees or colder',
      'It will be very cold at 7 AM, so the chance goes up.',
    ];
    const named = [
      'Cold at 7 AM Thu',
      'At 7 AM Thursday it will feel like 5 degrees or colder',
      'It will be very cold at 7 AM Thursday, so the chance goes up.',
    ];
    expect(said()).toEqual(plain);
    expect(said('2026-11-18T11:30:00Z')).toEqual(named); // 3:30 AM Wednesday there
    expect(said('2026-11-18T15:00:00Z')).toEqual(named); // 7 AM, the hour itself
    expect(said('2026-11-18T15:01:00Z')).toEqual(plain);
    expect(said('2026-11-19T05:00:00Z')).toEqual(plain); // 9 PM
    expect(said('2026-11-19T14:00:00Z')).toEqual(plain); // 6 AM Thursday
  });

  it('says the charter-only district and the private school by their county', () => {
    const charter = stepsView({
      ...input(classDay(57, [], WAIT), 0.57, { unit: { kind: 'district', index: 1 } }),
      district: 'Creekside Charter',
    });
    expect(charter?.rows[1]?.number).toBe('+12');
    expect(charter?.rows[1]?.title).toBe('Storm warnings are rare here');
    expect(charter?.rows[1]?.text).toBe(
      'Creekside Charter has only charter or online schools. So we use the districts in its county. Almost none in 10 winters. That is less than the 14 a typical district gets.',
    );
    expect(charter?.headline).toBe(
      'A typical district in this county gets few storm warnings. Places like that close more when one comes.',
    );
    const school = stepsView({
      ...input(classDay(57, [], null, { of: 'private_schools' }), 0.57, {
        unit: { kind: 'school', index: 0 },
      }),
      district: 'Lake Tahoe School',
    });
    expect(school?.rows[1]?.text).toMatch(
      /^For a private school, we use the districts in its county\./u,
    );
    expect(school?.rows.map((row) => row.key)).toEqual(['start', 'place']);
    expect(school?.still).toBe(
      'The National Weather Service forecast does not change a private school’s chance.',
    );
    for (const view of [charter, school]) if (view !== null) readsPlain(view);
  });

  it('falls back to the predictions file alone, and still adds up', () => {
    const read = { fc: null, snow: 8.2, feels: null, ice: null, held: null } as const;
    const view = stepsView({
      ...input(classDay(31, [snow(32)], read, { standing: 'more' }), 0.63),
      source: null,
    });
    expect(view?.rows.map((row) => row.number)).toEqual(['31%', '+32']);
    expect(view?.rows.map((row) => row.title)).toEqual([
      'Winter storm warning',
      `About 8.2 inches of snow by 10${NBSP}AM`,
    ]);
    expect(view?.rows[0]?.text).toBe(
      'A winter storm warning is out for Thursday. For Tahoe-Truckee, days like that start at 31%. Tahoe-Truckee gets more storm warnings than a typical district. Places like that close less often when one comes.',
    );
    expect(view?.headline).toBe(
      'The forecast has more snow than usual here, so the chance goes up.',
    );
    if (view !== null) readsPlain(view);
  });

  it('shows an ordinary day as its start, said once in all', () => {
    const calm = {
      base: { kind: 'similar_days', points: 1, borrowed: false, live: false },
      reasons: [],
    } as unknown as WhyDetail;
    const view = stepsView(input(calm, 0.01));
    expect(view?.rows).toEqual([
      {
        key: 'start',
        number: '1%',
        points: 1,
        title: 'No winter alert',
        text: 'This chance comes from Tahoe-Truckee’s own past days like this. Fewer than 1 in 20 of them had no school.',
        parts: null,
      },
    ]);
    expect(view?.total).toEqual({ label: 'All together', number: '1%' });
    // What the chance leaves out, never how often schools close (the record counts a closing
    // with no reason on a no-alert day as unknown, so its 1% is the floor).
    expect(view?.headline).toBe(
      'No winter warning or advisory is out, so the chance is low. Floods, thunderstorms, wind and fog do not change it.',
    );
    if (view !== null) readsPlain(view);
  });

  it('says a no-alert day the forecast snow raised goes up, with no claim the test can break', () => {
    const snowy = {
      base: { kind: 'similar_days', points: 1, borrowed: false, live: false },
      reasons: [
        {
          kind: 'snow_total',
          points: 6,
          low: 2,
          high: 3,
          overnight: false,
          against: 'none',
          at: null,
        },
      ],
    } as unknown as WhyDetail;
    const view = stepsView({
      ...input(snowy, 0.07),
      lines: ['The forecast has 2 to 3 inches of snow.'],
    });
    expect(view?.headline).toBe(
      'No winter warning or advisory is out. The forecast has snow or ice, so the chance goes up.',
    );
    expect(view?.rows.length).toBe(2);
    expect(view?.rows[1]?.points).toBe(6);
    expect(view?.total).toEqual({ label: 'All together', number: '7%' });
    if (view !== null) readsPlain(view);
  });

  it('says of the day after a day off what is out, never how often schools stay closed', () => {
    const after = {
      base: { kind: 'day_after', points: 1, live: false },
      reasons: [],
    } as unknown as WhyDetail;
    const view = stepsView(input(after, 0.01));
    expect(view?.headline).toBe(
      'School was off the day before. No winter warning or advisory is out now, so the chance is low.',
    );
    if (view !== null) readsPlain(view);
  });

  it('says the same where that day’s chance is counted over other days, as it is outside Missouri', () => {
    // What the pass writes there right after a closing with Missouri's number lent to no such day (as
    // these tests read the panel): too few such days are on record, so the base is a place's days
    // with no alert, `borrowed`.
    const pool = {
      kind: 'pooled',
      points: 1,
      scope: 'region',
      alert: null,
      borrowed: true,
      live: false,
      of: 'districts',
    };
    const raise = {
      kind: 'snow_total',
      points: 6,
      low: 2,
      high: 3,
      overnight: false,
      against: 'none',
      at: null,
    };
    const seen = (why: object, chance = 0.01, more: Partial<StepsInput> = {}): PlainWhyView => {
      const view = stepsView({ ...input(why as unknown as WhyDetail, chance), ...more });
      if (view === null) throw new Error('no why');
      readsPlain(view);
      return view;
    };
    const OFF = 'School was off the day before.';
    for (const base of [pool, { kind: 'similar_days', points: 1, borrowed: true, live: false }]) {
      expect(seen({ base, reasons: [] }).headline).toBe(
        `${OFF} No winter warning or advisory is out now, so the chance is low.`,
      );
      const lines = ['The forecast has 2 to 3 inches of snow.'];
      expect(seen({ base, reasons: [raise] }, 0.07, { lines }).headline).toBe(
        `${OFF} No winter warning or advisory is out now. The forecast has snow or ice, so the chance goes up.`,
      );
      expect(seen({ base, reasons: [], alertOut: true }).headline).toBe(OFF);
    }
    // Counted over days that name an alert it is no such day, and nothing of the day is claimed.
    const named = { ...pool, points: 90, alert: 'winter_storm_warning' };
    expect(seen({ base: named, reasons: [] }, 0.9).headline).toBeNull();
    // The site's build says what the forecast lends (tools/day-after-switch.ts). With an alert day's
    // floor alone, the line is the same. With the number lent to every such day (`on`), or every such
    // day following its forecast high (`by_high`), the few it
    // does not reach (a private school's, or after a closing under no alert) say nothing of it, as
    // before the line was written; an alert that starts too late and a watch are named either way.
    const START = 'A winter storm watch is out for Thursday.';
    for (const [to, first] of [
      ['alert_days', OFF],
      ['off', OFF],
      ['on', null],
      ['by_high', null],
    ] as const) {
      vi.stubGlobal('__DAY_AFTER_LENT__', to);
      for (const base of [pool, { kind: 'similar_days', points: 1, borrowed: true, live: false }]) {
        const calm = seen({ base, reasons: [] }).headline;
        const snow = seen({ base, reasons: [raise] }, 0.07, {
          lines: ['The forecast has 2 to 3 inches of snow.'],
        }).headline;
        const out = seen({ base, reasons: [], alertOut: true }).headline;
        if (first === null) expect([calm, snow, out]).toEqual([null, null, null]);
        else for (const line of [calm, snow, out]) expect(line?.startsWith(first)).toBe(true);
        const late = { alert: 'winter_storm_warning', at: new Date('2026-11-19T16:00:00Z') };
        expect(seen({ base, reasons: [], alertOut: true, alertFrom: late }).headline).toMatch(
          first === null
            ? /^A winter storm warning starts at /u
            : /^School was off the day before\. A winter storm warning starts at /u,
        );
        const watch = { alert: 'winter_storm_watch', at: new Date('2026-11-18T20:00:00Z') };
        const watched = seen({ base, reasons: [], watch }).headline ?? '';
        expect(watched).toContain(START);
        expect(watched.startsWith(START)).toBe(first === null);
      }
      expect(seen({ base: named, reasons: [] }, 0.9).headline).toBeNull();
    }
  });

  it('never says no winter alert is out while one is out now, though none counts for the day', () => {
    const calm = {
      base: { kind: 'similar_days', points: 1, borrowed: false, live: false },
      reasons: [],
      alertOut: true,
    } as unknown as WhyDetail;
    const view = stepsView(input(calm, 0.01));
    expect(view?.headline).toBeNull();
    expect(view?.rows[0]?.title).toBe('No winter alert for this day');
    const pooled = {
      base: {
        kind: 'pooled',
        points: 1,
        scope: 'region',
        alert: null,
        borrowed: false,
        live: false,
        of: 'districts',
      },
      reasons: [],
      alertOut: true,
    } as unknown as WhyDetail;
    expect(stepsView(input(pooled, 0.01))?.headline).toBeNull();
    const snowy = {
      base: { kind: 'similar_days', points: 1, borrowed: false, live: false },
      reasons: [
        {
          kind: 'snow_total',
          points: 6,
          low: 2,
          high: 3,
          overnight: false,
          against: 'none',
          at: null,
        },
      ],
      alertOut: true,
    } as unknown as WhyDetail;
    const raised = stepsView({
      ...input(snowy, 0.07),
      lines: ['The forecast has 2 to 3 inches of snow.'],
    });
    expect(raised?.headline).toBe('The forecast has snow or ice, so the chance goes up.');
    const after = {
      base: { kind: 'day_after', points: 1, live: false },
      reasons: [],
      alertOut: true,
    } as unknown as WhyDetail;
    expect(stepsView(input(after, 0.01))?.headline).toBe('School was off the day before.');
    // A private school's calm day says it the same way.
    const schoolBase = {
      kind: 'pooled',
      points: 1,
      scope: 'state',
      alert: null,
      borrowed: false,
      live: false,
      of: 'private_schools',
    };
    const school = (why: WhyDetail): PlainWhyView | null =>
      stepsView({
        ...input(why, 0.01, { unit: { kind: 'school', index: 0 } }),
        district: 'Lake Tahoe School',
      });
    const schoolCalm = { base: schoolBase, reasons: [] } as unknown as WhyDetail;
    expect(school(schoolCalm)?.headline).toContain('No winter warning or advisory is out');
    const schoolOut = school({ ...schoolCalm, alertOut: true });
    expect(schoolOut?.headline).toBeNull();
    expect(schoolOut?.rows[0]?.title).toBe('No winter alert for this day');
    for (const view of [stepsView(input(calm, 0.01)), raised, schoolOut]) {
      expect(JSON.stringify(view)).not.toContain('No winter warning or advisory is out');
      if (view !== null) readsPlain(view);
    }
  });

  it('says school is on where the district said so, whatever else the day would say', () => {
    const mine = { borrowed: false, live: false };
    const snowLine = { kind: 'snow_total', points: 8, low: 2, high: 3, against: 'none', at: null };
    const late = { alert: 'winter_storm_warning', at: new Date('2026-11-19T18:00:00Z') };
    const mo = { kind: 'state_record', state: 'MO', ...mine };
    const cases: readonly (readonly [object, readonly object[], object])[] = [
      [{ ...mo, points: 32 }, [], {}],
      [{ ...mo, points: 32, borrowed: true }, [], {}],
      [{ ...mo, points: 98, alert: 'winter_storm_warning', floor: null }, [], {}],
      [{ ...mo, points: 40, alert: 'ice_storm_warning', floor: 'advisory' }, [], {}],
      [{ ...mo, points: 32, alert: 'advisory', floor: 'day_after' }, [], {}],
      [{ kind: 'after_high', points: 49, high: 25, lower: false }, [], {}],
      [{ kind: 'after_high', points: 8, high: null, lower: true }, [], {}],
      [{ kind: 'after_high', points: 49, high: 25, lower: false, weather: 'advisory' }, [], {}],
      [{ kind: 'day_after', points: 2, live: false }, [], {}],
      [{ kind: 'alert', points: 90, alert: 'winter_storm_warning', ...mine }, [], {}],
      [{ kind: 'similar_days', points: 2, ...mine }, [snowLine], {}],
      [{ kind: 'similar_days', points: 2, ...mine }, [], { alertOut: true, alertFrom: late }],
    ];
    for (const [base, before, more] of cases) {
      const sum = [base, ...before].reduce<number>(
        (total, one) => total + (one as { points: number }).points,
        0,
      );
      const reasons = [...before, { kind: 'said_open', points: 1 - sum }];
      const why = { base, reasons, ...more } as unknown as WhyDetail;
      const view = stepsView({
        ...input(why, 0.01),
        lines: reasons.map(() => 'The forecast has 2 to 3 inches of snow.'),
      });
      expect([base, view?.headline]).toEqual([
        base,
        'Tahoe-Truckee said school is on, so the chance is low.',
      ]);
      expect(view?.rows.at(-1)?.title).toBe('Tahoe-Truckee said school is on');
      if (view !== null) readsPlain(view);
    }
  });

  it('never keeps the part that raised a storm day most once the district said school is on', () => {
    // District 0's advisory day: the snow up 45 and the cold down 40 leave the word -34.
    const read = { fc: null, snow: 4.7, feels: 12, ice: null, held: null } as const;
    const said = { kind: 'said_open', points: -34 } as const;
    const why = classDay(30, [snow(45), cold(-40, 12), said], read);
    for (const source of [{}, null]) {
      const at = input(why, 0.01);
      const view = stepsView(source === null ? { ...at, source: null } : at);
      expect(view?.headline).toBe('Tahoe-Truckee said school is on, so the chance is low.');
    }
  });

  describe('a winter alert that starts on the day, too late to count for it', () => {
    /** Thursday Nov 19 at 10 AM on the school's clock (Pacific). */
    const TEN = new Date('2026-11-19T18:00:00Z');
    const EVE = new Date('2026-11-19T01:00:00Z');
    const LATE = `A winter storm warning starts at 10${NBSP}AM on Thursday. Most schools decide before then, so it does not raise this chance.`;
    const from = { alertOut: true, alertFrom: { alert: 'winter_storm_warning', at: TEN } } as const;
    const base = (fields: object): object => ({ borrowed: false, live: false, ...fields });
    const day = (of: object, reasons: readonly object[] = [], late: object = from): WhyDetail =>
      ({ base: of, reasons, ...late }) as unknown as WhyDetail;
    const similar = base({ kind: 'similar_days', points: 1 });
    const pool = base({ kind: 'pooled', points: 1, scope: 'region', alert: null, of: 'districts' });
    const record = base({ kind: 'state_record', points: 32, state: 'MO' });
    const back = base({ kind: 'days_off', points: 42, state: 'MO', storm: 'winter_storm_warning' });
    const raise = {
      kind: 'snow_total',
      points: 6,
      low: 2,
      high: 3,
      overnight: false,
      against: 'none',
      at: null,
    };
    const see = (why: WhyDetail, extra: Partial<StepsInput> = {}): PlainWhyView => {
      const points = why.base.points + why.reasons.reduce((sum, one) => sum + one.points, 0);
      const view = stepsView({
        ...input(why, points / 100),
        lines: why.reasons.map(() => 'The forecast has 2 to 3 inches of snow.'),
        now: EVE,
        ...extra,
      });
      if (view === null) throw new Error('no why');
      readsPlain(view);
      return view;
    };

    it('says which alert, when it starts and why the chance leaves it out, on every kind of day', () => {
      const cases: readonly (readonly [string, WhyDetail, string, string])[] = [
        ['its own days', day(similar), LATE, 'No winter alert before school'],
        ['a pool', day(pool), LATE, 'No winter alert before school'],
        [
          'the day after a day off, counted over days with no alert',
          day({ ...similar, borrowed: true }),
          `School was off the day before. ${LATE}`,
          'No winter alert before school',
        ],
        [
          'the same, over a pool of them',
          day({ ...pool, borrowed: true }),
          `School was off the day before. ${LATE}`,
          'No winter alert before school',
        ],
        [
          'a day the forecast raised',
          day(similar, [raise]),
          `${LATE} The snow or ice in the forecast does raise it.`,
          'No winter alert before school',
        ],
        [
          'the day after a day off',
          day(base({ kind: 'day_after', points: 1 })),
          `School was off the day before. ${LATE}`,
          'Right after a day with no school',
        ],
        [
          'the day after a day off, raised',
          day(base({ kind: 'day_after', points: 1 }), [raise]),
          `School was off the day before. ${LATE} The snow or ice in the forecast does raise it.`,
          'Right after a day with no school',
        ],
        [
          'Missouri’s day after a winter closing',
          day(record),
          `School was closed or remote for winter weather the day before. In Missouri, more than 3 in 10 districts have no school the next day too. ${LATE}`,
          'Right after a day with no school',
        ],
        [
          'the first day back after a storm on days off',
          day(back),
          `A winter storm warning was out over the days off. In Missouri, more than 2 in 5 districts have no school the first day back. ${LATE}`,
          'First day back after a storm',
        ],
        [
          'the same number, lent to another state',
          day({ ...record, borrowed: true }),
          `School was closed or remote for winter weather the day before. In Missouri, more than 3 in 10 districts have no school the next day too. We use Missouri’s number here. ${LATE}`,
          'Right after a day with no school',
        ],
        [
          'the day after a winter closing by its forecast high',
          day(base({ kind: 'after_high', points: 24, high: 38, lower: false })),
          `School was off the day before. The forecast high is 38 degrees. The colder it stays, the higher the chance. ${LATE}`,
          'Right after a day with no school',
        ],
      ];
      for (const [name, why, said, title] of cases) {
        const view = see(why);
        expect([name, view.headline]).toEqual([name, said]);
        expect([name, view.rows[0]?.title]).toEqual([name, title]);
        // Nothing beside it says that no alert is out, or that this day has none.
        expect(JSON.stringify(view), name).not.toMatch(
          /No winter warning or advisory|No winter alert for this day/u,
        );
        // Missouri's days had none before school: this one has one, later on.
        const kind = why.base.kind;
        const list =
          kind === 'days_off'
            ? {
                said: 'They had no winter alert before school.',
                alone: 'They had no winter alert.',
              }
            : {
                said: 'No winter alert was out before school on those days.',
                alone: 'No winter alert was out on those days.',
              };
        const text = view.rows[0]?.text ?? '';
        expect([name, text.includes(list.said)]).toEqual([
          name,
          kind === 'state_record' || kind === 'days_off',
        ]);
        expect(text.replace(list.said, ''), name).not.toMatch(/no winter alert/iu);
        // The words alone differ from the same day with no late alert named.
        const bare = day(why.base, why.reasons, { alertOut: true });
        const before = stepsView({
          ...input(bare, view.rows.reduce((sum, one) => sum + one.points, 0) / 100),
          lines: why.reasons.map(() => 'The forecast has 2 to 3 inches of snow.'),
          now: EVE,
        });
        const same = (one: PlainWhyView | null) => ({
          ...one,
          headline: null,
          rows: one?.rows.map((row, i) =>
            i === 0 ? { ...row, title: '', text: row.text.replace(list.said, list.alone) } : row,
          ),
        });
        expect([name, same(view)]).toEqual([name, same(before)]);
        expect([name, before?.headline]).not.toEqual([name, view.headline]);
      }
    });

    it('says it of a private school', () => {
      const school = base({
        kind: 'pooled',
        points: 1,
        scope: 'state',
        alert: null,
        of: 'private_schools',
      });
      const view = see(day(school), {
        ...input(day(school), 0.01, { unit: { kind: 'school', index: 0 } }),
        district: 'Lake Tahoe School',
        lines: [],
        now: EVE,
      });
      expect(view.headline).toBe(LATE);
      expect(view.rows[0]?.title).toBe('No winter alert before school');
      expect(view.rows[0]?.text).toContain('We look at private schools in this state.');
    });

    it('drops the weekday on the day itself, and says "started" from its hour on', () => {
      const at = (now: string): string | null =>
        see(day(similar), { now: new Date(now) }).headline?.split('.')[0] ?? null;
      expect(at('2026-11-19T07:59:59Z')).toBe(
        `A winter storm warning starts at 10${NBSP}AM on Thursday`,
      );
      expect(at('2026-11-19T08:00:00Z')).toBe(`A winter storm warning starts at 10${NBSP}AM`);
      expect(at('2026-11-19T17:59:59Z')).toBe(`A winter storm warning starts at 10${NBSP}AM`);
      expect(at('2026-11-19T18:00:00Z')).toBe(`A winter storm warning started at 10${NBSP}AM`);
      expect(at('2026-11-20T08:00:00Z')).toBe(
        `A winter storm warning started at 10${NBSP}AM on Thursday`,
      );
    });

    it('says what it said before where the file names no late alert, or an outlook says what is out', () => {
      const plainOut = see(day(similar, [], { alertOut: true }));
      expect(plainOut.headline).toBeNull();
      expect(plainOut.rows[0]?.title).toBe('No winter alert for this day');
      const outlook = { ...raise, kind: 'outlook' };
      const beside = see(day(similar, [outlook]));
      expect(beside.headline).toBeNull();
      expect(beside.rows[0]?.title).toBe('No winter alert for this day');
    });
  });

  describe('a watch out for the day', () => {
    const EVE = new Date('2026-11-19T01:00:00Z');
    const AT = new Date('2026-11-19T02:00:00Z');
    const storm = { watch: { alert: 'winter_storm_watch', at: AT } } as const;
    const cold = { watch: { alert: 'extreme_cold_watch', at: AT } } as const;
    const base = (fields: object): object => ({ borrowed: false, live: false, ...fields });
    const day = (of: object, reasons: readonly object[] = [], out: object = storm): WhyDetail =>
      ({ base: of, reasons, ...out }) as unknown as WhyDetail;
    const similar = base({ kind: 'similar_days', points: 1 });
    const pool = base({ kind: 'pooled', points: 1, scope: 'region', alert: null, of: 'districts' });
    const after = base({ kind: 'day_after', points: 1 });
    const record = base({ kind: 'state_record', points: 32, state: 'MO' });
    const back = base({ kind: 'days_off', points: 42, state: 'MO', storm: 'winter_storm_warning' });
    const raise = {
      kind: 'snow_total',
      points: 6,
      low: 2,
      high: 3,
      overnight: false,
      against: 'none',
      at: null,
    };
    const LINE = 'The forecast has 2 to 3 inches of snow.';
    const seen = (why: WhyDetail, extra: Partial<StepsInput> = {}): PlainWhyView => {
      const points = why.base.points + why.reasons.reduce((sum, one) => sum + one.points, 0);
      const view = stepsView({
        ...input(why, points / 100),
        lines: why.reasons.map(() => LINE),
        now: EVE,
        ...extra,
      });
      if (view === null) throw new Error('no why');
      readsPlain(view);
      return view;
    };
    const OUT =
      'A winter storm watch is out for Thursday. The National Weather Service is watching for a big storm.';
    const COLD =
      'A cold watch is out for Thursday. The National Weather Service is watching for very cold air.';
    const GOES = 'If the watch turns into a warning, this chance goes up.';
    const CAN = 'If the watch turns into a warning, this chance can go up.';
    const SNOW = 'The forecast has snow or ice, so the chance goes up.';
    const TITLE = 'No warning or advisory for this day';
    const AFTER = 'Right after a day with no school';
    const OFF =
      'School was off the day before. No winter warning or advisory is out now, so the chance is low.';
    const BACK =
      'A winter storm warning was out over the days off. In Missouri, more than 2 in 5 districts have no school the first day back.';
    const FIRST = 'First day back after a storm';
    const CLOSED =
      'School was closed or remote for winter weather the day before. In Missouri, more than 3 in 10 districts have no school the next day too.';
    const high = (points: number, at: number, lower = false): object =>
      base({ kind: 'after_high', points, high: at, lower });
    const MILD =
      'School was off the day before. The forecast high is 38 degrees. The colder it stays, the higher the chance.';
    const FREEZE =
      'School was off the day before, and it stays below freezing. The forecast high is 25 degrees. On cold days like this, more schools stay closed.';

    it('says which watch, what it is about and what a warning would do, on every kind of day', () => {
      const cases: readonly (readonly [string, WhyDetail, string, string])[] = [
        ['its own days', day(similar), `${OUT} ${GOES}`, TITLE],
        ['a pool', day(pool), `${OUT} ${GOES}`, TITLE],
        ['a cold watch', day(similar, [], cold), `${COLD} ${GOES}`, TITLE],
        [
          'the day after a day off, counted over days with no alert',
          day({ ...similar, borrowed: true }),
          `${OFF} ${OUT} ${GOES}`,
          TITLE,
        ],
        [
          'the same, over a pool of them',
          day({ ...pool, borrowed: true }),
          `${OFF} ${OUT} ${GOES}`,
          TITLE,
        ],
        [
          'an alert out now that does not count for the day',
          day(similar, [], { ...storm, alertOut: true }),
          `${OUT} ${GOES}`,
          TITLE,
        ],
        [
          'a day the forecast raised',
          day(similar, [raise]),
          `${OUT} ${SNOW} If the watch turns into a warning, it can go up more.`,
          TITLE,
        ],
        [
          'a cold watch on a day the snow raised',
          day(similar, [raise], cold),
          `${COLD} ${SNOW}`,
          TITLE,
        ],
        ['the day after a day off', day(after), `${OFF} ${OUT} ${GOES}`, AFTER],
        [
          'the day after a day off, raised',
          day(after, [raise]),
          `School was off the day before. No winter warning or advisory is out now. ${SNOW} ${OUT} ${CAN}`,
          AFTER,
        ],
        [
          'the day after a day off, an alert out now',
          day(after, [], { ...storm, alertOut: true }),
          `School was off the day before. ${OUT} ${GOES}`,
          AFTER,
        ],
        ['Missouri’s day after a winter closing', day(record), `${CLOSED} ${OUT} ${GOES}`, AFTER],
        ['the same, a cold watch', day(record, [], cold), `${CLOSED} ${COLD} ${GOES}`, AFTER],
        [
          'the first day back after a storm on days off',
          day(back),
          `${BACK} ${OUT} ${GOES}`,
          FIRST,
        ],
        [
          'the same, raised',
          day(back, [raise]),
          `${BACK} ${OUT} ${SNOW} If the watch turns into a warning, it can go up more.`,
          FIRST,
        ],
        [
          'the same, raised',
          day(record, [raise]),
          `${CLOSED} ${OUT} ${SNOW} If the watch turns into a warning, it can go up more.`,
          AFTER,
        ],
        [
          'the same number, lent to another state',
          day({ ...record, borrowed: true }),
          `${CLOSED} We use Missouri’s number here. ${OUT} ${CAN}`,
          AFTER,
        ],
        [
          'the lent number, a cold watch',
          day({ ...record, borrowed: true }, [], cold),
          `${CLOSED} We use Missouri’s number here. ${COLD}`,
          AFTER,
        ],
        // By its forecast high: as high as Missouri's number or over it, a warning day may start at
        // that same chance; under it, and where a state starts lower, a warning raises every one.
        ['its forecast high', day(high(24, 38)), `${MILD} ${OUT} ${GOES}`, AFTER],
        ['a state that starts lower', day(high(5, 38, true)), `${MILD} ${OUT} ${GOES}`, AFTER],
        [
          'the same, a cold watch',
          day(high(5, 38, true), [], cold),
          `${MILD} ${COLD} ${GOES}`,
          AFTER,
        ],
        ['a freezing day', day(high(49, 25)), `${FREEZE} ${OUT} ${CAN}`, AFTER],
        ['a freezing day, a cold watch', day(high(49, 25), [], cold), `${FREEZE} ${COLD}`, AFTER],
        // The same chance in a state that starts lower, at a level that still says so much.
        [
          'a freezing day in a state a little lower, a cold watch',
          day(high(37, 25, true), [], cold),
          `${FREEZE} ${COLD}`,
          AFTER,
        ],
      ];
      for (const [name, why, said, title] of cases) {
        const view = seen(why);
        expect([name, view.headline]).toEqual([name, said]);
        expect([name, view.rows[0]?.title]).toEqual([name, title]);
        // The start row never says that the day, or the days it counts, had no alert at all.
        const start = `${view.rows[0]?.title ?? ''} ${view.rows[0]?.text ?? ''}`;
        expect(start, name).not.toMatch(/no winter alert/iu);
        // It never says the chance is nothing, or a word a page read later would have wrong.
        expect(view.headline, name).not.toMatch(/no chance|\b(?:today|tomorrow)\b/iu);
        // Every number, row and box is the same day's with no watch out.
        const rest = day(why.base, why.reasons, why.alertOut === true ? { alertOut: true } : {});
        const bare = stepsView({
          ...input(rest, view.rows.reduce((sum, one) => sum + one.points, 0) / 100),
          lines: why.reasons.map(() => LINE),
          now: EVE,
        });
        const [listed, alone] =
          why.base.kind === 'days_off'
            ? ['They had no winter warning or advisory.', 'They had no winter alert.']
            : [
                'No winter warning or advisory was out on those days.',
                'No winter alert was out on those days.',
              ];
        const same = (one: PlainWhyView | null) => ({
          ...one,
          headline: null,
          rows: one?.rows.map((row, i) =>
            i === 0 ? { ...row, title: '', text: row.text.replace(listed, alone) } : row,
          ),
        });
        expect([name, same(view)]).toEqual([name, same(bare)]);
        expect([name, bare?.headline]).not.toEqual([name, view.headline]);
      }
    });

    it('says it of a private school', () => {
      const school = day(
        base({ kind: 'pooled', points: 1, scope: 'state', alert: null, of: 'private_schools' }),
      );
      const view = seen(school, {
        ...input(school, 0.01, { unit: { kind: 'school', index: 0 } }),
        district: 'Lake Tahoe School',
        lines: [],
        now: EVE,
      });
      expect(view.headline).toBe(`${OUT} ${GOES}`);
      expect(view.rows[0]?.title).toBe(TITLE);
    });

    it('promises no raise where the district said that school is on', () => {
      const open = { kind: 'said_open', points: -31, on: '2026-11-18' };
      const view = seen(day(record, [open]), { lines: ['Lake Tahoe Unified said school is on.'] });
      expect(view.headline).toBe('Tahoe-Truckee said school is on, so the chance is low.');
    });

    it('lets a late alert’s line stand alone, and is held back beside an outlook', () => {
      const late = {
        ...storm,
        alertOut: true,
        alertFrom: { alert: 'winter_storm_warning', at: new Date('2026-11-19T18:00:00Z') },
      } as const;
      const alone = { alertOut: true, alertFrom: late.alertFrom } as const;
      for (const of of [similar, after, record]) {
        expect(seen(day(of, [], late))).toEqual(seen(day(of, [], alone)));
        expect(seen(day(of, [], late)).headline).not.toContain('watch');
      }
      const outlook = { ...raise, kind: 'outlook' };
      expect(seen(day(similar, [outlook]))).toEqual(seen(day(similar, [outlook], {})));
    });
  });

  it('says the alert was out and is over, never that it is out, where the file says so', () => {
    const base = (fields: object): object => ({ borrowed: false, live: false, ...fields });
    const record = (fields: object): object =>
      base({ kind: 'state_record', state: 'MO', points: 39, ...fields });
    const school = { unit: { kind: 'school', index: 0 } } as const;
    /** Each base whose words name the day's alert: its headline with the alert out, and over. */
    const cases: readonly (readonly [object, string, string, Partial<StepsSource>?])[] = [
      [
        base({ kind: 'class', points: 45, alert: 'winter_storm_warning', standing: 'usual' }),
        'A winter storm warning is out for Thursday. That sets this chance.',
        'A winter storm warning was out for Thursday. It is over now, but it still sets this chance.',
      ],
      [
        base({ kind: 'alert', points: 45, alert: 'ice_storm_warning' }),
        'An ice storm warning is out. Schools here close about half the time on days like this.',
        'An ice storm warning was out for Thursday. It is over now. Schools here close about half the time on days like this.',
      ],
      [
        base({ kind: 'similar_days', points: 12, weather: 'advisory' }),
        'A winter advisory is out. Schools here do not often close on days like this.',
        'A winter advisory was out for Thursday. It is over now. Schools here do not often close on days like this.',
      ],
      [
        base({
          kind: 'pooled',
          points: 30,
          scope: 'state',
          alert: null,
          weather: 'cold',
          of: 'private_schools',
        }),
        'A cold warning is out. Schools here sometimes close on days like this.',
        'A cold warning was out for Thursday. It is over now. Schools here sometimes close on days like this.',
        school,
      ],
      [
        record({ weather: 'advisory' }),
        'A winter advisory is out. In Missouri, more than 1 in 3 districts have no school on days like this.',
        'A winter advisory was out for Thursday. It is over now. In Missouri, more than 1 in 3 districts have no school on days like this.',
      ],
      [
        record({ alert: 'winter_storm_warning', after: true }),
        'School was off the day before. A winter storm warning is out. In Missouri, more than 1 in 3 districts have no school on days like this.',
        'School was off the day before. A winter storm warning was out for Thursday. It is over now. In Missouri, more than 1 in 3 districts have no school on days like this.',
      ],
      [
        record({ alert: 'blizzard_warning', floor: 'advisory' }),
        'A blizzard warning is out. We look at winter advisory days. In Missouri, more than 1 in 3 districts have no school on them. The chance starts at least that high.',
        'A blizzard warning was out for Thursday. It is over now. We look at winter advisory days. In Missouri, more than 1 in 3 districts have no school on them. The chance starts at least that high.',
      ],
      [
        record({ weather: 'advisory', floor: 'day_after', borrowed: true }),
        'School was closed or remote for winter weather the day before. A winter advisory is out. In Missouri, more than 1 in 3 districts have no school the next day too. The chance starts at least that high. We use Missouri’s number here.',
        'School was closed or remote for winter weather the day before. A winter advisory was out for Thursday. It is over now. In Missouri, more than 1 in 3 districts have no school the next day too. The chance starts at least that high. We use Missouri’s number here.',
      ],
    ];
    for (const [of, out, over, source] of cases) {
      const why = { base: of, reasons: [] } as unknown as WhyDetail;
      const chance = why.base.points / 100;
      const before = stepsView(input(why, chance, source ?? {}));
      const after = stepsView(input({ ...why, alertOver: true }, chance, source ?? {}));
      expect(before?.headline).toBe(out);
      expect(after?.headline).toBe(over);
      expect(JSON.stringify(after)).not.toMatch(/(?:warning|advisory) is out/u);
      // Only the words of the alert change: every number, row and title is the same.
      expect({ ...after, headline: null }).toEqual({ ...before, headline: null });
      if (after !== null) readsPlain(after);
    }
  });

  it('says it in the start row where the headline names another part', () => {
    const over = (why: WhyDetail): WhyDetail => ({ ...why, alertOver: true });
    // More snow than usual moved it most: the headline is the snow's, so the start row says the
    // alert is over, first, and only there.
    const snow = { kind: 'snow_total', points: 9, low: 9.4, high: 9.4 } as unknown as ReasonDetail;
    const read = { fc: null, snow: 9.4, ice: null, feels: null, held: null } as const;
    const day = classDay(45, [snow], read);
    const before = stepsView(input(day, 0.54));
    const after = stepsView(input(over(day), 0.54));
    expect(before?.headline).toBe(
      'The forecast has more snow than usual here, so the chance goes up.',
    );
    expect(after?.headline).toBe(before?.headline);
    expect(before?.rows[0]?.text).toBe('The chance starts at 45% on a storm warning day.');
    expect(after?.rows[0]?.text).toBe(
      'This alert is over now, but the chance still starts at 45%.',
    );
    expect(after?.rows.slice(1)).toEqual(before?.rows.slice(1));
    if (after !== null) readsPlain(after);
    // Said once: where the headline says it, the start row is as it was.
    const quiet = stepsView(input(over(classDay(45, [], WAIT)), 0.45));
    expect(quiet?.headline).toContain('It is over now');
    expect(quiet?.rows[0]?.text).toBe('The chance starts at 45% on a storm warning day.');
    // This winter's storms moved the start: the row still says from what, after the alert.
    const level = { ...FILE.levels.warning, now: 45, prior: 42 };
    const file = { ...FILE, levels: { ...FILE.levels, warning: level } } as unknown as StandingFile;
    const moved = stepsView(input(over(day), 0.54, { file }));
    expect(moved?.rows[0]?.text).toBe(
      'This alert is over now, but the chance still starts at 45%. This winter’s storms changed it from 42%.',
    );
    if (moved !== null) readsPlain(moved);
  });

  it('says it of the parts, with no standing file, and beside the test step', () => {
    const over = (why: WhyDetail): WhyDetail => ({ ...why, alertOver: true });
    // A part the headline cannot name: the parts add up, of an alert that was out.
    const timing = {
      kind: 'timing',
      points: 6,
      start: new Date('2026-11-19T10:00:00Z'),
      end: new Date('2026-11-19T14:00:00Z'),
    } as unknown as ReasonDetail;
    const day = classDay(45, [timing], { ...WAIT, fc: 6 });
    const parts = stepsView({ ...input(over(day), 0.51), lines: ['Snow before the buses.'] });
    expect(parts?.headline).toBe(
      'A winter storm warning was out for Thursday. It is over now. The parts below add up to this chance.',
    );
    // From the predictions file alone, the start row says it too.
    const alone = stepsView({ ...input(over(classDay(45, [], WAIT)), 0.45), source: null });
    expect(alone?.headline).toBe(
      'A winter storm warning was out for Thursday. It is over now, but it still sets this chance.',
    );
    expect(alone?.rows[0]?.text).toBe(
      'A winter storm warning was out for Thursday. It is over now. For Tahoe-Truckee, days like that start at 45%.',
    );
    // The test step moved it most: the headline is the parts', of an alert that was out.
    const step = { kind: 'trial', points: 9, state: 'MO', days: 12, delayBefore: null };
    const trial = classDay(45, [step as unknown as ReasonDetail], WAIT);
    const moved = stepsView({ ...input(over(trial), 0.54), lines: ['This test looks back.'] });
    expect(moved?.rows.at(-1)?.key).toBe('trial');
    expect(moved?.headline).toBe(
      'A winter storm warning was out for Thursday. It is over now. The parts below add up to this chance.',
    );
    for (const view of [parts, alone, moved]) {
      expect(view).not.toBeNull();
      expect(JSON.stringify(view)).not.toContain('is out');
    }
  });

  it('says a Missouri day after a winter closing comes from the state’s school records', () => {
    const record = {
      base: { kind: 'state_record', points: 32, state: 'MO', borrowed: false, live: false },
      reasons: [],
    } as unknown as WhyDetail;
    const view = stepsView(input(record, 0.32));
    expect(view?.headline).toBe(
      'School was closed or remote for winter weather the day before. In Missouri, more than 3 in 10 districts have no school the next day too.',
    );
    expect(view?.rows).toEqual([
      {
        key: 'start',
        number: '32%',
        points: 32,
        title: 'Right after a day with no school',
        text: 'This chance comes from Missouri’s list of school days lost to weather. We look at the school day after a day off for winter weather. No winter alert was out on those days. School was off again on more than 3 in 10 of them.',
        parts: null,
      },
    ]);
    expect(view?.total).toEqual({ label: 'All together', number: '32%' });
    if (view !== null) readsPlain(view);
  });

  it('says a first day back after a storm on days off comes from Missouri’s own list', () => {
    const back = (points: number, storm: string, reasons: readonly object[] = []): WhyDetail =>
      ({
        base: { kind: 'days_off', points, state: 'MO', storm, borrowed: false, live: false },
        reasons,
      }) as unknown as WhyDetail;
    const view = stepsView(input(back(42, 'winter_storm_warning'), 0.42));
    expect(view?.headline).toBe(
      'A winter storm warning was out over the days off. In Missouri, more than 2 in 5 districts have no school the first day back.',
    );
    expect(view?.rows).toEqual([
      {
        key: 'start',
        number: '42%',
        points: 42,
        title: 'First day back after a storm',
        text: 'This chance comes from Missouri’s list of school days lost to weather. Those are first days back after a winter storm, ice storm or blizzard warning. They had no winter alert. More than 2 in 5 of those days had no school.',
        parts: null,
      },
    ]);
    expect(view?.total).toEqual({ label: 'All together', number: '42%' });
    // Beside a row that names a storm warning, never that the chance has nothing to do with one.
    expect(JSON.stringify(view)).not.toContain('does not come from storm warning days');
    if (view !== null) readsPlain(view);
    // The forecast's snow raises it from there, as it raises the day after a winter closing.
    const line = 'The forecast has 6 to 8 inches of snow.';
    const snow = { kind: 'snow_total', points: 15, low: 6, high: 8, against: 'none', at: null };
    const raised = stepsView({
      ...input(back(21, 'advisory', [{ ...snow, overnight: false }]), 0.36),
      lines: [line],
    });
    expect(raised?.headline).toBe(
      'A winter advisory was out over the days off. In Missouri, more than 1 in 5 districts have no school the first day back.',
    );
    expect(raised?.rows.map((one) => one.points)).toEqual([21, 15]);
    if (raised !== null) readsPlain(raised);
  });

  it('says another state’s day after a winter closing comes from Missouri’s record, plainly', () => {
    const lent = {
      base: { kind: 'state_record', points: 32, state: 'MO', borrowed: true, live: false },
      reasons: [],
    } as unknown as WhyDetail;
    const view = stepsView(input(lent, 0.32));
    expect(view?.headline).toBe(
      'School was closed or remote for winter weather the day before. In Missouri, more than 3 in 10 districts have no school the next day too. We use Missouri’s number here.',
    );
    expect(view?.rows).toEqual([
      {
        key: 'start',
        number: '32%',
        points: 32,
        title: 'Right after a day with no school',
        text: 'This chance comes from Missouri’s list of school days lost to weather. We look at the school day after a day off for winter weather. No winter alert was out on those days. School was off again on more than 3 in 10 of them. We use Missouri’s list in other states too.',
        parts: null,
      },
    ]);
    expect(view?.total).toEqual({ label: 'All together', number: '32%' });
    if (view !== null) readsPlain(view);
    // True to the whole percent at another level, as Missouri's own day after is.
    const other = stepsView(
      input(
        {
          base: { kind: 'state_record', points: 33, state: 'MO', borrowed: true, live: false },
          reasons: [],
        } as unknown as WhyDetail,
        0.33,
      ),
    );
    expect(other?.headline).toContain('In Missouri, 1 in 3 districts have no school the next day');
    if (other !== null) readsPlain(other);
  });

  describe('the day after a winter closing by its forecast high', () => {
    const LIST =
      'This chance comes from Missouri’s list of school days lost to weather. We look at the school day after a day off for winter weather.';
    const ENDS =
      'The chance is highest when the day’s high is 32 degrees or less. It is lowest at 45 degrees or more.';
    const LOWER =
      'In most other states, fewer schools stay closed a second day, so we start lower.';
    const seen = (base: object, points: number, why: object = {}): PlainWhyView => {
      const view = stepsView({
        ...input(
          {
            base: {
              kind: 'after_high',
              points,
              lower: false,
              borrowed: false,
              live: false,
              ...base,
            },
            reasons: [],
            ...why,
          } as unknown as WhyDetail,
          points / 100,
        ),
        // Kansas starts lower.
        ...('lower' in base && base.lower === true ? { state: 'KS' } : {}),
      });
      if (view === null) throw new Error('no why');
      readsPlain(view);
      return view;
    };

    it('says a freeze, a thaw and what is between them', () => {
      const cases: readonly (readonly [number, number, string])[] = [
        [
          49,
          25,
          'and it stays below freezing. The forecast high is 25 degrees. On cold days like this, more schools stay closed.',
        ],
        [
          49,
          -4,
          'and it stays below freezing. The forecast high is 4 degrees below zero. On cold days like this, more schools stay closed.',
        ],
        [
          49,
          1,
          'and it stays below freezing. The forecast high is 1 degree. On cold days like this, more schools stay closed.',
        ],
        [
          49,
          -1,
          'and it stays below freezing. The forecast high is 1 degree below zero. On cold days like this, more schools stay closed.',
        ],
        [
          49,
          31,
          'and it stays below freezing. The forecast high is 31 degrees. On cold days like this, more schools stay closed.',
        ],
        [
          49,
          32,
          'and it does not get above freezing. The forecast high is 32 degrees. On cold days like this, more schools stay closed.',
        ],
        [8, 45, 'but it warms up to 45 degrees. On days this warm, most schools open again.'],
        [8, 58, 'but it warms up to 58 degrees. On days this warm, most schools open again.'],
      ];
      for (const [points, high, said] of cases) {
        expect(seen({ high }, points).headline).toBe(`School was off the day before, ${said}`);
      }
      for (const [points, high] of [
        [44, 33],
        [24, 38],
        [10, 44],
      ] as const) {
        expect(seen({ high }, points).headline).toBe(
          `School was off the day before. The forecast high is ${String(high)} degrees. The colder it stays, the higher the chance.`,
        );
      }
      expect(seen({ high: 25 }, 49).rows).toEqual([
        {
          key: 'start',
          number: '49%',
          points: 49,
          title: 'Right after a day with no school',
          text: `${LIST} ${ENDS}`,
          parts: null,
        },
      ]);
    });

    it('says why another state starts lower', () => {
      const view = seen({ high: 25, lower: true }, 14);
      expect(view.headline).toBe(seen({ high: 25 }, 49).headline);
      expect(view.rows[0]?.text).toBe(`${LIST} ${ENDS} ${LOWER}`);
      expect(view.total).toEqual({ label: 'All together', number: '14%' });
    });

    it('says that the chance starts at a set number where there is no high, never that it is warm or cold', () => {
      const own = seen({ high: null }, 32);
      const other = seen({ high: null, lower: true }, 8);
      for (const view of [own, other]) {
        expect(view.headline).toBe(
          'School was off the day before. We have no forecast high for Thursday. So the chance starts at a set number.',
        );
        expect(JSON.stringify(view)).not.toMatch(/degrees|freezing|warm|cold/u);
      }
      expect(own.rows[0]?.text).toBe(
        'This chance comes from Missouri’s list of school days lost to weather. We look at the school day after a day off for winter weather. No winter alert was out on those days. School was off again on more than 3 in 10 of them.',
      );
      expect(other.rows[0]?.text).toBe(`${LIST} ${LOWER}`);
    });

    it('says an alert day starts no lower, and names its alert', () => {
      const view = seen({ high: 25, weather: 'advisory' }, 49);
      expect(view.headline).toBe(
        'School was off the day before, and it stays below freezing. A winter advisory is out too. On cold days like this, more schools stay closed.',
      );
      expect(seen({ high: 32, alert: 'ice_storm_warning' }, 49).headline).toBe(
        'School was off the day before, and it does not get above freezing. An ice storm warning is out too. On cold days like this, more schools stay closed.',
      );
      // Over freezing each degree still counts; from 45 on the rule holds up no day, so no claim.
      expect(seen({ high: 34, weather: 'advisory' }, 39).headline).toBe(
        'School was off the day before. The forecast high is 34 degrees. A winter advisory is out too. The colder it stays, the higher the chance.',
      );
      expect(seen({ high: 50, weather: 'advisory' }, 8).headline).toBe(
        'School was off the day before. The forecast high is 50 degrees. A winter advisory is out too.',
      );
      expect(view.rows[0]?.title).toBe('Winter advisory');
      expect(view.rows[0]?.text).toBe(
        `${LIST} ${ENDS} With no alert, this day starts at 49%. With a winter advisory, the chance starts at least that high.`,
      );
      expect(seen({ high: 25, alert: 'ice_storm_warning' }, 49).rows[0]?.title).toBe(
        'Ice storm warning',
      );
      const over = seen({ high: 25, weather: 'advisory' }, 49, { alertOver: true });
      expect(over.headline).toBe(
        'School was off the day before, and it stays below freezing. A winter advisory was out for Thursday. It is over now. On cold days like this, more schools stay closed.',
      );
    });

    it('says once that snow or ice in the forecast raised the chance', () => {
      const UP = 'The forecast has snow or ice, so the chance goes up.';
      const snow = {
        kind: 'snow_total',
        points: 12,
        low: 2,
        high: 3,
        overnight: false,
        against: 'none',
        at: null,
      };
      const ice = { kind: 'ice', points: 5, inches: 0.1, at: null };
      const raised = (
        high: number | null,
        reasons: readonly object[],
        why: object = {},
      ): string => {
        const total = reasons.reduce((sum, line) => sum + (line as { points: number }).points, 1);
        const view = stepsView({
          ...input(
            {
              base: { kind: 'after_high', points: 1, high, lower: true },
              reasons,
              ...why,
            } as unknown as WhyDetail,
            total / 100,
          ),
          lines: reasons.map(() => 'The forecast shows snow.'),
        });
        if (view === null) throw new Error('no why');
        readsPlain(view);
        return view.headline ?? '';
      };
      for (const high of [20, 32, 38, 50, null]) {
        const calm = seen({ high, lower: true }, 1).headline ?? '';
        expect(calm).not.toContain(UP);
        // Snow raises to a number of its own whatever the high, so colder need not add there.
        const before = calm.replace(' The colder it stays, the higher the chance.', '');
        expect(before === calm).toBe(high !== 38);
        for (const reasons of [[snow], [ice], [snow, ice]]) {
          expect(raised(high, reasons)).toBe(`${before} ${UP}`);
          // An alert out now that does not count for the day has no line of its own.
          expect(raised(high, reasons, { alertOut: true })).toBe(`${before} ${UP}`);
        }
      }
      const watch = { alert: 'winter_storm_watch' };
      expect(raised(50, [snow], { watch }).split(UP)).toHaveLength(2);
      const alertFrom = { alert: 'winter_weather_advisory', at: new Date('2027-01-07T16:00:00Z') };
      const late = raised(50, [snow], { alertOut: true, alertFrom });
      expect(late).not.toContain(UP);
      expect(late).toContain('The snow or ice in the forecast does raise it.');
    });
  });

  it('says that Missouri’s list is lent where another state is at its level', () => {
    const LENT = 'We use Missouri’s list in other states too.';
    const text = (base: object, points: number, state: string | null): string => {
      const why = {
        base: { kind: 'after_high', points, borrowed: false, live: false, ...base },
        reasons: [],
      } as unknown as WhyDetail;
      const view = stepsView({ ...input(why, points / 100), state });
      if (view === null) throw new Error('no why');
      readsPlain(view);
      return view.rows[0]?.text ?? '';
    };
    for (const [base, points] of [
      [{ high: 25, lower: false }, 49],
      [{ high: null, lower: false }, 32],
      [{ high: 25, lower: false, weather: 'advisory' }, 49],
    ] as const) {
      const own = text(base, points, 'MO');
      expect(own).not.toContain('other states');
      expect(text(base, points, 'KY')).toBe(`${own} ${LENT}`);
      expect(text(base, points, null)).toBe(`${own} ${LENT}`);
    }
    // Missouri, or a Kentucky, that starts lower than the list: not for the other states' reason,
    // and on a day with no high no share of the list's days (its number is not that share).
    for (const [base, points] of [
      [{ high: 25, lower: true }, 28],
      [{ high: null, lower: true }, 16],
      [{ high: 25, lower: true, weather: 'advisory' }, 37],
    ] as const) {
      const here = text(base, points, 'MO');
      expect(here).toContain(' We start lower here than that list says.');
      expect(here).not.toMatch(/other states|School was off again/u);
      expect(text(base, points, 'KY')).toBe(here);
      expect(text(base, points, 'WV')).toBe(
        here.replace(
          'We start lower here than that list says.',
          'In most other states, fewer schools stay closed a second day, so we start lower.',
        ),
      );
    }
    // A state that starts lower says why, and nothing more.
    const lower = text({ high: 25, lower: true }, 14, 'OH');
    expect(lower).not.toContain(LENT);
    expect(lower).toBe(text({ high: 25, lower: true }, 14, null));
  });

  describe('the day a closing was on', () => {
    const LATE = {
      alert: 'winter_weather_advisory',
      at: new Date('2027-01-19T16:00:00Z'),
    };
    const WATCH = { alert: 'winter_storm_watch' };
    const said = (day: string, base: object, points: number, why: object = {}): string => {
      const view = stepsView({
        ...input(
          { base: { live: false, ...base }, reasons: [], ...why } as unknown as WhyDetail,
          points / 100,
        ),
        day,
      });
      if (view === null) throw new Error('no why');
      readsPlain(view);
      return view.headline ?? '';
    };
    const high = { kind: 'after_high', points: 24, high: 38, lower: false };
    const mo = { kind: 'state_record', points: 32, state: 'MO', borrowed: false };
    /** Each kind of day right after a closing: how its line starts, before when it was. */
    const kinds: readonly (readonly [object, number, object, string])[] = [
      [high, 24, {}, 'School was off'],
      [{ ...high, high: 25 }, 24, {}, 'School was off'],
      [{ ...high, high: 52 }, 24, {}, 'School was off'],
      [{ ...high, high: null }, 24, {}, 'School was off'],
      [{ ...high, weather: 'advisory' }, 24, {}, 'School was off'],
      [high, 24, { alertOut: true, alertFrom: LATE }, 'School was off'],
      [high, 24, { watch: WATCH }, 'School was off'],
      [{ kind: 'day_after', points: 1 }, 1, {}, 'School was off'],
      [{ kind: 'day_after', points: 9 }, 9, {}, 'School was off'],
      [{ kind: 'day_after', points: 1 }, 1, { alertOut: true }, 'School was off'],
      [{ kind: 'day_after', points: 1 }, 1, { alertOut: true, alertFrom: LATE }, 'School was off'],
      [{ kind: 'day_after', points: 1 }, 1, { watch: WATCH }, 'School was off'],
      [{ kind: 'pooled', points: 1, scope: 'region', borrowed: true }, 1, {}, 'School was off'],
      [{ ...mo, points: 66, weather: 'advisory', after: true }, 66, {}, 'School was off'],
      [
        { ...mo, points: 66, alert: 'ice_storm_warning', after: true, floor: 'advisory' },
        66,
        {},
        'School was off',
      ],
      [mo, 32, {}, 'School was closed or remote for winter weather'],
      [
        { ...mo, weather: 'advisory', floor: 'day_after', borrowed: true },
        32,
        {},
        'School was closed or remote for winter weather',
      ],
    ];

    it.each([
      ['midweek', '2027-01-13', 'the day before'],
      ['a Friday', '2027-01-15', 'the day before'],
      ['a Tuesday after a school Monday', '2027-01-12', 'the day before'],
      ['a Monday', '2027-01-11', 'on Friday'],
      ['the Tuesday after Martin Luther King Jr. Day', '2027-01-19', 'on Friday'],
      ['the Tuesday after Presidents’ Day', '2027-02-16', 'on Friday'],
    ])('is said truly on %s', (_name, day, when) => {
      for (const [base, points, why, start] of kinds) {
        const line = said(day, base, points, why);
        expect(line.startsWith(`${start} ${when}`), line).toBe(true);
        if (when !== 'the day before') expect(line).not.toMatch(/the day before|the next day/u);
      }
    });

    it('says the whole line of a Monday after a Friday closing', () => {
      expect(said('2027-01-11', { ...high, high: 25 }, 24)).toBe(
        'School was off on Friday, and it stays below freezing. The forecast high is 25 degrees. On cold days like this, more schools stay closed.',
      );
      expect(said('2027-01-11', mo, 32)).toBe(
        'School was closed or remote for winter weather on Friday. In Missouri, more than 3 in 10 districts have no school the next school day.',
      );
    });
  });

  it('says an alert day right after a winter closing starts at the day after’s number or higher', () => {
    const floor = (base: object, p: number): WhyDetail =>
      ({
        base: {
          kind: 'state_record',
          points: p,
          state: 'MO',
          floor: 'day_after',
          live: false,
          ...base,
        },
        reasons: [],
      }) as unknown as WhyDetail;
    const lent = stepsView(input(floor({ weather: 'advisory', borrowed: true }, 32), 0.32));
    expect(lent?.headline).toBe(
      'School was closed or remote for winter weather the day before. A winter advisory is out. In Missouri, more than 3 in 10 districts have no school the next day too. The chance starts at least that high. We use Missouri’s number here.',
    );
    expect(lent?.rows).toEqual([
      {
        key: 'start',
        number: '32%',
        points: 32,
        title: 'Winter advisory',
        text: 'This chance comes from Missouri’s list of school days lost to weather. We look at the school day after a day off for winter weather. No winter alert was out on those days. School was off again on more than 3 in 10 of them. With a winter advisory, the chance starts at least that high. We use Missouri’s list in other states too.',
        parts: null,
      },
    ]);
    expect(lent?.total).toEqual({ label: 'All together', number: '32%' });
    if (lent !== null) readsPlain(lent);
    // A cold warning day; a lake effect snow warning day; Missouri's own record, not lent.
    const cold = stepsView(input(floor({ weather: 'cold', borrowed: true }, 32), 0.32));
    expect(cold?.rows[0]?.title).toBe('Cold warning');
    expect(cold?.headline).toContain(
      'A cold warning is out. In Missouri, more than 3 in 10 districts have no school the next day too. The chance starts at least that high.',
    );
    expect(cold?.rows[0]?.text).toContain(
      'With a cold warning, the chance starts at least that high.',
    );
    if (cold !== null) readsPlain(cold);
    const lake = stepsView(input(floor({ weather: 'lake_snow', borrowed: true }, 32), 0.32));
    expect(lake?.rows[0]?.title).toBe('Lake effect snow warning');
    if (lake !== null) readsPlain(lake);
    const own = stepsView(input(floor({ alert: 'ice_storm_warning', borrowed: false }, 33), 0.33));
    expect(own?.headline).toBe(
      'School was closed or remote for winter weather the day before. An ice storm warning is out. In Missouri, 1 in 3 districts have no school the next day too. The chance starts at least that high.',
    );
    expect(own?.rows[0]?.text).not.toContain('other states');
    if (own !== null) readsPlain(own);
  });

  it('says a Missouri alert day comes from the state’s own list of school days lost to weather', () => {
    const record = (base: object): WhyDetail =>
      ({
        base: { kind: 'state_record', state: 'MO', borrowed: false, live: false, ...base },
        reasons: [],
      }) as unknown as WhyDetail;
    const first = stepsView(input(record({ points: 39, weather: 'advisory' }), 0.39));
    expect(first?.headline).toBe(
      'A winter advisory is out. In Missouri, more than 1 in 3 districts have no school on days like this.',
    );
    expect(first?.rows).toEqual([
      {
        key: 'start',
        number: '39%',
        points: 39,
        title: 'Winter advisory',
        text: 'This chance comes from Missouri’s own list of school days lost to weather. We look at winter advisory days. School was off on more than 1 in 3 of them.',
        parts: null,
      },
    ]);
    if (first !== null) readsPlain(first);
    const later = stepsView(
      input(record({ points: 98, alert: 'winter_storm_warning', after: true }), 0.98),
    );
    expect(later?.headline).toBe(
      'School was off the day before. A winter storm warning is out. In Missouri, 49 in 50 districts have no school on days like this.',
    );
    expect(later?.rows[0]?.title).toBe('Winter storm warning');
    expect(later?.rows[0]?.text).toBe(
      'This chance comes from Missouri’s own list of school days lost to weather. We look at winter storm warning days, right after a day with no school. School was off on 49 in 50 of them.',
    );
    if (later !== null) readsPlain(later);
    const cold = stepsView(input(record({ points: 77, weather: 'cold' }), 0.77));
    expect(cold?.rows[0]?.text).toBe(
      'This chance comes from Missouri’s own list of school days lost to weather. We look at cold warning days. School was off on more than 3 in 4 of them.',
    );
    expect(cold?.headline).toContain('A cold warning is out.');
    // An ice storm warning day at the record's advisory days' share: it starts at least that high.
    const ice = stepsView(
      input(
        record({ points: 66, alert: 'ice_storm_warning', after: true, floor: 'advisory' }),
        0.66,
      ),
    );
    expect(ice?.headline).toBe(
      'School was off the day before. An ice storm warning is out. We look at winter advisory days right after a day off. In Missouri, more than 3 in 5 districts have no school on them. The chance starts at least that high.',
    );
    expect(ice?.rows[0]?.title).toBe('Ice storm warning');
    expect(ice?.rows[0]?.text).toBe(
      'This chance comes from Missouri’s own list of school days lost to weather. We look at winter advisory days, right after a day with no school. School was off on more than 3 in 5 of them. With an ice storm warning, the chance starts at least that high.',
    );
    if (ice !== null) readsPlain(ice);
    const blizzard = stepsView(
      input(record({ points: 39, alert: 'blizzard_warning', floor: 'advisory' }), 0.39),
    );
    expect(blizzard?.rows[0]?.text).toContain(
      'With a blizzard warning, the chance starts at least that high.',
    );
    expect(blizzard?.headline).toContain('A blizzard warning is out.');
    if (blizzard !== null) readsPlain(blizzard);
  });

  it('shows no why where the published parts do not add to the chance', () => {
    expect(stepsView(input(classDay(30, [], WAIT), 0.31))).toBeNull();
    // A line it cannot say and no fallback.
    const timing = [{ kind: 'timing', points: 4 }] as unknown as ReasonDetail[];
    expect(stepsView(input(classDay(30, timing, { ...WAIT, fc: 6 }), 0.34))).toBeNull();
  });

  it('keeps today’s sentence for a bus hour timing day’s lines', () => {
    const view = stepsView({
      ...input(classDay(30, [snow(12), cold(2, 10)], { ...WAIT, fc: 6 }), 0.44),
      lines: ['Today’s snow sentence.', 'Today’s cold sentence.'],
    });
    expect(view?.rows.map((row) => [row.number, row.title, row.text]).slice(2)).toEqual([
      ['+12', 'Snow', 'Today’s snow sentence.'],
      ['+2', 'Wind chill at the bus stop', 'Today’s cold sentence.'],
    ]);
  });
});

describe('a district whose alert days a winter are not known', () => {
  it('shows the start row’s alert alone, never that how often the alerts come is not known (the owner, Nov 30)', () => {
    const file = { ...FILE, winter: [null, [0, 0, 0]] } as unknown as StandingFile;
    // A storm warning day at its level, 45%: no place part to say, and no snow.
    const view = stepsView(input(classDay(45, [], WAIT), 0.45, { file }));
    expect(view?.rows.map((row) => row.key)).toEqual(['start']);
    expect(view?.rows[0]?.title).toBe('Winter storm warning');
    expect(strings(view ?? ({} as PlainWhyView)).join(' ')).not.toMatch(
      /do not know|not known|how often these alerts come here/iu,
    );
    if (view !== null) readsPlain(view);
  });
});

describe('the start row, true to its base', () => {
  /** An ordinary day's view, from a base of `kind` naming `alert` (or the weather). */
  const ordinary = (base: Record<string, unknown>, chance = 0.3) =>
    stepsView(
      input(
        {
          base: { live: false, borrowed: false, ...base, points: 30 },
          reasons: [],
        } as unknown as WhyDetail,
        chance,
      ),
    );

  it('says that its own days made the chance once, in the start row', () => {
    for (const borrowed of [false, true]) {
      const view = ordinary({ kind: 'alert', alert: 'ice_storm_warning', borrowed });
      expect(view?.rows[0]?.title).toBe('Ice storm warning');
      // The title names the alert, so the line does not say it again.
      expect(view?.rows[0]?.text).not.toMatch(/(?:Those are|We look at) days with/u);
      expect(view?.rows[0]?.text).toContain('This chance comes from Tahoe-Truckee’s own past days');
      if (view !== null) readsPlain(view);
    }
    // No standing file: the same start row.
    const bare = stepsView({
      ...input(
        {
          base: {
            kind: 'alert',
            points: 30,
            alert: 'winter_storm_warning',
            borrowed: false,
            live: false,
          },
          reasons: [],
        } as unknown as WhyDetail,
        0.3,
      ),
      source: null,
    });
    expect(bare?.rows[0]?.text).toContain('This chance comes from Tahoe-Truckee’s own past days');
  });

  it('never says that a school’s past days are too few or not on file, whatever the files hold', () => {
    const empty = { advisory: [], warning: [], cold: [] };
    const files = [
      { ...FILE, record: empty },
      {
        ...FILE,
        record: { advisory: [[0, 0, 0, 0]], warning: [[0, 0, 0, 0]], cold: [[0, 0, 0, 0]] },
      },
      FILE,
    ] as unknown as StandingFile[];
    const bases: Record<string, unknown>[] = [];
    for (const borrowed of [false, true]) {
      for (const alert of [
        'winter_storm_warning',
        'ice_storm_warning',
        'blizzard_warning',
        'winter_weather_advisory',
        'extreme_cold_warning',
      ]) {
        bases.push({ kind: 'alert', alert, borrowed });
        bases.push({ kind: 'pooled', scope: 'county', alert, borrowed, of: 'districts' });
      }
      for (const weather of ['advisory', 'cold', 'lake_snow', null]) {
        bases.push({ kind: 'similar_days', weather, borrowed });
      }
      bases.push({ kind: 'day_after' });
    }
    let own = 0;
    for (const file of files) {
      for (const base of bases) {
        const view = stepsView(
          input(
            {
              base: { live: false, borrowed: false, ...base, points: 30 },
              reasons: [],
            } as unknown as WhyDetail,
            0.3,
            { file },
          ),
        );
        if (view === null) continue;
        // Its own past days of the kind (an alert or a weather) made the chance.
        const named = (base.alert ?? base.weather ?? null) !== null;
        const fromOwn =
          named && base.kind !== 'pooled' && (view.rows[0]?.text ?? '').includes('own past days');
        if (fromOwn) own += 1;
        // Never that a school's days are too few, or not on file, or cannot be shown (the owner,
        // Nov 30).
        expect([base, /on file|too few|cannot show/iu.test(strings(view).join(' '))]).toEqual([
          base,
          false,
        ]);
      }
    }
    expect(own).toBeGreaterThan(10);
  });

  it('names a pool’s alert in the title alone', () => {
    for (const borrowed of [false, true]) {
      for (const alert of ['winter_storm_warning', 'ice_storm_warning', 'blizzard_warning']) {
        const view = ordinary({
          kind: 'pooled',
          scope: 'county',
          alert,
          borrowed,
          of: 'districts',
        });
        expect(view?.rows[0]?.title).toMatch(/warning$/u);
        expect(view?.rows[0]?.text).not.toMatch(/(?:Those are|We look at) days with/u);
        if (view !== null) readsPlain(view);
      }
    }
  });

  it('shows the build-up alone on every base: no box of past days, no verdict and no ending', () => {
    const shapes: Record<string, unknown>[] = [];
    for (const borrowed of [false, true]) {
      for (const alert of ['winter_storm_warning', 'ice_storm_warning', 'blizzard_warning', null]) {
        shapes.push({ kind: 'alert', alert: alert ?? 'winter_storm_warning', borrowed });
        shapes.push({
          kind: 'pooled',
          scope: 'nation',
          alert,
          weather: null,
          borrowed,
          of: 'districts',
        });
      }
      for (const weather of ['advisory', 'cold', 'lake_snow', 'tropical', null]) {
        shapes.push({ kind: 'similar_days', weather, borrowed });
        shapes.push({
          kind: 'pooled',
          scope: 'region',
          alert: null,
          weather,
          borrowed,
          of: 'districts',
        });
      }
      shapes.push({ kind: 'day_after', borrowed });
    }
    for (const base of shapes) {
      const view = ordinary(base);
      expect(view, JSON.stringify(base)).not.toBeNull();
      const row = view?.rows[0]?.text ?? '';
      // An own base of an alert or weather made the chance, and its start row says so.
      const own = base.kind !== 'pooled' && (base.alert ?? base.weather ?? null) !== null;
      if (own) expect([base, row.startsWith('This chance comes from')]).toEqual([base, true]);
      expect(Object.keys(view ?? {})).toEqual(WHY_PARTS);
      expect(strings(view ?? ({} as PlainWhyView)).join(' ')).not.toMatch(
        /these past days|closing lists|no school on \d+ of|tends to|districts near it/iu,
      );
      if (view !== null) readsPlain(view);
    }
  });
});

describe('the truth of every row', () => {
  // Every combination of the published parts a class day can have, through the panel's rows.
  const placements = [
    { region: [], held: [] },
    { region: [[0, -2, 0]], held: [] },
    { region: [[0, 3, 0]], held: [] },
    { region: [], held: [[0, -3, 0, 0, 1]] },
    { region: [[0, -2, 0]], held: [[0, -1, -1, 0, 3]] },
    // None today (every hold lowers), but the pull toward a typical district's chance can raise.
    { region: [], held: [[0, 3, 0, 0, 1]] },
  ];
  const bases = [
    { winter: [5.7, 11.2, 0.3], points: 4 }, // more advisories than a typical district
    { winter: [1.2, 0.4, 0.1], points: 13 }, // fewer
    { winter: [4, 1.4, 0.3], points: 10 }, // the same
  ];
  const forecasts: readonly (readonly [WhyDetail['read'], readonly ReasonDetail[]])[] = [
    [WAIT, []],
    [{ ...WAIT, fc: 4 }, []],
    [{ fc: null, snow: 0, feels: null, ice: null, held: null }, []],
    [{ fc: null, snow: 0.4, feels: null, ice: null, held: 'low' }, [snow(-6)]],
    [{ fc: null, snow: 3.9, feels: 13, ice: null, held: 'high' }, [snow(20), cold(1, 13)]],
    [{ fc: null, snow: 3.9, feels: 13, ice: null, held: null }, [cold(1, 13)]],
    [{ fc: null, snow: 2, feels: -5, ice: 0.12, held: 'low' }, [snow(-4), ice(2), cold(1, -5)]],
    [{ fc: null, snow: 2, feels: 8, ice: 0.12, held: 'floor' }, [snow(-3), ice(2), cold(1, 8)]],
    [{ fc: null, snow: 6, feels: 8, ice: 0.12, held: null }, [snow(5), ice(2), cold(1, 8)]],
    [{ fc: null, snow: 6, feels: null, ice: 0.12, held: 'cap' }, [snow(5), ice(2)]],
    [{ fc: null, snow: 6, feels: 4, ice: 0, held: null }, [snow(5)]],
  ];
  const cases: {
    name: string;
    view: PlainWhyView | null;
    parts: Parameters<typeof pickOf>[0];
    f: number;
    s: number | null;
    low: boolean;
  }[] = [];
  for (const [p, placement] of placements.entries()) {
    for (const [b, base] of bases.entries()) {
      for (const [f, [read, reasons]] of forecasts.entries()) {
        const file = {
          ...FILE,
          winter: [base.winter, [0, 0, 0]],
          region: { ...FILE.region, advisory: placement.region },
          held: { ...FILE.held, advisory: placement.held },
        } as unknown as StandingFile;
        const region = placement.region[0]?.[1] ?? 0;
        const held = placement.held.reduce(
          (sum, r) => sum + (r[1] ?? 0) + (r[2] ?? 0) + (r[3] ?? 0),
          0,
        );
        const points = 10 + base.points - 10 + region + held;
        const lines = reasons.reduce((sum, r) => sum + r.points, 0);
        // A chance the pipeline could publish: a base and a total of 1% or more.
        if (points < 1 || points + lines < 1) continue;
        const chance = (points + lines) / 100;
        const why = classDay(points, reasons, read, { alert: 'winter_weather_advisory' });
        const standing = points - 10 - region - held;
        const sumOf = (kind: string) =>
          reasons.filter((r) => r.kind === kind).reduce((s, r) => s + r.points, 0);
        cases.push({
          name: `placement ${String(p)}, base ${String(b)}, forecast ${String(f)}`,
          view: stepsView(input(why, chance, { file })),
          parts: {
            standing,
            region,
            held,
            snow: sumOf('snow_total'),
            ice: sumOf('ice'),
            cold: sumOf('wind_chill'),
            history: 0,
            saidOpen: 0,
          },
          f: base.winter[0] ?? 0,
          s: read?.snow ?? null,
          low: read?.held === 'low',
        });
      }
    }
  }

  const { build } = chanceFormat.plain;

  it.each(cases)('$name adds up, and says each part true to its sign', (one) => {
    const { view, parts, f, s, low } = one;
    expect(view).not.toBeNull();
    if (view === null) return;
    const percent = Number(view.title.replace(/\D/g, ''));
    expect(view.rows.reduce((sum, row) => sum + amountOf(row.number), 0)).toBe(percent);
    expect(view.rows.map((row) => row.points)).toEqual(
      view.rows.map((row) => amountOf(row.number)),
    );
    expect(view.total).toEqual({ label: 'All together', number: `${String(percent)}%` });
    expect(view.rows[0]?.key).toBe('start');
    expect(view.rows.length).toBeLessThanOrEqual(7);
    expectNoTwoAlike(view);
    // No row for a part that did not move the chance (a joined row's parts count).
    for (const row of view.rows.slice(1)) {
      const moved = row.points !== 0 || (row.parts ?? []).some((part) => amountOf(part.number));
      expect([row.key, moved]).toEqual([row.key, true]);
    }
    // Each fold's parts add to the row, and the row says each part it joins.
    for (const row of view.rows) {
      if (row.parts === null) continue;
      const last = row.parts.at(-1);
      expect(last?.number).toBe(row.number);
      const each = row.parts.slice(0, -1).reduce((sum, part) => sum + amountOf(part.number), 0);
      expect(each).toBe(amountOf(row.number));
    }
    // The place's parts, each its own row only where it moved the chance (COPY-RULES 1), so
    // each title agrees with its own sign (S2).
    const place = view.rows.find((row) => row.key === 'place');
    const region = view.rows.find((row) => row.key === 'region');
    const held = view.rows.find((row) => row.key === 'held');
    expect([place !== undefined, region !== undefined, held !== undefined]).toEqual([
      parts.standing !== 0,
      parts.region !== 0,
      parts.held !== 0,
    ]);
    if (place !== undefined) {
      expect(place.number).toBe(chanceFormat.points(parts.standing));
      // The title follows its days against the typical district's, which its sign agrees with.
      expect(place.title).toMatch(
        f > 4 ? / (are common|come more often) here$/u : / (are rare|come less often) here$/u,
      );
      expect(parts.standing < 0).toBe(f > 4);
      expect(place.text).not.toMatch(/part of the country|days off in a winter/u);
    }
    if (region !== undefined) {
      expect(region.number).toBe(chanceFormat.points(parts.region));
      expect(region.title).toBe(chanceFormat.plain.build.regionTitle);
      expect(region.text).toBe(
        `Districts here close ${parts.region < 0 ? 'less' : 'more'} on days like this.`,
      );
    }
    if (held !== undefined) {
      expect(held.number).toBe(chanceFormat.points(parts.held));
      expect([held.title, held.text]).toEqual([
        build.heldTitle(parts.held > 0),
        build.heldLine(parts.held > 0),
      ]);
      expect(held.text).toContain(parts.held < 0 ? 'we lower this one' : 'We raise this chance');
    }
    if (parts.standing === 0) {
      // How often they come, checked and 0: the quiet line says it.
      expect(view.still).toMatch(
        /^How often winter advisories come here does not change the chance\./u,
      );
    }
    // At "low", no part is said to add and no part is listed.
    const snowRow = view.rows.find((row) => row.key === 'snow');
    if (low && snowRow !== undefined) {
      expect(snowRow.text).toContain(chanceFormat.plain.row.low);
      expect(snowRow.text).not.toMatch(/adds/u);
      expect(snowRow.parts).toBeNull();
    }
    // The headline names the biggest part, true to its sign.
    const pick = pickOf(parts);
    const said = view.headline ?? '';
    switch (pick) {
      case 'standing':
        expect(said).toContain(f > 4 ? 'gets more' : 'gets fewer');
        break;
      case 'region':
        expect(said).toContain(parts.region > 0 ? 'close more' : 'close less');
        break;
      case 'held':
        expect(said).toBe(build.heldLine(parts.held > 0));
        break;
      case 'snow': {
        // "More snow" or "less snow" only where the amounts as shown agree (LR-V5): the floored
        // snow against district 0's usual of 0.91, shown as 0.9.
        const shown = Math.floor((s ?? 0) * 10 + 1e-9);
        const agrees = s === null || (parts.snow > 0 ? shown > 9 : shown < 9);
        if (agrees) expect(said).toContain(parts.snow > 0 ? 'more snow' : 'less snow');
        else
          expect(said).toBe(
            chanceFormat.plain.headline.parts('winter_weather_advisory', 'Thursday'),
          );
        break;
      }
      case 'ice':
        expect(said).toBe(chanceFormat.plain.headline.ice());
        break;
      case 'cold':
        expect(said).toBe(chanceFormat.plain.headline.cold(''));
        break;
      default:
        // The start sets it only when it is the whole chance (LR-V2).
        expect(said).toMatch(
          view.rows.length === 1 ? /That sets this chance\.$/u : /The parts below add up/u,
        );
    }
    readsPlain(view);
  });
});

describe('the build-up says nothing false at its edges (WHY-V2 r2)', () => {
  const { build, headline } = chanceFormat.plain;
  const calm = { fc: null, snow: 1, feels: null, ice: null, held: null } as const;
  const viewOf = (winter: readonly number[], points: number, read: WhyDetail['read']) => {
    const file = { ...FILE, winter: [winter, [0, 0, 0]] } as unknown as StandingFile;
    const why = classDay(points, [], read, { alert: 'winter_weather_advisory' });
    return stepsView(input(why, points / 100, { file }));
  };

  it('says "half" at exactly half a typical district, never "less than half" (B1)', () => {
    // 2 advisories a winter against a typical 4: 118 published districts.
    const view = viewOf([2, 0.7, 0.1], 13, calm);
    const place = view?.rows.find((row) => row.key === 'place');
    expect(place?.text).toContain(
      'About 2 school days a winter. That is half as many as a typical district gets.',
    );
    expect(place?.text).not.toContain('less than half');
    expect(place?.title).toBe('Winter advisories are rare here');
  });

  it('never says the alert sets the chance when how often they come moved it, against its side (S2)', () => {
    // Fewer advisories than a typical district, yet the part takes 3 away: its sign disagrees.
    const view = viewOf([1.2, 0.4, 0.1], 7, calm);
    const place = view?.rows.find((row) => row.key === 'place');
    expect(place?.number).toBe(chanceFormat.points(-3));
    expect(view?.headline).toBe(headline.parts('winter_weather_advisory', 'Thursday'));
    expect(view?.headline).not.toMatch(/sets this chance/u);
  });

  it('names the ice and cold that joined a folded snow row in the quiet line (S5)', () => {
    const read = { fc: null, snow: 1, feels: 20, ice: 0.05, held: null } as const;
    const view = viewOf([4, 1.4, 0.3], 10, read);
    expect(view?.rows.map((row) => row.key)).toEqual(['start']);
    expect(view?.still).toBe(build.still('advisory', true, 'usual', 'both'));
    expect(view?.still).toMatch(
      /The National Weather Service forecast’s snow, ice or cold does not change it\./u,
    );
    const iceOnly = viewOf([4, 1.4, 0.3], 10, { ...read, feels: null });
    expect(iceOnly?.still).toMatch(
      /The National Weather Service forecast’s snow or ice does not change it\./u,
    );
  });

  it('says the snow before the ice and cold that joined its row, its fold under its bar (look S3)', () => {
    const read = { fc: null, snow: 3.9, feels: 13, ice: 0.12, held: 'high' } as const;
    const file = {
      ...FILE,
      winter: [
        [4, 1.4, 0.3],
        [0, 0, 0],
      ],
    } as unknown as StandingFile;
    const why = classDay(10, [snow(9), ice(2), cold(1, 13)], read, {
      alert: 'winter_weather_advisory',
    });
    const view = stepsView(input(why, 0.22, { file }));
    const text = view?.rows.find((row) => row.key === 'snow')?.text ?? '';
    const at = (part: string) => text.indexOf(part);
    expect(at('Each extra inch')).toBeGreaterThanOrEqual(0);
    expect(at('Each extra inch')).toBeLessThan(at('The forecast also shows'));
    expect(at('The forecast also shows')).toBeLessThan(at('Ice adds'));
  });
});

describe('the hero and the rows say what moved the chance (WHY-V2 r3, LR-V2 and LR-V6)', () => {
  const { build, headline, row } = chanceFormat.plain;
  // How often advisories come here matches a typical district, so the place part is 0.
  const file = {
    ...FILE,
    winter: [
      [4, 1.4, 0.3],
      [0, 0, 0],
    ],
  } as unknown as StandingFile;
  const advisory = { alert: 'winter_weather_advisory' } as const;
  const viewOf = (reasons: readonly ReasonDetail[], read: WhyDetail['read'], points = 10) => {
    const total = points + reasons.reduce((sum, one) => sum + one.points, 0);
    const one = input(classDay(points, reasons, read, advisory), total / 100, { file });
    return stepsView({ ...one, lines: reasons.map(() => 'The forecast has this line.') });
  };
  const calm = { fc: null, snow: 2, feels: null, ice: null, held: null } as const;
  const line = (kind: string, points: number) => ({ kind, points }) as unknown as ReasonDetail;

  it.each([
    ['a timing line', line('timing', 2), 'Heaviest snow'],
    ['a when the snow ends line', line('snow_stops', -3), 'When the snow ends'],
    ['a sun line', line('sun', -1), 'Sun before the day'],
  ])('never says the alert sets the chance when only %s moved it', (_, reason, title) => {
    const view = viewOf([reason], calm);
    expect(view?.rows.map((one) => one.key)).toHaveLength(2);
    expect(view?.rows[1]?.title).toBe(title);
    expect(view?.rows[1]?.number).toBe(chanceFormat.points(reason.points));
    expect(view?.headline).toBe(headline.parts('winter_weather_advisory', 'Thursday'));
    expect(view?.headline).not.toMatch(/sets this chance/u);
  });

  it('says the alert sets the chance only when the start is the whole chance', () => {
    const view = viewOf([], calm);
    expect(view?.rows.map((one) => one.key)).toEqual(['start']);
    expect(view?.total.number).toBe('10%');
    expect(view?.headline).toBe(headline.start('winter_weather_advisory', 'Thursday'));
  });

  it('gives ice its own row when the snow moved nothing, with no 0 part in sight (LR-V6)', () => {
    // At "floor" the ice joins the snow; with no snow line the snow part is 0.
    const read = { fc: null, snow: 0.4, feels: null, ice: 0.1, held: 'floor' } as const;
    const view = viewOf([ice(4)], read);
    expect(view?.rows.map((one) => one.key)).toEqual(['start', 'ice']);
    const iceRow = view?.rows[1];
    expect(iceRow?.title).toBe(build.iceTitle('0.1', `10${NBSP}AM`));
    expect(iceRow?.number).toBe('+4');
    expect(iceRow?.parts).toBeNull();
    expect(iceRow?.text).not.toMatch(/snow/iu);
    for (const one of view?.rows ?? []) {
      expect(one.title).not.toMatch(/snow/iu);
      for (const part of one.parts ?? []) expect(amountOf(part.number)).not.toBe(0);
    }
    // The snow is named once, in the quiet line.
    expect(view?.still).toBe(build.still('advisory', true, 'plain', null));
    expect(view?.still).toMatch(
      /The National Weather Service forecast’s snow does not change it\.$/u,
    );
    expect(view?.headline).toBe(headline.ice());
    if (view !== null) readsPlain(view);
  });

  it('gives cold its own row when the snow moved nothing, and the 0 ice stays quiet (LR-V6)', () => {
    const read = { fc: null, snow: 0.4, feels: 5, ice: 0.05, held: 'floor' } as const;
    const view = viewOf([cold(2, 5)], read);
    expect(view?.rows.map((one) => one.key)).toEqual(['start', 'cold']);
    expect(view?.rows[1]?.title).toBe(build.coldTitle(''));
    expect(view?.rows[1]?.parts).toBeNull();
    expect(view?.still).toMatch(
      /The National Weather Service forecast’s snow or ice does not change it\./u,
    );
    expect(view?.rows.map((one) => one.text).join(' ')).not.toContain(row.iceSmall);
  });

  it('says it is the forecast’s snow that does not change the chance beside its cold or ice row, never the forecast', () => {
    // Advisories come more often here and that moved the chance, so the quiet line is the snow's
    // alone: about the usual snow, under a row the same forecast's cold or ice moved.
    const read = { fc: null, snow: 1, feels: 5, ice: null, held: null } as const;
    const some = {
      ...file,
      winter: [
        [5.7, 1.4, 0.3],
        [0, 0, 0],
      ],
    } as unknown as StandingFile;
    for (const [part, given, key] of [
      [cold(6, 5), read, 'cold'],
      [ice(6), { ...read, feels: null, ice: 0.1 }, 'ice'],
    ] as const) {
      const why = classDay(7, [part], given, advisory);
      const view = stepsView(input(why, 0.13, { file: some }));
      expect(view?.rows.map((one) => one.key)).toEqual(['start', 'place', key]);
      expect(view?.rows.at(-1)?.number).toBe('+6');
      expect(view?.still).toBe(
        'The National Weather Service forecast’s snow does not change the chance. The snow is about usual here.',
      );
      if (view !== null) readsPlain(view);
    }
  });
});

describe('the headline agrees with the moved line right above it', () => {
  // The line compares with the forecast before ("Up from 15% yesterday"), the headline with a usual
  // day here ("less snow than usual, so the chance goes down"): both true, and read together a
  // contradiction. Under a line that says the other way the headline says what keeps it there.
  const MOVES = ['up', 'down', 'same', null] as const;
  type Moved = (typeof MOVES)[number];
  const advisory = { alert: 'winter_weather_advisory' } as const;
  /** District 0 with advisories as often as a typical district, and these parts. */
  const fileWith = (over: Record<string, unknown> = {}): StandingFile =>
    ({
      ...FILE,
      winter: [
        [4, 1.4, 0.3],
        [0, 0, 0],
      ],
      ...over,
    }) as unknown as StandingFile;
  const read = (s: number, more: object = {}) =>
    ({ fc: null, snow: s, feels: null, ice: null, held: null, ...more }) as WhyDetail['read'];
  const classed = (
    points: number,
    reasons: readonly ReasonDetail[],
    of: WhyDetail['read'],
    file = fileWith(),
  ): StepsInput => {
    const total = points + reasons.reduce((sum, one) => sum + one.points, 0);
    return input(classDay(points, reasons, of, advisory), total / 100, { file });
  };
  const lineOf = (points: number) =>
    ({
      kind: 'snow_total',
      points,
      low: 2,
      high: 3,
      overnight: false,
      against: 'none',
      at: null,
    }) as unknown as ReasonDetail;
  const plainDay = (
    base: object,
    reasons: readonly ReasonDetail[] = [],
    more: object = {},
  ): StepsInput => {
    const why = {
      base: { borrowed: false, live: false, ...base },
      reasons,
      ...more,
    } as unknown as WhyDetail;
    const total = why.base.points + reasons.reduce((sum, one) => sum + one.points, 0);
    return {
      ...input(why, total / 100),
      lines: reasons.map(() => 'The forecast has 2 to 3 inches of snow.'),
    };
  };
  const similar = { kind: 'similar_days', points: 4 };
  const after = { kind: 'day_after', points: 4 };
  const out = { alertOut: true };
  const TEN = new Date('2026-11-19T18:00:00Z');
  const late = { alertOut: true, alertFrom: { alert: 'winter_storm_warning', at: TEN } };
  const CALM = 'No winter warning or advisory is out.';
  const AFTER = 'School was off the day before.';
  const WATCH =
    'A winter storm watch is out for Thursday. The National Weather Service is watching for a big storm.';
  const TURNS = 'If the watch turns into a warning, it can go up more.';
  const MORE = 'Districts in this part of the country close more on winter advisory days.';
  const LESS = 'Districts in this part of the country close less on winter advisory days.';

  /**
   * [the kind, its day, the headline as it is, and the headline under a line that says the other
   * way: null where no such line can disagree with it].
   */
  const KINDS: readonly (readonly [string, StepsInput, string | null, string | null])[] = [
    [
      'more snow',
      classed(10, [snow(12)], read(3.9)),
      'The forecast has more snow than usual here, so the chance goes up.',
      'The forecast has more snow than usual here. That keeps the chance up.',
    ],
    [
      'less snow',
      classed(10, [snow(-6)], read(0.2)),
      'The forecast has less snow than usual here, so the chance goes down.',
      'The forecast has less snow than usual here. That keeps the chance down.',
    ],
    [
      'ice',
      classed(10, [ice(4)], read(0.4, { ice: 0.1 })),
      'The forecast has ice, so the chance goes up.',
      'The forecast has ice. That keeps the chance up.',
    ],
    [
      'cold',
      classed(10, [cold(2, 5)], read(0.4, { feels: 5 })),
      'It will be very cold at 7 AM, so the chance goes up.',
      'It will be very cold at 7 AM. That keeps the chance up.',
    ],
    [
      'cold, its day named',
      {
        ...classed(10, [cold(2, 5)], read(0.4, { feels: 5 })),
        now: new Date('2026-11-18T11:30:00Z'),
        seven: new Date('2026-11-19T15:00:00Z'),
      },
      'It will be very cold at 7 AM Thursday, so the chance goes up.',
      'It will be very cold at 7 AM Thursday. That keeps the chance up.',
    ],
    [
      'its part of the country, up',
      classed(
        13,
        [],
        read(0.9),
        fileWith({ region: { advisory: [[0, 3, 0]], warning: [], cold: [] } }),
      ),
      `${MORE} So the chance goes up.`,
      `${MORE} That keeps the chance up.`,
    ],
    [
      'its part of the country, down',
      classed(
        7,
        [],
        read(0.9),
        fileWith({ region: { advisory: [[0, -3, 0]], warning: [], cold: [] } }),
      ),
      `${LESS} So the chance goes down.`,
      `${LESS} That keeps the chance down.`,
    ],
    [
      'a winter’s days off, lowered',
      classed(
        7,
        [],
        read(0.9),
        fileWith({ held: { advisory: [[0, -3, 0, 0, 1]], warning: [], cold: [] } }),
      ),
      'Chances this high all winter would mean too many days off. So we lower this one.',
      null,
    ],
    [
      'a winter’s days off, raised',
      classed(
        13,
        [],
        read(0.9),
        fileWith({ held: { advisory: [[0, 3, 0, 0, 1]], warning: [], cold: [] } }),
      ),
      'We raise this chance to bring it nearer to a typical district’s.',
      null,
    ],
    [
      'how often they come',
      input(classDay(30, [], WAIT), 0.3),
      'Tahoe-Truckee gets more storm warnings than a typical district. Places like that close less often when one comes.',
      null,
    ],
    [
      'the alert alone',
      classed(10, [], read(0.9)),
      'A winter advisory is out for Thursday. That sets this chance.',
      null,
    ],
    [
      'more snow, with no standing file',
      { ...classed(10, [snow(12)], read(3.9)), source: null },
      'The forecast has more snow than usual here, so the chance goes up.',
      'The forecast has more snow than usual here. That keeps the chance up.',
    ],
    [
      'less snow, with no standing file',
      { ...classed(10, [snow(-6)], read(0.2)), source: null },
      'The forecast has less snow than usual here, so the chance goes down.',
      'The forecast has less snow than usual here. That keeps the chance down.',
    ],
    [
      'ice, with no standing file',
      { ...classed(10, [ice(4)], read(0.4, { ice: 0.1 })), source: null },
      'The forecast has ice, so the chance goes up.',
      'The forecast has ice. That keeps the chance up.',
    ],
    [
      'cold, with no standing file',
      { ...classed(10, [cold(2, 5)], read(0.4, { feels: 5 })), source: null },
      'It will be very cold at 7 AM, so the chance goes up.',
      'It will be very cold at 7 AM. That keeps the chance up.',
    ],
    [
      'no alert, and snow or ice',
      plainDay(similar, [lineOf(6)]),
      `${CALM} The forecast has snow or ice, so the chance goes up.`,
      `${CALM} The forecast has snow or ice. That keeps the chance up.`,
    ],
    [
      'no alert for the day while one is out, and snow or ice',
      plainDay(similar, [lineOf(6)], out),
      'The forecast has snow or ice, so the chance goes up.',
      'The forecast has snow or ice. That keeps the chance up.',
    ],
    [
      'the day after a day off, and snow or ice',
      plainDay(after, [lineOf(6)]),
      `${AFTER} No winter warning or advisory is out now. The forecast has snow or ice, so the chance goes up.`,
      `${AFTER} No winter warning or advisory is out now. The forecast has snow or ice. That keeps the chance up.`,
    ],
    [
      'the day after a day off while an alert is out, and snow or ice',
      plainDay(after, [lineOf(6)], out),
      `${AFTER} The forecast has snow or ice, so the chance goes up.`,
      `${AFTER} The forecast has snow or ice. That keeps the chance up.`,
    ],
    [
      'no alert and a watch, and snow or ice',
      plainDay(similar, [lineOf(6)], { watch: { alert: 'winter_storm_watch', at: TEN } }),
      `${WATCH} The forecast has snow or ice, so the chance goes up. ${TURNS}`,
      `${WATCH} The forecast has snow or ice. That keeps the chance up. ${TURNS}`,
    ],
    [
      'the day after a closing by its forecast high, and snow or ice',
      plainDay({ kind: 'after_high', points: 24, high: 38, lower: false }, [lineOf(6)]),
      `${AFTER} The forecast high is 38 degrees. The forecast has snow or ice, so the chance goes up.`,
      `${AFTER} The forecast high is 38 degrees. The forecast has snow or ice. That keeps the chance up.`,
    ],
    [
      'no alert',
      plainDay(similar),
      `${CALM.slice(0, -1)}, so the chance is low. Floods, thunderstorms, wind and fog do not change it.`,
      null,
    ],
    ['no alert for the day while one is out', plainDay(similar, [], out), null, null],
    [
      'an alert that starts too late, and snow or ice',
      plainDay(similar, [lineOf(6)], late),
      `A winter storm warning starts at 10${NBSP}AM. Most schools decide before then, so it does not raise this chance. The snow or ice in the forecast does raise it.`,
      null,
    ],
  ];

  const seen = (day: StepsInput, moved: Moved | undefined): PlainWhyView => {
    const view = stepsView(moved === undefined ? day : { ...day, moved });
    if (view === null) throw new Error('no why');
    return view;
  };

  it.each(KINDS)('says it of %s', (_, day, plainly, keeps) => {
    // With no line known, and with none shown, as today.
    expect(seen(day, undefined).headline).toBe(plainly);
    const up = plainly?.includes('chance goes up.') === true;
    for (const moved of MOVES) {
      const view = seen(day, moved);
      const opposite = keeps !== null && moved === (up ? 'down' : 'up');
      expect([moved, view.headline]).toEqual([moved, opposite ? keeps : plainly]);
      // The opposite pair, in any sentence the why adds itself (a line's own are the caller's).
      const said = [view.headline ?? '', ...view.rows.map((row) => row.text)].join(' ');
      if (moved === 'up') expect(said).not.toMatch(/chance goes down/u);
      if (moved === 'down') expect(said).not.toMatch(/chance goes up/u);
      readsPlain(view);
      // Only those words: every number, title and row stays.
      const numbers = (one: PlainWhyView) =>
        one.rows.map((row) => [row.key, row.number, row.title]);
      expect([numbers(view), view.still, view.total]).toEqual([
        numbers(seen(day, undefined)),
        seen(day, undefined).still,
        seen(day, undefined).total,
      ]);
    }
  });

  it('says it under the test step’s row too, which the line counts in', () => {
    const without = classed(10, [snow(12)], read(3.9));
    const why = without.detail.why;
    if (why === null) throw new Error('no why');
    const step = { kind: 'trial', points: -3, state: 'CA', days: 4, delayBefore: null };
    const day: StepsInput = {
      ...without,
      chance: 0.19,
      detail: detail({ ...why, reasons: [...why.reasons, step as unknown as ReasonDetail] }),
      lines: [...without.lines, trialSaid('California', 4)],
    };
    expect(seen(day, 'down').headline).toBe(
      'The forecast has more snow than usual here. That keeps the chance up.',
    );
    expect(seen(day, 'up').headline).toBe(
      'The forecast has more snow than usual here, so the chance goes up.',
    );
  });
});

describe('the snow’s words agree with its amounts as shown (WHY-V2 r4, LR-V5)', () => {
  const { build, headline, row } = chanceFormat.plain;
  const advisory = { alert: 'winter_weather_advisory' } as const;
  /** District 0 with this usual (hundredths) and the advisory's place part 0. */
  const fileWith = (usual: number, alone: number | null = 120) =>
    ({
      ...FILE,
      winter: [
        [4, 1.4, 0.3],
        [0, 0, 0],
      ],
      usual: { advisory: [usual, 120], warning: [562, 177] },
      alone: { advisory: [alone, null], warning: [null, null] },
    }) as unknown as StandingFile;
  const viewOf = (
    usual: number,
    reasons: readonly ReasonDetail[],
    read: WhyDetail['read'],
    alone: number | null = 120,
  ) => {
    const total = 10 + reasons.reduce((sum, one) => sum + one.points, 0);
    const one = input(classDay(10, reasons, read, advisory), total / 100, {
      file: fileWith(usual, alone),
    });
    return stepsView({ ...one, lines: reasons.map(() => 'The forecast has this line.') });
  };
  const readOf = (s: number) =>
    ({ fc: null, snow: s, feels: null, ice: null, held: null }) as const;
  const snowRow = (view: PlainWhyView | null) => view?.rows.find((one) => one.key === 'snow');
  /** No word that weighs the snow against the usual. */
  const COMPARES = /more|less|twice|half|has about/u;

  it.each([
    // [case, usual, raw snow, part, the row's words, the hero says more or less]
    ['Fulton 58: 1.6 shown against the 1.7 usual at +3', 165, 1.68, 3, row.snowMoves(true)],
    [
      'Kansas City 33: 1.4 against 1.4 at +3',
      142,
      1.49,
      3,
      `About the 1.4 inches usual here. ${row.snowMoves(true)}`,
    ],
    [
      'Kansas City 33: 1.44 read, 1.4 against 1.4 at +3',
      142,
      1.44,
      3,
      `About the 1.4 inches usual here. ${row.snowMoves(true)}`,
    ],
    [
      'the snow equal to the usual at +2',
      200,
      2,
      2,
      `About the 2 inches usual here. ${row.snowMoves(true)}`,
    ],
    [
      'the snow equal to the usual at −2',
      150,
      1.5,
      -2,
      `About the 1.5 inches usual here. ${row.snowMoves(false)}`,
    ],
    ['2.5 shown against the 1.4 usual at −2 (S3)', 142, 2.5, -2, row.snowMoves(false)],
    ['2.8 shown against the 1.4 usual at −2 (S3)', 142, 2.8, -2, row.snowMoves(false)],
    ['1.2 shown against the 1.4 usual at +3', 140, 1.2, 3, row.snowMoves(true)],
  ])('never says more or less against the amounts as shown: %s', (_, usual, s, points, said) => {
    const view = viewOf(usual, [snow(points)], readOf(s));
    expect(view).not.toBeNull();
    const one = snowRow(view);
    expect(one?.number).toBe(chanceFormat.points(points));
    expect(one?.text).toBe(said);
    expect(one?.text).not.toMatch(/This forecast has (more|less)/u);
    expect(one?.text.replace(/About the [\d.]+ inch(es)? usual here\. /u, '')).not.toMatch(
      COMPARES,
    );
    // The hero names no comparison either: the parts below add up.
    expect(view?.headline).toBe(headline.parts('winter_weather_advisory', 'Thursday'));
    expect(view?.headline).not.toBe(headline.snow(points > 0));
    if (view !== null) readsPlain(view);
  });

  it.each([
    // Each edge of the side test, one tenth past the usual as shown.
    ['1.5 against 1.4 at +3', 140, 1.5, 3, 'A bit more than the 1.4 inches usual here.'],
    ['1.3 against 1.4 at −3', 140, 1.3, -3, 'A bit less than the 1.4 inches usual here.'],
    [
      '1.68 floored to 1.6 against 1.5 at +3',
      150,
      1.68,
      3,
      'A bit more than the 1.5 inches usual here.',
    ],
    [
      '1.6 against 1.65 shown as 1.7 at −3',
      165,
      1.6,
      -3,
      'A bit less than the 1.7 inches usual here.',
    ],
  ])('says more or less where the amounts as shown agree: %s', (_, usual, s, points, said) => {
    const view = viewOf(usual, [snow(points)], readOf(s));
    expect(snowRow(view)?.text).toBe(said);
    expect(said).toBe(build.snowGap(Math.floor(s * 10 + 1e-9) / 10, usual / 100));
    expect(view?.headline).toBe(headline.snow(points > 0));
  });

  it('keeps the cap’s sentence in the quiet line when the capped snow row moved nothing (S1)', () => {
    const read = { fc: null, snow: 0.7, feels: null, ice: null, held: 'cap' } as const;
    const view = viewOf(142, [], read);
    expect(view?.rows.map((one) => one.key)).toEqual(['start']);
    // The rule's quiet line, then the cap on its own; never the snow row's whole text.
    expect(view?.still).toBe(`${build.still('advisory', true, 'plain', null) ?? ''} ${row.capped}`);
    expect(view?.still).not.toContain(row.snowSmall);
    expect(view?.still).not.toMatch(/is usual here on days like this/u);
    // About the usual as shown: the quiet line says so.
    const usual = viewOf(142, [], { ...read, snow: 1.4 });
    expect(usual?.still).toBe(
      `${build.still('advisory', true, 'usual', null) ?? ''} ${row.capped}`,
    );
  });

  it('keeps a row whose published parts met the bound at 0, never "does not change" them (S2)', () => {
    const line = (kind: string, points: number) => ({ kind, points }) as unknown as ReasonDetail;
    const lowCold = { fc: null, snow: 1, feels: 5, ice: null, held: 'low' } as const;
    const one = viewOf(142, [snow(-3), cold(3, 5), line('timing', -2)], lowCold);
    expect(one?.rows.map((x) => x.key)).toContain('snow');
    expect(snowRow(one)?.number).toBe('0');
    expect(snowRow(one)?.text).toContain(row.lowNoChange(false, true));
    expect(one?.still ?? '').not.toMatch(/snow or cold/u);
    const lowIce = { fc: null, snow: 1, feels: null, ice: 0.1, held: 'low' } as const;
    const two = viewOf(142, [snow(-2), ice(2)], lowIce);
    expect(snowRow(two)?.text).toContain(row.lowNoChange(true, false));
    expect(two?.still ?? '').not.toMatch(/snow or ice/u);
    // The start is not the whole story, so the alert never "sets" the chance.
    expect(two?.headline).not.toMatch(/sets this chance/u);
  });
});

describe('the test step (stage 2)', () => {
  const step = (points: number, days = 4): ReasonDetail =>
    ({ kind: 'trial', points, state: 'CA', days, delayBefore: null }) as unknown as ReasonDetail;
  const said = trialSaid('California', 4);
  const withStep = (base: StepsInput, points: number): StepsInput => {
    const why = base.detail.why;
    if (why === null) throw new Error('no why');
    return {
      ...base,
      chance: base.chance + points / 100,
      detail: detail({ ...why, reasons: [...why.reasons, step(points)] }),
      lines: [...base.lines, said],
    };
  };

  it('shows its row after every other row, adding up, in the full view and the fallback', () => {
    const read = { fc: null, snow: 4.7, feels: 12, ice: null, held: 'low' } as const;
    const without = input(classDay(30, [snow(-9), cold(1, 12)], read), 0.22);
    const a = stepsView(without);
    const c = stepsView(withStep(without, 7));
    expect(a).not.toBeNull();
    expect(c).not.toBeNull();
    if (a === null || c === null) return;
    expect(c.rows.slice(0, -1)).toEqual(a.rows);
    expect(c.rows.at(-1)).toEqual({
      key: 'trial',
      number: '+7',
      points: 7,
      title: 'This winter’s alert days',
      text: said,
      parts: null,
    });
    expect(c.title).toBe('Why 29%');
    expect(c.total.number).toBe('29%');
    // A held-low day keeps its "only this far" sentence, scoped to the weather service's forecast,
    // and the step below it may lower the chance more (S4).
    expect(c.rows[2]?.text).toContain(
      'The National Weather Service forecast can lower the chance only this far.',
    );
    readsPlain(c);
    // No line beside the step denies a forecast without naming the weather service's (S4).
    expect(strings(c).flatMap(unnamedDenials)).toEqual([]);
    const fallback = stepsView({ ...withStep(without, -5), source: null });
    expect(fallback?.rows.at(-1)?.key).toBe('trial');
    expect(fallback?.total.number).toBe('17%');
    if (fallback !== null) readsPlain(fallback);
    if (fallback !== null) expect(strings(fallback).flatMap(unnamedDenials)).toEqual([]);
  });

  it('shows the step after a Missouri alert day’s start row from the state’s own list', () => {
    const record = {
      base: {
        kind: 'state_record',
        points: 39,
        state: 'MO',
        weather: 'advisory',
        borrowed: false,
        live: false,
      },
      reasons: [],
    } as unknown as WhyDetail;
    const without = input(record, 0.39);
    const a = stepsView(without);
    const c = stepsView(withStep(without, -6));
    expect(a).not.toBeNull();
    if (a === null || c === null) throw new Error('no view');
    expect(c.rows.slice(0, -1)).toEqual(a.rows);
    expect(c.rows[0]?.text).toContain('Missouri’s own list of school days lost to weather');
    expect(c.rows.at(-1)?.key).toBe('trial');
    expect(c.total.number).toBe('33%');
    readsPlain(c);
    // The day after a closing has no alert class: C never takes it, so no view with a step.
    const after = {
      base: { kind: 'state_record', points: 32, state: 'MO', borrowed: false, live: false },
      reasons: [],
    } as unknown as WhyDetail;
    expect(stepsView(withStep(input(after, 0.32), 4))).toBeNull();
  });

  it('keeps a blizzard day’s "does not change" line beside a step, and waits at fc 0 with one', () => {
    const blizzard = input(classDay(40, [], null, { alert: 'blizzard_warning' }), 0.4, {
      unit: { kind: 'district', index: 0 },
    });
    const a = stepsView({ ...blizzard, source: null });
    const c = stepsView({ ...withStep(blizzard, 6), source: null });
    expect(a?.still).toMatch(/does not change a blizzard warning day/u);
    expect(c?.still).toBe(a?.still);
    expect(c?.rows.map((row) => row.key)).toEqual([...(a?.rows ?? []).map((r) => r.key), 'trial']);
    const waiting = input(classDay(30, [], WAIT), 0.3);
    const early = stepsView(withStep(waiting, 4));
    expect(early?.still).toBe(stepsView(waiting)?.still);
    expect(early?.rows.at(-1)?.key).toBe('trial');
  });

  it('says a quiet-snow day and a floor day with a step only of the weather service’s snow', () => {
    const quiet = { fc: null, snow: 1.2, feels: null, ice: null, held: null } as const;
    const base = input(classDay(30, [], quiet), 0.3);
    const c = stepsView(withStep(base, -6));
    if (typeof c?.still === 'string')
      expect(c.still).toMatch(/National Weather Service forecast’s snow/u);
    const floor = { fc: null, snow: 0.2, feels: null, ice: null, held: 'floor' } as const;
    const low = stepsView(withStep(input(classDay(30, [snow(-4)], floor), 0.26), -5));
    for (const text of low === null ? [] : strings(low)) {
      expect(text).not.toMatch(/(?:^|\. )The snow can(?:not)? lower/u);
    }
    for (const view of [c, low]) {
      expect(view === null ? [] : strings(view).flatMap(unnamedDenials)).toEqual([]);
    }
  });

  it('is never the headline’s pick: where it moved most, the parts add up', () => {
    const read = { fc: null, snow: 4.7, feels: 12, ice: null, held: 'low' } as const;
    const without = input(classDay(30, [snow(-2)], read), 0.28);
    const c = stepsView(withStep(without, 20));
    expect(c?.headline).toMatch(/add up|parts/u);
  });

  it('renders a held district’s day as the same day with no trial line (stage 3)', () => {
    // A district the held set keeps at A carries no step: its panel is A's, word for word, as
    // the same day's with the step taken off.
    const read = { fc: null, snow: 4.7, feels: 12, ice: null, held: 'low' } as const;
    const held = input(classDay(30, [snow(-9), cold(1, 12)], read), 0.22);
    const stepped = withStep(held, 7);
    const why = stepped.detail.why;
    if (why === null) throw new Error('no why');
    const back: StepsInput = {
      ...stepped,
      chance: stepped.chance - 7 / 100,
      detail: detail({ ...why, reasons: why.reasons.filter((r) => r.kind !== 'trial') }),
      lines: stepped.lines.slice(0, -1),
    };
    expect(stepsView(back)).toEqual(stepsView(held));
    expect(JSON.stringify(stepsView(held))).not.toContain('trial');
    expect(stepsView({ ...back, source: null })).toEqual(stepsView({ ...held, source: null }));
  });
});

describe('the starts raised on Dec 22, 2026 (25% and 57%)', () => {
  const raised = { fit: 25, now: 25, prior: 25 } as const;
  const viewOf = (
    klass: 'advisory' | 'warning',
    level: { fit: number; now: number; prior: number },
    fc: number,
  ) => {
    const file = {
      ...FILE,
      levels: { ...FILE.levels, [klass]: { ...LEVEL, ...level } },
    } as unknown as StandingFile;
    const alert = klass === 'advisory' ? 'winter_weather_advisory' : 'winter_storm_warning';
    const why = classDay(level.now, [], { ...WAIT, fc } as const, { alert });
    return stepsView(input(why, level.now / 100, { file }));
  };
  const start = (view: PlainWhyView | null) => view?.rows.find((one) => one.key === 'start');

  it('says a start we raised as the start alone, never as one this winter’s storms changed', () => {
    const advisory = start(viewOf('advisory', raised, 4));
    expect(advisory?.number).toBe('25%');
    expect(advisory?.text).toBe('The chance starts at 25% on a winter advisory day.');
    const warning = start(viewOf('warning', { fit: 57, now: 57, prior: 57 }, 4));
    expect(warning?.number).toBe('57%');
    expect(warning?.text).toBe('The chance starts at 57% on a storm warning day.');
  });

  it('says live storms moved it only from the start the file gives', () => {
    const moved = viewOf('advisory', { ...raised, now: 28, fit: 28 }, 4);
    expect(start(moved)?.number).toBe('28%');
    expect(start(moved)?.text).toBe(
      'The chance starts at 28% on a winter advisory day. This winter’s storms changed it from 25%.',
    );
    if (moved !== null) readsPlain(moved);
  });

  it('says a place has no usual snow, not that it has no past forecasts, for either cause', () => {
    // 8: no past forecast of such a day. 9: there are some, but no amount balances its days.
    for (const fc of [8, 9]) {
      const view = viewOf('advisory', raised, fc);
      expect(view?.still).toContain(
        'We have no usual snow to compare with here. So the National Weather Service forecast is left out.',
      );
      expect(view?.still).not.toContain('no past');
      if (view !== null) readsPlain(view);
    }
  });
});

describe('what the district itself did before', () => {
  // District 0's own points: 6 on an advisory day (4 right after a day off), 9 on a storm warning
  // day (7), 5 on another warning's (3); its class days start at 10 and 45 without them.
  const raised = [0, 6, 4, 9, 7, 5, 3, 10, 45] as const;
  const lowered = [0, -4, 0, -9, 0, -5, 0, 10, 45] as const;
  const fileOf = (row: readonly number[]): StandingFile =>
    ({ ...FILE, history: [row] }) as unknown as StandingFile;
  const habit = (over: Partial<Habit> = {}): Habit => ({
    part: 1,
    tier: 4,
    days: 8,
    none: 6,
    home: 0,
    near: 3,
    storms: 7,
    winters: 5,
    ...over,
  });
  const strict = habit({ tier: 2, none: 2, near: 5 });
  const view = (
    why: WhyDetail,
    chance: number,
    row: readonly number[],
    more: Partial<StepsSource> = {},
  ): PlainWhyView | null => {
    const found = stepsView(input(why, chance, { file: fileOf(row), ...more }));
    if (found !== null) {
      readsPlain(found);
      expectNoTwoAlike(found);
      expect(found.rows.reduce((sum, one) => sum + one.points, 0)).toBe(Math.round(chance * 100));
    }
    return found;
  };
  const rowOf = (found: PlainWhyView | null) => found?.rows.find((one) => one.key === 'history');

  it('stands in a row of its own, right after how often the alerts come, which no longer holds it', () => {
    // District 0's place takes 3 points and its own past gives 9: 45 - 3 + 9.
    const base = [0, 0, 0, 9, 7, 5, 3, 10, 42] as const;
    const found = view(classDay(51, [], WAIT), 0.51, base);
    expect(found?.rows.map((one) => [one.key, one.points])).toEqual([
      ['start', 45],
      ['place', -3],
      ['history', 9],
    ]);
    expect(rowOf(found)).toEqual({
      key: 'history',
      number: '+9',
      points: 9,
      title: 'What Tahoe-Truckee did before',
      text: 'Next to districts nearby, storm by storm, that raises this chance.',
      parts: null,
    });
    // The same day with no such row in the file says what it said before.
    const before = stepsView(input(classDay(42, [], WAIT), 0.42));
    expect(before?.rows[1]?.key).toBe('place');
    expect(found?.rows[1]?.text).toContain('school days a winter');
    expect(before?.rows[1]?.number).toBe('−3');
  });

  it('says how often the alerts come does not change the chance where only its own past did', () => {
    const found = view(classDay(54, [], WAIT), 0.54, raised);
    expect(found?.rows.map((one) => one.key)).toEqual(['start', 'history']);
    expect(found?.still).toContain('How often storm warnings come here does not change');
  });

  it('gives its counts where they bear out the way it moved, and heads the day with it', () => {
    const up = view(classDay(54, [], WAIT), 0.54, raised, { habit: habit() });
    expect(rowOf(up)?.text).toBe('No school on 6 of 8 storm days. Nearby: about 3 of the same 8.');
    expect(up?.headline).toBe(
      'Tahoe-Truckee had no school more often than districts near it. So the chance goes up.',
    );
    const down = view(classDay(36, [], WAIT), 0.36, lowered, { habit: strict });
    expect(rowOf(down)?.text).toBe(
      'No school on 2 of 8 storm days. Nearby: about 5 of the same 8.',
    );
    expect(down?.headline).toBe(
      'Tahoe-Truckee had no school less often than districts near it. So the chance goes down.',
    );
  });

  it('gives no count that does not bear it out, says what it is held against, and leaves the headline to the alert', () => {
    const cases: [number, readonly number[], Habit | null][] = [
      [54, raised, null],
      // The other way, the same on both sides, one day apart, two of many.
      [54, raised, strict],
      [54, raised, habit({ tier: 3, none: 4, near: 4 })],
      [54, raised, habit({ tier: 3, none: 5, near: 4 })],
      [54, raised, habit({ tier: 3, days: 90, none: 42, near: 40 })],
      [36, lowered, habit()],
    ];
    for (const [points, row, found] of cases) {
      const shown = view(classDay(points, [], WAIT), points / 100, row, { habit: found });
      expect(rowOf(shown)?.text).toBe(
        `Next to districts nearby, storm by storm, that ${points > 45 ? 'raises' : 'lowers'} this chance.`,
      );
      expect(shown?.headline).toBe(
        'A winter storm warning is out for Thursday. The parts below add up to this chance.',
      );
    }
  });

  it('heads the day only from 3 points on, however well its counts bear it out', () => {
    for (const points of [1, 2, 3, 6]) {
      const row = [0, points, 0, points, 0, points, 0, 10, 45];
      const found = view(classDay(45 + points, [], WAIT), (45 + points) / 100, row, {
        habit: habit(),
      });
      expect(rowOf(found)?.points).toBe(points);
      expect(found?.headline).toBe(
        points < 3
          ? 'A winter storm warning is out for Thursday. The parts below add up to this chance.'
          : 'Tahoe-Truckee had no school more often than districts near it. So the chance goes up.',
      );
    }
  });

  it('says the counts once: where the block has them, its row is its title and its points', () => {
    for (const [points, row, found] of [
      [54, raised, habit()],
      [54, raised, habit({ tier: 5, none: 8 })],
      [36, lowered, strict],
      [36, lowered, habit({ tier: 1, none: 0, near: 6 })],
    ] as const) {
      const shown = view(classDay(points, [], WAIT), points / 100, row, {
        habit: found,
        told: true,
      });
      expect(rowOf(shown)?.title).toBe('What Tahoe-Truckee did before');
      expect(rowOf(shown)?.text).toBe('');
      expect(shown?.headline).toContain('often than districts near it.');
    }
  });

  it('says how it still moves the chance under a block that says about as much, or the other way', () => {
    for (const [points, row, found] of [
      // About as much as those nearby, one day the other way, and one day its own way.
      [36, lowered, habit({ tier: 3, none: 4, near: 4 })],
      [36, lowered, habit({ tier: 3, none: 5, near: 4 })],
      [54, raised, habit({ tier: 3, none: 5, near: 4 })],
      // A storm of this winter took its number past what the block still says.
      [36, lowered, habit()],
      [54, raised, strict],
    ] as const) {
      const shown = view(classDay(points, [], WAIT), points / 100, row, {
        habit: found,
        told: true,
      });
      expect(rowOf(shown)?.text).toBe(
        `Storm by storm, that still ${points > 45 ? 'raises' : 'lowers'} this chance a bit.`,
      );
      expect(shown?.headline).toContain('The parts below add up to this chance.');
    }
    // Its counts are not known: the block says nothing, so the row leans on no block.
    const none = view(classDay(54, [], WAIT), 0.54, raised, { habit: null, told: true });
    expect(rowOf(none)?.text).toBe(
      'Next to districts nearby, storm by storm, that raises this chance.',
    );
  });

  it('says every, none, almost none and nearly all, and days with school at home', () => {
    const said = (over: Partial<Habit>, up = true) =>
      rowOf(
        view(classDay(up ? 54 : 36, [], WAIT), up ? 0.54 : 0.36, up ? raised : lowered, {
          habit: habit(over),
        }),
      )?.text;
    expect(said({ none: 8, near: 5 })).toBe(
      'No school on all 8 storm days. Nearby: about 5 of the same 8.',
    );
    expect(said({ none: 4, near: 0 })).toBe(
      'No school on 4 of 8 storm days. Nearby: almost none of them.',
    );
    expect(said({ home: 2 })).toBe(
      'No school in the building on 6 of 8 storm days. Nearby: about 3 of the same 8.',
    );
    expect(said({ none: 0, near: 8 }, false)).toBe(
      'School was on for all 8 storm days. Nearby: nearly all of them.',
    );
  });

  it('never heads a day another part moved as much, or a row did', () => {
    const read = { fc: null, snow: 10, feels: null, ice: 0, held: null } as const;
    const all = { habit: habit() };
    const tie = view(classDay(54, [snow(9)], read), 0.63, raised, all);
    expect(tie?.headline).toBe(
      'The forecast has more snow than usual here, so the chance goes up.',
    );
    // Snow 6 and ice 4 are one row of 10, over its own 9.
    const both = view(
      classDay(54, [snow(6), ice(4)], { ...read, ice: 0.12, held: 'floor' }),
      0.64,
      raised,
      all,
    );
    expect(both?.rows.map((one) => one.points)).toEqual([45, 9, 10]);
    expect(both?.headline).toContain('The parts below add up to this chance.');
    const less = view(classDay(54, [snow(8)], read), 0.62, raised, all);
    expect(less?.headline).toContain('Tahoe-Truckee had no school more often');
  });

  it('keeps the chance where it is under a line that says the other way', () => {
    const found = stepsView({
      ...input(classDay(54, [], WAIT), 0.54, { file: fileOf(raised), habit: habit() }),
      moved: 'down',
    });
    expect(found?.headline).toBe(
      'Tahoe-Truckee had no school more often than districts near it. That keeps the chance up.',
    );
  });

  it('knows a day right after a day off by its start, and one with nothing of it in', () => {
    const after = view(classDay(52, [], WAIT), 0.52, raised);
    expect(rowOf(after)?.points).toBe(7);
    const none = view(classDay(45, [], WAIT), 0.45, raised);
    expect(rowOf(none)).toBeUndefined();
    const light = view(classDay(16, [], WAIT, { alert: 'winter_weather_advisory' }), 0.16, raised);
    expect(rowOf(light)?.points).toBe(6);
    const icy = view(classDay(50, [], WAIT, { alert: 'ice_storm_warning' }), 0.5, raised);
    expect(rowOf(icy)?.points).toBe(5);
    // A start the file's numbers do not give: the published start alone, never a wrong row.
    const odd = stepsView(input(classDay(47, [], WAIT), 0.47, { file: fileOf(raised) }));
    expect(odd?.rows.map((one) => one.key)).toEqual(['start']);
    expect(odd?.rows[0]?.number).toBe('47%');
  });

  it('has no part in a cold day, a private school’s day or a hurricane’s', () => {
    const cold = view(classDay(45, [], WAIT, { alert: 'extreme_cold_warning' }), 0.45, raised);
    expect(rowOf(cold)).toBeUndefined();
    const school = stepsView(
      input(classDay(45, [], WAIT, { of: 'private_schools' }), 0.45, {
        file: fileOf(raised),
        unit: { kind: 'school', index: 0 },
        habit: habit(),
      }),
    );
    expect(school).not.toBeNull();
    expect(rowOf(school)).toBeUndefined();
    const why = classDay(45, [], WAIT);
    const storm = stepsView(
      input(
        {
          ...why,
          base: { ...why.base, alert: null, weather: 'tropical' },
        } as unknown as WhyDetail,
        0.45,
        { file: fileOf(raised) },
      ),
    );
    expect(storm).not.toBeNull();
    expect(rowOf(storm)).toBeUndefined();
  });

  it('keeps its row where the district said school is on, and before the test step', () => {
    const open = { kind: 'said_open', points: -53 } as unknown as ReasonDetail;
    const found = view(classDay(54, [open], WAIT), 0.01, raised, { habit: habit() });
    expect(rowOf(found)?.points).toBe(9);
    expect(found?.headline).toBe('Tahoe-Truckee said school is on, so the chance is low.');
  });

  describe('on Missouri’s own record of alert days', () => {
    const record = (base: object, reasons: readonly ReasonDetail[] = []): WhyDetail =>
      ({
        base: { kind: 'state_record', state: 'MO', borrowed: false, live: false, ...base },
        reasons,
      }) as unknown as WhyDetail;
    const line = 'The forecast has more snow than usual here, so the chance goes up.';

    it('takes its points out of the count of the state’s days, and heads the day with it', () => {
      const found = view(record({ points: 45, weather: 'advisory' }), 0.45, raised, {
        habit: habit(),
      });
      expect(found?.rows.map((one) => [one.key, one.points])).toEqual([
        ['start', 39],
        ['history', 6],
      ]);
      expect(found?.rows[0]?.text).toContain('School was off on more than 1 in 3 of them.');
      expect(found?.headline).toContain('had no school more often than districts near it.');
    });

    it('says what the state’s days say where its own past is small, or its counts do not bear it out', () => {
      const small = [0, 2, 0, 0, 0, 0, 0, 10, 45] as const;
      for (const [row, own] of [
        [small, habit()],
        [raised, null],
        [raised, habit({ tier: 3, none: 4, near: 4 })],
      ] as const) {
        const points = 39 + row[1];
        const found = view(record({ points, weather: 'advisory' }), points / 100, row, {
          habit: own,
        });
        expect(found?.rows[0]?.points).toBe(39);
        expect(found?.headline).toBe(
          'A winter advisory is out. In Missouri, more than 1 in 3 districts have no school on days like this.',
        );
      }
    });

    it('takes each kind of day’s own points', () => {
      const own = (base: object, points: number) =>
        rowOf(view(record({ points, ...base }), points / 100, raised))?.points;
      expect(own({ weather: 'advisory', after: true }, 60)).toBe(4);
      expect(own({ alert: 'winter_storm_warning' }, 60)).toBe(9);
      expect(own({ alert: 'winter_storm_warning', after: true }, 60)).toBe(7);
      // Held up by the advisory days' number, its advisory days' points: never lower for them.
      expect(own({ alert: 'ice_storm_warning', floor: 'advisory' }, 60)).toBe(6);
      const low = view(
        record({ points: 60, alert: 'ice_storm_warning', floor: 'advisory' }),
        0.6,
        lowered,
      );
      expect(rowOf(low)).toBeUndefined();
      expect(own({ weather: 'cold' }, 60)).toBeUndefined();
      expect(own({ alert: 'winter_storm_warning', floor: 'day_after' }, 60)).toBeUndefined();
    });

    it('says what the state’s days say where another line moved it as much', () => {
      const found = stepsView({
        ...input(record({ points: 45, weather: 'advisory' }, [snow(6)]), 0.51, {
          file: fileOf(raised),
        }),
        lines: [line],
      });
      expect(found?.headline).toBe(
        'A winter advisory is out. In Missouri, more than 1 in 3 districts have no school on days like this.',
      );
      expect(found?.rows.map((one) => one.points)).toEqual([39, 6, 6]);
    });

    it('says that the alert is over where the headline does not', () => {
      const why = { ...record({ points: 45, weather: 'advisory' }), alertOver: true as const };
      const found = view(why, 0.45, raised, { habit: habit() });
      expect(found?.rows[0]?.text).toMatch(
        /^This alert is over now, but the chance still starts at 39%\. This chance comes from/u,
      );
    });

    it('counts nothing while the file that tells its own part apart is not read', () => {
      const given = input(record({ points: 45, weather: 'advisory' }), 0.45);
      const found = stepsView({ ...given, source: null, unread: true });
      expect(found?.rows).toHaveLength(1);
      expect(found?.rows[0]?.text).toBe(
        'A winter advisory is out for Thursday. For Tahoe-Truckee, days like that start at 45%.',
      );
      expect(found?.headline).toBe('A winter advisory is out for Thursday. That sets this chance.');
      if (found !== null) readsPlain(found);
      // A cold day holds nothing of it: its count stands.
      const cold = input(record({ points: 77, weather: 'cold' }), 0.77);
      expect(stepsView({ ...cold, source: null, unread: true })?.headline).toContain(
        'more than 3 in 4 districts',
      );
    });
  });
});

describe('another state’s own level', () => {
  const level = (base: object, reasons: readonly ReasonDetail[] = []): WhyDetail =>
    ({
      base: { kind: 'state_level', state: 'OH', borrowed: false, live: false, ...base },
      reasons,
    }) as unknown as WhyDetail;
  const plainly = (why: WhyDetail, chance: number, more: Partial<StepsInput> = {}) => {
    const found = stepsView({ ...input(why, chance), state: 'OH', ...more });
    if (found !== null) readsPlain(found);
    return found;
  };

  it('says how its days compare with most states’, by its start against the storm class’s', () => {
    const more = plainly(level({ points: 48, weather: 'advisory' }), 0.48);
    expect(more?.rows).toEqual([
      {
        key: 'start',
        number: '48%',
        points: 48,
        title: 'Winter advisory',
        text: 'In Ohio, days like this close more schools than in most states. So the chance starts at 48%.',
        parts: null,
      },
    ]);
    expect(more?.headline).toBe('A winter advisory is out for Thursday. That sets this chance.');
    const fewer = plainly(level({ state: 'ND', points: 8, weather: 'advisory' }), 0.08);
    expect(fewer?.rows[0]?.text).toBe(
      'In North Dakota, days like this close fewer schools than in most states. So the chance starts at 8%.',
    );
    const same = plainly(level({ state: 'SC', points: 45, alert: 'winter_storm_warning' }), 0.45);
    expect(same?.rows[0]?.text).toBe(
      'In South Carolina, days like this close about as many schools as in most states. So the chance starts at 45%.',
    );
    for (const alert of ['ice_storm_warning', 'blizzard_warning']) {
      expect(plainly(level({ state: 'ND', points: 40, alert }), 0.4)?.rows[0]?.text).toContain(
        'close fewer schools',
      );
    }
    expect(
      plainly(level({ state: 'ND', points: 40, weather: 'lake_snow' }), 0.4)?.rows[0]?.title,
    ).toBe('Lake effect snow warning');
  });

  it('never counts its days', () => {
    for (const points of [8, 33, 48]) {
      const found = plainly(level({ points, weather: 'advisory' }), points / 100);
      expect(found === null ? '' : strings(found).join(' ')).not.toMatch(/\d+ in \d+|half/u);
    }
  });

  it('says a warning day held up by its advisory days starts where they do', () => {
    const found = plainly(
      level({ points: 48, alert: 'ice_storm_warning', floor: 'advisory' }),
      0.48,
    );
    expect(found?.rows[0]?.text).toBe(
      'In Ohio, winter advisory days close more schools than in most states. They start at 48%, so this day does too.',
    );
  });

  it('puts the district’s own past and the forecast’s lines after its start, which they are not in', () => {
    const file = {
      ...FILE,
      history: [[0, 6, 4, 9, 7, 5, 3, 10, 45]],
    } as unknown as StandingFile;
    const source: StepsSource = { file, unit: { kind: 'district', index: 0 }, forecastCheck: [] };
    const line = 'The forecast has less snow than usual here, so the chance goes down.';
    const why = level({ points: 54, weather: 'advisory' }, [snow(-3)]);
    const found = plainly(why, 0.51, { source, lines: [line] });
    expect(found?.rows.map((one) => [one.key, one.points])).toEqual([
      ['start', 48],
      ['history', 6],
      ['line-0-snow_total', -3],
    ]);
    expect(found?.rows[0]?.text).toContain('So the chance starts at 48%.');
    expect(found?.headline).toBe(
      'A winter advisory is out for Thursday. The parts below add up to this chance.',
    );
    const other = plainly(level({ points: 54, weather: 'advisory' }, [snow(-7)]), 0.47, {
      source,
      lines: [line],
    });
    expect(other?.headline).toBe(line);
  });

  it('says only its start while the standing file is not read, and that an alert is over', () => {
    const why = level({ points: 48, weather: 'advisory' });
    const unread = plainly(why, 0.48, { source: null, unread: true });
    expect(unread?.rows[0]?.text).toBe(
      'A winter advisory is out for Thursday. For Tahoe-Truckee, days like that start at 48%.',
    );
    const over = plainly({ ...why, alertOver: true }, 0.48);
    expect(over?.headline).toContain('It is over now');
    expect(over?.rows[0]?.text).toContain('So the chance starts at 48%.');
    const less = 'The forecast has less snow than usual here, so the chance goes down.';
    const moved = plainly(
      { ...level({ points: 48, weather: 'advisory' }, [snow(-3)]), alertOver: true },
      0.45,
      { lines: [less] },
    );
    expect(moved?.rows[0]?.text).toBe(
      'This alert is over now, but the chance still starts at 48%. In Ohio, days like this close more schools than in most states.',
    );
  });
});

describe('a very cold morning with no cold warning out', () => {
  const viewOf = (
    base: object = {},
    points = 11,
    why: object = {},
    more: Partial<StepsInput> = {},
  ): PlainWhyView => {
    const day = {
      base: {
        kind: 'cold_morning',
        points,
        feels: -14,
        often: 1,
        own: false,
        out: null,
        open: null,
        borrowed: false,
        live: false,
        ...base,
      },
      reasons: [],
      ...why,
    } as unknown as WhyDetail;
    const view = stepsView({ ...input(day, points / 100, {}), source: null, ...more });
    if (view === null) throw new Error('no why');
    readsPlain(view);
    return view;
  };

  it('says the cold under the chance, and one start that is the chance', () => {
    const view = viewOf();
    expect(view.headline).toBe(
      'It will feel like 14 degrees below zero at 7 AM. No cold warning is out. It gets this cold here about one school morning a winter. We don’t know yet how often schools here close for cold like this.',
    );
    expect(view.rows).toEqual([
      {
        key: 'start',
        number: '11%',
        points: 11,
        title: 'A very cold morning',
        text: 'The rarer such cold is here, the higher this day starts. With no cold weather advisory out for 7 AM Thursday, it starts much lower.',
        parts: null,
      },
    ]);
    expect([view.total.number, view.still]).toEqual(['11%', null]);
  });

  it('says that an advisory came out only where the page says that the chance went up', () => {
    const news = 'A cold weather advisory is out now.';
    expect(viewOf({ out: 'new' }, 56, {}, { moved: 'up' }).headline).toContain(news);
    for (const moved of [null, 'down', 'same'] as const) {
      expect(viewOf({ out: 'new' }, 56, {}, { moved }).headline).not.toContain(news);
    }
  });

  it('puts a watch first, and never says that no cold warning is out beside an alert', () => {
    expect(viewOf({}, 11, { watch: { alert: 'extreme_cold_watch' } }).headline).toMatch(
      /^A cold watch is out for Thursday\..+ It will feel like .+ No cold warning is out\./u,
    );
    expect(viewOf({}, 11, { alertOut: true }).headline).not.toContain('No cold warning');
    const late = { alert: 'cold', at: new Date('2027-01-14T16:00:00Z') };
    const said = viewOf({}, 11, { alertOut: true, alertFrom: late }).headline;
    expect(said).toMatch(
      /^A cold warning starts at .+ so it does not raise this chance\. It will/u,
    );
    expect(said).not.toContain('No cold warning');
  });

  it('never says that the advisory is no warning while another winter alert is out', () => {
    const out = { out: 'advisory' };
    expect(viewOf(out, 56).headline).toContain('A cold weather advisory is out, not a warning.');
    const late = { alert: 'cold', at: new Date('2027-01-14T16:00:00Z') };
    for (const more of [{ alertOut: true }, { alertOut: true, alertFrom: late }]) {
      const said = viewOf(out, 56, more).headline;
      expect(said).toContain('A cold weather advisory is out for that day.');
      expect(said).not.toContain('not a warning');
    }
  });

  it('names the snow alert the cold sets the chance over, out or over', () => {
    expect(viewOf({ weather: 'advisory' }, 56).headline).toMatch(
      /^A winter advisory is out for Thursday\. But the cold sets this chance\. It will feel/u,
    );
    expect(viewOf({ weather: 'advisory' }, 56, { alertOver: true }).headline).toMatch(
      /^A winter advisory was out for Thursday\. It is over now\. But the cold sets this chance\. It will feel/u,
    );
  });

  it('never says that rare cold starts high beside a start as low as any day’s', () => {
    const view = viewOf({ own: true, out: 'advisory' }, 1);
    expect(view.headline).toContain('about one school morning a winter.');
    expect(view.rows.map(({ number, text }) => [number, text])).toEqual([
      ['1%', 'No day starts lower than this.'],
    ]);
  });

  it('says nothing where the numbers do not add up', () => {
    const snow = { kind: 'snow_total', points: 5 };
    expect(() => viewOf({}, 11, { reasons: [snow] })).toThrow('no why');
  });
});

describe('an extreme cold warning day', () => {
  const COUNTY = { ...FILE, flags: [1, 1 | 4] } as unknown as StandingFile;
  const viewOf = (
    base: object,
    points: number,
    source: Partial<StepsSource> | null = {},
    why: object = {},
  ): PlainWhyView => {
    const day = {
      base: {
        kind: 'cold_start',
        points,
        rests: 'three_states',
        weather: 'cold',
        borrowed: false,
        live: false,
        ...base,
      },
      reasons: [],
      ...why,
    } as unknown as WhyDetail;
    const given = input(day, points / 100, source ?? {});
    const view = stepsView(source === null ? { ...given, source: null } : given);
    if (view === null) throw new Error('no why');
    readsPlain(view);
    expectNoTwoAlike(view);
    return view;
  };

  it('says the alert, where the number comes from, and how often such days come', () => {
    const view = viewOf({}, 80);
    expect(view.headline).toBe(
      'A cold warning is out. We look at Illinois, Ohio and Missouri. Schools there closed or went remote on about 8 in 10 days like this.',
    );
    expect(view.rows).toEqual([
      {
        key: 'start',
        number: '80%',
        points: 80,
        title: 'Cold warning',
        text: 'Cold warnings come on about 3 school days in 10 winters here. So we go by what schools did in Illinois, Ohio and Missouri.',
        parts: null,
      },
    ]);
    expect(view.total.number).toBe('80%');
    expect(view.still).toBe(
      'The National Weather Service forecast’s snow and ice do not change this chance.',
    );
  });

  it('says that nobody counted it, where such days come now and then', () => {
    expect(viewOf({ rests: 'between' }, 45).headline).toBe(
      'A cold warning is out. We don’t know yet how often schools close on such days here.',
    );
    expect(viewOf({ rests: 'between', after: true }, 60).headline).toContain(
      'We don’t know yet how often schools stay closed on such days here.',
    );
  });

  it('never says of a place that schools like its own close that often', () => {
    for (const rests of ['three_states', 'between', 'often', 'own', 'winter']) {
      for (const more of [{}, { after: true }, { run: 2 }, { felt: 'part' }, { felt: 'none' }]) {
        const said = strings(viewOf({ rests, ...more }, 30)).join(' ');
        expect(said).not.toMatch(/like yours|like this one|near (?:here|you)/u);
        expect(said.includes('8 in 10')).toBe(
          rests === 'three_states' && !('after' in more || 'run' in more) && more.felt !== 'none',
        );
      }
    }
  });

  it('says whose days they are: a private school’s county, a county lent to a district', () => {
    const school = viewOf({}, 80, { unit: { kind: 'school', index: 0 } });
    expect(school.rows[0]?.text).toMatch(
      /^For a private school, we use the districts in its county\. Cold warnings almost never come here\./u,
    );
    const lent = viewOf({}, 80, { file: COUNTY });
    expect(lent.rows[0]?.text).toMatch(
      /^Tahoe-Truckee has only charter or online schools\. So we use the districts in its county\./u,
    );
  });

  it('says it without the standing file too', () => {
    expect(viewOf({}, 80, null).rows[0]?.text).toBe(
      'Cold warnings are rare here. So we go by what schools did in Illinois, Ohio and Missouri.',
    );
    expect(viewOf({ rests: 'often' }, 9, null).rows[0]?.text).toBe(
      'Cold warnings are common here. So we go by what schools in North Dakota did.',
    );
  });

  it('leaves the district’s word that school is on as its own row', () => {
    const said = { kind: 'said_open', points: -79, status: 'open' };
    const view = stepsView({
      ...input(
        {
          base: { kind: 'cold_start', points: 80, rests: 'three_states', weather: 'cold' },
          reasons: [said],
        } as unknown as WhyDetail,
        0.01,
      ),
    });
    if (view === null) throw new Error('no why');
    readsPlain(view);
    expect(view.headline).toContain('Tahoe-Truckee');
    expect(view.headline).not.toContain('8 in 10');
    expect(view.rows.map((one) => [one.key.replace(/\d+$/u, ''), one.points])).toEqual([
      ['start', 80],
      [view.rows[1]?.key.replace(/\d+$/u, ''), -79],
    ]);
    expect(view.total.number).toBe('1%');
  });

  it('says that the cold warning is over, and never that a stronger alert is out', () => {
    const over = viewOf(
      { weather: undefined, alert: 'winter_storm_warning' },
      80,
      {},
      {
        alertOver: true,
      },
    );
    expect(over.headline).toMatch(/^A cold warning was out for Thursday\. It is over now\./u);
    expect(over.headline).not.toMatch(/storm/u);
    expect(over.rows[0]?.text).toContain(
      'A winter storm warning would start lower. So the cold sets this chance.',
    );
  });
});
