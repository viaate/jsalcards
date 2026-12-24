/**
 * The school pages as HTML (tools/school-pages.ts): pure functions from what the build read to
 * each page's text. Every fact is in the markup, so a reader that runs no script reads the whole
 * page. Each page has its canonical address, a title and a description no other page shares, and
 * one block of schema.org JSON-LD (the page and its breadcrumb) that says only what it shows.
 *
 * There is no citation, credit, source or license wording on any page (the owner's ruling of
 * Nov 30): the request to credit the site is in /llms.txt alone (site-files.ts). The 404 page
 * (site-files.ts notFoundPage) has none either.
 */

import { copy } from '../copy.ts';
import { chanceFormat } from '../copy-chance.ts';
import { format } from '../copy-format.ts';
import { pagesCopy, pagesFormat } from '../copy-pages.ts';
import type { SchoolKind } from '../copy-pages.ts';
import type { StatusKey } from '../copy.ts';
import type { PastPart } from './history.ts';
import { byName } from './places.ts';
import type { PlaceEntry, PlaceLink } from './places.ts';
import type { Block, DayStatus } from './lines.ts';
import { INDEX_PATH } from './slug.ts';

/** The site's own address, which every canonical address starts with. */
export const SITE = 'https://snowlightmap.com';
const SITE_URL = `${SITE}/`;
const DOT = ' · ';
/** The script that puts the app's kept theme on (theme.ts themeScript), before the first paint. */
export const THEME_SCRIPT = '/pages/theme.js';

/** A school nearby, as its page lists it. */
export interface NearbyEntry {
  readonly name: string;
  readonly path: string;
  readonly town: string | null;
  readonly metres: number;
}

/** A school, as its page and the lists show it. */
export interface SchoolEntry {
  readonly index: number;
  readonly id: string;
  /** The name as the map shows it. */
  readonly name: string;
  readonly kind: SchoolKind;
  /** The USPS code, and the state's name. */
  readonly state: string;
  readonly stateName: string;
  readonly city: string | null;
  readonly street: string | null;
  readonly zip: string | null;
  readonly county: string | null;
  /** NCES grade codes, or null. */
  readonly grades: { readonly low: string; readonly high: string } | null;
  readonly enrollment: number | null;
  readonly district: DistrictRef | null;
  readonly path: string;
  readonly nearby: readonly NearbyEntry[];
  readonly status: Block | null;
  readonly chance: Block | null;
  /** Its district's past winters, or a private school's own (history.ts), or null for none. */
  readonly past: readonly PastPart[] | null;
  /** Its closed, delayed, remote and early-dismissal days this school year, or null for none. */
  readonly season: string | null;
  /** What tells the school apart from others of its name and place, when any do (titleParts). */
  readonly extra: readonly string[];
  /** The page of this same school that search engines are to show, when it is another. */
  readonly same?: string;
}

/** A district, as a school's page links it. */
export interface DistrictRef {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  /** How many schools the directory gives it. */
  readonly schools: number;
  /** The page of this same school that search engines are to show, when it is another. */
  readonly same?: string;
}

export interface DistrictEntry extends DistrictRef {
  readonly index: number;
  readonly state: string;
  readonly stateName: string;
  readonly members: readonly SchoolEntry[];
  /** Its schools' statuses together (lines.ts placeStatus). */
  readonly status: Block | null;
  /** How many of its schools had a status this school year, or null for none. */
  readonly season: string | null;
  readonly chance: Block | null;
  /** Its own past winters (history.ts), or null for none. */
  readonly past: readonly PastPart[] | null;
  readonly extra: readonly string[];
}

export interface StateEntry {
  readonly code: string;
  readonly name: string;
  readonly path: string;
  readonly districts: readonly DistrictEntry[];
  /** Its private schools; the list's page exists only when there is one. */
  readonly privates: readonly SchoolEntry[];
  readonly privatePath: string;
  /** Its public schools outside a district, listed on the state's page. */
  readonly others: readonly SchoolEntry[];
  readonly schools: number;
  /** All its schools' statuses, and its districts' chances, together. */
  readonly status: Block | null;
  readonly chance: Block | null;
  readonly privateStatus: Block | null;
  readonly privateChance: Block | null;
  /** Its counties and towns with a page of their own (places.ts), by name. */
  readonly counties: readonly PlaceLink[];
  readonly towns: readonly PlaceLink[];
}

/** `&`, `<`, `>` and `"` as HTML writes them. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}

/** An instant as JSON-LD and the time element write it: "2026-11-30T17:55:50Z". */
export function isoOf(at: Date): string {
  return at.toISOString().replace(/\.000Z$/u, 'Z');
}

/**
 * When what a page says last changed, as far as its files tell (lines.ts Block.changed): the
 * newest of its blocks', or null for a page that shows none. A file read again with the same news
 * never moves it: "The date should reflect the date and time of the last significant update"
 * (https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).
 */
export function newestOf(blocks: readonly (Block | null)[]): Date | null {
  let newest: Date | null = null;
  for (const block of blocks) {
    const changed = block?.changed ?? block?.at ?? null;
    if (changed !== null && (newest === null || changed > newest)) newest = changed;
  }
  return newest;
}

/** "Los Angeles, CA", or the state's name without a town. */
export function placeOf(school: Pick<SchoolEntry, 'city' | 'state' | 'stateName'>): string {
  return school.city === null ? school.stateName : `${school.city}, ${school.state}`;
}

/** The name and what tells it apart: "Lincoln Elementary (Springfield SD 186, K–5)". */
function labelOf(name: string, extra: readonly string[]): string {
  return extra.length === 0 ? name : `${name} (${extra.join(', ')})`;
}

export function schoolTitle(school: SchoolEntry): string {
  return pagesFormat.schoolTitle(labelOf(school.name, school.extra), placeOf(school));
}

export function schoolDescription(school: SchoolEntry): string {
  return pagesFormat.schoolDescription(labelOf(school.name, school.extra), placeOf(school));
}

export function districtTitle(district: DistrictEntry): string {
  return pagesFormat.districtTitle(
    labelOf(district.name, district.extra),
    district.state,
    district.schools,
  );
}

export function districtDescription(district: DistrictEntry): string {
  return pagesFormat.districtDescription(
    labelOf(district.name, district.extra),
    district.stateName,
    district.schools,
  );
}

/**
 * What tells each school apart from others whose title would read the same, in order until it
 * does: its district's name, its grades, its street, then its NCES id. `parts(i)` gives school
 * i's candidates in that order; the result is how many of them each takes.
 */
export function tieBreaks(
  count: number,
  base: (i: number) => string,
  parts: (i: number) => readonly string[],
): number[] {
  const taken = new Array<number>(count).fill(0);
  const key = (i: number): string =>
    `${base(i)}\u0000${parts(i).slice(0, taken[i]).join('\u0000')}`;
  for (let round = 0; round < 8; round++) {
    const seen = new Map<string, number[]>();
    for (let i = 0; i < count; i++) {
      const k = key(i);
      const found = seen.get(k);
      if (found === undefined) seen.set(k, [i]);
      else found.push(i);
    }
    let moved = false;
    for (const group of seen.values()) {
      if (group.length < 2) continue;
      for (const i of group) {
        if ((taken[i] ?? 0) < parts(i).length) {
          taken[i] = (taken[i] ?? 0) + 1;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return taken;
}

/** The grades as the panel says them ("K–5"), or null for codes it does not know. */
export function gradesOf(grades: SchoolEntry['grades']): string | null {
  if (grades === null) return null;
  try {
    return format.grades(grades.low, grades.high);
  } catch {
    return null;
  }
}

// The page's frame -------------------------------------------------------------------------

interface Crumb {
  readonly name: string;
  readonly path: string;
}

interface Frame {
  readonly path: string;
  /** The canonical page, when it is another one of the same school (build.ts samePages). */
  readonly same?: string | undefined;
  readonly title: string;
  readonly description: string;
  readonly crumbs: readonly Crumb[];
  /** The page's own name, last in the breadcrumb. */
  readonly here: string;
  readonly jsonLd: unknown;
  readonly body: string;
  /** The live refresh (live.ts): its script's address and what <main> tells it, when built. */
  readonly live?: { readonly script: string; readonly attributes: string };
  /** Whether the page is one card, with nothing beside it (the list of states). */
  readonly one?: boolean;
  /**
   * Where a person is sent in the Snowlight app itself: the map with this school or district open.
   * A list (a state's, a county's, a town's, the states') has none: the map shows no such list, and
   * its search visitors read the one search engines read.
   */
  readonly app?: string;
  /** When the page was built, on the school's clock, for a tool that may hold an old copy. */
  readonly built?: { readonly at: Date; readonly timeZone: string };
}

/** The page's JSON-LD, one graph in one script element, with no "</" to end it early. */
function jsonLdScript(parts: readonly unknown[]): string {
  const data = JSON.stringify({ '@context': 'https://schema.org', '@graph': parts });
  return `<script type="application/ld+json">${data.replace(/</gu, '\\u003c')}</script>`;
}

const PUBLISHER = { '@type': 'Organization', name: copy.appName, url: SITE_URL } as const;

/**
 * The page's JSON-LD: a WebPage (a CollectionPage for a list) with its address, when what it says
 * last changed (dateModified, the same as its sitemap lastmod; none when it cannot tell), its
 * publisher, and what it is about (a school's page: the school). Nothing else: no status or
 * chance, and no license, citation or credit property.
 */
function pageLd(
  type: 'WebPage' | 'CollectionPage',
  path: string,
  modified: Date | null,
  about: Record<string, unknown> | null,
  same?: string,
): Record<string, unknown> {
  return {
    '@type': type,
    url: `${SITE}${same ?? path}`,
    ...(modified === null ? {} : { dateModified: isoOf(modified) }),
    publisher: PUBLISHER,
    ...(about === null ? {} : { about }),
  };
}

/**
 * The breadcrumb the page shows, as Google reads one: a BreadcrumbList, its last item (this page)
 * with no address (https://developers.google.com/search/docs/appearance/structured-data/breadcrumb).
 */
function crumbsLd(crumbs: readonly Crumb[], here: string): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [
      ...crumbs.map(({ name, path }) => ({ name, item: `${SITE}${path}` })),
      { name: here },
    ].map((item, i) => ({ '@type': 'ListItem', position: i + 1, ...item })),
  };
}

/** An attribute's value as HTML writes it: quoted only where it must be. */
function attribute(value: string): string {
  return /^[^\s"'=<>`&]+$/u.test(value) ? value : `"${escapeHtml(value)}"`;
}

function link(path: string, text: string): string {
  return `<a href=${attribute(path)}>${escapeHtml(text)}</a>`;
}

function timeOf(at: Date, timeZone: string): string {
  return `<time datetime=${isoOf(at)}>${escapeHtml(pagesFormat.moment(at, timeZone))}</time>`;
}

/** The user agents that stay on a page to read it: search engines' and AI tools' crawlers. */
export const CRAWLERS =
  '/bot|crawl|spider|slurp|google|bing|gpt|claude|anthropic|perplexity|duckduck|applebot|yandex|baidu|meta-external/i';

/**
 * A whole page. `css` is the shared style sheet's address.
 *
 * 141,000 of these are written, so the markup is the least that says the same: no tag HTML lets a
 * page leave out (html's, head's and body's, </p>, </li>, </dt>, </dd>), no quotes round a value
 * that needs none (compact.ts takes the last two off as the pages are written), and a class of one letter where an element alone does not say what it is (each is
 * listed in style.ts). <main> holds <div>s: the first is the app's card with the answer in it, and
 * each other one a part of the rest.
 */
function page(frame: Frame, css: string): string {
  const crumbs = [
    ...frame.crumbs.map((crumb) => `<li>${link(crumb.path, crumb.name)}`),
    `<li aria-current=page>${escapeHtml(frame.here)}`,
  ].join('');
  return [
    '<!doctype html><html lang=en><meta charset=utf-8>',
    // People go on into the map; search engines and AI tools, which name themselves, stay and read
    // the same school, status and chance here.
    frame.app === undefined
      ? ''
      : `<script>if(!${CRAWLERS}.test(navigator.userAgent))location.replace(${JSON.stringify(frame.app).replace(/</gu, '\\u003c')})</script>`,
    '<meta name=viewport content="width=device-width">',
    `<title>${escapeHtml(frame.title)}</title>`,
    `<meta name=description content="${escapeHtml(frame.description)}">`,
    `<link rel="canonical" href="${escapeHtml(`${SITE}${frame.same ?? frame.path}`)}">`,
    '<link rel=icon href=/favicon-32.v2.png>',
    `<script src=${THEME_SCRIPT}></script>`,
    `<link rel=stylesheet href=${attribute(css)}>`,
    frame.live === undefined ? '' : `<script src=${attribute(frame.live.script)} defer></script>`,
    jsonLdScript(
      frame.crumbs.length === 0
        ? [frame.jsonLd]
        : [frame.jsonLd, crumbsLd(frame.crumbs, frame.here)],
    ),
    `<header>${link('/', copy.appName)}<nav aria-label=${attribute(pagesCopy.breadcrumb)}><ol>${crumbs}</ol></nav></header>`,
    `<main${frame.one === true ? ' class=o' : ''}${frame.live?.attributes ?? ''}>${frame.body}</main>`,
    '<footer>',
    frame.built === undefined
      ? ''
      : `<p>${escapeHtml(pagesFormat.builtLead())} ${timeOf(frame.built.at, frame.built.timeZone)}<p>${escapeHtml(pagesFormat.builtNote())}`,
    `<p>${[
      link(INDEX_PATH, pagesCopy.schoolsByState),
      link('/', pagesCopy.liveMap),
      link('/?privacy', pagesCopy.privacy),
      link('/?terms', pagesCopy.terms),
    ].join(DOT)}</footer>\n`,
  ].join('');
}

// The status and the chance ------------------------------------------------------------------
//
// Each line's words are whole and in order in the markup. A line with parts of its own type holds
// them in elements, and what stands between them (": ", " · ") as its bare text, which the sheet
// gives no size: read, found and copied, but not drawn.

/** Each status's class, which gives it its shape; a capital for a day after the one asked about. */
const STATUS_CLASS: Readonly<Record<StatusKey, string>> = {
  closed: 'c',
  delayed: 'd',
  remote: 'r',
  earlyDismissal: 'e',
};

function statusClass({ day, status }: DayStatus, shown: string | null = null): string {
  const letter = STATUS_CLASS[status];
  return shown !== null && day > shown ? letter.toUpperCase() : letter;
}

/** Words' parts at the first `separator`: what is before it, and the rest or ''. */
function cutAt(text: string, separator: string): [string, string] {
  const at = text.indexOf(separator);
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + separator.length)];
}

/**
 * An element of an answer, which the build writes as HTML (htmlOf) and the live refresh makes in
 * the page (live.ts): its tag, its class, a time's instant, and the text and elements in it.
 */
export interface Part {
  readonly tag: string;
  readonly letter?: string | undefined;
  readonly at?: string;
  readonly parts: readonly (Part | string)[];
}

function el(tag: string, parts: Part['parts'], letter?: string): Part {
  return { tag, parts, letter };
}

/** The tags HTML lets a page leave open. */
const OPEN = new Set(['p', 'li']);

function htmlOf(part: Part | string): string {
  if (typeof part === 'string') return escapeHtml(part);
  const { tag, letter, at, parts } = part;
  const start = `<${tag}${letter === undefined ? '' : ` class=${letter}`}${at === undefined ? '' : ` datetime=${at}`}>`;
  return `${start}${parts.map(htmlOf).join('')}${OPEN.has(tag) ? '' : `</${tag}>`}`;
}

/** `text` in `tag` after a separator, or nothing for no text. */
function after(separator: string, tag: string, text: string): (Part | string)[] {
  return text === '' ? [] : [separator, el(tag, [text])];
}

/**
 * The status a line tells, and its words without when it was posted or how many schools have it;
 * null for a line of none.
 */
function toldIn(block: Block, line: string): { row: DayStatus; said: string } | null {
  for (const row of block.rows ?? []) {
    const on = pagesFormat.statusOn(row.status, row.day);
    const said = row.detail === null ? on : `${on}${DOT}${row.detail}`;
    if (line === said || line.startsWith(`${said}${DOT}`) || line.startsWith(`${said}: `)) {
      return { row, said };
    }
  }
  return null;
}

/** A quiet line: "No closing, delay or remote day posted for Tue, Dec 1." */
function quietLine(line: string): Part {
  return el('p', [line], 'q');
}

/** "Closed Mon, Nov 30 · Winter storm · Posted ...": the headline, how long, then the rest. */
function statusLine(block: Block, line: string): Part | null {
  const told = toldIn(block, line);
  if (told === null) return null;
  const [head, detail] = cutAt(told.said, DOT);
  const rest = line.slice(told.said.length + DOT.length);
  return el(
    'p',
    [el('b', [head]), ...after(DOT, 'u', detail), ...after(DOT, 'i', rest)],
    statusClass(told.row, block.shown),
  );
}

/**
 * A place's statuses, "Closed Mon, Jan 11: 43 of 45 schools", each a row of its count. The one
 * status of all its schools is told as a school's is, in a headline.
 */
function countLines(block: Block): Part {
  const rows = block.lines.map((line) => {
    const told = toldIn(block, line);
    if (told === null) return { all: false, letter: undefined, said: [line] };
    const [words, count] = cutAt(line, ': ');
    const [head, detail] = cutAt(words, DOT);
    return {
      all: /^(\S+) of \1 /u.test(count),
      letter: statusClass(told.row),
      said: [el('b', [head]), ...after(DOT, 'u', held(detail)), ...after(': ', 'i', count)],
    };
  });
  const [only] = rows;
  if (rows.length === 1 && only?.all === true) return el('p', only.said, only.letter);
  return el(
    'ul',
    rows.map(({ letter, said }) => el('li', said, letter)),
  );
}

/**
 * "Chance of no school on Tue, Dec 1: 64% · Delayed start: 22%", or a place's "...: from 4% to
 * 64%, by district", with its number in <strong>; null for a line with no number.
 */
function chanceLine(line: string): Part | null {
  const [words, said] = cutAt(line, ': ');
  const found = /^(from )?([^ ]+)(?:(% to )([^ ]+))?(%)(?:( · |, )(.+))?$/u.exec(said);
  if (found === null) return null;
  const [, from = '', low = '', to = '', high = '', sign = '', separator = '', rest = ''] = found;
  const where = words.indexOf(' where ');
  const head = where < 0 ? words : words.slice(0, where);
  return el(
    'p',
    [
      el('b', [head]),
      ...after(' ', 'i', where < 0 ? '' : words.slice(where + 1)),
      `: ${from}`,
      // A place's ", by district" goes on beside the number; a school's delay has a line of its own.
      el('strong', [
        low,
        ...(to === '' ? [] : [el('u', [to]), high]),
        el('i', [sign]),
        ...(separator === ', ' ? [el('u', [separator], 'z'), el('u', [rest], 'y')] : []),
      ]),
      ...(separator === ', ' ? [] : after(separator, 'i', rest)),
    ],
    'n',
  );
}

/** One of a page's two answers: its latest status or its chance. */
export interface Answer {
  readonly title: string;
  readonly block: Block | null;
  /** The words pointing to the live map, where there is no block. */
  readonly missing: string;
  /** What this school year has had, which holds with a status or without one. */
  readonly season?: string | null;
  /** What a forecast is for (pagesFormat.forecastFor), only beside one. */
  readonly sentence?: string | null;
  /** Whether it is a place's: its statuses are counts of its schools. */
  readonly place?: boolean;
}

/** "Updated <time>", in the block's own zone, the time element carrying the file's instant. */
function updatedLine(block: Block): Part {
  const moment = pagesFormat.moment(block.at, block.timeZone);
  const time: Part = { tag: 'time', at: isoOf(block.at), parts: [moment] };
  return el('p', [pagesFormat.updatedLead(), ' ', time]);
}

/**
 * An answer's section: its lines, the chance's one plain reason and when it was updated, in a box
 * of its own; then the sentence on a forecast, which the sheet sets last on the card. The build
 * writes it, and the live refresh (live.ts) makes it again from a newer file: one function, so
 * one markup. `second` puts a status after the chance and the button (statusSecond).
 */
export function answerPart(answer: Answer, second = false): Part {
  const { title, block, missing, season = null, sentence = null, place = false } = answer;
  const said: Part[] = [];
  if (block === null) said.push(quietLine(missing));
  else {
    const counted = place && block.lines.some((line) => toldIn(block, line) !== null);
    if (counted) said.push(countLines(block));
    else
      for (const line of block.lines)
        said.push(statusLine(block, line) ?? chanceLine(line) ?? quietLine(line));
    if (typeof block.reason === 'string') said.push(el('p', [block.reason], 'w'));
    said.push(updatedLine(block));
  }
  if (season !== null) said.push(el('p', [season]));
  return el(
    'section',
    [el('h2', [title]), el('div', said), ...(sentence === null ? [] : [el('p', [sentence])])],
    second ? 's' : undefined,
  );
}

/** An answer's section as the build writes it. */
export function answerSection(answer: Answer, second = false): string {
  return htmlOf(answerPart(answer, second));
}

/**
 * Whether the chance leads and the status comes second. A status posted for the day being asked
 * about leads; with none for it, a chance that is a number does (a place's has no `forecast`, so
 * its line is read). With no number, the status leads whatever it says, but where there is none.
 */
export function statusSecond(status: Block | null, chance: Block | null): boolean {
  if (status?.rows?.some(({ day }) => day === status.shown) === true) return false;
  return status === null || chance?.lines.some((line) => chanceLine(line) !== null) === true;
}

/**
 * The two answers every page but the list of states has, with the button to the map between them:
 * under the one that leads, whichever it is (style.ts sets a second status after the button).
 */
function answerSections(status: Answer, chance: Answer, button: string): string {
  return `${answerSection(status, statusSecond(status.block, chance.block))}${button}${answerSection(chance)}`;
}

/** A place's two answers. */
function placeSections(
  status: Block | null,
  chance: Block | null,
  season: string | null = null,
  button = OPEN_MAP,
): string {
  return answerSections(
    {
      title: pagesCopy.latestStatus,
      block: status,
      missing: pagesCopy.statusMissing,
      season,
      place: true,
    },
    { title: pagesCopy.chance, block: chance, missing: pagesCopy.chanceMissing },
    button,
  );
}

/** The button to the live map, or another link as the app's pill. */
function pill(path: string, text: string): string {
  return `<p class=m>${link(path, text)}`;
}

/** The button of a page of many schools: the map has no view of a state, a county or a town. */
const OPEN_MAP = pill('/', pagesCopy.openMap);

/** A part of the page below its card (beside it on a wide screen), under a heading where it has one. */
function part(title: string | null, body: string, id?: string): string {
  return `<div${id === undefined ? '' : ` id=${id}`}>${title === null ? '' : `<h2>${escapeHtml(title)}</h2>`}${body}</div>`;
}

/** A count of the habit box's key ("Closed 6"), with the square of its color; a day of school's is hollow. */
function keyItem(label: string): string {
  const n = Number(/\d+$/u.exec(label)?.[0] ?? 0);
  const letter =
    label === chanceFormat.plain.build.keyClosed(n)
      ? 'c'
      : label === chanceFormat.plain.build.keyRemote(n)
        ? 'r'
        : null;
  return `<b${letter === null ? '' : ` class=${letter}`}>${escapeHtml(label)}</b>`;
}

/**
 * The past winters (history.ts), each part under its title as the school panel shows it: the
 * habit box's key, then its lead in strong type before its first sentence. Nothing where there
 * are none.
 */
function pastSection(past: readonly PastPart[] | null): string {
  if (past === null || past.length === 0) return '';
  const said = past.map((part) => {
    const key = part.key.length === 0 ? '' : `<p class=k>${part.key.map(keyItem).join(DOT)}`;
    const [first, ...rest] = part.lines.map(escapeHtml);
    const lead = part.lead === null ? null : `<b>${escapeHtml(part.lead)}</b>`;
    const opening = lead === null ? first : first === undefined ? lead : `${lead} ${first}`;
    const paragraphs = [opening, ...rest].filter((text): text is string => text !== undefined);
    return `<h3>${escapeHtml(part.title)}</h3>${key}${paragraphs.map((text) => `<p>${text}`).join('')}`;
  });
  return part(pagesCopy.pastWinters, said.join(''));
}

/** Small grey words in a list's row: what is under its name, or its count. */
function small(text: string): string {
  return `<i>${escapeHtml(text)}</i>`;
}

/**
 * A status's words in a row, which may break only after what parts them: "Tue, Dec 1 · 90 minutes
 * early: 3 of 3 schools" after its " · " and its ": ", "Tue, Dec 1, of 7 schools" after its day, and,
 * where it is very narrow, before the day; every other space is held.
 */
function held(said: string): string {
  return said.replace(/(?<!(?:[:·]|\d,)) (?!\w{3}, )/gu, '\u00a0');
}

/**
 * What is posted for a day, on a line of its own in a list's row, each status with its shape before
 * it: one status whole, or a day's several each before its count ("Mon, Jan 11, of 12 schools: 5
 * closed, 3 delayed").
 */
function statusOwnLine(status: Block, said: string): string {
  const row = toldIn(status, said)?.row;
  if (row !== undefined) return `<u class=${statusClass(row)}>${escapeHtml(held(said))}</u>`;
  const [head, counts] = cutAt(said, ': ');
  const rows = (status.rows ?? []).filter(({ day }) => said.startsWith(`${format.day(day)}, `));
  const parts = counts.split(', ').map((count, i) => {
    const of = rows[i];
    return of === undefined
      ? escapeHtml(count)
      : `<b class=${statusClass(of)}>${escapeHtml(held(count))}</b>`;
  });
  return `<u>${escapeHtml(held(head))}: ${parts.join(', ')}</u>`;
}

/** All of a status's days, each on a line of its own. */
function statusOwnLines(status: Block | null): string[] {
  return (status?.posted ?? []).map((said) => (status === null ? '' : statusOwnLine(status, said)));
}

/**
 * A school's or a district's statuses in its row: the first at the right, its word before its day
 * and what else it says, there or (`under`, a district's) on a line under the name, where a count of
 * schools has room; each other, and a day of several, on a line of its own.
 */
function statusCells(status: Block | null, under = false): string[] {
  if (status === null) return [];
  return (status.posted ?? []).map((said, i) => {
    const row = toldIn(status, said)?.row;
    if (i > 0 || row === undefined) return statusOwnLine(status, said);
    const [word] = cutAt(said, ` ${format.day(row.day)}`);
    const rest = held(said.slice(word.length + 1));
    const open = `<b class=${statusClass(row)}>${escapeHtml(word)}`;
    if (rest === '') return `${open}</b>`;
    return under ? `${open}</b> <u>${escapeHtml(rest)}</u>` : `${open} ${small(rest)}</b>`;
  });
}

/**
 * A district in a list: how many schools, what is posted, and its chance where it has one: at the
 * right with nothing posted, else on a line of its own.
 */
function districtItem(district: DistrictEntry, schools: string): string {
  const forecast = district.chance?.forecast;
  const cells = [small(schools), ...statusCells(district.status, true)];
  if (forecast !== undefined) {
    const said = pagesFormat.chanceIn(forecast.day, forecast.noSchool);
    const [chance, words] = cutAt(said, ' ');
    cells.push(
      cells.length > 1
        ? `<u>${escapeHtml(said)}</u>`
        : `<b>${escapeHtml(chance)} ${small(words)}</b>`,
    );
  }
  return listItem(district.same ?? district.path, district.name, cells);
}

/** Links to places, one after another, under a heading of their own; nothing for none. */
function placeLinks(title: string, places: readonly PlaceLink[], id?: string): string {
  if (places.length === 0) return '';
  const links = places.map(({ path, name }) => link(path, name)).join(DOT);
  return part(title, `<p class=l>${links}`, id);
}

/** A row of a list: its link, then its cells, each after a ` · `. */
function listItem(path: string, name: string, cells: readonly string[]): string {
  return `<li>${[link(path, name), ...cells].join(DOT)}`;
}

// Schools ----------------------------------------------------------------------------------

/** The schema.org type of a school by its grades: ElementarySchool, MiddleSchool, HighSchool. */
export function schoolType(grades: SchoolEntry['grades']): string {
  if (grades === null) return 'School';
  const rank = (code: string): number =>
    code === 'PK' || code === 'TK' ? -1 : code === 'KG' ? 0 : Number(code);
  const low = rank(grades.low);
  const high = rank(grades.high);
  if (!Number.isFinite(low) || !Number.isFinite(high) || high > 12) return 'School';
  if (high <= 6) return 'ElementarySchool';
  if (low >= 9) return 'HighSchool';
  if (low >= 5 && high <= 9) return 'MiddleSchool';
  return 'School';
}

/** The address's lines as the page shows them: the street, then "Los Angeles, CA 90028". */
function addressLines(school: SchoolEntry): string[] {
  const town =
    school.city === null
      ? null
      : `${school.city}, ${school.state}${school.zip === null ? '' : ` ${school.zip}`}`;
  return [school.street, town].filter((line): line is string => line !== null);
}

function schoolLd(school: SchoolEntry): Record<string, unknown> {
  const address: Record<string, string> = { '@type': 'PostalAddress' };
  if (school.street !== null) address.streetAddress = school.street;
  if (school.city !== null) address.addressLocality = school.city;
  address.addressRegion = school.state;
  if (school.zip !== null && school.city !== null) address.postalCode = school.zip;
  address.addressCountry = 'US';
  return {
    '@type': schoolType(school.grades),
    name: school.name,
    address,
    ...(school.district === null
      ? {}
      : {
          parentOrganization: {
            '@type': 'EducationalOrganization',
            name: school.district.name,
            ...(school.district.same === undefined
              ? { url: `${SITE}${school.district.path}` }
              : {}),
          },
        }),
  };
}

/** The breadcrumb above a school: Schools › State › District (or Private schools). */
function schoolCrumbs(school: SchoolEntry, privatePath: string, statePath: string): Crumb[] {
  const crumbs: Crumb[] = [
    { name: pagesCopy.schools, path: INDEX_PATH },
    { name: school.stateName, path: statePath },
  ];
  // A district whose own page is this one (build.ts samePages) is no step above it.
  if (school.district !== null) {
    if (school.district.same === undefined)
      crumbs.push({ name: school.district.name, path: school.district.path });
  } else if (school.kind === 'private')
    crumbs.push({ name: pagesCopy.privateSchools, path: privatePath });
  return crumbs;
}

export interface SchoolPaths {
  readonly statePath: string;
  readonly privatePath: string;
  readonly css: string;
  /** The live refresh's script (live.ts) and the school's district position (-1 for none). */
  readonly live?: { readonly script: string; readonly district: number };
  /** The school's town and county, where they have a page (places.ts). */
  readonly town?: PlaceLink | undefined;
  readonly county?: PlaceLink | undefined;
  /** When the build ran, for the page's "Page built" line. */
  readonly builtAt?: Date;
}

export function schoolPage(school: SchoolEntry, paths: SchoolPaths): string {
  const title = schoolTitle(school);
  const crumbs = schoolCrumbs(school, paths.privatePath, paths.statePath);
  const frame = {
    path: school.path,
    same: school.same,
    title,
    description: schoolDescription(school),
    crumbs,
    here: school.name,
  };
  const grades = gradesOf(school.grades);
  const kind = [pagesCopy.kind[school.kind], ...(grades === null ? [] : [grades])].join(DOT);
  // "Prairie Village, KS · Johnson County", the county linked where it has a page.
  const where = [escapeHtml(placeOf(school))];
  // As people name it (places.ts), which can be otherwise than the directory's.
  const county = paths.county?.name ?? school.county;
  if (county !== null)
    where.push(paths.county === undefined ? escapeHtml(county) : link(paths.county.path, county));
  const facts: [string, string][] = [];
  const address = addressLines(school);
  if (address.length > 0) facts.push([pagesCopy.address, address.map(escapeHtml).join('<br>')]);
  if (paths.town !== undefined) {
    facts.push([pagesCopy.town, link(paths.town.path, paths.town.name)]);
  }
  if (county !== null) facts.push([pagesCopy.county, escapeHtml(county)]);
  if (grades !== null) facts.push([pagesCopy.grades, escapeHtml(grades)]);
  if (school.enrollment !== null && school.enrollment > 0) {
    facts.push([pagesCopy.students, escapeHtml(format.number(school.enrollment))]);
  }
  if (school.district !== null) {
    const { path, name, same, schools } = school.district;
    facts.push([
      pagesCopy.district,
      same === undefined
        ? `${link(path, name)}${DOT}${small(format.schools(schools))}`
        : escapeHtml(name),
    ]);
  }
  const near = school.nearby.map(({ path, name, town, metres }) =>
    listItem(path, name, [
      ...(town === null ? [] : [small(town)]),
      `<b>${escapeHtml(format.miles(metres))}</b>`,
    ]),
  );
  const body = [
    `<div><p class=t>${escapeHtml(kind)}<h1>${escapeHtml(school.name)}</h1><p>${where.join(DOT)}`,
    answerSections(
      {
        title: pagesCopy.latestStatus,
        block: school.status,
        missing: pagesCopy.statusMissing,
        season: school.season,
      },
      {
        title: pagesCopy.chance,
        block: school.chance,
        missing: pagesCopy.chanceMissing,
        // Only beside a forecast: with none, "This forecast" would speak of nothing.
        sentence:
          school.chance?.forecast === undefined
            ? null
            : pagesFormat.forecastFor(
                school.name,
                grades,
                address.length === 0 ? null : address.join(', '),
              ),
      },
      pill(`/?school=${school.id}`, pagesFormat.openOnMap(school.name)),
    ),
    '</div>',
    pastSection(school.past),
    facts.length === 0
      ? ''
      : part(
          pagesCopy.about,
          `<dl>${facts.map(([label, value]) => `<dt>${escapeHtml(label)}<dd>${value}`).join('')}</dl>`,
        ),
    near.length === 0 ? '' : part(pagesCopy.nearby, `<ul>${near.join('')}</ul>`),
  ].join('');
  return page(
    {
      ...frame,
      app: `/?school=${school.id}`,
      ...(paths.builtAt === undefined
        ? {}
        : {
            built: {
              at: paths.builtAt,
              timeZone: school.status?.timeZone ?? school.chance?.timeZone ?? 'UTC',
            },
          }),
      jsonLd: pageLd(
        'WebPage',
        school.path,
        newestOf([school.status, school.chance]),
        schoolLd(school),
        school.same,
      ),
      body,
      ...(paths.live === undefined
        ? {}
        : {
            live: {
              script: paths.live.script,
              attributes: ` data-school=${String(school.index)},${String(paths.live.district)}`,
            },
          }),
    },
    paths.css,
  );
}

// Districts, states and the list of states ---------------------------------------------------

function memberItems(schools: readonly SchoolEntry[]): string {
  return `<ul>${schools
    .map(({ path, name, city, status }) =>
      listItem(path, name, [...(city === null ? [] : [small(city)]), ...statusCells(status)]),
    )
    .join('')}</ul>`;
}

export function districtPage(
  district: DistrictEntry,
  statePath: string,
  css: string,
  counties: readonly PlaceLink[] = [],
  towns: readonly PlaceLink[] = [],
): string {
  const frame = {
    path: district.path,
    same: district.same,
    title: districtTitle(district),
    description: districtDescription(district),
    crumbs: [
      { name: pagesCopy.schools, path: INDEX_PATH },
      { name: district.stateName, path: statePath },
    ],
    here: district.name,
  };
  const body = [
    `<div><h1>${escapeHtml(district.name)}</h1><p>${escapeHtml([pagesFormat.districtIn(district.stateName), ...district.extra, format.schools(district.schools)].join(DOT))}`,
    placeSections(
      district.status,
      district.chance,
      district.season,
      pill(districtApp(district), pagesFormat.openOnMap(district.name)),
    ),
    '</div>',
    pastSection(district.past),
    part(pagesFormat.schoolsIn(district.name), memberItems(district.members)),
    placeLinks(pagesCopy.counties, counties),
    placeLinks(pagesCopy.towns, towns),
  ].join('');
  return page(
    {
      ...frame,
      app: districtApp(district),
      jsonLd: pageLd(
        'CollectionPage',
        district.path,
        newestOf([district.status, district.chance]),
        null,
        district.same,
      ),
      body,
    },
    css,
  );
}

/**
 * Where a district's page sends a person: the map with the district's own panel open (its
 * schools' statuses, its chance and every school of it), fitted to its schools.
 */
function districtApp(district: DistrictEntry): string {
  return `/?district=${district.id}`;
}

export function statePage(state: StateEntry, css: string): string {
  const frame = {
    path: state.path,
    title: pagesFormat.stateTitle(state.name),
    description: pagesFormat.stateDescription(state.name),
    crumbs: [{ name: pagesCopy.schools, path: INDEX_PATH }],
    here: state.name,
  };
  // Past a big state's counties and towns, its districts stand several screens down.
  const jumps = [
    ...(state.counties.length === 0 ? [] : [link('#counties', pagesCopy.counties)]),
    ...(state.towns.length === 0 ? [] : [link('#towns', pagesCopy.towns)]),
    link('#districts', pagesCopy.districts),
  ];
  const districts = state.districts
    .map((district) => districtItem(district, format.schools(district.schools)))
    .join('');
  const body = [
    `<div><h1>${escapeHtml(pagesFormat.closingsIn(state.name))}</h1>`,
    placeSections(state.status, state.chance),
    jumps.length < 2 ? '' : `<p class=j>${jumps.join(DOT)}`,
    '</div>',
    state.privates.length === 0
      ? ''
      : part(
          null,
          `<ul class=x>${listItem(state.privatePath, pagesFormat.privateIn(state.name), [small(format.schools(state.privates.length))])}</ul>`,
        ),
    placeLinks(pagesCopy.counties, state.counties, 'counties'),
    placeLinks(pagesCopy.towns, state.towns, 'towns'),
    part(pagesCopy.districts, `<ul>${districts}</ul>`, 'districts'),
    state.others.length === 0 ? '' : part(pagesCopy.otherSchools, memberItems(state.others)),
  ].join('');
  const modified = newestOf([state.status, state.chance]);
  return page(
    { ...frame, jsonLd: pageLd('CollectionPage', frame.path, modified, null), body },
    css,
  );
}

/**
 * A county's or a town's list with its news first, so a reader sees at once which are closed: the
 * closed, then the others with a status, then the rest, each in the order they came in.
 */
function newsFirst<T>(list: readonly T[], statusOf: (item: T) => Block | null): T[] {
  const rank = (item: T): number => {
    const rows = statusOf(item)?.rows ?? [];
    return rows.length === 0 ? 2 : rows.some(({ status }) => status === 'closed') ? 0 : 1;
  };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

/** What a county's or a town's page says together: its schools' statuses, its districts' chances. */
export interface PlaceBlocks {
  readonly status: Block | null;
  readonly chance: Block | null;
}

/**
 * A county's or a town's page (places.ts): its schools' statuses and its districts' chances
 * together, then each district with schools there, with its own, and the schools in none.
 */
export function placePage(
  place: PlaceEntry,
  { status, chance }: PlaceBlocks,
  statePath: string,
  css: string,
): string {
  const name = pagesFormat.placeIn(place.name, place.state);
  const frame = {
    path: place.path,
    title: pagesFormat.placeTitle(place.name, place.state),
    description: pagesFormat.placeDescription(
      place.name,
      place.state,
      place.districts.length,
      place.schools.length,
    ),
    crumbs: [
      { name: pagesCopy.schools, path: INDEX_PATH },
      { name: place.stateName, path: statePath },
    ],
    here: place.name,
  };
  const districts = newsFirst(place.districts, ({ district }) => district.status)
    .map(({ district, here }) => districtItem(district, pagesFormat.schoolsHere(here.length)))
    .join('');
  // Every school of a small place; in a large one its districts' pages list them.
  const inDistricts = place.districts.flatMap(({ here }) => here);
  const listed = place.schools.length <= PLACE_SCHOOLS_LISTED;
  const body = [
    `<div><h1>${escapeHtml(pagesFormat.closingsIn(name))}</h1><p>${escapeHtml(pagesFormat.placeHolds(place.districts.length, place.schools.length))}`,
    placeSections(status, chance),
    '</div>',
    part(pagesCopy.districts, `<ul>${districts}</ul>`),
    listed
      ? part(
          pagesCopy.schoolsHere,
          memberItems(newsFirst([...inDistricts].sort(byName), ({ status }) => status)),
        )
      : '',
    place.others.length === 0
      ? ''
      : part(pagesCopy.privateHere, memberItems(newsFirst(place.others, ({ status }) => status))),
  ].join('');
  const modified = newestOf([status, chance]);
  return page(
    { ...frame, jsonLd: pageLd('CollectionPage', frame.path, modified, null), body },
    css,
  );
}

/** The most schools a place's page lists one by one, besides those in no district. */
export const PLACE_SCHOOLS_LISTED = 60;

export function privatePage(state: StateEntry, css: string): string {
  const frame = {
    path: state.privatePath,
    title: pagesFormat.privateTitle(state.name),
    description: pagesFormat.privateDescription(state.name),
    crumbs: [
      { name: pagesCopy.schools, path: INDEX_PATH },
      { name: state.name, path: state.path },
    ],
    here: pagesCopy.privateSchools,
  };
  const body = [
    `<div><h1>${escapeHtml(pagesFormat.privateIn(state.name))}</h1>`,
    placeSections(state.privateStatus, state.privateChance),
    '</div>',
    part(null, memberItems(state.privates)),
  ].join('');
  const modified = newestOf([state.privateStatus, state.privateChance]);
  return page(
    { ...frame, jsonLd: pageLd('CollectionPage', frame.path, modified, null), body },
    css,
  );
}

export function indexPage(states: readonly StateEntry[], schools: number, css: string): string {
  const frame = {
    path: INDEX_PATH,
    title: pagesFormat.indexTitle(),
    description: pagesFormat.indexDescription(schools),
    crumbs: [],
    here: pagesCopy.schools,
    one: true,
  };
  // The one closings file every state's line is read from.
  const status = states.find((state) => state.status !== null)?.status ?? null;
  const rows = states.map((state) =>
    listItem(state.path, state.name, [
      small(format.schools(state.schools)),
      ...statusOwnLines(state.status),
    ]),
  );
  const body = [
    `<div><h1>${escapeHtml(pagesCopy.schoolsByState)}</h1>`,
    status === null ? '' : htmlOf(updatedLine(status)),
    `${OPEN_MAP}<ul class=x>${rows.join('')}</ul></div>`,
  ].join('');
  return page({ ...frame, jsonLd: pageLd('CollectionPage', frame.path, null, null), body }, css);
}
