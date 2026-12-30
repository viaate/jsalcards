/**
 * The longest answers the front page can hold (src/copy-answer.ts), as its markup. The page's room
 * is measured with each of them in it (e2e/shell.spec.ts), so that no storm can be the first to
 * show that it does not fit.
 */
import { STATES } from '../../src/search/states.ts';
import { NAMED_UNITS_MOST, answerFormat } from '../../src/copy-answer.ts';
import type { AnswerDay, AnswerInput, NamedUnit } from '../../src/copy-answer.ts';

/** The states on the map, those with the longest names first. */
const LONGEST = STATES.filter(([code]) => code !== 'AK' && code !== 'HI')
  .sort(([, a], [, b]) => b.length - a.length)
  .map(([code]) => code);
const AT = new Date('2026-12-30T17:55:00Z');
const TODAY = '2026-12-30';

const schools = 118_364;
const stormy = (day: string, codes: readonly string[]): AnswerDay => ({
  day,
  states: codes.map((code, i) => [code, 987 - 13 * i]),
  kinds: ['closed'],
  named: null,
});
const quiet = (day: string): AnswerDay => ({ day, states: [], kinds: [], named: [] });

/** Each by what it is; the days and counts are made up. */
export function longestAnswers(): readonly (readonly [name: string, markup: string])[] {
  const chance = (codes: readonly string[]): AnswerInput['chance'] => ({
    none: false,
    days: [TODAY, '2026-12-31'],
    over: codes.map((code, i) => [code, [97 - 7 * i, 83 - 5 * i]]),
  });
  const days = (...each: AnswerDay[]): Omit<AnswerInput, 'chance'> => ({
    at: AT,
    today: TODAY,
    days: each,
    schools,
  });
  // Each adds as much to the packed page as the longest real ones, and no two are alike: one name
  // again and again would add hardly anything.
  const units = [
    {
      name: 'Garland/Avery Visual & Performing Arts Academy for STEM District',
      place: 'Fernway Valley, California',
      href: '/districts/ca/garland-avery-visual-performing-arts-academy-for-stem-district-0699981/',
    },
    {
      name: 'EASTMOOR CONSOLIDATED SCHOOL DISTRICT (Gladhill)',
      place: 'Jasperville, Arkansas',
      href: '/districts/ar/eastmoor-consolidated-school-district-gladhill-0599962/',
      some: [1, 3] as const,
    },
    {
      name: 'Our Lady of the Dunes Preparatory High School/Junior College',
      place: 'Bay Haven, Massachusetts',
      href: '/schools/ma/our-lady-of-the-dunes-preparatory-high-school-junior-college-Z9999943/',
    },
  ].slice(0, NAMED_UNITS_MOST);
  /** Every one of them posted for a day, each with another status than its neighbor's. */
  const named = (day: string, statuses: readonly NamedUnit['status'][]): AnswerDay => ({
    day,
    states: [
      ['AR', 1],
      ['CA', 1],
    ],
    kinds: statuses,
    named: units.map((unit, i) => ({ ...unit, status: statuses[i] ?? 'closed' })),
  });
  const inputs: readonly (readonly [string, AnswerInput])[] = [
    // Four in each of three lists, no state twice, and none left out.
    [
      'a storm on both days, and more to come elsewhere',
      {
        ...days(stormy(TODAY, LONGEST.slice(0, 4)), stormy('2026-12-31', LONGEST.slice(4, 8))),
        chance: chance(LONGEST.slice(8, 12)),
      },
    ],
    [
      'a storm all over the country',
      {
        ...days(stormy(TODAY, LONGEST.slice(0, 40)), stormy('2026-12-31', LONGEST.slice(6, 46))),
        chance: chance(LONGEST.slice(46)),
      },
    ],
    [
      'a storm in a break, with no chances',
      {
        ...days(stormy(TODAY, LONGEST.slice(0, 6)), stormy('2026-12-31', LONGEST.slice(6, 12))),
        chance: { none: true },
      },
    ],
    [
      'nothing posted, and a chance in many states',
      {
        ...days(quiet(TODAY), quiet('2026-12-31')),
        chance: chance(LONGEST.slice(0, 10)),
      },
    ],
    [
      'a few with long names in a break',
      {
        ...days(
          named(TODAY, ['delayed', 'earlyDismissal']),
          named('2026-12-31', ['remote', 'closed']),
        ),
        chance: { none: true },
      },
    ],
  ];
  return inputs.map(([name, input]) => {
    const words = answerFormat
      .answer(input)
      .map((piece) =>
        typeof piece === 'string' ? piece : `<a href="${piece.href}">${piece.text}</a>`,
      );
    return [name, `<p data-at=2026-12-30T17:55Z>${words.join('')}</p>`];
  });
}
