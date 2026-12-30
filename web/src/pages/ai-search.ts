/**
 * /ai-search/, the report on how the site was made readable for chatbots (its words:
 * copy-ai-search.ts; its numbers: ai-search-data.ts), in the frame of the lists (render.ts): what
 * was measured before and after each update, what helped, what did not, and what is still weak. It
 * is reached from /about/ and the sitemap. It loads no script.
 *
 * Its graphs are plain HTML: a square is one question, and what became of it is told by its shape as
 * well as by its color. A filled square is right and from our site, a ring is right but no win for
 * us, a cross is wrong, a plain gray one is no right answer. The squares are hidden from a reader
 * that sees none, since the numbers stand beside them in words and in a table under the graph; the
 * graph of the questions is itself a table, with a word in every cell. On paper they keep their
 * colors, which a browser leaves out otherwise.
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
  isFalse,
  isRight,
  ofKind,
  QUESTION_KINDS,
  rightOf,
  ROUNDS,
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

/** The four signs of the graphs. */
const SIGNS = legend([
  ['yes', aiSearchCopy.signs.ours],
  ['ring', aiSearchCopy.signs.other],
  ['no', aiSearchCopy.signs.false],
  ['none', aiSearchCopy.signs.nothing],
]);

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
        `<tbody><tr><th class="part" scope="rowgroup" colspan="${String(head.length)}">${escapeHtml(name)}</th></tr>${rows.map((row) => `<tr>${cells(row)}</tr>`).join('')}</tbody>`,
    ),
    '</table>',
  ].join('');
}
interface TablePart {
  readonly name: string;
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
  const { signs, withName, withoutName } = aiSearchCopy;
  const sets = [
    [withName, (round: Round) => round.named],
    [withoutName, (round: Round) => round.unnamed],
  ] as const;
  const part = ([name, of]: (typeof sets)[number]): string =>
    `<div><p class="set">${escapeHtml(name)}</p>${rounds
      .map((round) => {
        const marks = of(round);
        const shapes = marks.map(shapeOf);
        // A count stands out only where an answer in it is a win for us.
        const count = countOf(marks, 'ours') > 0 ? 'b' : 'span';
        return `<div class="line"><p>${span('who', aiSearchFormat.roundName(round))} <${count}>${escapeHtml(aiSearchFormat.right(marks))}</${count}></p>${strip(SHAPES.flatMap((shape) => shapes.filter((each) => each === shape)))}</div>`;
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
    aiSearchFormat.roundsTitle(rounds),
    aiSearchCopy.roundsLead,
    [
      `<div class="sets">${sets.map(part).join('')}</div>`,
      SIGNS,
      `<p class="note">${escapeHtml(aiSearchFormat.roundsNote(rounds))}</p>`,
      numbers(
        table([aiSearchCopy.round, signs.ours, signs.other, signs.false, signs.nothing], tableOf),
      ),
    ].join(''),
  );
}

/**
 * The front page's own words on the first day and as the newest round read them, as a reader without
 * scripts gets them, each with what the chatbot then said to one and the same question.
 */
function frontGraph(): string {
  const { front, frontBefore, saidBefore, saidNow } = aiSearchCopy;
  const text = aiSearchFormat.frontNow();
  const { before, now } = FRONT_PAGE;
  const paper = (day: string, count: number, inner: string, said: string): string =>
    `<div class="paper"><p class="count"><b>${escapeHtml(aiSearchFormat.wordsIn(count))}</b> ${span('who', aiSearchFormat.dayOf(day))}</p><blockquote data-nosnippet>${inner}</blockquote><p class="said">${span('who', front.asked)} ${escapeHtml(said)}</p></div>`;
  return figure(
    'front',
    front.title,
    front.lead,
    `<div class="papers">${paper(before.day, before.words, words(frontBefore), saidBefore)}${paper(
      now.day,
      now.words,
      [
        words([text.title, text.signs]),
        `<p><b>${escapeHtml(text.heading)}</b></p>`,
        `<p>${escapeHtml(text.answer)} <mark>${escapeHtml(text.every)}</mark></p>`,
        words([text.more]),
        `<p class="more">${escapeHtml(text.rest)}</p>`,
      ].join(''),
      saidNow,
    )}</div>`,
  );
}

/**
 * The questions that name the site, one row each: which answers held and which came and went. Those
 * of one kind stand together under their count, the ones most often right first.
 */
function kindsGraph(rounds: readonly Round[]): string {
  const { kinds, questions } = aiSearchCopy;
  const over = (name: string): string => `<span>${escapeHtml(name)}</span>`;
  const part = (kind: QuestionKind): string => {
    const rows = questions
      .map((question, at) => ({
        question,
        marks: rounds.map(({ named }) => named[at] ?? 'nothing'),
      }))
      .filter((_, at) => QUESTION_KINDS[at] === kind)
      .sort((a, b) => rightOf(b.marks) - rightOf(a.marks));
    return `<tbody><tr class="part"><th scope="rowgroup">${escapeHtml(aiSearchFormat.kindOf(kind, rows.length))}</th>${rounds
      .map((round) => `<td>${over(String(rightOf(ofKind(round, kind))))}</td>`)
      .join('')}</tr>${rows
      .map(
        ({ question, marks }) =>
          `<tr><th scope="row">${escapeHtml(question)}</th>${marks
            .map(
              (mark) => `<td>${square(shapeOf(mark))}${span('vh', aiSearchFormat.sign(mark))}</td>`,
            )
            .join('')}</tr>`,
      )
      .join('')}</tbody>`;
  };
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
      SIGNS,
    ].join(''),
  );
}

/** Everything in <main>. */
function body(rounds: readonly Round[]): string {
  const { headline, turn, tips } = aiSearchCopy;
  const graphOf = (graph: Chapter['graph']): string => {
    if (graph === null) return '';
    if (graph === 'front') return frontGraph();
    return graph === 'kinds'
      ? kindsGraph(rounds)
      : `<p class="large">${escapeHtml(graph.large)}</p>`;
  };
  const part = ({ heading, before, graph, after }: Chapter): string =>
    `<h2>${escapeHtml(heading)}</h2>${words(before)}${graphOf(graph)}${words(after)}`;
  return [
    `<p class="by">${escapeHtml(aiSearchFormat.byline(rounds))}</p>`,
    `<h1>${escapeHtml(headline)} ${span('turn', turn)}</h1>`,
    `<div class="tops">${aiSearchFormat
      .tops(rounds)
      .map(({ number, text }) => `<p><b>${escapeHtml(number)}</b> ${escapeHtml(text)}</p>`)
      .join('')}</div>`,
    `<div class="lead">${words(aiSearchFormat.lead(rounds))}</div>`,
    `<div class="small">${words(aiSearchFormat.small(rounds))}</div>`,
    roundsGraph(rounds),
    words(aiSearchFormat.roundsText(rounds)),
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
  ':root{--ink:#fff;--text:#d9d9de;--soft:#a6a6ac;--line:#2a2a2c;--paper:#121214;--none:#2b2b30;--edge:#6d6d76;--yes:#27b39b;--no:#d9822b;--pen:#27b39b55}',
  '@media(prefers-color-scheme:light){:root{color-scheme:light;--ink:#0d1014;--text:#2c323a;--soft:#5b636d;--line:#d9dde2;--paper:#f3f5f7;--none:#e8ebef;--edge:#87909b;--yes:#00907d;--no:#c2560c;--pen:#00907d2e}body{background:#fff}}',
  'body,a{color:var(--ink)}',
  '.list h1{margin:0;font-size:clamp(32px,8.6vw,54px);line-height:1.08;letter-spacing:-.028em}',
  '.turn{display:block;color:var(--soft)}',
  '.list p,.tips{max-width:36rem;margin:0 0 18px;font-size:17px;line-height:1.6;text-wrap:pretty;color:var(--text)}',
  '.list .by{margin:4px 0 14px;font-size:14px;color:var(--soft)}',
  // Two big numbers, one for each part of the heading.
  '.tops{display:flex;flex-wrap:wrap;gap:16px 24px;margin-top:26px}.list .tops p{flex:1;max-width:17rem;margin:0;font-size:15px;line-height:1.4;color:var(--soft)}.tops b{display:block;font-size:clamp(34px,10.5vw,52px);line-height:1.15;letter-spacing:-.03em;white-space:nowrap;color:var(--ink)}',
  '.list .lead{margin:28px 0 24px}.list .lead p{font-size:clamp(18px,4.9vw,21px);line-height:1.5;color:var(--ink)}',
  '.small{padding:14px 16px;border-radius:14px;background:var(--paper)}.list .small p{max-width:none;margin:0;font-size:15px;line-height:1.5}.list .small p+p{margin-top:10px}',
  '.list h2{margin:72px 0 14px;font-size:clamp(23px,6.2vw,29px);line-height:1.2;letter-spacing:-.018em;text-wrap:balance}',
  // A graph under a hairline, its start marked in the color of what is right.
  'figure{position:relative;margin:44px 0;padding:18px 0 0;border-top:1px solid var(--line)}',
  'figure::before{content:"";position:absolute;top:-2px;left:0;width:44px;border-top:3px solid var(--yes)}',
  'figcaption strong{display:block;font-size:20px;line-height:1.3;letter-spacing:-.01em;text-wrap:balance}',
  '.sub{display:block;max-width:36rem;margin-top:6px;font-size:15px;text-wrap:pretty;color:var(--soft)}',
  'figure i{display:block;border:1px solid var(--edge);border-radius:3px;background:var(--none);forced-color-adjust:none}figure i,mark{print-color-adjust:exact;-webkit-print-color-adjust:exact}',
  'figure .yes{border-color:var(--yes);background:var(--yes)}figure .ring{border:2px solid var(--yes);background:0 0}',
  `figure .no{background:${stroke(45)},${stroke(-45)},var(--none)}`,
  '.strip{display:grid;grid-template-columns:repeat(var(--n),1fr);gap:4px}.strip i{aspect-ratio:1}',
  '.sets,.papers{display:grid;gap:32px 40px;margin-top:24px}',
  '.list .set{margin:0 0 12px;font-size:15px;font-weight:600;color:var(--ink)}',
  '.line+.line{margin-top:16px}',
  '.list .line p,.list .count{display:flex;justify-content:space-between;gap:0 12px;align-items:baseline;max-width:none;margin:0 0 6px;font-size:14px;line-height:1.4;color:var(--soft)}',
  // With large text a round's name takes a line of its own.
  '.list .line p{flex-wrap:wrap}.line p>:first-child{flex:1 1 7em}.line p>:last-child,.count>*{white-space:nowrap}.line p>:last-child{font-size:15px;font-variant-numeric:tabular-nums}.line b{color:var(--ink)}',
  // The signs stand two and two on a phone.
  '.signs{display:grid;grid:auto auto/auto-flow;gap:6px 24px;justify-content:start;margin:22px 0 0;padding:0;list-style:none;font-size:14px;line-height:1.4;color:var(--soft)}',
  '.signs li{display:flex;gap:8px;margin:0;text-wrap:pretty}.signs i{flex:none;width:14px;height:14px;margin-top:3px}',
  '.list .note{margin:14px 0 0;font-size:14px;line-height:1.5;color:var(--soft)}',
  'figure details{margin-top:16px;border-color:var(--line)}summary{font-weight:400;font-size:14px;color:var(--soft)}summary>span{min-height:44px}',
  'table{width:100%;overflow-wrap:normal;border-collapse:collapse;font-size:14px;line-height:1.35;font-variant-numeric:tabular-nums}',
  'th,td{padding:8px 0 8px 10px;border-top:1px solid var(--line);font-weight:400;text-align:right;vertical-align:bottom}',
  'thead th{border:0;font-size:13px;color:var(--soft)}tbody th,thead tr:first-child>:first-child{padding-left:0;text-align:left}',
  '.part{padding-top:20px;border:0;font-weight:600;color:var(--ink)}tbody th{color:var(--text)}figure details tbody th{white-space:nowrap}',
  // The front page's words then and now, as on two sheets of paper.
  '.papers{gap:16px}.paper{padding:16px 18px 18px;border-radius:14px;background:var(--paper)}',
  '.list .count{flex-wrap:wrap;margin:0 0 12px;padding:0 0 12px;border-bottom:1px solid var(--line)}.count b{font-size:26px;line-height:1.1;letter-spacing:-.02em;color:var(--ink)}',
  'blockquote{margin:0}.list blockquote p{margin:0 0 10px;font-size:15px;line-height:1.5}.list .paper:first-child blockquote p{margin:0 0 2px}',
  'mark{background:var(--pen);color:var(--ink);box-decoration-break:clone;-webkit-box-decoration-break:clone}@media(forced-colors:active){mark{background:Mark;color:MarkText}}.list .more{margin:0;color:var(--soft)}',
  '.list .said{margin:12px 0 0;padding-top:12px;border-top:1px solid var(--line);font-size:17px;line-height:1.4;color:var(--ink)}.said .who{display:block;margin-bottom:2px;font-size:14px;color:var(--soft)}',
  // The questions: a table whose cells are squares, each with its word for a reader that sees none.
  '.kinds{--s:clamp(20px,6.5vw,26px)}.kinds table{margin-top:16px}.kinds tbody tr+tr>*{vertical-align:middle}.kinds tbody th{font-size:15px;overflow-wrap:anywhere}.kinds .part>*{padding-top:24px;border:0;font-size:15px;font-weight:600;color:var(--ink)}.kinds td{width:calc(var(--s) + 10px);padding:7px 0 7px 10px}.kinds td i{width:var(--s);height:var(--s);margin-left:auto}',
  // A column's name stands over the middle of its squares; "Before", which is wider, ends with its own.
  '.kinds thead th{padding:0 0 6px 10px;font-size:12px;line-height:1.2;text-align:center}.kinds table span:not(.vh){display:flex;justify-content:center;width:var(--s);margin-left:auto}.kinds table [rowspan] span:not(.vh){justify-content:end}',
  '.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}',
  // One finding in words, set large.
  '.list .large{max-width:none;margin:28px 0;padding-left:18px;border-left:3px solid var(--yes);font-size:clamp(21px,5.8vw,27px);line-height:1.3;letter-spacing:-.012em;color:var(--ink)}',
  '.tips{padding-left:22px}.tips li{margin:0 0 8px}',
  'main>.rows{margin-top:56px}.rows li,footer{border-color:var(--line)}.list+footer a{color:var(--soft)}',
  `${WIDE}{.signs{display:flex;flex-wrap:wrap}.sets,.papers{grid-template-columns:1fr 1fr}.kinds td{width:48px}}`,
  '@media(hover:hover){.rows a:hover,summary>span:hover{background:var(--paper)}.list+footer a:hover{color:var(--ink)}}',
  '.rows a:focus-visible,summary:focus-visible>span{outline-color:var(--ink)}',
  // On paper a graph stays with its title.
  '@media print{figure,.paper,tr{break-inside:avoid}h2,figcaption{break-after:avoid}}',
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
