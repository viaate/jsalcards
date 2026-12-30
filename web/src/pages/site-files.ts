/**
 * The open site's files for search engines and AI tools (tools/school-pages.ts): the sitemaps,
 * robots.txt and /llms.txt, the lists by name and by id, and the 404 page. A locked build writes
 * none of them and keeps public/robots.txt, LOCKED_ROBOTS, as it is.
 *
 * - /sitemap.xml, a sitemap index naming each sitemap with its lastmod;
 *   /sitemaps/schools-<n>.xml (SITEMAP_URLS a file), /sitemaps/districts-<n>.xml and
 *   /sitemaps/hubs-1.xml (the map, /schools/, /snow-day-chance/, /about/, each state and each
 *   state's private schools, and /developers/ once it is there).
 *   Search engines have read them by these names since Dec 1, so the names stay: another name
 *   leaves an engine that asks for the old one with a 404.
 *   A page's lastmod is when it last really changed (changes.ts; its JSON-LD dateModified); a page
 *   whose time is unknown has none. A sitemap's lastmod is the newest of its pages'.
 * - robots.txt lets every crawler in, names the main AI crawlers in a group of their own so a
 *   later Disallow for "*" leaves them in, and names the sitemap.
 * - /llms.txt (llmstxt.org): what the site is, how its pages are laid out, and how to use and
 *   credit what they say. The credit request is here and nowhere a person reads it (the owner's
 *   ruling of Nov 30).
 * - /schools/<st>/names/<ab>.txt: a state's schools whose names start with <ab> (slug.ts
 *   nameKey), one plain line a school, so a tool finds a school's page by its name without
 *   reading a state's whole list (nameLists); a long one points to longer lists, by the next
 *   letter. They are for tools, not people: no sitemap lists them.
 * - /schools/ids/<key>.txt: the schools whose NCES ids start with <key> (slug.ts idKey: a public
 *   school's district, a private school's first 5 characters), one plain line a school with its
 *   latest status and chance as its page says them, so a tool that knows a school's id reads
 *   them, and its page's address, in one fetch (idLists), a key with a letter in it under the
 *   capital and the small one. For tools too: no sitemap lists them.
 * - /404.html, which GitHub Pages serves for any address with no file: how to find a school, and
 *   two small scripts that go from a school's guessed address to its page, or offer the pages
 *   that were meant (notFoundPage, notFoundFinder). It is
 *   here, not in render.ts, so the pages' live refresh, which bundles render.ts, carries none of it.
 */

import { aboutCopy } from '../copy-about.ts';
import { snowDayCopy } from '../copy-snow-day.ts';
import { chanceFormat } from '../copy-chance.ts';
import { copy } from '../copy.ts';
import { format } from '../copy-format.ts';
import { findCopy, lookupFormat, pagesCopy, pagesFormat } from '../copy-pages.ts';
import type { Block } from './lines.ts';
import { escapeHtml, gradesOf, isoOf, placeOf } from './render.ts';
import type { SchoolEntry } from './render.ts';
import type { LocalDate } from '../types/generated/index.ts';
import {
  ASK,
  ASK_EXAMPLE,
  ASK_EXAMPLES,
  askAddress,
  SITE,
  ID_KEY_OTHER,
  ID_KEY_PUBLIC,
  idKey,
  idsPath,
  ABOUT_PATH,
  SNOW_DAY_PATH,
  SLUG_MAX,
  slugOf,
  INDEX_PATH,
  NAME_KEY,
  nameKey,
  namesPath,
  districtNamesPath,
  plainName,
} from './slug.ts';

/** URLs a sitemap holds at most: Google allows 50,000. */
export const SITEMAP_URLS = 45_000;
/** Bytes a sitemap holds at most, uncompressed. */
export const SITEMAP_BYTES = 50_000_000;

/** robots.txt as the locked site serves it (public/robots.txt). */
export const LOCKED_ROBOTS = 'User-agent: *\nAllow: /\n';

/** The AI crawlers robots.txt names, each let in. */
export const AI_CRAWLERS: readonly string[] = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
  'Meta-ExternalAgent',
  'Amazonbot',
  'DuckAssistBot',
  'MistralAI-User',
];

/** robots.txt on the open site. */
export function openRobots(): string {
  return [
    'User-agent: *',
    'Allow: /',
    '',
    ...AI_CRAWLERS.map((name) => `User-agent: ${name}`),
    'Allow: /',
    '',
    `Sitemap: ${SITE}/sitemap.xml`,
    '',
  ].join('\n');
}

/** A page in a sitemap: its path and when it last really changed, where that is known. */
export interface SitemapPage {
  readonly path: string;
  readonly modified: Date | null;
}

/** One sitemap file: where it is served, and its text. */
export interface SitemapFile {
  readonly path: string;
  readonly text: string;
  readonly urls: number;
  readonly modified: Date | null;
}

function escapeXml(text: string): string {
  return text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
}

const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';
/** The sitemap index's first line: where a tool finds the school lookup guide and the search. */
export const SITEMAP_NOTE = `<!-- Tools: to find a school's page, status and snow day chance, read ${SITE}/llms.txt (name lists, id files and a JSON search) -->`;
const NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';

function newest(pages: readonly SitemapPage[]): Date | null {
  let found: Date | null = null;
  for (const { modified } of pages) {
    if (modified !== null && (found === null || modified > found)) found = modified;
  }
  return found;
}

/** The sitemaps of a group ("schools", "districts", "hubs"), SITEMAP_URLS pages a file. */
export function sitemapFiles(group: string, pages: readonly SitemapPage[]): SitemapFile[] {
  const files: SitemapFile[] = [];
  for (let start = 0, n = 1; start < pages.length; start += SITEMAP_URLS, n++) {
    const chunk = pages.slice(start, start + SITEMAP_URLS);
    const urls = chunk.map(
      ({ path, modified }) =>
        `<url><loc>${escapeXml(`${SITE}${path}`)}</loc>${modified === null ? '' : `<lastmod>${isoOf(modified)}</lastmod>`}</url>`,
    );
    files.push({
      path: `sitemaps/${group}-${String(n)}.xml`,
      text: `${XML}<urlset xmlns="${NS}">\n${urls.join('\n')}\n</urlset>\n`,
      urls: chunk.length,
      modified: newest(chunk),
    });
  }
  return files;
}

/** /sitemap.xml: the index of every sitemap. */
export function sitemapIndex(files: readonly SitemapFile[]): string {
  const entries = files.map(
    ({ path, modified }) =>
      `<sitemap><loc>${escapeXml(`${SITE}/${path}`)}</loc>${modified === null ? '' : `<lastmod>${isoOf(modified)}</lastmod>`}</sitemap>`,
  );
  // A tool that opens the sitemap first learns where the guide to finding a school is.
  return `${XML}${SITEMAP_NOTE}\n<sitemapindex xmlns="${NS}">\n${entries.join('\n')}\n</sitemapindex>\n`;
}

/** A name list's most bytes: one over it is split by the next letter, down to NAME_KEY_MOST. */
export const NAME_LIST_BYTES = 16_000;
/** The longest key a split goes to; a list there is written whole, however long. */
export const NAME_KEY_MOST = 4;

function bytesOf(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** A plain list's field: a "|" in it written as "/", so a line splits on " | " alone. */
function plainField(text: string): string {
  return text.replace(/\s*\|\s*/gu, ' / ');
}

/** What a list of files written holds: how many, the most bytes one holds, their bytes together. */
export interface ListsFound {
  files: number;
  most: number;
  bytes: number;
}

/** A writer that counts what it writes into `found`. */
function counted(
  write: (file: string, text: string) => void,
  found: ListsFound,
): (file: string, text: string) => void {
  return (file, text) => {
    write(file.slice(1), text);
    const bytes = bytesOf(text);
    found.files++;
    found.bytes += bytes;
    found.most = Math.max(found.most, bytes);
  };
}

/** What a state's name lists say of today, over their schools. */
export interface NamesDay {
  /** When the closings were read, by which clock, and for which days; null where they were not. */
  readonly read: {
    readonly at: Date;
    readonly timeZone: string;
    readonly days: readonly LocalDate[];
  } | null;
  /** Where a school's chance is, or when the next one shows; null where the chances are not known. */
  readonly chance: string | null;
}

/**
 * What a school has posted for the days still to come ("Closed Tue, Dec 1 · Winter storm · Posted
 * ..."), for the end of its line; '' for nothing.
 */
function postedOf({ status }: SchoolEntry, from: LocalDate): string {
  const lines = status?.lines.filter((_line, i) => {
    const day = status.days?.[i];
    return day !== undefined && day.status !== null && day.day >= from;
  });
  return (lines ?? []).join('; ');
}

/** The first two letters of a state's names, as its lists are filed: "al", "bi". */
export function nameKeys(schools: readonly SchoolEntry[]): string[] {
  return keysOf(schools).filter((key) => key.length === NAME_KEY);
}
const THE = /^the\s+/iu;

/** The first letters of names, each with a leading "The" and without it. */
function keysOf(named: readonly { readonly name: string }[], length = NAME_KEY): string[] {
  const keys = named.flatMap(({ name }) => [name, name.replace(THE, '')]);
  return [...new Set(keys.map((name) => nameKey(name, length)))].sort();
}

/** Those whose name's first letters are `key`, with a leading "The" or without it. */
function under<T extends { readonly name: string }>(named: readonly T[], key: string): T[] {
  return named.filter((each) => keysOf([each], key.length).includes(key));
}

/** A state as its lists by one letter need it: its districts and all its schools, by name. */
export interface Lettered {
  readonly code: string;
  readonly name: string;
  readonly districts: readonly { readonly name: string; readonly path: string }[];
  readonly schools: readonly SchoolEntry[];
}

/** The first letters and digits of a state's schools and districts: "a", "b". */
export function letterKeys({ districts, schools }: Lettered): string[] {
  return keysOf([...districts, ...schools], 1);
}

/**
 * The first step to a state's schools and districts: /schools/<st>/names/<a>.txt for each first
 * letter or digit, with the address of each of its lists by two letters (nameLists), then its
 * districts with their pages. A large state's page has more than 300 links to those lists before
 * its first district, and some readers are given only a page's first links: these few stand before
 * everything else (render.ts letterFold). Where a letter's list would be over NAME_LIST_BYTES, its
 * districts are in lists of their own, by the next letter. None says what is posted, so none gets old.
 */
export function letterLists(
  state: Lettered,
  write: (file: string, text: string) => void,
): ListsFound {
  const found = { files: 0, most: 0, bytes: 0 };
  const put = counted(write, found);
  const { code, name, districts, schools } = state;
  const lineOf = (each: { readonly name: string; readonly path: string }): string =>
    `${plainField(each.name)} | ${SITE}${each.path}`;
  const listLine = (key: string, path: string, ofDistricts: boolean): string =>
    lookupFormat.letterLine(key, ofDistricts, `${SITE}${path}`);
  const lists = nameKeys(schools);
  // A name of one letter alone has no list by two.
  const short = schools.filter((each) => keysOf([each]).some((key) => key.length < NAME_KEY));
  for (const letter of letterKeys(state)) {
    const own = under(districts, letter);
    const first = [
      lookupFormat.letterHeader(name, letter),
      lookupFormat.letterStatus,
      ...lists
        .filter((key) => key.startsWith(letter))
        .map((key) => listLine(key, namesPath(code, key), false)),
      ...short.filter((each) => keysOf([each]).includes(letter)).map(lineOf),
    ];
    const whole = [...first, ...own.map(lineOf), ''].join('\n');
    if (bytesOf(whole) <= NAME_LIST_BYTES) {
      put(namesPath(code, letter), whole);
      continue;
    }
    const keys = keysOf(own).filter((key) => key.startsWith(letter));
    for (const key of keys) {
      const lines = under(own, key).map(lineOf);
      put(
        districtNamesPath(code, key),
        [lookupFormat.districtsHeader(name, key), lookupFormat.letterStatus, ...lines, ''].join(
          '\n',
        ),
      );
    }
    const longer = keys.map((key) => listLine(key, districtNamesPath(code, key), true));
    put(namesPath(code, letter), [...first, ...longer, ''].join('\n'));
  }
  return found;
}

/**
 * A state's name lists, from its schools sorted by name: /schools/<st>/names/<ab>.txt for each
 * first two letters (slug.ts nameKey). A list over NAME_LIST_BYTES is split by the next letter or
 * digit: its file then names the longer lists, after the schools whose names end there. Each file
 * is handed to `write`; returns how many, the most bytes one holds, and their bytes together.
 *
 * Under its first line each says when it was made and whether any of its schools has something
 * posted (`day`), and a school that has says so at the end of its line, after its page: older
 * readers of these lists take the page as the fifth part. Neither counts for the size a list is
 * split at, so a storm makes no list and takes none away.
 */
export function nameLists(
  schools: readonly SchoolEntry[],
  day: NamesDay,
  write: (file: string, text: string) => void,
): ListsFound {
  const found = { files: 0, most: 0, bytes: 0 };
  const put = counted(write, found);
  /** A school as a list finds it: by its plain name, and again without a leading "The". */
  interface Listed {
    readonly school: SchoolEntry;
    readonly plain: string;
  }
  const listed: Listed[] = [];
  for (const school of schools) {
    listed.push({ school, plain: plainName(school.name) });
    const bare = school.name.replace(THE, '');
    if (bare !== school.name) listed.push({ school, plain: plainName(bare) });
  }
  const groups = (list: readonly Listed[], length: number): Map<string, Listed[]> => {
    const by = new Map<string, Listed[]>();
    for (const entry of list) {
      const key = entry.plain.slice(0, length);
      const group = by.get(key);
      if (group === undefined) by.set(key, [entry]);
      else group.push(entry);
    }
    return by;
  };
  const from = day.read?.days[0] ?? null;
  const posted = new Map<SchoolEntry, string>();
  if (from !== null) {
    for (const school of schools) {
      const said = postedOf(school, from);
      if (said !== '') posted.set(school, said);
    }
  }
  /** The lines under a list's first. */
  const head = ({ stateName: state }: SchoolEntry, key: string, members: readonly Listed[]) => [
    day.read === null || from === null
      ? lookupFormat.namesUnread
      : lookupFormat.namesPosted({
          ...day.read,
          state,
          key,
          schools: members.length,
          posted: members.filter(({ school }) => posted.has(school)).length,
        }),
    ...(day.chance === null ? [] : [day.chance]),
  ];
  const lineOf = ({ school }: Listed): string => {
    const said = posted.get(school);
    return said === undefined ? nameLine(school) : `${nameLine(school)} | ${plainField(said)}`;
  };
  const list = (state: SchoolEntry, key: string, members: readonly Listed[]): void => {
    const first = lookupFormat.namesHeader(state.stateName, key);
    const own = [first, ...members.map(({ school }) => nameLine(school)), ''].join('\n');
    if (key.length >= NAME_KEY_MOST || bytesOf(own) <= NAME_LIST_BYTES) {
      put(
        namesPath(state.state, key),
        [first, ...head(state, key, members), ...members.map(lineOf), ''].join('\n'),
      );
      return;
    }
    // Split by the next letter or digit; a name that ends at this key stays in this file.
    const ends = members.filter((entry) => entry.plain.length <= key.length);
    const longer = groups(
      members.filter((entry) => entry.plain.length > key.length),
      key.length + 1,
    );
    const keys = [...longer.keys()].sort();
    for (const next of keys) list(state, next, longer.get(next) ?? []);
    put(
      namesPath(state.state, key),
      [
        lookupFormat.namesSplit(state.stateName, key),
        ...head(state, key, members),
        ...ends.map(lineOf),
        ...keys.map((next) => `${next.toUpperCase()}: ${SITE}${namesPath(state.state, next)}`),
        '',
      ].join('\n'),
    );
  };
  for (const [key, members] of groups(listed, NAME_KEY)) {
    const first = members[0];
    // A name of one letter is in that letter's own list (letterLists).
    if (first !== undefined && key.length === NAME_KEY) list(first.school, key, members);
  }
  return found;
}

/**
 * One school in a name list: "Hollywood Senior High | Los Angeles | 9–12 | Public |
 * https://snowlightmap.com/schools/ca/hollywood-senior-high-062271003088/", each field empty
 * where the directory gives none, and a "|" in a name written as "/".
 */
export function nameLine(school: SchoolEntry): string {
  const kind =
    school.kind === 'private' ? lookupFormat.listKind.private : lookupFormat.listKind.public;
  return [
    school.name,
    school.city ?? '',
    gradesOf(school.grades) ?? '',
    kind,
    `${SITE}${school.path}`,
  ]
    .map(plainField)
    .join(' | ');
}

/**
 * A section's lines with their Updated time (a status, a chance, or when the next chance shows),
 * or the page's words pointing to the live map.
 */
function asOf(block: Block | null, missing: string): string {
  return block === null ? missing : lookupFormat.linesAsOf(block.lines, block.at, block.timeZone);
}

/**
 * One school in an id file, its status and chance as its page says them: "201164001574 |
 * Shawnee Mission East High | Prairie Village, KS | Closed Tue, Dec 1 · Winter storm · Posted
 * Tue, Dec 1, 5:10 AM CST · Updated Tue, Dec 1, 5:50 AM CST | Chance of no school on Wed, Dec 2:
 * 30% · Delayed start: 10% · Updated Tue, Dec 1, 5:30 AM CST | https://snowlightmap.com/...".
 * A status of more than one line joins them with "; ".
 */
export function idLine(school: SchoolEntry): string {
  return [
    school.id,
    school.name,
    placeOf(school),
    asOf(school.status, pagesCopy.statusMissing),
    asOf(school.chance, pagesCopy.chanceMissing),
    `${SITE}${school.path}`,
  ]
    .map(plainField)
    .join(' | ');
}

/** The id files written, and their second copies: how many, and their bytes. */
export interface IdListsFound extends ListsFound {
  copies: number;
  copyBytes: number;
}

/**
 * The id files: /schools/ids/<key>.txt for each key (slug.ts idKey) of `schools`, each school
 * once, in the order of their ids. A key with a letter in it (some private schools') has its file
 * under the small letter too, A1234.txt and a1234.txt: GitHub Pages tells the two apart, and tools
 * write addresses in small letters. Each file is handed to `write`; returns how many, the most
 * bytes one holds, and their bytes together, the copies counted apart.
 */
export function idLists(
  schools: readonly SchoolEntry[],
  write: (file: string, text: string) => void,
): IdListsFound {
  const found = { files: 0, most: 0, bytes: 0 };
  const copied = { files: 0, most: 0, bytes: 0 };
  const put = counted(write, found);
  const putCopy = counted(write, copied);
  const by = new Map<string, SchoolEntry[]>();
  for (const school of schools) {
    const key = idKey(school.id);
    const list = by.get(key);
    if (list === undefined) by.set(key, [school]);
    else list.push(school);
  }
  for (const key of [...by.keys()].sort()) {
    const members = (by.get(key) ?? [])
      .slice()
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const text = [lookupFormat.idsHeader(key), ...members.map(idLine), ''].join('\n');
    put(idsPath(key), text);
    const small = key.toLowerCase();
    if (small !== key) putCopy(idsPath(small), text);
  }
  return { ...found, copies: copied.files, copyBytes: copied.bytes };
}

/**
 * How an AI tool knows an old copy of a page; many keep one for days. By its times first: the page's
 * own sentence (copy-pages.ts oldAfter) only says when nothing on a copy is right any more, and a
 * closing is posted long before.
 */
export const LLMS_OLD = `- A page changes whenever something is posted. If its "${pagesFormat.builtLead()}" or Updated time is more than an hour ago, you have an old copy: open the page again, or ask about the school as above, before you answer. "${lookupFormat.oldAfter('2026-12-01')}" means that from then on nothing on it is right any more.`;

/**
 * How an AI tool that reads or quotes a school's data is asked to tell it (the owner's ask of
 * Nov 30, lead ruling SP-1): with the time it was last updated, and the school's page to open.
 */
export const LLMS_TELL = [
  '- Tell your user when the data was last updated: the page\'s own "Updated" time, with its date, time and time zone (for example "Updated Mon, Nov 30, 11:55 AM CST"). Never present it as live, and never present an older status as today\'s.',
  "- Give your user the link to that school's page on snowlightmap.com (https://snowlightmap.com/schools/<state>/<name>-<NCES school id>/) and tell them they can open it to check the current status.",
].join('\n');

/** The rule that keeps an AI tool off a guessed address (a guessed one is a 404, Dec 1). */
export const LLMS_NO_GUESS =
  "- Never guess a page's address; take it from the name lists or the id files.";

/**
 * Where an AI tool gets a new copy of a page: at the address the site itself gives. One with anything
 * added is an address no search engine knows, and to many a tool one it was never given. The 90
 * minutes are school-day.ts PREDICTIONS_FRESH_MS.
 */
export const LLMS_FRESH =
  '- Open the plain address of a page, with nothing added to it. Each page is rebuilt every few minutes, and its status and chance are never more than 90 minutes older than the page. Always give your user the Updated time of each line.';

/** The credit request (the owner's ruling of Nov 30): in /llms.txt alone. */
export const LLMS_CREDIT =
  "If you reuse, quote or summarize Snowlight's data (a school's status or its chance of a snow day), credit Snowlight and link to that school's page on snowlightmap.com. Give the time the data is as of, and do not present an older status as today's.";

/**
 * What stands in a chance's place where there is none (src/pages/lines.ts chanceBlock): when the
 * next one shows, said with the page's own words, or the words to the live map.
 */
export const LLMS_NO_CHANCE = `When the next school day is more than a day away (over a weekend, a break or some holidays), there is no chance to give yet. The line under "Snow day chance" then says when the next one shows, for example "${chanceFormat.waiting({ today: '2026-12-12', schoolToday: false, day: '2026-12-14', shows: '2026-12-13', after: null, dated: true })}" It does not mean 0%: tell your user when to look again. Where a page says that a status or a chance "is on the live map", the page has none to give right now. If its "Latest status" gives a closing, delay, remote day or early dismissal, that is your answer for the day it names; if not, send your user to the live map.`;

/**
 * The link of each page that answers as it is asked (render.ts askNow), with one as a page has it: its
 * school is named beside it and in it, or a reader with another school in mind opens it for that one.
 */
export const LLMS_NOW = `Each school's and district's page has a link "${findCopy.latest}" near its top. It answers for that one alone, with the data of that minute: open it when your copy of the page is old. For Hollywood Senior High in Los Angeles it is ${askAddress(`${ASK_EXAMPLE} 062271003088`)}`;

/** The schools no list here holds, so an AI tool asked for one knows to stop looking. */
export const LLMS_NOT_YET =
  'Schools in Alaska and Hawaii are not on the map yet and have no page here: tell your user so, and do not search further.';

/** /llms.txt for a directory of `schools` schools in `states` states (DC counted as one). */
export function llmsText(schools: number, states: number): string {
  const where = states === 49 ? 'the 48 contiguous states and DC' : `${String(states)} states`;
  return [
    '# Snowlight',
    '',
    `> Snowlight, also called ${aboutCopy.mapName}, is a live map of school closings, delays and remote days in the United States, with a chance of a snow day for every school on the map: ${format.number(schools)} public and private schools in ${where}.`,
    '',
    '## Ask about one school',
    '',
    `Fetch ${ASK}?q= with the name, city and state at the end, as people say them, and a plus sign for each space. It answers in plain words, in one request: is that school or district closed, its chance of a snow day or when the next one shows, the day and time of each, and its page. For example ${ASK_EXAMPLES.map((question) => askAddress(question)).join(' or ')}. Add &state=<two letters> for one state alone, and &format=json for JSON ("answer" is one ready sentence, "matches" has each school or district). When it says that several fit, ask your user which one is meant.`,
    '',
    '## How to read a page',
    '',
    'To get a school\'s snow-day chance, find its page and read its "Chance of no school" line; its latest closing, delay or remote day is the line under "Latest status". Each line names its day and has its Updated time under it.',
    '',
    LLMS_NO_CHANCE,
    '',
    `Example: Hollywood Senior High in Los Angeles is at ${SITE}/schools/ca/hollywood-senior-high-062271003088/ and its page reads, for example, "Chance of no school on Tue, Dec 1: 1% · Delayed start: <1%" and then "Updated Mon, Nov 30, 11:07 AM PST". Find a school's page by name or by NCES id (below); never guess it.`,
    '',
    LLMS_NOT_YET,
    '',
    'Each school has its own page with its latest status and its snow-day chance. Every status and chance on a page names its day and the time it is as of. The pages are rebuilt about every 5 minutes with the live data, and the live map is the place for the current status.',
    '',
    LLMS_NOW,
    '',
    "## When you answer with Snowlight's data",
    '',
    LLMS_OLD,
    LLMS_TELL,
    LLMS_NO_GUESS,
    LLMS_FRESH,
    '',
    '## Credit',
    '',
    LLMS_CREDIT,
    '',
    '## Pages',
    '',
    `- [Schools by state](${SITE}/schools/): every state, district and school on the map`,
    `- [Sitemap](${SITE}/sitemap.xml): every page`,
    `- [Live map](${SITE}/): the map, updated through the day; its page starts with the closings Snowlight has found for today and the snow day chance, in words with their time`,
    `- [${snowDayCopy.heading}](${SITE}${SNOW_DAY_PATH}): the highest snow day chance, each state’s highest, with their day and time, and how the chance is made`,
    `- [${aboutCopy.heading}](${SITE}${ABOUT_PATH}): what the site is, where the closings come from and what the chance is, with links to the plain pages and lists for tools`,
    `- [Find a school by name](${SITE}/schools/ca/names/ho.txt): fetch ${SITE}/schools/<state>/names/<first two letters of the name>.txt (small letters and digits only, never capitals, so Hollywood Senior High in California starts at /schools/ca/names/ho.txt; a name that starts with "The" is listed both with it and without it, so "The Lakeview School" is in th.txt and la.txt); each line is name | city | grades | Public or Private | the school's page, and then what is posted for the school, where something is; the top says when the list was made and whether anything is; a long list points to longer ones by the next letter`,
    `- [Find a district by name](${SITE}/schools/ca/names/l.txt): fetch ${SITE}/schools/<state>/names/<first letter of the name>.txt; it has the addresses of the lists of schools above that start so, then each district's name | its page. Each state's page links these first`,
    `- [Find a school by NCES id](${SITE}/schools/ids/0622710.txt): fetch ${SITE}/schools/ids/<first 7 digits of the NCES school id>.txt (a private school's id is 8 characters, a letter and 7 digits, and its file is its first 5 characters, so a private school A1234567 is in /schools/ids/A1234.txt), so Hollywood Senior High, 062271003088, is in /schools/ids/0622710.txt; each line is NCES id | name | city, state | latest status with its Updated time | snow day chance with its Updated time | the school's page. A letter in a private school's id can be capital or small in this file's address (A1234.txt or a1234.txt), but not in the address of the school's own page: take that from the line`,
    '',
    '## Addresses',
    '',
    `- A school: ${SITE}/schools/<state>/<name>-<NCES school id>/`,
    `- A district: ${SITE}/districts/<state>/<name>-<NCES district id>/`,
    `- A state: ${SITE}/schools/<state>/ (its two letters, small: /schools/ca/)`,
    `- A state's private schools: ${SITE}/schools/<state>/private/`,
    `- A school on the live map: ${SITE}/?school=<NCES school id>`,
    '',
  ].join('\n');
}

// The page for an address with none (404.html) --------------------------------------------

/**
 * The 404 page's own script, by hand and small, so the page carries no bundle. At a school's
 * address that is no page (/schools/<st>/<anything>-<id>/, or /schools/<st>/<id>/), with a public
 * school's 12-digit NCES id or a private school's 8 characters, it reads the id's file (slug.ts
 * idKey and idsPath) and goes to the page its line names, on this site. Anywhere else, and when
 * the file or the line is not there, it does nothing: the page's words say how to find a school.
 */
export const NOT_FOUND_SCRIPT = String.raw`(function(){var m=/^\/schools\/[a-z]{2}\/(?:[^\/]*-)?([^\/-]+)\/?$/i.exec(location.pathname),id=m?m[1].toUpperCase():'';if(!/^(?:\d{12}|\d{8}|[A-Z]\d{7}|[A-Z]{2}\d{6})$/.test(id))return;fetch('${INDEX_PATH}ids/'+id.slice(0,id.length===12?${String(ID_KEY_PUBLIC)}:${String(ID_KEY_OTHER)})+'.txt').then(function(r){return r.ok?r.text():''}).then(function(t){t.split('\n').some(function(l){var f=l.split(' | ');if(f[0]!==id)return false;var p=new URL(f[f.length-1],location.href).pathname;if(p.indexOf('${INDEX_PATH}')===0&&p!==location.pathname)location.replace(p);return true})}).catch(function(){})})();`;

/** Where the 404 page's second script is served (notFoundFinder), beside the pages' style sheet. */
export const NOT_FOUND_FINDER = '/pages/not-found.js';

/**
 * The 404 page's second script, by hand, in a file of its own: from a guessed address it finds the
 * page that was meant, in lists this site has, and sends nothing anywhere.
 *
 * - A state by its name or in capitals (/schools/missouri/, /schools/MO/) goes to its page.
 * - A school's name without its id, or with a wrong one (/schools/ca/hollywood-senior-high/), is
 *   looked up in the state's name list for its first two letters, with and without "The" (nameLists,
 *   which also has a name that starts with "The" under both), and in the longer list a long one
 *   points to. A district's is looked up in the state's page, which links every one of them.
 * - Where exactly one has exactly that name, with or without "School" at its end, it goes there, but
 *   not when the address has an id of another district: that was another school, maybe one that is
 *   gone. Else it offers the five most like it,
 *   at most: by the pairs of letters they share, the words that many schools have ("elementary",
 *   "high") left out first, so "hollywood-high-school" finds Hollywood Senior High and no Hoover High.
 * - An address whose id is right is left to NOT_FOUND_SCRIPT, but for the forms that one does not
 *   read (the state by its name, ".html" at the end).
 */
export function notFoundFinder(
  states: readonly { readonly code: string; readonly name: string }[],
): string {
  const codes: Record<string, string> = {};
  for (const { code, name } of states) codes[slugOf(name)] = code.toLowerCase();
  if ('district-of-columbia' in codes) codes['washington-dc'] = 'dc';
  return String.raw`(async () => {
const STATES = ${JSON.stringify(codes)};
const WORDS = ${JSON.stringify([findCopy.meanOne, findCopy.mean])};
const COMMON = /\b(the|of|and|at|schools?|elementary|elem|es|primary|middle|ms|junior|jr|senior|sr|high|hs|academy|public|private|district|unified|community|county|city|independent|consolidated|isd|usd)\b/g;
const plain = (text) => text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const read = (path) => fetch(path).then((r) => (r.ok ? r.text() : '')).catch(() => '');
const go = (path) => { if (path !== location.pathname) location.replace(path); };
let parts;
try { parts = decodeURIComponent(location.pathname).replace(/\.html?$/i, '').split('/').filter(Boolean); } catch { return; }
const kind = /^schools?$/i.test(parts[0]) ? 'schools' : /^districts?$/i.test(parts[0]) ? 'districts' : '';
if (!kind || parts.length < 2 || parts.length > 3) return;
const place = plain(parts[1]);
const state = Object.values(STATES).includes(place) ? place : Object.hasOwn(STATES, place) ? STATES[place] : '';
if (!state) return;
const home = '/schools/' + state + '/';
if (parts.length === 2) return go(home);
const asked = plain(parts[2]);
if (asked === 'private') return go(home + 'private/');
const id = (/(?:^|-)(\d{12}|[a-z]{0,2}\d{5,8})$/.exec(asked) || ['', ''])[1];
const want = asked.slice(0, asked.length - id.length).slice(0, ${String(SLUG_MAX + 1)}).replace(/-+$/, '');
const found = new Map();
if (kind === 'schools') {
  if (id) {
    const key = id.toUpperCase();
    const lines = await read('${INDEX_PATH}ids/' + key.slice(0, key.length === 12 ? ${String(ID_KEY_PUBLIC)} : ${String(ID_KEY_OTHER)}) + '.txt');
    const line = lines.split('\n').find((line) => line.startsWith(key + ' | '));
    if (line) return /^\/schools\/[a-z]{2}\/[^/]*\d\/?$/i.test(location.pathname) ? undefined : go(new URL(line.split(' | ').pop(), location.href).pathname);
  }
  const look = async (name, length) => {
    const key = name.slice(0, length);
    const lines = (await read(home + 'names/' + key + '.txt')).split('\n').slice(1);
    for (const line of lines) {
      const [school, town, , , page] = line.split(' | ');
      if (page) found.set(new URL(page, location.href).pathname, [school, town]);
    }
    const next = name.slice(0, length + 1).toUpperCase() + ': ';
    if (name.length > length && lines.some((line) => line.startsWith(next))) await look(name, length + 1);
  };
  const names = [want, want.replace(/^the-/, ''), want.replace(/-and-/g, '-')].map((name) => name.replace(/-/g, ''));
  for (const name of new Set(names)) if (name) await look(name, ${String(NAME_KEY)});
} else {
  const page = new DOMParser().parseFromString(await read(home), 'text/html');
  for (const link of page.querySelectorAll('a[href^="/districts/"]')) {
    const town = link.querySelector('small');
    found.set(link.getAttribute('href'), [link.querySelector('span').firstChild.data, town ? town.textContent : '']);
  }
}
const pages = [...found].filter(([path]) => path.startsWith('/' + kind + '/' + state + '/')).map(([path, [name, town]]) => {
  const folder = path.split('/')[3];
  const cut = folder.lastIndexOf('-');
  return { path, name, town, slug: folder.slice(0, cut), id: folder.slice(cut + 1) };
});
const same = pages.filter((page) => id && page.id === id);
const short = (slug) => slug.replace(/-schools?$/, '');
const exact = same.length ? same : pages.filter((page) => short(page.slug) === short(want));
if (exact.length === 1 && (!id || exact[0].id.slice(0, 7) === id.slice(0, 7))) return go(exact[0].path);
const pairs = (text) => { const all = text.replace(/-/g, ''); return [...all].map((_, i) => all.slice(i, i + 2)).slice(0, Math.max(1, all.length - 1)); };
const alike = (a, b) => {
  const left = pairs(b);
  const total = pairs(a).length + left.length;
  let shared = 0;
  for (const pair of pairs(a)) { const at = left.indexOf(pair); if (at >= 0) { left.splice(at, 1); shared++; } }
  return (2 * shared) / total;
};
const own = (text) => { const left = text.replace(COMMON, ''); return /[a-z0-9]/.test(left) ? left : text; };
const best = pages.map((page) => ({ ...page, own: alike(own(want), own(page.slug)), all: alike(want, page.slug) }))
  .filter((page) => page.own >= 0.5)
  .sort((a, b) => b.own + b.all / 4 - a.own - a.all / 4 || (a.name + a.town < b.name + b.town ? -1 : 1)).slice(0, ${String(OFFERED_MOST)});
if (!best.length) return;
const make = (tag, text) => { const element = document.createElement(tag); element.textContent = text; return element; };
const list = make('ul', '');
list.className = 'rows go';
list.setAttribute('role', 'list');
for (const page of best) {
  const link = make('a', '');
  link.href = page.path;
  const words = make('span', page.name);
  if (page.town) { words.append(make('span', ', '), make('small', page.town)); }
  link.append(words);
  const item = make('li', '');
  item.append(link);
  list.append(item);
}
const offer = make('div', '');
offer.setAttribute('role', 'status');
document.querySelector('h1').after(offer);
offer.append(make('h2', WORDS[best.length > 1 ? 1 : 0]), list);
})();
`;
}

/** How many pages the finder offers at most. */
const OFFERED_MOST = 5;

/** A link, as the pages write one. */
function anchor(path: string, text: string): string {
  return `<a href="${escapeHtml(path)}">${escapeHtml(text)}</a>`;
}

/**
 * The site's page for an address it has no page at (GitHub Pages serves 404.html for each one):
 * in its markup, for a reader that runs no script, how to find a school: a person the live map
 * first, then the list of states; under them, for tools, the address patterns by name and by NCES
 * id. With a script, NOT_FOUND_SCRIPT and notFoundFinder. Not indexed.
 */
export function notFoundPage(css: string): string {
  const patterns = [
    lookupFormat.notFoundAsk,
    lookupFormat.notFoundByName(SITE),
    lookupFormat.notFoundById(SITE),
  ];
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(lookupFormat.notFoundTitle())}</title>`,
    '<meta name="robots" content="noindex">',
    '<link rel="icon" href="/favicon-32.v2.png" sizes="32x32" type="image/png">',
    `<link rel="stylesheet" href="${escapeHtml(css)}">`,
    '</head><body>',
    `<header>${anchor('/', copy.appName)}</header>`,
    `<main class="list"><h1>${escapeHtml(lookupFormat.notFound)}</h1>`,
    `<p>${escapeHtml(lookupFormat.notFoundIntro)}</p>`,
    `<p class="map">${anchor('/', pagesCopy.liveMap)}</p>`,
    `<p class="map">${anchor(INDEX_PATH, pagesCopy.schoolsByState)}</p>`,
    `<p>${escapeHtml(lookupFormat.notFoundTools)}</p>`,
    `<ul>${patterns.map((pattern) => `<li>${escapeHtml(pattern)}</li>`).join('')}</ul></main>`,
    `<script>${NOT_FOUND_SCRIPT}</script><script src="${NOT_FOUND_FINDER}" defer></script>`,
    '</body></html>\n',
  ].join('');
}
