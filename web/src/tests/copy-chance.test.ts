// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

import { bannedIn, measure, unnamedDenials, unscopedOrders } from '../app/tests/plain-reading';
import { chanceCopy, chanceFormat, trialSaid } from '../copy-chance';
import type {
  ColdMorningInput,
  ColdStartInput,
  OutlookInput,
  ReasonInput,
  StepClass,
} from '../copy-chance';
import { PREDICT_CONFIG } from '../../tools/days-off-switch';
import { byHigh, coldMorningCopy, daysOffCopy, howCopy, nextDayCopy } from '../copy-how';

// The house style lives in scripts/check-copy.mjs, a plain Node module (see src/copy.test.ts).
const checkCopy = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../scripts/check-copy.mjs',
);
const { problems } = (await import(/* @vite-ignore */ checkCopy)) as {
  problems: (text: string, file?: string) => string[];
};

const { plain } = chanceFormat;
const { headline, row, build } = plain;
/** Each form filled with each of three names (WHY-PLAIN 5). */
const NAMES = ['Danbury', 'Tahoe-Truckee', 'Creekside Charter'] as const;
/** The names the reading test reads as one word: the three, and the forecast agency named whole
 * (DECISIONS2 12). */
const READ_AS_ONE = [...NAMES, 'National Weather Service'] as const;
const CLASSES: readonly StepClass[] = ['warning', 'advisory', 'cold'];
const ALERTS = [
  'winter_storm_warning',
  'winter_weather_advisory',
  'ice_storm_warning',
  'blizzard_warning',
  'extreme_cold_warning',
  'lake_snow',
  'tropical',
] as const;
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;
/** The watches a day can name. */
const WATCHES = ['winter_storm_watch', 'extreme_cold_watch'] as const;
/** The alerts a day can name as starting too late for it, in Kansas City on Tue, Jan 12, 2027. */
const LATE_ALERTS = [
  'winter_storm_warning',
  'ice_storm_warning',
  'blizzard_warning',
  'advisory',
  'cold',
  'lake_snow',
] as const;
/** Each alert or weather a day can name where it starts from the day after's number. */
const FLOOR_NAMES = [
  'advisory',
  'cold',
  'lake_snow',
  'tropical',
  'winter_storm_warning',
  'ice_storm_warning',
  'blizzard_warning',
] as const;
/** What can be out over the days off before a first school day back. */
const DAYS_OFF_STORMS = [
  'advisory',
  'winter_storm_warning',
  'ice_storm_warning',
  'blizzard_warning',
] as const;
const LATE_ZONE = 'America/Chicago';
/** Each start (9 AM, 10:30 AM, noon, 4 PM, 11:45 PM), with a clock the evening before, that
 * morning, the day after and at the start itself. */
const LATE_TIMES: readonly (readonly [Date, readonly Date[]])[] = [15, 16.5, 18, 22, 29.75].map(
  (hour) => {
    const at = new Date(Date.UTC(2027, 0, 12, 0, hour * 60));
    const nows = ['2027-01-12T01:00:00Z', '2027-01-12T12:00:00Z', '2027-01-13T12:00:00Z'];
    return [at, [...nows.map((now) => new Date(now)), at]] as const;
  },
);
const END = '10 AM';
const NBSP = '\u00a0';

/** A midweek day, a Monday and the Tuesday after a holiday Monday, each right after a closing. */
const AFTERS = ['2027-01-13', '2027-01-11', '2027-01-19'] as const;

/** Every extreme cold warning day the file can give (a `cold_start` base), but for its number. */
function coldDays(): ColdStartInput[] {
  const out: ColdStartInput[] = [];
  const before = [{}, { after: true }, { run: 1 }, { run: 2 }, { run: 9 }] as const;
  const names = [
    { weather: 'cold' },
    { weather: 'lake_snow' },
    { weather: 'tropical' },
    { alert: 'winter_storm_warning' },
    { alert: 'ice_storm_warning' },
    { alert: 'blizzard_warning' },
  ] as const;
  for (const rests of ['three_states', 'between', 'often', 'own', 'winter'] as const) {
    for (const was of before) {
      for (const felt of [{}, { felt: 'part' }, { felt: 'none' }, { felt: 'unread' }] as const) {
        for (const points of [4, 9, 41, 76, 80, 91, 96]) {
          for (const named of names) out.push({ points, rests, ...was, ...felt, ...named });
        }
      }
    }
  }
  return out;
}

/** Every very cold morning with no cold warning out the file can give (a `cold_morning` base). */
function coldMornings(): ColdMorningInput[] {
  const out: ColdMorningInput[] = [];
  const alone = [null, 'new', 'advisory', 'over'].flatMap((said) =>
    [false, true].flatMap((own) =>
      [null, 1, 3, 4, 7].map((open) => ({ out: said as ColdMorningInput['out'], own, open })),
    ),
  );
  const named = [
    { weather: 'advisory' },
    { weather: 'lake_snow' },
    { weather: 'tropical' },
    { alert: 'winter_storm_warning' },
    { alert: 'ice_storm_warning' },
    { alert: 'blizzard_warning' },
  ] as const;
  const places = [...alone, ...named.map((one) => ({ out: null, own: false, open: null, ...one }))];
  for (const place of places) {
    for (const feels of [null, 5, 1, 0, -1, -14, -24, -25, -40]) {
      for (const often of [null, 0, 1, 2, 3, 12]) {
        for (const points of [11, 1]) out.push({ points, feels, often, ...place });
      }
    }
  }
  return out;
}

/** What the panel says of each of them: the line under the chance and the start's row. */
function coldMorningForms(day: string): string[] {
  const late = headline.late('cold', LATE_TIMES[0]?.[0] ?? new Date(), null, {
    school: LATE_ZONE,
    viewer: LATE_ZONE,
  });
  const out: string[] = [];
  for (const cold of coldMornings()) {
    const plainly = { beside: null, other: false, rose: false, was: null };
    out.push(headline.coldMorning(day, cold, plainly), row.coldMorning(day, cold));
    out.push(
      headline.coldMorning(day, cold, { ...plainly, other: true }),
      headline.coldMorning(day, cold, { ...plainly, other: true, rose: true }),
    );
    out.push(headline.coldMorning(day, cold, { ...plainly, was: 'Wednesday' }));
    for (const beside of [
      late,
      ...WATCHES.map((watch) => headline.watch(watch, 'Friday', 'can')),
    ]) {
      out.push(headline.coldMorning(day, cold, { ...plainly, beside }));
    }
  }
  return out;
}

/** What the panel says of each extreme cold warning day: the line under the chance and the row. */
function coldForms(AFTER: string): string[] {
  const out: string[] = [build.coldStill];
  for (const cold of coldDays()) {
    out.push(headline.coldStart(AFTER, cold), headline.coldStart(AFTER, cold, 'Wednesday'));
    out.push(row.coldStart(cold));
    for (const days of [0, 0.1, 0.3, 1, 1.4, 6.7]) {
      out.push(row.coldStart(cold, { days, county: null, d: NAMES[0] }));
    }
    out.push(row.coldStart(cold, { days: 0.3, county: 'school', d: NAMES[2] }));
    out.push(row.coldStart(cold, { days: 2, county: 'district', d: NAMES[1] }));
  }
  return out;
}

/** Every panel template in every form, joined as the panel shows it. */
function forms(AFTER: string): string[] {
  const out: string[] = [
    ...coldForms(AFTER),
    ...coldMorningForms(AFTER),
    chanceCopy.fold,
    ...Object.values(plain.part),
    // Each part's headline, and the same under a moved line that says the other way (`against`).
    ...[false, true].flatMap((against) => [
      headline.ice(against),
      headline.cold('', against),
      headline.cold(' Wednesday', against),
      headline.snow(true, against),
      headline.snow(false, against),
      headline.calmOut(true, against) ?? '',
      headline.afterOut(AFTER, true, against),
    ]),
    ...[true, false].map((up) => headline.held(up)),
    ...[1, 22, 91].flatMap((n) => [plain.why(n), plain.total(n), plain.totalLabel(n)]),
    ...[0.01, 0.09, 0.5].map((q) => chanceFormat.delayInstead(q)),
  ];
  for (const k of CLASSES) {
    out.push(headline.moreCounty(k), headline.fewerCounty(k));
    for (const up of [true, false]) {
      out.push(headline.region(k, up), headline.region(k, up, true));
    }
  }
  for (const a of ALERTS) {
    for (const w of WEEKDAYS) {
      out.push(headline.start(a, w), headline.parts(a, w), row.start(a, w, 45));
      out.push(headline.start(a, w, true), headline.parts(a, w, true), row.start(a, w, 45, true));
    }
    out.push(`${row.start(a, 'Wednesday', 45)} ${row.startMoved(42)}`);
    for (const p of [1, 12, 30, 50, 75, 99]) {
      out.push(headline.alertDays(a, p), headline.alertDays(a, p, 'Wednesday'));
    }
    out.push(
      `${row.ordFrom('districts in its county')} ${row.ordAlert(a)} ${row.ordShare(30, false)}`,
    );
  }
  for (const p of [1, 12, 30, 50, 75, 99]) {
    out.push(headline.calm(p), headline.after(AFTER, p));
    for (const against of [false, true]) {
      out.push(headline.calm(p, true, against), headline.after(AFTER, p, true, against));
    }
  }
  out.push(headline.afterOut(AFTER));
  // An alert that starts too late to count: every one, before its day, on it and once it is on.
  for (const a of LATE_ALERTS) {
    for (const [at, nows] of LATE_TIMES) {
      for (const now of [null, ...nows]) {
        for (const viewer of [LATE_ZONE, 'America/New_York']) {
          const zones = { school: LATE_ZONE, viewer };
          out.push(headline.late(a, at, now, zones), headline.late(a, at, now, zones, true));
        }
      }
    }
  }
  // A watch out for the day: each, on every weekday, whatever a warning would do.
  for (const alert of WATCHES) {
    for (const w of WEEKDAYS) {
      for (const rise of ['goes', 'can', null] as const) {
        for (const snowy of [false, true]) {
          const said = headline.watch(alert, w, rise, snowy);
          out.push(
            said,
            `${headline.after(AFTER, 1)} ${said}`,
            `${headline.afterOut(AFTER)} ${said}`,
          );
          out.push(`${headline.afterRecord(AFTER, 'MO', 32, true)} ${said}`);
        }
      }
    }
  }
  for (const p of [12, 32, 33, 50, 75]) {
    const again = row.ordRecordShare(p, true);
    out.push(headline.afterRecord(AFTER, 'MO', p), `${row.ordRecord('MO')} ${again}`);
    out.push(`${row.ordRecord('MO', true)} ${again}`);
    out.push(`${row.ordRecord('MO', false, true)} ${again}`);
    // Lent to a district of another state.
    out.push(
      headline.afterRecord(AFTER, 'MO', p, true),
      `${row.ordRecord('MO')} ${again} ${row.ordLent('MO')}`,
      `${row.ordRecord('MO', true)} ${again} ${row.ordLent('MO')}`,
    );
  }
  // An alert day right after a winter closing at the record of the day after, own or lent.
  for (const p of [12, 32, 33, 50, 75]) {
    for (const named of FLOOR_NAMES) {
      for (const borrowed of [false, true]) {
        out.push(
          headline.afterFloor(AFTER, 'MO', named, p, borrowed),
          headline.afterFloor(AFTER, 'MO', named, p, borrowed, 'Wednesday'),
          `${row.ordRecord('MO')} ${row.ordRecordShare(p, true)} ${row.ordAfterFloor(named)}${borrowed ? ` ${row.ordLent('MO')}` : ''}`,
        );
      }
    }
  }
  // The day after a winter closing by its forecast high: each side of freezing and of the lowest
  // chance, below zero, and not read; and an alert day it holds up.
  for (const high of [null, -5, 0, 25, 31, 32, 38, 44, 45, 52]) {
    for (const lower of [false, true]) {
      const p = lower ? 8 : 32;
      for (const snowy of [false, true]) out.push(headline.afterHigh(AFTER, high, snowy));
      for (const [late, watch] of [
        [false, false],
        [true, false],
        [false, true],
      ] as const) {
        out.push(row.ordHigh(p, high, lower, late, watch));
        if (lower) out.push(row.ordHigh(p, high, 'here', late, watch));
      }
      if (high === null) continue;
      for (const named of FLOOR_NAMES) {
        out.push(
          headline.highFloor(AFTER, high, named),
          headline.highFloor(AFTER, high, named, 'Wednesday'),
          `${row.ordHigh(p, high, lower)} ${row.ordHighFloor(named, p)}`,
          `${row.ordHigh(p, high, lower && 'here')} ${row.ordHighFloor(named, p)}`,
          `${row.ordHigh(p, high, lower)} ${row.ordHighFloor(named, p)} ${row.ordLent('MO')}`,
        );
      }
    }
  }
  // The first day back after days off a storm was out over, from Missouri's own record.
  for (const p of [1, 21, 42, 57]) {
    for (const storm of DAYS_OFF_STORMS) {
      out.push(
        headline.daysOff('MO', storm, p),
        `${row.ordDaysOff('MO', storm)} ${row.ordShare(p, false)}`,
        `${row.ordDaysOff('MO', storm, true)} ${row.ordShare(p, false)}`,
        `${row.ordDaysOff('MO', storm, false, true)} ${row.ordShare(p, false)}`,
      );
    }
  }
  // Missouri's alert days from its own record: every class it serves, first and later days.
  for (const p of [39, 66, 75, 77, 96, 98]) {
    for (const named of ['advisory', 'cold', 'winter_storm_warning'] as const) {
      for (const after of [false, true]) {
        out.push(
          headline.alertRecord(AFTER, 'MO', named, after, p),
          headline.alertRecord(AFTER, 'MO', named, after, p, 'Wednesday'),
          `${row.ordRecordAlert('MO', named, after)} ${row.ordRecordShare(p, false)}`,
        );
      }
    }
  }
  // An ice storm or blizzard warning day at the record's advisory days' share.
  for (const p of [39, 66]) {
    for (const alert of ['ice_storm_warning', 'blizzard_warning'] as const) {
      for (const after of [false, true]) {
        out.push(
          headline.floorRecord(AFTER, 'MO', alert, after, p),
          headline.floorRecord(AFTER, 'MO', alert, after, p, 'Wednesday'),
          `${row.ordRecordAlert('MO', 'advisory', after)} ${row.ordRecordShare(p, false)} ${row.ordFloor(alert)}`,
        );
      }
    }
  }
  out.push(build.startCalmOut, build.startWatch);
  for (const text of [row.offAll, row.unread, row.limit, row.noPast, row.coldDay, row.blizzard]) {
    out.push(text);
  }
  out.push(row.tropical, row.privateDay, row.wait);
  for (const d of NAMES) {
    out.push(headline.saidOpen(d), row.saidOpen(d));
    for (const k of CLASSES) {
      out.push(headline.moreOwn(d, k), headline.fewerOwn(d, k));
      const ref = { warning: 1.4, advisory: 4, cold: 0.3 }[k];
      const firsts = [
        [row.placeOwn(d, 0, k)],
        [row.placeOwn(d, 1.8, k)],
        [row.placeOwn(d, 1, k)],
        [row.placeCountyPrivate, row.placeCounty(1, k)],
        [row.placeOwn(d, 11.2, k)],
        [row.placeCountyWhy(d), row.placeCounty(0, k)],
        [row.placeCountyWhy(d), row.placeCounty(11.2, k)],
        [row.placeCountyPrivate, row.placeCounty(1.8, k)],
      ];
      for (const first of firsts) {
        for (const sign of [row.placeMore, row.placeFewer, row.placeSame]) {
          for (const middle of [
            [],
            [row.placeRegion(true, 'also')],
            [row.placeRegion(false, 'but')],
            [row.placeRegion(true, null)],
          ]) {
            for (const dir of [row.down, row.up]) {
              out.push(
                [...first, row.placeRef(ref), sign, ...middle, dir, row.notHabit(d, k)].join(' '),
              );
            }
          }
        }
      }
      out.push(`${row.placeRegion(false, null)} ${row.up} ${row.notHabitPrivate(k)}`);
      for (const over of [false, true]) {
        out.push(row.fallbackStart(ALERTS[0], 'Wednesday', d, 57, over));
      }
    }
    for (const who of ['nearby', 'county', 'state', 'region', 'nation']) {
      for (const school of [false, true]) {
        for (const p of [1, 25, 62, 99]) {
          out.push(
            [
              row.ordFrom(plain.ordinaryWhoOf(who, d, school)),
              row.ordCalm,
              row.ordShare(p, false),
            ].join(' '),
          );
          out.push([row.ordOwn(d), row.ordAfter, row.ordShare(p, true)].join(' '));
        }
      }
    }
    // The forecast rows: each school set, snow amount, what joins it and how it ends (the cold
    // named with its day, the longer form, and in its own row without it too).
    const day = ' Wednesday';
    for (const set of [[], [row.half(d, 'snow')], [row.half(d, 'snow'), row.mainOnly]]) {
      for (const s of [0, 0.4, 1, 4.7, 12]) {
        const lead = [row.snow(s, END), ...set];
        for (const dir of [row.snowMoves(false), row.snowMoves(true), row.same]) {
          for (const usual of [row.usual(5.62, null), row.usual(0.91, 0.8)]) {
            for (const tail of [
              [],
              [row.high],
              [row.low],
              [row.coldLine(-5, day), row.lowNoChange(false, true)],
              [row.floorSnow, row.coldLine(-5, day), row.coldAdds],
              [row.floorSnow, row.iceAdds, row.coldLine(4, day), row.coldSmall],
              [row.iceAdds],
              [row.iceSmall],
              [row.snowSmall],
              [row.capped],
            ]) {
              out.push([...lead, usual, dir, ...tail].join(' '));
            }
          }
          out.push(
            [
              ...lead,
              row.iceJoined('0.12'),
              row.usual(5.62, null),
              dir,
              row.coldLine(12, day),
              row.lowNoChange(true, true),
            ].join(' '),
          );
          out.push(
            [
              ...lead,
              row.iceJoined(null),
              row.usual(5.62, null),
              dir,
              row.lowNoChange(true, false),
            ].join(' '),
          );
        }
        out.push([...lead, headline.snow(true)].join(' '));
      }
      out.push([row.ice('0.12', END), ...set, row.iceAdds].join(' '));
      out.push([row.ice(null, END), ...set, row.iceAdds].join(' '));
      for (const on of ['', day]) {
        out.push([row.coldLine(12, on), row.half(d, 'cold'), row.coldRow].join(' '));
      }
      out.push(
        [row.coldLine(-12, day), row.half(d, 'cold'), row.mainOnly, row.coldRow, row.capped].join(
          ' ',
        ),
      );
    }
  }
  return out;
}

/** chanceFormat.baseReason of every state record's day, own or lent, of the day after by its high and
 * of the first day back: tests alone read it, so no visitor meets its words. */
function baseForms(): string[] {
  const out: string[] = [];
  const say = (points: number, borrowed: boolean, base: object = {}): void => {
    const day = { kind: 'state_record', points, state: 'MO', borrowed, live: false } as const;
    out.push(chanceFormat.baseReason({ ...day, ...base }, 'Riverside'));
  };
  for (const p of [12, 32, 33, 50, 75]) {
    for (const borrowed of [false, true]) {
      say(p, borrowed);
      for (const weather of ['advisory', 'cold', 'lake_snow', 'tropical'] as const) {
        say(p, borrowed, { weather, floor: 'day_after' });
      }
    }
  }
  for (const later of [{}, { after: true }] as const) {
    for (const p of [39, 66, 75, 77, 96, 98]) {
      for (const weather of ['advisory', 'cold'] as const) say(p, false, { weather, ...later });
      say(p, false, { alert: 'winter_storm_warning', ...later });
    }
    for (const p of [39, 66]) {
      for (const alert of ['ice_storm_warning', 'blizzard_warning'] as const) {
        say(p, false, { alert, floor: 'advisory', ...later });
      }
    }
  }
  for (const high of [null, -5, 0, 25, 31, 32, 38, 44, 45, 52]) {
    for (const lower of [false, true]) {
      const after = { kind: 'after_high', high, lower };
      say(lower ? 8 : 32, false, after);
      if (high === null) continue;
      for (const weather of ['advisory', 'cold', 'lake_snow', 'tropical'] as const) {
        say(lower ? 8 : 32, false, { ...after, weather });
      }
    }
  }
  for (const p of [1, 21, 42, 57]) {
    for (const storm of DAYS_OFF_STORMS) say(p, false, { kind: 'days_off', storm });
  }
  return out;
}

/** Whether a sentence can be said of its input (a form the files never give throws). */
function says(said: () => string): boolean {
  try {
    said();
    return true;
  } catch {
    return false;
  }
}

/** Every line a default row can show in plain words (chanceFormat.plain.line), and every outlook
 * help line under one, in every form, on the school's clock and a viewer's in another zone. */
function lineForms(): string[] {
  const out: string[] = [];
  const DAY = '2026-11-24';
  const at = (iso: string): Date => new Date(iso);
  const NOW = at('2026-11-24T04:00:00Z');
  const MORNING_BEFORE = at('2026-11-23T14:00:00Z');
  const BUSES = at('2026-11-24T13:00:00Z');
  const record = (closed: number, remote: number, days: number) => ({
    closed,
    remote,
    days,
    inches: 6,
  });
  const inputs: ReasonInput[] = [];
  for (const points of [9, -4, 0]) {
    for (const against of ['storms', 'advisory', 'here', 'none'] as const) {
      for (const [low, high] of [
        [3, 5],
        [0, 0],
        [4.5, 4.5],
        [null, null],
      ] as const) {
        for (const timing of [
          { overnight: true, until: null },
          { overnight: false, until: at('2026-11-24T18:00:00Z') },
          { overnight: false, until: null },
        ]) {
          for (const cited of [null, record(4, 0, 5), record(1, 1, 1), record(0, 0, 3)]) {
            inputs.push({
              kind: 'snow_total',
              points,
              low,
              high,
              against,
              record: cited,
              ...timing,
            });
          }
        }
      }
    }
    for (const r of [record(4, 0, 5), record(5, 5, 5), record(3, 1, 7), record(0, 0, 1)]) {
      inputs.push({ kind: 'record', points, record: r });
    }
    for (const status of ['closed', 'delayed', 'remote', 'earlyDismissal'] as const) {
      for (const names of [
        null,
        ['Danbury'],
        ['Danbury', 'Tahoe-Truckee'],
        ['Danbury', 'Tahoe-Truckee', 'Creekside Charter', 'Danbury'],
      ]) {
        for (const count of [1, 4]) {
          for (const otherwise of [false, true]) {
            inputs.push({ kind: 'neighbors', points, names, count, status, otherwise });
          }
        }
      }
    }
    for (const kind of ['timing', 'snow_hours'] as const) {
      for (const [start, end] of [
        ['2026-11-24T08:00:00Z', '2026-11-24T12:00:00Z'],
        ['2026-11-24T04:30:00Z', '2026-11-24T08:00:00Z'],
        ['2026-11-24T12:00:00Z', '2026-11-24T15:00:00Z'],
        ['2026-11-24T14:00:00Z', '2026-11-24T19:00:00Z'],
        ['2026-11-24T05:00:00Z', '2026-11-24T07:00:00Z'],
      ] as const) {
        for (const buses of [BUSES, null]) {
          inputs.push({ kind, points, start: at(start), end: at(end), buses });
        }
      }
    }
    for (const feelsLike of [-22, -8, -1, 0, 1, 13, null]) {
      for (const when of [BUSES, null])
        inputs.push({ kind: 'wind_chill', points, feelsLike, at: when });
    }
    for (const feelsLike of [-22, -1, 0, 1, 13])
      inputs.push({ kind: 'cold', points, feelsLike, day: DAY });
    for (const stop of [
      '2026-11-24T02:00:00Z',
      '2026-11-23T20:00:00Z',
      '2026-11-24T16:00:00Z',
      '2026-11-24T13:00:00Z',
      '2026-11-24T10:00:00Z',
    ]) {
      inputs.push({ kind: 'snow_stops', points, at: at(stop), buses: BUSES, day: DAY });
    }
    for (const day of [DAY, '2026-11-25', '2026-11-26']) inputs.push({ kind: 'sun', points, day });
    inputs.push({ kind: 'icy_roads', points, inches: 4 });
    for (const inches of [0, 0.04, 0.1, 0.25, null]) {
      for (const until of [at('2026-11-24T18:00:00Z'), null]) {
        inputs.push({ kind: 'ice', points, inches, until });
      }
    }
    inputs.push({ kind: 'said_open', points });
  }
  // Each again as the chart or the timeline already says its numbers (`said`).
  for (const input of [...inputs]) {
    switch (input.kind) {
      case 'snow_stops':
        inputs.push({ ...input, said: true, busesSaid: true });
        break;
      case 'snow_total':
        inputs.push({ ...input, said: true }, { ...input, charted: true });
        break;
      case 'neighbors':
      case 'timing':
      case 'wind_chill':
      case 'cold':
        inputs.push({ ...input, said: true });
        break;
      default:
        break;
    }
  }
  const outlook = (over: Partial<OutlookInput>): OutlookInput => ({
    kind: 'outlook',
    points: 6,
    c0: 0,
    heads: 0,
    forecast: null,
    like: { low: 0, high: 0, heads: 0 },
    to: 5,
    share: 62,
    scope: 'state',
    state: 'KS',
    at: at('2026-11-24T03:00:00Z'),
    generatedAt: at('2026-11-24T03:00:00Z'),
    day: DAY,
    record: at('2026-11-24T11:00:00Z'),
    busTime: BUSES,
    ...over,
  });
  const outlooks: OutlookInput[] = [];
  for (const c0 of [0, 1] as const) {
    for (const heads of [0, 1, 2, 5]) {
      for (const forecast of [
        null,
        { kind: 'snow', low: 6, high: 9 },
        { kind: 'snow', low: 0, high: 2 },
        { kind: 'ice', low: 0.1, high: 0.23 },
        { kind: 'feels', low: -22, high: -15 },
        { kind: 'feels', low: -5, high: 3 },
        { kind: 'feels', low: 4, high: 12 },
        { kind: 'feels', low: 0, high: 1 },
        { kind: 'feels', low: -4, high: 1 },
        { kind: 'feels', low: -1, high: -1 },
      ] as const) {
        for (const scope of ['state', 'region', 'nation'] as const) {
          for (const share of [1, 37, 50, 99, 100]) {
            for (const to of [0, 2, 3, 5]) {
              if (to === c0) continue;
              for (const forecastAt of ['2026-11-24T03:00:00Z', '2026-11-23T20:00:00Z']) {
                outlooks.push(
                  outlook({ c0, heads, forecast, scope, share, to, at: at(forecastAt) }),
                );
              }
            }
          }
        }
      }
    }
  }
  const helps: OutlookInput[] = [];
  for (const generatedAt of [
    '2026-11-23T15:00:00Z',
    '2026-11-23T17:00:00Z',
    '2026-11-23T21:00:00Z',
    '2026-11-24T00:00:00Z',
    '2026-11-24T03:00:00Z',
    '2026-11-24T06:30:00Z',
    '2026-11-24T09:00:00Z',
  ]) {
    for (const c0 of [0, 1] as const) {
      for (const heads of [0, 6, 1, 2, 3, 5]) {
        for (const [low, high] of [
          [0, 13],
          [0, 0],
          [1, 5],
          [2, 3],
          [6, 8],
          [6, 7],
          [9, 12],
          [10, 11],
        ] as const) {
          helps.push(outlook({ c0, like: { low, high, heads }, generatedAt: at(generatedAt) }));
        }
      }
    }
  }
  for (const zones of [
    { school: 'America/Chicago', viewer: 'America/Chicago' },
    { school: 'America/Chicago', viewer: 'America/New_York' },
  ]) {
    for (const d of NAMES) {
      for (const input of [...inputs, ...outlooks]) {
        // Only the forms today's sentence says: plain.line says every one of them.
        if (says(() => chanceFormat.reason(input, d, NOW, zones))) {
          out.push(plain.line(input, d, NOW, zones));
          // From the morning before, where the forecast's end names its day.
          out.push(plain.line(input, d, MORNING_BEFORE, zones));
        }
      }
    }
    for (const input of helps) {
      if (says(() => chanceFormat.outlookHelp(input, zones))) {
        out.push(plain.outlookHelp(input, zones));
      }
    }
  }
  return out;
}

/** The copy rules' problems, a name read as "the district". */
function rules(text: string): string[] {
  let plainText = text;
  for (const name of NAMES) plainText = plainText.replaceAll(name, 'the district');
  // A state's name, as the outlook's line gives it, is a name too.
  plainText = plainText.replaceAll('Kansas', 'its state');
  return problems(plainText.replace(/^the district/, 'The district'), 'src/copy-chance.ts');
}

/** Every sentence the build-up shows (WHY-V2, COPY-RULES 1 to 5), in every form. */
function buildForms(): string[] {
  const out: string[] = [build.saidOpenLine, build.heldLine(true), build.heldLine(false)];
  for (const k of CLASSES) {
    for (const now of [1, 25, 57, 100]) {
      const moved = row.startMoved(42);
      out.push(build.startLine(k, now), `${build.startLine(k, now)} ${moved}`);
      // A day whose alert is over, where the headline names another part.
      out.push(row.startOver(now), `${row.startOver(now)} ${moved}`);
    }
    for (const place of [true, false]) {
      for (const snow of ['usual', 'plain', null] as const) {
        for (const joined of ['ice', 'cold', 'both', null] as const) {
          const said = build.still(k, place, snow, joined);
          if (said !== null) out.push(said, `${said} ${row.wait}`);
        }
      }
    }
    const ref = { warning: 1.4, advisory: 4, cold: 0.3 }[k];
    for (const f of [0, 0.1, 0.4, 0.7, 1, 1.4, 1.8, 2, 2.6, 4, 4.2, 5.7, 11.2, 30]) {
      out.push(build.placeCount(f, ref));
      for (const more of [row.placeMore, row.placeFewer]) {
        out.push(`${build.placeCount(f, ref)} ${more}`);
        out.push(`${row.placeCountyPrivate} ${build.placeCount(f, ref)} ${more}`);
        out.push(`${row.placeCountyWhy(NAMES[0])} ${build.placeCount(f, ref)} ${more}`);
      }
    }
  }
  for (const [s, u] of [
    [14.3, 5.62],
    [6.1, 3.24],
    [2.4, 1.4],
    [1.5, 1.4],
    [2.5, 0.04],
    [1, 2.4],
    [3.1, 3.4],
    [1.2, 3.24],
    [0, 1.4],
    [2.4, 1.2],
    [0.6, 1.2],
    [0, 0.04],
    [0.3, 0.04],
    [1.8, 1.82],
    [0, 0.03],
    [3.5, 3],
    [3, 3.5],
  ] as const) {
    out.push(build.snowGap(s, u));
  }
  for (const n of [1, 2, 3, 4, 5, 6, 13, 40]) {
    for (const near of [0, 0.4, 0.5, 0.6, n * 0.6, n]) {
      if (near <= n) out.push(build.recordNear(n, near));
    }
    for (const k of [0, 1, Math.floor(n / 2), n]) {
      out.push(build.recordLead(k, n));
      out.push(`${build.recordLead(k, n)} ${build.recordNear(n, Math.min(n, k + 0.4))}`);
      for (const d of NAMES) out.push(build.recordLists(d, k, n));
    }
  }
  return out;
}

/** Every label the build-up shows: titles, the key and the total, short noun phrases. */
function buildLabels(): string[] {
  const out: string[] = [
    build.total,
    ...build.scale(),
    build.startCalm,
    build.startCalmOut,
    build.startLate,
    build.startAfter,
    build.regionTitle,
    build.heldTitle(true),
    build.heldTitle(false),
    build.coldTitle(''),
    build.coldTitle(' Wed'),
  ];
  for (const a of ALERTS) out.push(build.startTitle(a));
  for (const kind of ['snow_total', 'record', 'neighbors', 'timing', 'snow_hours', 'wind_chill']) {
    out.push(build.lineTitle(kind));
  }
  for (const kind of ['cold', 'snow_stops', 'sun', 'icy_roads', 'ice', 'said_open', 'outlook']) {
    out.push(build.lineTitle(kind));
  }
  for (const k of CLASSES) {
    for (const more of [true, false]) {
      for (const f of [0, 1, 4, 11.2]) out.push(build.placeTitle(k, more, f, 4));
    }
    for (const d of NAMES) out.push(build.recordTitle(d, k));
  }
  for (const d of NAMES) out.push(build.saidOpenTitle(d));
  for (const s of [0, 0.4, 1, 4.7, 14.3]) {
    out.push(build.snowTitle(s, `10${NBSP}AM PT`), build.snowTitle(s, `10${NBSP}AM Wed`));
  }
  out.push(build.iceTitle(null, END), build.iceTitle('0.12', END), build.iceTitle('1', END));
  for (const k of CLASSES) out.push(build.placeTitle(k, true, 1.4, 1.4));
  for (const n of [1, 6, 13]) out.push(build.keyClosed(n), build.keyRemote(n), build.keySchool(n));
  return out;
}

describe('an extreme cold warning day (docs/predict.md, "Where an extreme cold warning day starts")', () => {
  const MIDWEEK = AFTERS[0];
  const cold = { points: 80, rests: 'three_states', weather: 'cold' } as const;
  const here = { days: 0.3, county: null, d: 'Danbury' } as const;
  const say = (day: ColdStartInput, was: string | null = null): string =>
    headline.coldStart(MIDWEEK, day, was);

  it('names whose schools the number comes from where such days are rare', () => {
    expect(say(cold)).toBe(
      'A cold warning is out. We look at Illinois, Ohio and Missouri. Schools there closed or went remote on about 8 in 10 days like this.',
    );
    expect(row.coldStart(cold, here)).toBe(
      'Cold warnings come on about 3 school days in 10 winters here. So we go by what schools did in Illinois, Ohio and Missouri.',
    );
    expect(row.coldStart(cold, { ...here, days: 0 })).toContain(
      'Cold warnings almost never come here.',
    );
    // With no standing file: as often as such places get them.
    expect(row.coldStart(cold)).toBe(
      'Cold warnings are rare here. So we go by what schools did in Illinois, Ohio and Missouri.',
    );
    // The day after a day off: those three states' share of such days.
    expect(say({ ...cold, points: 96, after: true })).toBe(
      'School was off the day before. A cold warning is out. We look at Illinois, Ohio and Missouri. Schools there stayed closed or remote on more than 9 in 10 days like this.',
    );
    expect(build.coldStill).toBe(
      'The National Weather Service forecast’s snow and ice do not change this chance.',
    );
  });

  it('says that nobody knows yet, in between', () => {
    const between = { ...cold, points: 56, rests: 'between' } as const;
    expect(say(between)).toBe(
      'A cold warning is out. We don’t know yet how often schools close on such days here.',
    );
    expect(row.coldStart(between, { ...here, days: 1.1 })).toBe(
      'Cold warnings come on about 11 school days in 10 winters here. So we start between the numbers for places with few and places with many.',
    );
  });

  it('says North Dakota where such days are common, and that a day off changes nothing there', () => {
    const often = { ...cold, points: 9, rests: 'often' } as const;
    expect(say(often)).toBe(
      'A cold warning is out. Schools in North Dakota get many of them and rarely close for one.',
    );
    expect(row.coldStart(often, { ...here, days: 4 })).toBe(
      'Cold warnings come on about 4 school days a winter here. So we go by what schools in North Dakota did.',
    );
    expect(say({ ...often, rests: 'own' })).toBe(
      'A cold warning is out. Schools in North Dakota rarely close for one.',
    );
    for (const rests of ['often', 'own'] as const) {
      expect(say({ ...often, rests, after: true })).toBe(
        'School was off the day before. A cold warning is out. Cold warning days start low here, even after a day off.',
      );
      // The feel hardly moves a start this low: nothing is said of it.
      const warmer = { ...often, rests, felt: 'part' } as const;
      expect([say(warmer), row.coldStart(warmer, here)]).toEqual([
        say({ ...often, rests }),
        row.coldStart({ ...often, rests }, here),
      ]);
    }
  });

  it('says that the days in a row with school lower it', () => {
    expect(say({ ...cold, points: 52, run: 1 })).toBe(
      'A cold warning is out. School was on for the last cold warning day. So this chance starts lower.',
    );
    expect(say({ ...cold, points: 37, run: 2 })).toContain('for the last 2 cold warning days. So');
    expect(say({ ...cold, points: 14, run: 9 })).toContain(
      'for at least the last 9 cold warning days. So',
    );
    expect(() => say({ ...cold, run: 0 })).toThrow(RangeError);
    expect(() => say({ ...cold, run: 10 })).toThrow(RangeError);
  });

  it('says the forecast, never the three states, where the morning is not that cold', () => {
    const part = { ...cold, points: 41, felt: 'part' } as const;
    expect(say(part)).toBe(
      `${say(cold)} It will feel warmer than 5 degrees below zero at 7 AM. So this chance starts lower.`,
    );
    expect(row.coldStart(part, here)).toContain(
      'The colder it feels at 7 AM, the more this counts. It counts in full at 5 degrees below zero.',
    );
    const none = { ...cold, points: 11, felt: 'none' } as const;
    expect(say(none)).toBe(
      'A cold warning is out. It will feel like 15 degrees or warmer at 7 AM. So the chance starts low.',
    );
    expect(row.coldStart(none, here)).toBe(
      'This start comes from past school closing lists. It goes up only when it feels colder than 15 degrees at 7 AM.',
    );
    const unread = { ...cold, points: 11, felt: 'unread' } as const;
    expect(say(unread)).toBe(
      'A cold warning is out. We have no forecast of how cold it will feel at 7 AM. So the chance starts low.',
    );
    for (const day of coldDays()) {
      if (day.felt !== 'none' && day.felt !== 'unread') continue;
      const said = `${say(day)} ${row.coldStart(day, here)}`;
      expect(said).not.toMatch(/Illinois|Dakota|don’t know|this state/u);
      // Days in a row may hold the number under the lists' own: then they are not named.
      expect(said.includes('past school closing lists')).toBe(day.run === undefined);
    }
  });

  it('says that a start was moved, where it is not the three states’ number', () => {
    for (const [points, after, line, said] of [
      [80, false, null, null],
      [78, false, null, null],
      [77, false, null, 'moved it down'],
      [41, false, 'lower', 'moved it down'],
      [89, false, 'higher', 'moved it up'],
      [96, true, null, null],
      [91, true, null, 'moved it down'],
      [82, true, 'lower', 'moved it down'],
    ] as const) {
      const day = { ...cold, points, ...(after ? { after: true as const } : {}) };
      const told = say(day);
      expect([points, /starts (\w+) than that\.$/u.exec(told)?.[1] ?? null]).toEqual([
        points,
        line,
      ]);
      const text = row.coldStart(day, here);
      expect([points, /moved it (?:up|down)/u.exec(text)?.[0] ?? null]).toEqual([points, said]);
    }
    expect(row.coldStart({ ...cold, points: 41 }, here)).toContain(
      'This winter’s cold days or our limit on days off moved it down.',
    );
    // A state's start set by hand is said to be this winter's.
    const set = { ...cold, points: 30, rests: 'winter' } as const;
    expect(say(set)).toBe(
      'A cold warning is out. We set this start by what schools in this state did this winter.',
    );
    expect(row.coldStart(set)).toBe(
      'This winter’s cold days in this state made us change our old start.',
    );
  });

  it('says a stronger alert beside it, and a cold warning that is over', () => {
    const { points, rests } = cold;
    expect(row.coldStart({ points, rests, alert: 'winter_storm_warning' }, here)).toContain(
      'A winter storm warning would start lower. So the cold sets this chance.',
    );
    expect(row.coldStart({ points, rests, weather: 'lake_snow' }, here)).toContain(
      'would start lower. So the cold sets this chance.',
    );
    expect(row.coldStart(cold, here)).not.toContain('would start lower');
    expect(say(cold, 'Wednesday')).toContain(
      'A cold warning was out for Wednesday. It is over now. We look at Illinois,',
    );
  });

  it('counts a private school, and a district of only charter schools, by its county', () => {
    expect(row.coldStart(cold, { ...here, county: 'school' })).toContain(
      'For a private school, we use the districts in its county. Cold warnings come on about 3',
    );
    expect(row.coldStart(cold, { ...here, county: 'district' })).toContain(
      'Danbury has only charter or online schools. So we use the districts in its county.',
    );
  });

  it('never says the three states’ share as a place’s own, nor any of it as proved', () => {
    for (const text of coldForms(MIDWEEK)) {
      expect(text).not.toMatch(/schools here (?:close|closed)|like yours|proves?|we are sure/iu);
      if (text.includes('in 10 days like this')) {
        expect(text).toContain('We look at Illinois, Ohio and Missouri. Schools there ');
      }
      // The forecast's cold does change these days: that line stays with Missouri's record.
      expect(text).not.toContain(row.coldDay);
    }
  });
});

describe('a very cold morning with no cold warning out (docs/predict.md, "A very cold morning with no warning")', () => {
  const cold = {
    points: 11,
    feels: -14,
    often: 1,
    own: false,
    out: null,
    open: null,
  } as const;
  const say = (
    more: Partial<ColdMorningInput> = {},
    around: Partial<Parameters<typeof headline.coldMorning>[2]> = {},
  ): string =>
    headline.coldMorning(
      '2027-01-12',
      { ...cold, ...more },
      { beside: null, other: false, rose: false, was: null, ...around },
    );

  it('says how cold it feels, what is out, how often such cold comes, and what nobody knows', () => {
    expect(say()).toBe(
      'It will feel like 14 degrees below zero at 7 AM. No cold warning is out. It gets this cold here about one school morning a winter. We don’t know yet how often schools here close for cold like this.',
    );
    expect(say({ out: 'advisory' })).toBe(
      'It will feel like 14 degrees below zero at 7 AM. A cold weather advisory is out, not a warning. It gets this cold here about one school morning a winter. We don’t know yet how often schools here close for cold like this.',
    );
  });

  it('says the feel as it is, or that it is very cold where the file left it out', () => {
    for (const [feels, words] of [
      [3, 'It will feel like 3 degrees at 7 AM.'],
      [1, 'It will feel like 1 degree at 7 AM.'],
      [0, 'It will feel like 0 degrees at 7 AM.'],
      [-1, 'It will feel like 1 degree below zero at 7 AM.'],
      [null, 'It will be very cold at 7 AM.'],
    ] as const) {
      expect(say({ feels }).startsWith(words)).toBe(true);
    }
  });

  it('says that an advisory came out only under a chance that is said to go up', () => {
    expect(say({ out: 'new' }, { rose: true })).toContain('A cold weather advisory is out now.');
    expect(say({ out: 'new' })).toContain('A cold weather advisory is out, not a warning.');
    expect(say({ out: 'advisory' }, { rose: true })).toContain('is out, not a warning.');
    // From 6 PM on it counts for the next day, and it may have ended before that day began.
    expect(say({ out: 'over' })).toContain(
      'at 7 AM. A cold weather advisory was out. It is over now, but it still sets this chance. It gets',
    );
    for (const out of ['new', 'advisory', 'over'] as const) {
      expect(say({ out })).not.toContain('No cold warning');
    }
  });

  it('says nothing of a cold warning while another winter alert is out that it cannot name', () => {
    expect(say({}, { other: true })).not.toMatch(/warning/u);
    // A cold warning until noon today, and an advisory for the next day.
    for (const out of ['new', 'advisory'] as const) {
      const said = say({ out }, { other: true });
      expect(said).toContain('at 7 AM. A cold weather advisory is out for that day. It gets');
      expect(said).not.toMatch(/warning/u);
    }
    expect(say({ out: 'new' }, { other: true, rose: true })).toContain('is out now.');
  });

  it('counts such mornings only where they were counted', () => {
    expect(say({ often: 0 })).toContain('Cold like this is very rare here on school mornings.');
    expect(say({ often: 3 })).toContain('It gets this cold here about 3 school mornings a winter.');
    expect(say({ often: null })).not.toMatch(/this cold|like this is|coldest/u);
    expect(say({ often: null, feels: -24 })).not.toMatch(/this cold|like this is|coldest/u);
    expect(say({ often: null, feels: -25 })).toContain('This is one of the coldest mornings here.');
    expect(say({ often: null, feels: null })).not.toContain('coldest');
    // Where such cold comes often the day starts at 1%, and it is no rare morning there.
    expect(say({ often: null, feels: -28, points: 1, out: 'advisory' })).not.toContain('coldest');
    // The coldest that anybody counted, by the forecast's own settings.
    expect(readFileSync(PREDICT_CONFIG, 'utf8')).toMatch(/^ {2}stands: \[-4, -14, -24\]/mu);
  });

  it('names the day school was open in the same cold', () => {
    expect(say({ open: 1 })).toContain('School was open on Monday, and it was just as cold then.');
    expect(say({ open: 4 })).toContain('School was open on Friday, and it was just as cold then.');
    expect(() => say({ open: 0 })).toThrow(RangeError);
  });

  it('leaves out what is known of the state, and of a day that a snow alert is out for', () => {
    expect(say({ own: true })).not.toContain('We don’t know');
    const snow = { alert: 'winter_storm_warning' } as const;
    expect(say(snow)).toBe(
      'A winter storm warning is out for Tuesday. But the cold sets this chance. It will feel like 14 degrees below zero at 7 AM. It gets this cold here about one school morning a winter.',
    );
    expect(say(snow, { was: 'Tuesday' })).toMatch(
      /^A winter storm warning was out for Tuesday\. It is over now\. But the cold sets this chance\. It will feel/u,
    );
    expect(row.coldMorning('2027-01-12', { ...cold, ...snow })).toBe(
      'The rarer such cold is here, the higher this day starts. A winter storm warning would start lower.',
    );
  });

  it('puts the line of a watch first', () => {
    const watch = headline.watch('extreme_cold_watch', 'Tuesday', 'can');
    expect(say({}, { beside: watch })).toBe(`${watch} ${say()}`);
  });

  it('says in the start’s row what makes it higher or lower', () => {
    // One may be out until noon today, or start at 10 AM on the day itself: none is for 7 AM.
    for (const [day, name] of [
      ['2027-01-12', 'Tuesday'],
      ['2027-01-14', 'Thursday'],
    ] as const) {
      expect(row.coldMorning(day, cold)).toBe(
        `The rarer such cold is here, the higher this day starts. With no cold weather advisory out for 7 AM ${name}, it starts much lower.`,
      );
    }
    expect(row.coldMorning('2027-01-12', { ...cold, out: 'advisory', open: 1 })).toBe(
      'The rarer such cold is here, the higher this day starts. School was open in such cold just before. That lowers it too.',
    );
    // North Dakota's rarest cold, and any place's most usual one.
    expect(row.coldMorning('2027-01-12', { ...cold, points: 1, own: true, out: 'advisory' })).toBe(
      'No day starts lower than this.',
    );
  });

  it('never says that the chance is low, that most schools open, or that anybody measured it', () => {
    for (const text of coldMorningForms('2027-01-12')) {
      expect(text).not.toMatch(/chance is low|most schools (?:are )?open|measured|likely/u);
    }
  });

  it('is told of on the page How Snowlight guesses only while the forecast uses it', async () => {
    expect(JSON.stringify(howCopy)).not.toContain(coldMorningCopy.line);
    vi.stubGlobal('__COLD_MORNING__', true);
    vi.resetModules();
    const { howCopy: told } = await import('../copy-how');
    vi.unstubAllGlobals();
    const days = (page: typeof howCopy): readonly string[] =>
      page.sections
        .filter((section) => section.heading === 'Cold warning days')
        .flatMap((section) => section.blocks)
        .flatMap((block) => ('p' in block ? [block.p] : []));
    expect(days(told)).toEqual([...days(howCopy), coldMorningCopy.line]);
    const { grade, longest } = measure(coldMorningCopy.line, []);
    expect([grade === null || grade <= 6, longest <= 13]).toEqual([true, true]);
    expect(problems(coldMorningCopy.line, 'src/copy-how.ts')).toEqual([]);
    expect(unnamedDenials(coldMorningCopy.line)).toEqual([]);
    expect(unscopedOrders(coldMorningCopy.line)).toEqual([]);
  });

  it('names on that page the most such a day can start at, from the forecast’s own settings', () => {
    const block = /^cold_morning:\n((?: {2,}\S.*\n?)+)/mu.exec(
      readFileSync(PREDICT_CONFIG, 'utf8'),
    )?.[1];
    const one = (name: string): number =>
      Number(new RegExp(`^ {2}${name}: ([\\d.]+)`, 'mu').exec(block ?? '')?.[1]);
    const states = /^ {2}states: \{(.+)\}/mu.exec(block ?? '')?.[1] ?? '';
    const most = Math.max(
      one('first'),
      ...states.split(',').map((each) => Number(each.split(':')[1])),
    );
    const odds = (p: number): number => Math.log(p / (1 - p));
    const common = one('common');
    const half = odds(common) + one('strength') * (odds(most) - odds(common));
    const none = 1 / (1 + Math.exp(-half));
    expect(coldMorningCopy.line).toContain(
      `The most is ${String(Math.round(100 * most))}%, or ${String(Math.round(100 * none))}% with no cold weather advisory out.`,
    );
  });
});

describe('the build-up reads at grade 6 (WHY-V2)', () => {
  const sentences = [...new Set(buildForms())];

  it('keeps every sentence at grade 6 or under, 15 words a sentence, no banned word, never "like most"', () => {
    const failing: string[] = [];
    for (const text of sentences) {
      const { grade, longest } = measure(text, READ_AS_ONE);
      if ((grade !== null && grade > 6) || longest > 15 || bannedIn(text).length > 0) {
        failing.push(`${String(grade)} ${String(longest)} ${bannedIn(text).join(',')} | ${text}`);
      }
      if (/like most|[!—]/u.test(text)) failing.push(`mark | ${text}`);
    }
    expect(failing).toEqual([]);
  });

  it('follows the house style in every sentence and label', () => {
    const failing = [...sentences, ...buildLabels()].flatMap((text) =>
      rules(text).map((problem) => `${problem} | ${text}`),
    );
    expect([...new Set(failing)]).toEqual([]);
  });

  it('keeps every label to 9 words or fewer, with no banned word and no sentence end', () => {
    for (const text of buildLabels()) {
      expect([text, text.split(/\s+/u).length <= 9, /[.!?]$/u.test(text)]).toEqual([
        text,
        true,
        false,
      ]);
      expect([text, bannedIn(text)]).toEqual([text, []]);
    }
  });

  it('says the snow gap by its side and size (COPY-RULES 2)', () => {
    expect(build.snowGap(14.3, 5.62)).toBe('More than twice the 5.6 inches usual here.');
    expect(build.snowGap(6.1, 3.24)).toBe('Almost twice the 3.2 inches usual here.');
    expect(build.snowGap(2.4, 1.4)).toBe('About 1 inch more than usual here.');
    expect(build.snowGap(1.5, 1.4)).toBe('A bit more than the 1.4 inches usual here.');
    expect(build.snowGap(1, 2.4)).toBe('Less than half the 2.4 inches usual here.');
    expect(build.snowGap(1.2, 2.4)).toBe('Half the 2.4 inches usual here.');
    expect(build.snowGap(3.1, 5.62)).toBe('About 3 inches less than usual here.');
    expect(build.snowGap(3.1, 3.4)).toBe('A bit less than the 3.4 inches usual here.');
    // A usual that rounds to 0 is never named or doubled.
    expect(build.snowGap(2.4, 0.04)).toBe('About 2 inches more than usual here.');
    // "Twice" and "half" only when exactly so (S3): floored tenths can land on them.
    expect(build.snowGap(2.4, 1.2)).toBe('Twice the 1.2 inches usual here.');
    expect(build.snowGap(0.6, 1.2)).toBe('Half the 1.2 inches usual here.');
    expect(build.snowGap(2.5, 1.2)).toBe('More than twice the 1.2 inches usual here.');
    expect(build.snowGap(0.5, 1.2)).toBe('Less than half the 1.2 inches usual here.');
    // The words hold for the two amounts as the panel shows them, in tenths (LR-V5): equal as
    // shown is "about the", and twice or half as shown is never "more than" or "less than".
    expect(build.snowGap(1.8, 1.82)).toBe('About the 1.8 inches usual here.');
    expect(build.snowGap(1.8, 1.78)).toBe('About the 1.8 inches usual here.');
    expect(build.snowGap(8.4, 4.19)).toBe('Twice the 4.2 inches usual here.');
    expect(build.snowGap(0.4, 0.82)).toBe('Half the 0.8 inches usual here.');
    expect(build.snowGap(2.41, 1.2)).toBe('Twice the 1.2 inches usual here.');
    expect(build.snowGap(0.59, 1.2)).toBe('Half the 1.2 inches usual here.');
    expect(build.snowGap(8.5, 4.19)).toBe('More than twice the 4.2 inches usual here.');
    expect(build.snowGap(0.3, 0.82)).toBe('Less than half the 0.8 inches usual here.');
    expect(build.snowGap(7.4, 4.19)).toBe('Almost twice the 4.2 inches usual here.');
    expect(build.snowGap(7.3, 4.19)).toBe('About 3 inches more than usual here.');
    expect(build.snowGap(0, 0.03)).toBe('A bit less than usual here.');
    // A usual that rounds to 0 is never named on the less side either.
    expect(build.snowGap(0, 0.04)).toBe('A bit less than usual here.');
    expect(build.snowGap(0.3, 0.04)).toBe('A bit more than usual here.');
    // Never "1 inches".
    expect(build.snowGap(1.2, 1)).toBe('A bit more than the 1 inch usual here.');
    for (const [s0, u0] of [
      [2.4, 1.2],
      [0.6, 1.2],
      [0, 0.04],
      [0.3, 0.04],
      [1.2, 1],
      [3, 1],
      [0.4, 1],
    ] as const) {
      expect(build.snowGap(s0, u0)).not.toMatch(/\b0 inches|\b1 inches/u);
    }
    // Never "1 inches" of ice either (LR-V6).
    expect(row.iceJoined('1')).toBe('The forecast also shows at least 1 inch of ice.');
    expect(row.iceJoined('0.25')).toBe('The forecast also shows at least 0.25 inches of ice.');
    expect(row.ice('1', 'noon')).toBe('The forecast shows at least 1 inch of ice by noon.');
    expect(build.iceTitle('1', 'noon')).toBe('At least 1 inch of ice by noon');
    expect(build.snowTitle(14.3, '10 AM PT')).toBe('About 14.3 inches of snow by 10 AM PT');
    expect(build.snowTitle(0.4, 'noon')).toBe('Under 1 inch of snow by noon');
    expect(build.snowTitle(0, 'noon')).toBe('No snow by noon');
  });

  it('says how often the alerts come, "common" and "rare" only at twice or half (COPY-RULES 2)', () => {
    expect(build.placeTitle('warning', true, 11.2, 1.4)).toBe('Storm warnings are common here');
    expect(build.placeTitle('warning', true, 2, 1.4)).toBe('Storm warnings come more often here');
    expect(build.placeTitle('advisory', false, 2, 4)).toBe('Winter advisories are rare here');
    expect(build.placeTitle('advisory', false, 3, 4)).toBe(
      'Winter advisories come less often here',
    );
    // Numbers that read the same take neither side (S4).
    expect(build.placeTitle('warning', true, 1.42, 1.38)).toBe(
      'How often storm warnings come here',
    );
    expect(build.placeTitle('advisory', false, 4.2, 3.9)).toBe(
      'How often winter advisories come here',
    );
  });

  it.each([
    // [what, its days a winter, the typical district's, the words]
    ['8 times', 11.2, 1.4, 'About 11 school days a winter. That is 8 times as many as'],
    ['twice', 2.8, 1.4, 'About 3 school days a winter. That is twice as many as'],
    ['twice, never "2 times"', 9.8, 4, 'About 10 school days a winter. That is twice as many as'],
    [
      '4 times, under 2',
      1.2,
      0.3,
      'About 12 school days in 10 winters. That is 4 times as many as',
    ],
    // Exactly half (810 published districts with 0.7 storm warnings against 1.4, 118 with 2
    // advisories against 4), or a count that reads as half once said (1.96 is "2" of "4").
    ['half, under 2', 0.7, 1.4, 'About 7 school days in 10 winters. That is half as many as'],
    ['half', 2, 4, 'About 2 school days a winter. That is half as many as'],
    ['half as said', 1.96, 4, 'About 2 school days a winter. That is half as many as'],
    [
      'half as said, under 2',
      0.69,
      1.4,
      'About 7 school days in 10 winters. That is half as many as',
    ],
    [
      'under half',
      0.6,
      1.4,
      'About 6 school days in 10 winters. That is less than half as many as',
    ],
    [
      'under half, of 4',
      1.8,
      4,
      'About 18 school days in 10 winters. That is less than half as many as',
    ],
    [
      '1 day in 10 winters',
      0.1,
      0.3,
      'About 1 school day in 10 winters. That is less than half as many as',
    ],
    // Both numbers, in the one unit.
    ['more', 5.7, 4, 'About 6 school days a winter. That is more than the 4'],
    ['less', 2.2, 4, 'About 2 school days a winter. That is less than the 4'],
    ['less, under 2', 0.75, 1.4, 'About 8 school days in 10 winters. That is less than the 14'],
    ['more, under 2', 1.9, 1.4, 'About 19 school days in 10 winters. That is more than the 14'],
    // In two units, the typical district's number is left out.
    ['1 day a winter', 1, 1.4, 'About 1 school day a winter. That is less than'],
    ['whole against tenths', 2, 1.4, 'About 2 school days a winter. That is more than'],
    ['tenths against whole', 1.8, 2.5, 'About 18 school days in 10 winters. That is less than'],
    // The two read the same: "a bit", by the true side, and no side at all where they are equal
    // (thousands of districts' school pages: 0.3 cold warnings against 0.3).
    ['read the same, more', 4.2, 3.9, 'About 4 school days a winter. That is a bit more than'],
    ['read the same, less', 3.9, 4.2, 'About 4 school days a winter. That is a bit less than'],
    [
      'read the same, under 2',
      1.42,
      1.38,
      'About 14 school days in 10 winters. That is a bit more than',
    ],
    ['equal', 4, 4, 'About 4 school days a winter. That is about the same as'],
    ['equal, under 2', 0.3, 0.3, 'About 3 school days in 10 winters. That is about the same as'],
    // None, or under 1 in 20 winters.
    ['none', 0, 1.4, 'Almost none in 10 winters. That is less than the 14'],
    ['none, of 4', 0.04, 4, 'Almost none a winter. That is less than the 4'],
    ['none in either', 0, 0.04, 'Almost none in 10 winters. That is about the same as'],
    ['none, of none', 0, 0, 'Almost none in 10 winters. That is about the same as'],
    ['some, of none', 0.3, 0, 'About 3 school days in 10 winters. That is more than'],
  ])('counts the school days, and says of what, in one unit: %s', (_, days, typical, said) => {
    const text = build.placeCount(days, typical);
    expect(text).toBe(`${said} a typical district gets.`);
    // Never a part of a day, nor a number with no word for what it counts.
    expect(text).not.toMatch(/\d\.\d|About \d+ (?!school days? )/u);
    // The row's next sentence is of the alerts, never of the school days ("more of them").
    for (const next of [row.placeMore, row.placeFewer]) expect(next).toContain('of these alerts');
  });

  it('keeps the rule’s own words for every class, each at grade 6 or under (COPY-RULES 1, 2)', () => {
    const plurals = {
      warning: 'storm warnings',
      advisory: 'winter advisories',
      cold: 'cold warnings',
    };
    for (const k of CLASSES) {
      const one = plurals[k].replace(/ies$/u, 'y').replace(/s$/u, '');
      for (const [rule, built] of [
        [`The chance starts at 57% on a ${one} day.`, build.startLine(k, 57)],
        [
          `How often ${plurals[k]} come here does not change the chance.`,
          build.still(k, true, null),
        ],
      ] as const) {
        expect([k, built]).toEqual([k, rule]);
        expect([k, rule, (measure(rule, []).grade ?? 0) <= 6]).toEqual([k, rule, true]);
      }
    }
  });

  it('says the number the chance starts at, on an alert that is over too', () => {
    expect(build.startLine('warning', 57)).toBe('The chance starts at 57% on a storm warning day.');
    expect(build.startLine('advisory', 25)).toBe(
      'The chance starts at 25% on a winter advisory day.',
    );
    expect(build.startLine('cold', 10)).toBe('The chance starts at 10% on a cold warning day.');
    expect(row.startOver(57)).toBe('This alert is over now, but the chance still starts at 57%.');
    // Only the whole percent the row shows.
    for (const bad of [57.4, -1, 101, Number.NaN]) {
      expect(() => build.startLine('warning', bad)).toThrow(RangeError);
      expect(() => row.startOver(bad)).toThrow(RangeError);
    }
  });

  it('names the place by "this", never by an "its" that points at nothing', () => {
    expect(headline.moreCounty('warning')).toBe(
      'A typical district in this county gets lots of storm warnings. Places like that close less often when one comes.',
    );
    expect(headline.fewerCounty('advisory')).toBe(
      'A typical district in this county gets few winter advisories. Places like that close more when one comes.',
    );
    const who = (scope: string, school: boolean): string =>
      plain.ordinaryWhoOf(scope, 'Danbury', school);
    const scopes = ['nearby', 'county', 'state', 'region', 'nation'];
    expect(scopes.map((scope) => who(scope, false))).toEqual([
      'districts near Danbury',
      'districts in this county',
      'districts in this state',
      'districts in this part of the country',
      'districts across the country',
    ]);
    expect(scopes.map((scope) => who(scope, true))).toEqual([
      'private schools near here',
      'private schools in this county',
      'private schools in this state',
      'private schools in this part of the country',
      'private schools across the country',
    ]);
    expect(headline.region('advisory', true)).toBe(
      'Districts in this part of the country close more on winter advisory days. So the chance goes up.',
    );
    expect(row.placeRegion(true, null)).toBe('Districts here close less on days like this.');
    expect(row.placeRegion(false, 'also')).toBe(
      'Districts here also close more on days like this.',
    );
    expect(row.placeRegion(true, 'but')).toBe('But districts here close less on days like this.');
    expect([build.regionTitle, plain.part.region]).toEqual([
      'This part of the country',
      'This part of the country',
    ]);
  });

  it('says the quiet line once for every part that did not move the chance (COPY-RULES 1)', () => {
    expect(build.still('advisory', true, null)).toBe(
      'How often winter advisories come here does not change the chance.',
    );
    expect(build.still('warning', true, null)).toBe(
      'How often storm warnings come here does not change the chance.',
    );
    expect(build.still('cold', true, null)).toBe(
      'How often cold warnings come here does not change the chance.',
    );
    // The ice and cold that joined a folded snow row are named with it.
    expect(build.still('warning', false, 'plain', 'ice')).toBe(
      'The National Weather Service forecast’s snow or ice does not change the chance.',
    );
    expect(build.still('warning', false, 'usual', 'both')).toBe(
      'The National Weather Service forecast’s snow, ice or cold does not change the chance. The snow is about usual here.',
    );
    expect(build.still('advisory', true, 'plain', 'cold')).toBe(
      'How often winter advisories come here does not change the chance. The National Weather Service forecast’s snow or cold does not change it.',
    );
    expect(build.still('advisory', true, 'usual', 'both')).toBe(
      'How often winter advisories come here does not change the chance. The National Weather Service forecast’s snow, ice or cold does not change it. The snow is about usual here.',
    );
    expect(build.still('warning', true, 'usual')).toBe(
      'How often storm warnings come here does not change the chance. The National Weather Service forecast’s snow does not change it. The snow is about usual here.',
    );
    expect(build.still('advisory', true, 'plain')).toBe(
      'How often winter advisories come here does not change the chance. The National Weather Service forecast’s snow does not change it.',
    );
    expect(build.still('warning', false, 'plain')).toBe(
      'The National Weather Service forecast’s snow does not change the chance.',
    );
    expect(build.still('advisory', false, 'usual')).toBe(
      'The National Weather Service forecast’s snow does not change the chance. The snow is about usual here.',
    );
    expect(build.still('warning', false, null)).toBeNull();
  });

  it('says the districts near it as a count, never that a school’s days are too few (the owner, Nov 30)', () => {
    expect(build.recordNear(3, 2.55)).toBe(
      'Districts near it had no school on about 3 of those 3 days.',
    );
    expect(build.recordNear(4, 1.4)).toBe(
      'Districts near it had no school on about 1 of those 4 days.',
    );
    expect(build.recordNear(1, 0.8)).toBe('Most districts near it had no school that day.');
    expect(build.recordNear(1, 0.2)).toBe('Most districts near it had school that day.');
    expect(build.recordNear(1, 0.5)).toBe('Half the districts near it had no school that day.');
    expect(() => build.recordNear(3, 3.1)).toThrow(RangeError);
    expect(() => build.recordNear(0, 0)).toThrow(RangeError);
    // No line of the build-up says a school's days are too few, not on file, or cannot be shown.
    const copy = Object.keys(build).join(' ');
    expect(copy).not.toMatch(/recordFew|recordNone|recordUnseen|recordCannot/u);
    // Nor a verdict, a gap or an ending: which of the counts is more is for the reader to see.
    expect(copy).not.toMatch(/recordGap|verdict|notUsed|ownLists/u);
  });

  it('says a complete record’s own days at the edges', () => {
    expect(build.recordLead(6, 6)).toBe('No school on all 6.');
    expect(build.recordLead(0, 5)).toBe('School on all 5.');
    expect(build.recordLead(7, 13)).toBe('No school on 7 of 13.');
    // Under 5 days the count alone, never "all".
    expect(build.recordLead(4, 4)).toBe('No school on 4 of 4.');
    expect(build.recordLead(0, 1)).toBe('No school on 0 of 1.');
    expect(() => build.recordLead(4, 3)).toThrow(RangeError);
  });

  it('says what the past closing lists show: how many of the days, then on how many it closed', () => {
    // Why the number of days off looks high, so nothing where it is none.
    const last = ' Those lists show mostly days off.';
    // A name that ends in s, as any other: no word of the sentence depends on it.
    for (const d of ['Danbury', 'Lantern Hills']) {
      const said = (
        [
          [0, 1, 'did not close that day'],
          [1, 1, 'closed that day'],
          [0, 2, 'closed on none of them'],
          [1, 2, 'closed on 1 of them'],
          [2, 2, 'closed on both of them'],
          [0, 5, 'closed on none of them'],
          [3, 5, 'closed on 3 of them'],
          [5, 5, 'closed on all 5'],
        ] as const
      ).map(([k, n, own]) => [
        build.recordLists(d, k, n),
        `Past closing lists show ${String(n)} of these days. ${d} ${own}.${k === 0 ? '' : last}`,
      ]);
      for (const [text, words] of said) expect(text).toBe(words);
    }
    for (const [k, n] of [
      [1, 0],
      [0, 0],
      [-1, 3],
      [4, 3],
      [1.5, 3],
      [1, 2.5],
    ] as const) {
      expect(() => build.recordLists('Danbury', k, n)).toThrow(RangeError);
    }
  });

  it('reads each sentence of the past closing lists alone at grade 6, and never says days are missing', () => {
    const name = 'Lantern Hills';
    for (let n = 1; n <= 40; n += 1) {
      for (let k = 0; k <= n; k += 1) {
        const text = build.recordLists(name, k, n);
        const each = [text, ...(text.match(/[^.]+\./gu) ?? []).map((one) => one.trim())];
        expect([text, each.length]).toEqual([text, k === 0 ? 3 : 4]);
        for (const one of each) {
          const { grade, longest } = measure(one, [name]);
          expect([one, grade === null || grade <= 6, longest <= 15]).toEqual([one, true, true]);
          expect([one, bannedIn(one)]).toEqual([one, []]);
        }
        expect(text).not.toMatch(/missing|too few|only|enough|not on|yet/iu);
      }
    }
  });

  it('gives every kind of row its own title, no two alike in their first three words (S6)', () => {
    const kinds = [
      'snow_total',
      'record',
      'neighbors',
      'timing',
      'snow_hours',
      'wind_chill',
      'cold',
      'snow_stops',
      'sun',
      'icy_roads',
      'ice',
      'said_open',
      'outlook',
    ];
    const start = (text: string): string => text.toLowerCase().split(/\s+/u).slice(0, 3).join(' ');
    for (const k of CLASSES) {
      const titles: [string, string][] = [
        ['total', build.total],
        ['region', build.regionTitle],
        ['held', build.heldTitle(false)],
        ['held up', build.heldTitle(true)],
        ['cold row', build.coldTitle('')],
        ['said open', build.saidOpenTitle('Kansas City')],
        ['snow row', build.snowTitle(4.7, END)],
        ['under row', build.snowTitle(0.4, END)],
        ['no snow row', build.snowTitle(0, END)],
        ['ice row', build.iceTitle('0.12', END)],
        ['little ice row', build.iceTitle(null, END)],
        ['start calm', build.startCalm],
        ['start after', build.startAfter],
        ...ALERTS.map((a): [string, string] => [`start ${a}`, build.startTitle(a)]),
        ['place common', build.placeTitle(k, true, 11.2, 1.4)],
        ['place more', build.placeTitle(k, true, 2, 1.4)],
        ['place rare', build.placeTitle(k, false, 1, 4)],
        ['place less', build.placeTitle(k, false, 3, 4)],
        ['place even', build.placeTitle(k, true, 1.4, 1.4)],
        ...kinds.map((kind): [string, string] => [`line ${kind}`, build.lineTitle(kind)]),
      ];
      // Each start is one alert's own: only one of them is ever in a panel.
      const seen = new Map<string, string>();
      for (const [kind, title] of titles) {
        const key = start(title);
        const other = seen.get(key);
        const both =
          other !== undefined && !(other.startsWith('start') && kind.startsWith('start'));
        const places = other?.startsWith('place') === true && kind.startsWith('place');
        expect([k, kind, other, key, both && !places]).toEqual([k, kind, other, key, false]);
        seen.set(key, kind);
      }
    }
  });

  it('says half an inch for a gap under 0.75, and whole inches from there on', () => {
    // A gap of half an inch read "About 1 inch", twice what it is.
    expect(build.snowGap(3.74, 3)).toBe('About half an inch more than usual here.');
    expect(build.snowGap(3.75, 3)).toBe('About 1 inch more than usual here.');
    expect(build.snowGap(3, 3.74)).toBe('About half an inch less than usual here.');
    expect(build.snowGap(3, 3.75)).toBe('About 1 inch less than usual here.');
    // From half an inch as shown; under it, as before.
    expect(build.snowGap(3.5, 3)).toBe('About half an inch more than usual here.');
    expect(build.snowGap(3.4, 3)).toBe('A bit more than the 3 inches usual here.');
    expect(build.snowGap(0.5, 0.04)).toBe('About half an inch more than usual here.');
    expect(build.snowGap(4.4, 3)).toBe('About 1 inch more than usual here.');
    expect(build.snowGap(4.5, 3)).toBe('About 2 inches more than usual here.');
  });

  it('says "1 degree", above and below zero, and every other count as degrees', () => {
    const said = (feels: number): string => row.coldLine(feels, '');
    expect(said(1)).toBe('At 7 AM it will feel like 1 degree or colder.');
    expect(said(-1)).toBe('At 7 AM it will feel like 1 degree below zero or colder.');
    expect(said(0)).toBe('At 7 AM it will feel like 0 degrees or colder.');
    expect(said(2)).toBe('At 7 AM it will feel like 2 degrees or colder.');
    expect(said(-21)).toBe('At 7 AM it will feel like 21 degrees below zero or colder.');
  });

  it('says a little ice where the amount would read 0, and any other amount as it is', () => {
    const zones = { school: LATE_ZONE, viewer: LATE_ZONE };
    const until = new Date('2027-01-12T18:00:00Z');
    const said = (inches: number | null): string =>
      plain.line({ kind: 'ice', points: 4, inches, until }, 'Danbury', until, zones);
    const FALLS = 'The forecast has freezing rain by noon.';
    for (const none of [0, 0.0, 0.04]) {
      expect([none, said(none)]).toEqual([
        none,
        `${FALLS} It leaves a little ice. So the chance goes up.`,
      ]);
    }
    expect(said(0.05)).toBe(`${FALLS} It leaves 0.1 inches of ice. So the chance goes up.`);
    expect(said(0.1)).toBe(`${FALLS} It leaves 0.1 inches of ice. So the chance goes up.`);
    expect(said(1)).toBe(`${FALLS} It leaves 1 inch of ice. So the chance goes up.`);
    expect(said(null)).toBe(`${FALLS} So the chance goes up.`);
  });

  it('says how far the forecast can lower the chance, and that ice or cold does not undo it', () => {
    const FAR = 'The National Weather Service forecast can lower the chance only this far.';
    expect(row.low).toBe(FAR);
    expect(row.lowNoChange(false, true)).toBe(`${FAR} The cold does not bring it back up.`);
    expect(row.lowNoChange(true, false)).toBe(`${FAR} The ice does not bring it back up.`);
    expect(row.lowNoChange(true, true)).toBe(`${FAR} The ice and cold do not bring it back up.`);
    expect(row.floorSnow).toBe(
      'The National Weather Service forecast’s snow can lower the chance only this far.',
    );
  });

  it('says why a chance is lowered for a whole winter, and claims no such thing of a raise', () => {
    const LOWERED =
      'Chances this high all winter would mean too many days off. So we lower this one.';
    expect([headline.held(false), build.heldLine(false)]).toEqual([LOWERED, LOWERED]);
    expect([build.heldTitle(false), plain.part.held]).toEqual([
      'A limit on days off',
      'A limit on days off',
    ]);
    expect(row.limit).toBe(
      'The National Weather Service forecast is left out of this chance. With it, a winter would have too many days off.',
    );
    // The pull toward a typical district's chance (pipeline predict/anchor.py plausibility_pull)
    // is the one part that can raise a chance: days off are not why, so none are named.
    expect([headline.held(true), build.heldLine(true), build.heldTitle(true)]).toEqual([
      'We raise this chance to bring it nearer to a typical district’s.',
      'We raise this chance to bring it nearer to a typical district’s.',
      'Nearer to a typical district',
    ]);
    for (const text of [headline.held(true), build.heldLine(true), build.heldTitle(true)]) {
      expect(text).not.toMatch(/days off|too (?:many|few)/u);
    }
  });
});

describe('a time of tomorrow’s forecast', () => {
  it('names its day in the hours of a timing line while today’s same hours are still to come', () => {
    const zones = { school: 'America/New_York', viewer: 'America/New_York' };
    const said = (now: string): string =>
      plain
        .line(
          {
            kind: 'timing',
            points: 3,
            start: new Date('2026-11-24T12:00:00Z'),
            end: new Date('2026-11-24T18:00:00Z'),
            buses: null,
          },
          'Riverside',
          new Date(now),
          zones,
        )
        .replaceAll(NBSP, ' ');
    expect(said('2026-11-23T13:00:00Z')).toContain('falls from 7 AM to 1 PM Tuesday.');
    expect(said('2026-11-23T18:01:00Z')).toContain('falls from 7 AM to 1 PM.');
    expect(said('2026-11-24T11:00:00Z')).toContain('falls from 7 AM to 1 PM.');
  });
});

describe('a winter alert that starts too late to count for the day', () => {
  const here = { school: LATE_ZONE, viewer: LATE_ZONE };
  const WHY = 'Most schools decide before then, so it does not raise this chance.';
  /** Tuesday at 10 AM in Kansas City. */
  const TEN = new Date('2027-01-12T16:00:00Z');
  const said = (now: string | null, at = TEN, zones = here): string =>
    headline.late('advisory', at, now === null ? null : new Date(now), zones);

  it('names each alert as the rest of the panel does', () => {
    expect(
      LATE_ALERTS.map((alert) => headline.late(alert, TEN, null, here).split(' starts')[0]),
    ).toEqual([
      'A winter storm warning',
      'An ice storm warning',
      'A blizzard warning',
      'A winter advisory',
      'A cold warning',
      'A lake effect snow warning',
    ]);
  });

  it('turns at the school’s own midnights and at the alert’s hour, never a second off', () => {
    const turns = [
      // Monday evening, to the last second of Monday.
      ['2027-01-12T01:00:00Z', `A winter advisory starts at 10${NBSP}AM on Tuesday. ${WHY}`],
      ['2027-01-12T05:59:59Z', `A winter advisory starts at 10${NBSP}AM on Tuesday. ${WHY}`],
      // Tuesday, from its midnight to the last second before the hour.
      ['2027-01-12T06:00:00Z', `A winter advisory starts at 10${NBSP}AM. ${WHY}`],
      ['2027-01-12T15:59:59Z', `A winter advisory starts at 10${NBSP}AM. ${WHY}`],
      // From the hour on, to the end of the day.
      ['2027-01-12T16:00:00Z', `A winter advisory started at 10${NBSP}AM. ${WHY}`],
      ['2027-01-13T05:59:59Z', `A winter advisory started at 10${NBSP}AM. ${WHY}`],
      // The day after.
      ['2027-01-13T06:00:00Z', `A winter advisory started at 10${NBSP}AM on Tuesday. ${WHY}`],
    ] as const;
    for (const [now, words] of turns) expect([now, said(now)]).toEqual([now, words]);
    // No clock to read it by: the time alone.
    expect(said(null)).toBe(`A winter advisory starts at 10${NBSP}AM. ${WHY}`);
    // Never a word a page read later would have wrong.
    for (const [now] of turns) expect(said(now)).not.toMatch(/\b(?:today|tomorrow|yesterday)\b/iu);
  });

  it('says noon and half hours, and the school’s zone where the reader’s clock differs', () => {
    const monday = '2027-01-12T01:00:00Z';
    const at = (instant: string): string => said(monday, new Date(instant)).split('.')[0] ?? '';
    expect(at('2027-01-12T15:00:00Z')).toBe(`A winter advisory starts at 9${NBSP}AM on Tuesday`);
    expect(at('2027-01-12T16:30:00Z')).toBe(
      `A winter advisory starts at 10:30${NBSP}AM on Tuesday`,
    );
    expect(at('2027-01-12T18:00:00Z')).toBe('A winter advisory starts at noon on Tuesday');
    // 11 PM is Wednesday already for a reader in New York: the school's day and clock are named.
    const away = { school: LATE_ZONE, viewer: 'America/New_York' };
    expect(said(monday, new Date('2027-01-13T05:00:00Z'), away).split('.')[0]).toBe(
      `A winter advisory starts at 11${NBSP}PM${NBSP}CT on Tuesday`,
    );
    // Past midnight in New York, still Monday at the school.
    expect(said('2027-01-12T05:30:00Z', TEN, away).split('.')[0]).toBe(
      `A winter advisory starts at 10${NBSP}AM${NBSP}CT on Tuesday`,
    );
    // The Monday after the clocks go back, and after they go forward, told the Saturday before.
    for (const instant of ['2026-11-02T16:00:00Z', '2027-03-15T15:00:00Z']) {
      const before = new Date(Date.parse(instant) - 40 * 3_600_000).toISOString();
      expect(said(before, new Date(instant)).split('.')[0]).toBe(
        `A winter advisory starts at 10${NBSP}AM on Monday`,
      );
    }
  });

  it('says that school is out by then of a start from 4 PM on, on the school’s clock', () => {
    const OUT = 'Most schools are out by then, so it does not raise this chance.';
    const why = (instant: string, zones = here): string =>
      headline.late('advisory', new Date(instant), null, zones).split('. ').slice(1).join('. ');
    expect(why('2027-01-12T15:00:00Z')).toBe(WHY); // 9 AM
    expect(why('2027-01-12T21:59:00Z')).toBe(WHY); // 3:59 PM
    expect(why('2027-01-12T22:00:00Z')).toBe(OUT); // 4 PM
    expect(why('2027-01-13T03:00:00Z')).toBe(OUT); // 9 PM
    expect(why('2027-01-13T05:59:00Z')).toBe(OUT); // 11:59 PM
    // 4:30 PM for a reader in New York is 3:30 PM at the school; a school in Los Angeles is not
    // out at 4 PM in Kansas City.
    const away = { school: LATE_ZONE, viewer: 'America/New_York' };
    expect(why('2027-01-12T21:30:00Z', away)).toBe(WHY);
    const west = { school: 'America/Los_Angeles', viewer: LATE_ZONE };
    expect(why('2027-01-12T22:00:00Z', west)).toBe(WHY);
    expect(why('2027-01-13T00:00:00Z', west)).toBe(OUT);
    // Whole, the evening before.
    expect(said('2027-01-12T01:00:00Z', new Date('2027-01-13T03:00:00Z'))).toBe(
      `A winter advisory starts at 9${NBSP}PM on Tuesday. ${OUT}`,
    );
  });

  it('gives a raise to the forecast, not to the alert', () => {
    expect(headline.late('blizzard_warning', TEN, null, here, true)).toBe(
      `A blizzard warning starts at 10${NBSP}AM. ${WHY} The snow or ice in the forecast does raise it.`,
    );
  });
});

describe('the plain why reads at grade 6', () => {
  const panel = [...new Set([...AFTERS.flatMap(forms), ...lineForms()])];
  const all = [...new Set([...panel, ...baseForms()])];

  it('never again says the words nobody could read, in any panel text', () => {
    const every = [...all, ...buildForms(), ...buildLabels()];
    for (const old of [
      /normal range/u,
      /\b0 inches of ice/u,
      /\b1 degrees/u,
      /can take it here/u,
      /cannot lower it more/u,
    ]) {
      expect([old, [...new Set(every.filter((text) => old.test(text)))]]).toEqual([old, []]);
    }
  });

  it('fills thousands of forms', () => {
    expect(all.length).toBeGreaterThan(3000);
  });

  it('keeps every panel string at grade 6 or under, 15 words a sentence, no banned word', () => {
    let highest = -99;
    const failing: string[] = [];
    for (const text of all) {
      const { grade, longest } = measure(text, READ_AS_ONE);
      if (grade !== null) highest = Math.max(highest, grade);
      if ((grade !== null && grade > 6) || longest > 15 || bannedIn(text).length > 0) {
        failing.push(`${String(grade)} ${String(longest)} ${bannedIn(text).join(',')} | ${text}`);
      }
    }
    expect(failing).toEqual([]);
    expect(highest).toBeLessThanOrEqual(6);
  }, 60_000);

  it('follows the house style in every form', () => {
    const failing = all.flatMap((text) => rules(text).map((problem) => `${problem} | ${text}`));
    expect([...new Set(failing)]).toEqual([]);
  }, 60_000);

  it('never says again what readers stumbled on, in any built panel text', () => {
    const retired =
      /on each one|starts here|no change from how often|its part of the country|this school['’]s county|starts no lower|those are days[^.]*right after a winter day/iu;
    const said = new Set([...panel, ...buildForms(), ...buildLabels()]);
    expect([...said].filter((text) => retired.test(text))).toEqual([]);
  });

  it('says how many days had no school true to the published percent, at the ends too', () => {
    expect(plain.shareStart(1)).toBe('Fewer than 1 in 20');
    expect(plain.shareStart(99)).toBe('More than 19 in 20');
    expect(plain.shareStart(50)).toBe('Half');
    expect(plain.shareStart(62)).toBe('More than 3 in 5');
    expect(row.ordShare(25, true)).toBe('1 in 4 of them had no school.');
  });

  it('says the share of a state’s list inside its sentence, the same at every percent', () => {
    for (const again of [false, true]) {
      const said = (p: number): string => row.ordRecordShare(p, again);
      const off = again ? 'School was off again on' : 'School was off on';
      expect([1, 25, 32, 50, 66, 99].map(said)).toEqual([
        `${off} fewer than 1 in 20 of them.`,
        `${off} 1 in 4 of them.`,
        `${off} more than 3 in 10 of them.`,
        `${off} half of them.`,
        `${off} more than 3 in 5 of them.`,
        `${off} more than 19 in 20 of them.`,
      ]);
      for (let p = 1; p <= 99; p += 1) {
        const share = plain.shareStart(p);
        expect(said(p)).toBe(`${off} ${share.charAt(0).toLowerCase()}${share.slice(1)} of them.`);
      }
    }
  });

  it('says the day after a day off and Missouri’s alert days at first reading, at every percent', () => {
    const failing: string[] = [];
    for (let p = 1; p <= 99; p += 1) {
      const day = AFTERS[p % AFTERS.length] ?? AFTERS[0];
      const again = row.ordRecordShare(p, true);
      const off = row.ordRecordShare(p, false);
      const texts = [false, true].flatMap((late) => [
        `${row.ordRecord('MO', late)} ${again}`,
        `${row.ordRecord('MO', late)} ${again} ${row.ordLent('MO')}`,
      ]);
      for (const was of [null, 'Wednesday']) {
        for (const named of FLOOR_NAMES) {
          for (const borrowed of [false, true]) {
            texts.push(headline.afterFloor(day, 'MO', named, p, borrowed, was));
          }
        }
        for (const alert of ['ice_storm_warning', 'blizzard_warning'] as const) {
          for (const after of [false, true]) {
            texts.push(headline.floorRecord(day, 'MO', alert, after, p, was));
          }
        }
      }
      for (const named of FLOOR_NAMES) {
        texts.push(`${row.ordRecord('MO')} ${again} ${row.ordAfterFloor(named)}`);
      }
      for (const after of [false, true]) {
        for (const named of ['advisory', 'cold', 'winter_storm_warning'] as const) {
          texts.push(`${row.ordRecordAlert('MO', named, after)} ${off}`);
        }
        for (const alert of ['ice_storm_warning', 'blizzard_warning'] as const) {
          texts.push(
            `${row.ordRecordAlert('MO', 'advisory', after)} ${off} ${row.ordFloor(alert)}`,
          );
        }
      }
      for (const text of texts) {
        const { grade, longest } = measure(text, READ_AS_ONE);
        if (grade === null || grade > 6 || longest > 15 || bannedIn(text).length > 0) {
          failing.push(`${String(p)} ${String(grade)} ${String(longest)} | ${text}`);
        }
      }
    }
    expect(failing).toEqual([]);
  });

  it('says a lowest start after the number it is of, "at least that high"', () => {
    // The day after a day off, with an alert out: the number is of the days with no alert.
    expect(headline.afterFloor(AFTERS[0], 'MO', 'advisory', 32, true)).toBe(
      'School was closed or remote for winter weather the day before. A winter advisory is out. In Missouri, more than 3 in 10 districts have no school the next day too. The chance starts at least that high. We use Missouri’s number here.',
    );
    expect(row.ordAfterFloor('ice_storm_warning')).toBe(
      'With an ice storm warning, the chance starts at least that high.',
    );
    // An ice storm or blizzard warning day: the number is of winter advisory days.
    expect(headline.floorRecord(AFTERS[0], 'MO', 'ice_storm_warning', false, 39)).toBe(
      'An ice storm warning is out. We look at winter advisory days. In Missouri, more than 1 in 3 districts have no school on them. The chance starts at least that high.',
    );
    // This day's alert is another, so those days are never "like this".
    expect(headline.floorRecord(AFTERS[0], 'MO', 'ice_storm_warning', true, 66)).toBe(
      'School was off the day before. An ice storm warning is out. We look at winter advisory days right after a day off. In Missouri, more than 3 in 5 districts have no school on them. The chance starts at least that high.',
    );
    expect(row.ordFloor('blizzard_warning')).toBe(
      'With a blizzard warning, the chance starts at least that high.',
    );
  });
});

describe('a storm over the days off', () => {
  // The counts the forecast starts at, from its own settings: the words are true to them.
  const config = readFileSync(PREDICT_CONFIG, 'utf8');
  const block = config.slice(config.indexOf('\n  days_off:\n'));
  const share = (kind: string): number => {
    const found = new RegExp(`\\n {6}${kind}: \\{closed: (\\d+), days: (\\d+)\\}`, 'u').exec(block);
    return Math.round((100 * Number(found?.[1])) / Number(found?.[2]));
  };

  it('says what was out, never as out now, and how often Missouri had no school after it', () => {
    expect([share('advisory'), share('warning')]).toEqual([21, 42]);
    expect(headline.daysOff('MO', 'advisory', share('advisory'))).toBe(
      'A winter advisory was out over the days off. In Missouri, more than 1 in 5 districts have no school the first day back.',
    );
    expect(headline.daysOff('MO', 'winter_storm_warning', share('warning'))).toBe(
      'A winter storm warning was out over the days off. In Missouri, more than 2 in 5 districts have no school the first day back.',
    );
    expect(headline.daysOff('MO', 'ice_storm_warning', share('warning'))).toBe(
      'An ice storm warning was out over the days off. In Missouri, more than 2 in 5 districts have no school the first day back.',
    );
  });

  it('says whose days they are in the start row, any of the three storm warnings as one', () => {
    expect(`${row.ordDaysOff('MO', 'advisory')} ${row.ordShare(21, false)}`).toBe(
      'This chance comes from Missouri’s list of school days lost to weather. Those are first days back after a winter advisory. They had no winter alert. More than 1 in 5 of those days had no school.',
    );
    expect(row.ordDaysOff('MO', 'blizzard_warning')).toBe(
      row.ordDaysOff('MO', 'ice_storm_warning'),
    );
    expect(row.ordDaysOff('MO', 'blizzard_warning')).toContain(
      'first days back after a winter storm, ice storm or blizzard warning.',
    );
  });

  it('is told of on the page How Snowlight guesses only while the forecast uses it', async () => {
    // The tests read the page as it is with the switch off; a build says where the switch is.
    expect(JSON.stringify(howCopy)).not.toContain('over the days off');
    vi.stubGlobal('__DAYS_OFF__', true);
    vi.resetModules();
    const { howCopy: told } = await import('../copy-how');
    vi.unstubAllGlobals();
    const quiet = (page: typeof howCopy): readonly string[] =>
      page.sections
        .filter((section) => section.heading === 'Days with no storm alert')
        .flatMap((section) => section.blocks)
        .flatMap((block) => ('p' in block ? [block.p] : []));
    const plain = quiet(howCopy);
    const after =
      plain.findIndex((text) => text.startsWith('The next school day after school was off')) + 1;
    expect(quiet(told)).toEqual([
      ...plain.slice(0, after),
      daysOffCopy.line,
      ...plain.slice(after),
    ]);
    const { grade, longest } = measure(daysOffCopy.line, []);
    expect([grade === null || grade <= 8.5, longest <= 20]).toEqual([true, true]);
    expect(problems(daysOffCopy.line, 'src/copy-how.ts')).toEqual([]);
    expect(unnamedDenials(daysOffCopy.line)).toEqual([]);
    expect(unscopedOrders(daysOffCopy.line)).toEqual([]);
  });
});

describe('the page How Snowlight guesses', () => {
  const paragraphs = [
    ...howCopy.blocks,
    ...howCopy.sections.flatMap((section) => section.blocks),
  ].flatMap((block) => ('p' in block ? [block.p] : []));

  it('reads at grade 8 or under a paragraph, 20 words a sentence, in the house style', () => {
    for (const text of paragraphs) {
      const { grade, longest } = measure(text, []);
      expect([text, grade === null || grade <= 8.5, longest <= 20]).toEqual([text, true, true]);
      expect([text, problems(text, 'src/copy-how.ts')]).toEqual([text, []]);
    }
  });

  it('says by when an alert has to start, as a panel that names a late one leaves it out', () => {
    const alerts = howCopy.sections.find((section) => section.heading === 'Which alerts count');
    const said = (alerts?.blocks ?? []).flatMap((block) => ('p' in block ? [block.p] : []));
    expect(said).toContain(
      'An alert has to start before 9 AM on the school day. One that starts later does not count for that day, as most schools have decided by then.',
    );
  });

  it('says where a cold warning day starts, what each number rests on and what nobody knows', () => {
    const cold = howCopy.sections.find((section) => section.heading === 'Cold warning days');
    const said = (cold?.blocks ?? []).flatMap((block) => ('p' in block ? [block.p] : []));
    // pipeline/tests/predict/test_why_steps.py holds the numbers to config/predict.yaml.
    expect(said[0]).toBe(
      'On a cold warning day, the start follows how often such days come. Where they are rare, the first day of a cold spell starts at 80%. Rare means up to 8 school days in 10 winters. Where they come on 2 or more school days a winter, it starts at 9%.',
    );
    // Whose schools the 80% was counted on, and how far off it could be: a ruling, not a proof.
    expect(said[1]).toContain(
      'We looked at what schools did in Illinois, Ohio and Missouri. On the first day of a cold spell, about 8 in 10 schools closed or went remote.',
    );
    expect(said[1]).toContain('So the true number could be from 65% to 90%.');
    expect(said[2]).toContain('The 9% comes from school calendars in North Dakota.');
    expect(said[3]).toContain('In between, we don’t know yet how often schools close.');
    const page = paragraphs.join(' ');
    // Never the share of the three states as another place's own, and never a proof.
    expect(page).not.toMatch(/like yours|proves?|proof|we are sure/iu);
    // What was true of every alert day before is said of the storm days alone.
    expect(page).not.toContain('The start for a cold warning day still comes from them.');
    expect(page).toContain('Cold warning days are different.');
    expect(page).not.toContain('On alert days, cold counts a little.');
  });

  it('says the two starts raised this winter, from what and to what, and why (Dec 22, 2026)', () => {
    const storm = howCopy.sections.find((section) => section.heading === 'Days with a storm alert');
    const said = (storm?.blocks ?? []).flatMap((block) => ('p' in block ? [block.p] : []));
    // What we did, never what a start is today: live storms can move the starts afterwards, and
    // pipeline/tests/predict/test_why_steps.py holds the new ones to config/predict.yaml.
    expect(said).toContain(
      'This winter we raised two of the storm starts. The one for a winter advisory day went from 10% to 25%. The one for a storm warning day went from 45% to 57%.',
    );
    expect(said).toContain(
      'We did this because Missouri sent us its list of school days lost to weather. It covers all school days, not only storm mornings. On both kinds of day, schools there were off far more often than our old starts said.',
    );
    // The low case is said beside the raise, not left out.
    expect(said).toContain(
      'Ohio’s list backs both changes. Rhode Island’s list backs only the one for storm warning days. Only about 12% of its winter advisory days had no school.',
    );
    const page = paragraphs.join(' ');
    expect(page).not.toContain('We set these starts from past school closing lists.');
    expect(page).toContain('This winter’s storms can still move these starts.');
  });

  it('says what still works from the starts before the raise: the no-alert limit and the test step', () => {
    const page = paragraphs.join(' ');
    expect(page).toContain(
      'For that limit, we leave out any state’s own list and the district’s habit. We also use the starts from before we raised them this winter.',
    );
    expect(page).toContain(
      'The step still works from the starts we had before this winter’s changes.',
    );
  });

  it('tells a district’s habit in a few plain sentences, with no verdict and no promise', () => {
    const habit = howCopy.sections.find((section) => section.heading === 'A district’s habit');
    const said = (habit?.blocks ?? []).flatMap((block) => ('p' in block ? [block.p] : []));
    expect(said).toEqual([
      'We look at each past storm and how a district did next to districts nearby. One that closes more easily can start higher. One that closes less easily can start lower, but not on the day right after a day with no school. The more storms we know, the more it counts. Days with school at home count as no school. Private schools have no district, so this does not move their chance.',
    ]);
    for (const sentence of (said.join(' ').match(/[^.]+\./gu) ?? []).map((x) => x.trim())) {
      const { grade, longest } = measure(sentence, []);
      expect([sentence, grade === null || grade <= 8, longest <= 20]).toEqual([
        sentence,
        true,
        true,
      ]);
    }
    const page = JSON.stringify(howCopy);
    // The box that told a verdict is gone, and so are its limits and its words.
    expect(page).not.toMatch(/tends to|close easily|hold out|by luck|from luck|a bit fewer/u);
    // Nothing of a school we do not know enough of: not that it is missing, nor which states are.
    expect(page).not.toMatch(
      /do(?:es)? not have (?:your|its|a) (?:state|school)|not enough storms/u,
    );
    expect(page).not.toMatch(/delayed start|close early|like most|about like/iu);
    expect(page).not.toContain('more days off');
  });

  it('says Missouri’s calendar days as lead ruling LR-2 words them, and never that it shows open days', () => {
    const page = paragraphs.join(' ');
    expect(paragraphs).toContain(
      'For schools in Missouri, the state sends us each school day lost to weather. A school day with an alert that is not on that list counts as open. We count a day when a winter alert was out by 9 at night. A make-up day counts as a day with school. A winter advisory day right after a day off is left out.',
    );
    expect(page).toContain('school at home');
    expect(page).not.toMatch(/shows? (the )?(days|open)|stayed open/u);
    for (const paragraph of paragraphs) {
      for (const sentence of (paragraph.match(/[^.]+\./gu) ?? []).map((x) => x.trim())) {
        const { grade } = measure(sentence, []);
        if (paragraph.includes('Missouri')) {
          expect([sentence, grade === null || grade <= 6]).toEqual([sentence, true]);
        }
      }
    }
  });

  it('says a record of the day after lent to another state is lent, in the base too', () => {
    for (const p of [12, 32, 33, 50, 75]) {
      const base = { kind: 'state_record', points: p, state: 'MO', live: false } as const;
      const lent = chanceFormat.baseReason({ ...base, borrowed: true }, 'Riverside');
      expect(lent.endsWith(row.ordLent('MO'))).toBe(true);
      const own = chanceFormat.baseReason({ ...base, borrowed: false }, 'Riverside');
      expect(own).not.toContain(row.ordLent('MO'));
    }
  });

  it('says an alert day right after a winter closing starts no lower than the day after’s number', () => {
    for (const p of [12, 32, 33, 50, 75]) {
      const base = { kind: 'state_record', points: p, state: 'MO', live: false } as const;
      for (const borrowed of [false, true]) {
        const floor = chanceFormat.baseReason(
          { ...base, weather: 'cold', floor: 'day_after', borrowed },
          'Riverside',
        );
        expect(floor.startsWith('It starts no lower than if no alert were out. In Missouri,')).toBe(
          true,
        );
        expect(floor.endsWith(row.ordLent('MO'))).toBe(borrowed);
      }
    }
    const page = paragraphs.join(' ');
    expect(page).not.toContain('can start higher than an advisory day');
    expect(page).not.toContain('starts no lower');
    expect(page).toContain(
      'We use it when school was off under a winter alert. If the next day has no alert, it starts at that number. If it has an alert, it starts at least that high.',
    );
  });

  it('says which of Missouri’s alert days the forecast changes, true before and after a switch', () => {
    const storm = howCopy.sections.find((section) => section.heading === 'Days with a storm alert');
    const said = (storm?.blocks ?? []).flatMap((block) => ('p' in block ? [block.p] : []));
    // "Winter storm", never "storm": the page counts an ice storm warning as a storm warning, and
    // the forecast does change those days there (pipeline predict/serve.py ADJUSTED_RECORD,
    // FLOORED_RECORD). It says of no other day of the list that the forecast never moves it: the
    // test step can.
    expect(said).toContain(
      'Missouri is different. Its own list sets the start for each day with a winter advisory there. It does the same for a winter storm warning or a cold warning. How often storms come does not change these. A district’s habit does, but not on a cold warning day. On a day with an advisory there, the forecast can still change the chance.',
    );
    // The two states with starts of their own (pipeline config own_part.state_level): how often
    // the alerts come moves none of them.
    expect(said).toContain(
      'Ohio and North Dakota start some days from their own lists too. In Ohio, days with a winter advisory start higher. In North Dakota, days with a winter advisory or a storm warning start lower. How often storms come does not change these.',
    );
    // So the first sentence of the section does not speak for every state.
    expect(said[0]).toContain(
      'In most states, every district starts at the same chance for the same kind of day.',
    );
  });

  it('never says again what readers stumbled on', () => {
    const page = paragraphs.join(' ');
    const retired =
      /fixed for that|the other two|start no lower|Past a lot of snow|more adds less|normal range|a state fails it|with no school than them|as it would be without|the only height that counts/iu;
    expect(page).not.toMatch(retired);
    for (const sentence of [
      'Most of those lists were kept on storm mornings, so they made days off look too common. We fixed that.',
      'When a lot of snow is coming, each extra inch adds less and less. The same forecast never lifts a winter advisory day above a storm warning day.',
      'We also check that the alert-day chances of the whole country are not too high. If the National Weather Service forecast pushes them too high, we leave it out where it adds the most.',
      'We do not count the day of the week. We count wind only in how cold it feels. We count how high a school is only when an alert is for high places.',
    ]) {
      expect(page).toContain(sentence);
    }
  });

  it('says where Missouri’s number for the next day is used, as the forecast’s switch is', async () => {
    // The tests read the page with the number used in Missouri only; a build says where the switch is.
    const page = paragraphs.join(' ');
    expect(page).toContain(
      `It starts lower than a day with a winter advisory there. ${nextDayCopy.off}`,
    );
    expect(nextDayCopy.off).toContain('We use that number only in Missouri.');
    for (const elsewhere of [nextDayCopy.off, nextDayCopy.alert_days]) {
      expect(elsewhere).toContain(
        'In other states, the next day with no alert starts low, like other days with no alert.',
      );
    }
    expect(page).not.toContain('in every state');
    const next =
      'The next school day after school was off for a storm is different. Missouri sent us its list of school days lost to weather in five past school years. From that list, we know how often schools stayed closed the next school day. ';
    const lowest = 'It starts lower than a day with a winter advisory there. ';
    const start = `${next}${lowest}`;
    for (const [to, said] of [
      // The day follows its forecast high, in every state. A freezing one starts higher than some
      // days with an advisory, so the page does not say it starts lower.
      [
        'by_high',
        'They stayed closed more often when it stayed cold. So the chance follows the next day’s forecast high. It is highest at 32 degrees or less, and lowest at 45 degrees or more. Kentucky’s own school calendars show much the same on cold days. So a day like this starts at the same chance there. In most other states, fewer schools stay closed a second day, so the chance starts lower there. We use this when school was off under a winter alert and the next day has none. If the next day has an alert, it starts at least as high as it would with no alert. In every state, it also starts at about 1 in 3 or higher. If we have no forecast high for that day, the chance starts at a set number.',
      ],
      // The page as it was before the switch.
      [
        'on',
        'We use that number in every state. We use it when school was off under a winter alert. If the next day has no alert, it starts at that number. If it has an alert, it starts at least that high.',
      ],
      // Other states take it only on a day with an alert.
      [
        'alert_days',
        'We use that number when school was off under a winter alert. If the next day has an alert, it starts at least that high, in every state. If it has no alert, it starts at that number only in Missouri. In other states, the next day with no alert starts low, like other days with no alert.',
      ],
    ] as const) {
      vi.stubGlobal('__DAY_AFTER_LENT__', to);
      vi.resetModules();
      const { howCopy: told } = await import('../copy-how');
      vi.unstubAllGlobals();
      // One paragraph differs.
      expect(JSON.stringify(told)).toBe(
        JSON.stringify(howCopy).replace(
          to === 'by_high' ? `${lowest}${nextDayCopy.off}` : nextDayCopy.off,
          nextDayCopy[to],
        ),
      );
      const found = told.sections
        .flatMap((section) => section.blocks)
        .flatMap((block) => ('p' in block ? [block.p] : []))
        .filter((text) => text.includes(nextDayCopy[to]));
      expect(found).toEqual([`${to === 'by_high' ? next : start}${said}`]);
      for (const text of found) {
        const { grade, longest } = measure(text, []);
        expect([grade === null || grade <= 8.5, longest <= 20]).toEqual([true, true]);
        expect(problems(text, 'src/copy-how.ts')).toEqual([]);
      }
    }
  });
});

describe('what the How page says of each setting January’s judging allows (copy-how.ts byHigh)', () => {
  const COLD = 'They stayed closed more often when it stayed cold.';
  const ENDS = 'It is highest at 32 degrees or less, and lowest at 45 degrees or more.';
  const FOLLOWS = `${COLD} So the chance follows the next day’s forecast high. ${ENDS}`;
  const MOST = `${COLD} So in most states, the chance follows the next day’s forecast high. ${ENDS}`;
  const KENTUCKY = 'Kentucky’s own school calendars show much the same on cold days.';
  const SAME = 'So a day like this starts at the same chance there.';
  const FEWER =
    'In most other states, fewer schools stay closed a second day, so the chance starts';
  const EASED = (where: string): string =>
    `This winter, fewer schools in ${where} stayed closed a second day. So the chance starts lower there than Missouri’s list says.`;
  const FLAT = (are: string): string =>
    `In most of them, fewer schools stay closed a second day, so the chance starts lower than Missouri’s list says. ${are} different. This winter, one number for every day was closer there. So a day with no alert starts at about 1 in 3 there, warm or cold.`;
  const LISTS =
    'West Virginia’s and New Mexico’s school lists show much the same as Missouri’s. So a day like this starts at the chance those lists give.';
  const USE = 'We use this when school was off under a winter alert and the next day has none.';
  const HELD =
    'If the next day has an alert, it starts at least as high as it would with no alert. In every state, it also starts at about 1 in 3 or higher.';
  const UNREAD = 'If we have no forecast high for that day, the chance starts at a set number.';
  const all = ['KY', 'WV', 'NM'] as const;
  const cases = [
    [['KY'], 1.75, 0, `${FOLLOWS} ${KENTUCKY} ${SAME} ${FEWER} lower there.`],
    [['KY'], 0.9, 0, `${FOLLOWS} ${KENTUCKY} ${SAME} ${FEWER} lower there.`],
    [['KY'], 3, 0, `${FOLLOWS} ${KENTUCKY} ${SAME} ${FEWER} lower there.`],
    [[], 1.75, 0, `${FOLLOWS} ${FEWER} lower there.`],
    [
      all,
      1.75,
      0,
      `${FOLLOWS} ${KENTUCKY} So do West Virginia’s and New Mexico’s school lists. ${SAME} ${FEWER} lower there.`,
    ],
    [
      ['WV'],
      1.75,
      0,
      `${FOLLOWS} West Virginia’s school lists show much the same. ${SAME} ${FEWER} lower there.`,
    ],
    [['KY'], 1.75, 0.9, `${FOLLOWS} ${EASED('Missouri and Kentucky')} ${FEWER} even lower there.`],
    [[], 1.75, 0.9, `${FOLLOWS} ${EASED('Missouri')} ${FEWER} even lower there.`],
    [
      ['KY'],
      0.9,
      0.9,
      `${FOLLOWS} ${EASED('Missouri and Kentucky')} It starts just as low in all other states.`,
    ],
    [
      all,
      0.9,
      0.9,
      `${FOLLOWS} ${EASED('Missouri and Kentucky')} It starts just as low in most other states. ${LISTS}`,
    ],
    [
      all,
      1.75,
      0.9,
      `${FOLLOWS} ${EASED('Missouri and Kentucky')} ${FEWER} even lower there. ${LISTS}`,
    ],
    [['KY'], 1.75, 'flat', `${MOST} ${FLAT('Missouri and Kentucky are')}`],
    [[], 1.75, 'flat', `${MOST} ${FLAT('Missouri is')}`],
    [
      all,
      0.9,
      'flat',
      `${MOST} ${FLAT('Missouri and Kentucky are').replace(' Missouri and', ` ${LISTS} Missouri and`)}`,
    ],
  ] as const;

  it('names the states that start higher, lower or at one number, and no other', () => {
    for (const [full, lower, moKy, states] of cases) {
      const said = byHigh({ full, lower, moKy, held: true });
      expect(said).toBe(`${states} ${USE} ${HELD} ${UNREAD}`);
      const { grade, longest } = measure(said, []);
      expect([said, grade === null || grade <= 8.5, longest <= 20]).toEqual([said, true, true]);
      // The house style knows the names Missouri and Rhode Island: only a name may keep its capital.
      const named = said
        .replace(/West Virginia|New Mexico/gu, 'Rhode Island')
        .replaceAll('Kentucky', 'Missouri');
      expect(problems(named, 'src/copy-how.ts')).toEqual([]);
    }
  });

  it('says which day an alert holds up while other states take no floor (day_after_lent: "off")', () => {
    for (const [moKy, where] of [
      [0, 'Missouri'],
      [0.9, 'Missouri'],
      ['flat', 'Missouri and Kentucky'],
    ] as const) {
      const said = byHigh({ full: ['KY'], lower: 1.75, moKy, held: false });
      expect(said).not.toContain('In every state');
      expect(said).toContain(
        `In ${where}, a next day with an alert starts at least as high as with none. It also starts at about 1 in 3 or higher there. In other states, the alert alone sets where that day starts. ${UNREAD}`,
      );
      expect(measure(said, []).longest).toBeLessThanOrEqual(20);
    }
  });

  it('is on the page as the build says it', async () => {
    const set = { full: ['KY'], lower: 1.75, moKy: 'flat', held: true } as const;
    vi.stubGlobal('__DAY_AFTER_LENT__', 'by_high');
    vi.stubGlobal('__DAY_AFTER_HIGH__', set);
    vi.resetModules();
    const { howCopy: told } = await import('../copy-how');
    vi.unstubAllGlobals();
    expect(JSON.stringify(told)).toContain(byHigh(set));
    expect(JSON.stringify(told)).not.toContain('Kentucky’s own school calendars');
  });
});

describe('the copy guard of the test step (P-B4, DECISIONS2 S4)', () => {
  it('finds each sentence the test step would have made false', () => {
    // The words before stage 2, each of which a second forecast makes false.
    for (const old of [
      'At 9 PM the evening before, we look at the forecast. Before that, the chance does not use it.',
      'The forecast does not change blizzard, cold, hurricane or tropical storm warning days.',
      'We do not count the hour by hour snow in the night chart. We count the forecast at 9 PM.',
      'The forecast shows at least 6 inches of snow by 10 AM. This forecast has about that much, so snow does not change it.',
      'That is as low as a forecast can take it here.',
      'The chance cannot go lower here, so the ice and cold do not change it.',
      'The snow cannot lower it more than this here.',
      'No change from how often storm warnings come here, or from the snow.',
      'No change from the snow, which is about usual.',
      // Today's quiet line with no forecast named.
      'How often storm warnings come here does not change the chance. The snow does not change it.',
      'The forecast’s snow does not change the chance. The snow is about usual here.',
      'The forecast is not in this chance yet. We add it at 9 PM Thursday.',
    ]) {
      expect([old, unnamedDenials(old).length > 0]).toEqual([old, true]);
    }
  });

  it('passes every panel row, every build-up sentence and every How page section', () => {
    const sections = [
      howCopy.blocks.flatMap((block) => ('p' in block ? [block.p] : [])).join(' '),
      ...howCopy.sections.map((section) =>
        section.blocks.flatMap((block) => ('p' in block ? [block.p] : [])).join(' '),
      ),
    ];
    const failing = [
      ...new Set([...AFTERS.flatMap(forms), ...baseForms(), ...buildForms(), ...sections]),
    ].flatMap((block) => unnamedDenials(block).map((clause) => `${clause} | ${block}`));
    expect(failing).toEqual([]);
  });

  it('orders a no-alert day under an advisory day only before the test step', () => {
    // The no-alert cap is A's advisory chance; after a switch an advisory day shows the test
    // step's chance, which can be lower (DECISIONS2 answer 12).
    for (const old of [
      'It never goes above a winter advisory day’s chance with the same forecast.',
      'It is never more than on an advisory day with the same forecast.',
    ]) {
      expect([old, unscopedOrders(old)]).toEqual([old, [old]]);
    }
    // The advisory-to-warning order holds under the test step too. It is said of what the forecast
    // does: a district with no usual snow keeps its advisory chance whatever the forecast, and
    // that can stand over its storm warning day with little snow.
    const warning =
      'The same forecast never lifts a winter advisory day above a storm warning day.';
    expect(unscopedOrders(warning)).toEqual([]);
    const page = JSON.stringify(howCopy);
    expect(page).toContain(warning);
    expect(page).not.toContain('A winter advisory day never goes above');
    const sections = howCopy.sections.map((section) =>
      section.blocks.flatMap((block) => ('p' in block ? [block.p] : [])).join(' '),
    );
    const failing = [
      ...new Set([...AFTERS.flatMap(forms), ...baseForms(), ...buildForms(), ...sections]),
    ].flatMap((block) => unscopedOrders(block).map((sentence) => `${sentence} | ${block}`));
    expect(failing).toEqual([]);
    // A raise from the forecast, not the chance: a Missouri day after a winter closing starts
    // from the state's record, which can be higher than an advisory day's chance.
    expect(sections.join(' ')).toContain('Before the test step, a forecast raise never goes above');
  });

  it('says where the test step works, true before and after a switch (stage 3)', () => {
    const page = howCopy.sections
      .flatMap((section) => section.blocks)
      .flatMap((block) => ('p' in block ? [block.p] : []))
      .join(' ');
    for (const sentence of [
      'Where the test step would take a district over 6, it is left out there.',
      'The test step has the same check, one state at a time.',
      'If a state’s chances come out too high, we leave the step out there until a later check passes.',
      'It is used only in a state where it has learned from 3 or more of them.',
      'In the rest of the country, the chance has no test step.',
      'The step is on only after it did better than the chance without it, over the whole country this winter.',
    ]) {
      expect(page).toContain(sentence);
      expect([sentence, problems(sentence, 'src/copy-how.ts')]).toEqual([sentence, []]);
      expect(unnamedDenials(sentence)).toEqual([]);
      expect(unscopedOrders(sentence)).toEqual([]);
    }
    // Stage 2's words, false once a state can fail its own check while another serves.
    expect(page).not.toContain('If it fails, the step is left out until a check passes.');
    expect(page).not.toContain('on this winter’s school days');
  });

  it('gives the District of Columbia its article, as no state name takes one', () => {
    expect(trialSaid('District of Columbia', 0)).toContain(
      'No alert day in the District of Columbia has counted yet this winter.',
    );
    expect(trialSaid('District of Columbia', 3)).toContain(
      'This test looks at 3 alert days in the District of Columbia this winter.',
    );
    expect(trialSaid('Ohio', 1)).toContain('This test looks at 1 alert day in Ohio this winter.');
  });

  it('names the test step’s forecast apart from the weather service’s', () => {
    for (const days of [0, 1, 4]) {
      const now = new Date('2027-01-12T03:00:00Z');
      const said = plain.line({ kind: 'trial', points: 6, state: 'Ohio', days }, 'Danbury', now, {
        school: 'America/New_York',
        viewer: 'America/New_York',
      });
      expect(said).toContain('a NOAA forecast that blends many other forecasts');
      expect(said).not.toContain('National Weather Service');
      expect(unnamedDenials(said)).toEqual([]);
    }
  });
});
