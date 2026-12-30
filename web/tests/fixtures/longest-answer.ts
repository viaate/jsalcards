/**
 * The longest answers the front page can hold (src/copy-answer.ts), as its markup. The page's room
 * is measured with each of them in it (e2e/shell.spec.ts), so that no storm can be the first to
 * show that it does not fit.
 */
import { STATES } from '../../src/search/states.ts';
import { answerFormat } from '../../src/copy-answer.ts';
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
  const unit = (n: number): NamedUnit => ({
    status: 'delayed',
    name: `The ${'North Aspen Valley '.repeat(3)}School ${String(n)}`,
    place: 'Saint Everard on the Lake, North Carolina',
    href: `/districts/nc/the-${'north-aspen-valley-'.repeat(3)}school-370000${String(n)}/`,
    some: [11, 12],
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
          { day: TODAY, states: [['NC', 3]], kinds: ['delayed'], named: [1, 2, 3].map(unit) },
          {
            day: '2026-12-31',
            states: [['NC', 3]],
            kinds: ['delayed'],
            named: [4, 5, 6].map(unit),
          },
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
