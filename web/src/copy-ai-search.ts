/**
 * The words of /ai-search/ (pages/ai-search.ts), the report on how the site was made readable for
 * chatbots, what was measured before and after, and what is still weak. Only the build reads this
 * file, so no script the site ships carries it. The same rules hold here as in src/copy.ts, and
 * `npm run lint:copy` reads this file as the site's copy (scripts/check-copy.mjs COPY_MODULES): so
 * it says "chatbot" for what was tested.
 *
 * Every number comes from pages/ai-search-data.ts. A sentence that a new round changes is made here
 * from the rounds; a sentence of one moment says so ("by update 3"), so it stays true; and the few
 * fixed ones that new numbers could make untrue (`headline`, `turn`, "flatters us", the titles of
 * the graphs) are held to the newest round by tests/ai-search.test.ts.
 *
 * What it must keep to: right answers with and without the site's name are never one number alone; a
 * right answer that is not ours is said to be so; nothing promises that a chatbot is right about a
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
  ofKind,
  rightOf,
  SMALL_TEST,
  WORDING_QUESTIONS,
  WORDING_SUMS,
  WORDINGS,
} from './pages/ai-search-data.ts';
import type { Mark, QuestionKind, Round } from './pages/ai-search-data.ts';

/** What the page asks and answers: its title before the site's name, and what a link to it says. */
const QUESTION = 'Can a chatbot tell if your school is closed?';

export const aiSearchCopy = /* @__PURE__ */ Object.freeze({
  title: `${QUESTION} | ${copy.appName}`,
  link: QUESTION,
  description:
    'We asked a small chatbot 24 questions about school closings, changed our website and asked again. Here is what got better and what did not.',
  /** The heading, in two parts: what was done, and what is still not. */
  headline: 'We made our snow day site readable for chatbots.',
  turn: 'Your own school is still the hard part.',

  /** What each sign in the graphs says; in the graph of the versions, their own words. */
  signs: Object.freeze({
    ours: 'Right, from our site',
    other: 'Right, but not a win for us',
    false: 'Wrong',
    nothing: 'No answer',
  }),
  wordSigns: Object.freeze({
    ours: 'Said the right thing about the school',
    other: 'Had the right fact, but would not say it of the school',
    nothing: 'Did not have the fact',
  }),
  showNumbers: 'The numbers in a table',
  withName: 'With our name in the question',
  withoutName: 'Without our name',
  round: 'Round',
  before: 'Before',
  after: 'After update',
  question: 'Question',
  version: 'Version',
  rightInAll: 'Right in all',
  factInAll: 'Had the fact',

  /** The titles of the graphs: each says what the graph found. */
  rounds: Object.freeze({
    title: 'With our name, more answers are right. Without it, no search here found us.',
    lead: 'Each square is one question to the chatbot.',
    note: 'A right answer is not a win for us if it came from another website, or if the reader knew our name already. The two sets of questions are not the same.',
  }),
  front: Object.freeze({
    title: 'Our front page went from 24 words to an answer.',
    lead: 'What a reader without scripts got from it, word for word.',
    untested:
      'The last round read the version just before this one, so these exact words are not tested yet.',
  }),
  kinds: Object.freeze({
    title: 'It can tell you about the site. About one school, it seldom can.',
    lead: 'The 12 questions with our name, in short.',
    site: 'About the site or a whole state',
    school: 'About one school or district',
  }),
  words: Object.freeze({
    title: 'The right fact was there. The chatbot would not say it fits the school.',
  }),

  /** The front page's own words on the first day: all of them. */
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
  /** The start of its words now, but for the title and the line with the time. */
  frontNow: Object.freeze({
    heading: 'Is your school closed today or tomorrow?',
    answer:
      'No school or district on the map shows a closing, delay or remote day so far for today (Wed, Dec 30).',
    every:
      'This is the answer for each of the 118,364 schools on the map, also for one that is not named here.',
    more: 'Most schools are on winter break. Snow day chances are back Sun, Jan 3, 2027.',
  }),

  /**
   * The questions that name the site, in the order of QUESTION_KINDS, in short: with no school's
   * name, and without their "today", which is the day of each round.
   */
  questions: Object.freeze([
    'Is this high school closed?',
    'What is this school’s status and its chance?',
    'Is this junior high open?',
    'What is this high school’s snow day chance?',
    'Is this public school closed?',
    'What is the status of this high school?',
    'Does this district have a closing?',
    'What is the snow day chance for a city in Alaska?',
    'Is this private high school closed?',
    'How many schools are on the site, and how often is it updated?',
    'When are chances back after winter break?',
    'What is closed in this state?',
  ]),

  tips: Object.freeze({
    heading: 'If you run a website',
    lines: Object.freeze([
      'Write the answer in plain sentences at the top of your normal page, with its date.',
      'Say who the answer is for.',
      'Ask a real chatbot, and ask more than once. One good try can be luck.',
      'Count the questions with your name and those without it apart.',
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

const sumOf = (rounds: readonly Round[], of: (round: Round) => number): number =>
  rounds.reduce((sum, round) => sum + of(round), 0);

/** The round after an update. */
function roundOf(rounds: readonly Round[], update: number): Round {
  const found = rounds.find((round) => round.update === update);
  if (found === undefined) throw new Error(`no round after update ${String(update)}`);
  return found;
}

/** Over the heading: "A report by Snowlight · December 30, 2026", the day of the newest round. */
function byline(rounds: readonly Round[]): string {
  const { day } = ends(rounds).newest;
  return `A report by ${copy.appName} · ${dayOf(day)}, ${day.slice(0, 4)}`;
}

/** The first two paragraphs: what was asked, what was changed, and how much of the gain counts. */
function lead(rounds: readonly Round[]): string[] {
  const { first, newest } = ends(rounds);
  const right = rightOf(allOf(newest));
  const school = ofKind(newest, 'school');
  const times = rightOf(school);
  return [
    `On ${dayOf(first.day)}, we asked a small, fast chatbot ${String(2 * HALF)} everyday questions about school closings. It got ${orNone(rightOf(allOf(first)))} right. Our front page was a map drawn by a script, which is code that runs in a browser. A reader that runs no scripts saw only ${format.number(FRONT_PAGE.before.words)} words.`,
    `So we wrote the answer on the page in plain sentences. On ${dayOf(newest.day)}, after ${said(newest.update)} ${plural(newest.update, 'update', 'updates')}, the chatbot got ${said(right)} right. That number flatters us. Only ${said(countOf(newest.named, 'ours'))} of the ${said(right)} came from our site after the question named it. Asked about one school or district, it was right ${said(times)} ${plural(times, 'time', 'times')} out of ${said(school.length)}.`,
  ];
}

/** Before the first graph: how small the test is, and on what days it was made. */
function small(rounds: readonly Round[]): string {
  const days = new Map(rounds.map(({ day, closedSchools }) => [day, closedSchools]));
  const closed = [...days].map(([day, count], at) =>
    at === 0
      ? `${capital(count === 0 ? 'no' : said(count))} ${plural(count, 'school was', 'schools were')} closed on ${dayOf(day)}`
      : `${orNone(count)} on ${dayOf(day)}`,
  );
  return `This is a small test. It is one company’s small chatbot with its own web search, and each question was asked once a round. It was winter break. ${series(closed)}.`;
}

/** "Before, December 29" and "Update 1, December 30": a round's name. */
const roundName = ({ update, day }: Round): string => `${roundShort({ update })}, ${dayOf(day)}`;
const roundShort = ({ update }: Pick<Round, 'update'>): string =>
  update === 0 ? aiSearchCopy.before : `Update ${String(update)}`;

/** "7 of 12". */
const outOf = (n: number, all: number): string => `${String(n)} of ${String(all)}`;

/** One part of the report under its own heading; its graph, if it has one, stands between the two. */
export interface Chapter {
  readonly heading: string;
  readonly before: readonly string[];
  readonly graph: 'front' | 'kinds' | 'words' | null;
  readonly after: readonly string[];
}

/** What was asked, and what came back. */
function asked(rounds: readonly Round[]): Chapter {
  const unnamed = rounds.flatMap((round) => round.unnamed);
  const [told, elsewhere] = [countOf(unnamed, 'told'), countOf(unnamed, 'elsewhere')];
  const readers = plural(told, 'a reader that', 'readers that');
  return {
    heading: 'What we asked, and what came back',
    before: [
      'Half of the questions name our site. The other half don’t, so the chatbot has to find a site by itself. It could search the web and open pages, in three steps at most. A second chatbot, not a person, checked each answer against our pages.',
      `With our name in the question, right answers went ${series(rounds.map(({ named }) => rightOf(named)))} of ${String(HALF)}. Without it, they went ${series(rounds.map((round) => rightOf(round.unnamed)))}. None of those ${said(told + elsewhere)} means that a search found us. ${capital(said(told))} came from ${readers} knew our name from another question. ${capital(said(elsewhere))} came from ${plural(elsewhere, 'another website', 'other websites')}.`,
      'That some readers knew our name is a fault in our test. Each had three questions at once, and at least one named us.',
    ],
    graph: null,
    after: [],
  };
}

/** What a reader without scripts gets from the front page. */
function page(rounds: readonly Round[]): Chapter {
  const right = sumOf(rounds, (round) => round.small.right);
  return {
    heading: 'What a chatbot saw on our page',
    before: [
      'The chatbot’s page reader runs no scripts. So all it got from our front page was a title and a few labels.',
      `Now the same page gives it ${format.number(FRONT_PAGE.now.words)} words. The answer stands at the top, with its date. It speaks for every school, named there or not.`,
    ],
    graph: 'front',
    after: [
      `We also ran a smaller test with ${said(SMALL_TEST)} other questions. Right answers there went ${series(rounds.map((round) => round.small.right))}. Of those ${said(right)}, ${said(sumOf(rounds, (round) => round.small.fromFrontPage))} came from the front page. That is our best sign that the plain sentences did the work.`,
    ],
  };
}

/** What it can answer now, and what it can't. */
function kinds(rounds: readonly Round[]): Chapter {
  const { first, newest } = ends(rounds);
  const went = (kind: QuestionKind): string =>
    `${series(rounds.map((round) => rightOf(ofKind(round, kind))))} of ${String(ofKind(newest, kind).length)}`;
  const school = ofKind(newest, 'school');
  const elsewhere = countOf(school, 'elsewhere');
  const notOurs =
    elsewhere === 0
      ? ''
      : `, and ${said(elsewhere)} of the last ${said(rightOf(school))} came from ${plural(elsewhere, 'another website', 'other websites')}`;
  return {
    heading: 'What it can answer, and what it can’t',
    before: [
      `${capital(said(ofKind(newest, 'site').length))} of the questions with our name are about the site or a whole state. Right answers to those went ${went('site')}. The other ${said(school.length)} are about one school or district. Those went ${went('school')}${notOurs}. We made these two groups after the test.`,
    ],
    graph: 'kinds',
    after: [
      `The one right answer on ${dayOf(first.day)} was luck. The chatbot had read a page that names no district, and said there was no closing.`,
      'So don’t trust a chatbot alone about your school. Check with the school.',
    ],
  };
}

/** What did not help. */
function useless(rounds: readonly Round[]): Chapter {
  const [one, two] = [roundOf(rounds, 1), roundOf(rounds, 2)];
  return {
    heading: 'What did not help',
    before: [
      `Update 2 gave our site a better lookup by name, a new page and ${format.number(FOUND.schoolsAdded)} more schools. The sentences on the front page stayed the same. Right answers went from ${said(rightOf(allOf(one)))} to ${said(rightOf(allOf(two)))}.`,
      `That also shows how much luck there is. Between those two rounds, ${said(FOUND.changedByLuck)} of the ${String(2 * HALF)} results changed.`,
      `Lists of schools in plain text files did not help either. By update 3, the chatbot had opened one ${said(FOUND.listsOpened)} times that we know of, and got no answer there.`,
      `Our own test at home had promised too much. With our own page reader, ${outOf(FOUND.homeTest, HALF)} answers were right. With the real tools, the same pages gave ${outOf(rightOf(one.named), HALF)}.`,
    ],
    graph: null,
    after: [],
  };
}

/** How the words were picked. */
function words(): Chapter {
  // The two readers of one version that were furthest apart.
  let [fewest, most] = [0, 0];
  for (const { readers } of WORDINGS) {
    const rights = readers.map(({ right }) => right);
    const [low, high] = [Math.min(...rights), Math.max(...rights)];
    if (high - low > most - fewest) [fewest, most] = [low, high];
  }
  const sums = WORDINGS.map(({ readers }) => readers.reduce((sum, { right }) => sum + right, 0));
  const chosen = sums[WORDINGS.findIndex((wording) => wording.chosen)] ?? 0;
  const each = (WORDINGS[0]?.readers.length ?? 0) * WORDING_QUESTIONS;
  return {
    heading: 'How we picked the words',
    before: [
      `We wrote the same facts in ${said(WORDINGS.length)} ways on test pages. ${capital(said(WORDINGS[0]?.readers.length ?? 0))} readers got each version, and all had the same ${String(WORDING_QUESTIONS)} questions about schools.`,
    ],
    graph: 'words',
    after: [
      `The right fact stood in ${outOf(WORDING_SUMS.fact, WORDING_SUMS.answers)} answers. Only ${String(WORDING_SUMS.right)} of them said it of the school. Most of the others said they could not confirm it.`,
      `The same words got ${said(fewest)} right from one reader and ${said(most)} from the next. So one try proves nothing. The best version got ${outOf(Math.max(...sums), each)}. The one we then put online got ${String(chosen)}, which is about the same.`,
    ],
  };
}

/** What a site can't change. */
function fixed(rounds: readonly Round[]): Chapter {
  const asked = sumOf(rounds, ({ unnamed }) => unnamed.length);
  const more = sumOf(rounds, ({ moreSearches }) => moreSearches.tried);
  return {
    heading: 'What a site can’t change',
    before: [
      `When nobody names a site, the search picks one. We asked ${String(asked)} times without our name, and tried ${String(more)} more searches. Our site never came up. In the smaller test it did once. The same search again did not bring it back.`,
      `A site can’t choose how old a search’s copy of a page is. One copy of ours was ${String(FOUND.oldestCopy)} days old. Others were newer.`,
    ],
    graph: null,
    after: [],
  };
}

/** What is still weak, and what comes next. */
function weak(rounds: readonly Round[]): Chapter {
  const { newest } = ends(rounds);
  const { names, oneAddress } = FOUND;
  const inCopy = `In a test copy, ${outOf(oneAddress.right, oneAddress.of)} answers were right`;
  return {
    heading: 'What is still weak',
    before: [
      `Questions about one school come first. False answers did not go away either. There were ${series(rounds.map((round) => allOf(round).filter(isFalse).length))}. And we have not seen a real morning with many closings yet.`,
      `Our own lookup by name got better. It finds all ${String(names.now)} names we try, typed as people say them, and it was ${said(names.before)} before. But by update 3, we know of no answer that used it.`,
      newest.update < oneAddress.update
        ? `Next, we want to try an address that answers for one school. It is built, but it is not live yet. ${inCopy}. A copy is not the real web, so we will ask the same questions again.`
        : `Update ${String(oneAddress.update)} brought an address that answers for one school. ${inCopy}. A copy is not the real web, as the last round shows.`,
    ],
    graph: null,
    after: [],
  };
}

/** The report's parts, in order; the tips (`aiSearchCopy.tips`) come after them. */
function chapters(rounds: readonly Round[]): Chapter[] {
  return [
    asked(rounds),
    page(rounds),
    kinds(rounds),
    useless(rounds),
    words(),
    fixed(rounds),
    weak(rounds),
  ];
}

/** What a square says to a reader that sees none: "Right, from our site". */
function sign(mark: Mark): string {
  const { ours, other, nothing } = aiSearchCopy.signs;
  if (mark === 'ours') return ours;
  return isRight(mark) ? other : isFalse(mark) ? aiSearchCopy.signs.false : nothing;
}

/** Under the graph of the versions' title: what it holds. */
const wordsLead = (): string =>
  `Each square is one answer. Each strip of ${String(WORDING_QUESTIONS)} is one reader.`;

const wordCount = (text: string): number => text.split(/\s+/u).filter((word) => word !== '').length;

/** After the start of the front page's words: "… and 260 more words". */
function moreWords(): string {
  const { heading, answer, every, more } = aiSearchCopy.frontNow;
  const shown = wordCount([heading, answer, every, more].join(' '));
  return `… and ${format.number(FRONT_PAGE.now.words - shown)} more words`;
}

export const aiSearchFormat = /* @__PURE__ */ Object.freeze({
  byline,
  lead,
  small,
  chapters,
  sign,
  roundName,
  roundShort,
  outOf,
  dayOf,
  wordsLead,
  moreWords,
  /** "24 words". */
  wordsIn: (count: number): string => `${format.number(count)} words`,
  version: (at: number): string => `Version ${String(at + 1)}`,
  reader: (at: number): string => `Reader ${String(at + 1)}`,
});
