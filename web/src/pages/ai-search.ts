/**
 * /ai-search/, the report on how the site was made readable for chatbots (its words:
 * copy-ai-search.ts; its numbers: ai-search-data.ts), in the frame of the lists (render.ts): what
 * was asked, what each update did, what worked for one school, what still does not work, and what
 * others can do on their own sites. It is reached from /about/ and the sitemap. It loads no script.
 *
 * Its graphs are plain HTML. The first is a bar for each time the questions were asked, with its
 * count at the end, and under it, folded, every answer as a square. A square's fate is told by its
 * shape as well as by its color: filled is right and from our site, a ring is right but not from
 * finding us, a cross is wrong, a plain gray one is no right answer. Bars and squares are hidden from
 * a reader that sees none, and words stand beside each of them. On paper they keep their colors,
 * which a browser leaves out otherwise, and the page turns light.
 *
 * It is dark alone, as its siblings are. Teal, the one loud color, is an answer that is right and
 * from our site. The red of a wrong one is apart from it for every kind of color sight, and is none
 * of the map's own colors: blue and amber there mean closed and delayed.
 */
import { aiSearchCopy, aiSearchFormat } from '../copy-ai-search.ts';
import type { Part, Step } from '../copy-ai-search.ts';
import { aboutCopy } from '../copy-about.ts';
import { pagesCopy } from '../copy-pages.ts';
import {
  countOf,
  HALF,
  isFalse,
  isRight,
  MADE_UP,
  ofKind,
  QUESTION_KINDS,
  rightOf,
  ROUNDS,
  triesOf,
} from './ai-search-data.ts';
import type { Mark, QuestionKind, Round, Try } from './ai-search-data.ts';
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

/** What each shape means. */
const legend = (signs: readonly (readonly [Shape, string])[]): string =>
  `<ul class="signs" role="list">${signs
    .map(([shape, text]) => `<li>${square(shape)}${escapeHtml(text)}</li>`)
    .join('')}</ul>`;

/** The four signs of the squares; `ring` says how an answer was right that is not from our site. */
const { signs: SAID } = aiSearchCopy;
const signsWith = (ring: string): string =>
  legend([
    ['yes', SAID.ours],
    ['ring', ring],
    ['no', SAID.false],
    ['none', SAID.nothing],
  ]);

/** A graph under its title, which says what it found. */
const figure = (name: string, title: string, lead: string, inner: string): string =>
  `<figure class="${name}"><figcaption><strong>${escapeHtml(title)}</strong> ${span('sub', lead)}</figcaption>${inner}</figure>`;

/** The order of a line's squares: what was right and ours first, what was no answer last. */
const SHAPES: readonly Shape[] = ['yes', 'ring', 'no', 'none'];

/** Twelve answers as squares, and the same in words. */
function strip(marks: readonly Mark[]): string {
  const shapes = marks.map(shapeOf);
  return `<div class="strip" aria-hidden="true">${SHAPES.flatMap((shape) =>
    shapes.filter((each) => each === shape),
  )
    .map(square)
    .join('')}</div>${span('vh', aiSearchFormat.tally(marks))}`;
}

/** Every answer of every try, one table row a try: with our address in the question, and without it. */
function allAnswers(rounds: readonly Round[]): string {
  const { round, answers, right, withName, withoutName } = aiSearchCopy;
  const part = (name: string, of: (each: Try) => readonly Mark[]): string =>
    `<tbody><tr class="part"><th scope="rowgroup" colspan="3">${escapeHtml(name)}</th></tr>${rounds
      .flatMap((each) =>
        each.tries.map((one, at) => {
          const name = `${aiSearchFormat.roundShort(each)}${aiSearchFormat.tryName(each, at)}`;
          return `<tr><th scope="row">${escapeHtml(name)}</th><td>${strip(of(one))}</td><td>${String(rightOf(of(one)))}</td></tr>`;
        }),
      )
      .join('')}</tbody>`;
  return [
    `<details><summary><span><span>${escapeHtml(aiSearchCopy.showAll)}</span></span></summary>`,
    `<table><thead><tr><th scope="col">${escapeHtml(round)}</th><th scope="col">${escapeHtml(answers)}</th><th scope="col">${escapeHtml(right)}</th></tr></thead>`,
    part(withName, ({ named }) => named),
    part(withoutName, ({ unnamed }) => unnamed),
    `</table>${signsWith(SAID.other)}${words([aiSearchFormat.told(rounds)])}</details>`,
  ].join('');
}

/** Right answers with our address in the question, a bar for each time they were asked. */
function roundsGraph(rounds: readonly Round[]): string {
  /** One bar on the one scale of them all: what is ours, then what is from another website. */
  const bar = (round: Round, { named }: Try, at: number): string => {
    const [ours, other] = [countOf(named, 'ours'), rightOf(named) - countOf(named, 'ours')];
    const piece = (shape: Shape, count: number): string =>
      count === 0 ? '' : `<i class="${shape}" style="--n:${String(count)}"></i>`;
    const name = at === 0 ? aiSearchFormat.roundName(round) : aiSearchFormat.roundShort(round);
    return `<li>${span('who', `${name}${aiSearchFormat.tryName(round, at)}`)}<span class="track" aria-hidden="true">${piece('yes', ours)}${piece('ring', other)}<b>${String(ours + other)}</b></span>${span('vh', aiSearchFormat.barSaid(named))}</li>`;
  };
  const isElsewhere = triesOf(rounds).some(({ named }) => rightOf(named) > countOf(named, 'ours'));
  return figure(
    'rounds',
    aiSearchFormat.roundsTitle(rounds),
    aiSearchFormat.roundsLead,
    [
      `<ol class="bars" role="list" style="--all:${String(HALF)}">${rounds
        .flatMap((round) => round.tries.map((each, at) => bar(round, each, at)))
        .join('')}</ol>`,
      isElsewhere
        ? legend([
            ['yes', SAID.ours],
            ['ring', SAID.elsewhere],
          ])
        : '',
      allAnswers(rounds),
    ].join(''),
  );
}

/** What the chatbot said, under what it had read. */
const quoted = ({ asked, quote }: { asked: string; quote: string }): string =>
  `<p class="said">${span('who', asked)} ${escapeHtml(quote)}</p>`;

/** A quote of the front page as a reader without scripts gets it. */
const paper = (inner: string, after = ''): string =>
  `<div class="paper"><blockquote data-nosnippet>${inner}</blockquote>${after}</div>`;

/** All of the front page's words on the first day, and what the chatbot said then. */
function frontBefore(): string {
  const { title, lead } = aiSearchFormat.front.before;
  const { frontBefore: all, said } = aiSearchCopy;
  return figure('before', title, lead, paper(words(all), quoted(said.before)));
}

/** The start of its words as the newest round read them, and the sentence with the link. */
function frontNow(): string {
  const { title, lead } = aiSearchFormat.front.now;
  const { heading, answer, link, rest } = aiSearchFormat.frontNow();
  // The address in it stays in one piece at a line's end.
  const marked = escapeHtml(link).replace(/https:\S+/u, '<span>$&</span>');
  return figure(
    'now',
    title,
    lead,
    paper(
      [
        `<p><b>${escapeHtml(heading)}</b></p>`,
        `<p>${escapeHtml(answer)}</p>`,
        `<p><mark>${marked}</mark></p>`,
        `<p class="more">${escapeHtml(rest)}</p>`,
      ].join(''),
    ),
  );
}

/** The link's own page as it looks, small, for a school with a made-up name, and what came of it. */
function linkCard(): string {
  const { asked, answer, caution } = aiSearchFormat.card();
  return figure(
    'link',
    aiSearchCopy.card.title,
    aiSearchCopy.card.lead,
    `<div class="card" data-nosnippet><p class="url">${escapeHtml(MADE_UP.address)}<b>${escapeHtml(MADE_UP.typed)}</b></p><p class="asked">${escapeHtml(asked)}</p><p><b>${escapeHtml(answer)}</b></p><p>${escapeHtml(caution)}</p></div>${quoted(aiSearchCopy.said.link)}`,
  );
}

/**
 * The questions that name the site, one row each: which answers held and which came and went. Those
 * of one kind stand together under their count, the ones most often right first.
 */
function kindsGraph(rounds: readonly Round[]): string {
  const { kinds, questions } = aiSearchCopy;
  const tries = triesOf(rounds);
  const over = (name: string): string => `<span>${escapeHtml(name)}</span>`;
  const part = (kind: QuestionKind): string => {
    const rows = questions
      .map((question, at) => ({
        question,
        marks: tries.map(({ named }) => named[at] ?? 'nothing'),
      }))
      .filter((_, at) => QUESTION_KINDS[at] === kind)
      .sort((a, b) => rightOf(b.marks) - rightOf(a.marks));
    return `<tbody><tr class="part"><th scope="rowgroup">${escapeHtml(aiSearchFormat.kindOf(kind, rows.length))}</th>${tries
      .map((each) => `<td>${over(String(rightOf(ofKind(each, kind))))}</td>`)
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
    aiSearchFormat.kindsLead(rounds),
    [
      `<table><thead><tr><th scope="col" rowspan="2">${span('vh', aiSearchCopy.question)}</th><th scope="col" rowspan="2">${over(aiSearchCopy.before)}</th><th class="after" scope="colgroup" colspan="${String(tries.length - 1)}">${escapeHtml(aiSearchCopy.after)}</th></tr><tr>${rounds
        .slice(1)
        .flatMap((round) =>
          round.tries.map((_, at) => {
            const again = aiSearchFormat.tryName(round, at);
            return `<th scope="col">${over(String(round.update))}${again === '' ? '' : span('vh', again)}</th>`;
          }),
        )
        .join('')}</tr></thead>`,
      part('site'),
      part('school'),
      '</table>',
      signsWith(SAID.elsewhere),
    ].join(''),
  );
}

/** What was tried, one after the other, each with its number and what it did. */
const steps = (all: readonly Step[]): string =>
  `<ol class="steps" role="list">${all
    .map(
      ({ update, heading, went, lines }) =>
        `<li><p class="nth">${escapeHtml(aiSearchFormat.roundShort({ update }))}</p><h3>${escapeHtml(heading)}</h3><p class="went">${escapeHtml(went)}</p>${words(lines)}</li>`,
    )
    .join('')}</ol>`;

/** Everything in <main>. */
function body(rounds: readonly Round[]): string {
  const { headline, turn } = aiSearchCopy;
  const partOf = (part: Part): string => {
    switch (part.kind) {
      case 'text':
        return words([part.text]);
      case 'large':
        return `<p class="large">${escapeHtml(part.text)}</p>`;
      case 'went':
        return `<p class="went">${escapeHtml(part.text)}</p>`;
      case 'steps':
        return steps(part.steps);
      case 'list':
        return `<ul class="points">${part.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`;
      case 'notes':
        return `<div class="notes">${words(part.lines)}</div>`;
      case 'before':
        return frontBefore();
      case 'now':
        return frontNow();
      case 'card':
        return linkCard();
      case 'kinds':
        return kindsGraph(rounds);
    }
  };
  return [
    `<p class="by">${escapeHtml(aiSearchFormat.byline(rounds))}</p>`,
    `<h1>${escapeHtml(headline)} ${span('turn', turn)}</h1>`,
    `<div class="lead">${words(aiSearchFormat.lead(rounds))}</div>`,
    roundsGraph(rounds),
    `<p class="small">${escapeHtml(aiSearchFormat.small(rounds))}</p>`,
    ...aiSearchFormat
      .chapters(rounds)
      .map(({ heading, parts }) => `<h2>${escapeHtml(heading)}</h2>${parts.map(partOf).join('')}`),
    rowList(
      [row(ABOUT_PATH, aboutCopy.heading, null, ''), row('/', pagesCopy.liveMap, null, '')],
      true,
    ),
  ].join('');
}

/** One of the two strokes of a cross, which stands on the square of no answer. */
const stroke = (angle: number): string =>
  `linear-gradient(${String(angle)}deg,#0000 40%,var(--no) 42% 58%,#0000 60%) 50%/66% 66% no-repeat`;

/** The page's own rules, over the shared sheet's: a report to read. */
const STYLE = [
  ':root{--ink:#fff;--text:#d9d9de;--soft:#a6a6ac;--line:#2a2a2c;--paper:#121214;--none:#2b2b30;--edge:#6d6d76;--yes:#27b39b;--no:#d8453e;--pen:#27b39b55;--track:#27b39b24}',
  '.list h1{margin:0;font-size:clamp(32px,8.6vw,48px);line-height:1.08;letter-spacing:-.028em}',
  '.turn{display:block;color:var(--soft)}',
  '.list p,.points{max-width:36rem;margin:0 0 18px;font-size:17px;line-height:1.6;text-wrap:pretty;color:var(--text)}',
  '.list .by{margin:4px 0 14px;font-size:14px;color:var(--soft)}',
  '.list .lead{margin:26px 0 24px}.list .lead p{font-size:clamp(18px,4.9vw,21px);line-height:1.5;color:var(--ink)}',
  '.rounds{margin-bottom:24px}.list .small{max-width:none;margin:0;padding:14px 16px;border-radius:14px;background:var(--paper);font-size:15px;line-height:1.5}',
  '.list h2{margin:72px 0 14px;font-size:clamp(23px,6.2vw,29px);line-height:1.2;letter-spacing:-.018em;text-wrap:balance}',
  // A graph under a hairline, its start marked in the color of what is right.
  'figure{position:relative;margin:44px 0;padding:18px 0 0;border-top:1px solid var(--line)}',
  'figure::before{content:"";position:absolute;top:-2px;left:0;width:44px;border-top:3px solid var(--yes)}',
  'figcaption strong{display:block;font-size:20px;line-height:1.3;letter-spacing:-.01em;text-wrap:balance}',
  '.sub{display:block;max-width:36rem;margin-top:6px;font-size:15px;text-wrap:pretty;color:var(--soft)}',
  'figure i{display:block;border:1px solid var(--edge);border-radius:3px;background:var(--none);forced-color-adjust:none}figure i,mark,.track{print-color-adjust:exact;-webkit-print-color-adjust:exact}',
  'figure .yes{border-color:var(--yes);background:var(--yes)}figure .ring{border:2px solid var(--yes);background:0 0}',
  `figure .no{background:${stroke(45)},${stroke(-45)},var(--none)}`,
  // The bars: a faint track as long as all twelve, and the count right after the bar's end.
  '.bars{--room:2em;margin:20px 0 0;padding:0;list-style:none}.bars li{display:grid;gap:4px 20px;margin:0}.bars li+li{margin-top:14px}',
  '.who{font-size:15px;line-height:1.35;color:var(--text)}',
  '.track{display:flex;align-items:center;gap:2px;height:22px;background:linear-gradient(var(--track) 0 0) no-repeat 0/calc(100% - var(--room))}.track i{width:calc(var(--n)/var(--all)*(100% - var(--room)));height:22px;border-radius:0}.track i:last-of-type{border-radius:0 4px 4px 0}',
  '.track b{margin-left:8px;padding-top:1px;font-size:17px;line-height:21px;color:var(--ink)}',
  // The signs stand two and two on a phone.
  '.signs{display:flex;flex-wrap:wrap;gap:6px 22px;margin:20px 0 0;padding:0;list-style:none;font-size:14px;line-height:1.4;color:var(--soft)}',
  '.signs li{display:flex;gap:8px;margin:0}.signs i{flex:none;width:14px;height:14px;margin-top:3px}',
  'figure details{margin-top:18px}summary{font-weight:400;font-size:15px;color:var(--text)}summary>span{min-height:44px}',
  '.strip{display:grid;grid-template-columns:repeat(12,1fr);gap:2px;max-width:21rem;margin-left:auto}.strip i{aspect-ratio:1;border-radius:2px}',
  'table{width:100%;overflow-wrap:normal;border-collapse:collapse;font-size:14px;line-height:1.35;font-variant-numeric:tabular-nums}',
  'th,td{padding:8px 0 8px 12px;border-top:1px solid var(--line);font-weight:400;text-align:right;vertical-align:middle}',
  'thead th{border:0;font-size:13px;color:var(--soft)}tr>:first-child{padding-left:0;text-align:left}tbody th{color:var(--text)}',
  '.part>*{padding-top:22px;border:0;font-size:15px;font-weight:600;color:var(--ink)}',
  'details td:nth-child(2){width:62%}details td:last-child{width:2.4em;font-size:15px;color:var(--ink)}.list details p{margin:14px 0 0;font-size:15px}',
  // What was tried: its number over its name, what it did under it.
  '.steps{margin:26px 0 0;padding:0;list-style:none}.steps li{margin:0;padding:20px 0 6px;border-top:1px solid var(--line)}',
  '.list .nth{margin:0;font-size:14px;color:var(--soft)}.list h3{margin:2px 0 4px;font-size:20px;line-height:1.3;letter-spacing:-.01em;text-wrap:balance}',
  '.list .went{margin:0 0 8px;font-size:15px;font-weight:600;text-wrap:balance;color:var(--ink)}.steps p:last-child{margin-bottom:14px}',
  // The front page's words then and now, as on a sheet of paper.
  '.paper{margin-top:20px;padding:16px 18px 18px;border-radius:14px;background:var(--paper)}',
  'blockquote{margin:0}.list blockquote p{max-width:none;margin:0 0 10px;font-size:15px;line-height:1.5}.list .before blockquote p{margin:0 0 2px}',
  'mark span{white-space:nowrap;font-size:min(1em,4.3vw)}mark{background:var(--pen);color:var(--ink);box-decoration-break:clone;-webkit-box-decoration-break:clone}@media(forced-colors:active){mark{background:Mark;color:MarkText}}.list .more{margin:0;color:var(--soft)}',
  '.list .said{max-width:none;margin:14px 0 0;padding-top:12px;border-top:1px solid var(--line);font-size:17px;line-height:1.4;color:var(--ink)}.said .who{display:block;margin-bottom:2px;font-size:14px;color:var(--soft)}.list .card+.said{margin-top:18px;padding:0;border:0}',
  // The link's own page is a plain white one.
  '.card{margin-top:20px;padding:0 0 6px;border-radius:14px;overflow:hidden;background:#fff}.list .card p{max-width:none;margin:0;padding:0 18px 12px;font-size:15px;line-height:1.5;color:#000}',
  '.list .card .url{margin-bottom:14px;padding:10px 18px;background:#e9e9ec;font-size:clamp(12px,3.6vw,14px);color:#55555c}.card .url b{font-weight:600;color:#000}.list .card .asked{font-size:20px;font-weight:700;line-height:1.3}',
  // One finding in words, set large.
  '.list .large{max-width:none;margin:32px 0;padding-left:18px;border-left:3px solid var(--yes);font-size:clamp(21px,5.8vw,27px);text-wrap:balance;line-height:1.3;letter-spacing:-.012em;color:var(--ink)}',
  // The questions: a table whose cells are squares, each with its word for a reader that sees none.
  '.kinds{--s:clamp(15px,4.8vw,24px)}.kinds table{margin-top:16px}.kinds tbody th{font-size:15px;overflow-wrap:anywhere}.kinds td{width:calc(var(--s) + 6px);padding:7px 0 7px 6px}.kinds .part td{padding-top:22px}.kinds .part th{text-wrap:balance}.kinds td i{width:var(--s);height:var(--s);margin-left:auto}',
  // A column's name stands over the middle of its squares; "Before", which is wider, ends with its own.
  '.kinds thead th{padding:0 0 6px 6px;font-size:12px;line-height:1.2;text-align:center}.kinds table span:not(.vh){display:flex;justify-content:center;width:var(--s);margin-left:auto}.kinds table [rowspan] span:not(.vh){justify-content:end}',
  '.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}',
  '.notes p{margin-bottom:12px;font-size:16px}',
  '.points{padding-left:20px}.points li{margin:0 0 10px;padding-left:2px}',
  'main>.rows{margin-top:56px}',
  '@media(min-width:42em){.bars li{grid-template-columns:21em 1fr;align-items:center}.kinds td{width:44px}}',
  // On paper the page is light, and a graph stays with its title.
  '@media print{:root{color-scheme:light;--ink:#000;--text:#222;--soft:#555;--line:#ccc;--paper:#f3f3f5;--none:#eee;--edge:#888;--yes:#00907d;--no:#c22f29;--pen:#bfe6df;--track:#e6f3f1}body{background:#fff;color:#000}a,b{color:inherit}.card{border:1px solid #ccc}figure,.paper,.card,.small,tr,.steps li{break-inside:avoid}figure::before{top:0}.list h2{margin-top:44px}h2,h3,figcaption{break-after:avoid}}',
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
