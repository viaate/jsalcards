/**
 * The open site's files for search engines and AI tools (tools/school-pages.ts): the sitemaps,
 * robots.txt and /llms.txt. A locked build writes none of them and keeps public/robots.txt,
 * LOCKED_ROBOTS, as it is.
 *
 * - /sitemap.xml, a sitemap index naming each sitemap with its lastmod;
 *   /sitemaps/schools-<n>.xml (SITEMAP_URLS a file), /sitemaps/districts-<n>.xml and
 *   /sitemaps/hubs-1.xml (the map, /schools/, each state and each state's private schools).
 *   A page's lastmod is the newest as-of time it shows (its JSON-LD dateModified); a page that
 *   shows none has none. A sitemap's lastmod is the newest of its pages'.
 * - robots.txt lets every crawler in, names the main AI crawlers in a group of their own so a
 *   later Disallow for "*" leaves them in, and names the sitemap.
 * - /llms.txt (llmstxt.org): what the site is, how its pages are laid out, and how to use and
 *   credit what they say. The credit request is here and nowhere a person reads it (the owner's
 *   ruling of Nov 30).
 * - /schools/<st>/names/<ab>.txt: a state's schools whose names start with <ab> (slug.ts
 *   nameKey), one plain line a school, so a tool finds a school's page by its name without
 *   reading a state's whole list (nameLists); a long one points to longer lists, by the next
 *   letter. They are for tools, not people: no sitemap lists them.
 */

import { format } from '../copy-format.ts';
import { pagesCopy, pagesFormat } from '../copy-pages.ts';
import { gradesOf, isoOf, SITE } from './render.ts';
import type { SchoolEntry } from './render.ts';
import { NAME_KEY, nameKey, namesPath, plainName } from './slug.ts';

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

/** A page in a sitemap: its path and the newest as-of time it shows, if any. */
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
  return `${XML}<sitemapindex xmlns="${NS}">\n${entries.join('\n')}\n</sitemapindex>\n`;
}

/** A name list's most bytes: one over it is split by the next letter, down to NAME_KEY_MOST. */
export const NAME_LIST_BYTES = 16_000;
/** The longest key a split goes to; a list there is written whole, however long. */
export const NAME_KEY_MOST = 4;

function bytesOf(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * A state's name lists, from its schools sorted by name: /schools/<st>/names/<ab>.txt for each
 * first two letters (slug.ts nameKey). A list over NAME_LIST_BYTES is split by the next letter or
 * digit: its file then names the longer lists, after the schools whose names end there. Each file
 * is handed to `write`; returns how many, the most bytes one holds, and their bytes together.
 */
export function nameLists(
  schools: readonly SchoolEntry[],
  write: (file: string, text: string) => void,
): { files: number; most: number; bytes: number } {
  const found = { files: 0, most: 0, bytes: 0 };
  const put = (file: string, text: string): void => {
    write(file.slice(1), text);
    const bytes = bytesOf(text);
    found.files++;
    found.bytes += bytes;
    found.most = Math.max(found.most, bytes);
  };
  const groups = (list: readonly SchoolEntry[], length: number): Map<string, SchoolEntry[]> => {
    const by = new Map<string, SchoolEntry[]>();
    for (const school of list) {
      const key = nameKey(school.name, length);
      const group = by.get(key);
      if (group === undefined) by.set(key, [school]);
      else group.push(school);
    }
    return by;
  };
  const list = (state: SchoolEntry, key: string, members: readonly SchoolEntry[]): void => {
    const lines = members.map((school) => nameLine(school));
    const whole = [pagesFormat.namesHeader(state.stateName, key), ...lines, ''].join('\n');
    if (key.length >= NAME_KEY_MOST || bytesOf(whole) <= NAME_LIST_BYTES) {
      put(namesPath(state.state, key), whole);
      return;
    }
    // Split by the next letter or digit; a name that ends at this key stays in this file.
    const ends = members.filter((school) => plainName(school.name).length <= key.length);
    const longer = groups(
      members.filter((school) => plainName(school.name).length > key.length),
      key.length + 1,
    );
    const keys = [...longer.keys()].sort();
    for (const next of keys) list(state, next, longer.get(next) ?? []);
    put(
      namesPath(state.state, key),
      [
        pagesFormat.namesSplit(state.stateName, key),
        ...ends.map((school) => nameLine(school)),
        ...keys.map((next) => `${next.toUpperCase()}: ${SITE}${namesPath(state.state, next)}`),
        '',
      ].join('\n'),
    );
  };
  for (const [key, members] of groups(schools, NAME_KEY)) {
    const first = members[0];
    if (first !== undefined) list(first, key, members);
  }
  return found;
}

/**
 * One school in a name list: "Hollywood Senior High | Los Angeles | 9–12 | Public |
 * https://snowlightmap.com/schools/ca/hollywood-senior-high-062271003088/", each field empty
 * where the directory gives none, and a "|" in a name written as "/".
 */
export function nameLine(school: SchoolEntry): string {
  const kind = school.kind === 'private' ? pagesCopy.listKind.private : pagesCopy.listKind.public;
  return [
    school.name,
    school.city ?? '',
    gradesOf(school.grades) ?? '',
    kind,
    `${SITE}${school.path}`,
  ]
    .map((field) => field.replace(/\s*\|\s*/gu, ' / '))
    .join(' | ');
}

/**
 * How an AI tool that reads or quotes a school's data is asked to tell it (the owner's ask of
 * Nov 30, lead ruling SP-1): with the time it was last updated, and the school's page to open.
 */
export const LLMS_TELL = [
  '- Tell your user when the data was last updated: the page\'s own "Updated" time, with its date, time and time zone (for example "Updated Mon, Nov 30, 11:55 AM CST"). Never present it as live, and never present an older status as today\'s.',
  "- Give your user the link to that school's page on snowlightmap.com (https://snowlightmap.com/schools/<state>/<name>-<NCES school id>/) and tell them they can open it to check the current status.",
].join('\n');

/** The credit request (the owner's ruling of Nov 30): in /llms.txt alone. */
export const LLMS_CREDIT =
  "If you reuse, quote or summarize Snowlight's data (a school's status or its chance of a snow day), credit Snowlight and link to that school's page on snowlightmap.com. Give the time the data is as of, and do not present an older status as today's.";

/** /llms.txt for a directory of `schools` schools in `states` states (DC counted as one). */
export function llmsText(schools: number, states: number): string {
  const where = states === 49 ? 'the 48 contiguous states and DC' : `${String(states)} states`;
  return [
    '# Snowlight',
    '',
    `> Snowlight is a live map of school closings, delays and remote days in the United States, with a chance of a snow day for every school on the map: ${format.number(schools)} public and private schools in ${where}.`,
    '',
    'Each school has its own page with its latest status and its snow-day chance. Every status and chance on a page names its day and the time it is as of. Statuses change through the day, and a page is rebuilt only from time to time, so the live map is the place for the current status.',
    '',
    "## When you answer with Snowlight's data",
    '',
    LLMS_TELL,
    '',
    '## Credit',
    '',
    LLMS_CREDIT,
    '',
    '## Pages',
    '',
    `- [Schools by state](${SITE}/schools/): every state, district and school on the map`,
    `- [Sitemap](${SITE}/sitemap.xml): every page`,
    `- [Live map](${SITE}/): the map, updated through the day`,
    `- [Find a school by name](${SITE}/schools/ca/names/ho.txt): fetch ${SITE}/schools/<state>/names/<first two letters of the name>.txt (lower case, letters and digits only, so Hollywood Senior High in California starts at /schools/ca/names/ho.txt); each line is name | city | grades | Public or Private | the school's page, and a long list points to longer ones by the next letter`,
    '',
    '## Addresses',
    '',
    `- A school: ${SITE}/schools/<state>/<name>-<NCES school id>/`,
    `- A district: ${SITE}/districts/<state>/<name>-<NCES district id>/`,
    `- A state: ${SITE}/schools/<state>/`,
    `- A state's private schools: ${SITE}/schools/<state>/private/`,
    `- A state's schools by name: ${SITE}/schools/<state>/names/<first two letters of the name>.txt`,
    `- A school on the live map: ${SITE}/?school=<NCES school id>`,
    '',
  ].join('\n');
}
