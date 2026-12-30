/**
 * /ai-search/, the report on how the site was made readable for chatbots (its words:
 * copy-ai-search.ts; its numbers: ai-search-data.ts), in the frame of the lists (render.ts): what
 * was measured before and after each update, what helped, what did not, and what is still weak. It
 * is reached from /about/ and the sitemap. It loads no script.
 *
 * Its graphs are plain HTML: a square is one question or one answer, and what became of it is told
 * by its shape as well as by its color. A filled square is right and from our site, a ring is right
 * but no win for us, a cross is wrong, a plain dark one is no answer. The squares are hidden from a
 * reader that sees none, since the numbers stand beside them in words and in a table under each
 * graph; the graph of the questions is itself a table, with a word in every cell.
 *
 * It follows a phone's light or dark setting, by its own rules (STYLE), as the shared sheet is dark
 * alone. The two colors of its squares, teal and orange, are apart for every kind of color sight on
 * both grounds.
 */
import { aiSearchCopy, aiSearchFormat } from '../copy-ai-search.ts';
import type { Chapter } from '../copy-ai-search.ts';
import { aboutCopy } from '../copy-about.ts';
import { pagesCopy } from '../copy-pages.ts';
import {
  countOf,
  FRONT_PAGE,
  HALF,
  isFalse,
  isRight,
  QUESTION_KINDS,
  rightOf,
  ROUNDS,
  WORDING_QUESTIONS,
  WORDINGS,
} from './ai-search-data.ts';
import type { Mark, QuestionKind, Round } from './ai-search-data.ts';
import { shortKey } from './changes.ts';
import { escapeHtml, page, pageLd, row, rowList } from './render.ts';
import { ABOUT_PATH, AI_SEARCH_PATH } from './slug.ts';

/** What of the page counts as a change of it (changes.ts): every word and number on it. */
export function aiSearchKey(rounds: readonly Round[] = ROUNDS): string {
  return shortKey(body(rounds).replace(/<[^>]+>/gu, ' '));
}

const words = (lines: readonly string[]): string =>
  lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
const span = (name: string, text: string): string =>
  `<span class="${name}">${escapeHtml(text)}</span>`;

/** The four shapes a square has. */
type Shape = 'yes' | 'ring' | 'no' | 'none';
const shapeOf = (mark: Mark): Shape =>
  mark === 'ours' ? 'yes' : isRight(mark) ? 'ring' : isFalse(mark) ? 'no' : 'none';
const square = (shape: Shape): string => `<i class="${shape}"></i>`;

/** Squares in a line, for the eye alone: what they say stands beside them. */
const strip = (shapes: readonly Shape[]): string =>
  `<div class="strip" style="--n:${String(shapes.length)}" aria-hidden="true">${shapes.map(square).join('')}</div>`;

/** What each shape means. */
const legend = (signs: readonly (readonly [Shape, string])[]): string =>
  `<ul class="signs" role="list">${signs
    .map(([shape, text]) => `<li>${square(shape)}${escapeHtml(text)}</li>`)
    .join('')}</ul>`;

function table(head: readonly string[], parts: readonly TablePart[]): string {
  const cells = (row: readonly string[]): string =>
    row
      .map((cell, at) =>
        at === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`,
      )
      .join('');
  return [
    `<table><thead><tr>${head.map((cell) => `<th scope="col">${escapeHtml(cell)}</th>`).join('')}</tr></thead>`,
    ...parts.map(
      ({ name, rows }) =>
        `<tbody>${name === null ? '' : `<tr><th class="part" scope="rowgroup" colspan="${String(head.length)}">${escapeHtml(name)}</th></tr>`}${rows.map((row) => `<tr>${cells(row)}</tr>`).join('')}</tbody>`,
    ),
    '</table>',
  ].join('');
}
interface TablePart {
  readonly name: string | null;
  readonly rows: readonly (readonly string[])[];
}

/** A graph's numbers, folded under it with the browser's own details element. */
const numbers = (inner: string): string =>
  `<details><summary><span><span>${escapeHtml(aiSearchCopy.showNumbers)}</span></span></summary>${inner}</details>`;

/** A graph under its title, which says what it found. */
const figure = (name: string, title: string, lead: string, inner: string): string =>
  `<figure class="${name}"><figcaption><strong>${escapeHtml(title)}</strong> ${span('sub', lead)}</figcaption>${inner}</figure>`;

/** The order of a strip's squares: what was right and ours first, what was no answer last. */
const SHAPES: readonly Shape[] = ['yes', 'ring', 'no', 'none'];

/** Right answers in each round, with our name in the question and without it. */
function roundsGraph(rounds: readonly Round[]): string {
  const { rounds: copy, signs, withName, withoutName } = aiSearchCopy;
  const sets = [
    [withName, (round: Round) => round.named],
    [withoutName, (round: Round) => round.unnamed],
  ] as const;
  const part = ([name, of]: (typeof sets)[number]): string =>
    `<div><p class="set">${escapeHtml(name)}</p>${rounds
      .map((round) => {
        const marks = of(round);
        const shapes = marks.map(shapeOf);
        return `<div class="line"><p>${span('who', aiSearchFormat.roundName(round))} <b>${escapeHtml(aiSearchFormat.outOf(rightOf(marks), HALF))}</b></p>${strip(SHAPES.flatMap((shape) => shapes.filter((each) => each === shape)))}</div>`;
      })
      .join('')}</div>`;
  const tableOf = sets.map(([name, of]) => ({
    name,
    rows: rounds.map((round) => {
      const marks = of(round);
      return [
        aiSearchFormat.roundShort(round),
        countOf(marks, 'ours'),
        countOf(marks, 'told', 'elsewhere'),
        countOf(marks, 'wrong', 'old'),
        countOf(marks, 'nothing'),
      ].map(String);
    }),
  }));
  return figure(
    'rounds',
    copy.title,
    copy.lead,
    [
      `<div class="sets">${sets.map(part).join('')}</div>`,
      legend([
        ['yes', signs.ours],
        ['ring', signs.other],
        ['no', signs.false],
        ['none', signs.nothing],
      ]),
      `<p class="note">${escapeHtml(copy.note)}</p>`,
      numbers(
        table([aiSearchCopy.round, signs.ours, signs.other, signs.false, signs.nothing], tableOf),
      ),
    ].join(''),
  );
}

/** The front page's own words on the first day and now, as a reader without scripts gets them. */
function frontGraph(): string {
  const { front, frontBefore, frontNow } = aiSearchCopy;
  const { before, now } = FRONT_PAGE;
  const paper = (day: string, count: number, inner: string): string =>
    `<div class="paper"><p class="count"><b>${escapeHtml(aiSearchFormat.wordsIn(count))}</b> ${span('who', aiSearchFormat.dayOf(day))}</p><blockquote data-nosnippet>${inner}</blockquote></div>`;
  return figure(
    'front',
    front.title,
    front.lead,
    [
      '<div class="papers">',
      paper(before.day, before.words, words(frontBefore)),
      paper(
        now.day,
        now.words,
        [
          `<p><b>${escapeHtml(frontNow.heading)}</b></p>`,
          `<p>${escapeHtml(frontNow.answer)} <mark>${escapeHtml(frontNow.every)}</mark></p>`,
          words([frontNow.more]),
          `<p class="more">${escapeHtml(aiSearchFormat.moreWords())}</p>`,
        ].join(''),
      ),
      '</div>',
      now.readInUpdate === null ? `<p class="note">${escapeHtml(front.untested)}</p>` : '',
    ].join(''),
  );
}

/** The questions that name the site, one row each: which answers held and which came and went. */
function kindsGraph(rounds: readonly Round[]): string {
  const { kinds, questions, signs } = aiSearchCopy;
  const over = (name: string): string => `<span>${escapeHtml(name)}</span>`;
  const part = (kind: QuestionKind): string =>
    `<tbody><tr><th class="part" scope="rowgroup" colspan="${String(rounds.length + 1)}">${escapeHtml(kinds[kind])}</th></tr>${questions
      .map((question, at) =>
        QUESTION_KINDS[at] !== kind
          ? ''
          : `<tr><th scope="row">${escapeHtml(question)}</th>${rounds
              .map(({ named }) => {
                const mark = named[at] ?? 'nothing';
                return `<td>${square(shapeOf(mark))}${span('vh', aiSearchFormat.sign(mark))}</td>`;
              })
              .join('')}</tr>`,
      )
      .join('')}</tbody>`;
  return figure(
    'kinds',
    kinds.title,
    kinds.lead,
    [
      `<table><thead><tr><th scope="col" rowspan="2">${span('vh', aiSearchCopy.question)}</th><th scope="col" rowspan="2">${over(aiSearchCopy.before)}</th><th scope="colgroup" colspan="${String(rounds.length - 1)}">${escapeHtml(aiSearchCopy.after)}</th></tr><tr>${rounds
        .slice(1)
        .map(({ update }) => `<th scope="col">${over(String(update))}</th>`)
        .join('')}</tr></thead>`,
      part('site'),
      part('school'),
      '</table>',
      legend([
        ['yes', signs.ours],
        ['ring', signs.other],
        ['no', signs.false],
        ['none', signs.nothing],
      ]),
    ].join(''),
  );
}

/** Every answer of the test of the words: what it had, and what it said. */
function wordsGraph(): string {
  const { words: copy, wordSigns, version, rightInAll, factInAll } = aiSearchCopy;
  const sum = (all: readonly number[]): number => all.reduce((a, b) => a + b, 0);
  const lines = WORDINGS.map(({ readers }, at) => {
    const right = sum(readers.map((reader) => reader.right));
    const strips = readers.map(({ fact, right: said }) =>
      strip([
        ...Array.from({ length: said }, () => 'yes' as const),
        ...Array.from({ length: fact - said }, () => 'ring' as const),
        ...Array.from({ length: WORDING_QUESTIONS - fact }, () => 'none' as const),
      ]),
    );
    return `<div class="line"><p>${span('who', aiSearchFormat.version(at))} <b>${escapeHtml(aiSearchFormat.outOf(right, readers.length * WORDING_QUESTIONS))}</b></p><div class="readers">${strips.join('')}</div></div>`;
  });
  const readers = WORDINGS[0]?.readers ?? [];
  return figure(
    'words',
    copy.title,
    aiSearchFormat.wordsLead(),
    [
      ...lines,
      legend([
        ['yes', wordSigns.ours],
        ['ring', wordSigns.other],
        ['none', wordSigns.nothing],
      ]),
      numbers(
        table(
          [version, ...readers.map((_, at) => aiSearchFormat.reader(at)), rightInAll, factInAll],
          [
            {
              name: null,
              rows: WORDINGS.map((wording, at) =>
                [
                  at + 1,
                  ...wording.readers.map(({ right }) => right),
                  sum(wording.readers.map(({ right }) => right)),
                  sum(wording.readers.map(({ fact }) => fact)),
                ].map(String),
              ),
            },
          ],
        ),
      ),
    ].join(''),
  );
}

/** Everything in <main>. */
function body(rounds: readonly Round[]): string {
  const { headline, turn, tips } = aiSearchCopy;
  const graphs = {
    front: () => frontGraph(),
    kinds: () => kindsGraph(rounds),
    words: () => wordsGraph(),
  };
  const part = ({ heading, before, graph, after }: Chapter): string =>
    `<h2>${escapeHtml(heading)}</h2>${words(before)}${graph === null ? '' : graphs[graph]()}${words(after)}`;
  return [
    `<p class="by">${escapeHtml(aiSearchFormat.byline(rounds))}</p>`,
    `<h1>${escapeHtml(headline)} ${span('turn', turn)}</h1>`,
    `<div class="lead">${words(aiSearchFormat.lead(rounds))}</div>`,
    `<p class="small">${escapeHtml(aiSearchFormat.small(rounds))}</p>`,
    roundsGraph(rounds),
    ...aiSearchFormat.chapters(rounds).map(part),
    `<h2>${escapeHtml(tips.heading)}</h2><ul class="tips">${tips.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`,
    rowList(
      [row(ABOUT_PATH, aboutCopy.heading, null, ''), row('/', pagesCopy.liveMap, null, '')],
      true,
    ),
  ].join('');
}

/** One of the two strokes of a cross, which stands on the square of no answer. */
const stroke = (angle: number): string =>
  `linear-gradient(${String(angle)}deg,#0000 40%,var(--no) 42% 58%,#0000 60%) 50%/62% 62% no-repeat`;

/** Where two graphs or two papers fit side by side. */
const WIDE = '@media(min-width:42em)';

/** The page's own rules, over the shared sheet's: a report to read, on a dark ground or a light one. */
const STYLE = [
  ':root{--ink:#fff;--text:#d9d9de;--soft:#a6a6ac;--line:#2a2a2c;--paper:#121214;--none:#2b2b30;--yes:#27b39b;--no:#d9822b;--pen:#27b39b55}',
  '@media(prefers-color-scheme:light){:root{color-scheme:light;--ink:#0d1014;--text:#2c323a;--soft:#5b636d;--line:#d9dde2;--paper:#f3f5f7;--none:#dde2e8;--yes:#00907d;--no:#c2560c;--pen:#00907d2e}body{background:#fff}}',
  'body,a{color:var(--ink)}',
  '.list h1{margin:0;font-size:clamp(32px,8.6vw,54px);line-height:1.08;letter-spacing:-.028em}',
  '.turn{display:block;color:var(--soft)}',
  '.list p,.tips{max-width:36rem;margin:0 0 18px;font-size:17px;line-height:1.6;text-wrap:pretty;color:var(--text)}',
  '.list .by{margin:4px 0 14px;font-size:14px;color:var(--soft)}',
  '.list .lead{margin:28px 0 24px}.list .lead p{font-size:clamp(18px,4.9vw,21px);line-height:1.5;color:var(--ink)}',
  '.list .small{max-width:none;margin:0;padding:14px 16px;border-radius:14px;background:var(--paper);font-size:15px;line-height:1.5}',
  '.list h2{margin:72px 0 14px;font-size:clamp(23px,6.2vw,29px);line-height:1.2;letter-spacing:-.018em;text-wrap:balance}',
  // A graph under a hairline, its start marked in the color of what is right.
  'figure{position:relative;margin:44px 0;padding:18px 0 0;border-top:1px solid var(--line)}',
  'figure::before{content:"";position:absolute;top:-2px;left:0;width:44px;border-top:3px solid var(--yes)}',
  'figcaption strong{display:block;font-size:20px;line-height:1.3;letter-spacing:-.01em;text-wrap:balance}',
  '.sub{display:block;max-width:36rem;margin-top:6px;font-size:15px;text-wrap:pretty;color:var(--soft)}',
  'figure i{display:block;border-radius:3px;background:var(--none);forced-color-adjust:none}',
  'figure .yes{background:var(--yes)}figure .ring{border:2px solid var(--yes);background:0 0}',
  `figure .no{background:${stroke(45)},${stroke(-45)},var(--none)}`,
  '.strip{display:grid;grid-template-columns:repeat(var(--n),1fr);gap:4px}.strip i{aspect-ratio:1}',
  '.sets,.papers{display:grid;gap:32px 40px;margin-top:24px}',
  '.list .set{margin:0 0 12px;font-size:15px;font-weight:600;color:var(--ink)}',
  '.line+.line{margin-top:16px}',
  '.list .line p,.list .count{display:flex;justify-content:space-between;align-items:baseline;max-width:none;margin:0 0 6px;font-size:14px;line-height:1.4;color:var(--soft)}',
  '.line b{font-size:15px;font-variant-numeric:tabular-nums;color:var(--ink)}',
  // Four signs stand two and two on a phone, three each on a line of its own.
  '.signs{display:grid;gap:6px 24px;justify-content:start;margin:22px 0 0;padding:0;list-style:none;font-size:14px;line-height:1.4;color:var(--soft)}.signs:has(:nth-child(4)){grid-template-rows:auto auto;grid-auto-flow:column}',
  '.signs li{display:flex;gap:8px;margin:0;text-wrap:pretty}.signs i{flex:none;width:14px;height:14px;margin-top:3px}',
  '.list .note{margin:14px 0 0;font-size:14px;line-height:1.5;color:var(--soft)}',
  'figure details{margin-top:16px;border-color:var(--line)}summary{font-weight:400;font-size:14px;color:var(--soft)}summary>span{min-height:44px}',
  'table{width:100%;overflow-wrap:normal;border-collapse:collapse;font-size:14px;line-height:1.35;font-variant-numeric:tabular-nums}',
  'th,td{padding:8px 0 8px 10px;border-top:1px solid var(--line);font-weight:400;text-align:right;vertical-align:bottom}',
  'thead th{border:0;font-size:13px;color:var(--soft)}tbody th,thead tr:first-child>:first-child{padding-left:0;text-align:left}',
  '.part{padding-top:20px;border:0;font-weight:600;color:var(--ink)}tbody th{color:var(--text)}figure details tbody th{white-space:nowrap}',
  // The front page's words then and now, as on two sheets of paper.
  '.papers{gap:16px}.paper{padding:16px 18px 18px;border-radius:14px;background:var(--paper)}',
  '.list .count{margin:0 0 12px;padding:0 0 12px;border-bottom:1px solid var(--line)}.count b{font-size:26px;line-height:1.1;letter-spacing:-.02em;color:var(--ink)}',
  'blockquote{margin:0}.list blockquote p{margin:0 0 10px;font-size:15px;line-height:1.5}.list .paper:first-child blockquote p{margin:0 0 2px}',
  'mark{background:var(--pen);color:var(--ink);box-decoration-break:clone;-webkit-box-decoration-break:clone}.list .more{margin:0;color:var(--soft)}',
  // The questions: a table whose cells are squares, each with its word for a reader that sees none.
  '.kinds{--s:clamp(20px,6.5vw,26px)}.kinds table{margin-top:16px}.kinds tbody tr+tr>*{vertical-align:middle}.kinds tbody th{font-size:15px}.kinds td{width:calc(var(--s) + 10px);padding:7px 0 7px 10px}.kinds td i{width:var(--s);height:var(--s);margin-left:auto}',
  // A column's name stands over the middle of its squares, and "Before", which is wider, too.
  '.kinds thead th{padding:0 0 6px 10px;font-size:12px;line-height:1.2;text-align:center;white-space:nowrap}.kinds thead span:not(.vh){display:flex;justify-content:center;width:var(--s);margin-left:auto}',
  '.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}',
  '.words .line:first-of-type{margin-top:24px}.readers{display:grid;gap:4px 20px}.readers i{height:13px;aspect-ratio:auto}',
  '.tips{padding-left:22px}.tips li{margin:0 0 8px}',
  'main>.rows{margin-top:56px}.rows li,footer{border-color:var(--line)}.list+footer a{color:var(--soft)}',
  `${WIDE}{.signs{display:flex;flex-wrap:wrap}.sets,.papers{grid-template-columns:1fr 1fr}.readers{grid-template-columns:repeat(3,1fr)}.readers i{height:17px}.kinds td{width:48px}}`,
  '@media(hover:hover){.rows a:hover,summary>span:hover{background:var(--paper)}.list+footer a:hover{color:var(--ink)}}',
  '.rows a:focus-visible,summary:focus-visible>span{outline-color:var(--ink)}',
].join('');

/** The page; `modified` is when it last really changed (changes.ts), or null where unknown. */
export function aiSearchPage(
  modified: Date | null,
  css: string,
  rounds: readonly Round[] = ROUNDS,
): string {
  return page(
    {
      path: AI_SEARCH_PATH,
      title: aiSearchCopy.title,
      description: aiSearchCopy.description,
      crumbs: [],
      here: aiSearchCopy.link,
      style: STYLE,
      jsonLd: pageLd('WebPage', AI_SEARCH_PATH, modified, null),
      body: body(rounds),
    },
    css,
  );
}
