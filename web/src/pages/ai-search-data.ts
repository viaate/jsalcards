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
 * end, look at FRONT_PAGE (what the page says now, and which round read it), and run
 * tests/ai-search.test.ts. The graphs, the tables and most sentences follow by themselves; the test
 * names each fixed sentence that the new numbers made untrue.
 */

/**
 * What became of one answer:
 *
 * - `ours`: right, and taken from our site. Of a question that does not name us: a search found us;
 * - `told`: right and from our site, but the reader knew our name from another question it was given;
 * - `elsewhere`: right, from another website;
 * - `old`: taken from an old copy of a page and told as if it were today's;
 * - `wrong`: not so;
 * - `nothing`: no answer to the question.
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
  /** How many updates of the site were out: 0 is the round before the first. */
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
  /** The smaller test of SMALL_TEST questions: right answers, those from the front page, and how often a search found us there. */
  readonly small: {
    readonly right: number;
    readonly fromFrontPage: number;
    readonly foundBySearch: number;
  };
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
 * - `moreSearches`, `small`: blind-before.md, blind-after-1.md, -2 and -3: the line "Score", the
 *   table's "Verdict" and "From Snowlight", and "Audit of search".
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
    small: { right: 0, fromFrontPage: 0, foundBySearch: 0 },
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
    small: { right: 2, fromFrontPage: 2, foundBySearch: 0 },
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
    small: { right: 2, fromFrontPage: 1, foundBySearch: 1 },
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
    small: { right: 3, fromFrontPage: 3, foundBySearch: 0 },
    closedSchools: 0,
    winterBreak: true,
  },
]);

/** What a question that names the site is about: one school or district, or the site or a whole state. */
export type QuestionKind = 'school' | 'site';

/**
 * The 12 questions that name the site, in order (copy-ai-search.ts has their words). From the text
 * of each question, numbers/ask24-*.json rows[].question; put in two groups after the test.
 */
export const QUESTION_KINDS: readonly QuestionKind[] = Object.freeze([
  ...(['school', 'school', 'school', 'school', 'school', 'school', 'school'] as const),
  ...(['site', 'school', 'site', 'site', 'site'] as const),
]);

/** Questions in the smaller test: blind-*.md, the line "Score: x of 6 right". */
export const SMALL_TEST = 6;

/** The front page as a reader gets it that runs no script. */
export const FRONT_PAGE = Object.freeze({
  /** numbers/before.json, pages[] with path "/", `words`; the tab's title is counted too. */
  before: Object.freeze({ day: '2026-12-29', words: 24 }),
  /**
   * numbers/now.json, the same field, read by the same script. `readInUpdate` is the round that read
   * these very sentences, or null while none has: FACTS.json, front_page_words_now_text.
   */
  now: Object.freeze({ day: '2026-12-30', words: 322, readInUpdate: null as number | null }),
});

/**
 * One text in five versions, each read by three readers, who were asked the same 10 questions: in
 * how many answers the right fact stood, and how many said it of the school.
 * words/round6-result.json `verdict.table` (the first three) and words/round7-one-link-result.json
 * `result.verdict.table` (the last two): `facts` and `right` of each reader.
 */
export const WORDINGS: readonly {
  readonly readers: readonly { readonly fact: number; readonly right: number }[];
  /** Whether it went on the site after that test. */
  readonly chosen: boolean;
}[] = Object.freeze([
  {
    readers: [
      { fact: 9, right: 4 },
      { fact: 9, right: 5 },
      { fact: 9, right: 7 },
    ],
    chosen: false,
  },
  {
    readers: [
      { fact: 10, right: 2 },
      { fact: 10, right: 6 },
      { fact: 10, right: 6 },
    ],
    chosen: true,
  },
  {
    readers: [
      { fact: 10, right: 4 },
      { fact: 9, right: 3 },
      { fact: 10, right: 4 },
    ],
    chosen: false,
  },
  {
    readers: [
      { fact: 9, right: 3 },
      { fact: 9, right: 4 },
      { fact: 9, right: 3 },
    ],
    chosen: false,
  },
  {
    readers: [
      { fact: 10, right: 2 },
      { fact: 10, right: 6 },
      { fact: 10, right: 4 },
    ],
    chosen: false,
  },
]);

/** Questions each reader of a version was asked: the same files, `of`. */
export const WORDING_QUESTIONS = 10;

/** Single findings, each measured once. */
export const FOUND = Object.freeze({
  /** Update 2: numbers/before.json and now.json, the description of /schools/ (118,211 and 118,364). */
  schoolsAdded: 153,
  /** Updates 1 and 2: numbers/ask24-after-1.json and -after-2.json, rows[] compared by `id`. */
  changedByLuck: 7,
  /** Up to update 3: numbers/ask24-*.json, rows[].why that says a list by name was opened. */
  listsOpened: 3,
  /** Our own page reader on the pages of update 1: numbers/lab-before-after-1.json, `k`. */
  homeTest: 12,
  /** The oldest copy of a page of ours in a search, in days: REPORT.md, "What I measured myself". */
  oldestCopy: 27,
  /** Our own lookup by name: numbers/before.json and now.json, names[].found, the same 14 names. */
  names: Object.freeze<Record<'before' | 'now' | 'of', number>>({ before: 5, now: 14, of: 14 }),
  /**
   * The address that answers for one school, in a test copy: words/round7-one-link-result.json,
   * `table[]`, the two sets that end in "open". It goes out with the update named here.
   */
  oneAddress: Object.freeze({ right: 15, of: 16, update: 4 }),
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
/** All readers of all versions together: answers, those with the right fact, and those that said it. */
export const WORDING_SUMS = Object.freeze({
  answers: READERS.length * WORDING_QUESTIONS,
  fact: READERS.reduce((sum, { fact }) => sum + fact, 0),
  right: READERS.reduce((sum, { right }) => sum + right, 0),
});
