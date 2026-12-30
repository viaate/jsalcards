/**
 * /ai-search/ (src/pages/ai-search.ts), the report on how the site was made readable for chatbots:
 * every number on it is one of its data's (src/pages/ai-search-data.ts); each fixed sentence that a
 * new round could make untrue holds for the newest one; it reads plainly, needs no script, has its
 * numbers beside each graph, and names no school, company or other site. A made-up next round goes
 * through the same page, so adding the real one is one more entry in ROUNDS.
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
import type { Mark, Round } from '../src/pages/ai-search-data';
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

/** The round after the next update, made up: two more right answers, with a day of its own. */
const next: Round = {
  ...newest,
  update: newest.update + 1,
  day: '2026-12-31',
  named: newest.named.map((mark, at): Mark => (at < 2 ? 'ours' : mark)),
  small: { right: 4, fromFrontPage: 4, foundBySearch: 0 },
};
/** The page as it is, and as it is with one more round. */
const CASES = [
  ['now', ROUNDS],
  ['with one more round', [...ROUNDS, next]],
] as const;

const htmlOf = (rounds: readonly Round[]): string =>
  aiSearchPage(null, '/pages/abc123.css', rounds);
const parse = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
const texts = (from: ParentNode, selector: string): string[] =>
  [...from.querySelectorAll(selector)].map(({ textContent }) => textContent);
const sum = (all: readonly number[]): number => all.reduce((a, b) => a + b, 0);

/** Every paragraph of its text, by the part it stands in: no graph's words, no quote. */
const partsOf = (rounds: readonly Round[]): [string, string[]][] => [
  ['lead', [...aiSearchFormat.lead(rounds)]],
  ['small', [aiSearchFormat.small(rounds)]],
  ...aiSearchFormat
    .chapters(rounds)
    .map(({ heading, before, after }): [string, string[]] => [heading, [...before, ...after]]),
  ['tips', [...aiSearchCopy.tips.lines]],
];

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
      const { update, day, named, unnamed, small, moreSearches } = round;
      expect(update).toBe(at);
      expect(day >= (ROUNDS[at - 1]?.day ?? '')).toBe(true);
      expect([named.length, unnamed.length]).toEqual([HALF, HALF]);
      expect(small.right).toBeLessThanOrEqual(SMALL_TEST);
      expect(small.fromFrontPage).toBeLessThanOrEqual(small.right);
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
    expect(WORDINGS.filter(({ chosen }) => chosen)).toHaveLength(1);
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
        `${aiSearchFormat.roundName(round)} ${String(rightOf(marks))} of ${String(HALF)}`,
      );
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

  it('has the front page’s words then and now, each with its count', () => {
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
    // Of the words now, the start; the line under it says how many are left out.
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
    const part = (kind: string): string[][] =>
      aiSearchCopy.questions.flatMap((question, at) =>
        QUESTION_KINDS[at] === kind
          ? [[question, ...rounds.map(({ named }) => said[named[at] ?? 'nothing'])]]
          : [],
      );
    expect(rowsOf(figure)).toEqual([
      [aiSearchCopy.kinds.site],
      ...part('site'),
      [aiSearchCopy.kinds.school],
      ...part('school'),
    ]);
    expect(texts(figure, 'thead th')).toEqual([
      'Question',
      'Before',
      'After update',
      ...rounds.slice(1).map(({ update }) => String(update)),
    ]);
    for (const row of figure.querySelectorAll('tbody tr')) {
      expect(row.querySelectorAll('td>i')).toHaveLength(row.querySelectorAll('td').length);
    }
  });

  it('has a graph of the five versions: a square an answer, all in a table', () => {
    const figure = graph('words');
    const lines = [...figure.querySelectorAll('.line')];
    expect(lines).toHaveLength(WORDINGS.length);
    for (const [at, { readers }] of WORDINGS.entries()) {
      const line = lines[at];
      const right = sum(readers.map((reader) => reader.right));
      expect(line?.querySelector('p')?.textContent).toBe(
        `Version ${String(at + 1)} ${String(right)} of ${String(readers.length * WORDING_QUESTIONS)}`,
      );
      expect(stripsOf(line)).toEqual(
        readers.map(({ fact, right: ok }) => [
          ...times('yes', ok),
          ...times('ring', fact - ok),
          ...times('none', WORDING_QUESTIONS - fact),
        ]),
      );
    }
    expect(figure.querySelectorAll('i')).toHaveLength(WORDING_SUMS.answers + 3);
    expect(rowsOf(figure)).toEqual(
      WORDINGS.map(({ readers }, at) =>
        [
          at + 1,
          ...readers.map(({ right }) => right),
          sum(readers.map(({ right }) => right)),
          sum(readers.map(({ fact }) => fact)),
        ].map(String),
      ),
    );
  });

  it('tells every graph in words too: a title, a table or the counts, no square read aloud', () => {
    const figures = [...doc.querySelectorAll('figure')];
    expect(figures.map(({ className }) => className)).toEqual([
      'rounds',
      'front',
      'kinds',
      'words',
    ]);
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
    const said = partsOf(rounds)
      .flatMap(([, lines]) => lines)
      .join(' ');
    const series = (of: (round: Round) => number): string => {
      const all = rounds.map((round) => String(of(round)));
      return `${all.slice(0, -1).join(', ')} and ${all.at(-1) ?? ''}`;
    };
    for (const sentence of [
      `the chatbot got ${String(rightOf(allOf(last)))} right.`,
      `right answers went ${series(({ named }) => rightOf(named))} of 12.`,
      `Without it, they went ${series(({ unnamed }) => rightOf(unnamed))}.`,
      `Right answers to those went ${series((round) => rightOf(ofKind(round, 'site')))} of 4.`,
      `Those went ${series((round) => rightOf(ofKind(round, 'school')))} of 8`,
      `There were ${series((round) => allOf(round).filter(isFalse).length)}.`,
      `Right answers there went ${series(({ small }) => small.right)}.`,
      `We asked ${String(rounds.length * HALF)} times without our name`,
      `and tried ${String(rounds.length * 8)} more searches.`,
      `saw only ${String(FRONT_PAGE.before.words)} words.`,
      `gives it ${String(FRONT_PAGE.now.words)} words.`,
      `${String(FOUND.schoolsAdded)} more schools`,
      `The right fact stood in ${String(WORDING_SUMS.fact)} of ${String(WORDING_SUMS.answers)} answers. Only ${String(WORDING_SUMS.right)} of them`,
    ]) {
      expect(said).toContain(sentence);
    }
    expect(texts(doc, 'main > p.by')).toEqual([
      last === next
        ? 'A report by Snowlight · December 31, 2026'
        : 'A report by Snowlight · December 30, 2026',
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
  ['It got one right.', () => rightOf(allOf(first)) === 1],
  ['The one right answer on December 29 was luck.', () => rightOf(allOf(first)) === 1],
  ['That number flatters us.', () => rightOf(allOf(newest)) > countOf(newest.named, 'ours')],
  // Of a small test: every day so far was in the break, and no morning had many closings.
  ['It was winter break.', () => ROUNDS.every(({ winterBreak }) => winterBreak)],
  [
    'And we have not seen a real morning with many closings yet.',
    () => ROUNDS.every(({ closedSchools }) => closedSchools < 50),
  ],
  // The titles of the graphs.
  [
    aiSearchCopy.rounds.title,
    () =>
      rightOf(newest.named) > rightOf(first.named) &&
      ROUNDS.every(
        ({ unnamed, searchesWithUs, moreSearches }) =>
          countOf(unnamed, 'ours') === 0 && searchesWithUs === 0 && moreSearches.withUs === 0,
      ),
  ],
  [
    'Our site never came up.',
    () =>
      ROUNDS.every(
        ({ searchesWithUs, moreSearches }) => searchesWithUs === 0 && moreSearches.withUs === 0,
      ),
  ],
  [
    'In the smaller test it did once.',
    () => sum(ROUNDS.map(({ small }) => small.foundBySearch)) === 1,
  ],
  [
    'That is our best sign that the plain sentences did the work.',
    () =>
      2 * sum(ROUNDS.map(({ small }) => small.fromFrontPage)) >
      sum(ROUNDS.map(({ small }) => small.right)),
  ],
  // At least three of the four about the site, and under half of those about one school.
  [
    aiSearchCopy.kinds.title,
    () =>
      countOf(ofKind(newest, 'site'), 'ours') >= 3 &&
      2 * rightOf(ofKind(newest, 'school')) < ofKind(newest, 'school').length,
  ],
  [
    'False answers did not go away either.',
    () => ROUNDS.every((round) => allOf(round).some(isFalse)),
  ],
  // The round that read the words shown is named by the data once there is one.
  [
    aiSearchCopy.front.untested,
    () => FRONT_PAGE.now.readInUpdate === null && newest.update === FOUND.oneAddress.update - 1,
  ],
  [
    'Next, we want to try an address that answers for one school.',
    () => newest.update < FOUND.oneAddress.update,
  ],
  // What did not help: a later round can't change it, a wrong number in the data can.
  [
    'The sentences on the front page stayed the same.',
    () => rightOf(allOf(two)) <= rightOf(allOf(one)),
  ],
  ['Our own test at home had promised too much.', () => FOUND.homeTest > rightOf(one.named)],
  ['Our own lookup by name got better.', () => FOUND.names.now > FOUND.names.before],
  ['It finds all 14 names we try', () => FOUND.names.now === FOUND.names.of],
  // The five versions: the fact was nearly always there and seldom said, and none is proven best.
  [
    aiSearchCopy.words.title,
    () =>
      WORDING_SUMS.fact > 0.9 * WORDING_SUMS.answers && 2 * WORDING_SUMS.right < WORDING_SUMS.fact,
  ],
  [
    'which is about the same.',
    () => {
      const rights = WORDINGS.map(({ readers }) => readers.map(({ right }) => right));
      const chosen = WORDINGS.findIndex((wording) => wording.chosen);
      const between = Math.max(...rights.map(sum)) - sum(rights[chosen] ?? []);
      const within = Math.max(...rights.map((all) => Math.max(...all) - Math.min(...all)));
      return between < within;
    },
  ],
];

describe('the sentences of /ai-search/ that new numbers could make untrue', () => {
  const page = parse(htmlOf(ROUNDS)).querySelector('main')?.textContent ?? '';

  it.each(HOLDS)('“%s” holds for the newest round, or is not said', (sentence, holds) => {
    expect([page.includes(sentence), holds()]).toEqual([holds(), holds()]);
  });

  it('says what the newest round makes of the address for one school', () => {
    const weak = (rounds: readonly Round[]): string => partsOf(rounds).at(-2)?.[1].at(-1) ?? '';
    const upTo = (update: number): Round[] => [
      ...ROUNDS.filter((round) => round.update < update),
      { ...newest, update },
    ];
    expect(weak(upTo(FOUND.oneAddress.update - 1))).toContain('it is not live yet');
    expect(weak(upTo(FOUND.oneAddress.update))).toMatch(/^Update 4 brought an address/u);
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
      ]),
      ...copyLeaves(aiSearchCopy).map(([, text]) => text),
      aiSearchFormat.wordsLead(),
      aiSearchFormat.moreWords(),
      aiSearchFormat.wordsIn(FRONT_PAGE.now.words),
      aiSearchFormat.version(0),
      aiSearchFormat.reader(0),
    ];
    for (const text of all) expect([text, problems(text, COPY_FILE)]).toEqual([text, []]);
  });

  it('are 700 to 1,100, its headings and the graphs’ titles with them', () => {
    for (const some of rounds) {
      const main = parse(htmlOf(some)).querySelector('main') as Element;
      for (const beside of main.querySelectorAll(
        'table,blockquote,summary,.signs,.line,.set,.count,.rows',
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
    const said = rounds
      .flatMap(partsOf)
      .flatMap(([, lines]) => lines)
      .join(' ');
    expect(said).not.toMatch(
      /\b(?:crawl\w*|bots?|markup|endpoints?|llms?|api|index\w*|json|html|render\w*|agents?|prompts?|tokens?|benchmarks?)\b/iu,
    );
    const at = said.search(/\bscripts?\b/u);
    expect(said.slice(at)).toMatch(/^script, which is code that runs in a browser\./u);
  });

  it('never make more of the numbers than they are, and promise nothing about a school', () => {
    const said = `${htmlOf(ROUNDS)} ${htmlOf([...ROUNDS, next])}`.replace(
      /<style>.*?<\/style>/gu,
      '',
    );
    expect(said).not.toMatch(
      /\b(?:doubled|tripled|\d+ times (?:as|more|better)|times as many|percent|always right|every time|guarantee\w*|proves? that|best way)\b|\d%/iu,
    );
    // The small test is said before the first graph, and the luck and the advice after the third.
    const main = parse(htmlOf(ROUNDS)).querySelector('main')?.innerHTML ?? '';
    expect(main.indexOf('This is a small test.')).toBeGreaterThan(0);
    expect(main.indexOf('This is a small test.')).toBeLessThan(main.indexOf('<figure'));
    expect(main).toContain(
      'So don’t trust a chatbot alone about your school. Check with the school.',
    );
  });

  it('name no school, district, town, company, chatbot or other site', () => {
    for (const some of rounds) {
      const doc = parse(htmlOf(some));
      const lines = texts(
        doc,
        'main h1,main h2,main p,main li,main th,main td,main strong,main .sub',
      );
      expect(lines.length).toBeGreaterThan(60);
      // A name has a capital inside a sentence. These alone stand there: ours, a month, a day of the
      // week, a state, and the first word of a label.
      const known = new Set([
        ...['Snowlight', 'Map', 'December', 'Alaska', 'Wed', 'Dec', 'Sun', 'Jan', 'Snow', 'We'],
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
    expect(aiSearchKey([...ROUNDS, next])).not.toBe(aiSearchKey(ROUNDS));
  });
});
