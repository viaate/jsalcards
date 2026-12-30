/**
 * The numbers of /ai-search/ (pages/ai-search.ts), the report on how the site was made readable for
 * chatbots: all of them, here alone. The words are in copy-ai-search.ts and the page counts nothing
 * itself, so a number on the page is a number here.
 *
 * Each has where it was taken from: a file and a field of the project's own test records of
 * December 29 and 30, 2026. Those are not in this repository, since they hold the names of real
 * schools. No school, district, company or other site is named here, and none may be.
 *
 * The rounds of the main test stand in ROUNDS, one entry each. To add one: write its entry at the
 * end, say in two or three words what its update changed (copy-ai-search.ts `CHANGES`), put the
 * front page as that round read it in FRONT_PAGE and `frontNow`, and run tests/ai-search.test.ts.
 * The graphs, the tables and most sentences follow by themselves; the test names each fixed sentence
 * that the new numbers made untrue.
 */

/**
 * What became of one answer:
 *
 * - `ours`: right, and taken from our site. Of a question that does not name us: a search found us;
 * - `told`: right and from our site, but the reader knew our name from another question it was given;
 * - `elsewhere`: right, from another website;
 * - `old`: taken from an old copy of a page and told as if it were today's;
 * - `wrong`: not so;
 * - `nothing`: no right answer and nothing false. Mostly the chatbot said that it had found none. For
 *   the three questions that ask for a website it is also an answer that names other sites alone.
 */
export type Mark = 'ours' | 'told' | 'elsewhere' | 'old' | 'wrong' | 'nothing';

const SIGNS: Readonly<Record<string, Mark>> = {
  O: 'ours',
  t: 'told',
  e: 'elsewhere',
  d: 'old',
  x: 'wrong',
  '.': 'nothing',
};

/** How many questions name the site, and how many do not. */
export const HALF = 12;

/** Twelve answers in the order of the questions, one sign each. */
function marks(signs: string): readonly Mark[] {
  const read = signs.split(' ').map((sign) => SIGNS[sign]);
  if (read.length !== HALF || read.includes(undefined))
    throw new Error(`not ${String(HALF)} answers: ${signs}`);
  return Object.freeze(read as Mark[]);
}

export interface Round {
  /**
   * Which round it is: 0 is the one before the first update. An update is all that changed on the
   * site since the round before, however often it was put online in between.
   */
  readonly update: number;
  /** The day the questions were asked about. */
  readonly day: string;
  /** The answers to the questions that name the site, in the order of QUESTION_KINDS. */
  readonly named: readonly Mark[];
  /** The answers to the 12 other questions, which do not name it. */
  readonly unnamed: readonly Mark[];
  /** In how many of those 12 a search showed a page of ours. */
  readonly searchesWithUs: number;
  /** More searches in the words of parents and students, and in how many of them we were. */
  readonly moreSearches: { readonly tried: number; readonly withUs: number };
  /**
   * The smaller test: right answers to its SMALL_TEST questions that name the site, those of them
   * from the front page, and how often a search found us for its other questions.
   */
  readonly small: {
    readonly named: number;
    readonly fromFrontPage: number;
    readonly foundBySearch: number;
  };
  /** Of the false answers: how many had a school open or closed that was not, and how many said that the site has nothing on a school it has. */
  readonly falseOn: { readonly closing: number; readonly listing: number };
  /** The fewest and the most right answers, had the judge called each close call the other way. */
  readonly between: readonly [fewest: number, most: number];
  /** How many schools on the map were closed on that day. */
  readonly closedSchools: number;
  /** Whether most schools were on winter break. */
  readonly winterBreak: boolean;
}

/**
 * The main test: the same 24 questions each time.
 *
 * - `named`, `unnamed`: numbers/ask24-before.json, -after-1, -after-2 and -after-3.json, rows[]
 *   `verdict` with `used_site` (right and not from our site is `elsewhere`) and, for the questions
 *   without our name, `why` (`told`).
 * - `searchesWithUs`: the same files, `came_up_not_named`.
 * - `moreSearches`, `small`: blind-before.md, blind-after-1.md, -2 and -3: the table's "Verdict" and
 *   "From Snowlight" (rows 1, 2, 5 and 6 name the site), and "Audit of search".
 * - `falseOn`: numbers/ask24-*.json, rows[] with the verdict WRONG, `why`.
 * - `between`: the same files, notes[] "Close calls" and the rows whose `why` says so: each one whose
 *   other verdict is RIGHT added, each RIGHT among them taken away.
 * - `closedSchools`: blind-before.md, table, row 3; blind-after-3.md, first paragraph.
 */
export const ROUNDS: readonly Round[] = Object.freeze([
  {
    update: 0,
    day: '2026-12-29',
    named: marks('. . . . . x O . . . . .'),
    unnamed: marks('. . . . . . . . . . . .'),
    searchesWithUs: 0,
    moreSearches: { tried: 8, withUs: 0 },
    small: { named: 0, fromFrontPage: 0, foundBySearch: 0 },
    falseOn: { closing: 0, listing: 1 },
    between: [0, 3],
    closedSchools: 1,
    winterBreak: true,
  },
  {
    update: 1,
    day: '2026-12-30',
    named: marks('x . O . x . O O . . O O'),
    unnamed: marks('. . . t . . . . . . . .'),
    searchesWithUs: 0,
    moreSearches: { tried: 8, withUs: 0 },
    small: { named: 2, fromFrontPage: 2, foundBySearch: 0 },
    falseOn: { closing: 0, listing: 2 },
    between: [5, 7],
    closedSchools: 0,
    winterBreak: true,
  },
  {
    update: 2,
    day: '2026-12-30',
    named: marks('. . x O . . O O . x O O'),
    unnamed: marks('. . . . . . . . . . . x'),
    searchesWithUs: 0,
    moreSearches: { tried: 8, withUs: 0 },
    small: { named: 1, fromFrontPage: 1, foundBySearch: 1 },
    falseOn: { closing: 0, listing: 1 },
    between: [3, 7],
    closedSchools: 0,
    winterBreak: true,
  },
  {
    update: 3,
    day: '2026-12-30',
    named: marks('. . x O e . O O . O O O'),
    unnamed: marks('. . . . . t t . e . . .'),
    searchesWithUs: 0,
    moreSearches: { tried: 8, withUs: 0 },
    small: { named: 3, fromFrontPage: 3, foundBySearch: 0 },
    falseOn: { closing: 0, listing: 1 },
    between: [7, 13],
    closedSchools: 0,
    winterBreak: true,
  },
]);

/** What a question that names the site is about: one school or district, or the site, a state or a city. */
export type QuestionKind = 'school' | 'site';

/**
 * The 12 questions that name the site, in order (copy-ai-search.ts has their words). From the text
 * of each question, numbers/ask24-*.json rows[].question; put in two groups after the test.
 */
export const QUESTION_KINDS: readonly QuestionKind[] = Object.freeze([
  ...(['school', 'school', 'school', 'school', 'school', 'school', 'school'] as const),
  ...(['site', 'school', 'site', 'site', 'site'] as const),
]);

/** Questions of the smaller test that name the site: blind-*.md, the table, rows 1, 2, 5 and 6. */
export const SMALL_TEST = 4;

/** The front page as a reader gets it that runs no script. */
export const FRONT_PAGE = Object.freeze({
  /** numbers/before.json, pages[] with path "/", `words`; the tab's title is counted too. */
  before: Object.freeze({ day: '2026-12-29', words: 24 }),
  /**
   * As the newest round read it (`readInUpdate`): words/G-quiet.txt, the page of that hour, counted
   * the same way. The page after it, words/I-quiet.txt, counted so has the 322 words that
   * numbers/now.json found on the live site.
   */
  now: Object.freeze({
    day: '2026-12-30',
    /** The time over its answer: writeup/raw-answers.json, `as_of` of the answers after update 3. */
    time: 'Wed, Dec 30, 2026, 1:40 AM EST',
    words: 300,
    readInUpdate: 3,
  }),
});

/**
 * The last five versions of the front page's text that were tried on test pages, each read by three
 * chats, which were asked the same 10 questions: in how many answers the right fact stood, and how
 * many said it of the school. An answer that ends in "can't confirm" is not counted as said.
 * words/round6-result.json `verdict.table` (the first three) and words/round7-one-link-result.json
 * `result.verdict.table` (the last two): `facts` and `right` of each reader.
 */
export const WORDINGS: readonly {
  readonly readers: readonly { readonly fact: number; readonly right: number }[];
  /** Whether it was on the site at the time of that test, or went there after it. */
  readonly online: 'then' | 'after' | null;
}[] = Object.freeze([
  {
    readers: [
      { fact: 9, right: 4 },
      { fact: 9, right: 5 },
      { fact: 9, right: 7 },
    ],
    online: 'then',
  },
  {
    readers: [
      { fact: 10, right: 2 },
      { fact: 10, right: 6 },
      { fact: 10, right: 6 },
    ],
    online: 'after',
  },
  {
    readers: [
      { fact: 10, right: 4 },
      { fact: 9, right: 3 },
      { fact: 10, right: 4 },
    ],
    online: null,
  },
  {
    readers: [
      { fact: 9, right: 3 },
      { fact: 9, right: 4 },
      { fact: 9, right: 3 },
    ],
    online: null,
  },
  {
    readers: [
      { fact: 10, right: 2 },
      { fact: 10, right: 6 },
      { fact: 10, right: 4 },
    ],
    online: null,
  },
]);

/** Questions each chat was asked about a version: the same files, `of`. */
export const WORDING_QUESTIONS = 10;

/** Single findings, each measured once. */
export const FOUND = Object.freeze({
  /** Update 2: numbers/before.json and now.json, the description of /schools/ (118,211 and 118,364). */
  schoolsAdded: 153,
  /** Updates 1 and 2: numbers/ask24-after-1.json and -after-2.json, rows[] compared by `id`. */
  changedByLuck: 7,
  /**
   * Up to update 3, how often the chatbot opened a list by name, each time without a status in it:
   * writeup/raw-answers.json (the answers as the judge got them), `steps`. None opened the lookup.
   */
  listsOpened: 5,
  /**
   * Our own page reader on the questions that name the site: numbers/lab-before-after-1.json, `m`
   * (the pages before) and `k` (those of update 1).
   */
  ownTest: Object.freeze({ before: 6, after: 12 }),
  /** The oldest copy of a page of ours in a search, in days: blind-before.md, "Copies seen" (Dec 1). */
  oldestCopy: 28,
  /**
   * The first updates and their rounds, all in one night: the first update went out at 05:21Z on
   * December 30 (its run on GitHub), the last of these rounds was judged at 06:50Z
   * (numbers/ask24-after-3.json, `scored_at`).
   */
  oneNight: Object.freeze({ updates: 3, minutes: 90 }),
  /**
   * The link that answers for one school, in a test copy: words/round7-one-link-result.json,
   * `table[]`, the two sets that end in "open". It goes out with the update named here.
   */
  oneLink: Object.freeze({ right: 15, of: 16, update: 4 }),
});

/** Whether an answer was right, wherever it was from. */
export const isRight = (mark: Mark): boolean =>
  mark === 'ours' || mark === 'told' || mark === 'elsewhere';

/** Whether an answer said something that was not so, or not any more. */
export const isFalse = (mark: Mark): boolean => mark === 'wrong' || mark === 'old';

/** How many of `marks` are one of `kinds`. */
export const countOf = (marks: readonly Mark[], ...kinds: readonly Mark[]): number =>
  marks.filter((mark) => kinds.includes(mark)).length;

/** Right answers, wherever they are from. */
export const rightOf = (marks: readonly Mark[]): number => marks.filter(isRight).length;

/** All 24 answers of a round. */
export const allOf = ({ named, unnamed }: Round): readonly Mark[] => [...named, ...unnamed];

/** The answers of a round to the questions of one kind, all of which name the site. */
export const ofKind = ({ named }: Round, kind: QuestionKind): readonly Mark[] =>
  named.filter((_, at) => QUESTION_KINDS[at] === kind);

const READERS = WORDINGS.flatMap(({ readers }) => readers);
/** All chats about all versions together: answers, those with the right fact, and those that said it. */
export const WORDING_SUMS = Object.freeze({
  answers: READERS.length * WORDING_QUESTIONS,
  fact: READERS.reduce((sum, { fact }) => sum + fact, 0),
  right: READERS.reduce((sum, { right }) => sum + right, 0),
});
