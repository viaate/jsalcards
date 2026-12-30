// @vitest-environment node
/**
 * The front page's answer: its sentences for a quiet day, a break, a small day and a storm
 * (copy-answer.ts), the days and the counts they are said from (data/answer.ts), and what the build
 * hands on (pages/answer.ts). Every school and place here is made up.
 */
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { answerFormat } from '../src/copy-answer';
import type { AnswerChance, AnswerDay, AnswerInput, Piece } from '../src/copy-answer';
import { answerDays, answerInput, parseFacts } from '../src/data/answer';
import type { AnswerFacts, AnswerPlaces } from '../src/data/answer';
import { chanceOf } from '../src/pages/answer';
import type { UnitChance } from '../src/pages/answer';
import { STATES } from '../src/search/states';
import type { ClosingsFile } from '../src/types/generated';

// A plain Node module with a line for the shell at its top: imported as it is (src/copy.test.ts).
const lint = path.resolve(import.meta.dirname, '../scripts/check-copy.mjs');
const { problems } = (await import(/* @vite-ignore */ lint)) as {
  problems: (text: string) => string[];
};

const NONE: AnswerChance = { none: true };
const LOW: AnswerChance = { none: false, days: ['2026-12-09'], over: [] };
const COUNT =
  'The map has 118,364 schools in 48 states and Washington, DC, none in Alaska or Hawaii.';
const CHECK = 'Snowlight can miss a closing, so check with your school too.';
const HOLIDAYS = 'The map doesn’t show school holidays.';
const LIMITS = `${CHECK} ${HOLIDAYS} ${COUNT}`;
const COVERS =
  'The map covers cities and small towns in 48 states and Washington, DC. Alaska and Hawaii are not on it.';
const KNOWN = `${CHECK} ${HOLIDAYS} ${COVERS}`;
/** Where nothing is posted: said of each school, and as the answer to "is it open?". */
const EACH =
  'This is the answer for each of the 118,364 schools on the map, also for one that is not named here.';
const UNTIL =
  'Until then, there is none to show for any school, not for tomorrow (Wed, Dec 30) either.';
/** The chance comes tomorrow or today: tomorrow is not said a second time. */
const UNTIL_THEN = 'Until then, there is none to show for any school.';
const OPEN = `${HOLIDAYS} Is a school closed or open? The answer for each school, named here or not: no closing found so far. ${CHECK} ${COVERS}`;
const day = (date: string, states: AnswerDay['states'] = []): AnswerDay => ({
  day: date,
  states,
  kinds: states.length === 0 ? [] : ['closed'],
  named: states.length === 0 ? [] : null,
});
const base = (over: Partial<AnswerInput>): AnswerInput => ({
  at: new Date('2026-12-08T11:40:00Z'),
  today: '2026-12-08',
  days: [day('2026-12-08')],
  chance: LOW,
  schools: 118_364,
  ...over,
});
const wordsOf = (pieces: readonly Piece[]): string =>
  pieces
    .map((piece) => (typeof piece === 'string' ? piece : piece.text))
    .join('')
    .replace(/\u00a0/gu, ' ');
/** The whole answer, or without the time it starts with. */
const said = (input: AnswerInput, time = true): string =>
  wordsOf(answerFormat.answer(input)).replace(time ? '' : /^.*? E[SD]T\. /u, '');
const links = (input: AnswerInput): string[] =>
  answerFormat.answer(input).flatMap((piece) => (typeof piece === 'string' ? [] : [piece.href]));

const BREAK = {
  at: new Date('2026-12-29T15:45:00Z'),
  today: '2026-12-29',
  chance: NONE,
};

describe('the answer in words', () => {
  it('names the one school closed in a break, says the rest of everyone, and when chances are back', () => {
    const input = base({
      ...BREAK,
      days: [
        {
          day: '2026-12-29',
          states: [['KS', 1]],
          kinds: ['closed'],
          named: [
            {
              status: 'closed',
              name: 'Fern Hollow Academy',
              place: 'Easton, Kansas',
              href: '/schools/ks/fern-hollow-academy-a9900012/',
            },
          ],
        },
      ],
    });
    expect(said(input)).toBe(
      `Tue, Dec 29, 2026, 10:45 AM EST. Closed today (Tue, Dec 29): Fern Hollow Academy, Easton, Kansas. No other school or district on the map shows a closing, delay or remote day so far for today (Tue, Dec 29). This is the answer for each other school, also for one that is not named here. Most schools are on winter break. Snow day chances are back Sun, Jan 3, 2027. ${UNTIL} ${HOLIDAYS} Is another school closed or open? The answer for each other school, named here or not: no closing found so far. ${CHECK} ${COUNT}`,
    );
    expect(links(input)).toEqual(['/schools/ks/fern-hollow-academy-a9900012/']);
  });

  it('says a day with nothing posted in one breath, with the chance', () => {
    expect(said(base({}))).toBe(
      `Tue, Dec 8, 2026, 6:40 AM EST. No school or district on the map shows a closing, delay or remote day so far for today (Tue, Dec 8). ${EACH} For all of them, the snow day chance for tomorrow (Wed, Dec 9) is 5% or less. ${OPEN}`,
    );
    expect(said(base({ ...BREAK, days: [day('2026-12-29'), day('2026-12-30')] }), false)).toBe(
      `No school or district on the map shows a closing, delay or remote day so far for today (Tue, Dec 29) or tomorrow (Wed, Dec 30). ${EACH} Most schools are on winter break. Snow day chances are back Sun, Jan 3, 2027. ${UNTIL} ${OPEN}`,
    );
  });

  it('on a weekend, says for which day the next chance is', () => {
    expect(
      said(base({ today: '2026-12-05', days: [day('2026-12-07')], chance: NONE }), false),
    ).toBe(
      `No school or district on the map shows a closing, delay or remote day so far for Mon, Dec 7. ${EACH} The snow day chance for Mon, Dec 7 comes Sun, Dec 6, 2026. ${UNTIL_THEN} ${OPEN}`,
    );
  });

  it('says that tomorrow has no chance only while the next one comes later than tomorrow', () => {
    const on = (today: string): string =>
      said(base({ today, days: [day(today)], chance: NONE }), false);
    expect(on('2027-01-01')).toContain('not for tomorrow (Sat, Jan 2) either.');
    // On the last days of the break the chance comes back tomorrow, then today.
    for (const today of ['2027-01-02', '2027-01-03'])
      expect(on(today)).toContain('Until then, there is none to show for any school. The map');
  });

  it('names the states of a storm and those with a chance over 5%, and speaks for the others alone', () => {
    const input = base({
      days: [
        day('2026-12-08', [
          ['PA', 41],
          ['NY', 12],
          ['OH', 3],
        ]),
      ],
      chance: {
        none: false,
        days: ['2026-12-09'],
        over: [
          ['PA', [90]],
          ['VT', [40]],
          ['ME', [9]],
        ],
      },
    });
    expect(said(input)).toBe(
      `Tue, Dec 8, 2026, 6:40 AM EST. Closings or delays are posted for today (Tue, Dec 8) in 3 states: Pennsylvania (41 districts and schools), New York (12) and Ohio (3). More can come in these 3 and in Vermont and Maine: open the state’s page. In every other state on the map, each school has the same answer, named here or not: no closing, delay or remote day found so far for today (Tue, Dec 8), and a snow day chance of 5% or less for tomorrow (Wed, Dec 9). ${LIMITS}`,
    );
    expect(links(input)).toEqual([
      '/schools/pa/',
      '/schools/ny/',
      '/schools/oh/',
      '/schools/vt/',
      '/schools/me/',
    ]);
  });

  it('names a single school’s state, never the school, on a day more can come', () => {
    expect(said(base({ days: [day('2026-12-08', [['KS', 1]])] }), false)).toBe(
      `Closings or delays are posted for today (Tue, Dec 8) in 1 state: Kansas (1 district or school). More can come in this state: open the state’s page. In every other state on the map, each school has the same answer, named here or not: no closing, delay or remote day found so far for today (Tue, Dec 8), and a snow day chance of 5% or less for tomorrow (Wed, Dec 9). ${LIMITS}`,
    );
  });

  it('gives the chances of the evening before, with nothing posted yet', () => {
    const input = base({
      days: [day('2026-12-09')],
      chance: {
        none: false,
        days: ['2026-12-09'],
        over: [
          ['VT', [60]],
          ['ME', [12]],
        ],
      },
    });
    expect(said(input, false)).toBe(
      `No school or district on the map shows a closing, delay or remote day so far for tomorrow (Wed, Dec 9). ${EACH} The snow day chance for tomorrow (Wed, Dec 9) is over 5% in 2 states: Vermont (up to 60%) and Maine (up to 12%): open the state’s page. In every other state on the map it is 5% or less. ${KNOWN}`,
    );
  });

  it('has dates alone, and no time, for a page that can be read on a later day', () => {
    const input = base({ days: [day('2026-12-08'), day('2026-12-09', [['KS', 2]])] });
    expect(wordsOf(answerFormat.answer(input, true))).toBe(
      `Closings or delays are posted for Wed, Dec 9 in 1 state: Kansas (2 districts and schools). More can come in this state: open the state’s page. In every other state on the map, each school has the same answer, named here or not: no closing, delay or remote day found so far for Tue, Dec 8 or Wed, Dec 9, and a snow day chance of 5% or less for Wed, Dec 9. ${LIMITS}`,
    );
  });

  it('says nothing of the states it leaves out of a long list', () => {
    const rows = STATES.slice(0, 21).map(([code], i): [string, number] => [code, 40 - i]);
    const text = said(base({ days: [day('2026-12-08', rows)] }));
    expect(text).toContain('in 21 states: Alabama (40 districts and schools)');
    expect(text).toContain(' (31) and 11 more. More can come in these 21');
    expect(text).toContain('For any other state, open its page.');
    expect(text).not.toMatch(/nothing|found no|every other/u);
  });

  it('names fewer in each list where three lists together are long, and says nothing of the rest', () => {
    const of = (from: number, to: number): [string, number][] =>
      STATES.slice(from, to).map(([code]) => [code, 3]);
    const chance: AnswerChance = {
      none: false,
      days: ['2026-12-09'],
      over: STATES.slice(20, 27).map(([code]) => [code, [30]]),
    };
    const long = said(
      base({ chance, days: [day('2026-12-08', of(0, 8)), day('2026-12-09', of(10, 18))] }),
    );
    expect(long.match(/ and 2 more\./gu)).toHaveLength(2);
    expect(long).toContain(
      ' and 1 more: open the state’s page. For any other state, open its page.',
    );
    expect(long).not.toMatch(/every other/u);
    // Fourteen names in all still stand whole.
    const short = said(
      base({ days: [day('2026-12-08', of(0, 7)), day('2026-12-09', of(10, 17))] }),
    );
    expect(short).not.toMatch(/ more\./u);
    expect(short).toContain('In every other state on the map');
  });

  it('says nothing of the others, and no chance, where the chances are not known', () => {
    const quiet = said(base({ chance: null }), false);
    expect(quiet).toBe(
      `No school or district on the map shows a closing, delay or remote day so far for today (Tue, Dec 8). ${EACH} More can come. Open your state’s page. ${KNOWN}`,
    );
    const storm = said(base({ chance: null, days: [day('2026-12-08', [['PA', 4]])] }), false);
    expect(storm).not.toMatch(/every|chance/iu);
  });

  it('gives each day’s own chance where two are ahead, each with its day', () => {
    const chance: AnswerChance = {
      none: false,
      days: ['2026-12-08', '2026-12-09'],
      over: [
        ['VT', [80, 3]],
        ['ME', [2, 30]],
      ],
    };
    expect(said(base({ chance }), false)).toContain(
      'The snow day chance for today (Tue, Dec 8) or tomorrow (Wed, Dec 9) is over 5% in 2 states: Vermont (up to 80% Tue, 3% Wed) and Maine (up to 2% Tue, 30% Wed): open the state’s page. In every other state on the map it is 5% or less.',
    );
  });

  it('never says that nothing is so, only that Snowlight has found nothing, and says what that leaves out', () => {
    for (const input of [
      base({}),
      base({ chance: null }),
      base({ ...BREAK, days: [day('2026-12-29')] }),
      base({ days: [day('2026-12-08', [['PA', 4]])] }),
      base({ today: '2026-12-05', days: [day('2026-12-07')], chance: NONE }),
    ]) {
      const text = said(input);
      expect(text).not.toMatch(/every school|no closings? [^.]*posted|chance[^.]*\bnone\b/iu);
      expect(
        [LIMITS, KNOWN, OPEN].some((end) => text.endsWith(end)),
        text,
      ).toBe(true);
      // Each of its days has its date.
      expect(text).not.toMatch(/\b(?:today|tomorrow)\b(?! \()/u);
    }
  });

  it('calls early dismissals and remote days by their own names', () => {
    const only = (kinds: AnswerDay['kinds']): string =>
      said(base({ days: [{ ...day('2026-12-08', [['OH', 2]]), kinds }] }), false);
    expect(only(['earlyDismissal'])).toMatch(/^Early dismissals are posted for today /u);
    expect(only(['remote'])).toMatch(/^Remote days are posted for today /u);
    expect(only(['remote', 'earlyDismissal'])).toMatch(/^Remote days or early dismissals are /u);
    expect(only(['delayed', 'earlyDismissal'])).toMatch(/^Closings or delays are /u);
  });

  it('says on the last school day that the break is still to come', () => {
    const text = said(base({ today: '2026-12-23', days: [day('2026-12-23')], chance: NONE }));
    expect(text).toContain('Snow day chances are back Sun, Jan 3, 2027, after winter break.');
    expect(text).not.toContain('Most schools are');
  });

  it('keeps the house style, and never says that a school is open', () => {
    // A state's name, and the capital's, is one word to a reader.
    const names = new RegExp(['Washington, DC', ...STATES.map(([, name]) => name)].join('|'), 'gu');
    for (const input of [
      base({}),
      base({ chance: null }),
      base({ ...BREAK, days: [day('2026-12-29')] }),
      base({ days: [day('2026-12-08', [['PA', 4]]), day('2026-12-09', [['NY', 4]])] }),
    ]) {
      const text = said(input);
      expect(problems(text.replace(names, 'Ohio').replace('EST', 'ET')), text).toEqual([]);
      expect(text).not.toMatch(/\bare open\b|\bis open\b/u);
    }
  });
});

describe('the days it speaks of', () => {
  const daysAt = (at: string, ...posted: string[]): readonly string[] | undefined =>
    answerDays(new Date(at), new Set(posted))?.days;

  it('is today until 6 PM in the east, and the next school day from 3 PM', () => {
    expect(daysAt('2026-12-08T11:40:00Z')).toEqual(['2026-12-08']);
    expect(daysAt('2026-12-08T19:59:00Z')).toEqual(['2026-12-08']);
    expect(daysAt('2026-12-08T20:00:00Z')).toEqual(['2026-12-08', '2026-12-09']);
    expect(daysAt('2026-12-08T22:59:00Z')).toEqual(['2026-12-08', '2026-12-09']);
    expect(daysAt('2026-12-08T23:00:00Z')).toEqual(['2026-12-09']);
    expect(daysAt('2026-12-09T05:30:00Z')).toEqual(['2026-12-09']);
  });

  it('is the next one too once something is posted for it, and Monday over a weekend', () => {
    expect(daysAt('2026-12-08T11:40:00Z', '2026-12-09')).toEqual(['2026-12-08', '2026-12-09']);
    expect(daysAt('2026-12-11T23:30:00Z')).toEqual(['2026-12-14']);
    expect(daysAt('2026-12-12T15:00:00Z')).toEqual(['2026-12-14']);
  });
});

/** Schools 0 to 3 are of district 0 (Kansas), 4 of district 1 (Missouri), 5 and 6 of none. */
const PLACES: AnswerPlaces = {
  districtOf: (school) => (school < 4 ? 0 : school === 4 ? 1 : -1),
  stateOfDistrict: (district) => ['KS', 'MO'][district] ?? null,
  stateOfSchool: (school) => (school === 5 ? 'MO' : null),
};
const STAMP = { generated_on: '2026-10-14', schools: 7, districts: 2 };
function closings(at: string, rows: Readonly<Record<string, readonly number[]>>): ClosingsFile {
  return {
    schema_version: 1,
    generated_at: at,
    directory: STAMP,
    days: Object.entries(rows).map(([date, schools]) => ({
      day: date,
      gaps: schools.map((school, i) => school - (schools[i - 1] ?? -1) - 1),
      statuses: schools.map(() => 0),
      reasons: schools.map(() => null),
      announced: schools.map(() => null),
    })),
  } as unknown as ClosingsFile;
}
const FACTS: AnswerFacts = {
  v: 1,
  at: '2026-12-08T11:30:00Z',
  chance: LOW,
  directory: STAMP,
  names: {},
};
const NOW = new Date('2026-12-08T11:45:00Z');

describe('the counts it is said from', () => {
  it('counts a district once and a school outside one on its own, by state, the most first', () => {
    const file = closings('2026-12-08T11:40:00Z', { '2026-12-08': [0, 1, 4, 5] });
    expect(answerInput(file, FACTS, NOW, PLACES)?.days).toEqual([
      {
        day: '2026-12-08',
        states: [
          ['MO', 2],
          ['KS', 1],
        ],
        kinds: ['closed'],
        named: null,
      },
    ]);
  });

  it('says how many of a district’s schools have it where not all do', () => {
    const names = { d0: ['Alder Valley', 'Kansas', '/districts/ks/x/', 4] } as const;
    const namedOf = (
      schools: readonly number[],
      directory: AnswerFacts['directory'] = STAMP,
    ): unknown =>
      answerInput(
        closings('2026-12-08T11:40:00Z', { '2026-12-08': schools }),
        { ...FACTS, directory, names },
        NOW,
        PLACES,
      )?.days[0]?.named;
    const unit = {
      status: 'closed',
      name: 'Alder Valley',
      place: 'Kansas',
      href: '/districts/ks/x/',
    };
    expect(namedOf([0, 1, 2, 3])).toEqual([unit]);
    expect(namedOf([0, 1])).toEqual([{ ...unit, some: [2, 4] }]);
    // Another directory's names are of other schools.
    expect(namedOf([0], { ...STAMP, generated_on: '2026-11-14' })).toBeNull();
    const text = said(
      base({
        ...BREAK,
        days: [
          {
            ...day('2026-12-29', [['KS', 1]]),
            named: [{ ...unit, status: 'closed', some: [2, 4] }],
          },
        ],
      }),
    );
    expect(text).toContain('Closed today (Tue, Dec 29): 2 of 4 schools in Alder Valley, Kansas.');
  });

  it('answers nothing from an old file, or where a school’s state is not known', () => {
    const quiet = closings('2026-12-08T10:00:00Z', {});
    expect(answerInput(quiet, FACTS, NOW, PLACES)).toBeNull();
    expect(answerInput(quiet, FACTS, new Date('2026-12-08T11:29:00Z'), PLACES)).not.toBeNull();
    const unknown = closings('2026-12-08T11:40:00Z', { '2026-12-08': [6] });
    expect(answerInput(unknown, FACTS, NOW, PLACES)).toBeNull();
  });

  it('knows no chance from old facts, but in a long break, which needs none', () => {
    const chanceAt = (at: string, facts: AnswerFacts): unknown =>
      answerInput(closings(at, {}), facts, new Date(at), PLACES)?.chance;
    expect(chanceAt('2026-12-08T11:40:00Z', FACTS)).toEqual(LOW);
    expect(chanceAt('2026-12-08T13:40:00Z', FACTS)).toBeNull();
    expect(chanceAt('2026-12-29T15:40:00Z', FACTS)).toEqual(NONE);
    expect(chanceAt('2026-12-12T15:40:00Z', FACTS)).toBeNull();
  });

  it('says no chance for a day that is under way in the east, and keeps the next day’s own', () => {
    const facts: AnswerFacts = {
      ...FACTS,
      chance: {
        none: false,
        days: ['2026-12-08', '2026-12-09'],
        over: [
          ['NY', [90, 3]],
          ['VT', [80, 40]],
        ],
      },
    };
    const chanceAt = (now: string): unknown =>
      answerInput(closings('2026-12-08T11:40:00Z', {}), facts, new Date(now), PLACES)?.chance;
    // 7:29 and 7:30 AM in New York.
    expect(chanceAt('2026-12-08T12:29:00Z')).toEqual(facts.chance);
    expect(chanceAt('2026-12-08T12:30:00Z')).toEqual({
      none: false,
      days: ['2026-12-09'],
      over: [['VT', [40]]],
    });
  });

  it('knows no chance where one state’s is missing, and none only before a day off', () => {
    const days = ['2026-12-08', '2026-12-09'];
    const of = (state: string, at: string, noSchool: number): UnitChance => ({
      unit: { district: 0 },
      state,
      day: at,
      noSchool,
    });
    const both = days.flatMap((at) => [of('KS', at, 0.02), of('MO', at, 0.054)]);
    expect(chanceOf(both, days, ['KS', 'MO'], NOW)).toEqual({ none: false, days, over: [] });
    expect(chanceOf(both, days, ['KS', 'MO', 'OH'], NOW)).toBeNull();
    expect(chanceOf(both.slice(0, 3), days, ['KS', 'MO'], NOW)).toBeNull();
    expect(chanceOf([], days, ['KS'], NOW)).toBeNull();
    expect(
      chanceOf([], ['2026-12-11', '2026-12-12'], ['KS'], new Date('2026-12-11T13:00:00Z')),
    ).toEqual(NONE);
  });

  it('reads the build’s facts, and nothing else', () => {
    expect(parseFacts(JSON.parse(JSON.stringify(FACTS)))).toEqual(FACTS);
    expect(parseFacts({ ...FACTS, at: null, chance: null, directory: null })).not.toBeNull();
    for (const bad of [
      null,
      [],
      {},
      { ...FACTS, v: 2 },
      { ...FACTS, at: 'x' },
      { ...FACTS, chance: {} },
      { ...FACTS, chance: { none: false, over: [['VT', 40]] } },
      { ...FACTS, chance: { none: false, days: ['2026-12-09'], over: [['VT', [4, 40]]] } },
    ]) {
      expect(parseFacts(bad)).toBeNull();
    }
  });
});
