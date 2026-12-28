/**
 * The answers about closings (src/open/answer.ts), without a server: every status and reason on
 * the right school, days and their words, and what is never said. The last part checks the quick
 * walk over the rows against a plain one that looks every school up, on many made-up days.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, describe, it } from 'node:test';
import {
  SCHOOLS,
  STAMP,
  closings,
  moduleOf,
  positionOf,
  stateFiles,
  type Row,
} from './open-world.ts';
import { packStates } from '../../web/src/data/state-format.ts';
import type * as Answers from '../src/open/answer.ts';
import type * as Zones from '../src/open/zones.ts';

let a: typeof Answers;
let zones: typeof Zones;
before(async () => {
  a = await moduleOf<typeof Answers>('open/answer.ts');
  zones = await moduleOf<typeof Zones>('open/zones.ts');
});

const TUESDAY = '2027-01-12';
const READ = '2027-01-12T11:00:41Z';
const NOW = Date.parse('2027-01-12T11:01:54Z');
const EASTERN = 'America/New_York';
const PINE = '2699990';

const asked = (
  days: Readonly<Record<string, readonly Row[]>>,
  { now = NOW, read = READ, zone = EASTERN } = {},
): Answers.Asked => ({ file: closings(read, days), days: a.daysAt(now, zone), zone, now });

const placeOf = (id: string): Answers.SchoolPlace => {
  const { name, city, state } = SCHOOLS[positionOf(id)]!;
  return {
    id,
    position: positionOf(id),
    name,
    city,
    state,
    district: null,
    districtPosition: null,
  };
};
const districtOf = (id: string): Answers.DistrictPlace => {
  const ids = SCHOOLS.filter(({ district }) => district === id).map((school) => school.id);
  return {
    id,
    name: 'A district',
    state: 'MI',
    position: 0,
    first: positionOf(ids[0]!),
    ids,
    nameOf: (n) => SCHOOLS[positionOf(ids[n]!)]!.shown,
  };
};
const pine = SCHOOLS.filter(({ district }) => district === PINE).map(({ id }) => id);
const today = (rows: readonly Row[]) =>
  a.districtAnswer(districtOf(PINE), asked({ [TUESDAY]: rows })).days[0]!;

describe('the two days', () => {
  const days = (now: string, zone = EASTERN) =>
    a.daysAt(Date.parse(now), zone).map(({ day }) => day);
  it('are today and the next Monday to Friday, by the clock of the place', () => {
    assert.deepEqual(days('2027-01-12T12:00:00-05:00'), ['2027-01-12', '2027-01-13']);
    // Friday, Saturday and Sunday all look to Monday.
    for (const [now, day] of [
      ['2027-01-15T12:00:00-05:00', '2027-01-15'],
      ['2027-01-16T12:00:00-05:00', '2027-01-16'],
      ['2027-01-17T12:00:00-05:00', '2027-01-17'],
    ] as const)
      assert.deepEqual(days(now), [day, '2027-01-18']);
    // 05:30 UTC: past midnight in New York, not yet in Chicago, and two hours off in Los Angeles.
    assert.deepEqual(days('2027-01-13T05:30:00Z'), ['2027-01-13', '2027-01-14']);
    assert.deepEqual(days('2027-01-13T05:30:00Z', 'America/Chicago'), ['2027-01-12', '2027-01-13']);
    assert.deepEqual(days('2027-12-31T23:59:59-05:00'), ['2027-12-31', '2028-01-03']);
  });

  it('are in the zone most of a state keeps: 48 states and DC', () => {
    assert.equal(zones.STATES.length, 49);
    assert.equal(new Set(zones.STATES).size, 49);
    for (const [id, state, zone] of [
      ['2699990', 'MI', EASTERN],
      ['4899990', 'TX', 'America/Chicago'],
      ['0499990', 'AZ', 'America/Phoenix'],
      ['1699990', 'ID', 'America/Denver'],
      ['4199990', 'OR', 'America/Los_Angeles'],
      ['5999990', null, 'America/Chicago'],
    ] as const) {
      assert.equal(zones.stateOf(id), state);
      assert.equal(zones.zoneOf(state), zone);
    }
    for (const outside of ['AK', 'HI', 'PR', '02', '15', '72']) {
      assert.ok(zones.isOutside(outside));
      assert.equal(zones.stateOf(outside), null);
    }
    assert.ok(!zones.isOutside('MI') && !zones.isOutside('26') && !zones.isOutside('59'));
  });

  it('have the words of the published files, in their order', () => {
    const vocab = readFileSync(
      new URL('../../pipeline/snowlight/schemas/vocab.py', import.meta.url),
      'utf8',
    );
    const words = (name: string): string[] => {
      const body = new RegExp(`class ${name}\\b[^]*?(?=\\n(?:class|def|[A-Z_]+\\b.*=)|$)`).exec(
        vocab,
      )![0];
      return [...body.matchAll(/^ {4}([A-Za-z_]+) = (\d+)$/gm)]
        .sort((x, y) => Number(x[2]) - Number(y[2]))
        .map(([, word]) => word!.toLowerCase());
    };
    assert.deepEqual([...a.STATUS_WORDS], words('Status'));
    assert.deepEqual([...a.REASON_WORDS], words('Reason'));
  });
});

describe('one school', () => {
  const day = (rows: readonly Row[], id = pine[1]!) =>
    a.schoolAnswer(placeOf(id), asked({ [TUESDAY]: rows })).days[0]!;
  it('has each status, each reason, and the minutes and the clock of its own row', () => {
    // Rows with minutes before it and after it, so a wrong count takes another one's.
    const around: Row[] = [
      { id: '069999000001', status: 1, shift: 60, clock: 500 },
      { id: '069999000002', status: 0 },
      { id: '219999000001', status: 3, shift: 90, clock: 700 },
      { id: pine[2]!, status: 1, shift: 180, clock: 660 },
    ];
    const own = (row: Omit<Row, 'id'>) => day([...around, { id: pine[1]!, ...row }]);
    assert.equal(own({ status: 0 }).status, 'closed');
    assert.deepEqual(own({ status: 1, shift: 120, clock: 630, announced: 46 }), {
      day: TUESDAY,
      which: 'today',
      status: 'delayed',
      reason: null,
      posted_at: '2027-01-12T10:14:00Z',
      minutes: 120,
      time: '10:30',
      known_from: null,
    });
    assert.deepEqual(
      [own({ status: 2 }).status, own({ status: 2 }).minutes, own({ status: 2 }).time],
      ['remote', null, null],
    );
    const early = own({ status: 3, clock: 65 });
    assert.deepEqual([early.status, early.minutes, early.time], ['early_dismissal', null, '01:05']);
    for (const [code, word] of a.REASON_WORDS.entries())
      assert.equal(own({ status: 0, reason: code }).reason, word);
    assert.equal(own({ status: 0, reason: 99 }).reason, null);
    // Posted in the reading's own minute.
    assert.equal(own({ status: 0, announced: 0 }).posted_at, '2027-01-12T11:00:00Z');
  });

  it('with no report says so, and never that it is open', () => {
    const none = a.schoolAnswer(
      placeOf(pine[1]!),
      asked({ [TUESDAY]: [{ id: pine[2]!, status: 0 }] }),
    );
    assert.deepEqual(
      none.days.map(({ status }) => status),
      ['no_report', 'no_report'],
    );
    assert.match(none.not_known[0]!, /^no_report means no list we read named the school\. It does/);
    assert.equal(none.not_known.length, 2);
    assert.doesNotMatch(JSON.stringify(none.days), /open/);
  });

  it('of a day that nobody can know yet says from when', () => {
    // Friday noon: Monday's closings start to be read on Sunday.
    const friday = Date.parse('2027-01-15T12:00:00-05:00');
    const at = (read: string, now = friday) =>
      a.schoolAnswer(placeOf(pine[0]!), asked({}, { read, now }));
    const answer = at('2027-01-15T16:58:41Z');
    assert.deepEqual(answer.days[1], {
      day: '2027-01-18',
      which: 'next_school_day',
      status: 'too_early',
      reason: null,
      posted_at: null,
      minutes: null,
      time: null,
      known_from: '2027-01-17',
    });
    assert.equal(
      answer.not_known.at(-1),
      'Nobody can know 2027-01-18 yet. Ask again on 2027-01-17.',
    );
    const sunday = Date.parse('2027-01-17T12:00:00-05:00');
    assert.equal(at('2027-01-17T16:58:41Z', sunday).days[1]!.status, 'no_report');
    // Two minutes past Sunday's midnight, but read before it: that reading had no row for Monday.
    const past = Date.parse('2027-01-17T00:02:00-05:00');
    assert.equal(at('2027-01-17T04:58:41Z', past).days[1]!.status, 'too_early');
    assert.equal(at('2027-01-17T05:01:41Z', past).days[1]!.status, 'no_report');
  });

  it('finds its day in a file of three dates around midnight', () => {
    // 05:30 UTC: Tuesday to Thursday are each today or tomorrow somewhere.
    const now = Date.parse('2027-01-13T05:30:00Z');
    const file = {
      '2027-01-12': [{ id: pine[0]!, status: 0 }],
      '2027-01-13': [{ id: pine[0]!, status: 1 }],
      '2027-01-14': [{ id: pine[0]!, status: 2 }],
    } as const;
    const read = '2027-01-13T05:28:00Z';
    const words = (zone: string) =>
      a.schoolAnswer(placeOf(pine[0]!), asked(file, { now, read, zone })).days.map((d) => d.status);
    assert.deepEqual(words(EASTERN), ['delayed', 'remote']);
    assert.deepEqual(words('America/Chicago'), ['closed', 'delayed']);
  });
});

describe('one district', () => {
  const closed = (n: number, more: Partial<Row> = {}): Row[] =>
    pine.slice(0, n).map((id) => ({ id, status: 0 as const, ...more }));

  it('is closed when more than half of its schools are and none says otherwise', () => {
    assert.equal(today([]).status, 'no_report');
    assert.equal(today(closed(6)).status, 'some_schools');
    assert.equal(today(closed(7)).status, 'closed');
    assert.equal(today(closed(12)).status, 'closed');
    const eleven = [...closed(11), { id: pine[11]!, status: 1 as const, shift: 120 }];
    assert.equal(today(eleven).status, 'some_schools');
    assert.deepEqual(today(eleven).counts, {
      closed: 11,
      delayed: 1,
      remote: 0,
      early_dismissal: 0,
      no_report: 0,
    });
  });

  it('tells a reason, minutes or a time only when all its reports have the same', () => {
    const two = (first: Partial<Row>, second: Partial<Row>) => {
      const { reason, minutes, time, posted_at } = today([
        { id: pine[0]!, status: 1, ...first },
        { id: pine[1]!, status: 1, ...second },
      ]);
      return { reason, minutes, time, posted_at };
    };
    const same = { reason: 1, shift: 120, clock: 600, announced: 30 };
    assert.deepEqual(two(same, { ...same, announced: 46 }), {
      reason: 'ice',
      minutes: 120,
      time: '10:00',
      // The first to be posted.
      posted_at: '2027-01-12T10:14:00Z',
    });
    assert.deepEqual(two(same, {}), {
      reason: null,
      minutes: null,
      time: null,
      posted_at: '2027-01-12T10:30:00Z',
    });
    assert.deepEqual(two({ reason: null, shift: 60 }, { reason: 0, shift: 90 }), {
      reason: null,
      minutes: null,
      time: null,
      posted_at: null,
    });
  });

  it('names the schools with a report, and only counts the others', () => {
    const day = today([
      { id: pine[4]!, status: 2 },
      { id: pine[0]!, status: 0 },
      // Neighbors on both sides of its run.
      { id: '219999000002', status: 0 },
      { id: '269999100001', status: 0 },
    ]);
    assert.deepEqual(day.schools, [
      { id: pine[0], name: 'Pine Hollow Elementary', status: 'closed' },
      { id: pine[4], name: 'Creekside B Elementary', status: 'remote' },
    ]);
    assert.equal(day.counts!.no_report, 10);
  });

  it('of a day that nobody can know yet counts nothing', () => {
    const now = Date.parse('2027-01-15T12:00:00-05:00');
    const read = '2027-01-15T16:58:41Z';
    const { days } = a.districtAnswer(districtOf(PINE), asked({}, { now, read }));
    assert.deepEqual(
      [days[1]!.status, days[1]!.known_from, days[1]!.counts, days[1]!.schools],
      ['too_early', '2027-01-17', null, []],
    );
  });
});

describe('one state', () => {
  const answerOf = (state: string, rows: readonly Row[], more = {}) =>
    a.stateAnswer(a.placesOf(stateFiles().get(state)!), asked({ [TUESDAY]: rows }, { ...more }));

  it('lists the districts and the schools of their own that have a report', () => {
    const { days, state, not_known, link } = answerOf('MI', [
      ...pine.slice(0, 11).map((id) => ({ id, status: 0 as const, reason: 0, announced: 46 })),
      { id: 'Z9999901', status: 1, shift: 120, clock: 630 },
      // Of other states: California, and a Michigan district's school in Wisconsin.
      { id: '069999000001', status: 0 },
      { id: '269999100002', status: 0 },
    ]);
    assert.equal(state, 'MI');
    assert.equal(link, 'https://snowlightmap.com/schools/mi/');
    assert.match(not_known[0]!, /^Anyone not listed here has no report\./);
    assert.deepEqual(days[0], {
      day: TUESDAY,
      which: 'today',
      known_from: null,
      totals: { closed: 11, delayed: 1, remote: 0, early_dismissal: 0 },
      districts: [
        {
          id: PINE,
          name: 'Pine Hollow Area Schools',
          schools: 12,
          status: 'closed',
          closed: 11,
          delayed: 0,
          remote: 0,
          early_dismissal: 0,
          reason: 'winter_storm',
          posted_at: '2027-01-12T10:14:00Z',
          minutes: null,
          time: null,
        },
      ],
      schools: [
        {
          id: 'Z9999901',
          name: 'Saint Somewhere Academy',
          city: 'Pine Hollow',
          status: 'delayed',
          reason: null,
          posted_at: null,
          minutes: 120,
          time: '10:30',
        },
      ],
    });
    assert.deepEqual(days[1]!.districts, []);
  });

  it('counts a district over the line by the part in this state', () => {
    const rows = ['1', '2', '3', '4'].map((n) => ({ id: `26999910000${n}`, status: 0 as const }));
    for (const [state, schools] of [
      ['MI', 3],
      ['WI', 1],
    ] as const) {
      const [day] = answerOf(state, rows).days;
      // One line for it, though its schools here are two runs of the directory.
      assert.deepEqual(
        day!.districts.map(({ id, schools: all, closed, status }) => [id, all, closed, status]),
        [['2699991', schools, schools, 'closed']],
      );
      assert.equal(day!.totals!.closed, schools);
    }
  });

  it('of a day that nobody can know yet has no totals', () => {
    const { days } = answerOf('MI', [], {
      now: Date.parse('2027-01-15T12:00:00-05:00'),
      read: '2027-01-15T16:58:41Z',
    });
    assert.deepEqual(days[1], {
      day: '2027-01-18',
      which: 'next_school_day',
      known_from: '2027-01-17',
      totals: null,
      districts: [],
      schools: [],
    });
  });
});

describe('how new it is', () => {
  const at = (now: string, read = READ) => {
    const { read_at, age_seconds, late, next_due } = a.schoolAnswer(
      placeOf(pine[0]!),
      asked({}, { now: Date.parse(now), read }),
    );
    return [read_at, age_seconds, late, next_due];
  };
  it('is told in seconds, with when the next reading is due', () => {
    assert.deepEqual(at('2027-01-12T11:01:54Z'), [READ, 73, false, '2027-01-12T11:08:00Z']);
    assert.deepEqual(at('2027-01-12T11:08:00Z'), [READ, 439, false, null]);
    // A clock behind the reader's own.
    assert.deepEqual(at('2027-01-12T11:00:00Z'), [READ, 0, false, '2027-01-12T11:08:00Z']);
    const five = '2027-01-12T11:05:00Z';
    assert.deepEqual(at('2027-01-12T11:06:00Z', five), [five, 60, false, '2027-01-12T11:13:00Z']);
  });
  it('is late after 15 minutes', () => {
    assert.deepEqual(at('2027-01-12T11:15:41Z').slice(1), [900, false, null]);
    assert.deepEqual(at('2027-01-12T11:15:42Z').slice(1), [901, true, null]);
  });
});

describe('what an answer never says', () => {
  it('is who reported it, what our own team set, and the lists’ small print', () => {
    const rows = pine.map((id) => ({ id, status: 0 as const, reason: 0, announced: 5 }));
    const file = asked({ [TUESDAY]: rows });
    assert.deepEqual(file.file.days[0]!.manual, [0]);
    for (const answer of [
      a.schoolAnswer(placeOf(pine[0]!), file),
      a.districtAnswer(districtOf(PINE), file),
      a.stateAnswer(a.placesOf(stateFiles().get('MI')!), file),
    ])
      assert.doesNotMatch(JSON.stringify(answer), /manual|details|source|station|channel/i);
  });
});

describe('a file that does not read', () => {
  it('is not answered from', () => {
    const file = asked({ [TUESDAY]: [{ id: pine[0]!, status: 7 as 0 }] });
    assert.throws(() => a.schoolAnswer(placeOf(pine[0]!), file), a.Unreadable);
    const [mi] = [stateFiles().get('MI')!];
    const short = { ...mi, districts: { ...mi.districts, count: [1] } };
    assert.throws(() => a.placesOf(short), a.Unreadable);
    const names = { ...mi, districts: { ...mi.districts, names: 'One' } };
    assert.throws(
      () =>
        a.stateAnswer(a.placesOf(names), asked({ [TUESDAY]: [{ id: '269999700001', status: 0 }] })),
      a.Unreadable,
    );
  });
});

describe('every row of every state', () => {
  /** The same numbers every run. */
  const random = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
    return seed / 2 ** 31;
  };

  it('is in its state’s answer once, whatever is closed', () => {
    for (let round = 1; round <= 60; round++) {
      const next = random(round);
      const pick = (n: number): number => Math.floor(next() * n);
      // A directory of three states: districts of 1 to 9 schools, some over a line, then others.
      const schools: { id: string; state: string; district: string | null }[] = [];
      for (let d = 0; d < 40; d++) {
        const state = ['MI', 'OH', 'WI'][pick(3)]!;
        const id = `26${String(d).padStart(5, '0')}`;
        for (let n = 0, all = 1 + pick(9); n < all; n++)
          schools.push({
            id: `${id}${String(n).padStart(5, '0')}`,
            state: next() < 0.03 ? 'OH' : state,
            district: id,
          });
      }
      for (let n = 0, all = pick(60); n < all; n++)
        schools.push({
          id: `Z${String(n).padStart(7, '0')}`,
          state: ['MI', 'OH', 'WI'][pick(3)]!,
          district: null,
        });
      const at = new Map(schools.map(({ id }, position) => [id, position]));
      const share = next();
      const rows = schools
        .filter(() => next() < share)
        .map(
          ({ id }): Row => ({
            id,
            status: pick(4) as Row['status'],
            reason: next() < 0.5 ? pick(3) : null,
            announced: next() < 0.8 ? pick(300) : null,
            shift: next() < 0.5 ? 60 * (1 + pick(2)) : null,
            clock: next() < 0.3 ? 600 : null,
          }),
        );
      const stamp = { ...STAMP, schools: schools.length };
      const file = closings(READ, { [TUESDAY]: rows }, stamp, (id) => at.get(id)!);
      const files = packStates(
        schools.map(({ id, state, district }, position) => ({
          position,
          id,
          state,
          name: `School ${id}`,
          city: 'Pine Hollow',
          district: district === null ? null : { id: district, name: `District ${district}` },
        })),
        stamp,
      );
      const rowOf = new Map(rows.map((row) => [row.id, row]));
      let listed = 0;
      for (const [state, names] of files) {
        const own = schools.filter((school) => school.state === state);
        const [day] = a.stateAnswer(a.placesOf(names), {
          file,
          days: [{ day: TUESDAY, which: 'today' }],
          zone: EASTERN,
          now: NOW,
        }).days;
        // The plain way: every school of the state looked up.
        const facts = (ids: readonly string[]) => {
          const reports = ids.flatMap((id) => rowOf.get(id) ?? []);
          const one = <T>(values: readonly (T | null | undefined)[]): T | null =>
            new Set(values.map((v) => v ?? null)).size === 1 ? (values[0] ?? null) : null;
          const reason = one(reports.map((row) => row.reason));
          const shifted = (row: Row) => row.status === 1 || row.status === 3;
          const clock = one(reports.map((row) => (shifted(row) ? row.clock : null)));
          const posted = Math.max(-1, ...reports.map((row) => row.announced ?? -1));
          const kinds = new Set(reports.map((row) => row.status));
          const word =
            reports.length === 0
              ? 'no_report'
              : kinds.size === 1 && reports.length > ids.length / 2
                ? a.STATUS_WORDS[[...kinds][0]!]
                : 'some_schools';
          return {
            status: word,
            reason: reason === null ? null : a.REASON_WORDS[reason],
            posted_at:
              posted < 0
                ? null
                : new Date(Date.parse('2027-01-12T11:00:00Z') - posted * 60_000)
                    .toISOString()
                    .replace('.000', ''),
            minutes: one(reports.map((row) => (shifted(row) ? row.shift : null))),
            time: clock === null ? null : '10:00',
          };
        };
        const count = (ids: readonly string[], status: number): number =>
          ids.filter((id) => rowOf.get(id)?.status === status).length;
        const counts = (ids: readonly string[]) => ({
          closed: count(ids, 0),
          delayed: count(ids, 1),
          remote: count(ids, 2),
          early_dismissal: count(ids, 3),
        });
        const districts = [...new Set(own.flatMap(({ district }) => district ?? []))]
          .map((id) => ({
            id,
            ids: own.filter(({ district }) => district === id).map((school) => school.id),
          }))
          .filter(({ ids }) => ids.some((id) => rowOf.has(id)))
          .map(({ id, ids }) => ({
            id,
            name: `District ${id}`,
            schools: ids.length,
            ...counts(ids),
            ...facts(ids),
          }));
        const others = own.filter(({ id, district }) => district === null && rowOf.has(id));
        assert.deepEqual(day, {
          day: TUESDAY,
          which: 'today',
          known_from: null,
          totals: counts(own.map(({ id }) => id)),
          districts,
          schools: others.map(({ id }) => ({
            id,
            name: `School ${id}`,
            city: 'Pine Hollow',
            ...facts([id]),
          })),
        });
        listed += Object.values(day!.totals!).reduce((sum, n) => sum + n, 0);
      }
      assert.equal(listed, rows.length);
    }
  });
});
