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
 * Nothing here says that a school is open.
 */
import type { StatusKey } from './copy.ts';
import { format } from './copy-format.ts';
import { nextChance } from './data/school-calendar.ts';
import { statePath } from './pages/slug.ts';
import { STATES } from './search/states.ts';

/** The clock the answer tells its time by: most of the country's schools keep it. */
export const ANSWER_ZONE = 'America/New_York';

/** The most states one sentence names. */
const NAMED_MOST = 12;

/** The chance, in percent, a state is named over. */
export const LOW_CHANCE = 5;

/** A piece of the answer: words, or words that link to a page. */
export type Piece = string | { readonly text: string; readonly href: string };

/** One district or school with something posted, where the few there are are all named. */
export interface NamedUnit {
  readonly status: StatusKey;
  readonly name: string;
  /** "Roanoke, Virginia". */
  readonly place: string;
  readonly href: string;
}

/** What is posted for one day. */
export interface AnswerDay {
  readonly day: string;
  /** Each state with something posted, by its code, and how many districts and schools have it. */
  readonly states: readonly (readonly [code: string, count: number])[];
  /** All of them by name; null where they are too many, or their names are not known. */
  readonly named: readonly NamedUnit[] | null;
}

/** What is known of the chances: none anywhere, or the most each state over LOW_CHANCE gives. */
export type AnswerChance =
  | { readonly none: true }
  | { readonly none: false; readonly over: readonly (readonly [code: string, percent: number])[] };

export interface AnswerInput {
  /** When the closings were read. */
  readonly at: Date;
  /** The day it is by ANSWER_ZONE. */
  readonly today: string;
  /** The days it speaks of, one or two. */
  readonly days: readonly AnswerDay[];
  /** Null where the chances are not known. */
  readonly chance: AnswerChance | null;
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

const NOTHING = 'no closing, delay or remote day posted for';

/** "Sun, Jan 3, 2027". */
function dayYear(day: string): string {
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

/** "today", "tomorrow (Wed, Dec 30)", "Mon, Jan 4"; on a page that is `kept`, the date alone. */
function dayWords(day: string, today: string, kept: boolean): string {
  if (kept) return format.day(day);
  const days = (Date.parse(day) - Date.parse(today)) / 86_400_000;
  if (days === 0) return 'today';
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
  const { at, today, days, chance } = input;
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
    const first = rows.slice(0, NAMED_MOST).map(([code, note]): Piece[] => {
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
  const next = nextChance(today);
  // Few enough to name, on days off that are most schools' own: nothing more is coming.
  const few =
    chance?.none === true && next.after !== null && posted.every((each) => each.named !== null);

  if (chance !== null && over.length === 0 && (posted.length === 0 || few)) {
    for (const { day, named: units } of posted) {
      for (const [status, words] of Object.entries(LEADS)) {
        const these = (units ?? []).filter((unit) => unit.status === status);
        if (these.length === 0) continue;
        say(
          `${words} ${named(day)}: `,
          ...these.flatMap(({ name, place, href }, i): Piece[] => [
            ...(i === 0 ? [] : ['; ']),
            { text: name, href },
            `, ${place}`,
          ]),
          '.',
        );
      }
    }
    say(
      `Every ${posted.length > 0 ? 'other ' : ''}school and district, in every state on the map: ${NOTHING} ${orDays}.`,
    );
    say(...chanceOfAll(chance, next, kept ? '' : today));
    return trimmed(out);
  }

  for (const { day, states: rows } of posted) {
    const list = states(rows.map(([code, count]) => [code, ` (${format.number(count)})`]));
    say(`Closings or delays are posted for ${named(day)} ${inStates(rows.length)}: `, ...list, '.');
  }
  if (posted.length === 0) say(`No closings or delays are posted yet for ${orDays}.`);
  if (chance === null) {
    say('More can come. ', { text: 'Open your state’s page', href: '/schools/' }, '.');
    return trimmed(out);
  }
  const page = 'open the state’s page.';
  if (posted.length === 0) {
    say(
      `The snow day chance is over ${String(LOW_CHANCE)}% ${inStates(over.length)}: `,
      ...states(over.map(([code, percent]) => [code, ` (up to ${format.chance(percent / 100)})`])),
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
  if (over.length > NAMED_MOST || posted.some((each) => each.states.length > NAMED_MOST)) {
    say('For any other state, ', { text: 'open its page', href: '/schools/' }, '.');
  } else {
    const low = chance.none ? '' : `, snow day chance ${LOW}`;
    say(`Every school in every other state on the map: ${NOTHING} ${orDays}${low}.`);
  }
  if (chance.none) say(...chanceOfAll(chance, next, kept ? '' : today));
  return trimmed(out);
}

const LOW = `${String(LOW_CHANCE)}% or less`;

/** The chance where it is one for every school. */
function chanceOfAll(
  chance: AnswerChance,
  next: ReturnType<typeof nextChance>,
  today: string,
): Piece[] {
  const every = `Snow day chance for every school`;
  if (!chance.none) return [`${every}: ${LOW}.`];
  const comes = next.shows === today ? 'later today' : dayYear(next.shows);
  if (next.after !== null) {
    return [`${every}: none during ${next.after} break. The next one comes ${comes}.`];
  }
  return [`${every}: none on days off. The next one, for ${format.day(next.day)}, comes ${comes}.`];
}

/** The pieces without the space after the last, and without empty ones. */
function trimmed(pieces: readonly Piece[]): Piece[] {
  const last = pieces.at(-1) === ' ' ? pieces.slice(0, -1) : [...pieces];
  return last.filter((piece) => piece !== '');
}

/** Where no school has a chance: why, and when the next one comes. */
function none(today: string): string {
  return chanceOfAll({ none: true }, nextChance(today), '')
    .map((piece) => (typeof piece === 'string' ? piece : piece.text))
    .join('');
}

export const answerFormat = /* @__PURE__ */ Object.freeze({ answer, none });
