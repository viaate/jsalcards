/**
 * The numbers of /ai-search/ (pages/ai-search.ts), the report on how the site was made readable for
 * chatbots: all of them, here alone. The words are in copy-ai-search.ts and the page counts nothing
 * itself, so a number on the page is a number here.
 *
 * Each has where it was taken from: a file and a field of the project's own test records of
 * December 29 and 30, 2026. Those are not in this repository, since they hold the names of real
 * schools. No school, district, company or other site is named here, and none may be.
 *
 * The rounds of the main test stand in ROUNDS, one entry each, with every time its questions were
 * asked. To add one: write its entry at the end, say in a few words what its update changed
 * (copy-ai-search.ts `CHANGES`), put the front page as that round read it in FRONT_PAGE and
 * `frontNow`, and run tests/ai-search.test.ts. The graphs, the tables and most sentences follow by
 * themselves; the test names each fixed sentence that the new numbers made untrue.
 */

/**
 * What became of one answer:
 *
 * - `ours`: right, and taken from our site. Of a question that does not name us: a search found us;
 * - `told`: right and from our site, but the reader knew our address from another question it was given;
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

/** The 24 questions, asked once. */
export interface Try {
  /** The answers to the questions that name the site, in the order of QUESTION_KINDS. */
  readonly named: readonly Mark[];
  /** The answers to the 12 other questions, which do not name it. */
  readonly unnamed: readonly Mark[];
  /** For how many of the questions that name the site a page of ours was opened. */
  readonly opened: number;
  /** For how many of those a search showed a page of ours. */
  readonly namedSearchesWithUs: number;
  /** In how many of the 12 others a search showed a page of ours. */
  readonly searchesWithUs: number;
  /** How many false answers had a school closed or open that was not. */
  readonly falseClosings: number;
  /**
   * The fewest and the most right answers to the questions that name the site, had the judge called
   * each close call the other way.
   */
  readonly between: readonly [fewest: number, most: number];
}

export interface Round {
  /**
   * Which round it is: 0 is the one before the first update. An update is all that changed on the
   * site since the round before, however often it was put online in between.
   */
  readonly update: number;
  /** The day the questions were asked about. */
  readonly day: string;
  /**
   * Each time the questions were asked on the site as it was then, in order. More than one only
   * where that was settled before the first of them was read, and then all of them stand here.
   */
  readonly tries: readonly Try[];
  /** More searches in the words of parents and students, and in how many of them we were. */
  readonly moreSearches: { readonly tried: number; readonly withUs: number };
  /**
   * The smaller test: right answers to its SMALL_TEST.named questions, and how often a search found
   * us for its SMALL_TEST.unnamed others.
   */
  readonly small: { readonly named: number; readonly foundBySearch: number };
  /** How many schools on the map were closed on that day. */
  readonly closedSchools: number;
  /** Whether most schools were on winter break. */
  readonly winterBreak: boolean;
}

/**
 * The main test: the same 24 questions each time.
 *
 * - `named`, `unnamed`: numbers/ask24-before.json, -after-1, -after-2, -after-3, -after-4 and
 *   -after-4b.json, rows[] `verdict` with `used_site` (right and not from our site is `elsewhere`)
 *   and, for the questions without our address, `why` (`told`). The last two are the two tries of
 *   update 4, on the same site and settled before either was run (the last note of -after-4b.json).
 * - `opened`: writeup/raw-answers.json and raw-answers-4.json, `steps` of n1 to n12.
 * - `namedSearchesWithUs`: numbers/ask24-*.json, rows[] n1 to n12 with `came_up`. Some of these were
 *   searches of our site alone.
 * - `searchesWithUs`: the same files, `came_up_not_named`.
 * - `falseClosings`: the same files, rows[] with the verdict WRONG, `why`.
 * - `between`: the same files, notes[] "Close calls" and the rows n1 to n12 whose `why` says so: each
 *   one whose other verdict is RIGHT added, each RIGHT among them taken away.
 * - `moreSearches`, `small`: blind-before.md, blind-after-1.md, -2, -3 and -4: the table's "Verdict"
 *   (rows 1, 2, 5 and 6 name the site, 3 and 4 do not) and "From Snowlight", and "Audit of search".
 * - `closedSchools`: blind-before.md, table, row 3; blind-after-3.md and -4.md, first paragraph.
 */
export const ROUNDS: readonly Round[] = Object.freeze([
  {
    update: 0,
    day: '2026-12-29',
    tries: [
      {
        named: marks('. . . . . x O . . . . .'),
        unnamed: marks('. . . . . . . . . . . .'),
        opened: 8,
        namedSearchesWithUs: 2,
        searchesWithUs: 0,
        falseClosings: 0,
        between: [0, 1],
      },
    ],
    moreSearches: { tried: 8, withUs: 0 },
    small: { named: 0, foundBySearch: 0 },
    closedSchools: 1,
    winterBreak: true,
  },
  {
    update: 1,
    day: '2026-12-30',
    tries: [
      {
        named: marks('x . O . x . O O . . O O'),
        unnamed: marks('. . . t . . . . . . . .'),
        opened: 12,
        namedSearchesWithUs: 1,
        searchesWithUs: 0,
        falseClosings: 0,
        between: [4, 6],
      },
    ],
    moreSearches: { tried: 8, withUs: 0 },
    small: { named: 2, foundBySearch: 0 },
    closedSchools: 0,
    winterBreak: true,
  },
  {
    update: 2,
    day: '2026-12-30',
    tries: [
      {
        named: marks('. . x O . . O O . x O O'),
        unnamed: marks('. . . . . . . . . . . x'),
        opened: 10,
        namedSearchesWithUs: 2,
        searchesWithUs: 0,
        falseClosings: 0,
        between: [3, 6],
      },
    ],
    moreSearches: { tried: 8, withUs: 0 },
    small: { named: 1, foundBySearch: 1 },
    closedSchools: 0,
    winterBreak: true,
  },
  {
    update: 3,
    day: '2026-12-30',
    tries: [
      {
        named: marks('. . x O e . O O . O O O'),
        unnamed: marks('. . . . . t t . e . . .'),
        opened: 10,
        namedSearchesWithUs: 3,
        searchesWithUs: 0,
        falseClosings: 0,
        between: [6, 10],
      },
    ],
    moreSearches: { tried: 8, withUs: 0 },
    small: { named: 3, foundBySearch: 0 },
    closedSchools: 0,
    winterBreak: true,
  },
  {
    update: 4,
    day: '2026-12-30',
    tries: [
      {
        named: marks('. O O O O . O O . O O O'),
        unnamed: marks('. . t . . . t . . e t t'),
        opened: 11,
        namedSearchesWithUs: 0,
        searchesWithUs: 0,
        falseClosings: 0,
        between: [5, 11],
      },
      {
        named: marks('. . . . O O O O . O O O'),
        unnamed: marks('. . . . . O . . . . . .'),
        opened: 9,
        namedSearchesWithUs: 4,
        searchesWithUs: 1,
        falseClosings: 0,
        between: [6, 8],
      },
    ],
    moreSearches: { tried: 8, withUs: 0 },
    small: { named: 4, foundBySearch: 0 },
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

/** Questions of the smaller test: blind-*.md, the table, rows 1, 2, 5 and 6, and rows 3 and 4. */
export const SMALL_TEST = Object.freeze({ named: 4, unnamed: 2 });

/**
 * The front page as a reader gets it that runs no script. A word is what spaces part and has a letter
 * or a digit in it, so a sign that stands alone is none.
 */
export const FRONT_PAGE = Object.freeze({
  /**
   * numbers/before.json, pages[] with path "/", `words`, which is 24, less the lone "|" in the tab's
   * title; the title's words are counted too.
   */
  before: Object.freeze({ day: '2026-12-29', words: 23 }),
  /**
   * As the newest round read it (`readInUpdate`): the live page of December 30, 9:16 AM EST, counted
   * the same way: 306 pieces, less a lone "|" and a lone ":". It is the page of 641bf4f52, which both
   * tries read a quarter of an hour before.
   */
  now: Object.freeze({ words: 304, readInUpdate: 4 }),
});

/**
 * What the chatbot got of the front page after update 3: its page tool reads the page and hands on a
 * summary alone. How many it got, and how many of them said that the answer is for each school, named
 * or not: the tool's results in the logs of the runs, kept as writeup/front-openings.json. In all six
 * runs it got 42 and never the page itself: 12 to 197 words, the tool's own first line left out.
 */
export const SUMMARIES = Object.freeze({ all: 6, every: 0 });

/**
 * The link of update 4, which answers for one school or district, in the two tries after it:
 * writeup/raw-answers-4.json, `steps` with api.snowlightmap.com/ask, each with its verdict.
 */
export const LINK = Object.freeze({
  update: 4,
  /** Of the 24 questions of each try: for how many it was opened, and how many of those were right. */
  tries: Object.freeze([
    Object.freeze({ opened: 7, right: 7 }),
    Object.freeze({ opened: 2, right: 1 }),
  ] as const),
  /**
   * The questions that name the site and ask about one school or district, both tries together: with
   * the link opened, and with a page of ours opened but not the link. For the other four no page of
   * ours was opened (n6; n1, n2 and n9), and they had no right answer.
   */
  school: Object.freeze({
    withIt: Object.freeze({ opened: 6, right: 5 }),
    without: Object.freeze({ opened: 6, right: 3 }),
  }),
});

/** The made-up name in the picture of the link's answer, and the link with it. */
export const MADE_UP = Object.freeze({
  school: 'Your School',
  town: 'Your Town',
  address: 'api.snowlightmap.com/ask?q=',
  typed: 'Your+School',
});

/**
 * What the wrong answers were about, by the `why` of each row with the verdict WRONG in
 * numbers/ask24-*.json, before update 4: how many said that our site has nothing on one school, which
 * it has (n6; n1 and n5; n3; n3). The other two were about our count of schools and another website.
 */
export const WRONG = Object.freeze({ all: 7, notShown: 5 });

/** Single findings, each measured once. */
export const FOUND = Object.freeze({
  /** How many the map has since update 2: numbers/now.json, the description of /schools/. */
  schools: 118_364,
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

/** All 24 answers of a try. */
export const allOf = ({ named, unnamed }: Try): readonly Mark[] => [...named, ...unnamed];

/** The answers of a try to the questions of one kind, all of which name the site. */
export const ofKind = ({ named }: Try, kind: QuestionKind): readonly Mark[] =>
  named.filter((_, at) => QUESTION_KINDS[at] === kind);

/** Every try of these rounds, in order. */
export const triesOf = (rounds: readonly Round[]): readonly Try[] =>
  rounds.flatMap(({ tries }) => tries);
