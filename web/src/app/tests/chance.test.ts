import { describe, expect, it } from 'vitest';

import { chanceCopy, chanceFormat } from '../../copy-chance';
import type { Zones } from '../../copy-chance';
import type { ForecastDetail, WhyDetail } from '../../data/forecast-detail';
import type { Outlook } from '../../data/school-day';
import {
  MAX_BARS,
  MAX_NEIGHBOR_MOMENTS,
  NARROWEST_PLOT_PX,
  TIME_LABEL_PX,
  UNDER_WAY_AT,
  WIDER_PLOTS_PX,
  ZONE_LABEL_PX,
  atLocalHour,
  atLocalTime,
  chanceView,
  chartScale,
  chartTimes,
  chartView,
  headlineDay,
  hoursPerBar,
  neighborPosts,
  shortDistrictName,
  standings,
  toldApart,
  whyView,
} from '../chance';
import { Reason } from '../../types/generated';
import type { ClosingsFile, LocalDate, StandingFile, Status } from '../../types/generated';
import type { ChanceInput, DistrictNaming, Names, WhyView } from '../chance';
import {
  A_CLOSINGS,
  A_DETAIL,
  A_NOW,
  A_OUTLOOK,
  A_RECORD,
  A_WHY,
  B_DETAIL,
  B_NOW,
  B_OUTLOOK,
  CLOSED_TODAY,
  NAMES,
  NAME_OF,
  STAMP,
  ZONE,
  nightOutlook,
} from './chance-fixtures';

const NBSP = '\u00a0';
const MINUS = '\u2212';
const at = (iso: string): Date => new Date(iso);
/** The districts next door on the timeline, from the live file. */
const postsOf = (
  closings: ClosingsFile | null,
  day: string,
  neighbors: readonly number[],
  names: Names | null,
  now: Date,
) => neighborPosts(standings(closings, day, neighbors, names, now), neighbors);
/** The school's clock, read where the school is. */
const HERE: Zones = { school: ZONE, viewer: ZONE };

function nightBefore(overrides: Partial<ChanceInput> = {}): ChanceInput {
  return {
    outlook: A_OUTLOOK,
    decided: { today: false, tomorrow: false },
    status: [],
    district: 'Shawnee Mission',
    state: 'KS',
    closings: A_CLOSINGS,
    names: NAMES,
    now: A_NOW,
    timeZone: ZONE,
    ...overrides,
  };
}

function nextMorning(overrides: Partial<ChanceInput> = {}): ChanceInput {
  return nightBefore({
    outlook: B_OUTLOOK,
    decided: { today: true, tomorrow: false },
    status: [CLOSED_TODAY],
    closings: null,
    now: B_NOW,
    ...overrides,
  });
}

/** A line of the sum as it reads: its points, then its sentence. */
function lines(why: WhyView | null): string[] {
  if (why === null) return [];
  return [...why.rows.map((row) => `${row.number} ${row.text}`)];
}

describe('the chance section, the night before', () => {
  const view = chanceView(nightBefore());

  it('leads with the chance, for the day it is for, and what moved it', () => {
    expect(view).toMatchObject({
      status: [],
      day: '2026-01-13',
      number: '64',
      meaning: 'Chance of no school Tuesday',
      moved: { direction: 'up', text: `Up from 41% at 5${NBSP}PM` },
      delay: '18% chance of a late start instead',
    });
    // The countdown in the school's own time zone, the weekday its own once half a day away.
    expect(view?.countdown(at('2026-01-13T11:30:00Z'), A_NOW)).toBe('in 8h 25m');
    expect(view?.countdown(at('2026-01-14T11:30:00Z'), A_NOW)).toBe('Wednesday, in 32h 25m');
    expect(view?.countdown(at('2026-01-13T11:30:00Z'), at('2026-01-13T11:30:00Z'))).toBeNull();
  });

  it('lists the districts next door that already canceled; the chart says when this one announces', () => {
    expect(
      view?.moments.map((moment) => [moment.time, moment.mark, moment.text, moment.at]),
    ).toEqual([
      [`8:41${NBSP}PM`, 'closed', 'Blue Valley canceled Tuesday', null],
      [`8:52${NBSP}PM`, 'closed', 'Olathe canceled Tuesday', null],
    ]);
    // On the chart, at its line, counting down; once it has come, its time alone.
    expect(view?.announces(A_NOW)).toBe(
      `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM, in${NBSP}8h${NBSP}25m`,
    );
    expect(view?.announces(at('2026-01-13T11:29:30Z'))).toBe(
      `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM, in${NBSP}1m`,
    );
    expect(view?.announces(at('2026-01-13T11:30:00Z'))).toBe(
      `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM`,
    );
  });

  it('adds up to the headline, naming what the chart and the timeline already say', () => {
    expect(lines(view?.why ?? null)).toEqual([
      '30% This chance comes from Shawnee Mission’s own past days like this. 3 in 10 of them had no school.',
      // "6 to 9 in" is the chart's answer; the record is said only here.
      '+16 The forecast has more snow than most storms. We looked at its last 5 days with 6 inches of snow or more. It closed on 4 of them. So the chance goes up.',
      // Who canceled, and when, is the timeline's.
      '+9 Districts next door closed. So the chance goes up.',
      // The hours are the chart's key.
      '+7 The heaviest snow falls just before the buses go out. So the chance goes up.',
      '+5 It will feel like 4 degrees below zero at the bus stop. So the chance goes up.',
      // The snow ends as the buses go out, whose hour is the chart's: no head start.
      `${MINUS}3 The snow ends as the buses go out. So the chance goes down.`,
    ]);
    expect(view?.why?.title).toBe('Why 64%');
  });

  it('says each fact once in the whole section', () => {
    const said = [
      ...(view?.moments.map((moment) => `${moment.time} ${moment.text}`) ?? []),
      ...(view?.chart?.key.map((row) => (row.mark === 'end' ? row.value + row.rest : row.text)) ??
        []),
      ...lines(view?.why ?? null),
    ].join(' | ');
    for (const fact of [
      `5:30${NBSP}AM`,
      `2 to 5${NBSP}AM`,
      `7${NBSP}AM`,
      '6 to 9',
      'Blue Valley',
      'Olathe',
    ]) {
      expect(said.split(fact).length - 1, fact).toBe(1);
    }
  });

  it('draws the snow on the ground to 9 inches, its marks, and the key to them', () => {
    const chart = view?.chart;
    expect(chart?.title).toBe(chanceCopy.snowTitle);
    // A scale to 9 inches in three steps; its one rule is the zero at the foot.
    expect(chart?.plot).toBe(120);
    expect(chart?.zero).toBe(0);
    expect(chart?.step).toBe(1);
    // The heaviest snow, 2 to 5 AM, is the 3, 4 and 5 AM bars' growth: those three are lit, and
    // the 2 AM bar, the snow on the ground as it starts, is not.
    expect(chart?.bars.map((bar) => bar.lit)).toEqual([
      ...Array<boolean>(6).fill(false),
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(chart?.bars[10]?.height).toBeCloseTo(100, 6);
    // Each bar exactly its value: a trace of snow is a sliver, no snow is no bar.
    expect(chart?.bars[2]?.height).toBeCloseTo(2.667, 3);
    expect(chart?.bars[0]?.height).toBe(0);
    // No time under the gray 2 AM bar or the first lit ones, which the key's "2 to 5 AM" would
    // seem to contradict; the 5 AM end would meet the bus hour's 7 AM on the narrowest plot.
    expect(chart?.times).toEqual([
      { at: 0, label: chanceCopy.now, end: false },
      { at: 2, label: `11${NBSP}PM`, end: false },
      { at: 10, label: `7${NBSP}AM`, end: true },
    ]);
    // From a 390 px phone's plot up, the 5 AM end has room, under the last lit bar.
    expect(chart?.wider).toEqual([
      {
        plot: WIDER_PLOTS_PX[0],
        times: [
          { at: 0, label: chanceCopy.now, end: false },
          { at: 2, label: `11${NBSP}PM`, end: false },
          { at: 8, label: `5${NBSP}AM`, end: false },
          { at: 10, label: `7${NBSP}AM`, end: true },
        ],
      },
    ]);
    // The announcement at 5:30 AM, halfway between the 5 and 6 AM bars.
    expect(chart?.announces).toBe(8.5);
    expect(chart?.range).toEqual({ bottom: 80, height: 40 });
    expect(chart?.endTop).toBe(120);
    expect(chart?.key).toEqual([
      { mark: 'heavy', text: `${chanceCopy.heaviest} 2 to 5${NBSP}AM` },
      {
        mark: 'announces',
        text: `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM`,
        at: at('2026-01-13T11:30:00Z'),
        // The room the words keep: as wide as any countdown makes them.
        widest: `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM, in${NBSP}99h${NBSP}59m`,
      },
      {
        mark: 'end',
        value: `6 to 9${NBSP}in`,
        rest: ` when buses run at 7${NBSP}AM`,
        glyph: 'range',
      },
    ]);
    expect(chart?.summary).toBe(
      `By 7${NBSP}AM, when the buses run, the forecast has 6 to 9 inches of snow on the ground.`,
    );
  });
});

describe('the chance section, the next morning', () => {
  const view = chanceView(nextMorning());

  it('says the decided status first, then the next day’s chance and what moved it', () => {
    expect(view).toMatchObject({
      status: [CLOSED_TODAY],
      day: '2026-01-14',
      number: '22',
      meaning: 'Chance of no school Wednesday',
      moved: { direction: 'down', text: 'Down from 30% last night' },
      delay: '31% chance of a late start instead',
    });
    expect(view?.moments.map((moment) => [moment.time, moment.mark, moment.text])).toEqual([
      [`6:00${NBSP}AM`, 'event', 'Snow stopped, 8 inches in all'],
    ]);
    // A day away: the chart's night is one night, so no weekday.
    expect(view?.announces(B_NOW)).toBe(
      `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM, in${NBSP}23h${NBSP}10m`,
    );
  });

  it('adds up from the day after a snow day, naming the cold and the snow stopping', () => {
    expect(lines(view?.why ?? null)).toEqual([
      '25% This chance comes from Shawnee Mission’s own past days like this. Those are days right after a day with no school for snow. 1 in 4 of them had no school.',
      // When it stopped is the timeline's; how cold, the chart's.
      `${MINUS}8 The snow has stopped. The plows get a full day. So the chance goes down.`,
      '+6 It will be cold at the bus stop Wednesday morning. So the chance goes up.',
      `${MINUS}5 The forecast has sun this afternoon. Sun helps melt the ice. So the chance goes down.`,
      '+4 Side streets stay icy after 8 inches of snow. So the chance goes up.',
    ]);
  });

  it('draws how cold it will feel tonight, hanging below 0 F, the bus hour lit', () => {
    const chart = view?.chart;
    expect(chart?.title).toBe(chanceCopy.coldTonight);
    // From -10 F up to 0 F: the zero rule is at the top, and the bars hang from it.
    expect(chart?.plot).toBe(80);
    expect(chart?.zero).toBe(80);
    expect(chart?.bars.map((bar) => bar.below)).toEqual(Array<boolean>(11).fill(true));
    expect(chart?.bars.map((bar) => bar.lit)).toEqual([...Array<boolean>(10).fill(false), true]);
    // The last bar hangs from the zero rule down to -8 F.
    expect(chart?.bars[10]).toMatchObject({ bottom: 16, height: 64 });
    expect(chart?.range).toBeNull();
    expect(chart?.endTop).toBe(80);
    // The night is still to come: no "Now" for its first hour.
    expect(chart?.times.map((time) => time.label)).toEqual([
      `9${NBSP}PM`,
      `12${NBSP}AM`,
      `3${NBSP}AM`,
      `7${NBSP}AM`,
    ]);
    expect(chart?.key).toEqual([
      {
        mark: 'announces',
        text: `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM`,
        at: at('2026-01-14T11:30:00Z'),
        widest: `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM, in${NBSP}99h${NBSP}59m`,
      },
      {
        mark: 'end',
        value: `${MINUS}8${NBSP}F`,
        rest: ` when buses run at 7${NBSP}AM`,
        glyph: 'bar',
      },
    ]);
  });
});

describe('the school’s own clock', () => {
  const east = chanceView(nightBefore({ timeZone: 'America/New_York' }));

  it('says every time where the school is, with its zone where the viewer’s clock differs', () => {
    expect(east?.moved?.text).toBe(`Up from 41% at 5${NBSP}PM${NBSP}CT`);
    expect(east?.moments.map((moment) => moment.time)).toEqual([
      `8:41${NBSP}PM CT`,
      `8:52${NBSP}PM CT`,
    ]);
    expect(east?.announces(A_NOW)).toBe(
      `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM${NBSP}CT, in${NBSP}8h${NBSP}25m`,
    );
    expect(east?.chart?.key).toEqual([
      { mark: 'heavy', text: `${chanceCopy.heaviest} 2 to 5${NBSP}AM${NBSP}CT` },
      {
        mark: 'announces',
        text: `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM${NBSP}CT`,
        at: at('2026-01-13T11:30:00Z'),
        widest: `${chanceCopy.usuallyAnnounces} 5:30${NBSP}AM${NBSP}CT, in${NBSP}99h${NBSP}59m`,
      },
      {
        mark: 'end',
        value: `6 to 9${NBSP}in`,
        rest: ` when buses run at 7${NBSP}AM${NBSP}CT`,
        glyph: 'range',
      },
    ]);
    // The hours under the chart are the school's too, with its zone, as the chart's words.
    expect(east?.chart?.times.map((time) => time.label)).toEqual([
      chanceCopy.now,
      `11${NBSP}PM${NBSP}CT`,
      `7${NBSP}AM${NBSP}CT`,
    ]);
    // With no chart to say the bus hour, the sum says it, in the school's time.
    const bare = chanceView(
      nightBefore({
        timeZone: 'America/New_York',
        outlook: nightOutlook({ ...A_DETAIL, hours: null }),
      }),
    );
    expect(bare?.chart).toBeNull();
    expect(lines(bare?.why ?? null)[5]).toBe(
      `${MINUS}3 The snow ends at 7${NBSP}AM${NBSP}CT, as the buses go out. So the chance goes down.`,
    );
    // A viewer on the school's clock, in another zone of the same offset, sees no zone.
    const same = chanceView(nightBefore({ timeZone: 'America/Menominee' }));
    expect(same?.moved?.text).toBe(`Up from 41% at 5${NBSP}PM`);
  });

  it('finds an hour of a day on the school’s own clock, across a change of clocks too', () => {
    expect(atLocalHour('2026-01-13', 9, ZONE).toISOString()).toBe('2026-01-13T15:00:00.000Z');
    expect(atLocalHour('2026-07-13', 9, ZONE).toISOString()).toBe('2026-07-13T14:00:00.000Z');
    expect(atLocalHour('2026-03-08', 9, ZONE).toISOString()).toBe('2026-03-08T14:00:00.000Z');
    expect(atLocalHour('2026-01-13', 9, 'America/Los_Angeles').toISOString()).toBe(
      '2026-01-13T17:00:00.000Z',
    );
    // A half hour too: 7:30 AM, on a winter day and on the morning the clocks spring forward.
    expect(atLocalTime('2026-01-13', 7, 30, ZONE).toISOString()).toBe('2026-01-13T13:30:00.000Z');
    expect(atLocalTime('2026-03-08', 7, 30, ZONE).toISOString()).toBe('2026-03-08T12:30:00.000Z');
  });
});

describe('tomorrow’s forecast, read from the morning before', () => {
  const raised: WhyDetail = {
    base: { kind: 'similar_days', points: 1, borrowed: false, live: false },
    reasons: [
      {
        kind: 'snow_total',
        points: 5,
        low: 2,
        high: 4,
        overnight: false,
        against: 'none',
        at: at('2026-11-18T14:16:00Z'),
      },
    ],
  };
  const view = (now: string, day: LocalDate, zone: string, why = raised): WhyView | null =>
    whyView({
      detail: { ...A_DETAIL, why },
      chance: why.reasons.reduce((sum, reason) => sum + reason.points, why.base.points) / 100,
      day,
      district: 'Shawnee Mission',
      nameOf: NAME_OF,
      now: at(now),
      zones: { school: zone, viewer: zone },
    });
  const said = (found: WhyView | null): string =>
    (found?.rows.map((row) => `${row.title} ${row.text}`) ?? []).join(' ').replaceAll(NBSP, ' ');

  it('names the weekday its snow ends on while today’s same hour is still to come, on each clock and as clocks change', () => {
    for (const [day, zone, end, before, on] of [
      ['2026-11-19', 'America/New_York', '1 PM', '2026-11-18T13:00:00Z', 'Thursday'],
      ['2026-11-19', 'America/Chicago', 'noon', '2026-11-18T14:00:00Z', 'Thursday'],
      ['2026-11-19', 'America/Denver', '11 AM', '2026-11-18T15:00:00Z', 'Thursday'],
      ['2026-11-19', 'America/Phoenix', '11 AM', '2026-11-18T15:00:00Z', 'Thursday'],
      ['2026-11-19', 'America/Los_Angeles', '10 AM', '2026-11-18T16:00:00Z', 'Thursday'],
      // Monday after the clocks spring forward (Sunday Mar 8, 2026) and fall back (Nov 1).
      ['2026-03-09', 'America/New_York', '2 PM', '2026-03-08T12:00:00Z', 'Monday'],
      ['2026-11-02', 'America/Chicago', 'noon', '2026-11-01T14:00:00Z', 'Monday'],
    ] as const) {
      const ahead = said(view(before, day, zone));
      expect([zone, ahead]).toEqual([zone, expect.stringContaining(`by ${end} ${on}.`)]);
      // From that hour the day before, and on the day itself, its time alone: no other comes first.
      const ends = Date.parse(`${day}T18:00:00Z`);
      for (const now of [ends - 24 * 3_600_000 + 60_000, Date.parse(`${day}T11:00:00Z`)]) {
        const later = said(view(new Date(now).toISOString(), day, zone));
        expect([zone, later]).toEqual([zone, expect.stringContaining(`by ${end}.`)]);
        expect(later).not.toContain(on);
      }
    }
  });

  it('names the weekday of its 7 AM cold while today’s 7 AM is still to come, on each school’s clock', () => {
    // A Sunday, or a morning whose own day is already posted, heads the next school day early.
    const chilled = {
      base: {
        kind: 'class',
        points: 10,
        alert: 'winter_weather_advisory',
        standing: 'usual',
        of: 'districts',
        borrowed: false,
        live: false,
      },
      reasons: [
        { kind: 'snow_total', points: -1, low: null, high: null, against: 'here' },
        { kind: 'wind_chill', points: 2, feelsLike: 5, at: null },
      ],
      read: { fc: null, snow: 0.4, feels: 5, ice: 0.05, held: null },
    } as unknown as WhyDetail;
    for (const [day, zone, seven, on] of [
      ['2026-11-19', 'America/New_York', '2026-11-18T12:00:00Z', 'Thursday'],
      ['2026-11-19', 'America/Chicago', '2026-11-18T13:00:00Z', 'Thursday'],
      ['2026-11-19', 'America/Los_Angeles', '2026-11-18T15:00:00Z', 'Thursday'],
      ['2026-03-09', 'America/Chicago', '2026-03-08T12:00:00Z', 'Monday'],
      ['2026-11-02', 'America/Chicago', '2026-11-01T13:00:00Z', 'Monday'],
    ] as const) {
      const cold = (minutes: number): string => {
        const now = new Date(Date.parse(seven) + minutes * 60_000).toISOString();
        const found = view(now, day, zone, chilled);
        return `${found?.headline ?? ''} | ${said(found)}`.replaceAll(NBSP, ' ');
      };
      expect([zone, cold(-90)]).toEqual([
        zone,
        expect.stringMatching(
          new RegExp(
            `very cold at 7 AM ${on}, so .*Cold at 7 AM ${on.slice(0, 3)} At 7 AM ${on} it`,
            'u',
          ),
        ),
      ]);
      expect([zone, cold(60)]).toEqual([
        zone,
        expect.stringMatching(/very cold at 7 AM, so .*Cold at 7 AM At 7 AM it will/u),
      ]);
    }
  });

  it('says nothing of an hour to come on a calm day the forecast does not raise', () => {
    const calm: WhyDetail = { ...raised, reasons: [] };
    for (const now of ['2026-11-18T14:00:00Z', '2026-11-18T21:59:00Z', '2026-11-19T03:30:00Z']) {
      const found = view(now, '2026-11-19', 'America/Chicago', calm);
      expect(found).not.toBeNull();
      expect(found?.still ?? null).toBeNull();
    }
  });
});

describe('the headline under the moved line', () => {
  /** An alert day at 64% whose snow moved it `points`, after a forecast of `before`. */
  const shown = (points: number, before: number | null, over: Partial<ChanceInput> = {}) => {
    const why = {
      base: {
        kind: 'class',
        points: 64 - points,
        alert: 'winter_weather_advisory',
        standing: 'usual',
        of: 'districts',
        borrowed: false,
        live: false,
      },
      reasons: [{ kind: 'snow_total', points, low: null, high: null, against: 'here' }],
      read: { fc: null, snow: 2, feels: null, ice: null, held: null },
    } as unknown as WhyDetail;
    const previous = before === null ? null : { noSchool: before, at: at('2026-01-12T23:00:00Z') };
    const view = chanceView(
      nightBefore({ outlook: nightOutlook({ ...A_DETAIL, why, previous }), ...over }),
    );
    return [
      view?.moved?.text.replaceAll(NBSP, ' ') ?? null,
      (view?.bare ?? view)?.why?.headline ?? null,
    ];
  };
  const LESS = 'The forecast has less snow than usual here';
  const MORE = 'The forecast has more snow than usual here';

  it('never says down under "Up from", nor up under "Down from"', () => {
    expect(shown(-6, 0.41)).toEqual([
      'Up from 41% at 5 PM',
      `${LESS}. That keeps the chance down.`,
    ]);
    expect(shown(6, 0.8)).toEqual(['Down from 80% at 5 PM', `${MORE}. That keeps the chance up.`]);
    // The line says the same way, "Same as", or is not there: as it always was.
    expect(shown(6, 0.41)).toEqual(['Up from 41% at 5 PM', `${MORE}, so the chance goes up.`]);
    expect(shown(-6, 0.8)).toEqual(['Down from 80% at 5 PM', `${LESS}, so the chance goes down.`]);
    expect(shown(-6, 0.64)).toEqual(['Same as at 5 PM', `${LESS}, so the chance goes down.`]);
    expect(shown(-6, null)).toEqual([null, `${LESS}, so the chance goes down.`]);
  });

  it('says it as with no line where the view shows none, as a school’s page', () => {
    expect(shown(-6, 0.41, { movedHidden: true })).toEqual([
      null,
      `${LESS}, so the chance goes down.`,
    ]);
    expect(shown(6, 0.8, { movedHidden: true })).toEqual([null, `${MORE}, so the chance goes up.`]);
  });
});

describe('what the section leaves out', () => {
  it('has no section without a forecast for a day that is not decided', () => {
    expect(chanceView(nightBefore({ outlook: null }))).toBeNull();
    expect(chanceView(nightBefore({ decided: { today: false, tomorrow: true } }))).toBeNull();
    const quiet: Outlook = {
      today: { state: 'no_threat' },
      tomorrow: { state: 'no_threat' },
      timeZone: ZONE,
    };
    expect(chanceView(nightBefore({ outlook: quiet }))).toBeNull();
    // Both days decided the next morning: nothing left to give a chance for.
    expect(chanceView(nextMorning({ decided: { today: true, tomorrow: true } }))).toBeNull();
  });

  it('takes today’s chance before tomorrow’s, until 7:30 AM on the school’s clock', () => {
    expect(UNDER_WAY_AT).toEqual({ hour: 7, minute: 30 });
    const open = { today: false, tomorrow: false };
    // 7:29 AM in Kansas City: still the morning's chance.
    expect(headlineDay(B_OUTLOOK, open, at('2026-01-13T13:29:00Z'))?.day).toBe('2026-01-13');
    // 7:30 AM: the day is under way, closed or at school, and its chance is spent: tomorrow's.
    expect(headlineDay(B_OUTLOOK, open, at('2026-01-13T13:30:00Z'))?.day).toBe('2026-01-14');
    // The morning after at 6:20 AM, before most districts call it: still today's chance.
    expect(headlineDay(B_OUTLOOK, open, B_NOW)?.day).toBe('2026-01-13');
    // A day already decided is spent at once, whatever the hour: 6 AM, tomorrow's.
    expect(
      headlineDay(B_OUTLOOK, { today: true, tomorrow: false }, at('2026-01-13T12:00:00Z'))?.day,
    ).toBe('2026-01-14');
    const today = {
      state: 'forecast',
      noSchool: 0.5,
      delay: 0.1,
      reasons: [0],
      day: '2026-01-13',
      detail: { ...A_DETAIL, busesAt: at('2026-01-13T13:00:00Z') },
    } as const;
    const alone: Outlook = { today, tomorrow: null, timeZone: ZONE };
    // Buses at 7 AM, before 7:30: under way once they have run, and no chance for today.
    expect(headlineDay(alone, open, at('2026-01-13T12:59:00Z'))?.day).toBe('2026-01-13');
    expect(headlineDay(alone, open, at('2026-01-13T13:00:00Z'))).toBeNull();
    expect(chanceView(nightBefore({ outlook: alone, now: at('2026-01-13T11:30:00Z') }))?.day).toBe(
      '2026-01-13',
    );
    expect(chanceView(nightBefore({ outlook: alone, now: at('2026-01-13T13:05:00Z') }))).toBeNull();
    // Buses that run at 4:30 AM: under way once they have run.
    const early: Outlook = {
      today: { ...today, detail: { ...A_DETAIL, busesAt: at('2026-01-13T10:30:00Z') } },
      tomorrow: null,
      timeZone: ZONE,
    };
    expect(headlineDay(early, open, at('2026-01-13T10:29:00Z'))?.day).toBe('2026-01-13');
    expect(headlineDay(early, open, at('2026-01-13T10:30:00Z'))).toBeNull();
    // Buses at 8 AM, after 7:30: under way at 7:30 all the same.
    const late: Outlook = {
      today: { ...today, detail: { ...A_DETAIL, busesAt: at('2026-01-13T14:00:00Z') } },
      tomorrow: null,
      timeZone: ZONE,
    };
    expect(headlineDay(late, open, at('2026-01-13T13:29:00Z'))?.day).toBe('2026-01-13');
    expect(headlineDay(late, open, at('2026-01-13T13:30:00Z'))).toBeNull();
    // The next school day's, where the file gives one.
    if (B_OUTLOOK === null) throw new Error('no outlook');
    const next: Outlook = { ...B_OUTLOOK, today };
    expect(headlineDay(next, open, at('2026-01-13T13:00:00Z'))?.day).toBe('2026-01-14');
    expect(
      chanceView(nightBefore({ outlook: next, now: at('2026-01-13T14:30:00Z') }))?.meaning,
    ).toBe('Chance of no school Wednesday');
  });

  it('takes a day as under way from 7:30 AM on the school’s clock, not the viewer’s', () => {
    const bare: Outlook = {
      today: { state: 'forecast', noSchool: 0.5, delay: 0, reasons: [0], day: '2026-01-12' },
      tomorrow: null,
      timeZone: ZONE,
    };
    const decided = { today: false, tomorrow: false };
    // 7:29 and 7:30 AM in Kansas City.
    expect(headlineDay(bare, decided, at('2026-01-12T13:29:00Z'))).not.toBeNull();
    expect(headlineDay(bare, decided, at('2026-01-12T13:30:00Z'))).toBeNull();
    // The same moment is 5:30 AM in Los Angeles: a school there is not under way yet.
    const west = { ...bare, timeZone: 'America/Los_Angeles' };
    expect(headlineDay(west, decided, at('2026-01-12T13:30:00Z'))).not.toBeNull();
    expect(headlineDay(west, decided, at('2026-01-12T15:29:00Z'))).not.toBeNull();
    expect(headlineDay(west, decided, at('2026-01-12T15:30:00Z'))).toBeNull();
  });

  it('spends a day at 7:30 AM in every zone on the mornings the clocks change', () => {
    // [zone, 7:30 AM on Sunday Nov 1 2026 (clocks back), on Sunday Mar 14 2027 (forward)].
    const zones = [
      ['America/New_York', '2026-11-01T12:30:00Z', '2027-03-14T11:30:00Z'],
      ['America/Chicago', '2026-11-01T13:30:00Z', '2027-03-14T12:30:00Z'],
      ['America/Denver', '2026-11-01T14:30:00Z', '2027-03-14T13:30:00Z'],
      ['America/Phoenix', '2026-11-01T14:30:00Z', '2027-03-14T14:30:00Z'],
      ['America/Los_Angeles', '2026-11-01T15:30:00Z', '2027-03-14T14:30:00Z'],
      ['America/Anchorage', '2026-11-01T16:30:00Z', '2027-03-14T15:30:00Z'],
      ['Pacific/Honolulu', '2026-11-01T17:30:00Z', '2027-03-14T17:30:00Z'],
    ] as const;
    const decided = { today: false, tomorrow: false };
    for (const [timeZone, fall, spring] of zones) {
      for (const [day, cutoff] of [
        ['2026-11-01', fall],
        ['2027-03-14', spring],
      ] as const) {
        expect(atLocalTime(day, 7, 30, timeZone).toISOString(), `${timeZone} ${day}`).toBe(
          cutoff.replace('Z', '.000Z'),
        );
        const outlook: Outlook = {
          today: { state: 'forecast', noSchool: 0.5, delay: 0, reasons: [0], day },
          tomorrow: null,
          timeZone,
        };
        const before = new Date(Date.parse(cutoff) - 60_000);
        expect(headlineDay(outlook, decided, before)?.day, `${timeZone} ${day} 7:29`).toBe(day);
        expect(
          headlineDay(outlook, decided, new Date(cutoff)),
          `${timeZone} ${day} 7:30`,
        ).toBeNull();
      }
    }
  });

  it('shows the headline alone when the forecast gives nothing else', () => {
    const bare: Outlook = {
      today: { state: 'forecast', noSchool: 0.5, delay: 0, reasons: [0], day: '2026-01-12' },
      tomorrow: null,
      timeZone: ZONE,
    };
    const view = chanceView(nightBefore({ outlook: bare, now: at('2026-01-12T10:00:00Z') }));
    expect(view?.countdown).toBeTypeOf('function');
    expect(view?.announces(at('2026-01-12T10:00:00Z'))).toBeNull();
    expect(view).toEqual({
      status: [],
      day: '2026-01-12',
      number: '50',
      meaning: 'Chance of no school Monday',
      moved: null,
      moments: [],
      chart: null,
      why: null,
      delay: null,
      countdown: view?.countdown,
      announces: view?.announces,
      bare: null,
    });
  });

  it('never shows a sum that does not add up to the headline, and shows the rest', () => {
    const off = { ...A_DETAIL, why: { ...A_WHY, base: { ...A_WHY.base, points: 31 } } };
    const view = chanceView(nightBefore({ outlook: nightOutlook(off) }));
    expect(view?.why).toBeNull();
    expect(view?.number).toBe('64');
    expect(view?.chart).not.toBeNull();
    expect(view?.moments).toHaveLength(2);
    const args = { day: '2026-01-13', district: 'Shawnee Mission', nameOf: NAME_OF, now: A_NOW };
    const why = (detail: ForecastDetail, chance = 0.64): WhyView | null =>
      whyView({ detail, chance, zones: HERE, ...args });
    expect(why(A_DETAIL)).not.toBeNull();
    // One point off either way.
    expect(why(A_DETAIL, 0.63)).toBeNull();
    expect(why(A_DETAIL, 0.65)).toBeNull();
    // A reason left out would leave the sum short.
    expect(why({ ...A_DETAIL, why: { ...A_WHY, reasons: A_WHY.reasons.slice(1) } })).toBeNull();
    // Points that are not whole numbers, even when they add up.
    const halves: WhyDetail = {
      base: { kind: 'similar_days', points: 29.5, borrowed: false, live: false },
      reasons: [{ kind: 'sun', points: 34.5 }],
    };
    expect(why({ ...A_DETAIL, why: halves })).toBeNull();
    // Nothing to explain.
    expect(why({ ...A_DETAIL, why: null })).toBeNull();
    // The file never gives a certainty; a sum to 0 or 100 would claim one.
    const none: WhyDetail = {
      base: { kind: 'similar_days', points: 0, borrowed: false, live: false },
      reasons: [],
    };
    expect(why({ ...A_DETAIL, why: none }, 0)).toBeNull();
    const all: WhyDetail = {
      base: { kind: 'similar_days', points: 100, borrowed: false, live: false },
      reasons: [],
    };
    expect(why({ ...A_DETAIL, why: all }, 1)).toBeNull();
    // At 1% and 99% the sum still shows, worded as the floor and ceiling they are.
    const low: WhyDetail = {
      base: { kind: 'similar_days', points: 1, borrowed: false, live: false },
      reasons: [],
    };
    expect(lines(why({ ...A_DETAIL, why: low }, 0.01))).toEqual([
      '1% This chance comes from Shawnee Mission’s own past days like this. Fewer than 1 in 20 of them had no school.',
    ]);
    const high: WhyDetail = {
      base: { kind: 'similar_days', points: 99, borrowed: false, live: false },
      reasons: [],
    };
    expect(lines(why({ ...A_DETAIL, why: high }, 0.99))).toEqual([
      '99% This chance comes from Shawnee Mission’s own past days like this. More than 19 in 20 of them had no school.',
    ]);
    // A base alone, when it is the chance.
    const alone: WhyDetail = {
      base: { kind: 'similar_days', points: 20, borrowed: false, live: false },
      reasons: [],
    };
    expect(lines(why({ ...A_DETAIL, why: alone }, 0.2))).toEqual([
      '20% This chance comes from Shawnee Mission’s own past days like this. 1 in 5 of them had no school.',
    ]);
    // A district with too short a history of its own: the districts around it.
    const pooled: WhyDetail = {
      base: {
        kind: 'pooled',
        points: 33,
        scope: 'nearby',
        alert: null,
        of: 'districts',
        borrowed: false,
        live: false,
      },
      reasons: [],
    };
    expect(lines(why({ ...A_DETAIL, why: pooled }, 0.33))).toEqual([
      '33% This chance comes from past days like this. We look at districts near Shawnee Mission. 1 in 3 of those days had no school.',
    ]);
    // The pipeline states the days a snow line is weighed against; the base's kind does not
    // decide it (a day-after base over a storm's days still says "most storms").
    const light: WhyDetail = {
      base: {
        kind: 'pooled',
        points: 74,
        scope: 'nation',
        alert: null,
        of: 'districts',
        borrowed: false,
        live: false,
      },
      reasons: [
        {
          kind: 'snow_total',
          points: -21,
          low: 0,
          high: 1,
          overnight: false,
          against: 'advisory',
          at: null,
        },
      ],
    };
    expect(lines(why({ ...A_DETAIL, record: null, why: light }, 0.53))).toEqual([
      '74% This chance comes from past days like this. We look at districts across the country. More than 7 in 10 of those days had no school.',
      `${MINUS}21 The forecast has 0 to 1 inch of snow. That is less than most winter advisory days bring. So the chance goes down.`,
    ]);
    const after: WhyDetail = {
      base: { kind: 'day_after', points: 60, live: false },
      reasons: [
        {
          kind: 'snow_total',
          points: 12,
          low: 9,
          high: 12,
          overnight: true,
          against: 'storms',
          at: null,
        },
      ],
    };
    expect(
      lines(why({ ...A_DETAIL, record: null, why: after }, 0.72)).some((line) =>
        line.includes(
          'The forecast has 9 to 12 inches of snow overnight. That is more than most storms bring.',
        ),
      ),
    ).toBe(true);
  });

  it('names the forecast the amounts are from, and where its window ends', () => {
    const args = { day: '2026-01-13', district: 'Shawnee Mission', now: A_NOW, zones: HERE };
    const issued = at('2026-01-13T02:16:00Z');
    const base: WhyDetail['base'] = {
      kind: 'similar_days',
      points: 74,
      weather: 'advisory',
      borrowed: false,
      live: false,
    };
    const said = (reasons: WhyDetail['reasons'], chance: number): string[] =>
      lines(
        whyView({
          detail: { ...A_DETAIL, hours: null, record: null, why: { base, reasons } },
          chance,
          nameOf: NAME_OF,
          ...args,
        }),
      ).slice(1);
    const snow = (low: number | null, high: number | null, overnight: boolean, points: number) =>
      ({
        kind: 'snow_total',
        points,
        low,
        high,
        overnight,
        against: 'advisory',
        at: issued,
      }) as const;
    expect(said([snow(0, 0.5, false, -36)], 0.38)).toEqual([
      `${MINUS}36 The forecast has 0 to 0.5 inches of snow by noon. That is less than most winter advisory days bring. So the chance goes down.`,
    ]);
    expect(said([snow(0, 0, false, -36)], 0.38)).toEqual([
      `${MINUS}36 The forecast has no new snow by noon. That is less than most winter advisory days bring. So the chance goes down.`,
    ]);
    expect(said([snow(6, 9, true, 1)], 0.75)).toEqual([
      '+1 The forecast has 6 to 9 inches of snow overnight. That is more than most winter advisory days bring. So the chance goes up.',
    ]);
    // The ice falls by the window's end, which can be after the buses (B2b).
    expect(said([{ kind: 'ice', points: 25, inches: 0.2, at: issued }], 0.99)).toEqual([
      '+25 The forecast has freezing rain by noon. It leaves 0.2 inches of ice. So the chance goes up.',
    ]);
    expect(said([{ kind: 'wind_chill', points: 5, feelsLike: -4, at: issued }], 0.79)).toEqual([
      '+5 It will feel like 4 degrees below zero at the bus stop. So the chance goes up.',
    ]);
    // A deciding school's forecast leaves the range: only the comparison, whatever the chart.
    expect(said([snow(null, null, false, -34)], 0.4)).toEqual([
      `${MINUS}34 The forecast has less snow by noon than most winter advisory days. So the chance goes down.`,
    ]);
    expect(said([{ kind: 'ice', points: 25, inches: null, at: issued }], 0.99)).toEqual([
      '+25 The forecast has freezing rain by noon. So the chance goes up.',
    ]);
    // A snow line whose deciding schools' snow lies on both sides of the usual (SF-R4-1):
    // the range alone, never a comparison one of them contradicts.
    expect(said([{ ...snow(0, 6, false, -6), against: 'none' }], 0.68)).toEqual([
      `${MINUS}6 The forecast has 0 to 6 inches of snow by noon. So the chance goes down.`,
    ]);
    // Snow in hours that are not the heaviest snow's (the forecast adjustment's timing line).
    expect(
      said(
        [
          {
            kind: 'snow_hours',
            points: 3,
            start: at('2026-01-13T06:00:00Z'),
            end: at('2026-01-13T12:00:00Z'),
          },
        ],
        0.77,
      ),
    ).toEqual([
      `+3 Snow falls from 12 to 6${NBSP}AM. That is just before the buses go out. So the chance goes up.`,
    ]);
    // At 6 AM the panel never says when the forecast was issued, neither its time nor its day
    // (the owner's ruling, Nov 1: no "Last night's forecast"): every line is "The forecast has",
    // as the evening it was issued.
    const hours = {
      kind: 'snow_hours',
      points: 3,
      start: at('2026-01-13T06:00:00Z'),
      end: at('2026-01-13T12:00:00Z'),
    } as const;
    const panel = (now: Date, reasons: WhyDetail['reasons'], chance: number): string[] =>
      lines(
        whyView({
          detail: { ...A_DETAIL, hours: null, record: null, why: { base, reasons } },
          chance,
          nameOf: NAME_OF,
          ...args,
          now,
        }),
      ).slice(1);
    const sixAm = at('2026-01-13T12:00:00Z');
    const iced = { kind: 'ice', points: 22, inches: 0.2, at: issued } as const;
    const morning = panel(sixAm, [iced, hours], 0.99);
    expect(morning).toEqual([
      '+22 The forecast has freezing rain by noon. It leaves 0.2 inches of ice. So the chance goes up.',
      `+3 Snow falls from 12 to 6${NBSP}AM. That is just before the buses go out. So the chance goes up.`,
    ]);
    expect(panel(sixAm, [snow(4, 6, false, 25)], 0.99)).toEqual([
      '+25 The forecast has 4 to 6 inches of snow by noon. That is more than most winter advisory days bring. So the chance goes up.',
    ]);
    for (const line of morning) {
      expect(line).not.toMatch(/\d:\d\d|night’s|Yesterday’s|day’s forecast/u);
    }
    // The evening it was issued, the same lines.
    expect(panel(A_NOW, [iced, hours], 0.99)).toEqual([
      '+22 The forecast has freezing rain by noon. It leaves 0.2 inches of ice. So the chance goes up.',
      `+3 Snow falls from 12 to 6${NBSP}AM. That is just before the buses go out. So the chance goes up.`,
    ]);
    expect(said([{ kind: 'wind_chill', points: 5, feelsLike: null, at: issued }], 0.79)).toEqual([
      '+5 It will be cold at the bus stop. So the chance goes up.',
    ]);
  });

  it('leaves the sum out when a reason cannot be said, and says what it can', () => {
    const args = { day: '2026-01-13', district: 'Shawnee Mission', now: A_NOW, zones: HERE };
    // A record reason with no record to count.
    const counting: WhyDetail = {
      base: A_WHY.base,
      reasons: [
        {
          kind: 'snow_total',
          points: 12,
          low: 6,
          high: 9,
          overnight: true,
          against: 'storms',
          at: null,
        },
        { kind: 'record', points: 4 },
        ...A_WHY.reasons.slice(1),
      ],
    };
    const record = { ...A_DETAIL, why: counting };
    expect(whyView({ detail: record, chance: 0.64, nameOf: NAME_OF, ...args })).toBeNull();
    const counted = whyView({
      detail: { ...record, record: { ...A_RECORD, proves: 'record' } },
      chance: 0.64,
      nameOf: NAME_OF,
      ...args,
    });
    expect(lines(counted).slice(1, 3)).toEqual([
      '+12 The forecast has 6 to 9 inches of snow overnight. That is more than most storms bring. So the chance goes up.',
      '+4 We looked at Shawnee Mission’s last 5 days with 6 inches of snow or more. It closed on 4 of them. So the chance goes up.',
    ]);
    // The directory not read (yet): the districts next door by how many.
    const unnamed = whyView({ detail: A_DETAIL, chance: 0.64, nameOf: () => null, ...args });
    expect(unnamed?.rows[2]?.text).toBe('2 districts next door closed. So the chance goes up.');
  });

  it('names the day the chance is for by the school’s clock: the evening before, the same day and a later day (WHY-V2 V3)', () => {
    const pooled: ForecastDetail = {
      ...A_DETAIL,
      why: {
        base: {
          kind: 'pooled',
          points: 30,
          scope: 'county',
          alert: 'winter_storm_warning',
          borrowed: false,
          live: false,
          of: 'districts',
        },
        reasons: [],
      } as unknown as WhyDetail,
    };
    // Its standing file's record of storm warning days, so the past days box shows (with none,
    // it shows no box and no ending at all).
    const file = {
      flags: [0],
      winter: [[4, 1.4, 0.3]],
      region: { advisory: [], warning: [], cold: [] },
      held: { advisory: [], warning: [], cold: [] },
      record: { advisory: [], warning: [[0, 3, 0, 5]], cold: [] },
      record_sum: { advisory: [0, 0, 0], warning: [3, 0, 5], cold: [0, 0, 0] },
    } as unknown as StandingFile;
    const end = (day: string, now: Date): string | null | undefined =>
      whyView({
        detail: pooled,
        chance: 0.3,
        day,
        district: 'Shawnee Mission',
        nameOf: NAME_OF,
        now,
        zones: HERE,
        steps: { file, unit: { kind: 'district', index: 0 }, forecastCheck: [] },
      })?.habit.end;
    // Monday 9:05 PM in Kansas City, for Tuesday: the evening before.
    expect(end('2026-01-13', A_NOW)).toBe('These past days do not change Tuesday’s 30%.');
    // Monday 11:59 PM there is still Monday (05:59Z Tuesday).
    expect(end('2026-01-13', new Date('2026-01-13T05:59:00Z'))).toBe(
      'These past days do not change Tuesday’s 30%.',
    );
    // Tuesday 6 AM there, for Tuesday: today.
    expect(end('2026-01-13', new Date('2026-01-13T12:00:00Z'))).toBe(
      'These past days do not change today’s 30%.',
    );
    // Tuesday 6 AM there, for Wednesday: a later day.
    expect(end('2026-01-14', new Date('2026-01-13T12:00:00Z'))).toBe(
      'These past days do not change Wednesday’s 30%.',
    );
  });
});

describe('the timeline', () => {
  it('takes each district next door once, from when its last school posted, earliest first', () => {
    expect(
      postsOf(A_CLOSINGS, '2026-01-13', [1, 2], NAMES, A_NOW).map((post) => [
        post.district,
        post.status,
        post.at.toISOString(),
      ]),
    ).toEqual([
      [1, 'closed', '2026-01-13T02:41:00.000Z'],
      [2, 'closed', '2026-01-13T02:52:00.000Z'],
    ]);
    // De Soto posted too, but is not next door.
    expect(postsOf(A_CLOSINGS, '2026-01-13', [3], NAMES, A_NOW)).toHaveLength(1);
    expect(postsOf(A_CLOSINGS, '2026-01-13', [], NAMES, A_NOW)).toEqual([]);
  });

  it('reads nothing from another directory, another day, or without names or times', () => {
    const other = { ...A_CLOSINGS, directory: { ...STAMP, schools: 7 } };
    expect(postsOf(other, '2026-01-13', [1, 2], NAMES, A_NOW)).toEqual([]);
    expect(postsOf(A_CLOSINGS, '2026-01-14', [1, 2], NAMES, A_NOW)).toEqual([]);
    expect(postsOf(A_CLOSINGS, '2026-01-13', [1, 2], null, A_NOW)).toEqual([]);
    expect(postsOf(null, '2026-01-13', [1, 2], NAMES, A_NOW)).toEqual([]);
    const untimed: ClosingsFile = {
      ...A_CLOSINGS,
      days: A_CLOSINGS.days.map((group) => ({ ...group, announced: [null, null, 8, null] })),
    };
    expect(postsOf(untimed, '2026-01-13', [1, 2], NAMES, A_NOW).map((p) => p.district)).toEqual([
      2,
    ]);
    // A post after now is not on the timeline yet.
    expect(
      postsOf(A_CLOSINGS, '2026-01-13', [1, 2], NAMES, at('2026-01-13T02:45:00Z')),
    ).toHaveLength(1);
  });

  /** Blue Valley's two schools as given, minutes before the 9:00 PM file; Olathe closed at 8:52 PM. */
  const blueValley = (statuses: Status[], announced: (number | null)[]): ClosingsFile => {
    const shifted = statuses.filter((status) => status === 1 || status === 3).length;
    return {
      ...A_CLOSINGS,
      days: [
        {
          day: '2026-01-13',
          gaps: [2, 0, 0],
          statuses: [...statuses, 0],
          announced: [...announced, 8],
          reasons: [0, 0, 0],
          shifts: Array<null>(shifted).fill(null),
          clocks: Array<null>(shifted).fill(null),
          manual: [],
          details: [],
        },
      ],
    };
  };
  const timeline = (closings: ClosingsFile): string[] =>
    chanceView(nightBefore({ closings }))?.moments.map((moment) => moment.text) ?? [];
  const timedTimeline = (closings: ClosingsFile, now = A_NOW): string[] =>
    chanceView(nightBefore({ closings, now }))?.moments.map(
      (moment) => `${moment.time} ${moment.text}`,
    ) ?? [];

  it('names a district only with the status every one of its schools holds', () => {
    // Delayed, then closed: neither is Blue Valley's, so it is left out.
    const delayedThenClosed = blueValley([1, 0], [19, 5]);
    expect(standings(delayedThenClosed, '2026-01-13', [1, 2], NAMES, A_NOW)).toEqual([
      { district: 1, status: null, at: null },
      { district: 2, status: 'closed', at: at('2026-01-13T02:52:00Z') },
    ]);
    expect(timeline(delayedThenClosed)).toEqual(['Olathe canceled Tuesday']);
    // Closed, then delayed.
    expect(timeline(blueValley([0, 1], [19, 5]))).toEqual(['Olathe canceled Tuesday']);
    // Both at the same minute.
    expect(timeline(blueValley([1, 0], [19, 19]))).toEqual(['Olathe canceled Tuesday']);
    // One of them listed without a time: its status still counts.
    expect(timeline(blueValley([0, 1], [19, null]))).toEqual(['Olathe canceled Tuesday']);
    // Both delayed: the district starts late from when the later of them posted, 8:55 PM.
    expect(timedTimeline(blueValley([1, 1], [5, 19]))).toEqual([
      `8:52${NBSP}PM Olathe canceled Tuesday`,
      `8:55${NBSP}PM Blue Valley starts late Tuesday`,
    ]);
    // Only one of Blue Valley's schools listed: not the district's status either.
    const one: ClosingsFile = {
      ...A_CLOSINGS,
      days: [
        {
          day: '2026-01-13',
          gaps: [2, 1],
          statuses: [0, 0],
          announced: [19, 8],
          reasons: [0, 0],
          shifts: [],
          clocks: [],
          manual: [],
          details: [],
        },
      ],
    };
    expect(standings(one, '2026-01-13', [1, 2], NAMES, A_NOW).map((s) => s.status)).toEqual([
      null,
      'closed',
    ]);
    expect(timeline(one)).toEqual(['Olathe canceled Tuesday']);
    // The sum's reason has Blue Valley canceled: with its schools apart, what it did goes unsaid.
    expect(chanceView(nightBefore({ closings: delayedThenClosed }))?.why?.rows[2]?.text).toBe(
      'Districts next door posted about school. So the chance goes up.',
    );
    expect(chanceView(nightBefore({ closings: one }))?.why?.rows[2]?.text).toBe(
      'Districts next door posted about school. So the chance goes up.',
    );
  });

  it('times a district from when the last of its schools posted by now, else leaves it off', () => {
    // One school canceled at 6:00 PM, the other at 8:55 PM: the district canceled at 8:55 PM.
    const early = blueValley([0, 0], [180, 5]);
    expect(standings(early, '2026-01-13', [1, 2], NAMES, A_NOW)[0]).toEqual({
      district: 1,
      status: 'closed',
      at: at('2026-01-13T02:55:00Z'),
    });
    expect(timedTimeline(early)).toEqual([
      `8:52${NBSP}PM Olathe canceled Tuesday`,
      `8:55${NBSP}PM Blue Valley canceled Tuesday`,
    ]);
    // A clock behind the file's: one school posted at 8:58 PM, after now, so the district
    // does not stand yet, though its other school posted at 8:30 PM.
    const late = blueValley([0, 0], [30, 2]);
    const behind = at('2026-01-13T02:56:00Z');
    expect(standings(late, '2026-01-13', [1, 2], NAMES, behind)).toEqual([
      { district: 1, status: 'closed', at: null },
      { district: 2, status: 'closed', at: at('2026-01-13T02:52:00Z') },
    ]);
    expect(timedTimeline(late, behind)).toEqual([`8:52${NBSP}PM Olathe canceled Tuesday`]);
    expect(standings(late, '2026-01-13', [1, 2], NAMES, at('2026-01-13T02:58:00Z'))[0]?.at).toEqual(
      at('2026-01-13T02:58:00Z'),
    );
    // One school listed without a time may have posted last: the district has no time to show,
    // and the sum names it instead.
    const untimed = blueValley([0, 0], [19, null]);
    expect(standings(untimed, '2026-01-13', [1, 2], NAMES, A_NOW)[0]).toEqual({
      district: 1,
      status: 'closed',
      at: null,
    });
    expect(timedTimeline(untimed)).toEqual([`8:52${NBSP}PM Olathe canceled Tuesday`]);
    expect(chanceView(nightBefore({ closings: untimed }))?.why?.rows[2]?.text).toBe(
      'Next door, Blue Valley and Olathe closed. So the chance goes up.',
    );
  });

  it('keeps the timeline short: the first districts to post', () => {
    const many: ClosingsFile = {
      ...A_CLOSINGS,
      directory: { ...STAMP, schools: 8 },
      days: [
        {
          day: '2026-01-13',
          gaps: [0, 0, 0, 0, 0, 0],
          statuses: [0, 1, 2, 3, 0, 0],
          announced: [60, 50, 40, 30, 20, 10],
          reasons: [0, 0, 0, 0, 0, 0],
          shifts: [null, null],
          clocks: [null, null],
          manual: [],
          details: [],
        },
      ],
    };
    const names = {
      ...NAMES,
      stamp: many.directory,
      districtOf: (school: number) => school + 1,
      schools: () => 1,
    };
    const posts = postsOf(many, '2026-01-13', [1, 2, 3, 4, 5, 6], names, A_NOW);
    expect(posts.map((post) => [post.district, post.status])).toEqual([
      [1, 'closed'],
      [2, 'delayed'],
      [3, 'remote'],
      [4, 'earlyDismissal'],
    ]);
    expect(posts).toHaveLength(MAX_NEIGHBOR_MOMENTS);
  });

  it('says when this district usually announces where the chart does not, in time order', () => {
    // No chart: the timeline says it, counting down while it is to come.
    const flat = nightOutlook({ ...A_DETAIL, hours: null });
    const bare = chanceView(nightBefore({ outlook: flat }));
    expect(bare?.chart).toBeNull();
    expect(bare?.announces(A_NOW)).toBeNull();
    expect(
      bare?.moments.map((moment) => [moment.time, moment.mark, moment.text, moment.at]),
    ).toEqual([
      [`8:41${NBSP}PM`, 'closed', 'Blue Valley canceled Tuesday', null],
      [`8:52${NBSP}PM`, 'closed', 'Olathe canceled Tuesday', null],
      [
        `5:30${NBSP}AM`,
        'announces',
        'Shawnee Mission usually announces',
        at('2026-01-13T11:30:00Z'),
      ],
    ]);
    expect(bare?.countdown(at('2026-01-13T11:30:00Z'), A_NOW)).toBe('in 8h 25m');
    // Without the chart, the sum says the numbers it would have said.
    expect(lines(bare?.why ?? null).slice(1, 4)).toEqual([
      '+16 The forecast has 6 to 9 inches of snow overnight. That is more than most storms bring. We looked at its last 5 days with 6 inches of snow or more. It closed on 4 of them. So the chance goes up.',
      '+9 Districts next door closed. So the chance goes up.',
      `+7 The heaviest snow falls from 2 to 5${NBSP}AM. That is just before the buses go out. So the chance goes up.`,
    ]);
    // From its buses at 7 AM (before 7:30) the day is under way: no section, so no
    // announcement to say.
    expect(chanceView(nightBefore({ now: at('2026-01-13T12:59:00Z') }))).not.toBeNull();
    expect(chanceView(nightBefore({ now: at('2026-01-13T13:00:00Z') }))).toBeNull();
    // A district that usually announces at 3:30 AM. Passed within the chart's first hour: still
    // on the chart, its time alone.
    const small = nightOutlook({ ...A_DETAIL, announcesAt: at('2026-01-13T09:30:00Z') });
    const just = chanceView(nightBefore({ outlook: small, now: at('2026-01-13T09:45:00Z') }));
    expect(just?.chart?.announces).toBe(0.5);
    expect(just?.announces(at('2026-01-13T09:45:00Z'))).toBe(
      `${chanceCopy.usuallyAnnounces} 3:30${NBSP}AM`,
    );
    expect(just?.moments).toHaveLength(2);
    // Before the chart's first hour: back on the timeline, still its ring, no longer counting.
    const past = chanceView(nightBefore({ outlook: small, now: at('2026-01-13T10:05:00Z') }));
    expect(past?.chart?.announces).toBeNull();
    expect(past?.moments.map((moment) => [moment.mark, moment.at])).toEqual([
      ['closed', null],
      ['closed', null],
      ['announces', null],
    ]);
    // An announcement the evening before, before the districts next door posted.
    const early = chanceView(
      nightBefore({
        outlook: nightOutlook({ ...A_DETAIL, announcesAt: at('2026-01-13T02:30:00Z') }),
      }),
    );
    expect(early?.moments.map((moment) => moment.text)).toEqual([
      'Shawnee Mission usually announces',
      'Blue Valley canceled Tuesday',
      'Olathe canceled Tuesday',
    ]);
    expect(early?.moments[0]?.mark).toBe('announces');
    // Long past: off the timeline.
    const late = chanceView(
      nightBefore({
        outlook: nightOutlook({ ...A_DETAIL, announcesAt: at('2026-01-12T23:30:00Z') }),
      }),
    );
    expect(late?.moments.map((moment) => moment.mark)).toEqual(['closed', 'closed']);
  });

  it('names a reason without its numbers only where the chart or the timeline gives them', () => {
    // The storm's total is not the chart's answer at the bus hour: both are said.
    const more = {
      ...A_DETAIL,
      why: {
        ...A_WHY,
        reasons: A_WHY.reasons.map((reason) =>
          reason.kind === 'snow_total' ? { ...reason, low: 8, high: 12 } : reason,
        ),
      },
    };
    expect(lines(chanceView(nightBefore({ outlook: nightOutlook(more) }))?.why ?? null)[1]).toBe(
      '+16 The forecast has 8 to 12 inches of snow overnight. That is more than most storms bring. We looked at its last 5 days with 6 inches of snow or more. It closed on 4 of them. So the chance goes up.',
    );
    // The districts next door not on the timeline (no live file): named in the sum.
    const unlisted = chanceView(nightBefore({ closings: null }));
    expect(unlisted?.moments).toEqual([]);
    expect(unlisted?.why?.rows[2]?.text).toBe(
      'Next door, Blue Valley and Olathe closed. So the chance goes up.',
    );
    // Only one of them on the timeline: the sum still names both, or Blue Valley would go unsaid.
    const one: ClosingsFile = {
      ...A_CLOSINGS,
      days: A_CLOSINGS.days.map((group) => ({ ...group, announced: [null, null, 8, null] })),
    };
    const partly = chanceView(nightBefore({ closings: one }));
    expect(partly?.moments.map((moment) => moment.text)).toEqual(['Olathe canceled Tuesday']);
    expect(partly?.why?.rows[2]?.text).toBe(
      'Next door, Blue Valley and Olathe closed. So the chance goes up.',
    );
    // Both on it, but having gone remote rather than canceled: the sum leaves out what they
    // did, rather than say it two ways.
    const remote: ClosingsFile = {
      ...A_CLOSINGS,
      days: A_CLOSINGS.days.map((group) => ({ ...group, statuses: [2, 2, 2, 2] })),
    };
    const other = chanceView(nightBefore({ closings: remote }));
    expect(other?.moments.map((moment) => moment.text)).toEqual([
      'Blue Valley is remote Tuesday',
      'Olathe is remote Tuesday',
    ]);
    expect(other?.why?.rows[2]?.text).toBe(
      'Districts next door posted about school. So the chance goes up.',
    );
    // One of them gone remote, the other not listed: still not said two ways.
    const mixed: ClosingsFile = {
      ...A_CLOSINGS,
      days: A_CLOSINGS.days.map((group) => ({
        ...group,
        statuses: [2, 2, 2, 2],
        announced: [null, null, 8, null],
      })),
    };
    expect(chanceView(nightBefore({ closings: mixed }))?.why?.rows[2]?.text).toBe(
      'Districts next door posted about school. So the chance goes up.',
    );
    // Both on it, canceled: the timeline names them, the sum only the reason.
    expect(chanceView(nightBefore())?.why?.rows[2]?.text).toBe(
      'Districts next door closed. So the chance goes up.',
    );
    // How cold it feels at the bus hour is not the reason's: both are said.
    const colder: ForecastDetail = {
      ...B_DETAIL,
      why: {
        base: { kind: 'day_after', points: 25, live: false },
        reasons: [
          { kind: 'snow_stops', points: -8, at: at('2026-01-13T12:00:00Z') },
          { kind: 'cold', points: 6, feelsLike: -12 },
          { kind: 'sun', points: -5 },
          { kind: 'icy_roads', points: 4, inches: 8 },
        ],
      },
    };
    const tomorrow = B_OUTLOOK?.tomorrow;
    if (tomorrow?.state !== 'forecast' || B_OUTLOOK === null) throw new Error('no forecast');
    const outlook: Outlook = { ...B_OUTLOOK, tomorrow: { ...tomorrow, detail: colder } };
    expect(lines(chanceView(nextMorning({ outlook }))?.why ?? null)[2]).toBe(
      '+6 It will feel like 12 degrees below zero at the bus stop Wednesday morning. So the chance goes up.',
    );
  });
});

describe('the countdown', () => {
  const ny = 'America/New_York';

  it('counts hours and minutes, and says the day when it is half a day or more away', () => {
    const announce = at('2026-01-13T11:30:00Z');
    expect(chanceFormat.countdown(announce, at('2026-01-13T11:29:30Z'), ZONE)).toBe('in 1m');
    expect(chanceFormat.countdown(announce, at('2026-01-13T11:15:00Z'), ZONE)).toBe('in 15m');
    expect(chanceFormat.countdown(announce, at('2026-01-13T09:30:00Z'), ZONE)).toBe('in 2h');
    expect(chanceFormat.countdown(announce, at('2026-01-12T23:31:00Z'), ZONE)).toBe('in 11h 59m');
    expect(chanceFormat.countdown(announce, at('2026-01-12T23:30:00Z'), ZONE)).toBe(
      'Tuesday, in 12h',
    );
    expect(chanceFormat.countdown(announce, announce, ZONE)).toBeNull();
    expect(chanceFormat.countdown(announce, at('2026-01-13T12:00:00Z'), ZONE)).toBeNull();
  });

  it('runs across midnight, and names the day where the school is', () => {
    // 11:50 PM to 12:10 AM, Central.
    expect(
      chanceFormat.countdown(at('2026-01-13T06:10:00Z'), at('2026-01-13T05:50:00Z'), ZONE),
    ).toBe('in 20m');
    // 11:30 PM Tuesday in Kansas City is 12:30 AM Wednesday in New York.
    const late = at('2026-01-14T05:30:00Z');
    const morning = at('2026-01-13T12:00:00Z');
    expect(chanceFormat.countdown(late, morning, ZONE)).toBe('Tuesday, in 17h 30m');
    expect(chanceFormat.countdown(late, morning, ny)).toBe('Wednesday, in 17h 30m');
    // Across a change of clocks: real hours, not wall-clock ones.
    expect(
      chanceFormat.countdown(at('2026-03-08T12:00:00Z'), at('2026-03-08T06:00:00Z'), ZONE),
    ).toBe('in 6h');
  });
});

describe('the chart', () => {
  it('scales snow to 2 or 3 round steps, the range’s high end included', () => {
    expect(chartScale('snow_total', [0, 3, 7.5], 9)).toMatchObject({ max: 9, step: 3 });
    expect(chartScale('snow_total', [0, 3, 7.5], null)).toMatchObject({ max: 9, step: 3 });
    expect(chartScale('snow_total', [0, 1, 2], 3).ticks).toEqual([0, 1, 2, 3]);
    expect(chartScale('snow_total', [0, 0.4], null).ticks).toEqual([0, 0.5, 1]);
    expect(chartScale('snow_total', [0, 0], null).ticks).toEqual([0, 0.5, 1]);
    expect(chartScale('snow_total', [0, 14], 16).ticks).toEqual([0, 6, 12, 18]);
    expect(chartScale('snow_total', [0, 30], 40).ticks).toEqual([0, 15, 30, 45]);
    expect(chartScale('snow_total', [0, 3.1], 4.4).ticks).toEqual([0, 2, 4, 6]);
  });

  it('scales how cold it feels around 0 F, on the side the values are', () => {
    expect(chartScale('wind_chill', [-1, -8], null).ticks).toEqual([-10, -5, 0]);
    expect(chartScale('wind_chill', [-1, -2], null).ticks).toEqual([-10, -5, 0]);
    expect(chartScale('wind_chill', [4, 12], null).ticks).toEqual([0, 5, 10, 15]);
    expect(chartScale('wind_chill', [8, -8], null).ticks).toEqual([-10, 0, 10]);
    expect(chartScale('wind_chill', [-25, -31], null).ticks).toEqual([-40, -20, 0]);
    expect(chartScale('wind_chill', [-80, 60], null).ticks).toEqual([-100, 0, 100]);
  });

  it('keeps the times at its foot apart on each plot, however many bars it has', () => {
    const viewers = [ZONE, 'America/New_York'];
    for (const [count, viewer, plot] of [2, 5, 11, 17, MAX_BARS].flatMap((n) =>
      viewers.flatMap((zone) =>
        [NARROWEST_PLOT_PX, ...WIDER_PLOTS_PX].map((px) => [n, zone, px] as const),
      ),
    )) {
      const instants = Array.from(
        { length: count },
        (_, i) => new Date(Date.parse('2026-01-13T03:00:00Z') + i * 3_600_000),
      );
      const times = chartTimes({
        instants,
        step: 1,
        marks: count > 4 ? [3, 4, 1] : [1],
        isNow: true,
        zones: { school: ZONE, viewer },
        plot,
      });
      expect(times[0]).toMatchObject({ at: 0, label: chanceCopy.now });
      expect(times.at(-1)).toMatchObject({ at: count - 1, end: true });
      // A viewer elsewhere reads the school's zone after every time, as on the chart's words.
      const zoned = viewer !== ZONE;
      for (const time of times.slice(1)) expect(time.label.endsWith(`${NBSP}CT`)).toBe(zoned);
      // Each time's words, 40 px at most (70 with the zone), from its bar's left edge; the last
      // ends at the plot's.
      const slot = plot / count;
      const width = (time: { at: number }) =>
        time.at === 0 || !zoned ? TIME_LABEL_PX : TIME_LABEL_PX + ZONE_LABEL_PX;
      const boxes = times.map((time) =>
        time.end ? [plot - width(time), plot] : [time.at * slot, time.at * slot + width(time)],
      );
      for (let i = 1; i < boxes.length; i++) {
        expect((boxes[i]?.[0] ?? 0) - (boxes[i - 1]?.[1] ?? 0)).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('keeps the room of the announcement’s longest countdown, so its words never rewrap', () => {
    // Every view from the evening until 5 AM, with the 5:30 AM announcement still ahead.
    for (let minutes = 0; minutes < 7 * 60 + 55; minutes += 7) {
      const now = new Date(A_NOW.getTime() + minutes * 60_000);
      const view = chanceView(nightBefore({ now }));
      const row = view?.chart?.key.find((item) => item.mark === 'announces');
      if (row?.mark !== 'announces') throw new Error('no announcement on the chart');
      // Until the next view, five minutes on, and past it: never longer than the room kept.
      for (const later of [0, 5, 59]) {
        const words = view?.announces(new Date(now.getTime() + later * 60_000)) ?? '';
        expect(words.length).toBeLessThanOrEqual(row.widest.length);
      }
    }
  });

  it('lights only the heaviest snow’s own hours, and puts its end, never its start, under them', () => {
    // Heaviest 11 PM to 2 AM: the 12, 1 and 2 AM bars grew in those hours; the 11 PM bar did not.
    const early: ForecastDetail = {
      ...A_DETAIL,
      hours: A_DETAIL.hours === null ? null : { ...A_DETAIL.hours, heavy: { first: 3, last: 5 } },
    };
    const chart = chartView(early, A_NOW, HERE);
    expect(chart?.bars.flatMap((bar, i) => (bar.lit ? [i] : []))).toEqual([3, 4, 5]);
    expect(chart?.key[0]).toEqual({
      mark: 'heavy',
      text: `${chanceCopy.heaviest} 11${NBSP}PM to 2${NBSP}AM`,
    });
    // 2 AM under the last lit bar; nothing under the gray 11 PM bar where it starts, though the
    // snow starts there too, and nothing under the 12 AM bar, though it is a third hour.
    expect(chart?.times).toEqual([
      { at: 0, label: chanceCopy.now, end: false },
      { at: 5, label: `2${NBSP}AM`, end: false },
      { at: 10, label: `7${NBSP}AM`, end: true },
    ]);
    // A quiet bar never takes a time, but the first and the last always do.
    const instants = Array.from(
      { length: 11 },
      (_, i) => new Date(Date.parse('2026-01-13T03:00:00Z') + i * 3_600_000),
    );
    const times = chartTimes({
      instants,
      step: 1,
      marks: [3],
      quiet: [0, 3, 10],
      isNow: true,
      zones: HERE,
    });
    expect(times.map((time) => time.at)).toEqual([0, 6, 10]);
    const loud = chartTimes({ instants, step: 1, marks: [3], isNow: true, zones: HERE });
    expect(loud.map((time) => time.at)).toEqual([0, 3, 6, 10]);
  });

  it('draws a long night with a bar for every 2 or 3 hours, each a readable width', () => {
    expect([1, 18, 19, 36].map(hoursPerBar)).toEqual([1, 1, 2, 2]);
    // A storm across 30 hours, from 3 PM Monday to 9 PM Tuesday, heaviest 2 to 5 AM.
    const values = Array.from({ length: 30 }, (_, i) => Math.round(i * 3) / 10);
    const detail: ForecastDetail = {
      ...A_DETAIL,
      announcesAt: at('2026-01-13T11:30:00Z'),
      busesAt: at('2026-01-14T02:00:00Z'),
      hours: {
        kind: 'snow_total',
        start: at('2026-01-12T21:00:00Z'),
        values,
        range: { low: 8, high: 10 },
        heavy: { first: 12, last: 14 },
      },
    };
    const chart = chartView(detail, at('2026-01-12T21:10:00Z'), HERE);
    expect(chart?.step).toBe(2);
    expect(chart?.bars).toHaveLength(15);
    // Each bar at least 16 px of the narrowest plot, its bar 60% of that.
    expect((NARROWEST_PLOT_PX / (chart?.bars.length ?? 1)) * 0.6).toBeGreaterThanOrEqual(3);
    // Back from the bus hour, every second hour: the last bar is the bus hour's value.
    // On a scale to 12 inches, three steps of 4.
    expect(chart?.bars.at(-1)?.height).toBeCloseTo((8.7 / 12) * 120, 6);
    // Lit where a bar's own two hours of snowfall meet the heaviest, 2 to 5 AM: the 4 AM bar
    // (2 to 4 AM) and the 6 AM bar (4 to 6 AM); not the 2 AM bar, whose snow fell before.
    expect(chart?.bars.map((bar) => bar.lit)).toEqual(
      Array.from({ length: 15 }, (_, bar) => bar === 6 || bar === 7),
    );
    expect(chart?.key[0]).toEqual({
      mark: 'heavy',
      text: `${chanceCopy.heaviest} 2 to 5${NBSP}AM`,
    });
    // No time at the gray 2 AM bar; the last lit bar is not the key's 5 AM, so no mark there.
    expect(chart?.times.find((time) => time.at === 5)).toBeUndefined();
    expect(chart?.times.find((time) => time.label.startsWith('5'))).toBeUndefined();
    // The first hour drawn is 4 PM, an hour after the series starts: no "Now" there.
    expect(chart?.times[0]).toEqual({ at: 0, label: `4${NBSP}PM`, end: false });
    // The announcement at 5:30 AM: 14.5 hours into the series, 13.5 past the first bar's hour.
    expect(chart?.announces).toBe(6.75);
  });

  it('starts from this hour: the hours gone by are not the night ahead', () => {
    const later = chartView(A_DETAIL, at('2026-01-13T05:30:00Z'), HERE);
    expect(later?.bars).toHaveLength(9);
    expect(later?.times[0]).toEqual({ at: 0, label: chanceCopy.now, end: false });
    expect(later?.bars.map((bar) => bar.lit)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      false,
      false,
    ]);
    // In the heaviest hours already: lit from now, the key still the whole of them.
    const during = chartView(A_DETAIL, at('2026-01-13T09:10:00Z'), HERE);
    expect(during?.bars.map((bar) => bar.lit)).toEqual([true, true, true, false, false]);
    expect(during?.key[0]).toEqual({
      mark: 'heavy',
      text: `${chanceCopy.heaviest} 2 to 5${NBSP}AM`,
    });
    // After them: no lit bars, and no key row.
    const after = chartView(A_DETAIL, at('2026-01-13T12:10:00Z'), HERE);
    expect(after?.bars.some((bar) => bar.lit)).toBe(false);
    expect(after?.key.map((row) => row.mark)).toEqual(['end']);
    // Two hours left draw two bars; the bus hour alone is no chart.
    expect(chartView(A_DETAIL, at('2026-01-13T12:30:00Z'), HERE)?.bars).toHaveLength(2);
    expect(chartView(A_DETAIL, at('2026-01-13T13:30:00Z'), HERE)).toBeNull();
    expect(chartView({ ...A_DETAIL, hours: null }, A_NOW, HERE)).toBeNull();
    // An announcement outside the night drawn has no line, and no row in the key.
    const before = chartView({ ...A_DETAIL, announcesAt: at('2026-01-13T01:30:00Z') }, A_NOW, HERE);
    expect(before?.announces).toBeNull();
    expect(before?.key.map((row) => row.mark)).toEqual(['heavy', 'end']);
    const west = { school: 'America/Los_Angeles', viewer: 'America/Los_Angeles' };
    expect(chartView(B_DETAIL, B_NOW, west)?.title).toBe(chanceCopy.coldTonight);
    const berlin = { school: 'Europe/Berlin', viewer: 'Europe/Berlin' };
    expect(chartView(B_DETAIL, B_NOW, berlin)?.title).toBe(chanceCopy.coldTitle);
  });
});

describe('district names', () => {
  it('says a district as a family does', () => {
    expect(shortDistrictName('Shawnee Mission Public Schools')).toBe('Shawnee Mission');
    expect(shortDistrictName('Blue Valley')).toBe('Blue Valley');
    expect(shortDistrictName('Lee County Schools')).toBe('Lee County');
    expect(shortDistrictName('Kansas City 33 School District')).toBe('Kansas City 33');
    expect(shortDistrictName('Center Joint Unified School District')).toBe('Center');
    expect(shortDistrictName('Independence School District')).toBe('Independence');
    expect(shortDistrictName('Katy ISD')).toBe('Katy');
    expect(shortDistrictName('Public Schools')).toBe('Public Schools');
    // Missouri's numbers, kept only where another district of the state reads the same.
    expect(shortDistrictName('Hickman Mills C-1')).toBe('Hickman Mills');
    expect(shortDistrictName('Wheaton R-III')).toBe('Wheaton');
    expect(shortDistrictName('Blue Springs R-IV', false, 'MO')).toBe('Blue Springs');
    expect(shortDistrictName("Lee's Summit R-VII", false, 'MO')).toBe("Lee's Summit");
    expect(shortDistrictName('North Kansas City 74', false, 'MO')).toBe('North Kansas City');
    expect(shortDistrictName('Kansas City 33', false, 'MO')).toBe('Kansas City');
    expect(shortDistrictName('Grandview C-4', true, 'MO')).toBe('Grandview C-4');
    // New York's central school districts, and Montana's K-12 schools.
    expect(shortDistrictName('Dolgeville Central School District', false, 'NY')).toBe('Dolgeville');
    expect(shortDistrictName('Baker K-12 Schools', false, 'MT')).toBe('Baker');
    expect(shortDistrictName('Rocklin Unified')).toBe('Rocklin');
    expect(shortDistrictName('Flagstaff Unified District (4192)')).toBe('Flagstaff');
    expect(shortDistrictName('School District No. 1 in the county of Denver and State')).toBe(
      'Denver',
    );
  });

  it('never leaves a kind of district for its name, and gives its number only where needed', () => {
    // The whole of the kind goes, not its last words: never "Indian Prairie Community Unit".
    expect(shortDistrictName('Indian Prairie Community Unit School District 204')).toBe(
      'Indian Prairie',
    );
    expect(shortDistrictName('Indian Prairie CUSD 204')).toBe('Indian Prairie');
    expect(shortDistrictName('Joliet PSD 86')).toBe('Joliet');
    expect(shortDistrictName('Woodlawn Unit School District 209')).toBe('Woodlawn');
    expect(shortDistrictName('Acalanes Union High')).toBe('Acalanes');
    expect(shortDistrictName('Amityville Union Free School District')).toBe('Amityville');
    expect(shortDistrictName('Ada Exempted Village')).toBe('Ada');
    expect(shortDistrictName('Harwood Unified Union School District #60')).toBe('Harwood');
    expect(shortDistrictName('Anderson Community School Corp')).toBe('Anderson');
    // Where another district of the state says the same words: its number, or its whole name.
    expect(shortDistrictName('Hinsdale Township HSD 86', true)).toBe('Hinsdale 86');
    expect(shortDistrictName('Hinsdale CCSD 181', true)).toBe('Hinsdale 181');
    expect(shortDistrictName('Weld County School District No. Re-4', true)).toBe(
      'Weld County Re-4',
    );
    expect(shortDistrictName('Corning Union High', true)).toBe('Corning Union High');
    expect(shortDistrictName('Yuma Union High School District (4507)', true)).toBe(
      'Yuma Union High',
    );
    expect(shortDistrictName('Franklin Regional School District', true, 'PA')).toBe(
      'Franklin Regional',
    );
    expect(shortDistrictName('Midway ISD', true, 'TX')).toBe('Midway ISD');
    // A name that is nothing but its kind and its number: the number's district.
    expect(shortDistrictName('Community Unit School District 300')).toBe('District 300');
    expect(shortDistrictName('Cusd 300')).toBe('District 300');
    expect(shortDistrictName('Township High School District 211')).toBe('District 211');
    expect(shortDistrictName('Township HSD 214')).toBe('District 214');
    expect(shortDistrictName('Community Unit School District No 196')).toBe('District 196');
    // Without a number, a name that is nothing but its kind stays whole.
    expect(shortDistrictName('Community Unit School District')).toBe(
      'Community Unit School District',
    );
    for (const name of [
      'Indian Prairie Community Unit School District 204',
      'Township High School District 211',
      'Community Unit School District 300',
      'Rich Township HSD 227',
      'Bluford Unit School District 318',
      'Lake Region Union High School District #24',
    ]) {
      for (const alike of [false, true]) {
        expect(shortDistrictName(name, alike)).not.toMatch(
          /(?:Community|Unit|Union High|Township High|High|CUSD|HSD|PSD)(?: \S+)?$/,
        );
      }
    }
    // Where no other district of the state reads the same, nothing of its kind.
    for (const [name, state] of [
      ['Beaver River Central School District', 'NY'],
      ['Bellmore-Merrick Central High School District', 'NY'],
      ['Ennis K-12 Schools', 'MT'],
      ['Monomoy Regional School District', 'MA'],
      ['Gila County Regional School District (87600)', 'AZ'],
      ['Springboro Community City', 'OH'],
    ] as const) {
      expect(shortDistrictName(name, false, state)).not.toMatch(
        /(?:Community|Central|High|K-12|Regional|City)$/,
      );
    }
  });
});

describe('districts next door, told apart', () => {
  const naming = (shown: string, state: string, alike = false): DistrictNaming => ({
    shown,
    state,
    alike,
  });
  /** The names said for `next`, the districts next door, where the school's own is `own`. */
  function told(own: DistrictNaming, next: readonly DistrictNaming[]): (string | null)[] {
    const names: Names = { ...NAMES, naming: (district) => next[district] ?? null };
    const mine = shortDistrictName(own.shown, own.alike, own.state);
    const nameOf = toldApart(names, mine, own.state, [...next.keys()]);
    return [...next.keys()].map(nameOf);
  }

  it('says the state of one in another state that reads as the school’s own district or as another', () => {
    // Driggs, Idaho, and Jackson, Wyoming, 3 miles apart across the state line.
    const idaho = naming('Teton County District', 'ID');
    const wyoming = naming('Teton County School District #1', 'WY');
    expect(told(idaho, [wyoming, naming('Fremont County Joint District', 'ID')])).toEqual([
      'Teton County in Wyoming',
      'Fremont County',
    ]);
    expect(told(wyoming, [idaho])).toEqual(['Teton County in Idaho']);
    // Texarkana, Texas and Arkansas, next door to a third district: only the one away says it.
    expect(
      told(naming('Liberty-Eylau ISD', 'TX'), [
        naming('Texarkana ISD', 'TX'),
        naming('Texarkana School District', 'AR'),
      ]),
    ).toEqual(['Texarkana', 'Texarkana in Arkansas']);
    expect(told(naming('Texhoma', 'OK'), [naming('Texhoma ISD', 'TX')])).toEqual([
      'Texhoma in Texas',
    ]);
    // Kansas City, Kansas, next door to Kansas City, Missouri.
    expect(told(naming('Kansas City', 'KS'), [naming('Kansas City 33', 'MO')])).toEqual([
      'Kansas City in Missouri',
    ]);
  });

  it('says more of the name of one in the same state, its state’s id last', () => {
    // Arizona's charter districts, whose names differ only by the state's id.
    const basis = (id: string): DistrictNaming =>
      naming(`BASIS Charter Schools Inc. (${id})`, 'AZ', true);
    expect(told(basis('6361'), [basis('81078'), basis('90508')])).toEqual([
      'BASIS Charter Schools Inc. (81078)',
      'BASIS Charter Schools Inc. (90508)',
    ]);
    expect(
      told(naming('Mesa Unified District (4235)', 'AZ'), [basis('81078'), basis('90508')]),
    ).toEqual(['BASIS Charter Schools Inc. (81078)', 'BASIS Charter Schools Inc. (90508)']);
    // Its number, where the build did not find the two alike.
    expect(
      told(naming('Hinsdale Township HSD 86', 'IL'), [naming('Hinsdale CCSD 181', 'IL')]),
    ).toEqual(['Hinsdale 181']);
    // Already told apart: as they are.
    expect(
      told(naming('Hinsdale Township HSD 86', 'IL', true), [
        naming('Hinsdale CCSD 181', 'IL', true),
      ]),
    ).toEqual(['Hinsdale 181']);
    // A name nothing tells from the school's own district: not said.
    expect(told(naming('Midway ISD', 'TX', true), [naming('Midway ISD', 'TX', true)])).toEqual([
      null,
    ]);
  });

  it('never names one as the school’s own district or another, in the timeline or the sum', () => {
    // A Driggs family: Teton County, Wyoming, canceled; so did Olathe.
    const names: Names = {
      ...NAMES,
      naming: (district) =>
        [
          naming('Teton County District', 'ID'),
          naming('Teton County School District #1', 'WY'),
          naming('Olathe', 'KS'),
        ][district] ?? null,
    };
    const view = chanceView(
      nightBefore({ district: 'Teton County', state: 'ID', names, closings: null }),
    );
    expect(view?.why?.rows[0]?.text).toMatch(/^This chance comes from Teton County’s /);
    expect(view?.why?.rows[2]?.text).toBe(
      'Next door, Teton County in Wyoming and Olathe closed. So the chance goes up.',
    );
    const listed = chanceView(nightBefore({ district: 'Teton County', state: 'ID', names }));
    expect(listed?.moments.map((moment) => moment.text)).toEqual([
      'Teton County in Wyoming canceled Tuesday',
      'Olathe canceled Tuesday',
    ]);
  });
});

describe('few local records', () => {
  /** Tuesday's forecast of A_OUTLOOK, its base `thin` as given, on a day whose reasons are given. */
  function outlook(thin: boolean, reasons: readonly Reason[]): NonNullable<Outlook> {
    const night = nightOutlook({ ...A_DETAIL, thin });
    const tomorrow = night?.tomorrow;
    if (night === null || tomorrow?.state !== 'forecast') throw new Error('no forecast');
    return { ...night, tomorrow: { ...tomorrow, reasons } };
  }

  it('never says there are few local records, on an alert day or a calm one: the view is the one with local records (the owner, Nov 30)', () => {
    const days: readonly (readonly Reason[])[] = [
      [0, 2],
      [],
      [Reason.winter_storm],
      [Reason.extreme_cold],
    ];
    for (const reasons of days) {
      const thin = chanceView(nightBefore({ outlook: outlook(true, reasons) }));
      expect(thin).toMatchObject({ number: '64', meaning: 'Chance of no school Tuesday' });
      expect(thin).not.toHaveProperty('fewRecords');
      // Compared as text, as the view holds functions made anew for each.
      const plain = chanceView(nightBefore({ outlook: outlook(false, reasons) }));
      expect(JSON.stringify(thin)).toBe(JSON.stringify(plain));
      expect(JSON.stringify(thin)).not.toMatch(/few local|not many past/iu);
    }
  });
});
