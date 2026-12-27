import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Fetch } from '../files';
import { HABIT_PARTS, HABIT_RETRY_MS, habitOf, habitPart, heldHabit, readHabit } from '../habit';
import { borneOut } from '../past';
import type { HabitAsk } from '../habit';
import { rootedFetch } from '../live-roots';
import { DISTRICT_BUCKETS, PREDICTION_PARTS, partOf } from '../open-address';

// Every id and every number here is made up: no district is 99xxxxx, no school A99xxxxx.
const DISTRICT = '9900048';
const PRIVATE = 'A9900107';

/** [id, tier, days, none, home, near, storms, winters, all] */
type Row = readonly [string, ...number[]];
const ROW: Row = [DISTRICT, 1, 12, 3, 0, 9, 8, 5, 0];

/**
 * What the pipeline takes and refuses (pipeline/tests/predict/test_habits.py, which is held to the
 * same file): the numbers rule there, in pipeline/snowlight/schemas/habits.py.
 */
const RULE = JSON.parse(
  readFileSync(
    path.resolve(import.meta.dirname, '../../../../pipeline/tests/predict/golden/habit_rows.json'),
    'utf8',
  ),
) as {
  another: number;
  taken: [string, ...number[]][];
  refused: [string, [string, ...number[]]][];
  borne_out: { days: number; rows: number; yes: number; sha256: string };
};

const file = (
  row: readonly unknown[],
  list: 'districts' | 'schools' = 'districts',
  over: Record<string, unknown> = {},
): Record<string, unknown> => ({
  schema_version: 1,
  part: habitPart(String(row[0])),
  parts: 127,
  stamp: '0a1b2c3d4e5f',
  made_on: '2027-01-02',
  districts: [],
  schools: [],
  [list]: [row],
  ...over,
});

const PUBLIC = { id: DISTRICT, whose: 'public', charter: false } as const;

/** The row with its named numbers changed. */
const COLUMNS = ['id', 'tier', 'days', 'none', 'home', 'near', 'storms', 'winters', 'all'] as const;
function rowWith(over: Partial<Record<(typeof COLUMNS)[number], unknown>>): unknown[] {
  return COLUMNS.map((name, at) => (name in over ? over[name] : ROW[at]));
}

describe('which file a place’s row is in', () => {
  it('is the file the chance parts put it in, for every kind of id (data/open-address.ts partOf)', () => {
    // The rule is said again in data/habit.ts, so the panel's late part does not pull the opener's
    // file in: this is what holds the two equal.
    expect(HABIT_PARTS).toBe(PREDICTION_PARTS);
    expect(HABIT_PARTS).toBe(127);
    expect(DISTRICT_BUCKETS).not.toBe(HABIT_PARTS);
    const ids = [DISTRICT, PRIVATE, '0000000', '0100005', '9999999', '00000000', 'ZZZZZZZZ'];
    for (let n = 0; n < 3000; n += 1) {
      ids.push(String((n * 7919 + 13) % 10_000_000).padStart(7, '0'));
      ids.push(((n * 104_729 * 7919 + 5) % 36 ** 8).toString(36).toUpperCase().padStart(8, '0'));
    }
    const parts = new Set<number>();
    for (const id of ids) {
      expect([id, habitPart(id)]).toEqual([id, partOf(id)]);
      parts.add(habitPart(id));
    }
    // Every file is somebody's.
    expect(parts.size).toBe(127);
  });
});

describe('a place’s row', () => {
  it('reads a district’s row, for a school of it and for the district itself', () => {
    const habit = {
      part: habitPart(DISTRICT),
      tier: 1,
      days: 12,
      none: 3,
      home: 0,
      near: 9,
      storms: 8,
      winters: 5,
    };
    expect(habitOf(file(ROW), PUBLIC)).toEqual(habit);
    expect(habitOf(file(ROW), { ...PUBLIC, whose: 'district' })).toEqual(habit);
  });

  it('reads a private school’s row from its own list alone', () => {
    const row = [PRIVATE, 4, 11, 7, 1, 5, 7, 5, 0];
    const ask = { id: PRIVATE, whose: 'private', charter: false } as const;
    expect(habitOf(file(row, 'schools'), ask)).toMatchObject({ tier: 4, none: 7, home: 1 });
    expect(habitOf(file(row, 'districts'), ask)).toBeNull();
    expect(habitOf(file(ROW, 'schools'), PUBLIC)).toBeNull();
  });

  it('says nothing of a charter school by a district whose row leaves its charter schools out', () => {
    const charter = { ...PUBLIC, charter: true };
    const easy = { tier: 5, none: 9, near: 3 };
    expect(habitOf(file(rowWith({ ...easy, all: 0 })), charter)).toBeNull();
    expect(habitOf(file(rowWith({ ...easy, all: 1 })), charter)).not.toBeNull();
  });

  it('is nothing for a place that has none, whatever else the file holds', () => {
    const other = '9900175';
    expect(habitPart(other)).toBe(habitPart(DISTRICT));
    expect(habitOf(file(ROW), { ...PUBLIC, id: other })).toBeNull();
    expect(habitOf(file(ROW, 'districts', { districts: [] }), PUBLIC)).toBeNull();
  });

  it('reads no row that does not add up', () => {
    const wrong: [string, unknown[]][] = [
      ['too short', ROW.slice(0, 8)],
      ['too long', [...ROW, 0]],
      ['the older row with a place', [DISTRICT, 1, 12, 3, 0, 9, 1, 14, 5, 0]],
      ['no tier 0', rowWith({ tier: 0 })],
      ['no tier 6', rowWith({ tier: 6 })],
      ['a tier between two', rowWith({ tier: 1.5 })],
      ['a number as text', rowWith({ days: '12' })],
      ['a number missing', rowWith({ near: null })],
      ['under none', rowWith({ none: -1 })],
      ['too few storms', rowWith({ storms: 5 })],
      ['more storms than days', rowWith({ storms: 13 })],
      ['more off than days', rowWith({ tier: 5, none: 13 })],
      ['more at home than off', rowWith({ home: 4 })],
      ['more nearby than days', rowWith({ near: 13 })],
      ['no winter', rowWith({ winters: 0 })],
      ['a mark that is neither', rowWith({ all: 2 })],
      ['a charter district called strict', rowWith({ all: 1 })],
      ['more than a row can hold', rowWith({ winters: 10_000 })],
    ];
    for (const [why, row] of wrong) {
      expect([why, habitOf(file(row), PUBLIC)]).toEqual([why, null]);
    }
  });

  it('reads no row whose big words say more than its counts show', () => {
    const read = (tier: number, none: number, near = 4) =>
      habitOf(file(rowWith({ tier, none, near })), PUBLIC)?.tier ?? null;
    // Of 12 days, 4 nearby: 2 days apart is a difference one can see, 3 a large one. The clear words
    // need the large one, the mild ones the other, each to its own side, and the middle neither.
    const taken = (tier: number) =>
      [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((none) => read(tier, none) !== null);
    expect([1, 2, 3, 4, 5].map(taken)).toEqual([
      [0, 1],
      [0, 1, 2],
      [3, 4, 5],
      [6, 7, 8],
      [7, 8],
    ]);
  });

  it('takes the rows the pipeline takes and refuses those it refuses', () => {
    const read = ([why, row]: readonly [string, readonly [string, ...number[]]]) =>
      habitOf(file(row, 'districts', why === 'another part' ? { part: RULE.another } : {}), {
        ...PUBLIC,
        id: row[0],
      })?.tier ?? null;
    expect(RULE.taken.map((row) => read(['taken', row]))).toEqual(RULE.taken.map((row) => row[1]));
    expect(RULE.refused.filter((one) => read(one) !== null)).toEqual([]);
    expect(RULE.refused.length).toBeGreaterThan(20);
  });

  it('finds a tier borne out exactly where the pipeline does, for every count up to 80 days', () => {
    const said: string[] = [];
    for (let days = 0; days <= RULE.borne_out.days; days += 1) {
      for (const tier of [1, 2, 3, 4, 5]) {
        for (let none = 0; none <= days; none += 1) {
          for (let near = 0; near <= days; near += 1) {
            said.push(borneOut(tier, days, none, near) ? '1' : '0');
          }
        }
      }
    }
    const text = said.join('');
    expect({
      days: 80,
      rows: text.length,
      yes: said.filter((one) => one === '1').length,
      sha256: createHash('sha256').update(text).digest('hex'),
    }).toEqual(RULE.borne_out);
  });

  it('reads no file that is not this one', () => {
    for (const over of [
      { schema_version: 2 },
      { schema_version: undefined },
      // Another part's file in this one's place: the id would be looked up in the wrong list.
      { part: (habitPart(DISTRICT) + 1) % 127 },
      { part: String(habitPart(DISTRICT)) },
      // Cut into another number of files.
      { parts: 128 },
      { parts: undefined },
      { districts: null },
      { districts: { [DISTRICT]: ROW } },
      { districts: [null, 'x', 3] },
    ]) {
      const said = habitOf(file(ROW, 'districts', over), PUBLIC);
      expect([JSON.stringify(over), said]).toEqual([JSON.stringify(over), null]);
    }
    for (const not of [null, undefined, 'x', 3, [], {}]) expect(habitOf(not, PUBLIC)).toBeNull();
  });
});

describe('reading it', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  let made = 0;
  /** An ask of a folder no other test reads: a visit keeps each file it read. */
  const askOf = (over: Partial<HabitAsk> = {}): HabitAsk => {
    made += 1;
    return {
      root: `https://live.snow.test/v1/${String(made)}/predictions/habits/`,
      id: DISTRICT,
      whose: 'public',
      charter: false,
      closedToday: false,
      ...over,
    };
  };

  /** A network that gives these answers in turn, the last one again after that. */
  function network(...answers: (() => Promise<Response>)[]) {
    const asked: string[] = [];
    const fetch: Fetch = (url) => {
      const answer = answers[Math.min(asked.length, answers.length - 1)];
      asked.push(url);
      if (answer === undefined) throw new Error('no answer planned');
      return answer();
    };
    return { asked, fetch };
  }
  const json = (body: unknown) => () => Promise.resolve(Response.json(body));
  const status = (code: number) => () => Promise.resolve(new Response('', { status: code }));
  const offline = () => Promise.reject(new TypeError('Failed to fetch'));

  it('asks for the one file the place is in, once in a visit', async () => {
    const { asked, fetch } = network(json(file(ROW)));
    const ask = askOf();
    expect((await readHabit(ask, fetch))?.tier).toBe(1);
    expect((await readHabit({ ...ask, whose: 'district' }, fetch))?.tier).toBe(1);
    expect(asked).toEqual([`${ask.root}${String(partOf(DISTRICT))}.json`]);
  });

  it('is nothing where there is no such file, and asks no more', async () => {
    const { asked, fetch } = network(status(404));
    const ask = askOf();
    expect(await readHabit(ask, fetch)).toBeNull();
    await vi.advanceTimersByTimeAsync(10 * HABIT_RETRY_MS);
    expect(await readHabit(ask, fetch)).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it('is nothing for an answer that is no JSON, such as a filter’s page', async () => {
    const { asked, fetch } = network(() => Promise.resolve(new Response('<html>Blocked</html>')));
    expect(await readHabit(askOf(), fetch)).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it('asks once more a minute later where nothing answered, and then no more', async () => {
    for (const none of [offline, status(503)]) {
      const later = network(none, json(file(ROW)));
      const read = readHabit(askOf(), later.fetch);
      await vi.advanceTimersByTimeAsync(HABIT_RETRY_MS - 1);
      expect(later.asked).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect((await read)?.tier).toBe(1);
      const never = network(none);
      const ask = askOf();
      const gone = readHabit(ask, never.fetch);
      await vi.advanceTimersByTimeAsync(HABIT_RETRY_MS);
      expect(await gone).toBeNull();
      expect(await readHabit(ask, never.fetch)).toBeNull();
      expect(never.asked).toHaveLength(2);
    }
  });

  it('gives up a read that hangs, and asks once more', async () => {
    let asks = 0;
    const hangs: Fetch = (_, init) => {
      asks += 1;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'));
        });
      });
    };
    const read = readHabit(askOf(), hangs);
    await vi.advanceTimersByTimeAsync(5 * HABIT_RETRY_MS);
    expect(await read).toBeNull();
    expect(asks).toBe(2);
  });

  it('reads it from the second address where the first does not answer', async () => {
    const first = 'https://live.snow.test/v1/';
    const second = 'https://status.snow.test/live/v1/';
    const asked: string[] = [];
    const both: Fetch = (url) => {
      asked.push(url);
      return url.startsWith(second)
        ? Promise.resolve(Response.json(file(ROW)))
        : Promise.reject(new TypeError('Failed to fetch'));
    };
    const fetch = rootedFetch({ primary: first, fallback: second, fetch: both, store: null });
    const read = readHabit(askOf({ root: `${first}predictions/habits/` }), fetch);
    await vi.advanceTimersByTimeAsync(HABIT_RETRY_MS);
    expect((await read)?.tier).toBe(1);
    const path = `predictions/habits/${String(partOf(DISTRICT))}.json`;
    expect(new Set(asked)).toEqual(new Set([`${first}${path}`, `${second}${path}`]));
  });

  it('holds a row once its file is in: not known before, and null where there is none', async () => {
    const ask = askOf();
    expect(heldHabit(ask)).toBeUndefined();
    const found = await readHabit(ask, network(json(file(ROW))).fetch);
    expect(found?.tier).toBe(1);
    expect(heldHabit(ask)).toEqual(found);
    const none = askOf();
    await readHabit(none, network(status(404)).fetch);
    expect(heldHabit(none)).toBeNull();
    expect(heldHabit(askOf({ id: 'not an id' }))).toBeNull();
  });

  it('asks nothing for an id that is in no file', async () => {
    const { asked, fetch } = network(json(file(ROW)));
    expect(await readHabit(askOf({ id: 'not an id' }), fetch)).toBeNull();
    expect(asked).toEqual([]);
  });
});
