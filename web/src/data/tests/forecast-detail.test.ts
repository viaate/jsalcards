import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  forecastDetail,
  LATE_ALERTS,
  neighborsOf,
  NO_DETAIL,
  WATCHES,
  WEATHERS,
} from '../forecast-detail';
import { parsePredictions } from '../school-day';

/** The pipeline's own synthetic predictions file (pipeline/tests/schemas/examples). */
const EXAMPLE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../pipeline/tests/schemas/examples/synthetic-predictions.json',
);
const at = (iso: string): Date => new Date(iso);
const GENERATED = at('2027-01-12T11:00:00Z');

type Json = Record<string, unknown>;

function example(): Json {
  return JSON.parse(readFileSync(EXAMPLE, 'utf8')) as Json;
}

/** The example's night-before forecast (district 0, the first day), a fresh copy. */
function night(): Json {
  const districts = example().districts as { days: Json[] }[];
  return districts[0]?.days[0] ?? {};
}

function morning(): Json {
  const districts = example().districts as { days: Json[] }[];
  return districts[0]?.days[1] ?? {};
}

const read = (value: Json, day = '2027-01-12', neighbors: number[] = [1]) =>
  forecastDetail(value, {
    day,
    districts: 2,
    generatedAt: GENERATED,
    neighbors,
    timeZone: 'America/Chicago',
  });

describe('a forecast’s chance section parts', () => {
  it('reads every part of what the pipeline writes', () => {
    expect(parsePredictions(example())).not.toBeNull();
    expect(read(night())).toEqual({
      previous: { noSchool: 0.41, at: at('2027-01-11T23:00:00Z') },
      announcesAt: at('2027-01-12T11:30:00Z'),
      busesAt: at('2027-01-12T13:00:00Z'),
      hours: {
        kind: 'snow_total',
        start: at('2027-01-12T03:00:00Z'),
        values: [0, 0, 0.2, 0.6, 1.1, 1.8, 3.3, 4.8, 6.3, 7.1, 7.5],
        range: { low: 6, high: 9 },
        heavy: { first: 6, last: 8 },
      },
      why: {
        base: {
          kind: 'alert',
          points: 30,
          alert: 'winter_storm_warning',
          borrowed: false,
          live: false,
        },
        reasons: [
          {
            kind: 'snow_total',
            points: 14,
            low: 6,
            high: 9,
            overnight: true,
            against: 'storms',
            at: null,
          },
          { kind: 'neighbors', points: 9, districts: [1], status: 0 },
          {
            kind: 'timing',
            points: 7,
            start: at('2027-01-12T08:00:00Z'),
            end: at('2027-01-12T11:00:00Z'),
          },
          { kind: 'wind_chill', points: 5, feelsLike: -4, at: null },
          { kind: 'snow_stops', points: -3, at: at('2027-01-12T13:00:00Z') },
        ],
      },
      thin: false,
      record: {
        proves: 'snow_total',
        inches: 6,
        days: [
          { day: '2024-01-09', inches: 8, status: 0 },
          { day: '2025-01-06', inches: 10, status: 0 },
          { day: '2025-01-10', inches: 6, status: 0 },
          { day: '2025-02-05', inches: 6, status: 1 },
          { day: '2025-02-18', inches: 7, status: 0 },
        ],
      },
      events: [{ kind: 'snow_started', at: at('2027-01-12T05:00:00Z') }],
      night: null,
    });
    const next = read(morning(), '2027-01-13');
    expect(next.hours).toMatchObject({ kind: 'wind_chill', range: null, heavy: null });
    expect(next.why?.base).toEqual({ kind: 'day_after', points: 25, live: false });
    expect(next.why?.reasons.map((reason) => reason.kind)).toEqual([
      'snow_stops',
      'cold',
      'sun',
      'icy_roads',
    ]);
    expect(next.record).toMatchObject({ proves: 'base', inches: null });
    expect(neighborsOf([1], 0, 2)).toEqual([1]);
  });

  it('reads a forecast line that states no amount, as only its comparison', () => {
    // A deciding school's forecast leaves the range the line could state: no amount.
    const unstated = night();
    const lines = reasons(unstated) as Json[];
    const [snow, , , chill] = lines;
    if (snow === undefined || chill === undefined) throw new Error('the example changed');
    delete snow.low;
    delete snow.high;
    snow.overnight = false;
    delete chill.feels_like;
    expect(read(unstated).why?.reasons).toMatchObject([
      { kind: 'snow_total', low: null, high: null, overnight: false },
      { kind: 'neighbors' },
      { kind: 'timing' },
      { kind: 'wind_chill', feelsLike: null },
      { kind: 'snow_stops' },
    ]);
  });

  it('reads a snow line weighed against the snow usual here', () => {
    // The forecast adjustment (advisory-sane L5): the district's own days of its alert's class.
    const adjusted = night();
    const [snow] = reasons(adjusted) as Json[];
    if (snow === undefined) throw new Error('the example changed');
    snow.against = 'here';
    expect(read(adjusted).why?.reasons[0]).toMatchObject({
      kind: 'snow_total',
      low: 6,
      high: 9,
      against: 'here',
    });
  });

  it('reads a snow line with no comparison only with its range, and snow hours', () => {
    // SF-R4-1: the deciding schools' snow on both sides of the usual: the range alone.
    const spread = night();
    const [snow] = reasons(spread) as Json[];
    if (snow === undefined) throw new Error('the example changed');
    snow.against = 'none';
    expect(read(spread).why?.reasons[0]).toMatchObject({
      kind: 'snow_total',
      low: 6,
      high: 9,
      against: 'none',
    });
    // With neither a range nor a comparison it would say nothing: the sum is left out.
    const empty = night();
    const [bare] = reasons(empty) as Json[];
    if (bare === undefined) throw new Error('the example changed');
    Object.assign(bare, { against: 'none', low: null, high: null, overnight: false });
    expect(read(empty).why).toBeNull();
    // Snow in hours that are not the heaviest snow's (the forecast adjustment).
    const hours = night();
    (reasons(hours) as Json[]).splice(0, 1, {
      kind: 'snow_hours',
      points: (reasons(hours) as Json[])[0]?.points,
      start: '2026-01-13T06:00:00Z',
      end: '2026-01-13T12:00:00Z',
    });
    expect(read(hours).why?.reasons[0]).toMatchObject({ kind: 'snow_hours' });
    const backwards = night();
    (reasons(backwards) as Json[]).splice(0, 1, {
      kind: 'snow_hours',
      points: 3,
      start: '2026-01-13T12:00:00Z',
      end: '2026-01-13T06:00:00Z',
    });
    expect(read(backwards).why).toBeNull();
  });

  it('reads a forecast from before the section as having none of it', () => {
    expect(read({ state: 'forecast', p_no_school: 0.3, p_delay: 0.1, reasons: [0] })).toEqual(
      NO_DETAIL,
    );
    expect(read(null as unknown as Json)).toEqual(NO_DETAIL);
  });

  it('leaves out only the part that is not what the schema says', () => {
    const cases: [string, (forecast: Json) => void, keyof typeof NO_DETAIL][] = [
      ['a chance over 1', (f) => ((f.previous as Json).p_no_school = 1.2), 'previous'],
      ['a certainty', (f) => ((f.previous as Json).p_no_school = 1), 'previous'],
      [
        'a run after this one',
        (f) => ((f.previous as Json).at = '2027-01-12T11:00:00Z'),
        'previous',
      ],
      [
        'a time that is not UTC',
        (f) => (f.announces_at = '2027-01-12T05:30:00-06:00'),
        'announcesAt',
      ],
      ['hours off the hour', (f) => ((f.hours as Json).start = '2027-01-12T03:30:00Z'), 'hours'],
      ['hours past the buses', (f) => (f.buses_at = '2027-01-12T12:00:00Z'), 'hours'],
      [
        'snow going down',
        (f) => ((f.hours as Json).values = [0, 1, 0.5, 1, 1, 1, 1, 1, 1, 1, 1]),
        'hours',
      ],
      [
        'a value in hundredths',
        (f) => ((f.hours as { values: number[] }).values[3] = 0.65),
        'hours',
      ],
      ['a range without the total', (f) => ((f.hours as Json).low = 8), 'hours'],
      ['half a range', (f) => ((f.hours as Json).high = null), 'hours'],
      [
        'heavy hours past the end',
        (f) => ((f.hours as Json).heavy = { first: 9, last: 11 }),
        'hours',
      ],
      [
        'heavy hours from the first',
        (f) => ((f.hours as Json).heavy = { first: 0, last: 2 }),
        'hours',
      ],
      [
        'a kind of chart there is no drawing for',
        (f) => ((f.hours as Json).kind = 'rain'),
        'hours',
      ],
      [
        'a reason of an unknown kind',
        (f) => (reasons(f)[3] = { kind: 'gossip', points: 5 }),
        'why',
      ],
      [
        'a reason without its numbers',
        (f) => (reasons(f)[3] = { kind: 'icy_roads', points: 5 }),
        'why',
      ],
      ['a snow line with half its range', (f) => ((reasons(f)[0] as Json).high = null), 'why'],
      [
        'a snow line with no amount said overnight',
        (f) => {
          const line = reasons(f)[0] as Json;
          delete line.low;
          delete line.high;
        },
        'why',
      ],
      [
        'a snow line weighed against days there are no words for',
        (f) => ((reasons(f)[0] as Json).against = 'lake_days'),
        'why',
      ],
      [
        'a forecast line issued at no instant',
        (f) => ((reasons(f)[3] as Json).at = 'last night'),
        'why',
      ],
      ['a reason of no points', (f) => ((reasons(f)[4] as Json).points = 0), 'why'],
      ['a reason twice', (f) => reasons(f).push(reasons(f)[3]), 'why'],
      ['a base over 100', (f) => (((f.why as Json).base as Json).points = 101), 'why'],
      [
        'an alert there are no words for',
        (f) => (((f.why as Json).base as Json).alert = 'fog'),
        'why',
      ],
      ['a neighbor not in the directory', (f) => ((reasons(f)[1] as Json).districts = [7]), 'why'],
      // Each kind's points on the side its weather pushes.
      [
        'districts next door closing that take away',
        (f) => {
          reasonPoints(f, 1, -9);
        },
        'why',
      ],
      [
        'a wind chill that takes away',
        (f) => {
          reasonPoints(f, 3, -5);
        },
        'why',
      ],
      // Across parts: the timing on the chart's heaviest hours.
      [
        'a timing off the heaviest hours',
        (f) => ((reasons(f)[2] as Json).start = '2027-01-12T07:00:00Z'),
        'why',
      ],
      // The district's times on the day, in its own time zone, the announcement first.
      [
        'an announcement two evenings before',
        (f) => (f.announces_at = '2027-01-11T02:00:00Z'),
        'announcesAt',
      ],
      [
        'an announcement after the buses',
        (f) => (f.announces_at = '2027-01-12T13:30:00Z'),
        'announcesAt',
      ],
      [
        'a timing that ends first',
        (f) => ((reasons(f)[2] as Json).end = '2027-01-12T07:00:00Z'),
        'why',
      ],
      ['record days out of order', (f) => days(f).reverse(), 'record'],
      [
        'a record day not before the day',
        (f) => ((days(f)[4] as Json).day = '2027-01-12'),
        'record',
      ],
      ['a storm smaller than counted', (f) => ((days(f)[2] as Json).inches = 5), 'record'],
      [
        'a record of storms without its inches',
        (f) => ((f.record as Json).inches = null),
        'record',
      ],
      ['a status there is no dot for', (f) => ((days(f)[0] as Json).status = 9), 'record'],
      [
        'a record under a line there is none of',
        (f) => ((f.record as Json).proves = 'gossip'),
        'record',
      ],
    ];
    for (const [what, change, part] of cases) {
      const forecast = night();
      change(forecast);
      const detail = read(forecast);
      expect(detail[part], what).toBeNull();
      // Everything else still reads.
      for (const key of Object.keys(NO_DETAIL) as (keyof typeof NO_DETAIL)[]) {
        // The example has no night (data/tests/night.test.ts reads them).
        if (key !== part && key !== 'night') {
          expect(detail[key], `${what}: ${key}`).not.toBeNull();
        }
      }
      expect(detail.events, what).toHaveLength(1);
    }
  });

  it('refuses a sum whose parts disagree with the rest of the forecast', () => {
    // The districts in the reason are not among the district's neighbors.
    expect(read(night(), '2027-01-12', []).why).toBeNull();
    expect(read(night(), '2027-01-12', [1]).why).not.toBeNull();
    // The next morning: sun only takes away; snow that stopped before the buses only takes away.
    const sunny = morning();
    reasonPoints(sunny, 2, 5);
    expect(read(sunny, '2027-01-13').why).toBeNull();
    const stopped = morning();
    reasonPoints(stopped, 0, 8);
    expect(read(stopped, '2027-01-13').why).toBeNull();
    expect(read(morning(), '2027-01-13').why).not.toBeNull();
    // Buses on another day than the day forecast: no bus time, and no chart that runs to it.
    const tomorrow = night();
    tomorrow.buses_at = '2027-01-13T13:00:00Z';
    expect(read(tomorrow)).toMatchObject({ busesAt: null, hours: null });
    // The evening before, in the district's own time, is its day before.
    const evening = night();
    evening.announces_at = '2027-01-12T02:00:00Z';
    expect(read(evening).announcesAt).toEqual(at('2027-01-12T02:00:00Z'));
  });

  it('reads a base pooled from the districts around a district with a short history', () => {
    const pooled = night();
    (pooled.why as Json).base = {
      kind: 'pooled',
      scope: 'county',
      points: 30,
      alert: null,
      borrowed: false,
      live: false,
    };
    expect(read(pooled).why?.base).toEqual({
      kind: 'pooled',
      scope: 'county',
      points: 30,
      alert: null,
      borrowed: false,
      live: false,
      of: 'districts',
    });
    ((pooled.why as Json).base as Json).scope = 'planet';
    expect(read(pooled).why).toBeNull();
  });

  it('reads a base pooled over private schools, and drops one over anything else', () => {
    const pooled = night();
    (pooled.why as Json).base = {
      kind: 'pooled',
      scope: 'state',
      points: 30,
      of: 'private_schools',
    };
    expect(read(pooled).why?.base).toEqual({
      kind: 'pooled',
      scope: 'state',
      points: 30,
      alert: null,
      borrowed: false,
      live: false,
      of: 'private_schools',
    });
    ((pooled.why as Json).base as Json).of = 'charters';
    expect(read(pooled).why).toBeNull();
  });

  it('reads the weather a base names its days by, and drops one it cannot say', () => {
    const pooled = night();
    (pooled.why as Json).base = {
      kind: 'pooled',
      scope: 'nation',
      points: 74,
      weather: 'advisory',
    };
    expect(read(pooled).why?.base).toEqual({
      kind: 'pooled',
      scope: 'nation',
      points: 74,
      alert: null,
      weather: 'advisory',
      borrowed: false,
      live: false,
      of: 'districts',
    });
    const own = night();
    (own.why as Json).base = { kind: 'similar_days', points: 75, weather: 'cold' };
    expect(read(own).why?.base).toEqual({
      kind: 'similar_days',
      points: 75,
      weather: 'cold',
      borrowed: false,
      live: false,
    });
    ((own.why as Json).base as Json).weather = 'sleet';
    expect(read(own).why).toBeNull();
    // A pooled base names its days by its alert or by its weather, never both.
    ((pooled.why as Json).base as Json).alert = 'winter_storm_warning';
    expect(read(pooled).why).toBeNull();
  });

  it('reads a storm-class base with its standing, and drops one that says too much', () => {
    const forecast = night();
    const base = (value: Json): unknown => {
      (forecast.why as Json).base = value;
      return read(forecast).why?.base ?? null;
    };
    expect(
      base({ kind: 'class', points: 7, weather: 'advisory', standing: 'more', usual: 10 }),
    ).toEqual({
      kind: 'class',
      points: 7,
      alert: null,
      weather: 'advisory',
      standing: 'more',
      usual: 10,
      of: 'districts',
      borrowed: false,
      live: false,
    });
    // A standing comes with the usual level, on its side of it; the usual sentence with none.
    expect(base({ kind: 'class', points: 7, weather: 'advisory', standing: 'more' })).toBeNull();
    expect(
      base({ kind: 'class', points: 12, weather: 'advisory', standing: 'more', usual: 10 }),
    ).toBeNull();
    expect(
      base({ kind: 'class', points: 8, weather: 'advisory', standing: 'fewer', usual: 10 }),
    ).toBeNull();
    expect(base({ kind: 'class', points: 8, weather: 'advisory', usual: 10 })).toBeNull();
    expect(
      base({ kind: 'class', points: 7, weather: 'advisory', standing: 'more', usual: 10.5 }),
    ).toBeNull();
    expect(base({ kind: 'class', points: 30, alert: 'blizzard_warning' })).toEqual({
      kind: 'class',
      points: 30,
      alert: 'blizzard_warning',
      standing: 'usual',
      of: 'districts',
      borrowed: false,
      live: false,
    });
    // W3-B1: the additive tropical flag is kept when true and absent otherwise.
    expect(base({ kind: 'class', points: 30, alert: 'blizzard_warning', tropical: true })).toEqual({
      kind: 'class',
      points: 30,
      alert: 'blizzard_warning',
      standing: 'usual',
      tropical: true,
      of: 'districts',
      borrowed: false,
      live: false,
    });
    expect(
      base({ kind: 'class', points: 30, alert: 'blizzard_warning', tropical: false }),
    ).not.toHaveProperty('tropical');
    // One name for the day, a standing only a district has, and never recorded or live days.
    expect(base({ kind: 'class', points: 30 })).toBeNull();
    expect(
      base({ kind: 'class', points: 30, alert: 'blizzard_warning', weather: 'advisory' }),
    ).toBeNull();
    expect(base({ kind: 'class', points: 30, weather: 'advisory', standing: 'most' })).toBeNull();
    expect(
      base({
        kind: 'class',
        points: 30,
        weather: 'advisory',
        standing: 'more',
        usual: 40,
        of: 'private_schools',
      }),
    ).toBeNull();
    expect(base({ kind: 'class', points: 30, weather: 'advisory', live: true })).toBeNull();
    expect(base({ kind: 'class', points: 30, alert: 'tornado_warning' })).toBeNull();
  });

  it('reads a said open line only as taking points away', () => {
    const said = night();
    (said.why as Json).base = { kind: 'pooled', scope: 'state', points: 38 };
    (said.why as Json).reasons = [{ kind: 'said_open', points: -37 }];
    expect(read(said).why?.reasons).toEqual([{ kind: 'said_open', points: -37 }]);
    ((said.why as Json).reasons as Json[])[0] = { kind: 'said_open', points: 5 };
    expect(read(said).why).toBeNull();
  });

  it('reads which recorded days a base counts, and drops a base that does not say', () => {
    const lent = night();
    (lent.why as Json).base = {
      kind: 'pooled',
      scope: 'nation',
      points: 90,
      alert: 'winter_storm_warning',
      borrowed: true,
      live: false,
    };
    expect(read(lent).why?.base).toMatchObject({ kind: 'pooled', borrowed: true, live: false });
    // A compact file leaves a false flag out: missing reads as not borrowed. A flag that is
    // there but not a boolean could name the wrong days: no why at all.
    for (const kind of ['pooled', 'alert', 'similar_days']) {
      const bare = night();
      (bare.why as Json).base = {
        kind,
        scope: 'nation',
        points: 90,
        alert: 'winter_storm_warning',
      };
      expect(read(bare).why?.base, kind).toMatchObject({ kind, borrowed: false, live: false });
      ((bare.why as Json).base as Json).borrowed = 'yes';
      expect(read(bare).why, kind).toBeNull();
    }
  });

  it('reads whether a base counts the days read live, and drops a base that does not say', () => {
    for (const base of [
      { kind: 'pooled', scope: 'nation', points: 90, alert: null, borrowed: false },
      { kind: 'alert', points: 30, alert: 'winter_storm_warning', borrowed: false },
      { kind: 'similar_days', points: 1, borrowed: true },
      { kind: 'day_after', points: 25 },
    ]) {
      const live = night();
      (live.why as Json).base = { ...base, live: true };
      expect(read(live).why?.base, base.kind).toMatchObject({ kind: base.kind, live: true });
      // A compact file leaves a false flag out: missing reads as the archive's recorded days.
      // A flag that is there but not a boolean could call days read live recorded days: no
      // why at all.
      const bare = night();
      (bare.why as Json).base = { ...base };
      expect(read(bare).why?.base, base.kind).toMatchObject({ kind: base.kind, live: false });
      ((bare.why as Json).base as Json).live = 'yes';
      expect(read(bare).why, base.kind).toBeNull();
    }
  });

  it('keeps only the weather that already happened, in time order', () => {
    const forecast = night();
    forecast.events = [
      { kind: 'snow_started', at: '2027-01-12T05:00:00Z' },
      { kind: 'snow_stopped', at: '2027-01-12T04:00:00Z', inches: 1 },
      { kind: 'snow_stopped', at: '2027-01-12T10:00:00Z' },
      { kind: 'snow_stopped', at: '2027-01-12T10:30:00Z', inches: 2.5 },
      { kind: 'snow_stopped', at: '2027-01-12T12:00:00Z', inches: 3 },
      { kind: 'rain', at: '2027-01-12T06:00:00Z' },
    ];
    expect(read(forecast).events).toEqual([
      { kind: 'snow_started', at: at('2027-01-12T05:00:00Z') },
      { kind: 'snow_stopped', at: at('2027-01-12T10:30:00Z'), inches: 2.5 },
    ]);
  });

  it('reads a district’s neighbors as other districts in the directory, once each', () => {
    expect(neighborsOf([3, 1, 1, 0, 9, -1, 2.5, '4'], 0, 5)).toEqual([3, 1]);
    expect(neighborsOf(undefined, 0, 5)).toEqual([]);
    expect(neighborsOf('1,2', 0, 5)).toEqual([]);
  });
});

function reasons(forecast: Json): unknown[] {
  return (forecast.why as { reasons: unknown[] }).reasons;
}

/** Sets a reason's points, and the base's so the sum still makes the chance. */
function reasonPoints(forecast: Json, index: number, points: number): void {
  const reason = reasons(forecast)[index] as Json;
  const base = (forecast.why as Json).base as Json;
  base.points = (base.points as number) + (reason.points as number) - points;
  reason.points = points;
}

function days(forecast: Json): unknown[] {
  return (forecast.record as { days: unknown[] }).days;
}

describe('the weathers a base names', () => {
  it('are every value of the contract enum, and only those', () => {
    const schema = JSON.parse(
      readFileSync(
        path.resolve(
          path.dirname(fileURLToPath(import.meta.url)),
          '../../../../schemas/predictions.schema.json',
        ),
        'utf8',
      ),
    ) as { $defs: { CountedWeather: { enum: string[] } } };
    expect([...WEATHERS].sort()).toEqual([...schema.$defs.CountedWeather.enum].sort());
  });
});

describe('few local records', () => {
  /** A forecast whose base is the nation's record, as a thin pass writes it. */
  function nation(base: Json): Json {
    return {
      state: 'forecast',
      p_no_school: 0.74,
      p_delay: 0.01,
      reasons: [],
      why: { base: { kind: 'pooled', scope: 'nation', points: 74, ...base } },
    };
  }

  it('reads the flag from a nation base over recorded days', () => {
    const thin = read(nation({ thin: true, weather: 'advisory' }));
    expect(thin.thin).toBe(true);
    // The sum reads as before, with its weather name.
    expect(thin.why?.base).toMatchObject({ kind: 'pooled', scope: 'nation', weather: 'advisory' });
  });

  it('reads no flag where the file does not set it, as an old file does', () => {
    expect(read(nation({})).thin).toBe(false);
    expect(read(nation({ thin: false })).thin).toBe(false);
    expect(read(night()).thin).toBe(false);
    expect(NO_DETAIL.thin).toBe(false);
  });

  it('reads no flag on a base the contract never sets it on, or one that is not true', () => {
    expect(read(nation({ thin: true, scope: 'state' })).thin).toBe(false);
    expect(read(nation({ thin: true, live: true })).thin).toBe(false);
    expect(read(nation({ thin: 'yes' })).thin).toBe(false);
    expect(read(nation({ thin: 1 })).thin).toBe(false);
    const own = { ...night(), why: { base: { kind: 'similar_days', points: 30, thin: true } } };
    expect(read(own).thin).toBe(false);
  });

  it('holds where the sum’s other parts do not read', () => {
    const broken = nation({ thin: true });
    (broken.why as Json).reasons = [{ kind: 'not_a_reason', points: 3 }];
    const found = read(broken);
    expect(found.why).toBeNull();
    expect(found.thin).toBe(true);
  });
});

describe('a storm-class day’s forecast step (WHY-TRANSPARENT)', () => {
  const classed = (why: Json): Json => ({
    ...night(),
    why: {
      base: { kind: 'class', points: 30, alert: 'winter_storm_warning' },
      ...why,
    },
  });

  it('reads what the forecast step read, or why the forecast is left out', () => {
    const waits = read({ ...classed({ fc: 0 }), p_no_school: 0.3 });
    expect(waits.why?.read).toEqual({ fc: 0, snow: null, feels: null, ice: null, held: null });
    const done = read({
      ...classed({ snow: 6.2, feels: -3, held: 'low', reasons: [] }),
      p_no_school: 0.3,
    });
    expect(done.why?.read).toEqual({ fc: null, snow: 6.2, feels: -3, ice: null, held: 'low' });
  });

  it('reads none of it where a field is wrong, or both a left out and a read are given', () => {
    for (const why of [{ fc: 12 }, { fc: 0, snow: 1 }, { snow: 1, held: 'bent' }, { feels: -3 }]) {
      const found = read({ ...classed(why), p_no_school: 0.3 });
      expect(found.why?.read ?? null).toBeNull();
    }
  });
});

describe('the test step (stage 2)', () => {
  /** A warning-class day at 30 whose forecast step adds 14 and whose test step adds `points`. */
  const stepped = (step: Json, points = 6, base: Json = {}): Json => ({
    ...night(),
    p_no_school: (44 + points) / 100,
    why: {
      base: { kind: 'class', points: 30, alert: 'winter_storm_warning', ...base },
      snow: 6.2,
      reasons: [
        { kind: 'snow_total', points: 14, low: 6, high: 9, overnight: true },
        { kind: 'trial', points, state: 'MO', days: 3, ...step },
      ],
    },
  });

  it('reads the step, last, with its state, its days and the late start it held', () => {
    const found = read(stepped({}));
    expect(found.why?.reasons.at(-1)).toEqual({
      kind: 'trial',
      points: 6,
      state: 'MO',
      days: 3,
      delayBefore: null,
    });
    const held = read(stepped({ delay_before: 0.08 }, -9));
    expect(held.why?.reasons.at(-1)).toEqual({
      kind: 'trial',
      points: -9,
      state: 'MO',
      days: 3,
      delayBefore: 0.08,
    });
  });

  it('reads no why where the step is not last, or on another base, or a field is wrong', () => {
    const early = stepped({});
    const list = reasons(early);
    reasons(early).splice(0, 2, list[1], list[0]);
    expect(read(early).why ?? null).toBeNull();
    expect(read(stepped({}, 6, { of: 'private_schools' })).why ?? null).toBeNull();
    const alert = stepped({});
    (alert.why as Json).base = { kind: 'alert', points: 30, alert: 'winter_storm_warning' };
    expect(read(alert).why ?? null).toBeNull();
    const said = stepped({});
    reasons(said).splice(1, 0, { kind: 'said_open', points: -40 });
    said.p_no_school = 0.1;
    expect(read(said).why ?? null).toBeNull();
    // Each of those reads once the step is taken off (it is the step that is refused).
    for (const value of [early, alert, said]) {
      const off = structuredClone(value);
      const left = reasons(off);
      const at = left.findIndex((item) => (item as Json).kind === 'trial');
      const points = (left[at] as Json).points as number;
      left.splice(at, 1);
      off.p_no_school = Math.round((off.p_no_school as number) * 100 - points) / 100;
      expect(read(off).why).not.toBeNull();
    }
    for (const wrong of [
      { state: 'Missouri' },
      { state: 'mo' },
      { days: -1 },
      { days: 1.5 },
      { delay_before: 1.2 },
      { delay_before: 0.083 },
    ]) {
      expect(read(stepped(wrong)).why ?? null).toBeNull();
    }
  });
});

describe('the first day back after a storm on days off, from a state’s own school records', () => {
  const back = (base: Json): Json => ({
    state: 'forecast',
    p_no_school: 0.42,
    p_delay: 0,
    reasons: [],
    why: { base: { kind: 'days_off', points: 42, state: 'MO', storm: 'advisory', ...base } },
  });

  it('reads the state, and what was out over the days off', () => {
    for (const storm of [
      'advisory',
      'winter_storm_warning',
      'ice_storm_warning',
      'blizzard_warning',
    ]) {
      expect(read(back({ storm })).why?.base).toEqual({
        kind: 'days_off',
        points: 42,
        state: 'MO',
        storm,
        borrowed: false,
        live: false,
      });
    }
  });

  it('reads no base of another state, a storm it does not count, or a number lent or read live', () => {
    for (const base of [
      { state: 'KS' },
      { state: undefined },
      { storm: undefined },
      { storm: 'extreme_cold_warning' },
      { storm: 'winter_weather_advisory' },
      { borrowed: true },
      { live: true },
      { live: 'yes' },
    ]) {
      expect(read(back(base)).why).toBeNull();
    }
  });
});

describe('an extreme cold warning day, by how many of them the place gets', () => {
  const day = (base: Json, why: Json = {}): Json => ({
    state: 'forecast',
    p_no_school: 0.8,
    p_delay: 0,
    reasons: [],
    why: {
      base: { kind: 'cold_start', points: 80, rests: 'three_states', weather: 'cold', ...base },
      ...why,
    },
  });
  const plain = {
    kind: 'cold_start',
    points: 80,
    rests: 'three_states',
    weather: 'cold',
    borrowed: false,
    live: false,
  };

  it('reads what the number rests on, and each thing that moves it', () => {
    expect(read(day({})).why?.base).toEqual(plain);
    for (const rests of ['three_states', 'between', 'often', 'own', 'winter']) {
      expect(read(day({ rests })).why?.base).toEqual({ ...plain, rests });
    }
    for (const run of [1, 4, 9]) {
      expect(read(day({ run })).why?.base).toEqual({ ...plain, run });
    }
    for (const felt of ['part', 'none', 'unread']) {
      expect(read(day({ felt })).why?.base).toEqual({ ...plain, felt });
      expect(read(day({ felt, after: true })).why?.base).toEqual({ ...plain, felt, after: true });
    }
    // No school the day before, said only where it is so.
    expect(read(day({ after: false })).why?.base).toEqual(plain);
    expect(read(day({}, { alert_over: true })).why?.alertOver).toBe(true);
  });

  it('reads the stronger alert beside it as the one name of the day', () => {
    for (const alert of ['winter_storm_warning', 'ice_storm_warning', 'blizzard_warning']) {
      const { weather, ...rest } = plain;
      expect(weather).toBe('cold');
      expect(read(day({ weather: undefined, alert })).why?.base).toEqual({ ...rest, alert });
    }
    for (const weather of ['lake_snow', 'tropical']) {
      expect(read(day({ weather })).why?.base).toEqual({ ...plain, weather });
    }
  });

  it('reads no base whose sentence could name the wrong records', () => {
    for (const base of [
      { rests: undefined },
      { rests: 'two_states' },
      { felt: 'warm' },
      { run: 0 },
      { run: 10 },
      { run: 1.5 },
      { run: '2' },
      { run: 2, after: true },
      { after: 'yes' },
      { weather: undefined },
      { weather: 'advisory' },
      { weather: 'fog' },
      { alert: 'winter_storm_warning' },
      { weather: undefined, alert: 'winter_weather_advisory' },
      { weather: undefined, alert: 'extreme_cold_warning' },
      { borrowed: true },
      { live: true },
    ]) {
      expect([base, read(day(base)).why]).toEqual([base, null]);
    }
  });
});

describe('a very cold morning with no cold warning out', () => {
  const day = (base: Json, why: Json = {}): Json => ({
    state: 'forecast',
    p_no_school: 0.11,
    p_delay: 0,
    reasons: [],
    why: { base: { kind: 'cold_morning', points: 11, ...base }, ...why },
  });
  const plain = {
    kind: 'cold_morning',
    points: 11,
    feels: null,
    often: null,
    own: false,
    out: null,
    open: null,
    borrowed: false,
    live: false,
  };

  it('reads how cold, how often, the advisory, whose number it is and the last such day', () => {
    expect(read(day({})).why?.base).toEqual(plain);
    for (const feels of [-99, -14, 0, 5]) {
      expect(read(day({ feels })).why?.base).toEqual({ ...plain, feels });
    }
    for (const often of [0, 1, 99]) {
      expect(read(day({ often })).why?.base).toEqual({ ...plain, often });
    }
    for (const out of ['new', 'advisory', 'over']) {
      expect(read(day({ out })).why?.base).toEqual({ ...plain, out });
    }
    expect(read(day({ own: true, open: 7 })).why?.base).toEqual({ ...plain, own: true, open: 7 });
    // What the day would be without the cold is for the phones: the page says nothing of it.
    expect(read(day({ without: 7 })).why?.base).toEqual(plain);
  });

  it('reads the snow alert beside it as the name of the day', () => {
    for (const alert of ['winter_storm_warning', 'ice_storm_warning', 'blizzard_warning']) {
      expect(read(day({ alert })).why?.base).toEqual({ ...plain, alert });
    }
    for (const weather of ['advisory', 'lake_snow', 'tropical']) {
      expect(read(day({ weather })).why?.base).toEqual({ ...plain, weather });
    }
  });

  it('reads no base whose sentence could be wrong', () => {
    for (const base of [
      { feels: 21 },
      { feels: -100 },
      { feels: -1.5 },
      { feels: '-14' },
      { often: -1 },
      { often: 100 },
      { own: 'yes' },
      { out: 'soon' },
      { open: 0 },
      { open: 8 },
      { weather: 'cold' },
      { weather: 'fog' },
      { alert: 'extreme_cold_warning' },
      { alert: 'winter_storm_warning', weather: 'advisory' },
      { weather: 'advisory', out: 'advisory' },
      { weather: 'advisory', open: 1 },
      { weather: 'advisory', own: true },
      { borrowed: true },
      { live: true },
    ]) {
      expect([base, read(day(base)).why]).toEqual([base, null]);
    }
  });
});

describe('the day after a winter closing, from a state’s own school records', () => {
  const record = (base: Json, why: Json = {}): Json => ({
    state: 'forecast',
    p_no_school: 0.32,
    p_delay: 0,
    reasons: [],
    why: { base: { kind: 'state_record', points: 32, state: 'MO', ...base }, ...why },
  });

  it('reads the state a base counts the day after over', () => {
    expect(read(record({})).why?.base).toEqual({
      kind: 'state_record',
      points: 32,
      state: 'MO',
      borrowed: false,
      live: false,
    });
  });

  it('reads no base where the record is said of anything but a state’s districts like this', () => {
    for (const base of [
      { state: 'KS' },
      { state: undefined },
      { borrowed: 'yes' },
      { live: true },
      // A state record's alert day names one alert class it counts, and only those.
      { alert: 'ice_storm_warning' },
      { alert: 'winter_weather_advisory' },
      { weather: 'lake_snow' },
      { alert: 'winter_storm_warning', weather: 'advisory' },
      // A later day is an alert day's; a flag that is there is a boolean.
      { after: true },
      { weather: 'advisory', after: 'yes' },
    ]) {
      expect(read(record(base)).why).toBeNull();
    }
  });

  it('reads a state’s record of the day after lent to a district of another state', () => {
    expect(read(record({ borrowed: true })).why?.base).toEqual({
      kind: 'state_record',
      points: 32,
      state: 'MO',
      borrowed: true,
      live: false,
    });
    expect(read(record({ borrowed: false })).why?.base).toEqual(read(record({})).why?.base);
    // Only the day after is lent: never an alert day's record, nor a later day.
    for (const base of [
      { borrowed: true, weather: 'advisory' },
      { borrowed: true, alert: 'winter_storm_warning', after: true },
      { borrowed: true, alert: 'ice_storm_warning', floor: 'advisory' },
      { borrowed: true, after: true },
      { borrowed: true, state: 'KS' },
    ]) {
      expect(read(record(base)).why).toBeNull();
    }
  });

  it('reads an alert day from a state’s record, its later days said', () => {
    expect(read(record({ weather: 'advisory' })).why?.base).toEqual({
      kind: 'state_record',
      points: 32,
      state: 'MO',
      weather: 'advisory',
      borrowed: false,
      live: false,
    });
    expect(read(record({ alert: 'winter_storm_warning', after: true })).why?.base).toEqual({
      kind: 'state_record',
      points: 32,
      state: 'MO',
      alert: 'winter_storm_warning',
      after: true,
      borrowed: false,
      live: false,
    });
    expect(read(record({ weather: 'cold', after: false })).why?.base).toEqual({
      kind: 'state_record',
      points: 32,
      state: 'MO',
      weather: 'cold',
      borrowed: false,
      live: false,
    });
  });

  it('reads an ice storm or blizzard warning day at the record’s advisory days’ share', () => {
    expect(
      read(record({ alert: 'ice_storm_warning', after: true, floor: 'advisory' })).why?.base,
    ).toEqual({
      kind: 'state_record',
      points: 32,
      state: 'MO',
      alert: 'ice_storm_warning',
      after: true,
      floor: 'advisory',
      borrowed: false,
      live: false,
    });
    expect(read(record({ alert: 'blizzard_warning', floor: 'advisory' })).why?.base).toEqual({
      kind: 'state_record',
      points: 32,
      state: 'MO',
      alert: 'blizzard_warning',
      floor: 'advisory',
      borrowed: false,
      live: false,
    });
    // The floor is an ice storm or blizzard warning day's, of advisory days only.
    for (const base of [
      { alert: 'winter_storm_warning', floor: 'advisory' },
      { weather: 'advisory', floor: 'advisory' },
      { floor: 'advisory' },
      { alert: 'ice_storm_warning', floor: 'cold' },
    ]) {
      expect(read(record(base)).why).toBeNull();
    }
  });

  it('reads an alert day right after a winter closing at the record of the day after', () => {
    expect(
      read(record({ weather: 'advisory', floor: 'day_after', borrowed: true })).why?.base,
    ).toEqual({
      kind: 'state_record',
      points: 32,
      state: 'MO',
      weather: 'advisory',
      floor: 'day_after',
      borrowed: true,
      live: false,
    });
    expect(read(record({ alert: 'ice_storm_warning', floor: 'day_after' })).why?.base).toEqual({
      kind: 'state_record',
      points: 32,
      state: 'MO',
      alert: 'ice_storm_warning',
      floor: 'day_after',
      borrowed: false,
      live: false,
    });
    // Any alert class's day: its weather where the class mixes codes, lake effect snow too.
    expect(read(record({ weather: 'lake_snow', floor: 'day_after' })).why?.base).toMatchObject({
      weather: 'lake_snow',
      floor: 'day_after',
    });
    // One name for the day, an alert class's own; never a later day's flag or none.
    for (const base of [
      { floor: 'day_after' },
      { floor: 'day_after', borrowed: true },
      { weather: 'advisory', alert: 'winter_storm_warning', floor: 'day_after' },
      { alert: 'winter_weather_advisory', floor: 'day_after' },
      { weather: 'sleet', floor: 'day_after' },
      { weather: 'cold', after: true, floor: 'day_after' },
      { weather: 'cold', floor: 'day_after', live: true },
      { weather: 'cold', floor: 'day_after', state: 'KS' },
    ]) {
      expect(read(record(base)).why).toBeNull();
    }
  });

  describe('by its forecast high', () => {
    const byHigh = (base: Json, why: Json = {}): Json => ({
      ...record({}),
      why: { base: { kind: 'after_high', points: 32, ...base }, ...why },
    });
    const plain = {
      kind: 'after_high',
      points: 32,
      high: null,
      lower: false,
      borrowed: false,
      live: false,
    };

    it('reads the high, none where it was not read, and a state that starts lower', () => {
      expect(read(byHigh({})).why?.base).toEqual(plain);
      expect(read(byHigh({ high: 36 })).why?.base).toEqual({ ...plain, high: 36 });
      expect(read(byHigh({ high: -12, lower: true })).why?.base).toEqual({
        ...plain,
        high: -12,
        lower: true,
      });
    });

    it('reads an alert day that starts no lower, named by its alert or its weather', () => {
      expect(read(byHigh({ high: 20, weather: 'advisory' })).why?.base).toEqual({
        ...plain,
        high: 20,
        weather: 'advisory',
      });
      expect(read(byHigh({ high: 20, alert: 'ice_storm_warning' })).why?.base).toEqual({
        ...plain,
        high: 20,
        alert: 'ice_storm_warning',
      });
      // Its alert may be over; a day with none has no alert to be over.
      expect(read(byHigh({ high: 20, weather: 'cold' }, { alert_over: true })).why).not.toBeNull();
      expect(read(byHigh({ high: 20 }, { alert_over: true })).why).toBeNull();
    });

    it('reads no base that says what the file cannot mean', () => {
      for (const base of [
        { high: 36.5 },
        { high: '36' },
        { high: 200 },
        { high: -90 },
        { lower: 'yes' },
        { borrowed: true },
        { live: true },
        { alert: 'winter_weather_advisory', high: 20 },
        { alert: 'ice_storm_warning', weather: 'advisory', high: 20 },
        { weather: 'fog', high: 20 },
        // A high that was not read holds no alert day up.
        { weather: 'advisory' },
        { alert: 'ice_storm_warning' },
      ]) {
        expect([base, read(byHigh(base)).why]).toEqual([base, null]);
      }
    });

    it('reads the test step on its alert day alone', () => {
      const step = { kind: 'trial', points: -6, state: 'MO', days: 3 };
      const seen = (base: Json): unknown => read(byHigh(base, { reasons: [step] })).why;
      expect(seen({ high: 20 })).toBeNull();
      expect(seen({ high: 20, weather: 'advisory' })).not.toBeNull();
    });
  });

  it('reads an alert day of another state’s own record as its level, and no other day of one', () => {
    const seen = (base: Json): unknown =>
      read(record({ state: 'OH', points: 32, ...base })).why?.base;
    const level = {
      kind: 'state_level',
      points: 32,
      state: 'OH',
      borrowed: false,
      live: false,
    };
    for (const state of ['IL', 'ND', 'OH', 'RI', 'SC']) {
      expect(seen({ state, weather: 'advisory' })).toEqual({
        ...level,
        state,
        weather: 'advisory',
      });
    }
    expect(seen({ weather: 'lake_snow' })).toEqual({ ...level, weather: 'lake_snow' });
    expect(seen({ alert: 'blizzard_warning' })).toEqual({ ...level, alert: 'blizzard_warning' });
    expect(seen({ alert: 'winter_storm_warning', after: true })).toEqual({
      ...level,
      alert: 'winter_storm_warning',
      after: true,
    });
    expect(seen({ alert: 'ice_storm_warning', floor: 'advisory' })).toEqual({
      ...level,
      alert: 'ice_storm_warning',
      floor: 'advisory',
    });
    for (const base of [
      // The day after, a floor from it, a lent record, days read live: Missouri's alone, or none's.
      {},
      { after: true },
      { weather: 'advisory', borrowed: true },
      { weather: 'advisory', live: true },
      { weather: 'advisory', floor: 'day_after' },
      { weather: 'advisory', floor: 'advisory' },
      { alert: 'winter_storm_warning', floor: 'advisory' },
      { alert: 'winter_storm_warning', weather: 'advisory' },
      { weather: 'tropical' },
      { alert: 'winter_weather_advisory' },
      { state: 'TX', weather: 'advisory' },
    ]) {
      expect([base, seen(base)]).toEqual([base, undefined]);
    }
    // Missouri's own lake effect snow days are its class's: no record of them is read.
    expect(seen({ state: 'MO', weather: 'lake_snow' })).toBeUndefined();
  });

  it('reads the test step on a state record’s alert day, never on its day after', () => {
    const step = { kind: 'trial', points: -6, state: 'MO', days: 3 };
    const alert = read({
      ...record({ weather: 'advisory' }),
      p_no_school: 0.26,
      why: {
        base: { kind: 'state_record', points: 32, state: 'MO', weather: 'advisory' },
        reasons: [step],
      },
    });
    expect(alert.why?.reasons.map((item) => item.kind)).toEqual(['trial']);
    const after = read({
      ...record({}),
      p_no_school: 0.26,
      why: { base: { kind: 'state_record', points: 32, state: 'MO' }, reasons: [step] },
    });
    expect(after.why).toBeNull();
  });

  it('reads no words from a pooled base that names a state’s record (a file it never got)', () => {
    // The record is a kind of its own, so an older app shows no words for it: a pooled base
    // with such a field is read as any pooled base, the field ignored.
    const pooled = record({ kind: 'pooled', scope: 'state', after: 'MO' });
    expect(read(pooled).why?.base).not.toHaveProperty('state');
  });

  it('reads an alert out now only on a day with no alert class', () => {
    const calm = { kind: 'similar_days', points: 1 };
    const day = (why: Json): Json => ({ ...night(), p_no_school: 0.01, reasons: [], why });
    expect(read(day({ base: calm, alert_out: true })).why?.alertOut).toBe(true);
    expect(read(day({ base: calm })).why).not.toHaveProperty('alertOut');
    expect(read(day({ base: calm, alert_out: 'yes' })).why).toBeNull();
    // A private school's day reads it too.
    const school = { kind: 'pooled', points: 1, scope: 'state', of: 'private_schools' };
    expect(read(day({ base: school, alert_out: true })).why?.alertOut).toBe(true);
    const classed = { kind: 'class', points: 1, alert: 'winter_storm_warning' };
    expect(read(day({ base: classed, alert_out: true })).why).toBeNull();
  });

  describe('the alert that starts on the day, too late to count for it', () => {
    const calm = { kind: 'similar_days', points: 1 };
    const day = (late: unknown, rest: Json = { base: calm, alert_out: true }): Json => ({
      ...night(),
      p_no_school: 0.01,
      reasons: [],
      why: { ...rest, alert_from: late },
    });
    // Tuesday Jan 12, 2027 in Kansas City: 9 AM is 15:00 UTC.
    const starts = (instant: string): Json => ({ alert: 'advisory', at: instant });

    it('reads which one, and when it starts, for every kind the file names', () => {
      expect(LATE_ALERTS).toHaveLength(6);
      for (const alert of LATE_ALERTS) {
        expect(read(day({ alert, at: '2027-01-12T16:00:00Z' })).why).toMatchObject({
          alertOut: true,
          alertFrom: { alert, at: new Date('2027-01-12T16:00:00Z') },
        });
      }
      for (const base of [
        { kind: 'day_after', points: 1 },
        { kind: 'state_record', points: 1, state: 'MO' },
        { kind: 'days_off', points: 1, state: 'MO', storm: 'advisory' },
        { kind: 'pooled', points: 1, scope: 'state', of: 'private_schools' },
      ]) {
        const why = read(day(starts('2027-01-12T16:30:00Z'), { base, alert_out: true })).why;
        expect(why?.alertFrom).toEqual({ alert: 'advisory', at: new Date('2027-01-12T16:30:00Z') });
      }
    });

    it('reads it from 9 AM to the end of the day on the school’s clock, and at no other time', () => {
      for (const instant of ['2027-01-12T15:00:00Z', '2027-01-13T05:59:00Z']) {
        expect(read(day(starts(instant))).why?.alertFrom?.at).toEqual(new Date(instant));
      }
      // One that would count, one on the day before or after, one that is no time at all.
      for (const instant of [
        '2027-01-12T14:59:00Z',
        '2027-01-12T06:00:00Z',
        '2027-01-12T05:59:00Z',
        '2027-01-11T16:00:00Z',
        '2027-01-13T06:00:00Z',
        '2027-01-13T16:00:00Z',
        'ten in the morning',
      ]) {
        expect([instant, read(day(starts(instant))).why]).toEqual([instant, read(day(null)).why]);
      }
    });

    it('leaves out one that does not read, and keeps the rest of the why', () => {
      const plain = read(day(null)).why;
      expect(plain?.alertOut).toBe(true);
      expect(plain).not.toHaveProperty('alertFrom');
      for (const wrong of [
        { alert: 'tropical', at: '2027-01-12T16:00:00Z' },
        { alert: 'winter_storm_watch', at: '2027-01-12T16:00:00Z' },
        { alert: 'advisory' },
        { at: '2027-01-12T16:00:00Z' },
        'advisory',
        true,
        [],
      ]) {
        expect(read(day(wrong)).why).toEqual(plain);
      }
      // Only beside an alert that is out, on a day whose base names none.
      expect(read(day(starts('2027-01-12T16:00:00Z'), { base: calm })).why).not.toHaveProperty(
        'alertFrom',
      );
      const named = { kind: 'similar_days', points: 1, weather: 'advisory' };
      for (const flag of [{ alert_out: true }, { alert_over: true }]) {
        const why = read(day(starts('2027-01-12T16:00:00Z'), { base: named, ...flag })).why;
        expect(why).not.toBeNull();
        expect(why).not.toHaveProperty('alertFrom');
      }
    });
  });

  describe('the watch out for the day', () => {
    const calm = { kind: 'similar_days', points: 1 };
    const day = (watch: unknown, rest: Json = { base: calm }): Json => ({
      ...night(),
      p_no_school: 0.01,
      reasons: [],
      why: { ...rest, watch },
    });
    const storm = (at: unknown): Json => ({ alert: 'winter_storm_watch', at });
    // Tuesday Jan 12, 2027 in Kansas City: 9 AM is 15:00 UTC.
    const EVENING = '2027-01-12T00:00:00Z';

    it('reads which one, and when it starts, for every kind the file names, on every base', () => {
      expect(WATCHES).toEqual(['winter_storm_watch', 'extreme_cold_watch']);
      for (const alert of WATCHES) {
        for (const base of [
          calm,
          { kind: 'day_after', points: 1 },
          { kind: 'state_record', points: 1, state: 'MO' },
          { kind: 'after_high', points: 1, high: 50, lower: true },
          { kind: 'days_off', points: 1, state: 'MO', storm: 'advisory' },
          { kind: 'pooled', points: 1, scope: 'state', of: 'private_schools' },
        ]) {
          const why = read(day({ alert, at: EVENING }, { base })).why;
          expect(why?.watch).toEqual({ alert, at: new Date(EVENING) });
          expect(why).not.toHaveProperty('alertOut');
        }
      }
      // Beside an alert out now, and one that starts too late: each reads.
      const late = { alert: 'advisory', at: '2027-01-12T16:00:00Z' };
      const both = read(day(storm(EVENING), { base: calm, alert_out: true, alert_from: late })).why;
      expect(both).toMatchObject({
        alertOut: true,
        alertFrom: { alert: 'advisory' },
        watch: { alert: 'winter_storm_watch' },
      });
    });

    it('reads any start before 9 AM of the day on the school’s clock, and none from then on', () => {
      for (const at of ['2027-01-09T12:00:00Z', EVENING, '2027-01-12T14:59:00Z']) {
        expect(read(day(storm(at))).why?.watch?.at).toEqual(new Date(at));
      }
      for (const at of ['2027-01-12T15:00:00Z', '2027-01-12T20:00:00Z', '2027-01-13T06:00:00Z']) {
        expect([at, read(day(storm(at))).why]).toEqual([at, read(day(null)).why]);
      }
    });

    it('leaves out one that does not read, and keeps the rest of the why', () => {
      const plain = read(day(null)).why;
      expect(plain?.base.points).toBe(1);
      expect(plain).not.toHaveProperty('watch');
      expect(read({ ...day(null), why: { base: calm } }).why).toEqual(plain);
      for (const wrong of [
        { alert: 'hurricane_watch', at: EVENING },
        { alert: 'advisory', at: EVENING },
        { alert: 'winter_storm_watch' },
        storm('Monday'),
        storm(7),
        'winter_storm_watch',
        true,
        [],
      ]) {
        expect(read(day(wrong)).why).toEqual(plain);
      }
      // Never on a day whose base names an alert or a weather.
      for (const base of [
        { kind: 'similar_days', points: 1, weather: 'advisory' },
        { kind: 'class', points: 1, alert: 'winter_storm_warning' },
      ]) {
        const why = read(day(storm(EVENING), { base })).why;
        expect(why).not.toBeNull();
        expect(why).not.toHaveProperty('watch');
      }
    });
  });

  it('reads an alert that is over only on a day whose base names one', () => {
    const day = (why: Json, chance = 0.45): Json => ({
      ...night(),
      p_no_school: chance,
      reasons: [],
      why,
    });
    const named: Json[] = [
      { kind: 'class', points: 45, alert: 'winter_storm_warning' },
      { kind: 'class', points: 45, weather: 'advisory' },
      { kind: 'alert', points: 45, alert: 'winter_storm_warning' },
      { kind: 'similar_days', points: 45, weather: 'cold' },
      { kind: 'pooled', points: 45, scope: 'state', weather: 'advisory', of: 'private_schools' },
      { kind: 'state_record', points: 45, state: 'MO', weather: 'advisory' },
      {
        kind: 'state_record',
        points: 45,
        state: 'MO',
        alert: 'blizzard_warning',
        floor: 'advisory',
      },
      { kind: 'state_record', points: 45, state: 'MO', weather: 'cold', floor: 'day_after' },
    ];
    for (const base of named) {
      const over = read(day({ base, alert_over: true })).why;
      expect(over?.alertOver).toBe(true);
      const plain = read(day({ base })).why;
      expect(plain).not.toBeNull();
      expect(plain).not.toHaveProperty('alertOver');
      expect(read(day({ base, alert_over: false })).why).toEqual(plain);
      // A flag that is not one, or one beside an alert that is out, says the file is not read.
      expect(read(day({ base, alert_over: 'yes' })).why).toBeNull();
      expect(read(day({ base, alert_over: true, alert_out: true })).why).toBeNull();
    }
    for (const base of [
      { kind: 'similar_days', points: 1 },
      { kind: 'pooled', points: 1, scope: 'state' },
      { kind: 'state_record', points: 1, state: 'MO' },
    ]) {
      expect(read(day({ base }, 0.01)).why).not.toBeNull();
      expect(read(day({ base, alert_over: true }, 0.01)).why).toBeNull();
    }
  });
});
