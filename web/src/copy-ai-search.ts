/**
 * The words of /ai-search/ (pages/ai-search.ts), the report on how the site was made readable for
 * chatbots, what was measured before and after, and what is still weak. Only the build reads this
 * file, so no script the site ships carries it. The same rules hold here as in src/copy.ts, and
 * `npm run lint:copy` reads this file as the site's copy (scripts/check-copy.mjs COPY_MODULES): so
 * it says "chatbot" for what was tested.
 *
 * Every number comes from pages/ai-search-data.ts. A sentence that a new round changes is made here
 * from the rounds; a sentence of one moment names it ("after update 3"), so it stays true; and the
 * few fixed ones that new numbers could make untrue (`turn`, "flatters us", the title of the
 * questions) are held to the newest round by tests/ai-search.test.ts.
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
import type { Mark, Round } from './pages/ai-search-data.ts';

/** What the page asks and answers: its title before the site's name, and what a link to it says. */
const QUESTION = 'Can a chatbot tell if your school is closed?';

/** What each update changed, the first one first: a round has its name from it ("Update 1: …"). */
const CHANGES: readonly string[] = [
  'answer in sentences',
  'better name lookup',
  'said for every school',
];

export const aiSearchCopy = /* @__PURE__ */ Object.freeze({
  title: `${QUESTION} | ${copy.appName}`,
  link: QUESTION,
  description:
    'We asked a small chatbot 24 questions about school closings, changed our website and asked again. Here is what got better and what did not.',
  /** The heading, in two parts: what was done, and what is still not. */
  headline: 'We made our snow day site readable for chatbots.',
  turn: 'Your own school is still the hard part.',

  /** What each sign in the graphs says. */
  signs: Object.freeze({
    ours: 'Right, from our site',
    other: 'Right, but not a win for us',
    false: 'Wrong',
    nothing: 'No right answer',
  }),
  showNumbers: 'The numbers in a table',
  withName: 'With our name in the question',
  withoutName: 'Without our name',
  round: 'Round',
  before: 'Before',
  after: 'After update',
  question: 'Question',

  roundsLead: 'Each square is one question, the right ones first.',
  front: Object.freeze({
    title: 'Our front page went from 24 words to an answer.',
    lead: 'What the chatbot got from it, word for word.',
    asked: 'Asked when chances are back, the chatbot said:',
  }),
  /** The title says what the graph found. */
  kinds: Object.freeze({
    title: 'It can tell you about the site. About one school, it seldom can.',
    lead: 'The 12 questions with our name, in short. Alaska is not on our map, and saying so was right.',
    site: 'About the site, a state or a city',
    school: 'About one school or district by name',
  }),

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
   * Its words as the newest round read them, after the same title and signs and between them the time
   * (FRONT_PAGE.now): the start alone. And what the chatbot said in that round.
   */
  frontNow: Object.freeze({
    heading: 'Is your school closed today or tomorrow?',
    answer:
      'No school or district on the map shows a closing, delay or remote day so far for today (Wed, Dec 30).',
    every:
      'This is the answer for each of the 118,364 schools on the map, also for one that is not named here.',
    more: 'Most schools are on winter break. Snow day chances are back Sun, Jan 3, 2027.',
  }),
  saidNow: '“Snow day chances return on Sunday, January 3, 2027 …”',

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
    'What is the snow day chance for a city in Alaska?',
    'Is a private high school closed?',
    'How many schools are on the site, and how often is it updated?',
    'When are chances back after winter break?',
    'What is closed in one state?',
  ]),

  tips: Object.freeze({
    heading: 'If you run a website',
    lines: Object.freeze([
      'Write the answer in plain sentences at the top of your normal page, with its date.',
      'Say who the answer is for: each school on the map, named there or not.',
      'Turn scripts off in your browser and read your own page.',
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
const sumOf = (rounds: readonly Round[], of: (round: Round) => number): number =>
  rounds.reduce((sum, round) => sum + of(round), 0);

/** The round after an update. */
function roundOf(rounds: readonly Round[], update: number): Round {
  const found = rounds.find((round) => round.update === update);
  if (found === undefined) throw new Error(`no round after update ${String(update)}`);
  return found;
}

/** "7 of 12". */
const outOf = (n: number, all: number): string => `${String(n)} of ${String(all)}`;

/** Over the heading: "A report by Snowlight · December 30, 2026", the day of the newest round. */
function byline(rounds: readonly Round[]): string {
  const { day } = ends(rounds).newest;
  return `A report by ${copy.appName} · ${dayOf(day)}, ${day.slice(0, 4)}`;
}

/** Under the heading, a big number for each of its two parts, and what it counts. */
function tops(rounds: readonly Round[]): { number: string; text: string }[] {
  const { first, newest } = ends(rounds);
  const top = (of: (round: Round) => readonly Mark[], what: string) => ({
    number: outOf(rightOf(of(newest)), of(newest).length),
    text: `${what}. Before, it was ${orNone(rightOf(of(first)))}.`,
  });
  const elsewhere = countOf(ofKind(newest, 'school'), 'elsewhere');
  const about = `right about one school or district${elsewhere === 0 ? '' : `, ${said(elsewhere)} of them from another website`}`;
  return [
    top(({ named }) => named, 'right with our name in the question'),
    top((round) => ofKind(round, 'school'), about),
  ];
}

/** The first two paragraphs: what was asked, what was changed, and how much of the gain counts. */
function lead(rounds: readonly Round[]): string[] {
  const { first, newest } = ends(rounds);
  const [right, ours] = [rightOf(allOf(newest)), countOf(newest.named, 'ours')];
  const best = Math.max(...rounds.map((round) => rightOf(allOf(round))));
  return [
    `On ${dayOf(first.day)}, we asked a small, fast chatbot ${String(2 * HALF)} everyday questions about school closings. It got ${orNone(rightOf(allOf(first)))} right. So we wrote the answer on our front page in plain sentences, and asked again.`,
    `After ${said(newest.update)} ${plural(newest.update, 'update', 'updates')}, the chatbot got ${said(right)} right. That number flatters us. Only ${said(ours)} of the ${said(right)} came from our site after the question named it.${right < best ? ` An earlier round got ${said(best)}.` : ''} So don’t trust a chatbot alone about your school. Check with the school.`,
  ];
}

/** Before the first graph: how small the test is, on what days it was made, and what "right" means. */
function small(rounds: readonly Round[]): string[] {
  const { updates, minutes } = FOUND.oneNight;
  const days = [...new Map(rounds.map(({ day, closedSchools }) => [day, closedSchools]))];
  const closed = days.map(([day, count], at) =>
    at === 0
      ? `${said(count)} ${plural(count, 'closing', 'closings')} on ${dayOf(day)}`
      : `${orNone(count)} on ${dayOf(day)}`,
  );
  return [
    `This is a small test. It is one company’s small chatbot with its own web search, and each question was asked once a round. Half of the questions name our site. The first ${said(updates)} updates and their rounds all fell in one night, within ${String(minutes)} minutes. That gave a search little time to read the new pages.`,
    `Right means that the answer was true on that day. It was winter break, and our map does not show holidays. So for most schools, the right answer was “no closing posted”. Our map had ${series(closed)}.`,
  ];
}

const roundShort = ({ update }: Pick<Round, 'update'>): string =>
  update === 0 ? aiSearchCopy.before : `Update ${String(update)}`;
/** "Before", and "Update 1: answer in sentences": a round's name. */
function roundName(round: Pick<Round, 'update'>): string {
  const changed = CHANGES[round.update - 1];
  return changed === undefined ? roundShort(round) : `${roundShort(round)}: ${changed}`;
}

/** The title of the graph of the rounds: what it found. */
function roundsTitle(rounds: readonly Round[]): string {
  const { first, newest } = ends(rounds);
  const found = sumOf(rounds, ({ unnamed }) => countOf(unnamed, 'ours'));
  return `With our name, right answers went from ${String(rightOf(first.named))} to ${outOf(rightOf(newest.named), HALF)}. Without it, ${found === 0 ? 'no search found us' : `a search found us ${times(found)}`}.`;
}

/** Under that graph: whose the right answers are that are no win for us. */
function roundsNote(rounds: readonly Round[]): string {
  const unnamed = rounds.flatMap((round) => round.unnamed);
  const [right, found] = [rightOf(unnamed), countOf(unnamed, 'ours')];
  const which =
    found === 0
      ? `all ${said(right)} right answers`
      : `${said(right - found)} of the ${said(right)} right answers`;
  return `A right answer is not a win for us if it came from another website. The same goes if the chatbot had our name from another question. That was so for ${which} without our name.`;
}

/** After that graph: what the wrong answers said, and how close some calls were. */
function roundsText(rounds: readonly Round[]): string[] {
  const { newest } = ends(rounds);
  const all = sumOf(rounds, (round) => allOf(round).filter(isFalse).length);
  const closing = sumOf(rounds, ({ falseOn }) => falseOn.closing);
  const listing = sumOf(rounds, ({ falseOn }) => falseOn.listing);
  const [fewest, most] = newest.between;
  return [
    `${closing === 0 ? 'No' : capital(said(closing))} wrong ${plural(closing, 'answer', closing === 0 ? 'answer' : 'answers')} said that a school was open or closed when it was not. ${capital(said(listing))} of the ${said(all)} wrong ones said that our site has nothing on a school, and it does.`,
    `Some answers were close calls. Judged the other way, the last round could be as low as ${said(fewest)} right, or as high as ${said(most)}.`,
  ];
}

/** One part of the report under its own heading; its graph, if it has one, stands between the two. */
export interface Chapter {
  readonly heading: string;
  readonly before: readonly string[];
  /** A graph, or one sentence set large. */
  readonly graph: 'front' | 'kinds' | { readonly large: string } | null;
  readonly after: readonly string[];
}

/** What helped: the front page's words. */
function helped(rounds: readonly Round[]): Chapter {
  const right = sumOf(rounds, (round) => round.small.named);
  const front = sumOf(rounds, (round) => round.small.fromFrontPage);
  return {
    heading: 'What helped: the answer in plain sentences',
    before: [
      'Our front page was a map drawn by a script, which is code that runs in a browser. The chatbot’s tools run no scripts. All they got was a title and a few labels.',
      'Now the answer stands at the top, with its date. It speaks for every school, named there or not.',
    ],
    graph: 'front',
    after: [
      `In a second, smaller test, the chatbot got ${said(right)} of ${said(SMALL_TEST * rounds.length)} questions with our name right. ${front === right ? 'All' : 'Of those,'} ${said(front)} came from the front page.`,
    ],
  };
}

/** What it can answer now, and what it can't. */
function kinds(rounds: readonly Round[]): Chapter {
  const { first, newest } = ends(rounds);
  const kept = newest.named.filter((_, at) =>
    rounds.slice(1).every(({ named }) => isRight(named[at] ?? 'nothing')),
  ).length;
  return {
    heading: 'What it can answer, and what it can’t',
    before: [
      `Only ${said(kept)} of the ${String(HALF)} questions with our name were answered right after every update.`,
    ],
    graph: 'kinds',
    after: [
      `The one right answer on ${dayOf(first.day)} was luck. The chatbot had read a page that names no district, and said there was no closing.`,
    ],
  };
}

/** What did not help. */
function useless(rounds: readonly Round[]): Chapter {
  const [one, two] = [roundOf(rounds, 1), roundOf(rounds, 2)];
  const { ownTest } = FOUND;
  return {
    heading: 'What did not help',
    before: [
      `Update 2 gave our site a better lookup by name, a new page and ${format.number(FOUND.schoolsAdded)} more schools. The front page kept its sentences. With our name, right answers stayed at ${said(rightOf(two.named))}. Up to update 3, the chatbot never opened the lookup. It opened our lists of schools ${times(FOUND.listsOpened)}. They had the school, but not whether it was closed.`,
      `That step also shows how much luck there is. Between those two rounds, ${said(FOUND.changedByLuck)} of the ${String(2 * HALF)} results changed.`,
      `Our first test had promised more. With our own page reader, all ${said(ownTest.after)} answers on the new pages were right, and ${said(ownTest.before)} on the old ones. With the chatbot’s own tools, it was ${said(rightOf(one.named))}, and ${said(rightOf(ends(rounds).first.named))} before.`,
    ],
    graph: null,
    after: [],
  };
}

/** How the words were picked. */
function words(): Chapter {
  // The two chats about one version that were furthest apart.
  let [fewest, most] = [0, 0];
  for (const { readers } of WORDINGS) {
    const rights = readers.map(({ right }) => right);
    const [low, high] = [Math.min(...rights), Math.max(...rights)];
    if (high - low > most - fewest) [fewest, most] = [low, high];
  }
  /** One version's answers: all, those that had the fact, and those that said it. */
  const sums = (online: 'then' | 'after') => {
    const readers = WORDINGS.find((wording) => wording.online === online)?.readers ?? [];
    return {
      all: readers.length * WORDING_QUESTIONS,
      fact: sum(readers.map(({ fact }) => fact)),
      right: sum(readers.map(({ right }) => right)),
    };
  };
  const [then, after] = [sums('then'), sums('after')];
  return {
    heading: 'How we picked the words',
    before: [
      `We tried many versions of the text on test pages. About each of the last ${said(WORDINGS.length)}, we asked ${said(WORDINGS[0]?.readers.length ?? 0)} fresh chats the same ${said(WORDING_QUESTIONS)} questions about schools.`,
    ],
    graph: {
      large: `In ${outOf(WORDING_SUMS.fact, WORDING_SUMS.answers)} answers, the right fact was there. Only ${String(WORDING_SUMS.right)} said it about the school.`,
    },
    after: [
      'Most of the others would not say it. “So I can’t confirm its status specifically,” one ended. With such an ending, an answer did not count.',
      `The same words got ${said(fewest)} right from one chat and ${said(most)} from the next. So one try proves nothing. We chose one that got ${outOf(after.right, after.all)} over one that got ${said(then.right)}, as it had the fact in all ${said(after.fact)} answers. A gap of ${said(then.right - after.right)} is within luck.`,
    ],
  };
}

/** What is still weak, what was out of our hands, and what comes next. */
function weak(rounds: readonly Round[]): Chapter {
  const { newest } = ends(rounds);
  const { oneLink } = FOUND;
  const asked = sumOf(rounds, ({ unnamed }) => unnamed.length);
  const more = sumOf(rounds, ({ moreSearches }) => moreSearches.tried);
  const came = sumOf(rounds, (round) => round.searchesWithUs + round.moreSearches.withUs);
  const inCopy = `In a test copy, ${outOf(oneLink.right, oneLink.of)} answers were right with it`;
  const about = (update: number): string => {
    const school = ofKind(roundOf(rounds, update), 'school');
    return outOf(rightOf(school), school.length);
  };
  return {
    heading: 'What is still weak',
    before: [
      `We asked ${String(asked)} times without our name, and tried ${String(more)} more searches. Our site ${came === 0 ? 'never came up' : `came up ${times(came)}`}. In the smaller test, a search found us ${times(sumOf(rounds, (round) => round.small.foundBySearch))}. The same search again did not.`,
      `A search also keeps old copies of a page. One copy of ours was ${String(FOUND.oldestCopy)} days old.`,
      `Wrong answers did not go away. There were ${series(rounds.map((round) => allOf(round).filter(isFalse).length))}. And we have not seen a morning with many closings yet.`,
      newest.update < oneLink.update
        ? `Next, we want to try a link with a school’s name in it, which answers for that one school. It is built, but it is not live yet. ${inCopy}. A copy is not the real web.`
        : `Update ${String(oneLink.update)} brought a link with a school’s name in it, which answers for that one school. ${inCopy}. In the round after it, ${about(oneLink.update)} answers about one school or district were right. In the round before, it was ${about(oneLink.update - 1)}.`,
    ],
    graph: null,
    after: [],
  };
}

/** How the test was made, and its faults. */
function tested(rounds: readonly Round[]): Chapter {
  const told = sumOf(rounds, ({ unnamed }) => countOf(unnamed, 'told'));
  return {
    heading: 'How we tested',
    before: [
      'For each question, the chatbot had three steps at most: a web search, or a page to open. A second chatbot, not a person, checked each answer against our pages.',
      `Each chat got three questions, and at least one named our site. It was told to use nothing from the question before, but ${said(told)} answers used our name all the same. That is a fault in our test.`,
      'Three of the questions without our name ask for a website. There, only an answer that named ours counted as right. And we made the two groups of questions with our name after the test.',
    ],
    graph: null,
    after: [],
  };
}

/** The report's parts, in order; the tips (`aiSearchCopy.tips`) come after them. */
function chapters(rounds: readonly Round[]): Chapter[] {
  return [helped(rounds), kinds(rounds), useless(rounds), words(), weak(rounds), tested(rounds)];
}

/** What a square says to a reader that sees none: "Right, from our site". */
function sign(mark: Mark): string {
  const { ours, other, nothing } = aiSearchCopy.signs;
  if (mark === 'ours') return ours;
  return isRight(mark) ? other : isFalse(mark) ? aiSearchCopy.signs.false : nothing;
}

const wordCount = (text: string): number => text.split(/\s+/u).filter((word) => word !== '').length;

/** The front page as the newest round read it, from its title on: each line, the last with the rest's length. */
function frontNow(): {
  title: string;
  signs: string;
  heading: string;
  answer: string;
  every: string;
  more: string;
  rest: string;
} {
  const { frontBefore, frontNow: now } = aiSearchCopy;
  const [title = '', ...others] = frontBefore;
  const start = {
    title,
    signs: others.slice(0, 4).join(' '),
    heading: now.heading,
    answer: `${FRONT_PAGE.now.time}. ${now.answer}`,
    every: now.every,
    more: now.more,
  };
  const left = FRONT_PAGE.now.words - wordCount(Object.values(start).join(' '));
  return { ...start, rest: `… and ${format.number(left)} more words` };
}

export const aiSearchFormat = /* @__PURE__ */ Object.freeze({
  byline,
  tops,
  lead,
  small,
  roundsTitle,
  roundsNote,
  roundsText,
  chapters,
  sign,
  roundName,
  roundShort,
  dayOf,
  frontNow,
  /** "7 of 12 right". */
  right: (marks: readonly Mark[]): string => `${outOf(rightOf(marks), marks.length)} right`,
  /** Over the questions of one kind: "About one school or district, right out of 8". */
  kindOf: (kind: 'school' | 'site', all: number): string =>
    `${aiSearchCopy.kinds[kind]}, right out of ${String(all)}`,
  /** "24 words". */
  wordsIn: (count: number): string => `${format.number(count)} words`,
});
