/**
 * /snow-day-chance/, the plain page for whoever asks how likely a snow day is tomorrow (its words:
 * copy-snow-day.ts), in the frame of the lists (render.ts): one big number, the highest chance on the
 * map with its place and its day; the box to find a school; each state's highest as a row with a bar;
 * and, folded, how the chance is made. Where no school has a chance, the day the chances come back
 * takes the number's place; where all are low, "5% or less" does.
 *
 * What it says of the whole map follows the front page's answer by the same code (data/answer.ts
 * chanceNow, answer.ts stateChances), so the two never disagree on which days have a chance, when
 * one is too old, or whether every state has one.
 *
 * It loads no script: the box opens the live map with what was typed after the address's #
 * (index.html reads it), which no browser sends, so a ZIP code stays on the device as it does on the
 * map. With scripts off it opens the front page, whose words say how to find a school.
 *
 * It is apart from render.ts, which the school pages' live refresh bundles: that carries none of it.
 */
import { LOW_CHANCE } from '../copy-answer.ts';
import type { AnswerChance } from '../copy-answer.ts';
import { snowDayCopy, snowDayFormat } from '../copy-snow-day.ts';
import type { DayNote, TopPlace } from '../copy-snow-day.ts';
import { copy } from '../copy.ts';
import { legalLinksCopy } from '../copy-legal-links.ts';
import { isSchoolDay } from '../data/school-calendar.ts';
import { nextDay } from '../data/map-day.ts';
import type { StateChances, UnitChance } from './answer.ts';
import {
  escapeHtml,
  INDEX_ZONE,
  listName,
  page,
  pageLd,
  row,
  rowList,
  updatedLine,
} from './render.ts';
import { SNOW_DAY_PATH } from './slug.ts';

/** What stands before the typed words in the map's address (index.html reads it). */
export const FIND_HASH = '#find=';

/** The states a day shows at once; the others unfold. */
const STATES_SHOWN = 6;

/** What build.ts knows of a unit. */
export interface UnitFacts {
  readonly name: string;
  readonly path: string;
  /** A school's town; null for a district. */
  readonly town: string | null;
}

export interface StateRow {
  readonly name: string;
  readonly path: string;
  /** Its highest chance over LOW_CHANCE with nothing posted for the day yet; null where all have. */
  readonly top: { readonly percent: number; readonly unit: UnitFacts } | null;
}

export interface DayRows {
  readonly day: string;
  /** Each state with a chance over LOW_CHANCE or with something posted, the highest first. */
  readonly states: readonly StateRow[];
  /** Whether something is posted for the day anywhere. */
  readonly posted: boolean;
  /** The states with no chance for the day in the file, by name. */
  readonly missing: readonly string[];
  /** Whether any state has no chance for the day, one with something posted too: its own could be higher. */
  readonly gaps: boolean;
  /** Whether the map has a state that is none of these. */
  readonly rest: boolean;
}

export interface SnowDay {
  /** When the chances were made, or the build where the calendar alone says there are none; null where nothing is known. */
  readonly at: Date | null;
  /** The day it is in the east at the build. */
  readonly today: string;
  /** The days with a chance, the last first: the page is for tomorrow. */
  readonly days: readonly DayRows[];
  /** Whether the build could read what is posted. */
  readonly closings: boolean;
}

/** What the page needs of the build. */
export interface SnowDayFacts {
  readonly chances: readonly UnitChance[];
  /** Each state's chances; null without a chances file a page may use. */
  readonly states: StateChances | null;
  /** Whether a unit has something posted for the day. */
  readonly decided: (chance: UnitChance) => boolean;
  /** The states with something posted for a day. */
  readonly postedIn: (day: string) => ReadonlySet<string>;
  readonly unit: (unit: UnitChance['unit']) => UnitFacts;
  readonly state: (code: string) => { readonly name: string; readonly path: string };
}

/** The days a chance is said for, the last first, each with its states. */
export function snowDays(facts: SnowDayFacts): DayRows[] {
  const { chances, states } = facts;
  return (states?.days ?? [])
    .flatMap((day, at): DayRows[] => {
      const all = (states?.states ?? []).map(
        ([code, percents]) => [code, percents[at] ?? null] as const,
      );
      // Not one state has a chance for it: the day is not known.
      if (all.every(([, percent]) => percent === null)) return [];
      const tops = new Map<string, UnitChance>();
      for (const chance of chances) {
        if (chance.day !== day || facts.decided(chance)) continue;
        const known = tops.get(chance.state);
        // A district before a private school with the same chance: it is more schools.
        if (
          known === undefined ||
          chance.noSchool > known.noSchool ||
          (chance.noSchool === known.noSchool &&
            'school' in known.unit &&
            'district' in chance.unit)
        )
          tops.set(chance.state, chance);
      }
      const posted = facts.postedIn(day);
      const rows = all
        .filter(([code, percent]) => (percent ?? 0) > LOW_CHANCE || posted.has(code))
        .map(([code]): StateRow => {
          const top = tops.get(code);
          const percent = Math.round((top?.noSchool ?? 0) * 100);
          return {
            ...facts.state(code),
            top:
              top === undefined || percent <= LOW_CHANCE
                ? null
                : { percent, unit: facts.unit(top.unit) },
          };
        })
        .sort(
          (a, b) => (b.top?.percent ?? 0) - (a.top?.percent ?? 0) || (a.name < b.name ? -1 : 1),
        );
      const named = new Set(rows.map(({ name }) => name));
      const missing = all
        .filter(([, percent]) => percent === null)
        .map(([code]) => facts.state(code).name)
        .filter((name) => !named.has(name))
        .sort();
      return [
        {
          day,
          states: rows,
          posted: posted.size > 0,
          missing,
          gaps: all.some(([, percent]) => percent === null),
          rest: rows.length + missing.length < all.length,
        },
      ];
    })
    .reverse();
}

/** All the page says, from the build's facts. `chance` is the front page's own (chanceNow). */
export function snowDayOf(
  facts: SnowDayFacts,
  chance: AnswerChance | null,
  made: Date | null,
  now: { readonly at: Date; readonly today: string; readonly closings: boolean },
): SnowDay {
  const days = snowDays(facts);
  const none = days.length === 0 && chance?.none === true;
  return {
    at: days.length > 0 ? made : none ? (made ?? now.at) : null,
    today: now.today,
    days,
    closings: now.closings,
  };
}

const topOf = ({ states }: DayRows): TopPlace | null => {
  const first = states[0];
  const top = first?.top ?? null;
  if (first === undefined || top === null) return null;
  const { percent, unit } = top;
  return { percent, name: listName(unit.name), town: unit.town, state: first.name };
};
const noteOf = ({ posted, states, missing, gaps }: DayRows): DayNote => ({
  posted,
  named: states.length + missing.length > 0,
  gaps,
});

/** A state's row: its name and its number, with a bar between that only repeats the number. */
function stateRow({ name, path, top }: StateRow): string {
  if (top === null) return row(path, name, null, `<i>${escapeHtml(snowDayCopy.posted)}</i>`);
  const { percent } = top;
  return `<li><a class="bar" style="--p:${String(percent)}%" href="${escapeHtml(path)}"><span>${escapeHtml(name)}<span>, </span></span><b>${escapeHtml(snowDayFormat.upTo(percent))}</b></a></li>`;
}

/** A part that unfolds with the browser's own details element: no script. Its words are in the page. */
function fold(title: string, inner: string): string {
  return `<details><summary><span><span>${escapeHtml(title)}</span></span></summary>${inner}</details>`;
}

const gray = (text: string): string => `<p class="fine">${escapeHtml(text)}</p>`;

function dayMarkup(day: DayRows): string {
  const { states, missing, rest } = day;
  if (states.length + missing.length === 0) return '';
  const rows = states.map(stateRow);
  // One state more than fits at once is shown, not folded alone.
  const shown = rows.length === STATES_SHOWN + 1 ? rows.length : STATES_SHOWN;
  const more = rows.slice(shown);
  return [
    states.length === 0 ? '' : `<h2>${escapeHtml(snowDayFormat.byState(day.day))}</h2>`,
    rows.length === 0 ? '' : rowList(rows.slice(0, shown), false),
    more.length === 0 ? '' : fold(snowDayFormat.more(more.length), rowList(more, false)),
    day.posted && states.some(({ top }) => top !== null) ? gray(snowDayCopy.leftOut) : '',
    missing.length > 0
      ? gray(snowDayFormat.missing(day.day, missing))
      : rest
        ? gray(snowDayFormat.others(day.day))
        : '',
  ].join('');
}

/** The big words and the sentence they start: a number, or the day the chances come. */
function answerMarkup({ at, today, days }: SnowDay): string {
  const [first, ...others] = days;
  if (at === null) return `<p class="answer">${escapeHtml(snowDayCopy.unknown)}</p>`;
  if (first === undefined) {
    const { said, shows } = snowDayFormat.back(today);
    const [before = '', after = ''] = said.split(shows);
    // The comma or the full stop after the day stays on its line.
    return `<p class="answer when">${escapeHtml(before)}<b>${escapeHtml(shows + after.slice(0, 1))}</b>${escapeHtml(after.slice(1))}</p>`;
  }
  const top = topOf(first);
  const big = top === null ? snowDayCopy.low : snowDayFormat.percent(top.percent);
  return [
    `<p class="answer${top === null ? ' low' : ''}"><b>${escapeHtml(big)}</b> ${escapeHtml(snowDayFormat.top(first.day, top, noteOf(first)))}</p>`,
    ...others.map(
      (day) =>
        `<p class="also">${escapeHtml(snowDayFormat.also(day.day, topOf(day), noteOf(day)))}</p>`,
    ),
    // Only today has a chance left, and tomorrow is a day off: when the next one comes.
    first.day === today && !isSchoolDay(nextDay(today)) ? gray(snowDayFormat.back(today).said) : '',
  ].join('');
}

/**
 * The page's own rules. Teal is the site's color of a chance (ui/share-card.ts CARD_TONES), and the
 * bar is a border, so it is there in a browser's own high-contrast colors too.
 */
const STYLE = [
  '.list h1{font-size:20px;line-height:1.3;margin:0}',
  '.answer{max-width:32ch;margin:20px 0 0;font-size:18px;font-weight:500;text-wrap:pretty}',
  '.answer b{display:block;margin:0 0 8px -.04em;color:#5fe3cc;font-size:clamp(48px,30vw,136px);line-height:.95;letter-spacing:-.04em;white-space:nowrap}',
  '.low b,.when b{margin:4px 0;font-size:clamp(18px,11vw,56px);line-height:1.15;letter-spacing:-.02em}',
  '.when b{color:#fff;white-space:normal}',
  '.answer~.at,.fine{margin:8px 0;text-wrap:balance}.also{margin:8px 0}',
  '.fine{font-size:14px;color:#bbb}.list h2{text-wrap:balance}',
  '.find{display:flex;margin:20px 0 8px;padding:4px;border:1px solid #6b6b6b;border-radius:28px;background:#111}',
  '.find:focus-within{border-color:#fff;outline:1px solid #fff}',
  '.find input{flex:1;min-width:0;min-height:46px;padding:0 8px 0 16px;border:0;background:0 0;color:#fff;font:inherit;outline:0;-webkit-appearance:none;appearance:none;text-overflow:ellipsis}',
  '.find input::placeholder{color:#bbb;opacity:1}',
  '.find button{min-height:46px;padding:0 20px;border:0;border-radius:23px;background:#fff;color:#000;font:inherit;font-weight:600}',
  '.find button:focus-visible{outline:2px solid #fff;outline-offset:2px}',
  '.near{margin:0}.near a{display:inline-flex;align-items:center;min-height:44px;color:#bbb;text-underline-offset:4px}',
  '.rows li{border:0}',
  '.rows a{min-height:44px}',
  '.rows .bar{display:grid;grid-template-columns:8.5em 1fr max-content}',
  '.bar b{color:#5fe3cc;text-align:right;font-variant-numeric:tabular-nums}',
  '.bar::after{content:"";grid-area:1/2;width:var(--p);border-top:12px solid #5fe3cc;border-radius:2px}',
  '.bar b{white-space:nowrap}.rows .bar span{grid-area:1/1}.bar b{grid-area:1/3}',
  '.go,.go li+li,details{border-top:1px solid #1f1f1f}',
  'summary{font-weight:400}details p{margin:0 0 12px;color:#bbb}',
  // A narrow phone, or large text: the bar goes under the name and the number.
  '@media(max-width:22em){.rows .bar{grid-template-columns:1fr auto;gap:4px 12px}.bar b{grid-area:1/2}.bar::after{grid-area:2/1/3/3;border-top-width:6px}}',
  // A phone at twice the text: the box over its button.
  '@media(max-width:16em){.find{flex-wrap:wrap}.find input,.find button{flex:1 0 100%}}',
].join('');

function findBox(): string {
  const { placeholder } = copy.search;
  return `<form class="find" action="/" role="search" onsubmit="location='/${FIND_HASH}'+encodeURIComponent(this[0].value);return!1"><input type="search" maxlength="80" required autocomplete="off" enterkeyhint="search" aria-label="${escapeHtml(placeholder)}" placeholder="${escapeHtml(placeholder)}"><button>${escapeHtml(snowDayCopy.button)}</button></form>`;
}

/** The days in the order they are said: tomorrow's first, but not over a high one of today. */
function byWeight(days: readonly DayRows[]): DayRows[] {
  const high = (day: DayRows): number => Number(topOf(day) !== null);
  return [...days].sort((a, b) => high(b) - high(a));
}

/** The page. */
export function snowDayPage(input: SnowDay, css: string): string {
  const { how, when, cannot } = snowDayCopy;
  const words = (lines: readonly string[]): string =>
    lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  const days = byWeight(input.days);
  return page(
    {
      path: SNOW_DAY_PATH,
      title: snowDayCopy.title,
      description: snowDayCopy.description,
      crumbs: [],
      here: snowDayCopy.link,
      style: STYLE,
      // No day it changed on: what it says moves with every forecast, as on /schools/.
      jsonLd: pageLd('WebPage', SNOW_DAY_PATH, null, null),
      body: [
        `<h1>${escapeHtml(snowDayCopy.heading)}</h1>`,
        answerMarkup({ ...input, days }),
        input.at === null ? '' : updatedLine({ at: input.at, timeZone: INDEX_ZONE }),
        findBox(),
        gray(snowDayCopy.find),
        `<p class="near"><a href="/?near">${escapeHtml(copy.map.locate)}</a></p>`,
        ...days.map(dayMarkup),
        days.length > 0 && !input.closings ? gray(snowDayCopy.noClosings) : '',
        gray(snowDayCopy.limits),
        // Where /about/ says how the chance is made.
        `<h2 id="how">${escapeHtml(snowDayCopy.about)}</h2>`,
        ...[how, when, cannot].map(({ heading, lines }) => fold(heading, words(lines))),
        rowList([row('/?how', legalLinksCopy.how, null, '')], true),
      ].join(''),
    },
    css,
  );
}
