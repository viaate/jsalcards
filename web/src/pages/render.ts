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
import { format } from '../copy-format.ts';
import { pagesCopy, pagesFormat } from '../copy-pages.ts';
import type { SchoolKind } from '../copy-pages.ts';
import type { PastPart } from './history.ts';
import type { Block } from './lines.ts';
import { byCounty, LIST_WHOLE, postLine, postText, saidDays, stateAnswer } from './posted.ts';
import type { DayEntry, StatePosts, UnitPosts } from './posted.ts';
import { INDEX_PATH, SITE } from './slug.ts';
import { tight } from './tight.ts';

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
  readonly status: Block | null;
  readonly chance: Block | null;
  /** When the page last really changed (changes.ts), or null where no build could tell. */
  readonly modified: Date | null;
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
  /** What is posted for its districts and its schools outside one; null where no page may say. */
  readonly posted: StatePosts | null;
  /** The same for its private schools alone, for their own page. */
  readonly privatePosted: StatePosts | null;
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
function pageLd(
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

/** A whole page. `css` is the shared style sheet's address. */
function page(frame: Frame, css: string): string {
  const url = escapeHtml(`${SITE}${frame.path}`);
  const title = escapeHtml(frame.title);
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
    '<link rel=icon href=/favicon-32.v2.png>',
    `<link rel=stylesheet href=${escapeHtml(css)}>`,
    frame.live === undefined ? '' : `<script src=${escapeHtml(frame.live.script)} defer></script>`,
    jsonLdScript(frame.jsonLd),
    tight(
      [
        `</head><body><header>${link('/', copy.appName)}</header>`,
        frame.built === undefined
          ? ''
          : `<div data-nosnippet><p>${escapeHtml(pagesFormat.builtLead())} <time datetime="${escapeHtml(isoOf(frame.built.at))}">${escapeHtml(pagesFormat.moment(frame.built.at, frame.built.timeZone))}</time></p><p>${escapeHtml(pagesFormat.builtNote())}</p></div>`,
        `<nav aria-label="${escapeHtml(pagesCopy.breadcrumb)}"><ol>${crumbs}</ol></nav>`,
        `<main${frame.app === undefined ? ' class="list"' : ''}${frame.live?.attributes ?? ''}>${frame.body}</main>`,
        `<footer>${[
          link(INDEX_PATH, pagesCopy.schoolsByState),
          link('/', pagesCopy.liveMap),
          link('/?privacy', pagesCopy.privacy),
          link('/?terms', pagesCopy.terms),
        ].join(DOT)}</footer>`,
        '</body></html>\n',
      ].join(''),
    ),
  ].join('');
}

/** "Updated <time>", in the block's own zone, the time element carrying the file's instant. */
function updatedLine(block: Pick<Block, 'at' | 'timeZone'>): string {
  const shown = pagesFormat.moment(block.at, block.timeZone);
  return `<p class="at">${escapeHtml(pagesFormat.updatedLead())} <time datetime="${escapeHtml(isoOf(block.at))}">${escapeHtml(shown)}</time></p>`;
}

/** A list page's first sentence, or nothing where it cannot say. */
function answerLine(text: string | null): string {
  return text === null ? '' : `<p class="answer">${escapeHtml(text)}</p>`;
}

/**
 * The same on a school's or a district's page, right after the line that says what it is. Neither
 * has a class, for the bytes: the style sheet and the live refresh know the two by their place
 * (KIND_LINE, ANSWER_LINE). A page of another kind says so on its <main> (class "list"), so its
 * own first lines are not taken for these.
 */
function plainAnswer(text: string | null): string {
  return text === null ? '' : `<p>${escapeHtml(text)}</p>`;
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
 * `after`, a sentence on those lines; or the words pointing to the live map alone.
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
        }${updatedLine(block)}${after === null ? '' : `<p class="for">${escapeHtml(after)}</p>`}`;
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
  const kind = `${escapeHtml(pagesFormat.kindIn(school.kind, placeOf(school)))}${
    school.district === null ? '' : `${DOT}${link(school.district.path, school.district.name)}`
  }`;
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
    `<p>${link(`/?school=${school.id}`, pagesFormat.openOnMap(school.name))}</p>`,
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
      app: `/?school=${school.id}`,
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

export function districtPage(district: DistrictEntry, statePath: string, css: string): string {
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
    `<p>${escapeHtml(pagesFormat.districtIn(district.town === null ? district.stateName : `${district.town}, ${district.state}`))}</p>`,
    plainAnswer(answerOf(district.name, district.status)),
    blockSection(pagesCopy.latestStatus, district.status, pagesCopy.statusMissing),
    blockSection(pagesCopy.chance, district.chance, pagesCopy.chanceMissing),
    `<p>${link(`/?district=${district.id}`, pagesFormat.openOnMap(district.name))}</p>`,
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
      app: districtApp(district),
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

/** A day's entries, each with its status there: in one list, or by county where there are many. */
function dayList(entries: readonly DayEntry[]): string {
  const list = (some: readonly DayEntry[]): string =>
    `<ul>${some.map(({ unit, posts }) => listItem(unit.path, unit.name, [posts.map(postText).join('; ')])).join('')}</ul>`;
  if (entries.length <= LIST_WHOLE) return list(entries);
  return byCounty(entries)
    .map(
      (group) => `<h4>${escapeHtml(group.county ?? pagesCopy.noCounty)}</h4>${list(group.entries)}`,
    )
    .join('');
}

/** What is posted across a state, by day, whole, with the time it was read. */
function postedSection(posted: StatePosts | null): string {
  const inner =
    posted === null
      ? `<p>${escapeHtml(pagesCopy.closedMissing)}</p>`
      : `${posted.days
          .map(({ day, entries }) =>
            entries.length === 0
              ? `<p>${escapeHtml(pagesFormat.nothingPosted(day))}</p>`
              : `<h3>${escapeHtml(format.day(day))}</h3>${dayList(entries)}`,
          )
          .join('')}${updatedLine(posted)}`;
  return `<section><h2>${escapeHtml(pagesCopy.whatsClosed)}</h2>${inner}</section>`;
}

export function statePage(state: StateEntry, css: string): string {
  const frame = {
    path: state.path,
    title: pagesFormat.stateTitle(state.name),
    description: pagesFormat.stateDescription(state.name),
    crumbs: [{ name: pagesCopy.schools, path: INDEX_PATH }],
    here: state.name,
  };
  const districts = state.districts
    .map((district) => listItem(district.path, district.name, [format.schools(district.schools)]))
    .join('');
  const body = [
    `<h1>${escapeHtml(pagesFormat.closingsIn(state.name))}</h1>`,
    answerLine(stateAnswer(state.posted, state.name, false)),
    AREA_BUTTON,
    postedSection(state.posted),
    state.privates.length === 0
      ? ''
      : `<p>${link(state.privatePath, pagesFormat.privateIn(state.name))}${escapeHtml(`${DOT}${format.schools(state.privates.length)}`)}</p>`,
    `<section><h2>${escapeHtml(pagesCopy.districts)}</h2><ul>${districts}</ul></section>`,
    state.others.length === 0
      ? ''
      : `<section><h2>${escapeHtml(pagesCopy.otherSchools)}</h2>${memberItems(state.others)}</section>`,
  ].join('');
  return page(
    { ...frame, jsonLd: pageLd('CollectionPage', frame.path, state.modified, null), body },
    css,
  );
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
    answerLine(stateAnswer(state.privatePosted, state.name, true)),
    postedSection(state.privatePosted),
    `<section><h2>${escapeHtml(pagesFormat.privateIn(state.name))}</h2>${memberItems(state.privates)}</section>`,
  ].join('');
  return page(
    { ...frame, jsonLd: pageLd('CollectionPage', frame.path, state.privateModified, null), body },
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
  };
  const body = [
    `<h1>${escapeHtml(pagesCopy.nearYou)}</h1>`,
    `<p>${escapeHtml(pagesCopy.nearYouLine)}</p>`,
    AREA_BUTTON,
    `<section><h2>${escapeHtml(pagesCopy.schoolsByState)}</h2><ul>${states.map((state) => listItem(state.path, state.name, [format.schools(state.schools)])).join('')}</ul></section>`,
  ].join('');
  return page({ ...frame, jsonLd: pageLd('CollectionPage', frame.path, null, null), body }, css);
}

/** The pages' one style sheet: the site's dark look, readable on a 360 px screen. */
export const PAGE_CSS = `:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0 auto;max-width:44rem;padding:16px;background:#000;color:#fff;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow-wrap:anywhere}
a{color:#fff}
header a{font-weight:600;text-decoration:none}
nav ol{display:flex;flex-wrap:wrap;gap:0 .5em;margin:8px 0 16px;padding:0;list-style:none;font-size:14px;color:#bbb}
nav li+li::before{content:"\\203A";margin-right:.5em}
nav a{color:#bbb}
h1{font-size:28px;line-height:1.2;margin:0 0 4px}
h2{font-size:18px;margin:24px 0 8px}
h3{font-size:16px;margin:16px 0 4px}
h4{font-size:14px;margin:12px 0 4px;color:#bbb}
main:not(.list)>${KIND_LINE},.at,.for,.key{color:#bbb}
.at{font-size:14px;margin-top:4px}
.for,.key{font-size:14px}
ul{padding-left:20px}
li{margin:4px 0}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:0}
dt{color:#bbb}
dd{margin:0}
main:not(.list)>${ANSWER_LINE},.answer{margin:12px 0}
.area a{display:inline-block;padding:10px 20px;border-radius:999px;background:#fff;color:#000;font-weight:600;text-decoration:none}
.map a,main:not(.list) a[href^="/?"]{display:inline-block;padding:8px 0;font-weight:600}
footer{margin-top:32px;padding-top:16px;border-top:1px solid #333;font-size:14px;color:#bbb}
`;
