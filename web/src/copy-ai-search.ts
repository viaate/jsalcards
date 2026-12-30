/**
 * The words of /ai-search/ (pages/ai-search.ts), the report on how the site was made readable for
 * chatbots: the problem, what was tried and what each update did, what still does not work, and what
 * others can do. Only the build reads this file, so no script the site ships carries it. The same
 * rules hold here as in src/copy.ts, and `npm run lint:copy` reads this file as the site's copy
 * (scripts/check-copy.mjs COPY_MODULES): so it says "chatbot" for what was tested.
 *
 * Every number comes from pages/ai-search-data.ts. A sentence that a new round changes is made here
 * from the rounds; a sentence of one moment names it ("after update 4"), so it stays true; and the
 * few fixed ones that new numbers could make untrue (the headline, the heading over the link, the
 * title of the questions) are held to the newest round by tests/ai-search.test.ts.
 *
 * What it must keep to: each limit is said once, the smallness of the test in the gray box at the
 * top and the rest in "How we tested"; an update tried twice says each try, never their sum alone;
 * right answers to the 12 questions with the site's address in them and to the 12 without it are
 * never one number after the first day; nothing promises that a chatbot is right about a school; and
 * no school, district, company, chatbot or other site is named.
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
  QUESTION_KINDS,
  rightOf,
  SMALL_TEST,
  SUMMARIES,
  triesOf,
  WRONG,
} from './pages/ai-search-data.ts';
import type { Mark, Round } from './pages/ai-search-data.ts';

/** What the page answers: its title before the site's name, and what a link to it says. */
const QUESTION = 'Can a chatbot tell if your school is closed?';

/** What each update changed, the first one first: its name in the graph ("Update 1: …"). */
const CHANGES: readonly string[] = [
  'plain sentences',
  'better lookup by name',
  'one answer for every school',
  'a link to look up any school',
];

export const aiSearchCopy = /* @__PURE__ */ Object.freeze({
  title: `${QUESTION} | ${copy.appName}`,
  link: QUESTION,
  description:
    'A small chatbot saw only 23 words on the front page of our snow day site. We changed it, and asked the same 24 questions after each update.',
  /** The heading, in two parts: how it was, and how it is. */
  headline: 'A chatbot saw only 23 words on our front page.',
  turn: 'Now it finds answers there.',

  /** What each sign in the graphs says. */
  signs: Object.freeze({
    ours: 'Right, from our site',
    other: 'Right, some other way',
    elsewhere: 'Right, from another website',
    false: 'Wrong',
    nothing: 'Neither right nor wrong',
  }),
  showAll: 'All answers, one square each',
  withName: 'With our web address in the question',
  withoutName: 'Without it',
  round: 'Round',
  answers: 'Answers, the right ones first',
  right: 'Right',
  before: 'Before',
  after: 'After update',
  question: 'Question',
  /** The tries of one update, in order. */
  tries: Object.freeze([', first try', ', second try', ', third try']),

  /** The front page's own words on the first day, all of them. */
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
  /**
   * What the chatbot said of one and the same school, asked in the same words (writeup/raw-answers.json
   * "before" and raw-answers-4.json "after-4", n2): on the first day, when it had read those words, and
   * in the first try after update 4, when it had opened the link. Each is a sentence of its answer,
   * with "[the school]" for the name and "…" for the time. In the second try it did not open our site for it.
   */
  said: Object.freeze({
    before: Object.freeze({
      asked: 'Asked about one school, the chatbot said:',
      quote:
        '“I could not confirm anything about [the school] or a snow day chance from snowlightmap.com.”',
    }),
    link: Object.freeze({
      asked: 'The same question as on December 29, in the first try:',
      quote:
        '“[The school]: snowlightmap.com’s lookup\u00a0… shows no closing or delay posted for Wed Dec 30 or Thu Dec 31.”',
    }),
  }),
  /**
   * Its words as the newest round read them (FRONT_PAGE.now), without the title, the signs and the
   * time over the answer: the start, and the sentence with the link.
   */
  frontNow: Object.freeze({
    heading: 'Is your school closed today or tomorrow?',
    answer:
      'No school or district on the map shows a closing, delay or remote day so far for today (Wed, Dec 30).',
    link: `To check one school, district, town or ZIP code, open https://${MADE_UP.address} with its name and state at the end, and a plus sign for each space.`,
  }),

  /** The title says what the graph found. */
  kinds: Object.freeze({
    title: 'About our site, mostly right. About one school, it depends.',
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
    lead: 'How an answer looks, with a made-up school name.',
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
const uncapital = (text: string): string => text.slice(0, 1).toLowerCase() + text.slice(1);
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

/** The right answers of each try of a round to the questions with our address in them. */
const rightsOf = ({ tries }: Round): number[] => tries.map(({ named }) => rightOf(named));

/** Over the heading: "A report by Snowlight · December 30, 2026", the day of the newest round. */
function byline(rounds: readonly Round[]): string {
  const { day } = ends(rounds).newest;
  return `A report by ${copy.appName} · ${dayOf(day)}, ${day.slice(0, 4)}`;
}

/** The first paragraphs: what was asked, what was changed, what came of it, and the title's answer. */
function lead(rounds: readonly Round[]): string[] {
  const { first, newest } = ends(rounds);
  const [now = 0, again] = rightsOf(newest);
  const school = newest.tries.map((each) => ofKind(each, 'school'));
  return [
    `${copy.appName} is a map of school closings and snow day chances. On ${dayOf(first.day)}, we asked a small chatbot ${String(2 * HALF)} everyday questions. It got ${orNone(sumOf(first.tries, (each) => rightOf(allOf(each))))} right.`,
    `So we changed our site ${times(newest.update)}, and asked again after each update. With our web address in the question, as in half of them, it went from ${said(sum(rightsOf(first)))} right to ${said(now)} of ${String(HALF)}.${again === undefined ? '' : ` A second try got ${said(again)}.`}`,
    `Can it tell if your school is closed? Sometimes: about one school or district, it got ${orNone(rightOf(school[0] ?? []))} of ${said(school[0]?.length ?? 0)} right${school
      .slice(1)
      .map((marks) => `, then ${orNone(rightOf(marks))}`)
      .join('')}.`,
  ];
}

/** The gray box under the first graph: how small the test is, once for the whole page. */
function small(rounds: readonly Round[]): string {
  const days = new Set(rounds.map(({ day }) => day)).size;
  const isUntested = rounds.every(
    ({ update, closedSchools }) => update === 0 || closedSchools === 0,
  );
  return [
    `This is a small test: one company’s small chatbot, on ${said(days)} days of winter break.`,
    ...(isUntested
      ? ['No school on our map had a closing after our updates, so a real snow day is untested.']
      : []),
    'Always check with your school.',
  ].join(' ');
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
/** And under it what a bar counts, and one of the questions, but for the name in it. */
const ROUNDS_LEAD = `Right answers out of ${String(HALF)}. “Check snowlightmap.com: is [a school] closed?” was one question.`;

/**
 * What an update did, with our address in the question: "From 1 to 5 right", "Still 5 right", "From 7
 * to 9 right. In the second try, 7 as before".
 */
function went(rounds: readonly Round[], update: number): string {
  const [before = 0] = rightsOf(roundOf(rounds, update - 1));
  const [now = 0, again] = rightsOf(roundOf(rounds, update));
  const first =
    before === now
      ? `Still ${String(now)} right`
      : `From ${String(before)} to ${String(now)} right`;
  if (again === undefined) return first;
  return `${first}. In the second try, ${String(again)}${again === before ? ' as before' : ''}`;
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
  | { readonly kind: 'text' | 'large' | 'went'; readonly text: string }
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
        'Our front page is a map drawn by a script, which is code that runs in a browser. The chatbot’s tools run no scripts, so they got a title and a few labels. Each school on our map had a plain page, but the chatbot opened none.',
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
            'The front page now opens with the day’s answer and its time.',
          ]),
          step(2, 'We made our lookup by name better', [
            'It now knew more names, but the chatbot never opened it.',
          ]),
          step(3, 'We said who the answer is for', [
            `The page now says its answer is for every school. But a page tool sums it up for the chatbot, and all ${said(SUMMARIES.all - SUMMARIES.every)} summaries left that out. One new right answer came from another website, and one from our new count of schools.`,
          ]),
        ],
      },
    ],
  };
}

/** The last update so far: the link, each try by itself, and what it did for one school. */
function worked(rounds: readonly Round[]): Chapter {
  const { update, school } = LINK;
  const { withIt, without } = school;
  const [one, two] = LINK.tries;
  return {
    heading: 'What helped when used: a link to look up any school',
    parts: [
      { kind: 'went', text: `Update ${String(update)}: ${uncapital(went(rounds, update))}.` },
      text(
        `Our front page can’t name all ${format.number(FOUND.schools)} schools. So we put a link to our lookup on it.`,
      ),
      { kind: 'now' },
      { kind: 'card' },
      {
        kind: 'large',
        text: `In the first try, the chatbot opened the link for ${said(one.opened)} of ${String(2 * HALF)} questions, and got ${said(one.right)} right. In the second, for ${said(two.opened)}, and got ${said(two.right)}.`,
      },
      text('Neither try had a wrong answer, which was a first.'),
      text(
        `When it opened our site for one school or district, it got ${said(withIt.right)} of ${said(withIt.opened)} right with the link. Without it, ${said(without.right)} of ${said(without.opened)}. That is a hint, not proof.`,
      ),
    ],
  };
}

/** What is still weak. */
function weak(rounds: readonly Round[]): Chapter {
  const { update, tries } = ends(rounds).newest;
  const skipped = sumOf(tries, ({ opened }) => HALF - opened);
  // Right without our site: then "none of those" would be too much to say.
  const other = sumOf(tries, ({ named }) => countOf(named, 'elsewhere'));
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
  const named = sumOf(every, ({ namedSearchesWithUs }) => namedSearchesWithUs);
  return {
    heading: 'What still does not work',
    parts: [
      ...(skipped === 0
        ? []
        : [
            text(
              `The chatbot has to open our site first. After update ${String(update)}, it skipped that ${times(skipped)}${other === 0 ? ', and got none of those right' : ''}.`,
            ),
          ]),
      { kind: 'kinds' },
      text(
        `Without our address, a search almost never finds us: ${times(found)} in ${String(nameless)} tries. With it, a search showed us ${times(named)} in ${String(every.length * HALF)}, so the chatbot mostly opened the address itself.`,
      ),
    ],
  };
}

/** How the test was made, and its limits, each once. */
function tested(rounds: readonly Round[]): Chapter {
  const { first, newest } = ends(rounds);
  const since = triesOf(rounds.filter(({ update }) => update >= LINK.update));
  const wrong = sumOf(since, (each) => allOf(each).filter(isFalse).length);
  const closings = sumOf(since, ({ falseClosings }) => falseClosings);
  const [fewest, most] = [
    Math.min(...newest.tries.map(({ between }) => between[0])),
    Math.max(...newest.tries.map(({ between }) => between[1])),
  ];
  return {
    heading: 'How we tested',
    parts: [
      {
        kind: 'notes',
        lines: [
          'For each question, the chatbot could search or open a page up to three times. A second chatbot checked its answers against our pages.',
          `Right means true on that day: mostly “no closing posted”, even on winter break. The one real closing, on ${dayOf(first.day)}, it missed.`,
          `With a stricter or kinder judge, the last ${newest.tries.length > 1 ? `${said(newest.tries.length)} tries` : 'try'} could have had ${said(fewest)} to ${said(most)} right.`,
          `The ${wrong === 0 ? '' : 'first '}${said(WRONG.all)} wrong answers were about websites, not closings: ${said(WRONG.notShown)} said our site can’t show one school, but it can.${wrong === 0 ? '' : ` Since then there ${plural(wrong, 'was', 'were')} ${said(wrong)} more.${closings === 0 ? '' : ` ${wrong === 1 ? 'It' : `${capital(said(closings))} of these`} had a school closed or open when it was not.`}`}`,
          `In a smaller test, ${said(SMALL_TEST.named)} of ${said(SMALL_TEST.named + SMALL_TEST.unnamed)} questions had our web address. It got ${orNone(first.small.named)} of those right at first, then ${series(rounds.slice(1).map(({ small: { named } }) => said(named)))}.`,
        ],
      },
    ],
  };
}

/**
 * Under every answer, folded with them: how those to the questions without our address were right,
 * which the signs there call "some other way".
 */
function told(rounds: readonly Round[]): string {
  const unnamed = triesOf(rounds).flatMap((each) => each.unnamed);
  return `Without our address, ${said(rightOf(unnamed))} of ${String(unnamed.length)} answers were right. In ${said(countOf(unnamed, 'told'))} of those, the chatbot knew the address from another question.`;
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
    `${String(countOf(marks, 'nothing'))} neither right nor wrong`,
  ].join(', ');
}

/**
 * Under the title of the questions: what a column is, which update has more than one, and how many
 * questions never got a right answer.
 */
function kindsLead(rounds: readonly Round[]): string {
  const again = rounds
    .filter(({ tries }) => tries.length > 1)
    .map(({ update, tries }) => `, asked ${times(tries.length)} after update ${String(update)}`)
    .join('');
  const tries = triesOf(rounds);
  const never = QUESTION_KINDS.filter((_, at) =>
    tries.every(({ named }) => !isRight(named[at] ?? 'nothing')),
  ).length;
  return `The ${String(HALF)} questions with our address${again}.${never === 0 ? '' : ` ${capital(said(never))} never got a right answer.`}`;
}

/** How many words a text has: what spaces part, where it holds a letter or a digit. A lone "|" is none. */
const wordCount = (line: string): number =>
  line.split(/\s+/u).filter((piece) => /[\p{L}\p{N}]/u.test(piece)).length;

/** The figures of the front page: the first day's, and as the newest round read it. */
const front = Object.freeze({
  before: {
    title: `All ${String(FRONT_PAGE.before.words)} words the chatbot could get.`,
    lead: `Our front page on ${dayOf(FRONT_PAGE.before.day)}.`,
  },
  now: {
    title: `Our front page after update ${String(FRONT_PAGE.now.readInUpdate)}.`,
    lead: `Some of its ${format.number(FRONT_PAGE.now.words)} words.`,
  },
});

/**
 * What the figure shows of the front page as the newest round read it: the start of its words after
 * the title and the signs, and the sentence with the link; and how many words it leaves out.
 */
function frontNow(): {
  heading: string;
  answer: string;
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
  kindsLead,
  told,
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
