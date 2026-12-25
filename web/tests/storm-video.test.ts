/**
 * The storm videos (video/): the day's record read into lights in their true order, the counts
 * that are the lights, the clock's pace, the beats, the camera, lights drawn as the approved
 * storm card draws them. Every day, school and place here is made up.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { runInNewContext } from 'node:vm';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAP_DAY_TURN } from '../src/data/map-day';
import { aimOf, closest, holds } from '../video/aim.ts';
import { CLOSEST, RUNG, SCREEN, between, fit, onScreen, rungs } from '../video/camera.ts';
import { count } from '../video/count.ts';
import { dayIn, mayTurn } from '../video/day.ts';
import type { Job } from '../video/design.ts';
import { coreOf, drawLights } from '../video/lights.ts';
import { litOn } from '../video/lit.ts';
import { PLACES, REGIONS, placeOf, stateOf } from '../video/place.ts';
import {
  BLANK_MINUTES,
  CLOSED,
  LATE,
  TURN,
  isDay,
  minuteOn,
  offsetOf,
  onOneClock,
  readDay,
  settle,
} from '../video/record.ts';
import type { Change } from '../video/record.ts';
import { opened } from '../video/plan-day.ts';
import { holdZones } from '../video/open.ts';
import { Unread, dayFile, kept, readPoints, wasQuiet } from '../video/site.ts';
import {
  FPS,
  TURN_WAIT,
  beatFrames,
  builds,
  burstsOf,
  oneByOne,
  pace,
  tell as storyOf,
} from '../video/story.ts';
import type { Story } from '../video/story.ts';
import { timing } from '../video/timing.ts';
import {
  ADDRESS,
  REWIND,
  WHYS,
  clockLetters,
  clockText,
  dateText,
  closedWords,
  dayWords,
  labelWords,
  numberText,
  secondWords,
  weekdayText,
} from '../video/words.ts';

/** The story of a day that has one. */
function tell(...given: Parameters<typeof storyOf>): Story {
  const story = storyOf(...given);
  if (story === null) throw new Error('no school is in this story');
  return story;
}

const DAY = '2027-02-03';
const stamp = { generated_on: '2026-10-14', schools: 100, districts: 9 };

/** A day's file: each school with its [minute, status, reason] changes. */
function dayOf(
  schools: Record<number, [minute: number, status: number | null, reason?: number][]>,
): Record<string, unknown> {
  const entries = Object.entries(schools).map(([school, changes]) => ({
    school: Number(school),
    changes,
  }));
  let previous = -1;
  return {
    schema_version: 1,
    day: DAY,
    generated_at: `${DAY}T23:00:00Z`,
    directory: stamp,
    final: true,
    gaps: entries.map(({ school }) => {
      const gap = school - previous - 1;
      previous = school;
      return gap;
    }),
    counts: entries.map(({ changes }) => changes.length),
    minutes: entries.flatMap(({ changes }) => changes.map(([minute]) => minute)),
    statuses: entries.flatMap(({ changes }) => changes.map(([, status]) => status)),
    reasons: entries.flatMap(({ changes }) => changes.map(([, , reason]) => reason ?? null)),
  };
}

const change = (school: number, minute: number, status: Change['status']): Change => ({
  school,
  minute,
  status,
});
const spot = (school: number): { lon: number; lat: number } => ({
  lon: -90 + school / 10,
  lat: 40 + school / 20,
});

/** Thirty made-up schools: a few the evening before, then two waves in the morning. */
const waves: Change[] = [
  ...[0, 1, 2].map((s) => change(s, -300 + s * 40, CLOSED)),
  ...Array.from({ length: 15 }, (_, i) => change(3 + i, 310, CLOSED)),
  ...Array.from({ length: 12 }, (_, i) => change(18 + i, 340, LATE)),
];

describe('the day the video reads', () => {
  it('reads each school and its changes', () => {
    const record = readDay(dayOf({ 4: [[-120, 1]], 9: [[300, 1], [330, 0]] })); // prettier-ignore
    expect(record.day).toBe(DAY);
    expect(record.runs).toMatchObject([
      { school: 4, changes: [{ minute: -120, status: LATE }] },
      {
        school: 9,
        changes: [
          { minute: 300, status: LATE },
          { minute: 330, status: CLOSED },
        ],
      },
    ]);
  });

  it('refuses a file that does not hold together', () => {
    const good = dayOf({ 4: [[-120, 1]] });
    expect(() => readDay(null)).toThrow(/does not read/);
    expect(() => readDay({ ...good, schema_version: 2 })).toThrow(/schema_version/);
    expect(() => readDay({ ...good, day: '2027-02-30' })).toThrow(/day/);
    expect(() => readDay({ ...good, counts: [2] })).toThrow(/fewer changes/);
    expect(() =>
      readDay({ ...good, minutes: [1, 2], statuses: [0, 1], reasons: [null, null] }),
    ).toThrow(/more changes/);
    expect(() => readDay({ ...good, statuses: ['closed'] })).toThrow(/status/);
    expect(() => readDay(dayOf({ 100: [[0, 0]] }))).toThrow(/not in the directory/);
    expect(() => readDay(dayOf({ 1: [[9, 0], [3, 1]] }))).toThrow(/out of order/); // prettier-ignore
  });

  it('keeps a light on through a short gap in the reading, and no longer one', () => {
    const over = (dark: number): (number | null)[] =>
      settle([
        { minute: 0, status: 0 },
        { minute: 10, status: null },
        { minute: 10 + dark, status: 1 },
      ]).map(({ status }) => status);
    expect(over(BLANK_MINUTES)).toEqual([CLOSED, LATE]);
    expect(over(BLANK_MINUTES + 1)).toEqual([CLOSED, null, LATE]);
  });

  it('keeps a light on that was lost after midnight and comes back the same', () => {
    const same = [
      { minute: -200, status: 0 },
      { minute: 26, status: null },
      { minute: 700, status: 0 },
    ];
    expect(settle(same)).toEqual([{ minute: -200, status: CLOSED }]);
    // Dark from the morning on, it was taken back, whatever came later.
    const morning = same.map((raw) => (raw.minute === 26 ? { ...raw, minute: 370 } : raw));
    expect(settle(morning)).toHaveLength(3);
  });

  it('keeps a status that changed over a gap, and a light taken back for good', () => {
    expect(
      settle([
        { minute: 0, status: 1 },
        { minute: 10, status: null },
        { minute: 15, status: 0 },
        { minute: 90, status: null },
      ]),
    ).toEqual([
      { minute: 0, status: LATE },
      { minute: 15, status: CLOSED },
      { minute: 90, status: null },
    ]);
  });

  it('lights no remote or early dismissal day', () => {
    const record = readDay(dayOf({ 1: [[0, 2]], 2: [[0, 3]], 3: [[0, 0], [5, 2]] })); // prettier-ignore
    expect(record.runs).toMatchObject([
      {
        school: 3,
        changes: [
          { minute: 0, status: CLOSED },
          { minute: 5, status: null, turned: true },
        ],
      },
    ]);
  });

  it('keeps the word that a dark school went remote', () => {
    // Late until 400, dark by itself, and only later remote.
    const word = readDay(dayOf({ 1: [[300, 1], [400, null], [440, 2], [500, 2]] })); // prettier-ignore
    expect(word.runs[0]?.changes).toEqual([
      { minute: 300, status: LATE },
      { minute: 400, status: null },
      { minute: 440, status: null, turned: true },
    ]);
    // One the map never showed in this day's colors has no run for it.
    expect(readDay(dayOf({ 1: [[-700, 1], [-600, null], [300, 2]] })).runs).toEqual([]); // prettier-ignore

    // So three of twenty late starts that go dark first and then remote are no late starts.
    const schools = Array.from({ length: 20 }, (_, school) => [
      school,
      school < 3 ? [[300, 1], [400, null], [440, 2]] : [[300, 1]], // prettier-ignore
    ]);
    const { runs } = readDay(dayOf(Object.fromEntries(schools) as Parameters<typeof dayOf>[0]));
    const changes = runs
      .flatMap(({ school, changes: own }) => own.map((one) => ({ school, ...one })))
      .sort((a, b) => a.minute - b.minute);
    expect(tell(changes, spot)).toMatchObject({ lead: LATE, closed: 0, late: 17 });
  });

  it('lights a school only while the map can show its day', () => {
    const from = TURN - 1440;
    expect(TURN).toBe(MAP_DAY_TURN.hour * 60 + MAP_DAY_TURN.minute);
    const record = readDay(
      dayOf({
        // Put up two days ahead, and changed on the way: on as the map turns to the day.
        1: [[-2000, 1], [-900, 0]],
        // Put up early and taken back before the map got there.
        2: [[-1500, 0], [-700, null]],
        // Taken back before, and said again after.
        3: [[-1500, 0], [-700, null], [-200, 1], [400, null]],
        // The minute itself, and the last one.
        4: [[from, 0], [TURN - 1, null]],
        // Put up once the map shows the day after: tomorrow's closing under today's date.
        5: [[TURN, 0]],
        6: [[23 * 60, 0]],
      }),
    ); // prettier-ignore
    expect(record.runs).toMatchObject([
      { school: 1, changes: [{ minute: from, status: CLOSED }] },
      { school: 3, changes: [{ minute: -200, status: LATE }, { minute: 400, status: null }] },
      { school: 4, changes: [{ minute: from, status: CLOSED }, { minute: TURN - 1, status: null }] },
    ]); // prettier-ignore
    expect(record.runs.map(({ changes }) => changes.length)).toEqual([1, 2, 2]);
  });

  it('lights no school that gives a cause other than the weather', () => {
    const storm = 0;
    const [heat, power, unnamed] = [6, 7, 8];
    const record = readDay(
      dayOf({
        1: [[0, 0, storm]],
        2: [[0, 0, heat]],
        3: [[0, 1, power]],
        4: [[0, 0, unnamed]],
        // Closed for the storm, then for the power: dark from there, and no gap in the reading.
        5: [[0, 0], [60, 0, power], [80, 0]],
        6: [[0, 0, 5]],
      }),
    ); // prettier-ignore
    expect(record.runs.map(({ school }) => school)).toEqual([1, 5, 6]);
    expect(record.runs[1]?.changes).toMatchObject([
      { minute: 0, status: CLOSED },
      { minute: 60, status: null, turned: true },
      { minute: 80, status: CLOSED },
    ]);
    const good = dayOf({ 4: [[-120, 1]] });
    expect(() => readDay({ ...good, reasons: undefined })).toThrow(/reasons/);
    expect(() => readDay({ ...good, reasons: [] })).toThrow(/reasons differ/);
    expect(() => readDay({ ...good, reasons: ['ice'] })).toThrow(/a reason/);
  });

  it('keeps apart who closed for something else, and the weather a school names', () => {
    const [storm, flood, power] = [0, 3, 7];
    const record = readDay(
      dayOf({
        1: [[0, 0, power], [90, 0, power]],
        // Remote for a power cut is no closing.
        2: [[0, 2, power]],
        3: [[0, 1], [60, 0, flood], [90, 0]],
        4: [[0, 0, storm], [TURN, 0, power]],
        5: [[0, 0]],
      }),
    ); // prettier-ignore
    expect(record.others).toEqual([{ school: 1, minute: 0 }]);
    expect(record.runs.map(({ school, cause }) => [school, cause])).toEqual([
      [3, flood],
      [4, storm],
      [5, null],
    ]);
  });

  it('is told the same however late it is read', () => {
    // Lost after midnight, and back only once the map shows the next day: not back in this one.
    const lost: [number, number | null][] = [[-200, 0], [26, null]]; // prettier-ignore
    const early = readDay(dayOf({ 1: lost, 2: [[TURN - 10, 0]] })).runs;
    const late = readDay(
      dayOf({ 1: [...lost, [TURN, 0]], 2: [[TURN - 10, 0], [TURN + 5, null]] }),
    ).runs; // prettier-ignore
    expect(late.map(({ changes }) => changes)).toEqual(early.map(({ changes }) => changes));
    expect(early[0]?.changes.at(-1)).toMatchObject({ minute: 26, status: null });
  });

  it('knows when it was written, on any clock', () => {
    const { written } = readDay({ ...dayOf({ 4: [[-120, 1]] }), generated_at: `${DAY}T12:30:00Z` });
    expect(minuteOn(written, DAY, 'America/New_York')).toBe(7 * 60 + 30);
    expect(minuteOn(written, DAY, 'America/Chicago')).toBe(6 * 60 + 30);
    expect(() => readDay({ ...dayOf({ 4: [[-120, 1]] }), generated_at: 'soon' })).toThrow(
      /generated_at/,
    );
  });

  it('puts two time zones in their true order', () => {
    const { runs } = readDay(dayOf({ 1: [[360, 0]], 2: [[330, 0]] }));
    const zone = (school: number): string =>
      school === 1 ? 'America/New_York' : 'America/Chicago';
    expect(onOneClock({ day: DAY, runs }, zone, 'America/New_York')).toEqual([
      change(1, 360, CLOSED),
      change(2, 390, CLOSED),
    ]);
    expect(offsetOf('America/New_York', DAY)).toBe(-300);
    expect(offsetOf('America/New_York', '2027-05-03')).toBe(-240);
  });

  it('knows a day from a string', () => {
    expect(isDay('2026-12-15')).toBe(true);
    expect(isDay('2026-13-15')).toBe(false);
    expect(isDay('Dec 15')).toBe(false);
  });
});

describe('the directory the video reads', () => {
  it('reads each school’s place and district', () => {
    const bytes = Buffer.alloc(16 + 13 * 2);
    bytes.write('SLPT', 0, 'latin1');
    bytes.writeUInt16LE(1, 4);
    bytes.writeUInt16LE(13, 6);
    bytes.writeUInt32LE(2, 8);
    bytes.writeInt32LE(-90_500_000, 16);
    bytes.writeInt32LE(41_250_000, 20);
    bytes.writeUInt32LE(7, 24);
    bytes.writeUInt32LE(0xffffffff, 29 + 8);
    const read = readPoints(bytes, { ...stamp, schools: 2 });
    expect([...read.lngLat.slice(0, 2)]).toEqual([-90.5, 41.25]);
    expect([...read.district]).toEqual([7, -1]);
    expect(() => readPoints(bytes, stamp)).toThrow(/do not read/);
  });
});

describe('the files the video reads', () => {
  const good = Buffer.from('{"ids": []}');
  const hash = createHash('sha256').update(good).digest('hex').slice(0, 10);
  const path = `schools/meta.${hash}.json`;
  const page = '<!doctype html><title>Sign in</title>';
  let cache = '';
  let said = '';
  const answers = (...given: (Buffer | string | number)[]): ReturnType<typeof vi.fn> => {
    const fetched = vi.fn(() => {
      const next = given.length > 1 ? given.shift() : given[0];
      return Promise.resolve(
        typeof next === 'number'
          ? new Response('', { status: next })
          : new Response(new Uint8Array(Buffer.from(next ?? ''))),
      );
    });
    vi.stubGlobal('fetch', fetched);
    return fetched;
  };
  /** Runs `work` with its waits over at once. */
  const hurried = async <T>(work: () => Promise<T>): Promise<T> => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const done = work();
    done.catch(() => undefined);
    await vi.runAllTimersAsync();
    return done;
  };

  beforeEach(() => {
    cache = mkdtempSync(join(tmpdir(), 'storm-video-'));
    said = '';
    vi.spyOn(process.stderr, 'write').mockImplementation((line) => {
      said += String(line);
      return true;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    rmSync(cache, { recursive: true });
  });

  it('keeps a file of the directory only when it is the one its name says', async () => {
    const fetched = answers(page, good);
    expect(await hurried(() => kept(cache, path))).toEqual(good);
    expect(said).toContain(path);
    expect(said).toMatch(/not the file its name says/);
    expect(readdirSync(cache)).toEqual([`meta.${hash}.json`]);
    // Kept, it is not asked for again.
    await kept(cache, path);
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it('asks again for a kept file that went bad, and says which one never came', async () => {
    writeFileSync(join(cache, `meta.${hash}.json`), page);
    answers(good);
    expect(await kept(cache, path)).toEqual(good);
    answers(page);
    rmSync(join(cache, `meta.${hash}.json`));
    await expect(hurried(() => kept(cache, path))).rejects.toThrow(path);
    expect(readdirSync(cache)).toEqual([]);
  });

  it('says a day has no record only when the site says so', async () => {
    const none = answers(404);
    await expect(dayFile(DAY)).rejects.toThrow(`the site has no record of ${DAY}`);
    expect(none).toHaveBeenCalledTimes(1);
    const silent = answers(503);
    await expect(hurried(() => dayFile(DAY))).rejects.toThrow(/does not answer.*try again/);
    expect(silent).toHaveBeenCalledTimes(3);
    expect(said).toContain(`days/${DAY}.json did not read (the answer was 503)`);
    answers(page);
    const wrong = await hurried(() => dayFile(DAY)).catch((error: unknown) => error);
    expect(((wrong as Error).cause as Error).message).toContain(`days/${DAY}.json`);
  });

  it('takes a day without a record for a quiet one only when the site says that too', async () => {
    const list = (written: string, ...days: string[]): string =>
      JSON.stringify({ generated_at: written, days: days.map((day) => ({ day })) });
    const NOW = Date.parse(`${DAY}T23:40:00Z`);
    const open = (): Promise<never> => dayFile(DAY) as Promise<never>;
    const plan = (...given: (string | number)[]): ReturnType<typeof opened> => {
      answers(...given);
      return opened(DAY, NOW, { open, quiet: wasQuiet });
    };
    // Written at 6:35 PM ET that day, after the map had turned everywhere.
    expect(await plan(404, list(`${DAY}T23:35:00Z`, '2027-02-02'))).toBeNull();
    // A day to come, or one that is not over; a file that is only gone for now; no list at all.
    const why = `the site has no record of ${DAY}`;
    await expect(plan(404, list(`${DAY}T23:25:00Z`, '2027-02-02'))).rejects.toThrow(why);
    await expect(plan(404, list('2027-01-20T12:00:00Z'))).rejects.toThrow('the right day');
    await expect(plan(404, list(`${DAY}T23:35:00Z`, DAY, '2027-02-02'))).rejects.toThrow(why);
    await expect(plan(404, 404)).rejects.toThrow('index.json is not there');
  });

  it('says that a file may be gone only while the site publishes', async () => {
    answers(404);
    const gone = await kept(cache, path).catch((error: unknown) => error);
    expect(gone).toBeInstanceOf(Unread);
    expect((gone as Error).message).toContain('again in a few minutes');
  });

  it('stops when the clock of many schools is not known', () => {
    const runs = Array.from({ length: 200 }, (_, school) => ({ school }));
    const known = (from: number) => ({
      zoneOf: (school: number) => (school < from ? null : 'America/New_York'),
    });
    expect(() => {
      holdZones(runs, known(2));
    }).not.toThrow();
    expect(() => {
      holdZones(runs, known(3));
    }).toThrow('time zones of 3 of the day');
  });
});

describe('the place', () => {
  it('knows the country, a state by name or code, and a region', () => {
    expect(placeOf('us').name).toBe('United States');
    expect(placeOf('MI')).toEqual(placeOf('Michigan'));
    expect([...placeOf('west virginia').states]).toEqual(['WV']);
    expect(placeOf('Great Lakes').name).toBe('The Great Lakes');
    expect(placeOf('the Midwest')).toEqual(placeOf('midwest'));
    for (const dc of ['DC', 'Washington, D.C.', 'washington dc', 'District of Columbia']) {
      expect([...placeOf(dc).states]).toEqual(['DC']);
    }
    expect(() => placeOf('Atlantis')).toThrow(/no place named/);
  });

  it('says why a place has no video', () => {
    for (const away of ['Hawaii', 'AK']) expect(() => placeOf(away)).toThrow(/does not cover it/);
    expect(() => placeOf('New York City')).toThrow(/try new-york/);
    // Its number would count whole states it is only a part of.
    expect(() => placeOf('Appalachia')).toThrow(/counts whole ones/);
    expect(PLACES.map(({ name }) => name)).not.toContain('Appalachia');
  });

  it('names only states of the map in its regions', () => {
    const all = placeOf('us').states;
    expect(all.size).toBe(49);
    for (const { states } of Object.values(REGIONS)) {
      expect(states.filter((state) => !all.has(state))).toEqual([]);
    }
  });

  it('finds a school’s state by its id, or by where it stands', () => {
    const shape = { name: 'Ohio', rings: [[-10, 0, 0, 0, 0, 10, -10, 10]] };
    expect(stateOf('260000100001', 0, 0, [])).toBe('MI');
    expect(stateOf('Z1234567', -5, 5, [shape])).toBe('OH');
    expect(stateOf('Z1234567', 5, 5, [shape])).toBeNull();
    // A Bureau of Indian Education school's id names no state, and a coast is drawn roughly.
    expect(stateOf('590000100001', -5, 5, [shape])).toBe('OH');
    expect(stateOf('Z1234567', 0.1, 10.1, [shape])).toBe('OH');
  });
});

describe('the story', () => {
  it('ends at the first minute the most schools were closed, whatever the late ones do', () => {
    const turned = [change(20, 400, CLOSED), change(21, 400, null), change(22, 500, null)];
    expect(tell([...waves, ...turned], spot)).toMatchObject({ end: 400, closed: 19, late: 10 });
  });

  it('is about the late schools on a day that is mostly late', () => {
    const late = waves.map(({ school, minute }) =>
      change(school, minute, school < 5 ? CLOSED : LATE),
    );
    expect(tell([...late, change(40, 500, CLOSED), change(6, 500, null)], spot)).toMatchObject({
      lead: LATE,
      end: 340,
      closed: 5,
      late: 25,
    });
  });

  it('counts what is lit at its end, and nothing after it', () => {
    const story = tell([...waves, change(0, 600, null), change(99, 700, CLOSED)], spot);
    expect(story).toMatchObject({ start: -300, end: 340, closed: 18, late: 12 });
    expect(story.schools).toHaveLength(30);
    expect(story.schools[3]).toEqual(spot(3));
  });

  it('keeps the schools around it apart, up to its end', () => {
    const story = tell(waves, spot, [change(50, 0, CLOSED), change(51, 900, CLOSED)]);
    expect(story.around.schools).toEqual([spot(50)]);
    expect(story.closed + story.late).toBe(30);
  });

  it('is told by noon, or whole on a day with nothing before', () => {
    const late = [change(40, 1200, CLOSED), change(41, 1210, CLOSED)];
    const told = tell([...waves, ...late], spot);
    expect(told.end).toBeLessThanOrEqual(720);
    expect(told.closed + told.late).toBe(30);
    expect(tell(late, spot).closed).toBe(2);
  });

  it('has no story where nothing is lit at its end', () => {
    expect(storyOf([], spot)).toBeNull();
    // Late, and by the time that is settled all of them are remote.
    const gone = [1, 2].map((n): Change => ({ ...change(n, 420, null), turned: true }));
    expect(storyOf([change(1, 360, LATE), change(2, 361, LATE), ...gone], spot)).toBeNull();
    expect(storyOf([change(1, 360, LATE), change(2, 361, LATE)], spot)?.late).toBe(2);
  });

  describe('on a day that is mostly late', () => {
    /** Thirty late at 340, after two at 0. */
    const late = [
      ...[0, 1].map((s) => change(s, 0, LATE)),
      ...Array.from({ length: 28 }, (_, i) => change(2 + i, 340, LATE)),
    ];
    const gone = (school: number, minute: number): Change => ({
      ...change(school, minute, null),
      turned: true,
    });

    it('runs on to the most closings where many late starts turn', () => {
      const turned = [
        ...[2, 3, 4, 5, 6].map((s) => gone(s, 380)),
        ...[7, 8].map((s) => change(s, 400, CLOSED)),
        change(9, 430, CLOSED),
        change(7, 500, null),
      ];
      expect(tell([...late, ...turned], spot)).toMatchObject({
        lead: LATE,
        end: 430,
        closed: 3,
        late: 22,
      });
      // None of them closes: to the end of the turning.
      expect(tell([...late, ...turned.slice(0, 5)], spot)).toMatchObject({
        end: 380,
        closed: 0,
        late: 25,
      });
    });

    it('is about the closings once they are more than half as many', () => {
      const turned = Array.from({ length: 14 }, (_, i) => change(2 + i, 400 + i, CLOSED));
      expect(tell([...late, ...turned], spot)).toMatchObject({
        lead: CLOSED,
        end: 413,
        closed: 14,
        late: 16,
      });
    });

    it('ends at the most late starts where few turn, or only go dark', () => {
      const few = [change(2, 400, CLOSED), change(3, 410, CLOSED), gone(4, 420)];
      expect(tell([...late, ...few], spot)).toMatchObject({ end: 340, closed: 0, late: 30 });
      const dark = Array.from({ length: 20 }, (_, i) => change(2 + i, 500, null));
      expect(tell([...late, ...dark], spot)).toMatchObject({ end: 340, late: 30 });
    });

    it('leaves a day that is mostly closed alone, however many late starts turn', () => {
      const closed = Array.from({ length: 30 }, (_, i) => change(50 + i, 340, CLOSED));
      const turned = [2, 3, 4, 5, 6].map((s) => gone(s, 380));
      const more = [change(50, 400, null), change(51, 400, null), change(50, 500, CLOSED)];
      expect(tell([...late, ...closed, ...turned, ...more], spot)).toMatchObject({
        lead: CLOSED,
        end: 340,
        closed: 30,
        late: 30,
      });
    });
  });

  it('has nothing to build up when every light came on in one minute', () => {
    const at = (minutes: number[]): Change[] => minutes.map((m, i) => change(i, m, CLOSED));
    expect(builds(tell(at([60, 60, 60]), spot))).toBe(false);
    expect(builds(tell(at([60, 60, 61]), spot))).toBe(true);
  });

  it('counts a burst by the lights that come on or change color', () => {
    const story = tell([change(1, 0, LATE), change(1, 5, CLOSED), change(2, 5, CLOSED)], spot);
    expect(burstsOf(story)).toEqual([
      { minute: 0, lit: 1 },
      { minute: 5, lit: 2 },
    ]);
  });

  it('lets the schools of one minute come on one by one, never before their minute', () => {
    const told = tell(waves, spot);
    const story = oneByOne(told);
    const minutes = story.changes.map(({ minute }) => minute);
    expect(new Set(minutes).size).toBe(minutes.length);
    expect([...minutes].sort((a, b) => a - b)).toEqual(minutes);
    const real = new Map(told.changes.map((one) => [one.school, one.minute]));
    for (const { school, minute, burst } of story.changes) {
      expect(burst).toBe(real.get(school));
      expect(minute).toBeGreaterThanOrEqual(burst ?? Infinity);
      expect(minute - (burst ?? -Infinity)).toBeLessThan(TURN_WAIT);
    }
    // The same schools and the same end on the clock: only their turns are new.
    expect(story.changes).toHaveLength(told.changes.length);
    expect(Math.floor(story.end)).toBe(told.end);
    expect(burstsOf(story)).toEqual(burstsOf(told));
  });

  it('never shows a count the map had not reached by the time on its clock', () => {
    const told = tell(waves, spot);
    const story = oneByOne(told);
    const upTo = (changes: readonly Change[], minute: number): number =>
      changes.filter((one) => one.minute <= minute).length;
    for (let minute = told.start; minute <= told.end; minute += 1) {
      expect(upTo(story.changes, minute + 0.99)).toBeLessThanOrEqual(upTo(told.changes, minute));
    }
    expect(upTo(story.changes, story.end)).toBe(told.changes.length);
  });

  it('keeps a school’s own changes in their order', () => {
    const story = oneByOne(
      tell(
        [change(1, 0, LATE), change(2, 0, LATE), change(1, 1, CLOSED), change(3, 2, CLOSED)],
        spot,
      ),
    );
    const own = story.changes.filter(({ school }) => school === 0 || school === 1);
    expect(own.filter(({ status }) => status === CLOSED).at(-1)?.minute).toBeGreaterThanOrEqual(1);
    expect(own.filter(({ status }) => status === LATE).every(({ minute }) => minute < 1)).toBe(
      true,
    );
  });

  it('runs its clock forward from start to end, slower where many light', () => {
    const story = oneByOne(tell(waves, spot));
    const at = pace(story);
    const minutes = Array.from({ length: 101 }, (_, i) => at(i / 100));
    expect(minutes[0]).toBe(story.start);
    expect(minutes[100]).toBe(story.end);
    for (let i = 1; i < minutes.length; i++) {
      expect(minutes[i]).toBeGreaterThan(minutes[i - 1] ?? Infinity);
    }
    // The last half hour, with nearly every light, gets more than its share of the time.
    const share = minutes.filter((minute) => minute >= 310).length / minutes.length;
    expect(share).toBeGreaterThan(0.2);
  });

  it('holds for a story that is one single minute', () => {
    const at = pace(oneByOne(tell([change(1, 60, CLOSED)], spot)));
    expect([at(0), at(0.5), at(1)].map(Math.floor)).toEqual([60, 60, 60]);
  });
});

describe('a place’s day', () => {
  const ids = ['260000100001', '260000100002', '180000100001', '390000100001', '390000100002'];
  const zones = ['America/New_York', 'America/Chicago', 'America/New_York', 'America/New_York'];
  const site = {
    ids,
    lngLat: Float64Array.from(ids.flatMap((_, i) => [spot(i).lon, spot(i).lat])),
    zoneOf: (school: number): string | null => zones[school] ?? null,
  };
  const file = dayOf({
    0: [[300, 0]],
    // An hour west, so an hour later; dark on the map from 1 AM to 10 AM, and back the same.
    1: [[-100, 0], [60, null], [600, 0]],
    2: [[200, 1]],
    3: [[100, 0]],
    // The site knows no clock for it, so the map lights it on none.
    4: [[100, 0]],
  }); // prettier-ignore
  const michigan = placeOf('michigan');
  const day = dayIn(readDay({ ...file, generated_at: `${DAY}T14:00:00Z`, final: false }), site, []);

  it('is its own schools, on the clock most of them keep', () => {
    const told = day.tell(michigan);
    expect(told).toMatchObject({ clock: 'America/New_York', now: 9 * 60 });
    expect(told?.lit).toEqual(new Map([1, 0].map((school) => [school, CLOSED])));
    expect(told?.story).toMatchObject({ start: -40, end: 300, closed: 2, late: 0 });
    expect(told?.story.around.schools).toHaveLength(2);
    expect([...(day.tell(placeOf('ohio'))?.lit.keys() ?? [])]).toEqual([3]);
    expect(day.tell(placeOf('texas'))).toBeNull();
  });

  it('has no story where every late school went remote', () => {
    const remote = dayIn(readDay(dayOf({ 0: [[300, 1], [420, 2]], 2: [[300, 0]] })), site, []); // prettier-ignore
    expect(remote.tell(placeOf('michigan'))).toBeNull();
    // The rest of the day is told as ever.
    expect([...(remote.tell(placeOf('indiana'))?.lit.keys() ?? [])]).toEqual([2]);
    expect(remote.tell(placeOf('us'))?.story.closed).toBe(1);
  });

  it('counts the schools the map had dark at its end', () => {
    expect(day.tell(michigan)?.dark).toBe(1);
    expect(day.tell(placeOf('indiana'))?.dark).toBe(0);
  });

  it('knows who closed for something else by its end, and what weather is named', () => {
    const [ice, flood, power] = [1, 3, 7];
    const tell = (first: number, second: number, minute: number): unknown => {
      const read = readDay(
        dayOf({ 0: [[300, 0, first]], 1: [[200, 0, second]], 2: [[200, 0, power]], 3: [[minute, 1, power]] }), // prettier-ignore
      );
      return dayIn(read, site, []).tell({ ...michigan, states: new Set(['MI', 'OH']) });
    };
    expect(tell(flood, flood, 250)).toMatchObject({ others: 1, warm: true });
    // As many of each is winter weather; what came after the end is no part of the day.
    expect(tell(flood, ice, 301)).toMatchObject({ others: 0, warm: false });
  });

  it('trusts no count of late starts before 9 AM of a day in progress', () => {
    const told = day.tell(placeOf('indiana'));
    if (told === null) throw new Error('nothing lit');
    expect(told.story.lead).toBe(LATE);
    expect(mayTurn({ ...told, now: 8 * 60 + 59 }, false)).toBe(true);
    expect(mayTurn({ ...told, now: 9 * 60 }, false)).toBe(false);
    expect(mayTurn({ ...told, now: 8 * 60 }, true)).toBe(false);
    const closed = day.tell(placeOf('ohio'));
    expect(closed !== null && mayTurn({ ...closed, now: 0 }, false)).toBe(false);
  });
});

describe('the timing', () => {
  const story = oneByOne(tell(waves, spot));
  const parts = { seconds: 10, open: 0.8, back: 0.6, hold: 1, bpm: null, clock: null };

  it('opens and ends on every light, and never goes back while it builds', () => {
    const { beats, from, to } = timing(story, parts);
    expect(beats).toHaveLength(300);
    const last = beats.length - 1;
    for (const frame of [0, last]) {
      const lit = [...litOn({ beats }, story.changes, frame).values()];
      expect(lit).toHaveLength(30);
      expect(lit.filter(({ status }) => status === CLOSED)).toHaveLength(story.closed);
    }
    // Back at its start, the first light is on and counted.
    for (const frame of [from - 1, from]) {
      expect(litOn({ beats }, story.changes, frame).size).toBe(1);
    }
    for (let frame = from + 1; frame <= to; frame++) {
      expect(beats[frame]?.minute).toBeGreaterThanOrEqual(beats[frame - 1]?.minute ?? Infinity);
    }
  });

  it('starts and ends its build on a beat, and lights the schools one by one between', () => {
    const { beats, from, to } = timing(story, { ...parts, bpm: 120 });
    const ticks = new Set(beatFrames(120, 0, 300));
    expect(ticks).toContain(from);
    expect(ticks).toContain(to);
    const lit = beats.map((_, frame) => litOn({ beats }, story.changes, frame).size);
    const steps = lit.map((now, frame) => (frame > from ? now - (lit[frame - 1] ?? now) : 0));
    // 30 schools, most of them in two bursts: no frame lights more than a couple.
    expect(Math.max(...steps)).toBeLessThanOrEqual(2);
    expect(steps.filter((step) => step > 0).length).toBeGreaterThan(20);
    expect(lit.at(-1)).toBe(30);
    expect(beats.at(-1)?.minute).toBe(story.end);
  });

  it('shows what a voice’s clock says at every second, and never goes back while it builds', () => {
    const { start, end } = story;
    const clock = [
      [0.5, start],
      [4, 300],
      [6, 320],
      [9.5, end],
    ] as const;
    const { beats, from } = timing(story, { ...parts, open: 0.2, back: 0.3, hold: 0, clock });
    expect(from).toBe(15);
    // The full map for a blink, then back to the first light in a third of a second.
    expect(beats.slice(0, 6).every(({ minute }) => minute === end)).toBe(true);
    for (let frame = 6; frame < from; frame++) {
      expect(beats[frame]?.minute).toBeLessThan(beats[frame - 1]?.minute ?? 0);
    }
    expect(beats[from]?.minute).toBe(start);
    expect(beats[120]?.minute).toBe(300);
    expect(beats[150]?.minute).toBeCloseTo(310);
    for (let frame = from + 1; frame < beats.length; frame++) {
      expect(beats[frame]?.minute).toBeGreaterThanOrEqual(beats[frame - 1]?.minute ?? Infinity);
    }
    expect(beats.slice(285).every(({ minute }) => minute === end)).toBe(true);
    expect(litOn({ beats }, story.changes, 299).size).toBe(30);
  });

  it('puts beats where the music has them', () => {
    expect(beatFrames(120, 0, 60)).toEqual([0, 15, 30, 45, 60]);
    // 128 beats a minute fall between frames: each on the nearest, with no drift.
    const frames = beatFrames(128, 0, 60 * FPS);
    expect(frames).toHaveLength(129);
    expect(frames.at(-1)).toBe(60 * FPS);
  });

  it('refuses parts that leave no time to build', () => {
    expect(() => timing(story, { ...parts, seconds: 3, hold: 2 })).toThrow(/too short/);
  });

  it('says when each light came on, whichever frames were asked before', () => {
    const { beats, from, to } = timing(story, parts);
    const lit = litOn({ beats }, story.changes, to);
    const since = lit.get(5)?.since ?? -1;
    expect(since).toBeGreaterThan(from);
    expect(litOn({ beats }, story.changes, since - 1).has(5)).toBe(false);
    expect(litOn({ beats }, story.changes, since).has(5)).toBe(true);
    // On the opening every light stands, with no pulse.
    expect(litOn({ beats }, story.changes, 0).get(5)?.since).toBe(-1);
  });
});

describe('the camera', () => {
  const box = { x0: 40, y0: 200, x1: 320, y1: 500 };

  it('puts what it frames in the box', () => {
    const places = [0, 10, 40].map(spot);
    const view = fit(places, box, 0);
    for (const place of places) {
      const [x, y] = onScreen(view, place);
      expect(x).toBeGreaterThanOrEqual(box.x0 - 1e-6);
      expect(x).toBeLessThanOrEqual(box.x1 + 1e-6);
      expect(y).toBeGreaterThanOrEqual(box.y0 - 1e-6);
      expect(y).toBeLessThanOrEqual(box.y1 + 1e-6);
    }
    expect(view.zoom).toBeLessThanOrEqual(CLOSEST);
  });

  it('leaves a few far schools out, and comes no closer than the site’s own lines', () => {
    const near = Array.from({ length: 40 }, (_, i) => spot(i / 10));
    const far = { lon: -120, lat: 40 };
    expect(fit([...near, far], box).zoom).toBeGreaterThan(fit([...near, far], box, 0).zoom + 1);
    expect(fit([spot(1)], box).zoom).toBe(CLOSEST);
  });

  it('moves evenly from one view to another', () => {
    const a = { lon: -95, lat: 38, zoom: 3 };
    const b = { lon: -85, lat: 42, zoom: 6 };
    expect(between(a, b, 0)).toBe(a);
    expect(between(a, b, 1)).toBe(b);
    // Zooming in on one place, that place stays put on its way to the middle.
    const [x0] = onScreen(a, b);
    const [x1] = onScreen(between(a, b, 0.5), b);
    expect(Math.abs(x1 - SCREEN.width / 2)).toBeLessThanOrEqual(Math.abs(x0 - SCREEN.width / 2));
  });

  it('draws ground for everything it will see', () => {
    const way = Array.from({ length: 11 }, (_, i) =>
      between({ lon: -95, lat: 38, zoom: 4 }, { lon: -85, lat: 42, zoom: 5.5 }, i / 10),
    );
    const grounds = rungs(way);
    expect(grounds.length).toBeGreaterThan(1);
    for (const view of way) {
      const under = grounds.find(
        ({ view: { zoom } }) => zoom >= view.zoom - 1e-9 && zoom - view.zoom <= RUNG + 1e-9,
      );
      expect(under).toBeDefined();
      if (under === undefined) continue;
      const scale = 2 ** (view.zoom - under.view.zoom);
      const [x, y] = onScreen(view, under.view);
      expect(x - (under.width * scale) / 2).toBeLessThanOrEqual(0);
      expect(x + (under.width * scale) / 2).toBeGreaterThanOrEqual(SCREEN.width);
      expect(y - (under.height * scale) / 2).toBeLessThanOrEqual(0);
      expect(y + (under.height * scale) / 2).toBeGreaterThanOrEqual(SCREEN.height);
    }
  });
});

describe('what the camera frames', () => {
  /** A made-up state: a big square of land, and a long thin one off to its northwest. */
  const square = (w: number, s: number, e: number, n: number): number[] => [w, s, e, s, e, n, w, n];
  const big = square(-86, 41, -82, 45);
  const small = square(-90, 46, -84, 47);
  const shapes = [{ name: 'Michigan', rings: [small, big] }];
  const state = placeOf('michigan');
  const spread = (ring: number[], count: number): { lon: number; lat: number }[] => {
    const [w = 0, s = 0, e = 0] = ring;
    const n = ring[5] ?? 0;
    return Array.from({ length: count }, (_, i) => ({
      lon: w + ((e - w) * ((i * 7) % count)) / (count - 1),
      lat: s + ((n - s) * i) / (count - 1),
    }));
  };
  const corners = (ring: number[]): { lon: number; lat: number }[] =>
    [0, 2, 4, 6].map((i) => ({ lon: ring[i] ?? 0, lat: ring[i + 1] ?? 0 }));

  it('is a state’s biggest piece of land while the lit schools stand on it', () => {
    expect(aimOf(state, spread(big, 50), shapes)).toEqual(corners(big));
    const [lone] = spread(small, 2);
    if (lone === undefined) throw new Error('no school');
    // One in a hundred elsewhere does not move the camera.
    expect(aimOf(state, [...spread(big, 100), lone], shapes)).toEqual(corners(big));
  });

  it('is the pieces the lit schools stand on, so none is cut off or behind the words', () => {
    const north = spread(small, 50);
    expect(holds(corners(big), north)).toBe(false);
    expect(aimOf(state, north, shapes)).toEqual(corners(small));
    const both = [...north, ...spread(big, 50)];
    const aim = aimOf(state, both, shapes);
    expect(aim).toHaveLength(8);
    const view = closest(aim, both);
    const lost = both.filter((school) => {
      const [x, y] = onScreen(view, school);
      return x < 0 || x > SCREEN.width || y < 290;
    });
    expect(lost.length).toBeLessThanOrEqual(2);
  });

  it('is the lit schools of anything bigger than a state', () => {
    const lit = spread(small, 5);
    expect(aimOf(placeOf('midwest'), lit, shapes)).toBe(lit);
    // The map draws no shape of DC.
    expect(aimOf(placeOf('dc'), lit, shapes)).toBe(lit);
  });
});

describe('the camera’s way', () => {
  const story = tell(waves, spot);
  const wide = [
    { lon: -124.8, lat: 49.4 },
    { lon: -66.9, lat: 24.5 },
  ];
  const job = {
    story,
    place: 'Here',
    day: '2026-12-15',
    why: 'weather',
    zone: 'ET',
    seconds: 10,
    aim: story.schools,
    dots: [],
  };
  const voiced = [
    [0.5, story.start],
    [17.5, story.end],
  ] as const;

  // Under a voice the run back is a blink, so the ground goes by faster in it.
  it.each([
    { from: 'near', wide: null, bpm: null, clock: null },
    { from: 'the whole country', wide, bpm: null, clock: null },
    { from: 'near, on a beat', wide: null, bpm: 97, clock: null },
    { from: 'near, under a voice', wide: null, bpm: null, clock: voiced, seconds: 18 },
    { from: 'the whole country, under a voice', wide, bpm: null, clock: voiced, seconds: 18 },
  ])('never stands still or jumps, over the loop too, from $from', (given) => {
    const design = count({ ...job, ...given });
    const { beats } = design;
    const total = beats.length;
    /** How far a lit school and a corner of the screen move from one frame to the next. */
    const moves = beats.map((_, frame) => {
      const [a, b] = [design.camera(frame), design.camera((frame + 1) % total)];
      return Math.max(
        ...[story.schools[0] ?? spot(0), { lon: a.lon + 100 / 2 ** a.zoom, lat: a.lat }].map(
          (p) => {
            const [ax, ay] = onScreen(a, p);
            const [bx, by] = onScreen(b, p);
            return Math.hypot(ax - bx, ay - by);
          },
        ),
      );
    });
    for (const move of moves) {
      expect(move).toBeGreaterThan(0.02);
      expect(move).toBeLessThan(given.clock === null ? 40 : 60);
    }
    // The loop's seam is as smooth as the frames beside it.
    expect(moves[total - 1]).toBeLessThan(2 * (moves[total - 2] ?? 0) + 0.1);
  });
});

describe('the words', () => {
  it('writes the clock, the count and the day', () => {
    expect(clockText(0)).toBe('12:00 AM');
    expect(clockText(326.9)).toBe('5:26 AM');
    expect(clockText(-255)).toBe('7:45 PM');
    expect(clockText(725)).toBe('12:05 PM');
    expect([7, 673, 1550, 12_000].map(numberText)).toEqual(['7', '673', '1,550', '12,000']);
    expect(dateText('2026-12-05')).toBe('Dec 5');
    expect(weekdayText('2026-12-15')).toBe('Tuesday');
    expect(dayWords('2026-12-15', 326)).toBe('Tue, Dec 15');
    expect(dayWords('2027-01-01', -1)).toBe('Thu, Dec 31');
    expect(closedWords(928, '2026-12-15')).toBe('928 schools closed Tue, Dec 15');
    expect(closedWords(1, '2026-12-15')).toBe('1 school closed Tue, Dec 15');
  });
});

describe('the words on the screen', () => {
  /** `count` made-up schools lit in two bursts, one in five of them the other way. */
  const jobOf = (count: number, status: typeof CLOSED | typeof LATE, why = 'weather'): Job => {
    const other = status === CLOSED ? LATE : CLOSED;
    const story = tell(
      Array.from({ length: count + Math.floor(count / 5) }, (_, i) =>
        change(i, i % 2 === 0 ? 0 : 300, i < count ? status : other),
      ).sort((a, b) => a.minute - b.minute),
      (school) => spot(school % 50),
    );
    const names = { place: 'Michigan', day: '2026-12-15', why, zone: 'ET' };
    const time = { bpm: null, clock: null, seconds: 10 };
    return { story, ...names, ...time, aim: story.schools, wide: null, dots: [] };
  };
  /** The page's text with the design's words of `frame` on it, line by line. */
  const linesOf = (job: Job, frame: number): HTMLElement[] => {
    const root = document.createElement('div');
    const design = count(job);
    design.mount(root);
    const lit = [...litOn(design, job.story.changes, frame).values()];
    const closed = lit.filter(({ status }) => status === CLOSED).length;
    const minute = design.beats[frame]?.minute ?? 0;
    design.paint({ frame, t: frame / FPS, minute, closed, late: lit.length - closed });
    return [...root.querySelectorAll<HTMLElement>('*')].filter(
      (element) => element.children.length === 0 || element.textContent === REWIND,
    );
  };

  it.each([
    [999, 82],
    [1000, 76],
    [2479, 76],
  ])('keeps a count of %i clear of the line under it', { timeout: 30_000 }, (schools, tall) => {
    const lines = linesOf(jobOf(schools, CLOSED), 0);
    const find = (text: string): HTMLElement => {
      const found = lines.find(({ textContent }) => textContent === text);
      if (found === undefined) throw new Error(`no line says ${text}`);
      return found;
    };
    const number = find(numberText(schools));
    expect(Number.parseFloat(number.style.fontSize)).toBe(tall);
    if (schools < 1000) return;
    // A comma's tail hangs to the foot of its line.
    const foot = Number.parseFloat(number.style.top) + Number.parseFloat(number.style.fontSize);
    const label = find(labelWords(CLOSED, schools, 'weather'));
    expect(foot).toBeLessThanOrEqual(Number.parseFloat(label.style.top));
  });

  it('keep the address up under a voice, but for the run back', () => {
    const job = jobOf(12, CLOSED);
    const clock = [
      [0.5, job.story.start],
      [9.5, job.story.end],
    ] as const;
    const shown = (given: Job, frame: number): string | undefined =>
      linesOf(given, frame).find(({ textContent }) => textContent === ADDRESS)?.style.opacity;
    const frames = [0, 5, 10, 60, 150, 299];
    const voiced = frames.map((frame) => Number(shown({ ...job, clock }, frame)));
    expect(voiced).toEqual([1, 1, 0, 1, 1, 1]);
    expect(frames.map((frame) => Number(shown(job, frame)))).toEqual([1, 1, 1, 0, 0, 1]);
  });

  it.each([
    ['silent', null],
    ['voiced', 1],
  ])(
    'never stand on each other in a %s video, where the second count is there only on the way',
    (_, voiced) => {
      // Late starts that all turn into closings: none is left at the end.
      const changes = [
        ...Array.from({ length: 20 }, (_, i) => change(i, 0, i < 10 ? CLOSED : LATE)),
        ...Array.from({ length: 10 }, (_, i) => change(10 + i, 200 + i * 10, CLOSED)),
      ];
      const story = tell(changes, spot);
      const clock =
        voiced === null
          ? null
          : ([
              [0.5, story.start],
              [9.5, story.end],
            ] as const);
      const job: Job = { ...jobOf(20, CLOSED), story, clock };
      expect(job.story).toMatchObject({ closed: 20, late: 0 });
      let both = 0;
      for (let frame = 0; frame < 300; frame += 3) {
        const shown = linesOf(job, frame).filter(
          ({ textContent, style }) => textContent !== '' && Number(style.opacity || 1) > 0,
        );
        const second = shown.find(({ textContent }) => textContent.endsWith('late'));
        if (second === undefined) continue;
        const foot = Number.parseFloat(second.style.top) + Number.parseFloat(second.style.fontSize);
        for (const { textContent, style } of shown) {
          if (textContent !== REWIND && textContent !== ADDRESS) continue;
          both++;
          expect(
            Number.parseFloat(style.top),
            `${textContent} on ${String(frame)}`,
          ).toBeGreaterThan(foot);
        }
      }
      expect(both).toBeGreaterThan(0);
      // Silent, it ends as a day without late starts does: the address close under the label. Under a
      // voice the address never leaves, so it keeps the place that is free all the way.
      const top = (given: Job, frame: number): string | undefined =>
        linesOf(given, frame).find(({ textContent }) => textContent === ADDRESS)?.style.top;
      const plain = tell(
        changes.map((one) => ({ ...one, status: CLOSED })),
        spot,
      );
      if (voiced === null) expect(top(job, 299)).toBe(top({ ...job, story: plain }, 299));
      else expect(top(job, 299)).toBe(top(jobOf(20, CLOSED), 299));
    },
  );

  it('are held to the site’s own word rules', () => {
    // Node's own reading of the script, whose first line Vite's does not take.
    const { problems } = createRequire(import.meta.url)('../scripts/check-copy.mjs') as {
      problems: (text: string) => string[];
    };
    // A line of a video goes on from the number over it, and a place is a name.
    const wrong = (text: string, name = false): string[] =>
      problems(text)
        .filter((problem) => problem !== 'starts with a lowercase letter')
        .filter((problem) => !name || !problem.startsWith('Title Case'))
        .map((problem) => `${text}: ${problem}`);
    const said = new Set<string>();
    for (const status of [CLOSED, LATE] as const) {
      for (const why of WHYS) {
        for (const schools of [1, 12]) {
          for (const frame of [0, 30, 45, 299]) {
            for (const line of linesOf(jobOf(schools, status, why), frame)) {
              said.add(line.textContent);
            }
          }
        }
      }
    }
    said.delete('');
    for (const words of ['Rewind', 'snowlightmap.com', 'Tue, Dec 15', '5:00 AM ET', '2 closed']) {
      expect(said).toContain(words);
    }
    expect([...said].flatMap((text) => wrong(text))).toEqual([]);
    expect(PLACES.flatMap(({ name }) => wrong(name, true))).toEqual([]);
    expect(wrong('probably closed')).not.toEqual([]);
  });

  it('say one school and many', () => {
    expect(labelWords(CLOSED, 1, 'snow')).toBe('school closed for snow');
    expect(labelWords(LATE, 545, 'weather')).toBe('schools start late for weather');
    expect(labelWords(LATE, 1, 'weather')).toBe('school starts late for weather');
    expect(secondWords(LATE, 2479)).toBe('2,479 start late');
    expect(secondWords(LATE, 1)).toBe('1 starts late');
    expect(secondWords(CLOSED, 46)).toBe('46 closed');
    expect([ADDRESS, REWIND]).toEqual(['snowlightmap.com', 'Rewind']);
    expect(clockLetters('America/Phoenix')).toBe('MT');
  });
});

/** A canvas that writes down each gradient and the area it fills. */
function recorder(): { g: Record<string, unknown>; fills: unknown[] } {
  const fills: unknown[] = [];
  const g: Record<string, unknown> = {
    fillStyle: null,
    createRadialGradient(...circle: number[]) {
      const stops: [number, string][] = [];
      return {
        radius: circle[5],
        stops,
        addColorStop: (at: number, c: string) => stops.push([at, c]),
      };
    },
    fillRect() {
      const { radius, stops } = g.fillStyle as { radius: number; stops: unknown };
      fills.push({ radius, stops });
    },
  };
  return { g, fills };
}

describe('the lights', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('are the approved storm card’s own: sizes, colors and falloff', () => {
    const card = readFileSync(
      resolve(import.meta.dirname, '../../pipeline/snowlight/social/cards/c/card.html'),
      'utf8',
    );
    const part = (from: string, to: string): string => {
      const start = card.indexOf(from);
      const end = card.indexOf(to, start);
      expect(start).toBeGreaterThan(0);
      expect(end).toBeGreaterThan(start);
      return card.slice(start, end);
    };
    const code = [
      "const STATUSES = ['closed', 'delayed', 'remote', 'early_dismissal'];",
      part('const COLOR = {', '\n'),
      part('const coreOf =', '// A storm card'),
      'return { coreOf, drawHalos, drawCores };',
    ].join('\n');
    const theirs = runInNewContext(`(() => {${code}})()`) as {
      coreOf: (count: number) => number;
      drawHalos: (g: unknown, marks: number[][], core: number) => void;
      drawCores: (g: unknown, marks: number[][], core: number) => void;
    };
    for (const count of [1, 9, 40, 300, 5000]) expect(coreOf(count)).toBe(theirs.coreOf(count));

    const core = coreOf(300);
    const wanted = recorder();
    const marks = [[50, 50, 0], [90, 50, 1]]; // prettier-ignore
    theirs.drawHalos(wanted.g, marks, core);
    theirs.drawCores(wanted.g, marks, core);

    const drawn = recorder();
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = (): unknown => drawn.g;
      },
    );
    const drawImage = vi.fn();
    const onto = { drawImage } as unknown as CanvasRenderingContext2D;
    drawLights(
      onto,
      marks.map(([x = 0, y = 0, status]) => ({
        x,
        y,
        status: status === 1 ? LATE : CLOSED,
        age: Infinity,
      })),
      core,
    );
    // Drawn to a quarter of a pixel of the card's size, and in every other way the same.
    const close = (fills: unknown[]): unknown[] =>
      (fills as { radius: number; stops: unknown }[]).map(({ radius, stops }) => ({
        radius: Math.round(radius * 4) / 4,
        stops,
      }));
    expect(close(drawn.fills)).toEqual(close(wanted.fills));
    expect(drawImage).toHaveBeenCalledTimes(4);
  });
});
