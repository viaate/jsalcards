/**
 * /snow-day-chance/, the plain page for whoever asks how likely a snow day is tomorrow (its words:
 * copy-snow-day.ts), in the frame of the lists (render.ts): the answer for the next school day, the
 * states with the highest chances with a few districts of each, a box to find a school, and how the
 * chance is made. It loads no script: the box opens the live map with what was typed after the
 * address's # (index.html reads it), which no browser sends, so a ZIP code stays on the device as it
 * does on the map. With scripts off it opens the front page, whose words say how to find a school.
 *
 * It is apart from render.ts, which the school pages' live refresh bundles: that carries none of it.
 */
import { answerFormat, LOW_CHANCE } from '../copy-answer.ts';
import { snowDayCopy, snowDayFormat } from '../copy-snow-day.ts';
import { copy } from '../copy.ts';
import { legalLinksCopy } from '../copy-legal-links.ts';
import { pagesCopy } from '../copy-pages.ts';
import type { UnitChance } from './answer.ts';
import {
  AREA_BUTTON,
  escapeHtml,
  INDEX_ZONE,
  listName,
  page,
  pageLd,
  row,
  rowList,
  updatedLine,
} from './render.ts';
import { INDEX_PATH, SNOW_DAY_PATH } from './slug.ts';

/** What stands before the typed words in the map's address (index.html reads it). */
export const FIND_HASH = '#find=';

/** The states a day names with districts of their own; the others are a row each. */
const STATES_SHOWN = 10;
/** The districts and schools under each. */
const UNITS_SHOWN = 3;

/** A district's or a private school's chance, with its page. */
export interface UnitRow {
  readonly name: string;
  readonly path: string;
  /** A school's town; null for a district. */
  readonly town: string | null;
  readonly noSchool: number;
}

export interface StateRow {
  readonly name: string;
  readonly path: string;
  /** The highest first, only of those with nothing posted for the day yet. */
  readonly units: readonly UnitRow[];
}

export interface DayRows {
  readonly day: string;
  /** Every state with a chance over LOW_CHANCE, the highest first. */
  readonly states: readonly StateRow[];
}

export interface SnowDay {
  /** When the chances were made; null where the build has none it can use. */
  readonly at: Date | null;
  /** The day it is in the east at the build. */
  readonly today: string;
  /** The days with a chance, the last first: the page is for tomorrow. */
  readonly days: readonly DayRows[];
}

/** What build.ts knows of a unit. */
export interface UnitFacts {
  readonly name: string;
  readonly path: string;
  readonly town: string | null;
}

const LOW = LOW_CHANCE / 100;
/** Over LOW_CHANCE as shown, in whole percent. */
const isOver = ({ noSchool }: { readonly noSchool: number }): boolean =>
  Math.round(noSchool * 100) > LOW_CHANCE;

/** The chances by day and state. `decided` says whether a unit has something posted for the day. */
export function snowDays(
  chances: readonly UnitChance[],
  decided: (chance: UnitChance) => boolean,
  facts: (unit: UnitChance['unit']) => UnitFacts,
  state: (code: string) => { readonly name: string; readonly path: string },
): DayRows[] {
  const days = new Map<string, Map<string, UnitChance[]>>();
  for (const chance of chances) {
    const states = days.get(chance.day) ?? new Map<string, UnitChance[]>();
    days.set(chance.day, states);
    if (!isOver(chance)) continue;
    const inState = states.get(chance.state);
    if (inState === undefined) states.set(chance.state, [chance]);
    else inState.push(chance);
  }
  const most = ({ units }: StateRow): number => units[0]?.noSchool ?? 0;
  return [...days]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([day, states]) => ({
      day,
      states: [...states]
        .map(([code, units]): StateRow => ({
          ...state(code),
          units: units
            .filter((unit) => !decided(unit))
            // A district before a private school with the same chance: it is more schools.
            .sort(
              (a, b) =>
                b.noSchool - a.noSchool || Number('school' in a.unit) - Number('school' in b.unit),
            )
            .slice(0, UNITS_SHOWN)
            .map(({ unit, noSchool }) => ({ ...facts(unit), noSchool })),
        }))
        .sort((a, b) => most(b) - most(a) || (a.name < b.name ? -1 : 1)),
    }));
}

const percentMarkup = (text: string): string => `<i>${escapeHtml(text)}</i>`;

function dayMarkup({ day, states }: DayRows): string {
  if (states.length === 0) return '';
  const open = states.filter(({ units }) => units.length > 0);
  const shown = open.slice(0, STATES_SHOWN);
  const others = [
    ...open
      .slice(STATES_SHOWN)
      .map(({ path, name, units }) =>
        row(path, name, null, percentMarkup(snowDayFormat.upTo(units[0]?.noSchool ?? LOW))),
      ),
    ...states
      .filter(({ units }) => units.length === 0)
      .map(({ path, name }) => row(path, name, null, percentMarkup(snowDayCopy.posted))),
  ];
  return [
    `<h2>${escapeHtml(snowDayFormat.highest(day))}</h2>`,
    ...shown.map(({ name, path, units }) =>
      [
        `<h3>${escapeHtml(snowDayFormat.state(name, units[0]?.noSchool ?? LOW))}</h3>`,
        rowList(
          [
            ...units.map((unit) =>
              row(
                unit.path,
                unit.name,
                unit.town,
                percentMarkup(snowDayFormat.percent(unit.noSchool)),
              ),
            ),
            row(path, snowDayFormat.all(name), null, ''),
          ],
          true,
        ),
      ].join(''),
    ),
    others.length === 0
      ? ''
      : `${shown.length === 0 ? '' : `<h3>${escapeHtml(snowDayCopy.others)}</h3>`}${rowList(others, true)}`,
  ].join('');
}

/** The answer for each day with a chance, or why there is none and when the next one comes. */
function answerMarkup({ at, today, days }: SnowDay): string {
  if (at === null) return `<p class="answer">${escapeHtml(snowDayCopy.unknown)}</p>`;
  if (days.length === 0) {
    return `<p class="answer">${escapeHtml(answerFormat.none(today))}</p>`;
  }
  return days
    .map(({ day, states }, i) => {
      const top = states.find(({ units }) => units.length > 0);
      const unit = top?.units[0];
      const said = snowDayFormat.day(
        day,
        states.length,
        top === undefined || unit === undefined
          ? null
          : { noSchool: unit.noSchool, name: listName(unit.name), state: top.name },
      );
      return `<p${i === 0 ? ' class="answer"' : ''}>${escapeHtml(said)}</p>`;
    })
    .join('');
}

/** The box, in the looks of the map's own: it needs no script, and the map does the finding. */
const FIND_STYLE =
  '.find{display:flex;gap:8px;margin:12px 0}.find input{flex:1;min-width:0;min-height:44px;padding:0 16px;border:1px solid #444;border-radius:22px;background:#111;color:#fff;font:inherit}.find input::placeholder{color:#bbb}.find button{min-height:44px;padding:0 20px;border:0;border-radius:22px;background:#fff;color:#000;font:inherit;font-weight:600}';

function findBox(): string {
  const { placeholder } = copy.search;
  return `<form class="find" action="/" role="search" onsubmit="location='/${FIND_HASH}'+encodeURIComponent(this[0].value);return!1"><input type="search" maxlength="80" required autocomplete="off" enterkeyhint="search" aria-label="${escapeHtml(placeholder)}" placeholder="${escapeHtml(placeholder)}"><button>${escapeHtml(snowDayCopy.find.button)}</button></form>`;
}

/** The page. */
export function snowDayPage(input: SnowDay, css: string): string {
  const { find, how, when, limits } = snowDayCopy;
  const words = (lines: readonly string[]): string =>
    lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  const heading = (text: string): string => `<h2>${escapeHtml(text)}</h2>`;
  return page(
    {
      path: SNOW_DAY_PATH,
      title: snowDayCopy.title,
      description: snowDayCopy.description,
      crumbs: [],
      here: snowDayCopy.link,
      style: FIND_STYLE,
      // No day it changed on: what it says moves with every forecast, as on /schools/.
      jsonLd: pageLd('WebPage', SNOW_DAY_PATH, null, null),
      body: [
        `<h1>${escapeHtml(snowDayCopy.heading)}</h1>`,
        answerMarkup(input),
        input.at === null ? '' : updatedLine({ at: input.at, timeZone: INDEX_ZONE }),
        heading(find.heading),
        words([find.line]),
        findBox(),
        AREA_BUTTON,
        rowList([row(INDEX_PATH, pagesCopy.schoolsByState, null, '')], true),
        ...input.days.map(dayMarkup),
        heading(how.heading),
        words(how.lines),
        rowList([row('/?how', legalLinksCopy.how, null, '')], true),
        heading(when.heading),
        words(when.lines),
        heading(limits.heading),
        words(limits.lines),
      ].join(''),
    },
    css,
  );
}
