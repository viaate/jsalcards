/**
 * /ai-search/ (src/pages/ai-search.ts), the report on how the site was made readable for chatbots:
 * every number on it is one of its data's (src/pages/ai-search-data.ts); each fixed sentence that a
 * new round could make untrue holds for the newest one; it reads plainly, says each limit once,
 * needs no script, has its numbers beside each graph, and names no school, company or other site. Two
 * made-up next rounds, a better one asked once and a worse one asked twice, go through the same page:
 * adding the real one is one more entry.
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
  LINK,
  MADE_UP,
  ofKind,
  QUESTION_KINDS,
  rightOf,
  ROUNDS,
  SMALL_TEST,
  SUMMARIES,
  triesOf,
  UNSURE,
} from '../src/pages/ai-search-data';
import type { Mark, QuestionKind, Round, Try } from '../src/pages/ai-search-data';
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

/** What must be there. */
const sure = <T>(found: T | null | undefined): T => {
  if (found === null || found === undefined) throw new Error('not on the page');
  return found;
};
const newestOf = (rounds: readonly Round[]): Round => sure(rounds.at(-1));
const newest = newestOf(ROUNDS);
/** A number of the data as any number, so that a comparison of two is still one to make. */
const plain = (n: number): number => n;
const last = sure(newest.tries[0]);

/** The round after the next update, made up: all but one right with our name, and two found by a search. */
const better: Round = {
  ...newest,
  update: newest.update + 1,
  day: '2026-12-31',
  tries: [
    {
      named: last.named.map((_, at): Mark => (at === 5 ? 'nothing' : 'ours')),
      unnamed: last.unnamed.map((mark, at): Mark => (at < 2 ? 'ours' : mark)),
      opened: 12,
      searchesWithUs: 2,
      falseClosings: 0,
      between: [13, 17],
    },
  ],
  small: { named: 4, foundBySearch: 0 },
};
const bad: Try = {
  named: last.named.map((_, at): Mark =>
    at > 9 || at === 7 ? 'ours' : at > 0 ? 'nothing' : 'wrong',
  ),
  unnamed: last.unnamed.map((_, at): Mark => (at === 8 ? 'elsewhere' : 'nothing')),
  opened: 6,
  searchesWithUs: 0,
  falseClosings: 1,
  between: [2, 5],
};
/** The same the other way, asked twice: three right with our name, then two, and one false closing. */
const worse: Round = {
  ...better,
  tries: [
    bad,
    {
      ...bad,
      named: bad.named.map((mark, at): Mark => (at === 7 || at === 0 ? 'nothing' : mark)),
      falseClosings: 0,
    },
  ],
  small: { named: 1, foundBySearch: 0 },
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
  ['lead', aiSearchFormat.lead(rounds)],
  ['small', [aiSearchFormat.small(rounds)]],
  ...aiSearchFormat.chapters(rounds).map(({ heading, parts }): [string, string[]] => [
    heading,
    parts.flatMap((part) => {
      if (part.kind === 'text' || part.kind === 'large') return [part.text];
      if (part.kind === 'list' || part.kind === 'notes') return [...part.lines];
      return part.kind === 'steps' ? part.steps.flatMap(({ lines }) => lines) : [];
    }),
  ]),
];

const textOf = (rounds: readonly Round[]): string =>
  partsOf(rounds)
    .flatMap(([, lines]) => lines)
    .join(' ');
/** A number as the text says it: a word up to nine. */
const said = (n: number): string =>
  'zero one two three four five six seven eight nine'.split(' ')[n] ?? String(n);
const wordsIn = (text: string): number => text.split(/\s+/u).filter((word) => word !== '').length;

describe('the numbers of /ai-search/ (src/pages/ai-search-data.ts)', () => {
  it('are those of the records, counted a second time: right, named, not named, ours', () => {
    const counted = triesOf(ROUNDS.slice(0, 5)).map((each) => [
      rightOf(allOf(each)),
      rightOf(each.named),
      rightOf(each.unnamed),
      countOf(each.named, 'ours'),
      rightOf(ofKind(each, 'school')),
      rightOf(ofKind(each, 'site')),
      allOf(each).filter(isFalse).length,
    ]);
    expect(counted).toEqual([
      [1, 1, 0, 1, 1, 0, 1],
      [6, 5, 1, 5, 2, 3, 2],
      [5, 5, 0, 5, 2, 3, 3],
      [10, 7, 3, 6, 3, 4, 1],
      // Update 4 was tried twice, and both tries stand here.
      [14, 9, 5, 9, 5, 4, 0],
      [8, 7, 1, 7, 3, 4, 0],
    ]);
  });

  it('hold together: a round for each update, in order, of 12 and 12 questions a try', () => {
    for (const [at, round] of ROUNDS.entries()) {
      const { update, day, tries, small, moreSearches } = round;
      expect(update).toBe(at);
      expect(day >= (ROUNDS[at - 1]?.day ?? '')).toBe(true);
      expect(tries.length).toBeGreaterThan(0);
      expect(small.named).toBeLessThanOrEqual(SMALL_TEST.named);
      expect(small.foundBySearch).toBeLessThanOrEqual(SMALL_TEST.unnamed);
      expect(moreSearches.withUs).toBeLessThanOrEqual(moreSearches.tried);
      // Every update is named by what it changed, and every try of one that has more.
      expect(aiSearchFormat.roundName(round)).toMatch(at === 0 ? /^Before$/u : /^Update \d: \S/u);
      const names = tries.map((_, nth) => aiSearchFormat.tryName(round, nth));
      expect(new Set(names).size).toBe(tries.length);
      expect(names.every((name) => (name === '') === (tries.length === 1))).toBe(true);
      for (const { named, unnamed, opened, searchesWithUs, falseClosings, between } of tries) {
        const all = [...named, ...unnamed];
        expect([named.length, unnamed.length]).toEqual([HALF, HALF]);
        // What came from our site was opened there; what a search found, it showed.
        expect(countOf(named, 'ours')).toBeLessThanOrEqual(opened);
        expect(opened).toBeLessThanOrEqual(HALF);
        expect(countOf(unnamed, 'ours')).toBeLessThanOrEqual(searchesWithUs);
        expect(falseClosings).toBeLessThanOrEqual(all.filter(isFalse).length);
        expect(between[0] <= rightOf(all) && rightOf(all) <= between[1]).toBe(true);
        // Only a question that does not name us can be answered by a reader that was told our name.
        expect(countOf(named, 'told')).toBe(0);
      }
    }
    expect(QUESTION_KINDS).toHaveLength(HALF);
    expect(aiSearchCopy.questions).toHaveLength(HALF);
    // The front page is shown as the newest round read it: measure it again with each new round.
    expect(FRONT_PAGE.now.readInUpdate).toBe(newest.update);
    expect(aiSearchCopy.frontNow.every).toContain(` ${FOUND.schools.toLocaleString('en-US')} `);
  });

  it('of the link are a part of its round’s', () => {
    const tries = ROUNDS[LINK.update]?.tries ?? [];
    const school = tries.flatMap((each) => ofKind(each, 'school'));
    const { opened, right } = LINK.school;
    expect(right).toBeLessThanOrEqual(opened);
    expect(opened).toBeLessThanOrEqual(LINK.opened);
    expect(LINK.right).toBeLessThanOrEqual(LINK.opened);
    expect([school.length - opened, rightOf(school) - right]).toEqual([10, 3]);
    expect(UNSURE.through).toBe(LINK.update - 1);
  });
});

describe.each(CASES)('the graphs of /ai-search/ and the numbers beside them, %s', (_, rounds) => {
  const doc = parse(htmlOf(rounds));
  const tries = triesOf(rounds);
  const graph = (name: string): Element => sure(doc.querySelector(`figure.${name}`));
  const rowsOf = (from: ParentNode): string[][] =>
    [...from.querySelectorAll('tbody tr')].map((row) => texts(row, 'th,td'));
  const times = (shape: string, n: number): string[] => Array.from({ length: n }, () => shape);
  /** "Update 4, second try": each try by its round. */
  const names = rounds.flatMap((round) =>
    round.tries.map(
      (__, at) => aiSearchFormat.roundShort(round) + aiSearchFormat.tryName(round, at),
    ),
  );

  it('has a bar for each time we asked, as long as its count, with the count at its end', () => {
    const bars = [...graph('rounds').querySelectorAll('.bars>li')];
    expect(bars).toHaveLength(tries.length);
    for (const [at, { named }] of tries.entries()) {
      const bar = sure(bars[at]);
      // The name of the round, with what its update changed at the first of its tries.
      const [round = '', again] = (names[at] ?? '').split(', ');
      const who = bar.querySelector('.who')?.textContent ?? '';
      expect(who.startsWith(round) && who.endsWith(again ?? '')).toBe(true);
      expect(bar.querySelector('b')?.textContent).toBe(String(rightOf(named)));
      expect(bar.querySelector('.vh')?.textContent).toBe(`${String(rightOf(named))} of 12 right`);
      // Its pieces: what is ours, then what is from another website, each as wide as its count.
      const pieces = [...bar.querySelectorAll('i')].map(
        (piece) => `${piece.className} ${piece.getAttribute('style') ?? ''}`,
      );
      const [ours, other] = [countOf(named, 'ours'), countOf(named, 'elsewhere')];
      expect(pieces).toEqual([
        ...(ours === 0 ? [] : [`yes --n:${String(ours)}`]),
        ...(other === 0 ? [] : [`ring --n:${String(other)}`]),
      ]);
    }
    // All on one scale, which starts at nothing and ends at all twelve.
    expect(graph('rounds').querySelector('.bars')?.getAttribute('style')).toBe('--all:12');
  });

  it('has every answer as a square in the table under it, its line in words too', () => {
    const rows = [...graph('rounds').querySelectorAll('details tbody tr:not(.part)')];
    const lines = [...tries.map(({ named }) => named), ...tries.map(({ unnamed }) => unnamed)];
    expect(rows).toHaveLength(lines.length);
    for (const [at, marks] of lines.entries()) {
      const row = sure(rows[at]);
      expect(row.querySelector('th')?.textContent).toBe(names[at % names.length]);
      expect(row.lastElementChild?.textContent).toBe(String(rightOf(marks)));
      expect([...(row.querySelector('.strip')?.children ?? [])].map((i) => i.className)).toEqual([
        ...times('yes', countOf(marks, 'ours')),
        ...times('ring', countOf(marks, 'told', 'elsewhere')),
        ...times('no', countOf(marks, 'wrong', 'old')),
        ...times('none', countOf(marks, 'nothing')),
      ]);
      const said = row.querySelector('.vh')?.textContent ?? '';
      expect(sum([...said.matchAll(/\d+/gu)].map(([n]) => Number(n)))).toBe(HALF);
    }
    expect(texts(graph('rounds'), 'details .part')).toEqual([
      aiSearchCopy.withName,
      aiSearchCopy.withoutName,
    ]);
  });

  it('has the front page’s words then and now, each with its count and what the chatbot said', () => {
    const { before, now } = FRONT_PAGE;
    const [then, later] = ['before', 'now'].map(graph) as [Element, Element];
    expect(then.querySelector('figcaption')?.textContent).toBe(
      `All ${String(before.words)} words the chatbot could get. Our front page on December 29.`,
    );
    expect(later.querySelector('.sub')?.textContent).toContain(`its ${String(now.words)} words.`);
    // All of the first day's words are there, a word as the count takes it: what spaces part.
    expect(wordsIn(texts(then, 'blockquote p').join(' '))).toBe(before.words);
    // Of the words now, some; the line under them says how many are left out.
    const quote = texts(later, 'blockquote p').join(' ');
    const [, shown = '', left = ''] = /^(.*) … and (\d+) more words$/u.exec(quote) ?? [];
    expect(wordsIn(shown) + Number(left)).toBe(now.words);
    expect([then, later].map((paper) => paper.querySelector('.said')?.textContent)).toEqual([
      `${aiSearchCopy.asked} ${aiSearchCopy.saidBefore}`,
      `${aiSearchCopy.asked} ${aiSearchCopy.saidNow}`,
    ]);
  });

  it('has the link’s answer as it looks, for a school with a made-up name', () => {
    const card = sure(graph('link').querySelector('.card'));
    expect(card.querySelector('.url')?.textContent).toBe('api.snowlightmap.com/ask?q=Your+School');
    expect(aiSearchCopy.frontNow.link).toContain(` https://${MADE_UP.address} `);
    expect(card.querySelector('.asked')?.textContent).toBe('You asked: “Your School”');
    expect(texts(card, 'p>b')[1]).toMatch(/^Your School in Your Town has no closing or delay/u);
    // It never says that a school is open, and it leaves the last word to the school.
    expect(card.textContent).toContain('No closing posted does not mean that a school is open.');
    // A search engine shows our own words for this page, not those it quotes.
    expect(doc.querySelectorAll('blockquote[data-nosnippet],.card[data-nosnippet]')).toHaveLength(
      3,
    );
  });

  it('has a table of the questions with our name, a square and its word in every cell', () => {
    const figure = graph('kinds');
    const { ours, other, elsewhere, false: wrong, nothing } = aiSearchCopy.signs;
    const said: Record<Mark, string> = { ours, told: other, elsewhere, old: wrong, wrong, nothing };
    const rows = rowsOf(figure);
    const part = (kind: QuestionKind): string[][] =>
      aiSearchCopy.questions.flatMap((question, at) =>
        QUESTION_KINDS[at] === kind
          ? [[question, ...tries.map(({ named }) => said[named[at] ?? 'nothing'])]]
          : [],
      );
    const kinds = [rows.slice(0, 5), rows.slice(5)];
    for (const [at, kind] of (['site', 'school'] as const).entries()) {
      const [head, ...questions] = kinds[at] ?? [];
      // Over them their count in each try, as the graph of the rounds would add them up.
      expect(head).toEqual([
        `${aiSearchCopy.kinds[kind]}, right out of ${String(part(kind).length)}`,
        ...tries.map((each) => String(rightOf(ofKind(each, kind)))),
      ]);
      expect([...questions].sort()).toEqual(part(kind).sort());
      const right = questions.map((row) => row.filter((cell) => cell.startsWith('Right')).length);
      expect(right).toEqual([...right].sort((a, b) => b - a));
    }
    expect(texts(figure, 'thead th')).toEqual([
      'Question',
      'Before',
      'After update',
      ...names.slice(1).map((name) => name.replace('Update ', '')),
    ]);
    for (const row of figure.querySelectorAll('tbody tr')) {
      const cells = row.matches('.part') ? 0 : row.querySelectorAll('td').length;
      expect(row.querySelectorAll('td>i')).toHaveLength(cells);
    }
  });

  it('tells every graph in words too: a title and its numbers, no square read aloud', () => {
    const figures = [...doc.querySelectorAll('figure')];
    expect(figures.map(({ className }) => className)).toEqual([
      'rounds',
      'before',
      'now',
      'link',
      'kinds',
    ]);
    for (const figure of figures) {
      expect(figure.firstElementChild?.tagName).toBe('FIGCAPTION');
      expect(figure.querySelector('figcaption strong')?.textContent).toMatch(/\.$/u);
      expect(figure.querySelector('.sub')?.textContent).toMatch(/\S\.$/u);
      // A square alone says nothing to a reader that sees none: it has a word beside it.
      for (const square of figure.querySelectorAll('i')) {
        const hidden = square.closest('[aria-hidden=true]') !== null;
        expect(hidden || (square.parentElement?.textContent ?? '') !== '').toBe(true);
      }
    }
    // The squares of every answer are folded under the first graph, with the browser's own element.
    expect(texts(doc, 'details>summary')).toEqual([aiSearchCopy.showAll]);
  });

  it('says in its text what the rounds hold', () => {
    const latest = newestOf(rounds);
    const rights = latest.tries.map(({ named }) => rightOf(named));
    const text = textOf(rounds);
    const unnamed = tries.flatMap((each) => each.unnamed);
    const asked = unnamed.length + rounds.length * (SMALL_TEST.unnamed + 8);
    const found = sum([
      ...tries.map(({ searchesWithUs }) => searchesWithUs),
      ...rounds.map(({ small }) => small.foundBySearch),
    ]);
    const low = Math.min(...latest.tries.map(({ between }) => between[0]));
    const high = Math.max(...latest.tries.map(({ between }) => between[1]));
    const small = rounds.slice(1).map((round) => said(round.small.named));
    const lastSmall = small.pop() ?? '';
    const sentences = [
      'On December 29, we asked a small chatbot 24 everyday questions about them. It got one right.',
      `So we changed our site ${said(latest.update)} times,`,
      // Each try of the newest round, never the better one alone.
      `With our name in the question, right answers went from one to ${said(rights[0] ?? 0)} of 12.`,
      ...rights.slice(1).map((right) => ` of 12. A second try got ${said(right)}.`),
      `${String(FOUND.schoolsAdded)} more schools`,
      `all ${said(SUMMARIES.all)} summaries left that out.`,
      `So ${said(UNSURE.said)} of 24 answers about one school or district began with`,
      'The chatbot opened the link nine times. Eight of those answers were right.',
      'it got five of six right with the link. Without it, three of 10.',
      'it did for 20 of 24 questions with our name, and got 16 right. The other four times, it got none.',
      'the two tries after update 4 got 14 and eight of 24 right.',
      `In ${String(asked)} tries, our site came up ${found === 2 ? 'twice' : `${said(found)} times`}.`,
      `Without our name, ${String(rightOf(unnamed))} answers were right, but in ${said(countOf(unnamed, 'told'))} the chat knew our name`,
      `could get from ${said(low)} to ${said(high)} of 24 right.`,
      'The rounds before update 4 had seven wrong answers.',
      // A false closing would be the worst answer of all.
      latest === worse
        ? 'One answer in all rounds had a school closed or open when it was not.'
        : 'None had a school closed or open when it was not.',
      // The smaller test, before and after each update.
      `four questions had our name. It got none right before, then ${small.join(', ')} and ${lastSmall}.`,
    ];
    for (const sentence of sentences) expect(text).toContain(sentence);
    expect(graph('rounds').querySelector('strong')?.textContent).toBe(
      `From 1 right answer to ${rights.join(' and ')}.`,
    );
    expect(texts(doc, '.went')).toEqual([
      'From 1 to 5 right',
      'Still 5 right',
      'From 5 to 7 right',
    ]);
    expect(texts(doc, 'main > p.by')).toEqual([
      `A report by Snowlight · December ${latest === newest ? '30' : '31'}, 2026`,
    ]);
  });
});

/** The right answers with our name of each round's best try, and what each update brought. */
const bests = ROUNDS.map(({ tries }) => Math.max(...tries.map(({ named }) => rightOf(named))));
const gains = bests.slice(1).map((best, at) => best - (bests[at] ?? 0));
const falseIn = ({ tries }: Round): number =>
  sum(tries.map((each) => allOf(each).filter(isFalse).length));

/**
 * The sentences that stand as they are whatever the rounds say, each with what must hold for it. One
 * that fails after a new round is the sentence to write anew, not the test.
 */
const HOLDS: readonly (readonly [sentence: string, holds: () => boolean])[] = [
  [aiSearchCopy.headline, () => plain(FRONT_PAGE.before.words) === 24],
  // In every try of the newest round, a third of the answers with our name at least are from our site.
  [
    aiSearchCopy.turn,
    () => newest.tries.every(({ named }) => 3 * countOf(named, 'ours') >= named.length),
  ],
  // Of a small test: every day so far was in the break.
  ['days of winter break.', () => ROUNDS.every(({ winterBreak }) => winterBreak)],
  ['No other step has helped more.', () => gains.every((gain) => gain <= (gains[0] ?? 0))],
  ['So this gain can be luck.', () => gains[2] === 2 && plain(SUMMARIES.every) === 0],
  [
    'What worked for one school: a link',
    () => 2 * LINK.right > LINK.opened && 2 * LINK.school.right > LINK.school.opened,
  ],
  [
    'Neither try had a wrong answer, which was a first.',
    () => ROUNDS.slice(0, 5).every((round) => (falseIn(round) === 0) === (round.update === 4)),
  ],
  // About the site at least three of four in each try; about one school neither nearly all nor none.
  [
    aiSearchCopy.kinds.title,
    () =>
      newest.tries.every((each) => rightOf(ofKind(each, 'site')) >= 3) &&
      newest.tries.every((each) => {
        const school = ofKind(each, 'school');
        return rightOf(school) > 0 && rightOf(school) < school.length - 1;
      }),
  ],
  [
    'Without our name, a search almost never finds us.',
    () => newest.tries.every(({ searchesWithUs }) => 6 * searchesWithUs <= HALF),
  ],
  [
    'For most schools, that was “no closing posted”.',
    () => ROUNDS.every(({ closedSchools }) => closedSchools < 50),
  ],
  [
    'so a search had little time to read them.',
    () => FOUND.oneDay.updates === newest.update && plain(FOUND.oneDay.hours) < 24,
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

  it('read at grade 8.5 or under a part, 22 words a sentence, three sentences a paragraph', () => {
    for (const [name, lines] of rounds.flatMap(partsOf)) {
      const { grade, longest } = measure(lines.join(' '), [copy.appName]);
      expect([name, grade !== null && grade <= 8.5, longest <= 22]).toEqual([name, true, true]);
      for (const line of lines) {
        expect([line, [...line.matchAll(/[.?!]”?(?= |$)/gu)].length <= 3]).toEqual([line, true]);
      }
    }
  });

  it('are in the house style', () => {
    const { front, frontNow, card, kindOf, roundsLead } = aiSearchFormat;
    const all = [
      ...rounds.flatMap(partsOf).flatMap(([, lines]) => lines),
      ...rounds.flatMap((some) => [
        aiSearchFormat.byline(some),
        ...some.map(aiSearchFormat.roundName),
        aiSearchFormat.roundsTitle(some),
        ...aiSearchFormat
          .chapters(some)
          .flatMap(({ heading, parts }) => [
            heading,
            ...parts.flatMap((part) =>
              part.kind === 'steps' ? part.steps.flatMap((step) => [step.heading, step.went]) : [],
            ),
          ]),
        ...triesOf(some).flatMap(({ named }) => [
          aiSearchFormat.tally(named),
          aiSearchFormat.barSaid(named),
        ]),
      ]),
      ...copyLeaves(aiSearchCopy).map(([, text]) => text),
      ...Object.values(front).flatMap(({ title, lead }) => [title, lead]),
      frontNow().rest,
      roundsLead,
      kindOf('school', 8),
      // The link's own words, but for the made-up name and the time zone in them.
      ...Object.values(card()).map((text) =>
        text
          .replace('Your School in Your Town', 'It')
          .replace('Your School', 'Your school')
          .replace(' Eastern time', ''),
      ),
    ];
    for (const text of all) expect([text, problems(text, COPY_FILE)]).toEqual([text, []]);
  });

  it('are 700 to 800, its headings and the graphs’ titles with them', () => {
    for (const some of rounds) {
      const main = parse(htmlOf(some)).querySelector('main') as Element;
      for (const beside of main.querySelectorAll(
        'table,blockquote,summary,.signs,.bars,.card,.said,.rows',
      )) {
        beside.remove();
      }
      const count = wordsIn(
        [...main.querySelectorAll('h1,h2,h3,p,li,strong,.sub')]
          .filter((element) => element.querySelector('p') === null)
          .map(({ textContent }) => textContent)
          .join(' '),
      );
      expect(count).toBeGreaterThan(700);
      expect(count).toBeLessThanOrEqual(800);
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
  });

  it('say how small the test is right under the first graph, and each limit once', () => {
    const main = parse(htmlOf(ROUNDS)).querySelector('main') as Element;
    const [box] = main.querySelectorAll('.small');
    expect(box?.previousElementSibling?.className).toBe('rounds');
    expect(box?.nextElementSibling?.tagName).toBe('H2');
    expect(box?.textContent).toBe(aiSearchFormat.small(ROUNDS));
    const text = textOf(ROUNDS);
    for (const limit of [
      'small test:',
      'smaller test',
      'winter break',
      'check with the school',
      'close calls',
      'second chatbot',
      'our name from another question',
      'little time',
    ]) {
      expect([limit, text.split(limit).length - 1]).toEqual([limit, 1]);
    }
    expect(main.querySelector('h2:last-of-type')?.textContent).toBe('How we tested');
  });

  it('name no school, district, town, company, chatbot or other site', () => {
    // Our own address stands on the page twice, in the front page's words and over the link's answer.
    const own = /(?:https:\/\/)?api\.snowlightmap\.com\/ask\?q=(?:Your\+School)?/gu;
    for (const some of rounds) {
      const doc = parse(htmlOf(some));
      const lines = texts(
        doc,
        'main h1,main h2,main h3,main p,main li,main th,main td,main strong,main .sub',
      ).map((line) => line.replace(own, ''));
      expect(lines.length).toBeGreaterThan(60);
      // A name has a capital inside a sentence. These alone stand there: “We”, “I”, ours and the
      // made-up one, a month, a day of the week, a state, a time of the day, and a label's first word.
      const known = new Set([
        ...aiSearchCopy.frontBefore.map((label) => label.split(' ')[0]),
        ...`${MADE_UP.school} ${MADE_UP.town}`.split(' '),
        ...'Snowlight Map December Alaska Wed Thu Sunday Sun Mon Dec Jan ZIP I AM Eastern'.split(
          ' ',
        ),
      ]);
      for (const line of lines) {
        for (const [, name = ''] of line.matchAll(/(?<![.?:·|…”]) (\p{Lu}[\p{L}’]*)/gu)) {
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
      'The problem: a map it couldn’t see',
      'What we tried first',
      'What worked for one school: a link',
      'What still does not work',
      'What you can do on your site',
      'How we tested',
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

  it('is dark alone, as its siblings are, and light on paper, with every color in both', () => {
    const style = doc.querySelector('style')?.textContent ?? '';
    const colors = (rule: string): string[] =>
      [...rule.matchAll(/--([a-z]+):#[0-9a-f]+/gu)].map(([, name = '']) => name);
    const dark = colors(/^:root\{([^}]+)\}/u.exec(style)?.[1] ?? '');
    const paper = colors(
      /@media print\{:root\{color-scheme:light;([^}]+)\}/u.exec(style)?.[1] ?? '',
    );
    expect(style).not.toContain('prefers-color-scheme');
    expect(dark.length).toBeGreaterThan(8);
    expect([...paper].sort()).toEqual([...dark].sort());
    expect(style).toContain('body{background:#fff;color:#000}');
    // No rule uses a color that is not one of them.
    const used = [...style.matchAll(/var\(--([a-z]+)\)/gu)].map(([, name = '']) => name);
    for (const name of new Set(used)) {
      if (!['n', 'all', 'room', 's'].includes(name)) expect(dark).toContain(name);
    }
    // Blue and amber mean closed and delayed on the map: neither is a color of a graph here.
    for (const [, hex = ''] of style.matchAll(/--(?:yes|no|pen|track):#([0-9a-f]{6})/gu)) {
      const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((at) =>
        Number.parseInt(hex.slice(at, at + 2), 16),
      );
      expect(blue > green && blue > red).toBe(false);
      expect(red > green && 2 * green > red).toBe(false);
    }
  });

  it('keeps its colors on paper and its marked words readable in forced colors', () => {
    const style = doc.querySelector('style')?.textContent ?? '';
    expect(style).toContain('figure i,mark,.track{print-color-adjust:exact;');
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
