/**
 * The words of /snow-day-chance/ (pages/snow-day.ts), the plain page for whoever asks how likely a
 * snow day is tomorrow: the highest chances by state, a box to find a school, and how the chance is
 * made. Only the build reads this file, so no script the site ships carries it. The same rules hold
 * here as in src/copy.ts, and `npm run lint:copy` reads this file as the site's copy
 * (scripts/check-copy.mjs COPY_MODULES).
 *
 * HEADING is the page's heading and its title: to change that wording, change it here alone.
 *
 * Every sentence on how the chance is made is said on the page "How Snowlight guesses" too
 * (copy-how.ts), which says far more. No number says how often the chance was right: this page has
 * none until the site publishes one.
 */
import { copy } from './copy.ts';
import { LOW_CHANCE } from './copy-answer.ts';
import { format } from './copy-format.ts';
import { pagesCopy } from './copy-pages.ts';

/** The page's name: its heading, and its title before the site's name. */
const HEADING = 'Snow day chance for tomorrow, by school and ZIP code';
/** What a link to it says. */
const LINK = pagesCopy.snowDays;

const LOW = `${String(LOW_CHANCE)}%`;

export const snowDayCopy = /* @__PURE__ */ Object.freeze({
  heading: HEADING,
  title: `${HEADING} | ${copy.appName}`,
  link: LINK,
  description:
    'See the chance of a snow day for your school: find it by name, city or ZIP code. The page lists the states and districts with the highest chances, and says how the chance is made.',
  /** The front page's line that leads to it (index.html's #words). */
  lead: 'To see where the chance of a snow day is highest:',
  /** Where the build has no chances it can use. */
  unknown: 'The newest chances are on the live map.',
  find: Object.freeze({
    heading: 'Find your school',
    line: 'Type a school, city or ZIP code. The live map opens with what it finds, and each school shows its own chance.',
    button: 'Find it',
  }),
  /** At the right of a state whose schools with a chance over LOW_CHANCE have posted already. */
  posted: 'Already posted',
  others: 'More states',
  how: Object.freeze({
    heading: 'How the chance is made',
    lines: Object.freeze([
      'Snowlight gives each school a chance of no school for each day. A 30% chance means about 3 in 10 days like this would have no school.',
      'It starts from the winter alert out for that day, such as a winter storm warning. It looks at what schools did on days like that before. A place that gets lots of storm alerts starts lower, because it closes less for each one.',
      'Then it follows the National Weather Service forecast. More snow and ice raise the chance on most alert days. Less than usual lowers it.',
      'With no winter alert, the chance comes from past days like this and is low. Snow or ice in the forecast raises it.',
    ]),
  }),
  when: Object.freeze({
    heading: 'When to look',
    lines: Object.freeze([
      'The chance for a school day is here from the day before. For a Monday, that is Sunday. On days off there is often none.',
      'Look again in the evening. The chance follows each new forecast until 9 PM the evening before, then keeps that one until the morning.',
    ]),
  }),
  limits: Object.freeze({
    heading: 'What the chance can’t know',
    lines: Object.freeze([
      'It is a guess, and only your school decides. Always check with your school.',
      'It knows the weather. It does not know if the roads are plowed, if the buses run or if your school has power.',
      'When districts next door post a closing, that does not change the chance for yours.',
      'When your school posts a closing or a delay, Snowlight shows that instead of a chance.',
    ]),
  }),
});

/** What a chance is, in whole percent, as the site says it: "64%". */
function percent(noSchool: number): string {
  return format.chance(noSchool);
}

/**
 * A day's chances in a few sentences to quote: "Snow day chance for Wed, Dec 9: over 5% in 5 states.
 * The highest is 80%, in Linden Creek, Pennsylvania. In every other state on the map, it is 5% or
 * less." `states` counts those with any chance over LOW_CHANCE; `top` is the highest of the schools
 * with nothing posted yet, or null where each of them has.
 */
function day(
  date: string,
  states: number,
  top: { readonly noSchool: number; readonly name: string; readonly state: string } | null,
): string {
  const lead = `Snow day chance for ${format.day(date)}:`;
  if (states === 0) return `${lead} ${LOW} or less for every school on the map.`;
  const highest =
    top === null ? '' : ` The highest is ${percent(top.noSchool)}, in ${top.name}, ${top.state}.`;
  return `${lead} over ${LOW} in ${format.number(states)} ${states === 1 ? 'state' : 'states'}.${highest} In every other state on the map, it is ${LOW} or less.`;
}

/** The heading over a day's states: "Highest chances for Wed, Dec 9". */
function highest(date: string): string {
  return `Highest chances for ${format.day(date)}`;
}

/** "Pennsylvania: up to 80%". */
function state(name: string, noSchool: number): string {
  return `${name}: ${upTo(noSchool)}`;
}

/** "up to 80%". */
function upTo(noSchool: number): string {
  return `up to ${percent(noSchool)}`;
}

/** The row to a state's own page: "All of Pennsylvania". */
function all(name: string): string {
  return `All of ${name}`;
}

export const snowDayFormat = /* @__PURE__ */ Object.freeze({
  day,
  highest,
  state,
  upTo,
  all,
  percent,
});
