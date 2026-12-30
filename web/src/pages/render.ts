/**
 * The school pages as HTML (tools/school-pages.ts): pure functions from what the build read to
 * each page's text. Every fact is in the markup, so a reader that runs no script reads the whole
 * page. Each page has its canonical address, a title and a description no other page shares, and
 * one block of schema.org JSON-LD that says only what the page shows.
 *
 * There is no citation, credit, source or license wording on any page (the owner's ruling of
 * Nov 30): the request to credit the site is in /llms.txt alone (site-files.ts). The 404 page
 * (site-files.ts notFoundPage) has none either.
 */

import { copy } from '../copy.ts';
import type { StatusKey } from '../copy.ts';
import { answerFormat, LOW_CHANCE } from '../copy-answer.ts';
import type { AnswerInput, Piece } from '../copy-answer.ts';
import { format } from '../copy-format.ts';
import { findCopy, findFormat, listFormat, lookupFormat } from '../copy-pages.ts';
import { pagesCopy, pagesFormat } from '../copy-pages.ts';
import { stateFormat } from '../copy-pages.ts';
import type { SchoolKind } from '../copy-pages.ts';
import type { PastPart } from './history.ts';
import type { Block } from './lines.ts';
import { answeredDays, byCounty, countSays, districtsWith } from './posted.ts';
import { firstPosted, LIST_WHOLE } from './posted.ts';
import { postLine, rowSays, saidDays, stateAnswer } from './posted.ts';
import type { DayEntry, FirstPosted, PostedDays, Said, StatePosts, UnitPosts } from './posted.ts';
import {
  ABOUT_PATH,
  ASK,
  ASK_EXAMPLE,
  askAddress,
  INDEX_PATH,
  namesPath,
  SITE,
  SNOW_DAY_PATH,
} from './slug.ts';
import { tight } from './tight.ts';
import type { LocalDate } from '../types/generated/index.ts';

/** The iPhone app's golden check (ios/tools/gen-golden.mjs) takes the site's address from here. */
export { SITE };

const SITE_URL = `${SITE}/`;
const DOT = ' · ';

/** A school nearby, as its page lists it. */
export interface NearbyEntry {
  readonly name: string;
  readonly path: string;
  readonly town: string | null;
  readonly metres: number;
}

/** A district near a page's own place (near.ts), as the page lists it. */
export interface NearDistrict {
  readonly name: string;
  readonly path: string;
  /** Its state's code, where that is another than the page's. */
  readonly state: string | null;
  readonly metres: number;
  /** What is posted for it, or null where no page may say. */
  readonly posts: UnitPosts | null;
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
  /** The districts near it, nearest first; empty where the build does not know its place. */
  readonly near: readonly NearDistrict[];
  readonly status: Block | null;
  readonly chance: Block | null;
  /** Its district's past winters, or a private school's own (history.ts), or null for none. */
  readonly past: readonly PastPart[] | null;
  /** What tells the school apart from others of its name and place, when any do (titleParts). */
  readonly extra: readonly string[];
  /** When the page last really changed (changes.ts), or null where no build could tell. */
  readonly modified: Date | null;
}

/** A district, as a school's page links it. */
export interface DistrictRef {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  /** How many schools the directory gives it. */
  readonly schools: number;
}

export interface DistrictEntry extends DistrictRef {
  readonly index: number;
  readonly state: string;
  readonly stateName: string;
  readonly members: readonly SchoolEntry[];
  /** What each of its schools has posted, by its position, where not all have the same. */
  readonly memberPosts: ReadonlyMap<number, UnitPosts>;
  readonly near: readonly NearDistrict[];
  /** The town most of its schools are in, every town and every county they are in, by name. */
  readonly town: string | null;
  readonly towns: readonly string[];
  readonly counties: readonly string[];
  /** Its town again, where another district of its state has the same name: its lists say it. */
  readonly listTown: string | null;
  readonly status: Block | null;
  readonly chance: Block | null;
  /** When the page last really changed (changes.ts), or null where no build could tell. */
  readonly modified: Date | null;
  /** Its own past winters (history.ts), or null for none. */
  readonly past: readonly PastPart[] | null;
  readonly extra: readonly string[];
}

/** A state's highest chance of no school: whose, and for which day. */
export interface HighestChance {
  readonly name: string;
  readonly path: string;
  readonly noSchool: number;
  readonly day: string;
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
  /** One of its schools, as somebody asks for it by name (askExampleIn in build.ts). */
  readonly example: string;
  /** What is posted for its districts and its schools outside one; null where no page may say. */
  readonly posted: StatePosts | null;
  /** The same for its private schools alone, for their own page. */
  readonly privatePosted: StatePosts | null;
  /**
   * The highest chance any of its districts and private schools has for a day still to come, or
   * the words for when the next chance shows; null where neither can be said.
   */
  readonly highest: HighestChance | string | null;
  /** The day that chance is for, or the last one before the next shows: with it `highest` is old. */
  readonly highestUntil: LocalDate | null;
  /** When its page and its private schools' last really changed (changes.ts), or null. */
  readonly modified: Date | null;
  readonly privateModified: Date | null;
}

/** `&`, `<`, `>` and `"` as HTML writes them. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}

/**
 * The front page's answer as markup (copy-answer.ts): its words, each state and school a link; or
 * its words alone, on a page whose own rows lead to each of them, big enough for a finger.
 */
export function piecesMarkup(pieces: readonly Piece[], links = true): string {
  return pieces
    .map((piece) => {
      if (typeof piece === 'string') return escapeHtml(piece);
      return links ? link(piece.href, piece.text) : escapeHtml(piece.text);
    })
    .join('');
}

/** An instant as JSON-LD and the time element write it: "2026-11-30T17:55:50Z". */
export function isoOf(at: Date): string {
  return at.toISOString().replace(/\.000Z$/u, 'Z');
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
  const place =
    school.district === null ? placeOf(school) : `${placeOf(school)} (${school.district.name})`;
  return pagesFormat.schoolDescription(labelOf(school.name, school.extra), place);
}

export function districtTitle(district: DistrictEntry): string {
  const { name, town, state } = district;
  // Its town, where its name does not say it: "Bath Community Schools, MI".
  const place =
    town === null || name.toLowerCase().includes(town.toLowerCase()) ? state : `${town}, ${state}`;
  return pagesFormat.districtTitle(labelOf(name, district.extra), place);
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
  readonly title: string;
  readonly description: string;
  readonly crumbs: readonly Crumb[];
  /** The page's own name, last in the breadcrumb. */
  readonly here: string;
  readonly jsonLd: unknown;
  readonly body: string;
  /** The live refresh (live.ts): its script's address and what <main> tells it, when built. */
  readonly live?: { readonly script: string; readonly attributes: string };
  /**
   * Where a person is sent in the Snowlight app itself (the map with this school or district
   * open); a reader without JavaScript stays and reads the page. None for a state's page, its
   * private schools' and the list of states: people stay there too, as those pages say what the
   * map shows of no one place.
   */
  readonly app?: string;
  /**
   * In place of `app`, where a school's or a district's page is its one address (one-address.ts):
   * the script that opens the live map on the page itself, for every visitor alike (takeover.ts).
   */
  readonly map?: string;
  /** Whether it has rows that unfold: it then remembers which are open (KEEP_FOLDS). */
  readonly folds?: true;
  /** Rules of this page's own, so the one style sheet stays as it is for every other page. */
  readonly style?: string;
  /**
   * When the page was built, on the school's clock, shown first so a tool can tell its age. A
   * search engine leaves it out of its result (data-nosnippet), which says what the page is for.
   */
  readonly built?: { readonly at: Date; readonly timeZone: string };
}

/** A JSON-LD block as a script element holds it, with no "</" to end it early. */
function jsonLdScript(data: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</gu, '\\u003c')}</script>`;
}

const PUBLISHER = { '@type': 'Organization', name: copy.appName, url: SITE_URL } as const;

/**
 * The page's JSON-LD: a WebPage (a CollectionPage for a list), when it last really changed
 * (dateModified, the same as its sitemap lastmod: changes.ts; none where that is unknown), its
 * publisher, and what it is about (a school's page: the school). `path` gives a list its address
 * too; a school's and a district's page leave that to the canonical link above it, for the bytes.
 * Nothing else: no status or chance, and no license, citation or credit property.
 */
export function pageLd(
  type: 'WebPage' | 'CollectionPage',
  path: string | null,
  modified: Date | null,
  about: Record<string, unknown> | null,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': type,
    ...(path === null ? {} : { url: `${SITE}${path}` }),
    ...(modified === null ? {} : { dateModified: isoOf(modified) }),
    publisher: PUBLISHER,
    ...(about === null ? {} : { about }),
  };
}

function link(path: string, text: string): string {
  return `<a href="${escapeHtml(path)}">${escapeHtml(text)}</a>`;
}

/**
 * The user agents that stay on a page to read it: search engines' and AI tools' crawlers. "bot"
 * stands for each that has it in its name (Googlebot, bingbot, GPTBot, Applebot).
 */
export const CRAWLERS =
  '/bot|crawl|spider|slurp|google|bing|gpt|claude|anthropic|perplexity|duckduck|yandex|baidu|meta-external/i';

/**
 * The space between the four links at the foot of a list, so all are on one line on a phone. Said
 * on the list itself: the shared sheet's name is made from its bytes and stands on every page, so
 * a rule for the lists alone would change all 136,000 school and district pages.
 */
export const LIST_GAP = '0 clamp(8px,25vw - 84px,24px)';

/**
 * The picture a phone shows with a link to the site (scripts/build-share-card.mjs), the front
 * page's own (index.html). The one before it, share-card.v1.png, is still served: messages already
 * sent point at it.
 */
export const PREVIEW_PICTURE = '/share-card.v2.png';

/** A whole page. `css` is the shared style sheet's address. */
export function page(frame: Frame, css: string): string {
  const url = escapeHtml(`${SITE}${frame.path}`);
  const title = escapeHtml(frame.title);
  /** A page that lists others, and is no school's or district's own. */
  const list = frame.app === undefined && frame.map === undefined;
  /** Its script: the map's, which asks for the live refresh itself where the map cannot come. */
  const script = frame.map ?? frame.live?.script;
  const crumbs = [
    ...frame.crumbs.map((crumb) => `<li>${link(crumb.path, crumb.name)}</li>`),
    `<li aria-current="page">${escapeHtml(frame.here)}</li>`,
  ].join('');
  return [
    // Every tag stays, <head> and <body> and each end tag, though the standard lets many go: tools
    // that read a page without a browser's rules lose its text or its lists without them.
    '<!doctype html><html lang=en><head><meta charset=utf-8>',
    // People go on into the map; search engines and AI tools, which name themselves, stay and read
    // the same school, status and chance here.
    frame.app === undefined
      ? ''
      : `<script>${CRAWLERS}.test(navigator.userAgent)||location.replace(${JSON.stringify(frame.app).replace(/</gu, '\\u003c')})</script>`,
    '<meta name=viewport content="width=device-width,initial-scale=1">',
    `<title>${title}</title>`,
    `<meta name=description content="${escapeHtml(frame.description)}">`,
    `<link rel=canonical href="${url}">`,
    // What a phone shows when a list's link, or /about/'s, is texted. The 136,000 school and
    // district pages go without, for the bytes; those that are their one address name the picture
    // alone, and an app that finds no title or description for a preview takes the page's own. It
    // is no change of a page (changes.ts), and the quotes stay: not every app that makes a preview
    // reads a page as a browser does.
    frame.map === undefined ? '' : `<meta property="og:image" content="${SITE}${PREVIEW_PICTURE}">`,
    list
      ? `<meta property="og:title" content="${title}"><meta property="og:image" content="${SITE}${PREVIEW_PICTURE}"><meta name="twitter:card" content="summary_large_image">`
      : '',
    '<link rel=icon href=/favicon-32.v2.png>',
    `<link rel=stylesheet href=${escapeHtml(css)}>`,
    frame.style === undefined ? '' : `<style>${frame.style}</style>`,
    script === undefined ? '' : `<script src=${escapeHtml(script)} defer></script>`,
    jsonLdScript(frame.jsonLd),
    tight(
      [
        `</head><body><header>${link('/', copy.appName)}</header>`,
        frame.built === undefined
          ? ''
          : `<div data-nosnippet><p>${escapeHtml(pagesFormat.builtLead())} <time datetime="${escapeHtml(isoOf(frame.built.at))}">${escapeHtml(pagesFormat.moment(frame.built.at, frame.built.timeZone))}</time></p><p>${escapeHtml(pagesFormat.builtNote())}</p></div>`,
        // A page with nothing above it (/schools/) has no way back to show.
        frame.crumbs.length === 0
          ? ''
          : `<nav aria-label="${escapeHtml(pagesCopy.breadcrumb)}"><ol>${crumbs}</ol></nav>`,
        `<main${list ? ' class="list"' : ''}${frame.live?.attributes ?? ''}>${frame.body}</main>`,
        // The style sheet sets a list's footer apart; a school's and a district's page has dots.
        // A list's leads to /about/ too; the 136,000 other pages leave it out, for the bytes.
        `<footer${list ? ` style="gap:${LIST_GAP}"` : ''}>${[
          link(INDEX_PATH, pagesCopy.schoolsByState),
          link('/', pagesCopy.liveMap),
          ...(list ? [link(ABOUT_PATH, copy.nav.about)] : []),
          link('/?privacy', pagesCopy.privacy),
          link('/?terms', pagesCopy.terms),
        ].join(list ? ' ' : DOT)}</footer>`,
      ].join(''),
    ),
    frame.folds === true ? `<script>${KEEP_FOLDS}</script>` : '',
    '</body></html>\n',
  ].join('');
}

/**
 * Which rows are unfolded, kept with the page's place in the browser's history: a person who opens
 * a county, then a district in it, and goes back finds the county open and the place the same,
 * where the browser has let the page go meanwhile. A row is known by the start of what it stands
 * under (its day) and its own name. Folding itself needs no script.
 *
 * It is the last thing in the page and runs while the page is still being read: once a page is whole,
 * the browser puts a person back in it, and with the rows still folded their place is past its end.
 */
const KEEP_FOLDS =
  "{const a=[...document.querySelectorAll('details')].map(d=>[d,d.parentNode.firstChild.textContent.slice(0,11)+d.querySelector('span span').firstChild.data]),s=history.state||[];for(const[d,k]of a)s.includes(k)&&(d.open=!0);addEventListener('toggle',()=>history.replaceState(a.filter(([d])=>d.open).map(([,k])=>k),''),!0)}";

/**
 * A page of which its status or its chance alone says after what day a copy of it is old: two such
 * days on one page would leave a reader to choose. It is the earlier of theirs, under the status
 * where something is posted, else under the chance. The build and the live refresh (live.ts) both
 * ask here.
 */
export function oldOnce<
  Page extends { readonly status: Block | null; readonly chance: Block | null },
>(page: Page): Page {
  const { status, chance } = page;
  if (status?.until === undefined || chance?.until === undefined) return page;
  const [until] = [status.until, chance.until].sort();
  return { ...page, status: { ...status, until }, chance: { ...chance, until: undefined } };
}

/**
 * "Updated <time>", in the block's own zone, the time element carrying the file's instant; then,
 * where the block has it, the day after which a copy of the page is old.
 */
export function updatedLine(block: Pick<Block, 'at' | 'timeZone' | 'until'>): string {
  const shown = pagesFormat.moment(block.at, block.timeZone);
  return `<p class="at">${escapeHtml(pagesFormat.updatedLead())} <time datetime="${escapeHtml(isoOf(block.at))}">${escapeHtml(shown)}</time>${escapeHtml(pagesFormat.thenOld(block.until))}</p>`;
}

/**
 * A school's or a district's first sentence, right after the line that says what it is. Neither
 * has a class, for the bytes: the style sheet and the live refresh know the two by their place
 * (KIND_LINE, ANSWER_LINE). A page of another kind says so on its <main> (class "list"), so its
 * own first lines are not taken for these.
 */
function plainAnswer(text: string | null): string {
  return text === null ? '' : `<p>${escapeHtml(text)}</p>`;
}

/**
 * At the end of the line that says what the page is of, near its top and with no line of its own:
 * the address that answers for this one alone as it is asked (docs/ask.md), for a reader that has an
 * old copy of the page and opens only links. Its id decides, whatever else is called so. The words
 * ask for something: words that say "now" would name what an old copy has under them.
 */
function askNow(name: string, city: string | null, state: string, id: string): string {
  const question = [name, city, state, id].filter((part) => part !== null).join(' ');
  return `${DOT}<a href="${escapeHtml(askAddress(question))}" rel="nofollow">${escapeHtml(findCopy.latest)}</a>`;
}

/** On a school's or a district's page, the paragraph under its name: what it is and where. */
export const KIND_LINE = 'h1+p';
/** The paragraph after that one: whether it is closed. A page that cannot say has a heading there. */
export const ANSWER_LINE = 'h1+p+p';

/** Whether a school or a district is closed, from its status block. */
export function answerOf(name: string, status: Block | null): string | null {
  const days = status?.days ?? [];
  return days.length === 0 ? null : pagesFormat.answer(name, days);
}

/** "Show my area", the map's own button as a link to /?near (app/near-link.ts). */
const AREA_BUTTON = `<p class="area">${link('/?near', copy.map.locate)}</p>`;

/**
 * A heading of a school's or a district's page and what is under it. No <section> around the two:
 * one without a name says nothing to a reader, and it would be 19 bytes six times on each of
 * 136,000 pages. The live refresh finds a part by its heading (live.ts).
 */
function under(heading: string, inner: string): string {
  return `<h2>${escapeHtml(heading)}</h2>${inner}`;
}

/** A section of facts, each a label and its value as markup; nothing where there are none. */
function factsSection(heading: string, facts: readonly (readonly [string, string])[]): string {
  if (facts.length === 0) return '';
  return under(
    heading,
    `<dl>${facts.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${value}</dd>`).join('')}</dl>`,
  );
}

/**
 * A section of dated lines, the chance's one plain reason where it has one, their time, and
 * `after`, a sentence on that chance, so none where there is no chance yet; or the words pointing
 * to the live map alone.
 */
function blockSection(
  heading: string,
  block: Block | null,
  missing: string,
  after: string | null = null,
): string {
  const reason = block?.reason ?? null;
  const inner =
    block === null
      ? `<p>${escapeHtml(missing)}</p>`
      : `<ul>${block.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>${
          reason === null ? '' : `<p class="reason">${escapeHtml(reason)}</p>`
        }${updatedLine(block)}${after === null || block.waits === true ? '' : `<p class="for">${escapeHtml(after)}</p>`}`;
  return under(heading, inner);
}

/**
 * The past winters (history.ts), each part under its title as the school panel shows it: the
 * habit box's key, then its lead in strong type before its first sentence. Nothing where there
 * are none.
 */
function pastSection(past: readonly PastPart[] | null): string {
  if (past === null || past.length === 0) return '';
  const parts = past.map((part) => {
    const key = part.key.length === 0 ? '' : `<p class="key">${escapeHtml(part.key.join(DOT))}</p>`;
    const [first, ...rest] = part.lines.map(escapeHtml);
    const lead = part.lead === null ? null : `<strong>${escapeHtml(part.lead)}</strong>`;
    const opening = lead === null ? first : first === undefined ? lead : `${lead} ${first}`;
    const paragraphs = [opening, ...rest].filter((text): text is string => text !== undefined);
    return `<h3>${escapeHtml(part.title)}</h3>${key}${paragraphs.map((text) => `<p>${text}</p>`).join('')}`;
  });
  return under(pagesCopy.pastWinters, parts.join(''));
}

function listItem(path: string, name: string, after: readonly (string | null)[]): string {
  const rest = after.filter((part): part is string => part !== null);
  return `<li>${link(path, name)}${rest.length === 0 ? '' : escapeHtml(`${DOT}${rest.join(DOT)}`)}</li>`;
}

/**
 * The districts near a page's place, each with what is posted for it. Where nothing is posted for
 * any, one line says so; where the live file could not be read, the names and links alone.
 */
function nearSection(near: readonly NearDistrict[]): string {
  if (near.length === 0) return '';
  const known = nearSections.get(near);
  if (known !== undefined) return known;
  const section = nearMarkup(near);
  nearSections.set(near, section);
  return section;
}

/** The sections made, by their list: a district's schools share one. */
const nearSections = new WeakMap<readonly NearDistrict[], string>();

function nearMarkup(near: readonly NearDistrict[]): string {
  const items = near.map((district) => {
    const posts = district.posts?.posts ?? [];
    return listItem(district.path, district.name, [
      district.state,
      format.miles(district.metres),
      posts.length === 0 ? null : posts.map(postLine).join('; '),
    ]);
  });
  const known = near.every((district) => district.posts !== null);
  const posted = near.filter((district) => (district.posts?.posts.length ?? 0) > 0);
  const first = posted[0]?.posts ?? near[0]?.posts ?? null;
  let tail = '';
  if (first !== null && posted.length > 0) {
    const others =
      known && posted.length < near.length ? `<p>${escapeHtml(pagesCopy.nothingElseNear)}</p>` : '';
    tail = `${others}${updatedLine(first)}`;
  } else if (first !== null && known) {
    tail = `<p>${escapeHtml(pagesFormat.nothingNear(saidDays(first.today)))}</p>`;
  }
  return under(pagesCopy.nearHere, `<ul>${items.join('')}</ul>${tail}`);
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
            url: `${SITE}${school.district.path}`,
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
  if (school.district !== null)
    crumbs.push({ name: school.district.name, path: school.district.path });
  else if (school.kind === 'private')
    crumbs.push({ name: pagesCopy.privateSchools, path: privatePath });
  return crumbs;
}

export interface SchoolPaths {
  readonly statePath: string;
  readonly privatePath: string;
  readonly css: string;
  /** The live refresh's script (live.ts) and the school's district position (-1 for none). */
  readonly live?: { readonly script: string; readonly district: number };
  /** The script that opens the live map on the page (takeover.ts), where it is the one address. */
  readonly map?: string;
  /** When the build ran, for the page's "Page built" line. */
  readonly builtAt?: Date;
}

export function schoolPage(school: SchoolEntry, paths: SchoolPaths): string {
  const title = schoolTitle(school);
  const crumbs = schoolCrumbs(school, paths.privatePath, paths.statePath);
  const frame = {
    path: school.path,
    title,
    description: schoolDescription(school),
    crumbs,
    here: school.name,
  };
  school = oldOnce(school);
  const kind = `${escapeHtml(pagesFormat.kindIn(school.kind, placeOf(school)))}${
    school.district === null ? '' : `${DOT}${link(school.district.path, school.district.name)}`
  }${askNow(school.name, school.city, school.state, school.id)}`;
  const facts: [string, string][] = [];
  const address = addressLines(school);
  if (address.length > 0) facts.push([pagesCopy.address, address.map(escapeHtml).join('<br>')]);
  if (school.county !== null) facts.push([pagesCopy.county, escapeHtml(school.county)]);
  const grades = gradesOf(school.grades);
  if (grades !== null) facts.push([pagesCopy.grades, escapeHtml(grades)]);
  if (school.enrollment !== null && school.enrollment > 0) {
    facts.push([pagesCopy.students, escapeHtml(format.number(school.enrollment))]);
  }
  if (school.district !== null) {
    facts.push([pagesCopy.district, link(school.district.path, school.district.name)]);
  }
  const body = [
    `<h1>${escapeHtml(school.name)}</h1>`,
    `<p>${kind}</p>`,
    plainAnswer(answerOf(school.name, school.status)),
    blockSection(pagesCopy.latestStatus, school.status, pagesCopy.statusMissing),
    blockSection(
      pagesCopy.chance,
      school.chance,
      pagesCopy.chanceMissing,
      pagesFormat.forecastFor(
        school.name,
        grades,
        address.length === 0 ? null : address.join(', '),
      ),
    ),
    paths.map === undefined
      ? `<p>${link(`/?school=${school.id}`, pagesFormat.openOnMap(school.name))}</p>`
      : '',
    nearSection(school.near),
    pastSection(school.past),
    factsSection(pagesCopy.about, facts),
    school.nearby.length === 0
      ? ''
      : under(
          pagesCopy.nearby,
          `<ul>${school.nearby
            .map((near) => listItem(near.path, near.name, [near.town, format.miles(near.metres)]))
            .join('')}</ul>`,
        ),
    school.district === null
      ? ''
      : `<p>${link(school.district.path, pagesFormat.allSchools(school.district.schools, school.district.name))}</p>`,
  ].join('');
  return page(
    {
      ...frame,
      ...(paths.map === undefined ? { app: `/?school=${school.id}` } : { map: paths.map }),
      ...(paths.builtAt === undefined
        ? {}
        : {
            built: {
              at: paths.builtAt,
              timeZone: school.status?.timeZone ?? school.chance?.timeZone ?? 'UTC',
            },
          }),
      jsonLd: pageLd('WebPage', null, school.modified, schoolLd(school)),
      body,
      ...(paths.live === undefined
        ? {}
        : {
            live: {
              script: paths.live.script,
              attributes: ` data-live="${String(school.index)},${String(paths.live.district)}"`,
            },
          }),
    },
    paths.css,
  );
}

// Districts, states and the list of states ---------------------------------------------------

function memberItems(
  schools: readonly SchoolEntry[],
  posts: ReadonlyMap<number, UnitPosts> = new Map(),
): string {
  const items = schools.map((school) => {
    const posted = posts.get(school.index)?.posts ?? [];
    return listItem(school.path, school.name, [
      school.city,
      posted.length === 0 ? null : posted.map(postLine).join('; '),
    ]);
  });
  return `<ul>${items.join('')}</ul>`;
}

export function districtPage(
  district: DistrictEntry,
  statePath: string,
  css: string,
  map?: string,
): string {
  const frame = {
    path: district.path,
    title: districtTitle(district),
    description: districtDescription(district),
    crumbs: [
      { name: pagesCopy.schools, path: INDEX_PATH },
      { name: district.stateName, path: statePath },
    ],
    here: district.name,
  };
  const { towns, counties } = district;
  district = oldOnce(district);
  const facts: [string, string][] = [];
  if (towns.length > 0)
    facts.push([
      towns.length === 1 ? pagesCopy.town : pagesCopy.towns,
      escapeHtml(towns.join(', ')),
    ]);
  if (counties.length > 0)
    facts.push([
      counties.length === 1 ? pagesCopy.county : pagesCopy.counties,
      escapeHtml(counties.join(', ')),
    ]);
  const body = [
    `<h1>${escapeHtml(district.name)}</h1>`,
    `<p>${escapeHtml(pagesFormat.districtIn(district.town === null ? district.stateName : `${district.town}, ${district.state}`))}${askNow(district.name, null, district.state, district.id)}</p>`,
    plainAnswer(answerOf(district.name, district.status)),
    blockSection(pagesCopy.latestStatus, district.status, pagesCopy.statusMissing),
    blockSection(pagesCopy.chance, district.chance, pagesCopy.chanceMissing),
    map === undefined
      ? `<p>${link(`/?district=${district.id}`, pagesFormat.openOnMap(district.name))}</p>`
      : '',
    nearSection(district.near),
    pastSection(district.past),
    factsSection(pagesCopy.aboutDistrict, facts),
    under(
      pagesFormat.schoolsIn(district.name),
      memberItems(district.members, district.memberPosts),
    ),
  ].join('');
  return page(
    {
      ...frame,
      ...(map === undefined ? { app: districtApp(district) } : { map }),
      jsonLd: pageLd('CollectionPage', null, district.modified, null),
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

// The lists: a state's page, its private schools' and /schools/ -------------------------------

/**
 * Between a row's parts, for whoever does not see them apart: a screen reader and a tool that
 * reads the page as text get "Alder Valley, 11 of 12 schools, Closed". A span inside a part of a
 * row is kept out of sight (PAGE_CSS).
 */
const PAUSE = '<span>, </span>';

/**
 * NCES's loose ends, left off a name in a list: "Alder School District of the City of", and what
 * is left of the county in a long one, cut at 60 letters: "Birch School District No. 4 in the
 * county of Cedar and St". A district with a number for a name keeps its county, without the state:
 * "School District No. 3 in the county of Cedar and State of".
 */
const LOOSE_END = / (?:of the City of|(?:in|of) the count(?:y|ies)?\b.*)$/iu;
const LOOSE_STATE = / (?:and|&) State(?: o.*)?$/u;
const NUMBER_ALONE = /^School District \S+ \S+ /u;

/** A name as a list shows it. */
export function listName(name: string): string {
  return name.replace(NUMBER_ALONE.test(name) ? LOOSE_STATE : LOOSE_END, '');
}

/** Each status's color, by its class. */
const STATUS_CLASS: Readonly<Record<StatusKey, string>> = {
  closed: 'closed',
  delayed: 'delayed',
  remote: 'remote',
  earlyDismissal: 'early',
};

/** Statuses at the right of a row, one under the other. */
function saidMarkup(says: readonly Said[]): string {
  const each = says
    .map(({ status, text }) => `<b class="${STATUS_CLASS[status]}">${escapeHtml(text)}</b>`)
    .join(PAUSE);
  return says.length > 1 ? `<span>${each}</span>` : each;
}

/** How many pages a row leads to, at its right, in gray. */
function countMarkup(n: number): string {
  return `<i>${escapeHtml(format.number(n))}</i>`;
}

/** What a row is for, at its left: its name, and a small line under it. */
function nameMarkup(name: string, small: string | null, right: string): string {
  const under = small === null ? '' : `${PAUSE}<small>${escapeHtml(small)}</small>`;
  return `<span>${escapeHtml(listName(name))}${under}${right === '' ? '' : PAUSE}</span>${right}`;
}

/** A row's small line, of the parts it has: "Fernside · Tue, Dec 1"; or null for none. */
function smallLine(...parts: readonly (string | null)[]): string | null {
  return parts.filter((part) => part !== null).join(DOT) || null;
}

/** A row that opens a page: its name, a small line under it, and what stands at its right. */
export function row(path: string, name: string, small: string | null, right: string): string {
  return `<li><a href="${escapeHtml(path)}">${nameMarkup(name, small, right)}</a></li>`;
}

/**
 * A row of a name alone in a state's long lists, with the pause other rows have. A reader that
 * keeps only a page's sentences drops a list of links with no comma in it, and with it the page.
 */
function nameRow(path: string, name: string): string {
  return `<li><a href="${escapeHtml(path)}"><span>${escapeHtml(listName(name))}${PAUSE}</span></a></li>`;
}

/**
 * Rows in a list; "go" gives each the arrow of a row that opens another page. Safari takes a list
 * without bullets for no list, unless its role says so.
 */
export function rowList(rows: readonly string[], go: boolean): string {
  return `<ul class="${go ? 'rows go' : 'rows'}" role="list">${rows.join('')}</ul>`;
}

/** A row that unfolds, with the browser's own details element: no script. */
function fold(title: string, right: string, inner: string): string {
  return `<details><summary><span>${nameMarkup(title, null, right)}</span></summary>${inner}</details>`;
}

/** A page in the list of every page of its kind in the state. */
interface ListedPage {
  readonly path: string;
  readonly name: string;
  readonly town: string | null;
}

/**
 * Every page of a kind as rows: each with its town where its name may not say which it is, and
 * with the first thing posted for it, and its day, where anything is. Whoever looks a school up
 * here reads the same as further up.
 */
function pageRows(pages: readonly ListedPage[], posted: ReadonlyMap<string, FirstPosted>): string {
  return rowList(
    pages.map(({ path, name, town }) => {
      const first = posted.get(path);
      if (first === undefined)
        return town === null ? nameRow(path, name) : row(path, name, town, '');
      const { says, some } = rowSays(first.posts);
      return row(path, name, smallLine(town, some, format.day(first.day)), saidMarkup(says));
    }),
    true,
  );
}

/** Schools in such a list: a school's name seldom says which it is, so each has its town. */
function schoolRows(
  schools: readonly SchoolEntry[],
  posted: ReadonlyMap<string, FirstPosted>,
): string {
  return pageRows(
    schools.map(({ path, name, city }) => ({ path, name, town: city })),
    posted,
  );
}

/**
 * A day's entries, each with its status: in one list, or where there are many a row for each
 * county, with how many are closed there, that unfolds to them. `rest` is said under the counties
 * where the state has more, unless a school whose county is not known may be in one of those.
 */
function dayList(entries: readonly DayEntry[], counties: number, rest: string | null): string {
  const list = (some: readonly DayEntry[]): string =>
    rowList(
      some.map(({ unit, posts }) => {
        const { says, some: count } = rowSays(posts);
        return row(unit.path, unit.name, smallLine(unit.town, count), saidMarkup(says));
      }),
      false,
    );
  const groups = entries.length <= LIST_WHOLE ? [] : byCounty(entries);
  if (groups.length < 2) return list(entries);
  const more = groups.length < counties && groups.every(({ county }) => county !== null);
  return [
    ...groups.map((group) =>
      fold(
        group.county ?? pagesCopy.noCounty,
        saidMarkup(countSays(group.entries)),
        list(group.entries),
      ),
    ),
    more && rest !== null ? `<p class="rest">${escapeHtml(rest)}</p>` : '',
  ].join('');
}

/**
 * The top of a state's page: whether anything is closed, when that was read, and the day after which
 * a copy of the page is old: the first one it speaks of, or `chance`, its highest chance's, where
 * that is earlier. Nothing where no page may say.
 */
function postedTop(
  posted: StatePosts | null,
  privates: boolean,
  chance: LocalDate | null = null,
): string {
  if (posted === null) return '';
  const [first = '', ...more] = stateAnswer(posted, privates).map(escapeHtml);
  const said = [first, ...more.map((text) => `<small>${text}</small>`)].join(' ');
  const { at, timeZone } = posted;
  const [until] = [posted.said[0], chance].flatMap((day) => day ?? []).sort();
  return `<p class="answer">${said}</p>${updatedLine({ at, timeZone, until })}`;
}

/**
 * Each day something is posted for, whole. A day has its heading, but for the one day the first
 * sentence names alone; its list says the day to a screen reader all the same. A day that is over
 * is one row, with its counts, that unfolds to its list: in the evening tomorrow is the answer.
 */
function postedDays(posted: StatePosts | null, privates: boolean): string {
  if (posted === null) return '';
  const { days, counties } = posted;
  const named = answeredDays(posted);
  const rest = privates ? stateFormat.otherCountiesPrivate : stateFormat.otherCounties;
  const markup = ({ day, over, entries }: PostedDays): string => {
    const said = format.day(day);
    if (over) {
      const list = dayList(entries, counties, null);
      return `<div class="day">${fold(said, saidMarkup(countSays(entries)), list)}</div>`;
    }
    const alone = days.length === 1 && named.length === 1 && named[0] === day;
    return [
      alone
        ? `<section class="day" aria-label="${escapeHtml(said)}">`
        : `<section class="day"><h2>${escapeHtml(said)}</h2>`,
      `${dayList(entries, counties, rest)}</section>`,
    ].join('');
  };
  return days.map(markup).join('');
}

/** A row to the map, where the page could not read what is closed. */
function mapRow(posted: StatePosts | null): string {
  return posted === null ? rowList([row('/', stateFormat.closedOnMap, null, '')], true) : '';
}

/**
 * Under a state's first sentence: how many of its districts are closed or delayed on the first day
 * that is not over, by when, and how they are counted; then what is so of the others; then its
 * highest chance, or when the next one shows.
 */
function stateLines({ name, posted, highest, highestUntil }: StateEntry): string {
  const first = posted?.days.find(({ over }) => !over);
  const lines: string[] = [];
  if (posted !== null && first !== undefined) {
    const { closed, delayed } = districtsWith(first.entries);
    if (closed + delayed > 0) {
      const { at, timeZone } = posted;
      lines.push(
        `<p>${escapeHtml(stateFormat.districts({ closed, delayed, day: first.day, at, timeZone }))}</p>`,
      );
    }
    lines.push(`<p>${escapeHtml(stateFormat.others(name))}</p>`);
  }
  // Nothing found is never the last word.
  if (posted !== null && first === undefined) lines.push(`<p>${escapeHtml(stateFormat.more)}</p>`);
  if (highest !== null) {
    const said =
      typeof highest === 'string'
        ? highest
        : stateFormat.highest(
            name,
            highest.noSchool,
            highest.day,
            // A low chance is much the same all over the state: no one district has it.
            Math.round(highest.noSchool * 100) > LOW_CHANCE ? listName(highest.name) : null,
          );
    // The top says after what day the page is old (postedTop), where there is one.
    const old =
      posted === null && highestUntil !== null ? ` ${lookupFormat.oldAfter(highestUntil)}` : '';
    lines.push(`<p>${escapeHtml(said + old)}</p>`);
  }
  return lines.join('');
}

/**
 * How to find one school from a page that lists states or districts: the address that takes its
 * name, near the top, and one that has a name in it, as a link, for a reader that opens only what
 * it was given. On a state's page, its lists by name too.
 */
function askLine(address: string, one: string, at: string, example: string): string {
  const open = escapeHtml(example);
  return `<p><a class="ask" href="${escapeHtml(address)}" rel="nofollow">${escapeHtml(one)}</a>. ${escapeHtml(at)} ${escapeHtml(stateFormat.askExample)} <a class="ask" href="${open}" rel="nofollow">${open}</a></p>`;
}
/** Lists by name as a folded row: by one letter, or by two. */
function nameFold(title: string, { code }: StateEntry, keys: readonly string[]): string {
  if (keys.length === 0) return '';
  const links = keys.map((key) => link(namesPath(code, key), key.toUpperCase())).join(' ');
  return fold(title, '', `<p class="abc">${links}</p>`);
}

/**
 * `keys` are the letters of its lists by name (site-files.ts nameKeys), `letters` those of the lists
 * that lead to them and to its districts (letterKeys): before what is posted, which on a storm day
 * has hundreds of links, so that a reader of the first ones alone gets everywhere.
 */
export function statePage(
  state: StateEntry,
  css: string,
  keys: readonly string[] = [],
  letters: readonly string[] = [],
): string {
  const frame = {
    path: state.path,
    title: stateFormat.title(state.name),
    description: pagesFormat.stateDescription(state.name),
    crumbs: [{ name: pagesCopy.schools, path: INDEX_PATH }],
    here: state.name,
  };
  const first = firstPosted(state.posted);
  const districts = state.districts.map(({ path, name, listTown }) => ({
    path,
    name,
    town: listTown,
  }));
  const body = [
    `<h1>${escapeHtml(stateFormat.heading(state.name))}</h1>`,
    postedTop(state.posted, false, state.highestUntil),
    stateLines(state),
    AREA_BUTTON,
    askLine(
      `${ASK}?state=${state.code.toLowerCase()}`,
      stateFormat.askOne(state.name),
      stateFormat.askAt(state.code),
      askAddress(state.example, state.code),
    ),
    nameFold(stateFormat.byLetter, state, letters),
    postedDays(state.posted, false),
    `<section class="all">${mapRow(state.posted)}`,
    nameFold(stateFormat.byName, state, keys),
    fold(pagesCopy.districts, countMarkup(districts.length), pageRows(districts, first)),
    state.privates.length === 0
      ? ''
      : rowList(
          [
            row(
              state.privatePath,
              pagesCopy.privateSchools,
              null,
              countMarkup(state.privates.length),
            ),
          ],
          true,
        ),
    state.others.length === 0
      ? ''
      : fold(
          pagesCopy.otherSchools,
          countMarkup(state.others.length),
          schoolRows(state.others, first),
        ),
    rowList([row(SNOW_DAY_PATH, pagesCopy.snowDays, null, '')], true),
    '</section>',
  ].join('');
  const jsonLd = pageLd('CollectionPage', frame.path, state.modified, null);
  return page({ ...frame, folds: true, jsonLd, body }, css);
}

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
    `<h1>${escapeHtml(pagesFormat.privateClosingsIn(state.name))}</h1>`,
    postedTop(state.privatePosted, true),
    postedDays(state.privatePosted, true),
    `<section class="all">${mapRow(state.privatePosted)}`,
    fold(
      pagesCopy.allPrivate,
      countMarkup(state.privates.length),
      schoolRows(state.privates, firstPosted(state.privatePosted)),
    ),
    '</section>',
  ].join('');
  const jsonLd = pageLd('CollectionPage', frame.path, state.privateModified, null);
  return page({ ...frame, folds: true, jsonLd, body }, css);
}

/** The school whose page stands for every other's at the foot of /schools/, and its list. */
export interface ExampleSchool {
  readonly path: string;
  readonly name: string;
  readonly town: string;
  /** Its state's name, and the address and the first letters of the name list it is in. */
  readonly state: string;
  readonly namesPath: string;
  readonly start: string;
  /** Its state's page, and the file of its district's schools by id: links of /about/. */
  readonly statePath: string;
  readonly idsPath: string;
}

/**
 * The foot of /schools/: how to get from here to a school's page. The list above is links alone,
 * which a tool that takes a page's sentences reads as nothing. No <section> around it: one such
 * tool (readability) drops a section with this many links in so few words.
 */
function findSchool({ path, name, town, state, namesPath, start }: ExampleSchool): string {
  return [
    `<h2>${escapeHtml(findCopy.heading)}</h2>`,
    `<p>${escapeHtml(findCopy.pick)}</p>`,
    `<p>${escapeHtml(findCopy.address)}</p>`,
    `<p>${escapeHtml(findCopy.tools)}</p>`,
    rowList(
      [
        row(path, name, town, ''),
        row(namesPath, findFormat.listIn(state, start), null, ''),
        row('/llms.txt', findCopy.guide, null, ''),
      ],
      true,
    ),
  ].join('');
}

/** The clock /schools/ tells its time by: most of the country's schools keep it. */
export const INDEX_ZONE = 'America/New_York';

/**
 * The list of states. Those with something posted come first, under the first day of each that is
 * not over by its own clock, with how many of its districts and schools have it; the others have
 * their names alone. Where none has anything, a sentence says so at the top, for the latest day any of them
 * speaks of: from 3 PM on in the east that is tomorrow, while the west still has today.
 */
export function indexPage(
  states: readonly StateEntry[],
  schools: number,
  example: ExampleSchool | null,
  css: string,
  answer: AnswerInput | null = null,
): string {
  const frame = {
    path: INDEX_PATH,
    title: stateFormat.indexTitle(),
    description: pagesFormat.indexDescription(schools),
    crumbs: [],
    here: pagesCopy.schools,
  };
  const days = new Map<string, string[]>();
  const others: string[] = [];
  for (const { path, name, posted } of states) {
    const first = posted?.days.find(({ over }) => !over);
    if (first === undefined) {
      others.push(row(path, name, null, ''));
      continue;
    }
    const rows = days.get(first.day) ?? [];
    days.set(first.day, rows);
    rows.push(row(path, name, null, saidMarkup(countSays(first.entries))));
  }
  const groups = [...days].sort(([a], [b]) => (a < b ? -1 : 1));
  const read = states.flatMap(({ posted }) => posted ?? []);
  const last = read
    .flatMap(({ said }) => said.slice(0, 1))
    .sort()
    .at(-1);
  const list = (heading: string, rows: readonly string[]): string =>
    rows.length === 0
      ? ''
      : `<section class="all"><h2>${escapeHtml(heading)}</h2>${rowList(rows, true)}</section>`;
  const body = [
    `<h1>${escapeHtml(pagesCopy.nearYou)}</h1>`,
    // The front page's own answer, by its dates; the line under it gives its time.
    answer !== null
      ? `<p>${piecesMarkup(answerFormat.answer(answer, true), false)}</p>`
      : groups.length > 0 || last === undefined
        ? `<p>${escapeHtml(pagesCopy.nearYouLine)}</p>`
        : `<p class="answer">${escapeHtml(listFormat.dayClear(last, false))}</p>`,
    read[0] === undefined ? '' : updatedLine({ at: read[0].at, timeZone: INDEX_ZONE }),
    AREA_BUTTON,
    askLine(ASK, findCopy.askOne, findCopy.askAt, askAddress(ASK_EXAMPLE)),
    rowList([row(SNOW_DAY_PATH, pagesCopy.snowDays, null, '')], true),
    ...groups.map(([day, rows]) => list(format.day(day), rows)),
    list(groups.length === 0 ? pagesCopy.schoolsByState : stateFormat.otherStates, others),
    example === null ? '' : findSchool(example),
  ].join('');
  return page({ ...frame, jsonLd: pageLd('CollectionPage', frame.path, null, null), body }, css);
}

/**
 * The pages' one style sheet: the site's dark look, readable on a 360 px screen. A row's parts
 * stand apart by "flex" on what is inside its link or its summary, not on the summary itself, which
 * older Safaris lay out as a plain block.
 */
export const PAGE_CSS = `:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0 auto;max-width:44rem;padding:16px;background:#000;color:#fff;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow-wrap:anywhere}
a{color:#fff}
header a,nav a,footer a{display:inline-block;padding:12px 0}
header{margin:-12px 0}
header a{font-weight:600;text-decoration:none}
header+main{padding-top:20px}
nav ol{display:flex;flex-wrap:wrap;align-items:center;gap:0 .5em;min-height:44px;margin:0 0 8px;padding:0;list-style:none;font-size:14px;color:#bbb}
nav li+li::before{content:"\\203A";margin-right:.5em}
nav a{color:#bbb;text-decoration:none}
h1{font-size:28px;line-height:1.2;margin:0 0 4px}
h2{font-size:18px;margin:24px 0 8px}
h3{font-size:16px;margin:16px 0 4px}
main:not(.list)>${KIND_LINE},.at,.for,.key{color:#bbb}
.at{font-size:14px;margin-top:4px}
.for,.key{font-size:14px}
ul{padding-left:20px}
li{margin:4px 0}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:0}
dt{color:#bbb}
dd{margin:0}
main:not(.list)>${ANSWER_LINE}{margin:12px 0}
.answer{font-size:20px;line-height:1.35;font-weight:600;margin:12px 0 4px}
.answer+.at{margin:0 0 16px}
.answer small{display:block;margin-top:4px;font-size:16px;font-weight:400;color:#bbb}
.list h1,.answer{text-wrap:balance}
.area a{display:inline-block;padding:10px 20px;border-radius:999px;background:#fff;color:#000;font-weight:600;text-decoration:none}
.map a,main:not(.list) a[href^="/?"]{display:inline-block;padding:8px 0;font-weight:600}
.rows{list-style:none;margin:0;padding:0}
.rows li{margin:0}
.rows li,details{border-top:1px solid #2a2a2c}
.rows a,summary>span{display:flex;align-items:center;gap:12px;min-height:52px;margin:0 -8px;padding:8px;border-radius:8px;text-decoration:none}
summary{display:block;list-style:none;cursor:pointer}
summary::-webkit-details-marker{display:none}
.rows a>span,summary>span>span{text-align:right}
.rows a>:first-child,summary>span>:first-child{flex:1;min-width:0;text-align:left}
summary,.rows b,summary b,.all>.rows a{font-weight:600}
.rows small{display:block;font-size:13px;line-height:1.4;color:#bbb}
.rows span>b,summary span>b{display:block}
.rows b:not(:only-child),summary b:not(:only-child){line-height:1.35}
div.day>details>summary b{color:#bbb}
.rows i,summary i{font-style:normal;font-weight:400;color:#bbb}
.rows a>span>span,summary>span>span>span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.go a::after,summary>span::after{content:"";flex:none;width:.45em;height:.45em;margin:0 5px 0 -2px;border:solid #8e8e93;border-width:0 2px 2px 0;transform:rotate(-45deg)}
summary>span::after{margin:-4px 3px 0 0;transform:rotate(45deg)}
details[open]>summary>span::after{margin-top:4px;transform:rotate(-135deg)}
details .rows{padding-left:16px}
details details{margin-left:16px}
.rest{text-wrap:balance;margin:0;padding:12px 0;border-top:1px solid #2a2a2c;font-size:14px;color:#bbb}
.closed{color:#7fd4ff}
.delayed{color:#ffc46b}
.remote{color:#b79cff}
.early{color:#fff}
.abc{margin:0;padding:0 0 12px 16px}
.abc a{display:inline-block;min-width:44px;padding:10px 0}
.ask{display:inline-block;margin:-10px 0;padding:10px 0}
.day{margin-top:24px}
.all{margin-top:32px}
.rows a,summary{-webkit-tap-highlight-color:#ffffff1f}
summary:focus-visible{outline:0}
.rows a:focus-visible,summary:focus-visible>span{outline:2px solid #fff;outline-offset:-2px}
footer{margin-top:32px;padding-top:4px;border-top:1px solid #333;font-size:14px;color:#bbb}
.list+footer{display:flex;flex-wrap:wrap;gap:0 clamp(8px,12vw - 30px,24px)}
.list+footer a{color:#bbb;text-decoration:none}
@media(hover:hover){.rows a:hover,summary>span:hover{background:#111}nav a:hover,footer a:hover{color:#fff}}
`;
