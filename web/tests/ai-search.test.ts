/**
 * /ai-search/ (src/pages/ai-search.ts), the report on how the site was made readable for chatbots:
 * every number on it is one of its data's (src/pages/ai-search-data.ts); each fixed sentence that a
 * new round could make untrue holds for the newest one; it reads plainly, needs no script, has its
 * numbers beside each graph, and names no school, company or other site. Two made-up next rounds, a
 * better one and a worse one, go through the same page: adding the real one is one more entry.
 */
import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import { measure } from '../src/app/tests/plain-reading';
import { copy } from '../src/copy';
import { aiSearchCopy, aiSearchFormat } from '../src/copy-ai-search';
import { aiSearchKey, aiSearchPage } from '../src/pages/ai-search';
import {
  allOf,
  countOf,
  FOUND,
  FRONT_PAGE,
  HALF,
  isFalse,
  ofKind,
  QUESTION_KINDS,
  rightOf,
  ROUNDS,
  SMALL_TEST,
  WORDING_QUESTIONS,
  WORDING_SUMS,
  WORDINGS,
} from '../src/pages/ai-search-data';
import type { Mark, QuestionKind, Round } from '../src/pages/ai-search-data';
import { buildPages } from '../src/pages/build';
import type { ChangesFile } from '../src/pages/changes';
import { SITE } from '../src/pages/slug';
import { countryAt } from './fixtures/made-country';

/** The house style, a plain Node module (scripts/check-copy.mjs). */
const { problems, copyLeaves } = createRequire(import.meta.url)('../scripts/check-copy.mjs') as {
  problems: (text: string, file?: string) => string[];
  copyLeaves: (tree: object) => [string, string][];
};
const COPY_FILE = 'src/copy-ai-search.ts';

const newestOf = (rounds: readonly Round[]): Round => {
  const newest = rounds.at(-1);
  if (newest === undefined) throw new Error('no round');
  return newest;
};
const newest = newestOf(ROUNDS);
const [first, one, two] = ROUNDS as [Round, Round, Round, ...Round[]];

/** The round after the next update, made up: all but one right with our name, and two found by a search. */
const better: Round = {
  ...newest,
  update: newest.update + 1,
  day: '2026-12-31',
  named: newest.named.map((_, at): Mark => (at === 5 ? 'nothing' : 'ours')),
  unnamed: newest.unnamed.map((mark, at): Mark => (at < 2 ? 'ours' : mark)),
  searchesWithUs: 2,
  small: { named: 4, fromFrontPage: 3, foundBySearch: 0 },
  falseOn: { closing: 0, listing: 0 },
  between: [13, 17],
};
/** The same the other way: three right with our name, none about a school, and one false closing. */
const worse: Round = {
  ...better,
  named: newest.named.map((_, at): Mark =>
    at > 9 || at === 7 ? 'ours' : at > 0 ? 'nothing' : 'wrong',
  ),
  unnamed: newest.unnamed.map((_, at): Mark => (at === 8 ? 'elsewhere' : 'nothing')),
  searchesWithUs: 0,
  small: { named: 1, fromFrontPage: 1, foundBySearch: 0 },
  falseOn: { closing: 1, listing: 0 },
  between: [2, 5],
};
/** The page as it is, and as it is with one more round. */
const CASES = [
  ['now', ROUNDS],
  ['with a better round', [...ROUNDS, better]],
  ['with a worse round', [...ROUNDS, worse]],
] as const;

const htmlOf = (rounds: readonly Round[]): string =>
  aiSearchPage(null, '/pages/abc123.css', rounds);
const parse = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
const texts = (from: ParentNode, selector: string): string[] =>
  [...from.querySelectorAll(selector)].map(({ textContent }) => textContent);
const sum = (all: readonly number[]): number => all.reduce((a, b) => a + b, 0);

/** Every paragraph of its text, by the part it stands in: no graph's words, no quote. */
const partsOf = (rounds: readonly Round[]): [string, string[]][] => [
  ['numbers', aiSearchFormat.tops(rounds).map(({ number, text }) => `${number} ${text}`)],
  ['lead', aiSearchFormat.lead(rounds)],
  ['small', aiSearchFormat.small(rounds)],
  ['rounds', [aiSearchFormat.roundsNote(rounds), ...aiSearchFormat.roundsText(rounds)]],
  ...aiSearchFormat
    .chapters(rounds)
    .map(({ heading, before, graph, after }): [string, string[]] => [
      heading,
      [...before, ...(graph !== null && typeof graph === 'object' ? [graph.large] : []), ...after],
    ]),
  ['tips', [...aiSearchCopy.tips.lines]],
];

const textOf = (rounds: readonly Round[]): string =>
  partsOf(rounds)
    .flatMap(([, lines]) => lines)
    .join(' ');
/** A number as the text says it: a word up to nine. */
const said = (n: number): string =>
  'zero one two three four five six seven eight nine'.split(' ')[n] ?? String(n);

describe('the numbers of /ai-search/ (src/pages/ai-search-data.ts)', () => {
  it('are those of the records, counted a second time: right, named, not named, ours', () => {
    const counted = ROUNDS.slice(0, 4).map((round) => [
      rightOf(allOf(round)),
      rightOf(round.named),
      rightOf(round.unnamed),
      countOf(round.named, 'ours'),
      rightOf(ofKind(round, 'school')),
      rightOf(ofKind(round, 'site')),
      allOf(round).filter(isFalse).length,
    ]);
    expect(counted).toEqual([
      [1, 1, 0, 1, 1, 0, 1],
      [6, 5, 1, 5, 2, 3, 2],
      [5, 5, 0, 5, 2, 3, 3],
      [10, 7, 3, 6, 3, 4, 1],
    ]);
    expect(WORDINGS.map(({ readers }) => sum(readers.map(({ right }) => right)))).toEqual([
      16, 14, 11, 10, 12,
    ]);
    expect(WORDING_SUMS).toEqual({ answers: 150, fact: 143, right: 63 });
  });

  it('hold together: a round for each update, in order, of 12 and 12 questions', () => {
    for (const [at, round] of ROUNDS.entries()) {
      const { update, day, named, unnamed, small, moreSearches, falseOn, between } = round;
      expect(update).toBe(at);
      expect(day >= (ROUNDS[at - 1]?.day ?? '')).toBe(true);
      expect([named.length, unnamed.length]).toEqual([HALF, HALF]);
      expect(small.named).toBeLessThanOrEqual(SMALL_TEST);
      expect(small.fromFrontPage).toBeLessThanOrEqual(small.named);
      expect(falseOn.closing + falseOn.listing).toBeLessThanOrEqual(
        allOf(round).filter(isFalse).length,
      );
      const right = rightOf(allOf(round));
      expect(between[0] <= right && right <= between[1]).toBe(true);
      // Every update is named by what it changed.
      expect(aiSearchFormat.roundName(round)).toMatch(at === 0 ? /^Before$/u : /^Update \d: \S/u);
      expect(moreSearches.withUs).toBeLessThanOrEqual(moreSearches.tried);
      // Only a question that does not name us can be answered by a reader that was told our name.
      expect(countOf(named, 'told')).toBe(0);
    }
    expect(QUESTION_KINDS).toHaveLength(HALF);
    expect(aiSearchCopy.questions).toHaveLength(HALF);
    for (const { readers } of WORDINGS) {
      expect(readers).toHaveLength(WORDINGS[0]?.readers.length ?? 0);
      for (const { fact, right } of readers) {
        expect(right <= fact && fact <= WORDING_QUESTIONS).toBe(true);
      }
    }
    expect(WORDINGS.map(({ online }) => online)).toEqual(['then', 'after', null, null, null]);
    // The front page is shown as the newest round read it: measure it again with each new round.
    expect(FRONT_PAGE.now.readInUpdate).toBe(newest.update);
  });
});

describe.each(CASES)('the graphs of /ai-search/ and the numbers beside them, %s', (_, rounds) => {
  const doc = parse(htmlOf(rounds));
  const graph = (name: string): Element => {
    const found = doc.querySelector(`figure.${name}`);
    if (found === null) throw new Error(`no graph ${name}`);
    return found;
  };
  const rowsOf = (from: ParentNode): string[][] =>
    [...from.querySelectorAll('tbody tr')].map((row) => texts(row, 'th,td'));
  /** The squares of a line's strips: the shape of each, in their order. */
  const stripsOf = (line: Element | undefined): string[][] =>
    [...(line?.querySelectorAll('.strip') ?? [])].map((strip) =>
      [...strip.children].map((square) => square.className),
    );
  const times = (shape: string, n: number): string[] => Array.from({ length: n }, () => shape);

  it('has a graph of the rounds: a square a question, the count in words, all in a table', () => {
    const figure = graph('rounds');
    const lines = [...figure.querySelectorAll('.line')];
    const sets = [
      ...rounds.map((round) => [round, round.named] as const),
      ...rounds.map((round) => [round, round.unnamed] as const),
    ];
    expect(lines).toHaveLength(sets.length);
    for (const [at, [round, marks]] of sets.entries()) {
      const line = lines[at];
      expect(line?.querySelector('p')?.textContent).toBe(
        `${aiSearchFormat.roundName(round)} ${String(rightOf(marks))} of ${String(HALF)} right`,
      );
      // The count stands out only where a right answer is a win for us.
      expect(line?.querySelector('b') !== null).toBe(countOf(marks, 'ours') > 0);
      expect(stripsOf(line)).toEqual([
        [
          ...times('yes', countOf(marks, 'ours')),
          ...times('ring', countOf(marks, 'told', 'elsewhere')),
          ...times('no', countOf(marks, 'wrong', 'old')),
          ...times('none', countOf(marks, 'nothing')),
        ],
      ]);
    }
    const rows = rowsOf(figure);
    const part = (of: (round: Round) => readonly Mark[]): string[][] =>
      rounds.map((round) => [
        round.update === 0 ? 'Before' : `Update ${String(round.update)}`,
        ...[
          countOf(of(round), 'ours'),
          countOf(of(round), 'told', 'elsewhere'),
          countOf(of(round), 'wrong', 'old'),
          countOf(of(round), 'nothing'),
        ].map(String),
      ]);
    expect(rows).toEqual([
      [aiSearchCopy.withName],
      ...part(({ named }) => named),
      [aiSearchCopy.withoutName],
      ...part(({ unnamed }) => unnamed),
    ]);
  });

  it('has the front page’s words then and now, each with its count and what the chatbot said', () => {
    const papers = [...graph('front').querySelectorAll('.paper')];
    const { before, now } = FRONT_PAGE;
    expect(papers.map((paper) => paper.querySelector('.count')?.textContent)).toEqual([
      `${String(before.words)} words December 29`,
      `${String(now.words)} words December 30`,
    ]);
    // All of the first day's words are there, a word as the count takes it: what spaces part.
    const quotes = papers.map((paper) => texts(paper, 'blockquote p').join(' '));
    const words = (text: string): number => text.split(/\s+/u).filter((word) => word !== '').length;
    expect(words(quotes[0] ?? '')).toBe(before.words);
    expect(papers.map((paper) => paper.querySelector('.said')?.textContent)).toEqual([
      `${aiSearchCopy.front.asked} ${aiSearchCopy.saidBefore}`,
      `${aiSearchCopy.front.asked} ${aiSearchCopy.saidNow}`,
    ]);
    // Of the words now, the start, from the same title and signs on; the line under it says how many
    // are left out.
    expect(quotes[1]).toMatch(
      /^Snow day chance and school closings map \| Snowlight Closed Delayed Remote Early dismissal Is your/u,
    );
    const [, shown = '', left = ''] = /^(.*) … and (\d+) more words$/u.exec(quotes[1] ?? '') ?? [];
    expect(words(shown) + Number(left)).toBe(now.words);
    // A search engine shows our own words for this page, not those it quotes.
    expect(graph('front').querySelectorAll('blockquote[data-nosnippet]')).toHaveLength(2);
  });

  it('has a table of the questions with our name, a square and its word in every cell', () => {
    const figure = graph('kinds');
    const { ours, other, false: wrong, nothing } = aiSearchCopy.signs;
    const said: Record<Mark, string> = {
      ours,
      told: other,
      elsewhere: other,
      old: wrong,
      wrong,
      nothing,
    };
    const rows = rowsOf(figure);
    const part = (kind: QuestionKind): string[][] =>
      aiSearchCopy.questions.flatMap((question, at) =>
        QUESTION_KINDS[at] === kind
          ? [[question, ...rounds.map(({ named }) => said[named[at] ?? 'nothing'])]]
          : [],
      );
    const kinds = [rows.slice(0, 5), rows.slice(5)];
    for (const [at, kind] of (['site', 'school'] as const).entries()) {
      const [head, ...questions] = kinds[at] ?? [];
      // Over them their count in each round, as the graph of the rounds would add them up.
      expect(head).toEqual([
        `${aiSearchCopy.kinds[kind]}, right out of ${String(part(kind).length)}`,
        ...rounds.map((round) => String(rightOf(ofKind(round, kind)))),
      ]);
      expect([...questions].sort()).toEqual(part(kind).sort());
      const right = questions.map((row) => row.filter((cell) => cell.startsWith('Right')).length);
      expect(right).toEqual([...right].sort((a, b) => b - a));
    }
    expect(texts(figure, 'thead th')).toEqual([
      'Question',
      'Before',
      'After update',
      ...rounds.slice(1).map(({ update }) => String(update)),
    ]);
    for (const row of figure.querySelectorAll('tbody tr')) {
      const cells = row.matches('.part') ? 0 : row.querySelectorAll('td').length;
      expect(row.querySelectorAll('td>i')).toHaveLength(cells);
    }
  });

  it('tells every graph in words too: a title, a table or the counts, no square read aloud', () => {
    const figures = [...doc.querySelectorAll('figure')];
    expect(figures.map(({ className }) => className)).toEqual(['rounds', 'front', 'kinds']);
    for (const figure of figures) {
      expect(figure.firstElementChild?.tagName).toBe('FIGCAPTION');
      expect(figure.querySelector('figcaption strong')?.textContent).toMatch(/\.$/u);
      expect(
        figure.querySelector(figure.className === 'front' ? '.count' : 'table'),
      ).not.toBeNull();
      // A square alone says nothing to a reader that sees none: it has a word beside it.
      for (const square of figure.querySelectorAll('i')) {
        const hidden = square.closest('[aria-hidden=true]') !== null;
        expect(hidden || (square.parentElement?.textContent ?? '') !== '').toBe(true);
      }
      // Its tables open with the browser's own element.
      for (const details of figure.querySelectorAll('details')) {
        expect(details.querySelector('summary')?.textContent).toBe(aiSearchCopy.showNumbers);
      }
    }
  });

  it('says in its text what the rounds hold', () => {
    const last = newestOf(rounds);
    const before = rounds.at(-2) ?? last;
    const text = textOf(rounds);
    const count = (of: (round: Round) => number): number => sum(rounds.map(of));
    const all = rightOf(allOf(last));
    const unnamed = count((round) => rightOf(round.unnamed));
    const found = count((round) => countOf(round.unnamed, 'ours'));
    const wrong = rounds.map((round) => String(allOf(round).filter(isFalse).length));
    const next = last.update === FOUND.oneLink.update;
    const sentences = [
      `${String(rightOf(last.named))} of 12 right with our name in the question. Before, it was one.`,
      `${String(rightOf(ofKind(last, 'school')))} of 8 right about one school or district`,
      `After ${said(last.update)} updates, the chatbot got ${said(all)} right.`,
      `Only ${said(countOf(last.named, 'ours'))} of the ${said(all)} came from our site`,
      `as low as ${said(last.between[0])} right, or as high as ${said(last.between[1])}.`,
      `${said(count(({ small }) => small.named))} of ${String(rounds.length * SMALL_TEST)} questions with our name right.`,
      `We asked ${String(rounds.length * HALF)} times without our name`,
      `and tried ${String(rounds.length * 8)} more searches.`,
      `There were ${wrong.slice(0, -1).join(', ')} and ${wrong.at(-1) ?? ''}.`,
      `${String(FOUND.schoolsAdded)} more schools`,
      `In ${String(WORDING_SUMS.fact)} of ${String(WORDING_SUMS.answers)} answers, the right fact was there. Only ${String(WORDING_SUMS.right)} said it`,
      // Each next one says what became of the link for one school, better or worse.
      next
        ? `In the round after it, ${String(rightOf(ofKind(last, 'school')))} of 8 answers about one school or district were right. In the round before, it was ${String(rightOf(ofKind(before, 'school')))} of 8.`
        : 'It is built, but it is not live yet.',
      // Whether a search ever found us without our name.
      found === 0
        ? `That was so for all ${said(unnamed)} right answers without our name.`
        : `That was so for ${said(unnamed - found)} of the ${said(unnamed)} right answers without our name.`,
      found === 0 ? 'Our site never came up.' : 'Our site came up twice.',
      // A false closing would be the worst answer of all.
      last === worse
        ? 'One wrong answer said that a school was open or closed when it was not.'
        : 'No wrong answer said that a school was open or closed when it was not.',
    ];
    for (const sentence of sentences) expect(text).toContain(sentence);
    // A fall is said at once.
    expect(text.includes('An earlier round got 10.')).toBe(last === worse);
    expect(graph('rounds').querySelector('strong')?.textContent).toBe(
      `With our name, right answers went from 1 to ${String(rightOf(last.named))} of 12. Without it, ${found === 0 ? 'no search found us' : 'a search found us twice'}.`,
    );
    expect(texts(doc, 'main > p.by')).toEqual([
      `A report by Snowlight · December ${last === newest ? '30' : '31'}, 2026`,
    ]);
  });
});

/**
 * The sentences that stand as they are whatever the rounds say, each with what must hold for it. One
 * that fails after a new round is the sentence to write anew, not the test.
 */
const HOLDS: readonly (readonly [sentence: string, holds: () => boolean])[] = [
  [aiSearchCopy.headline, () => FRONT_PAGE.now.words > 10 * FRONT_PAGE.before.words],
  // Asked about one school it is right less often than about the site.
  [
    aiSearchCopy.turn,
    () =>
      rightOf(ofKind(newest, 'school')) / ofKind(newest, 'school').length <
      rightOf(ofKind(newest, 'site')) / ofKind(newest, 'site').length,
  ],
  ['The one right answer on December 29 was luck.', () => rightOf(allOf(first)) === 1],
  ['That number flatters us.', () => rightOf(allOf(newest)) > countOf(newest.named, 'ours')],
  // Of a small test: every day so far was in the break, and no morning had many closings.
  ['It was winter break,', () => ROUNDS.every(({ winterBreak }) => winterBreak)],
  [
    'And we have not seen a morning with many closings yet.',
    () => ROUNDS.every(({ closedSchools }) => closedSchools < 50),
  ],
  [
    'In the smaller test, a search found us once. The same search again did not.',
    () => sum(ROUNDS.map(({ small }) => small.foundBySearch)) === 1,
  ],
  [
    'What helped: the answer in plain sentences',
    () =>
      2 * sum(ROUNDS.map(({ small }) => small.fromFrontPage)) >
      sum(ROUNDS.map(({ small }) => small.named)),
  ],
  // At least three of the four about the site, and under half of those about one school.
  [
    aiSearchCopy.kinds.title,
    () =>
      countOf(ofKind(newest, 'site'), 'ours') >= 3 &&
      2 * rightOf(ofKind(newest, 'school')) < ofKind(newest, 'school').length,
  ],
  ['Wrong answers did not go away.', () => ROUNDS.every((round) => allOf(round).some(isFalse))],
  // What did not help: a later round can't change it, a wrong number in the data can.
  [
    'With our name, right answers stayed at five.',
    () => rightOf(one.named) === 5 && rightOf(two.named) === 5,
  ],
  ['Our first test had promised more.', () => FOUND.ownTest.after > rightOf(one.named)],
  // The last five versions of the words: the fact was nearly always there and seldom said.
  [
    'Most of the others would not say it.',
    () => {
      const others = WORDING_SUMS.answers - WORDING_SUMS.right;
      return 2 * (WORDING_SUMS.fact - WORDING_SUMS.right) > others;
    },
  ],
  [
    'A gap of two is within luck.',
    () => {
      const rights = WORDINGS.map(({ readers }) => readers.map(({ right }) => right));
      const within = Math.max(...rights.map((all) => Math.max(...all) - Math.min(...all)));
      return sum(rights[0] ?? []) - sum(rights[1] ?? []) === 2 && within > 2;
    },
  ],
];

describe('the sentences of /ai-search/ that new numbers could make untrue', () => {
  const page = parse(htmlOf(ROUNDS)).querySelector('main')?.textContent ?? '';

  it.each(HOLDS)('“%s” holds for the newest round, or is not said', (sentence, holds) => {
    expect([page.includes(sentence), holds()]).toEqual([holds(), holds()]);
  });
});

describe('the words of /ai-search/', () => {
  const rounds = CASES.map(([, all]) => all);

  it('read at grade 8.5 or under a part, 22 words a sentence, in the house style', () => {
    for (const [name, lines] of rounds.flatMap(partsOf)) {
      const { grade, longest } = measure(lines.join(' '), [copy.appName]);
      expect([name, grade !== null && grade <= 8.5, longest <= 22]).toEqual([name, true, true]);
    }
    const all = [
      ...rounds.flatMap(partsOf).flatMap(([, lines]) => lines),
      ...rounds.flatMap((some) => [
        aiSearchFormat.byline(some),
        ...some.map(aiSearchFormat.roundName),
        aiSearchFormat.roundsTitle(some),
        ...some.map(({ named }) => aiSearchFormat.right(named)),
      ]),
      ...copyLeaves(aiSearchCopy).map(([, text]) => text),
      aiSearchFormat.frontNow().rest,
      aiSearchFormat.wordsIn(FRONT_PAGE.now.words),
      aiSearchFormat.kindOf('school', 8),
    ];
    for (const text of all) expect([text, problems(text, COPY_FILE)]).toEqual([text, []]);
  });

  it('are 700 to 1,100, its headings and the graphs’ titles with them', () => {
    for (const some of rounds) {
      const main = parse(htmlOf(some)).querySelector('main') as Element;
      for (const beside of main.querySelectorAll(
        'table,blockquote,summary,.signs,.line,.set,.count,.said,.rows',
      )) {
        beside.remove();
      }
      const count = [...main.querySelectorAll('h1,h2,p,li,strong,.sub')]
        .map(({ textContent }) => textContent)
        .join(' ')
        .split(/\s+/u).length;
      expect(count).toBeGreaterThan(700);
      expect(count).toBeLessThanOrEqual(1100);
    }
  });

  it('use no word a reader would have to look up, and "script" is explained where it first stands', () => {
    const text = rounds.map(textOf).join(' ');
    expect(text).not.toMatch(
      /\b(?:crawl\w*|bots?|markup|endpoints?|llms?|api|index\w*|json|html|render\w*|agents?|prompts?|tokens?|benchmarks?)\b/iu,
    );
    const at = text.search(/\bscripts?\b/u);
    expect(text.slice(at)).toMatch(/^script, which is code that runs in a browser\./u);
  });

  it('never make more of the numbers than they are, and promise nothing about a school', () => {
    const text = rounds
      .map(htmlOf)
      .join(' ')
      .replace(/<style>.*?<\/style>/gu, '');
    expect(text).not.toMatch(
      /\b(?:doubled|tripled|\d+ times (?:as|more|better)|times as many|percent|always right|every time|guarantee\w*|proves? that|best way)\b|\d%/iu,
    );
    // The small test, what counts as right, and the advice stand before the first graph.
    const main = parse(htmlOf(ROUNDS)).querySelector('main')?.innerHTML ?? '';
    for (const sentence of [
      'This is a small test.',
      'Right means that the answer was true on that day.',
      'So don’t trust a chatbot alone about your school. Check with the school.',
    ]) {
      expect(main.indexOf(sentence)).toBeGreaterThan(0);
      expect(main.indexOf(sentence)).toBeLessThan(main.indexOf('<figure'));
    }
  });

  it('name no school, district, town, company, chatbot or other site', () => {
    for (const some of rounds) {
      const doc = parse(htmlOf(some));
      const lines = texts(
        doc,
        'main h1,main h2,main p,main li,main th,main td,main strong,main .sub',
      );
      expect(lines.length).toBeGreaterThan(60);
      // A name has a capital inside a sentence. These alone stand there: “We”, “I”, ours, a month, a day of the
      // week, a state, a time of the day, and the first word of a label.
      const known = new Set([
        ...aiSearchCopy.frontBefore.map((label) => label.split(' ')[0]),
        ...[
          'Snowlight',
          'Map',
          'December',
          'Alaska',
          'Wed',
          'Sunday',
          'January',
          'Dec',
          'Sun',
          'Jan',
          'Snow',
          'We',
          'I',
          'AM',
          'EST',
        ],
      ]);
      for (const line of lines) {
        for (const [, name = ''] of line.matchAll(/(?<![.?:·|…]) (\p{Lu}[\p{L}’]*)/gu)) {
          expect([line, known.has(name)]).toEqual([line, true]);
        }
        expect(line).not.toMatch(/\p{Lu}\S* (?:elementary|middle|junior|high|public) school/u);
        expect(line).not.toMatch(/https?:|www\.|\.(?:com|org|net|gov|edu|io)\b/iu);
      }
    }
  });
});

describe('the page /ai-search/ (src/pages/ai-search.ts)', () => {
  const doc = parse(htmlOf(ROUNDS));

  it('says in its head what it is, plainly', () => {
    expect(doc.title).toBe('Can a chatbot tell if your school is closed? | Snowlight');
    const said = doc.querySelector('meta[name=description]')?.getAttribute('content') ?? '';
    expect(said).toBe(aiSearchCopy.description);
    expect(said).toContain(`${String(2 * HALF)} questions`);
    expect(said.length).toBeLessThanOrEqual(155);
    expect(doc.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(
      `${SITE}/ai-search/`,
    );
    expect(texts(doc, 'h1')).toEqual([`${aiSearchCopy.headline} ${aiSearchCopy.turn}`]);
    expect(texts(doc, 'h2')).toEqual([
      ...aiSearchFormat.chapters(ROUNDS).map(({ heading }) => heading),
      aiSearchCopy.tips.heading,
    ]);
  });

  it('needs no script and loads nothing but the shared sheet', () => {
    expect(doc.querySelectorAll('script:not([type="application/ld+json"])')).toHaveLength(0);
    expect(doc.querySelectorAll('img,svg,iframe,video,object')).toHaveLength(0);
    expect(htmlOf(ROUNDS)).not.toMatch(/ on[a-z]+=|url\(|@import/u);
    expect(
      [...doc.querySelectorAll('link[rel=stylesheet]')].map((link) => link.getAttribute('href')),
    ).toEqual(['/pages/abc123.css']);
  });

  it('has its own light look and its own dark one, with every color in both', () => {
    const style = doc.querySelector('style')?.textContent ?? '';
    const colors = (rule: string): string[] =>
      [...rule.matchAll(/--([a-z]+):(#[0-9a-f]+)/gu)].map(([, name = '']) => name).sort();
    const dark = /^:root\{([^}]+)\}/u.exec(style)?.[1] ?? '';
    const light =
      /@media\(prefers-color-scheme:light\)\{:root\{([^}]+)\}body\{background:#fff\}\}/u.exec(
        style,
      )?.[1] ?? '';
    expect(colors(dark).length).toBeGreaterThan(8);
    expect(colors(light)).toEqual(colors(dark));
    expect(light).toContain('color-scheme:light');
    // No rule uses a color that is not one of them.
    const used = [...style.matchAll(/var\(--([a-z]+)\)/gu)].map(([, name = '']) => name);
    for (const name of new Set(used)) {
      if (name !== 'n' && name !== 's') expect(colors(dark)).toContain(name);
    }
  });

  it('keeps its colors on paper and its marked words readable in forced colors', () => {
    const style = doc.querySelector('style')?.textContent ?? '';
    expect(style).toContain('figure i,mark{print-color-adjust:exact;');
    expect(style).toContain('@media(forced-colors:active){mark{background:Mark;color:MarkText}}');
  });

  it('is dated only when its words or its numbers changed', () => {
    let kept: ChangesFile | null = null;
    const build = (at: string, seen: ChangesFile | null): string => {
      let html = '';
      buildPages(
        {
          ...countryAt(at, {}),
          seen,
          keep: (file) => {
            kept = file;
          },
        },
        (name, text) => {
          if (name === 'ai-search/index.html') html = text;
        },
      );
      return html;
    };
    expect(build('2026-12-30T12:00:00Z', null)).not.toContain('dateModified');
    expect(build('2026-12-31T12:00:00Z', kept)).not.toContain('dateModified');
    const record = kept as ChangesFile | null;
    const [status, chance] = record?.pages['ai-search'] ?? [null, null];
    const other = {
      schema_version: 1,
      pages: { ...record?.pages, 'ai-search': [status, chance, 'other', 0] },
    } as ChangesFile;
    expect(build('2026-12-31T12:00:00Z', other)).toContain('"dateModified":"2026-12-31T12:00:00Z"');
    // A round more is a change; how the page looks is none.
    expect(aiSearchKey([...ROUNDS, better])).not.toBe(aiSearchKey(ROUNDS));
  });
});
