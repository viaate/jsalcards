/**
 * The front page's answer in words (index.html's #words) and the first sentences of /schools/:
 * whether schools are closed today or tomorrow, and the chance of a snow day, for the whole country
 * in two or three sentences. The build writes it into both pages (pages/answer.ts), and the running
 * map rewrites the front page's from the live files (app/words.ts), both from these words. The same
 * rules hold here as in src/copy.ts, and `npm run lint:copy` reads this file as the site's copy.
 *
 * "Nothing posted" is said only of a state with no closing and no chance over 5%: a storm's list
 * grows all morning, and a page read at 7 AM says what was so at 6. Every other state is named, with
 * a link to its page. Where the names are too many to say, nothing is said of the states left out.
 * It is always what Snowlight has found, never what is so: the map knows only the lists it reads,
 * and the closings file does not say when one of them could not be read. Every day has its date and
 * every chance its day, since the sentences are quoted one at a time. Nothing here says that a
 * school is open.
 */
import type { StatusKey } from './copy.ts';
import { format } from './copy-format.ts';
import { isSchoolDay, nextChance } from './data/school-calendar.ts';
import { statePath } from './pages/slug.ts';
import { STATES } from './search/states.ts';

/** The clock the answer tells its time by: most of the country's schools keep it. */
export const ANSWER_ZONE = 'America/New_York';

/** The most states one sentence names, and the most where the sentences would name over NAMED_ALL. */
const NAMED_MOST = 10;
const NAMED_FEW = 4;
/** The names the front page has room for: each has its link, its count or its chance. */
const NAMED_ALL = 12;

/** The chance, in percent, a state is named over. */
export const LOW_CHANCE = 5;

/** A piece of the answer: words, or words that link to a page. */
export type Piece = string | { readonly text: string; readonly href: string };

/**
 * The most districts and schools the answer names one by one. Three with the longest names, posted
 * for both days of a break, take the front page over its size (e2e/shell.spec.ts, the longest day).
 */
export const NAMED_UNITS_MOST = 2;

/** One district or school with something posted, where the few there are are all named. */
export interface NamedUnit {
  readonly status: StatusKey;
  readonly name: string;
  /** "Roanoke, Virginia". */
  readonly place: string;
  readonly href: string;
  /** How many of its schools have it, of how many, where not all do. */
  readonly some?: readonly [some: number, all: number];
}

/** What is posted for one day. */
export interface AnswerDay {
  readonly day: string;
  /** Each state with something posted, by its code, and how many districts and schools have it. */
  readonly states: readonly (readonly [code: string, count: number])[];
  /** Each status somebody has. */
  readonly kinds: readonly StatusKey[];
  /** All of them by name; null where they are too many, or their names are not known. */
  readonly named: readonly NamedUnit[] | null;
}

/**
 * What is known of the chances: none anywhere, or the days there are chances for, and the most each
 * state over LOW_CHANCE on any of them gives for each, the highest first. Every other state on the
 * map has a chance for each of the days, and none over LOW_CHANCE.
 */
export type AnswerChance =
  | { readonly none: true }
  | {
      readonly none: false;
      readonly days: readonly string[];
      readonly over: readonly (readonly [code: string, percents: readonly number[]])[];
    };

export interface AnswerInput {
  /** When the closings were read. */
  readonly at: Date;
  /** The day it is by ANSWER_ZONE. */
  readonly today: string;
  /** The days it speaks of, one or two. */
  readonly days: readonly AnswerDay[];
  /** Null where the chances are not known. */
  readonly chance: AnswerChance | null;
  /** How many schools the map has: the answer is for each of them. */
  readonly schools: number;
}

export const answerCopy = /* @__PURE__ */ Object.freeze({
  /** The heading over it. */
  heading: 'Is your school closed today or tomorrow?',
  /** The rest of the front page's one main heading, after the site's name, for a screen reader. */
  headline: 'School closings and snow day chances',
});

/** What a day's closings are called before the names of who has them. */
const LEADS: Readonly<Record<StatusKey, string>> = {
  closed: 'Closed',
  delayed: 'Delayed',
  remote: 'Remote day',
  earlyDismissal: 'Out early',
};

/** What is posted for a day, before how many states have it. A closing or a delay names the rest. */
function postedKinds(kinds: readonly StatusKey[]): string {
  if (kinds.includes('closed') || kinds.includes('delayed')) return 'Closings or delays';
  if (!kinds.includes('remote')) return 'Early dismissals';
  return kinds.includes('earlyDismissal') ? 'Remote days or early dismissals' : 'Remote days';
}

/** What no list and no chance says: whoever reads "none found" or "5% or less" must know what it leaves out. */
const CHECK = 'Snowlight can miss a closing, so check with your school too.';
const HOLIDAYS = 'The map doesn’t show school holidays.';
const COVERS =
  'The map covers cities and small towns in 48 states and Washington, DC. Alaska and Hawaii are not on it.';
/** The same in one breath, for /snow-day-chance/ (copy-snow-day.ts). */
export const LIMITS =
  'Snowlight doesn’t know school holidays, and some closings can be missing, so check with your school. Alaska and Hawaii are not on the map.';

/**
 * The same after the answer it goes with, where nothing is posted for a school: the bare warning
 * reads as "I can't tell", and a reader that opens this page alone then says that of every school.
 */
function limitsOfNone(other: string, schools: number): string {
  return `${HOLIDAYS} Is ${other === '' ? 'a' : 'another'} school closed or open? The answer for each ${other}school, named here or not: no closing found so far. ${CHECK} ${other === '' ? COVERS : counted(schools)}`;
}

/**
 * That nothing is posted, said of each school, named or not: asked about one, a reader of "in any
 * state on the map" alone says that the page does not have it.
 */
function noneShown(other: string, days: string, schools: number): string {
  const each =
    other === '' ? `each of the ${format.schools(schools)} on the map` : 'each other school';
  return `No ${other}school or district on the map shows a closing, delay or remote day so far for ${days}. This is the answer for ${each}, also for one that is not named here.`;
}

/** How many schools the map has, for an answer that does not say it yet. */
function counted(schools: number): string {
  return `The map has ${format.schools(schools)} in 48 states and Washington, DC, none in Alaska or Hawaii.`;
}

/** "Sun, Jan 3, 2027". */
export function dayYear(day: string): string {
  return format.dateTimeFormat('dayFull', 'UTC').format(format.parseLocalDate(day));
}

/** "Tue, Dec 29, 2026, 10:45 AM EST". */
function moment(at: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ANSWER_ZONE,
    timeZoneName: 'short',
  }).formatToParts(at);
  const zone = format.part(parts, 'timeZoneName');
  return `${dayYear(format.localDay(at, ANSWER_ZONE))}, ${format.time(at, ANSWER_ZONE)} ${zone}`;
}

const DAY_MS = 86_400_000;

/** "today (Tue, Dec 29)", "tomorrow (Wed, Dec 30)", "Mon, Jan 4"; on a page that is `kept`, the date alone. */
function dayWords(day: string, today: string, kept: boolean): string {
  if (kept) return format.day(day);
  const days = (Date.parse(day) - Date.parse(today)) / DAY_MS;
  if (days === 0) return `today (${format.day(day)})`;
  return days === 1 ? `tomorrow (${format.day(day)})` : format.day(day);
}

/** The pieces of each item with ", " between them and " and " before the last. */
function listed(items: readonly (readonly Piece[])[]): Piece[] {
  return items.flatMap((item, i) =>
    i === 0 ? [...item] : [i === items.length - 1 ? ' and ' : ', ', ...item],
  );
}

const STATE_NAMES: ReadonlyMap<string, string> = new Map(
  STATES.map(([code, name]) => [code, name]),
);

/**
 * The answer's sentences, its time first. For a page that can be read on a later day (`kept`, the
 * school pages): days by their date alone, and no time, which the page has in a line of its own.
 */
function answer(input: AnswerInput, kept = false): Piece[] {
  const { at, today, days, chance, schools } = input;
  const out: Piece[] = kept ? [] : [`${moment(at)}. `];
  const named = (day: string): string => dayWords(day, today, kept);
  const say = (...pieces: readonly Piece[]): void => {
    out.push(...pieces, ' ');
  };
  /** The states linked so far: one link each. */
  const linked = new Set<string>();
  /** States by name, each with its note, the most first. */
  const states = (
    rows: readonly (readonly [code: string, note: string])[],
    between = '',
  ): Piece[] => {
    const first = rows.slice(0, namedMost).map(([code, note]): Piece[] => {
      const text = STATE_NAMES.get(code) ?? code;
      if (linked.has(code)) return [`${text}${note}`];
      linked.add(code);
      return note === ''
        ? [{ text, href: statePath(code) }]
        : [{ text, href: statePath(code) }, note];
    });
    const more = rows.length - first.length;
    return [between, ...listed(more > 0 ? [...first, [`${format.number(more)} more`]] : first)];
  };
  const inStates = (n: number): string => `in ${format.number(n)} ${n === 1 ? 'state' : 'states'}`;
  const orDays = days.map(({ day }) => named(day)).join(' or ');

  const posted = days.filter((each) => each.states.length > 0);
  const postedIn = new Set(posted.flatMap((each) => each.states.map(([code]) => code)));
  const over =
    chance === null || chance.none ? [] : chance.over.filter(([code]) => !postedIn.has(code));
  const lists = [...posted.map((each) => each.states.length), over.length];
  const namedMost =
    lists.reduce((sum, length) => sum + Math.min(length, NAMED_MOST), 0) > NAMED_ALL
      ? NAMED_FEW
      : NAMED_MOST;
  const chanceDays = chance === null || chance.none ? [] : chance.days;
  const chanceFor = (word: string): string => chanceDays.map(named).join(` ${word} `);
  const next = nextChance(today);
  // Few enough to name, on days off that are most schools' own: nothing more is coming.
  const few =
    chance?.none === true &&
    next.after !== null &&
    !isSchoolDay(today) &&
    posted.every((each) => each.named !== null);

  if (chance !== null && over.length === 0 && (posted.length === 0 || few)) {
    for (const { day, named: units } of posted) {
      for (const [status, words] of Object.entries(LEADS)) {
        const these = (units ?? []).filter((unit) => unit.status === status);
        if (these.length === 0) continue;
        say(
          `${words} ${named(day)}: `,
          ...these.flatMap(({ name, place, href, some }, i): Piece[] => [
            ...(i === 0 ? [] : ['; ']),
            some === undefined ? '' : `${format.number(some[0])} of ${format.schools(some[1])} in `,
            { text: name, href },
            `, ${place}`,
          ]),
          '.',
        );
      }
    }
    const other = posted.length > 0 ? 'other ' : '';
    say(noneShown(other, orDays, schools));
    // Said only where the chance comes later than tomorrow: "back Sun, not for tomorrow (Sun)" is no answer.
    const tomorrow = new Date(Date.parse(today) + DAY_MS).toISOString().slice(0, 10);
    const notTomorrow = kept || tomorrow >= next.shows ? '' : `, not for ${named(tomorrow)} either`;
    say(
      chance.none
        ? `${nextComes(next, today, kept)} ${NONE_YET}${notTomorrow}.`
        : `For all of them, the snow day chance for ${chanceFor('and')} is ${LOW}.`,
    );
    out.push(limitsOfNone(other, schools));
    return trimmed(out);
  }

  const limits = `${CHECK} ${HOLIDAYS} ${posted.length === 0 ? COVERS : counted(schools)}`;
  for (const { day, states: rows, kinds } of posted) {
    // The first count says what is counted.
    const list = states(
      rows.map(([code, count], i) => {
        const of = i > 0 ? '' : count === 1 ? ' district or school' : ' districts and schools';
        return [code, ` (${format.number(count)}${of})`];
      }),
    );
    say(
      `${postedKinds(kinds)} are posted for ${named(day)} ${inStates(rows.length)}: `,
      ...list,
      '.',
    );
  }
  if (posted.length === 0) say(noneShown('', orDays, schools));
  if (chance === null) {
    say('More can come. ', { text: 'Open your state’s page', href: '/schools/' }, '.');
    out.push(limits);
    return trimmed(out);
  }
  const page = 'open the state’s page.';
  if (posted.length === 0) {
    // "60%", or for two days "80% Tue, 3% Wed".
    const most = (percents: readonly number[]): string =>
      percents
        .map((percent, i) => {
          const chanceOf = format.chance(percent / 100);
          const weekday = format.day(chanceDays[i] ?? today).split(',')[0] ?? '';
          return percents.length === 1 ? chanceOf : `${chanceOf} ${weekday}`;
        })
        .join(', ');
    say(
      `The snow day chance for ${chanceFor('or')} is over ${String(LOW_CHANCE)}% ${inStates(over.length)}: `,
      ...states(over.map(([code, percents]) => [code, ` (up to ${most(percents)})`])),
      `: ${page}`,
    );
  } else {
    const these = postedIn.size === 1 ? 'this state' : `these ${format.number(postedIn.size)}`;
    say(
      `More can come in ${these}`,
      ...(over.length === 0
        ? []
        : states(
            over.map(([code]) => [code, '']),
            ' and in ',
          )),
      `: ${page}`,
    );
  }
  // With a state left out of a list, nothing can be said of "every other": it is one of them.
  if (lists.some((length) => length > namedMost)) {
    say('For any other state, ', { text: 'open its page', href: '/schools/' }, '.');
  } else if (posted.length === 0) {
    say(`In every other state on the map it is ${LOW}.`);
  } else {
    const low = chance.none ? '' : `, and a snow day chance of ${LOW} for ${chanceFor('and')}`;
    say(
      `In every other state on the map, each school has the same answer, named here or not: no closing, delay or remote day found so far for ${orDays}${low}.`,
    );
  }
  if (chance.none) say(nextComes(next, today, kept));
  out.push(limits);
  return trimmed(out);
}

/** After when the next chance comes: no school has a number until then, which is not a chance of 0%. */
const NONE_YET = 'Until then, there is none to show for any school';

/** "5% or less". */
export const LOW = `${String(LOW_CHANCE)}% or less`;

/**
 * When the next chance comes, where there is none now, as the panel says it (copy-chance.ts
 * waiting): never "no chance", which reads as a chance of 0%.
 */
function nextComes(next: ReturnType<typeof nextChance>, today: string, kept: boolean): string {
  const comes = !kept && next.shows === today ? 'later today' : dayYear(next.shows);
  if (next.after === null) return `The snow day chance for ${format.day(next.day)} comes ${comes}.`;
  const back = `Snow day chances are back ${comes}`;
  if (isSchoolDay(today)) return `${back}, after ${next.after} break.`;
  return `Most schools are ${next.after === 'winter' ? 'on winter break' : 'out for the summer'}. ${back}.`;
}

/** The pieces without the space after the last, and without empty ones. */
function trimmed(pieces: readonly Piece[]): Piece[] {
  const last = pieces.at(-1) === ' ' ? pieces.slice(0, -1) : [...pieces];
  return last.filter((piece) => piece !== '');
}

/** The same for a page that can be read on a later day, by the dates alone (/snow-day-chance/). */
export function chancesBack(today: string): { readonly said: string; readonly shows: string } {
  const next = nextChance(today);
  return { said: nextComes(next, today, true), shows: dayYear(next.shows) };
}

export const answerFormat = /* @__PURE__ */ Object.freeze({ answer });
