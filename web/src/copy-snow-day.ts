/**
 * The words of /snow-day-chance/ (pages/snow-day.ts), the plain page for whoever asks how likely a
 * snow day is tomorrow: the highest chance, a box to find a school, each state's highest, and how
 * the chance is made. Only the build reads this file, so no script the site ships carries it. The
 * same rules hold here as in src/copy.ts, and `npm run lint:copy` reads this file as the site's copy
 * (scripts/check-copy.mjs COPY_MODULES).
 *
 * HEADING is the page's heading and its title: to change that wording, change it here alone. It says
 * "snow day calculator" since those are the words people look for; no other site is meant or named.
 *
 * Its sentences follow the front page's rules (copy-answer.ts), and what both say is said there: when
 * the chances are back, "5% or less", and what Snowlight does not know. Every chance has its day by
 * its date, since the page can be read later and is quoted a sentence at a time. "In every other
 * state" is said only where each state on the map has a chance for that very day, and never of one
 * where something is posted. A day with none has no "0%": it has the day the chances come.
 *
 * Every sentence on how the chance is made is said on the page "How Snowlight guesses" too
 * (copy-how.ts), which says far more. No number says how often the chance was right: this page has
 * none until the site publishes one.
 */
import { copy } from './copy.ts';
import { chancesBack, LIMITS, LOW } from './copy-answer.ts';
import { format } from './copy-format.ts';
import { pagesCopy } from './copy-pages.ts';

/** The page's name: its heading, and its title before the site's name. */
const HEADING = 'Snow day calculator: tomorrow’s chance by school or ZIP code';
/** What a link to it says. */
const LINK = pagesCopy.snowDays;

export const snowDayCopy = /* @__PURE__ */ Object.freeze({
  heading: HEADING,
  title: `${HEADING} | ${copy.appName}`,
  link: LINK,
  description:
    'A free snow day calculator for your school. Find it by name, city or ZIP code and see its chance of a snow day. The page also shows where the chance is highest.',
  /** Where the build has no chances it can use. */
  unknown: 'This page has no snow day chances right now. Look for your school on the live map.',
  /** Under the box: whose chance the big number is not. */
  find: 'Snowlight is a free snow day calculator, and each school has its own chance. Type a school, city or ZIP code, and the live map opens and looks for it.',
  button: 'Find it',
  /** The big number of a day with no chance over LOW_CHANCE anywhere. */
  low: LOW,
  limits: LIMITS,
  /** Where the closings could not be read. */
  noClosings:
    'Snowlight has no new closings right now, so some schools here could have posted already.',
  /** Where a chance is left out for what is posted. */
  leftOut: 'Districts and schools that have posted already are left out.',
  /** At the right of a state with something posted, and no chance over LOW_CHANCE left to say. */
  posted: 'Some schools have posted',
  about: 'About the chance',
  how: Object.freeze({
    heading: 'How the chance is made',
    lines: Object.freeze([
      'Snowlight gives each school a chance of no school for each school day. A 30% chance means about 3 in 10 days like this would have no school.',
      'It starts from the winter alert out for that day, such as a winter storm warning. It looks at what schools did on days like that before. In most states, a place that gets lots of storm alerts starts lower, because it closes less for each one. A district that closes more easily than those near it can start higher. One that holds out can start lower.',
      'Then it follows the National Weather Service forecast. More snow and ice raise the chance on most storm alert days. Less than usual lowers it.',
      'A day with an extreme cold warning has its own rule. Where such days are rare, the chance starts high. Where they are common, it starts low. How cold it feels at 7 AM counts too.',
      'With no winter alert, the chance comes from past days like this, so it is most often low. Snow or ice in the forecast raises it. The day after a snow day can start higher.',
    ]),
  }),
  when: Object.freeze({
    heading: 'When to look',
    lines: Object.freeze([
      'The chance for a school day is here from the day before. For a Monday, that is Sunday. On days off there is often none.',
      'Look again in the evening. The chance follows each new forecast until 9 PM the evening before, then keeps that forecast until the morning. A new winter alert can still change it.',
    ]),
  }),
  cannot: Object.freeze({
    heading: 'What the chance can’t know',
    lines: Object.freeze([
      'It is a guess, and only your school decides. Always check with your school.',
      'It knows the weather. It does not know if the roads are plowed, if the buses run or if your school has power.',
      'It does not know the days your school is off anyway.',
      'When districts next door post a closing, that does not change the chance for yours.',
      'When your school posts a closing or a delay, Snowlight shows that instead of a chance.',
    ]),
  }),
});

/** A district or a school with its place: "Linden Creek, Pennsylvania". */
export interface TopPlace {
  readonly percent: number;
  readonly name: string;
  readonly town: string | null;
  readonly state: string;
}

/** What is left out of a day's highest chance, so its words can say so. */
export interface DayNote {
  /** Whether something is posted for the day anywhere. */
  readonly posted: boolean;
  /** Whether a state is named under it: one with something posted, or with no chance to give. */
  readonly named: boolean;
  /** Whether a state has no chance to give: its own could be higher. */
  readonly gaps: boolean;
}

const percent = (whole: number): string => format.chance(whole / 100);

function placeOf({ name, town, state }: TopPlace): string {
  return [name, ...(town === null ? [] : [town]), state].join(', ');
}

/** "highest" of what: of those still to decide, or of the chances there are. */
function highest({ posted, gaps }: DayNote): string {
  return `highest snow day chance${gaps ? ' Snowlight has' : posted ? ' left' : ''}`;
}

/** After the big number, one sentence with it: "80%" "is the highest snow day chance for Wed, Dec 9, in Linden Creek, Pennsylvania." */
function top(date: string, place: TopPlace | null, note: DayNote): string {
  const day = format.day(date);
  return place === null
    ? `is the snow day chance for ${day} in every state ${note.named ? 'not named below' : 'on the map'}.`
    : `is the ${highest(note)} for ${day}, in ${placeOf(place)}.`;
}

/** The other day's highest, in a sentence of its own. */
function also(date: string, place: TopPlace | null, note: DayNote): string {
  const day = format.day(date);
  return place === null
    ? `For ${day}, the snow day chance is ${LOW} in every state ${note.named ? 'not named below' : 'on the map'}.`
    : `For ${day}, the ${highest(note)} is ${percent(place.percent)}, in ${placeOf(place)}.`;
}

/** The heading over a day's states. */
function byState(date: string): string {
  return `Chances for ${format.day(date)}, by state`;
}

/** "up to 80%". */
function upTo(whole: number): string {
  return `up to ${percent(whole)}`;
}

/** Over the states after the first few. */
function more(count: number): string {
  return `${format.number(count)} more ${count === 1 ? 'state' : 'states'}`;
}

/** Under a day's states. */
function others(date: string): string {
  return `In every other state on the map, the snow day chance for ${format.day(date)} is ${LOW}.`;
}

/** The states with no chance to give for a day: nothing is said of "every other state" then. */
function missing(date: string, states: readonly string[]): string {
  const list = states.map((name, i) =>
    i === 0 ? name : `${i === states.length - 1 ? ' and ' : ', '}${name}`,
  );
  return `Snowlight has no chance for ${format.day(date)} yet in ${list.join('')}.`;
}

export const snowDayFormat = /* @__PURE__ */ Object.freeze({
  top,
  also,
  byState,
  upTo,
  more,
  others,
  missing,
  percent,
  back: chancesBack,
});
