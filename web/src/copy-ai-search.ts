/**
 * The words of /ai-search/ (pages/ai-search.ts), the report on how the site was made readable for
 * chatbots: the problem, what was tried and what each update did, what still does not work, and what
 * others can do. Only the build reads this file, so no script the site ships carries it. The same
 * rules hold here as in src/copy.ts, and `npm run lint:copy` reads this file as the site's copy
 * (scripts/check-copy.mjs COPY_MODULES): so it says "chatbot" for what was tested.
 *
 * Every number comes from pages/ai-search-data.ts. A sentence that a new round changes is made here
 * from the rounds; a sentence of one moment names it ("after update 4"), so it stays true; and the
 * few fixed ones that new numbers could make untrue (the headline, "what still does not work", the
 * title of the questions) are held to the newest round by tests/ai-search.test.ts.
 *
 * What it must keep to: each limit is said once, the smallness of the test in the gray box at the
 * top and the rest in "How we tested"; an update tried twice shows both tries; right answers with and
 * without the site's name are never one number; nothing promises that a chatbot is right about a
 * school; and no school, district, company, chatbot or other site is named.
 */
import { copy } from './copy.ts';
import { format } from './copy-format.ts';
import {
  allOf,
  countOf,
  FOUND,
  FRONT_PAGE,
  HALF,
  isFalse,
  isRight,
  LINK,
  MADE_UP,
  ofKind,
  rightOf,
  SMALL_TEST,
  SUMMARIES,
  triesOf,
  UNSURE,
} from './pages/ai-search-data.ts';
import type { Mark, Round } from './pages/ai-search-data.ts';

/** What the page answers: its title before the site's name, and what a link to it says. */
const QUESTION = 'Can a chatbot tell if your school is closed?';

/** What each update changed, the first one first: its name in the graph ("Update 1: …"). */
const CHANGES: readonly string[] = [
  'plain sentences',
  'better lookup by name',
  'said for every school',
  'a link for one school',
];

export const aiSearchCopy = /* @__PURE__ */ Object.freeze({
  title: `${QUESTION} | ${copy.appName}`,
  link: QUESTION,
  description:
    'A small chatbot saw only 24 words of our snow day site. We changed it, and asked the same 24 questions after each update. Here is what worked.',
  /** The heading, in two parts: how it was, and how it is. */
  headline: 'A chatbot saw only 24 words of our site.',
  turn: 'Now it finds answers there.',

  /** What each sign in the graphs says. */
  signs: Object.freeze({
    ours: 'Right, from our site',
    other: 'Right, some other way',
    elsewhere: 'Right, from another website',
    false: 'Wrong',
    nothing: 'No right answer',
  }),
  showAll: 'All answers, one square each',
  withName: 'With our name in the question',
  withoutName: 'Without our name',
  round: 'Round',
  answers: 'Answers, the right ones first',
  right: 'Right',
  before: 'Before',
  after: 'After update',
  question: 'Question',
  /** The tries of one update, in order. */
  tries: Object.freeze([', first try', ', second try', ', third try']),

  asked: 'Asked when chances are back, the chatbot said:',
  /** The front page's own words on the first day, all of them, and what the chatbot said then. */
  frontBefore: Object.freeze([
    'Snow day chance and school closings map | Snowlight',
    'Closed',
    'Delayed',
    'Remote',
    'Early dismissal',
    'Schools by state',
    'How Snowlight guesses',
    'What is Snowlight Map?',
  ]),
  saidBefore: '“I could not find a date.”',
  /**
   * Its words as the newest round read them (FRONT_PAGE.now), without the title, the signs and the
   * time over the answer: the start, and the sentence with the link. And what the chatbot said then.
   */
  frontNow: Object.freeze({
    heading: 'Is your school closed today or tomorrow?',
    answer:
      'No school or district on the map shows a closing, delay or remote day so far for today (Wed, Dec 30).',
    every:
      'This is the answer for each of the 118,364 schools on the map, also for one that is not named here.',
    link: `To check one school, district, town or ZIP code, open https://${MADE_UP.address} with its name and state at the end, and a plus sign for each space.`,
  }),
  saidNow: '“Snowlight Map says snow day chances are back on Sunday, Jan 3, 2027.”',

  /** The title says what the graph found. */
  kinds: Object.freeze({
    title: 'About our site, mostly right. About one school, it depends.',
    lead: 'The 12 questions with our name, a column for each time we asked.',
    site: 'About the site, a state or a city',
    school: 'About one school or district by name',
  }),
  /**
   * The questions that name the site, in the order of QUESTION_KINDS, in short: with no school's
   * name, and without their "today", which is the day of each round.
   */
  questions: Object.freeze([
    'Is a high school closed?',
    'What is a school’s status and its chance?',
    'Is a junior high open?',
    'What is a high school’s snow day chance?',
    'Is a public school closed?',
    'What is the status of a high school?',
    'Does a district have a closing?',
    'What is the snow day chance for a city in Alaska, which is not on our map?',
    'Is a private high school closed?',
    'How many schools are on the site, and how often is it updated?',
    'When are chances back after winter break?',
    'What is closed in one state?',
  ]),

  card: Object.freeze({
    title: 'One link, one school, one answer.',
    lead: 'What the link says, for a name we made up.',
  }),

  tips: Object.freeze({
    heading: 'What you can do on your site',
    lines: Object.freeze([
      'Turn scripts off in your browser and read your own page. A chatbot gets about that much.',
      'Put the answer at the top in plain sentences, with its date.',
      'Give your most common question its own link, and say on the page how it works.',
      'Ask a real chatbot more than once. One good try can be luck.',
      'Count the questions with your name apart from those without it.',
    ]),
  }),
});

const NUMBERS = 'zero one two three four five six seven eight nine'.split(' ');

/** A number in a sentence: a word up to nine, digits from 10. */
const said = (n: number): string => NUMBERS[n] ?? format.number(n);
/** The same with "none" for zero. */
const orNone = (n: number): string => (n === 0 ? 'none' : said(n));
const capital = (text: string): string => text.slice(0, 1).toUpperCase() + text.slice(1);
const plural = (n: number, one: string, more: string): string => (n === 1 ? one : more);
/** "once", "twice", "four times". */
const times = (n: number): string => ['never', 'once', 'twice'][n] ?? `${said(n)} times`;

/** "1, 5, 5 and 7". */
function series(all: readonly (number | string)[]): string {
  const texts = all.map(String);
  return texts.length < 2
    ? texts.join('')
    : `${texts.slice(0, -1).join(', ')} and ${texts.at(-1) ?? ''}`;
}

const MONTH_DAY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'long',
  day: 'numeric',
});
/** "December 30". */
const dayOf = (day: string): string => MONTH_DAY.format(new Date(`${day}T12:00:00Z`));

/** The newest round, and the first. */
function ends(rounds: readonly Round[]): { first: Round; newest: Round } {
  const [first] = rounds;
  const newest = rounds.at(-1);
  if (first === undefined || newest === undefined) throw new Error('no round');
  return { first, newest };
}

const sum = (all: readonly number[]): number => all.reduce((a, b) => a + b, 0);
const sumOf = <T>(all: readonly T[], of: (each: T) => number): number => sum(all.map(of));

/** The round after an update. */
function roundOf(rounds: readonly Round[], update: number): Round {
  const found = rounds.find((round) => round.update === update);
  if (found === undefined) throw new Error(`no round after update ${String(update)}`);
  return found;
}

/** The right answers of each try of a round to the questions that name us. */
const rightsOf = ({ tries }: Round): number[] => tries.map(({ named }) => rightOf(named));

/** Over the heading: "A report by Snowlight · December 30, 2026", the day of the newest round. */
function byline(rounds: readonly Round[]): string {
  const { day } = ends(rounds).newest;
  return `A report by ${copy.appName} · ${dayOf(day)}, ${day.slice(0, 4)}`;
}

/** The first two paragraphs: what was asked, what was changed, and what came of it. */
function lead(rounds: readonly Round[]): string[] {
  const { first, newest } = ends(rounds);
  const [now = 0, again] = rightsOf(newest);
  return [
    `${copy.appName} is a map of school closings and snow day chances. On ${dayOf(first.day)}, we asked a small chatbot ${String(2 * HALF)} everyday questions about them. It got ${orNone(sumOf(first.tries, (each) => rightOf(allOf(each))))} right.`,
    `So we changed our site ${times(newest.update)}, and asked the same questions after each update. With our name in the question, right answers went from ${said(sum(rightsOf(first)))} to ${said(now)} of ${String(HALF)}.${again === undefined ? '' : ` A second try got ${said(again)}.`}`,
  ];
}

/** The gray box under the first graph: how small the test is, once for the whole page. */
function small(rounds: readonly Round[]): string {
  const days = new Set(rounds.map(({ day }) => day)).size;
  return `This is a small test: one company’s small chatbot, on ${said(days)} days of winter break. A chatbot can still be wrong about your school, so check with the school.`;
}

const roundShort = ({ update }: Pick<Round, 'update'>): string =>
  update === 0 ? aiSearchCopy.before : `Update ${String(update)}`;
/** "Before", and "Update 1: plain sentences": a round's name. */
function roundName(round: Pick<Round, 'update'>): string {
  const changed = CHANGES[round.update - 1];
  return changed === undefined ? roundShort(round) : `${roundShort(round)}: ${changed}`;
}
/** ", first try", where a round has more than one; else nothing. */
const tryName = ({ tries }: Round, at: number): string =>
  tries.length < 2 ? '' : (aiSearchCopy.tries[at] ?? '');

/** The title of the first graph: what it found. */
function roundsTitle(rounds: readonly Round[]): string {
  const { first, newest } = ends(rounds);
  const before = sum(rightsOf(first));
  return `From ${String(before)} right ${plural(before, 'answer', 'answers')} to ${series(rightsOf(newest))}.`;
}
/** And under it what a bar counts. */
const ROUNDS_LEAD = `Right answers out of ${String(HALF)}, with our name in the question.`;

/** What an update did, with our name in the question: "From 1 to 5 right", "Still 5 right". */
function went(rounds: readonly Round[], update: number): string {
  const [before = 0] = rightsOf(roundOf(rounds, update - 1));
  const [now = 0] = rightsOf(roundOf(rounds, update));
  return before === now
    ? `Still ${String(now)} right`
    : `From ${String(before)} to ${String(now)} right`;
}

/** One part of the report under its own heading, in the page's order. */
export interface Chapter {
  readonly heading: string;
  readonly parts: readonly Part[];
}
/** What each update did, before the last one: its number stands beside it. */
export interface Step {
  readonly update: number;
  readonly heading: string;
  readonly went: string;
  readonly lines: readonly string[];
}
export type Part =
  | { readonly kind: 'text' | 'large'; readonly text: string }
  | { readonly kind: 'steps'; readonly steps: readonly Step[] }
  | { readonly kind: 'list' | 'notes'; readonly lines: readonly string[] }
  | { readonly kind: 'before' | 'now' | 'card' | 'kinds' };

const text = (line: string): Part => ({ kind: 'text', text: line });

/** What the chatbot saw at first. */
function problem(): Chapter {
  return {
    heading: 'The problem: a map it couldn’t see',
    parts: [
      text(
        'Our front page is a map drawn by a script, which is code that runs in a browser. The chatbot’s tools run no scripts, so they got a title and a few labels.',
      ),
      { kind: 'before' },
    ],
  };
}

/** The first three updates. */
function tried(rounds: readonly Round[]): Chapter {
  const step = (update: number, heading: string, lines: readonly string[]): Step => ({
    update,
    heading,
    went: went(rounds, update),
    lines,
  });
  return {
    heading: 'What we tried first',
    parts: [
      {
        kind: 'steps',
        steps: [
          step(1, 'We wrote the answer in plain sentences', [
            'The front page now opens with the day’s answer and its time. No other step has helped more.',
          ]),
          step(2, 'We made our lookup by name better', [
            `It knew more names, and ${format.number(FOUND.schoolsAdded)} more schools. But the chatbot never opened it.`,
          ]),
          step(3, 'We said who the answer is for', [
            `The page now says that its answer is for every school on the map. But a page tool sums it up for the chatbot, and all ${said(SUMMARIES.all - SUMMARIES.every)} summaries left that out. So this gain can be luck.`,
          ]),
        ],
      },
    ],
  };
}

/** The last update so far, and what it did for one school. */
function worked(rounds: readonly Round[]): Chapter {
  const { tries } = roundOf(rounds, LINK.update);
  const { school } = LINK;
  const all = tries.flatMap((each) => ofKind(each, 'school'));
  const without = {
    asked: all.length - school.opened,
    right: rightOf(all) - school.right,
  };
  const before = triesOf(rounds.filter(({ update }) => update > 0 && update <= UNSURE.through));
  const asked = sumOf(before, (each) => ofKind(each, 'school').length);
  return {
    heading: 'What worked for one school: a link',
    parts: [
      text(
        `Our front page can’t name all ${format.number(FOUND.schools)} schools. So ${said(UNSURE.said)} of ${String(asked)} answers about one school or district began with some form of “I could not confirm”. Update ${String(LINK.update)} gave the page one link that answers for any school by name.`,
      ),
      { kind: 'now' },
      { kind: 'card' },
      {
        kind: 'large',
        text: `The chatbot opened the link ${times(LINK.opened)}. ${capital(said(LINK.right))} of those answers were right.`,
      },
      text(
        `Asked with our name about one school or district, it got ${said(school.right)} of ${said(school.opened)} right with the link. Without it, ${said(without.right)} of ${said(without.asked)}. Neither try had a wrong answer, which was a first.`,
      ),
    ],
  };
}

/** What is still weak. */
function weak(rounds: readonly Round[]): Chapter {
  const { update, tries } = roundOf(rounds, LINK.update);
  const asked = tries.length * HALF;
  const opened = sumOf(tries, (each) => each.opened);
  const right = sumOf(tries, ({ named }) => countOf(named, 'ours'));
  const all = tries.map((each) => rightOf(allOf(each)));
  const every = triesOf(rounds);
  const nameless =
    every.length * HALF +
    rounds.length * SMALL_TEST.unnamed +
    sumOf(rounds, ({ moreSearches }) => moreSearches.tried);
  const found =
    sumOf(every, ({ searchesWithUs }) => searchesWithUs) +
    sumOf(
      rounds,
      ({ small: { foundBySearch }, moreSearches }) => foundBySearch + moreSearches.withUs,
    );
  return {
    heading: 'What still does not work',
    parts: [
      text(
        `The chatbot has to open our site first. After update ${String(update)}, it did for ${String(opened)} of ${String(asked)} questions with our name, and got ${String(right)} right. The other ${times(asked - opened)}, it got none.`,
      ),
      { kind: 'kinds' },
      text(
        `Luck is still big. On the same site, the two tries after update ${String(update)} got ${series(all.map(said))} of ${String(2 * HALF)} right.`,
      ),
      text(
        `Without our name, a search almost never finds us. In ${String(nameless)} tries, our site came up ${times(found)}.`,
      ),
    ],
  };
}

/** How the test was made, and its limits, each once. */
function tested(rounds: readonly Round[]): Chapter {
  const { newest } = ends(rounds);
  const every = triesOf(rounds);
  const unnamed = every.flatMap((each) => each.unnamed);
  const before = triesOf(rounds.filter(({ update }) => update < LINK.update));
  const wrong = sumOf(before, (each) => allOf(each).filter(isFalse).length);
  const closings = sumOf(every, ({ falseClosings }) => falseClosings);
  const days = [...new Map(rounds.map(({ day, closedSchools }) => [day, closedSchools]))];
  const { oneDay } = FOUND;
  return {
    heading: 'How we tested',
    parts: [
      {
        kind: 'notes',
        lines: [
          'For each question, the chatbot could search or open a page three times at most. A second chatbot checked its answers against our pages.',
          `Right means true on that day. For most schools, that was “no closing posted”. Our map had ${series(days.map(([day, count], at) => `${orNone(count)}${at === 0 ? plural(count, ' closing', ' closings') : ''} on ${dayOf(day)}`))}.`,
          `Without our name, ${said(rightOf(unnamed))} answers were right, but in ${said(countOf(unnamed, 'told'))} the chat knew our name from another question.`,
          `Some answers were close calls. Called the other way, the last ${newest.tries.length > 1 ? `${said(newest.tries.length)} tries` : 'try'} could get from ${said(Math.min(...newest.tries.map(({ between }) => between[0])))} to ${said(Math.max(...newest.tries.map(({ between }) => between[1])))} of ${String(2 * HALF)} right.`,
          `The rounds before update ${String(LINK.update)} had ${said(wrong)} wrong answers. ${closings === 0 ? 'None' : `${capital(said(closings))} ${plural(closings, 'answer', 'answers')} in all rounds`} had a school closed or open when it was not.`,
          `In a smaller test, ${said(SMALL_TEST.named)} questions had our name. It got ${orNone(ends(rounds).first.small.named)} right before, then ${series(rounds.slice(1).map(({ small: { named } }) => said(named)))}.`,
          `The first ${said(oneDay.updates)} updates went online within ${said(oneDay.hours)} hours, so a search had little time to read them.`,
        ],
      },
    ],
  };
}

/** The report's parts, in order: `aiSearchCopy.tips` stand before the last. */
function chapters(rounds: readonly Round[]): Chapter[] {
  return [
    problem(),
    tried(rounds),
    worked(rounds),
    weak(rounds),
    {
      heading: aiSearchCopy.tips.heading,
      parts: [{ kind: 'list', lines: aiSearchCopy.tips.lines }],
    },
    tested(rounds),
  ];
}

/** What a square says to a reader that sees none: "Right, from our site". */
function sign(mark: Mark): string {
  const { signs } = aiSearchCopy;
  if (mark === 'ours') return signs.ours;
  if (mark === 'elsewhere') return signs.elsewhere;
  return isRight(mark) ? signs.other : isFalse(mark) ? signs.false : signs.nothing;
}

/** What a line of squares says to one: "6 right from our site, 1 right some other way, 1 wrong, 4 …". */
function tally(marks: readonly Mark[]): string {
  const other = countOf(marks, 'told', 'elsewhere');
  return [
    `${String(countOf(marks, 'ours'))} right from our site`,
    ...(other === 0 ? [] : [`${String(other)} right some other way`]),
    `${String(marks.filter(isFalse).length)} wrong`,
    `${String(countOf(marks, 'nothing'))} with no right answer`,
  ].join(', ');
}

const wordCount = (line: string): number => line.split(/\s+/u).filter((word) => word !== '').length;

/** The figures of the front page: the first day's, and as the newest round read it. */
const front = Object.freeze({
  before: {
    title: `All ${String(FRONT_PAGE.before.words)} words the chatbot could get.`,
    lead: `Our front page on ${dayOf(FRONT_PAGE.before.day)}.`,
  },
  now: {
    title: `Our front page after update ${String(FRONT_PAGE.now.readInUpdate)}.`,
    lead: `Some of its ${format.number(FRONT_PAGE.now.words)} words. The newest are marked.`,
  },
});

/**
 * What the figure shows of the front page as the newest round read it: the start of its words after
 * the title and the signs, and the sentence with the link; and how many words it leaves out.
 */
function frontNow(): {
  heading: string;
  answer: string;
  every: string;
  link: string;
  rest: string;
} {
  const shown = aiSearchCopy.frontNow;
  const left = FRONT_PAGE.now.words - wordCount(Object.values(shown).join(' '));
  return { ...shown, rest: `… and ${format.number(left)} more words` };
}

/**
 * The link's answer for a school that is not there, in the words it had for a real one at the time of
 * the two tries after update 4 (api/src/ask.ts and ask-page.ts of that day). It is a picture of that
 * morning, so it stays as it is when the link's words change.
 */
function card(): { asked: string; answer: string; caution: string } {
  const { school, town } = MADE_UP;
  return {
    asked: `You asked: “${school}”`,
    answer: `${school} in ${town} has no closing or delay posted so far for Wed, Dec 30 or Thu, Dec 31 (as of 9:11 AM Eastern time on Wed, Dec 30). The snow day chance is not given now, as most schools are on winter break. The next one is for Mon, Jan 4 and shows on Sun, Jan 3.`,
    caution:
      'No closing posted does not mean that a school is open. Some closings never reach Snowlight, and it does not know every holiday. The school has the last word.',
  };
}

export const aiSearchFormat = /* @__PURE__ */ Object.freeze({
  byline,
  lead,
  small,
  roundsTitle,
  roundsLead: ROUNDS_LEAD,
  chapters,
  sign,
  tally,
  roundName,
  roundShort,
  tryName,
  front,
  frontNow,
  card,
  /** "5 of 12 right": a bar, to a reader that sees none. */
  barSaid: (marks: readonly Mark[]): string =>
    `${String(rightOf(marks))} of ${String(marks.length)} right`,
  /** Over the questions of one kind: "About one school or district, right out of 8". */
  kindOf: (kind: 'school' | 'site', all: number): string =>
    `${aiSearchCopy.kinds[kind]}, right out of ${String(all)}`,
});
