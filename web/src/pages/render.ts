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
import { format } from '../copy-format.ts';
import { pagesCopy, pagesFormat } from '../copy-pages.ts';
import type { SchoolKind } from '../copy-pages.ts';
import type { PastPart } from './history.ts';
import { byName } from './places.ts';
import type { PlaceEntry, PlaceLink } from './places.ts';
import type { Block } from './lines.ts';
import { INDEX_PATH } from './slug.ts';

/** The site's own address, which every canonical address starts with. */
export const SITE = 'https://snowlightmap.com';
const SITE_URL = `${SITE}/`;
const DOT = ' · ';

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
  /** When the page was built, on the school's clock, for a tool that may hold an old copy. */
  readonly built?: { readonly at: Date; readonly timeZone: string };
}

/** A JSON-LD block as a script element holds it, with no "</" to end it early. */
function jsonLdScript(data: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</gu, '\\u003c')}</script>`;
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

function link(path: string, text: string): string {
  return `<a href="${escapeHtml(path)}">${escapeHtml(text)}</a>`;
}

/**
 * A whole page, the same for every reader: it sends nobody on to the map, which a phone takes over
 * 10 s to show, but links it. `css` is the shared style sheet's address.
 */
function page(frame: Frame, css: string): string {
  const url = escapeHtml(`${SITE}${frame.same ?? frame.path}`);
  const title = escapeHtml(frame.title);
  const crumbs = [
    ...frame.crumbs.map((crumb) => `<li>${link(crumb.path, crumb.name)}</li>`),
    `<li aria-current="page">${escapeHtml(frame.here)}</li>`,
  ].join('');
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${title}</title>`,
    `<meta name="description" content="${escapeHtml(frame.description)}">`,
    `<link rel="canonical" href="${url}">`,
    '<link rel="icon" href="/favicon-32.v2.png" sizes="32x32" type="image/png">',
    `<link rel="stylesheet" href="${escapeHtml(css)}">`,
    frame.live === undefined
      ? ''
      : `<script src="${escapeHtml(frame.live.script)}" defer></script>`,
    jsonLdScript({
      '@context': 'https://schema.org',
      '@graph': [
        frame.jsonLd,
        ...(frame.crumbs.length === 0 ? [] : [crumbsLd(frame.crumbs, frame.here)]),
      ],
    }),
    '</head><body>',
    `<header>${link('/', copy.appName)}</header>`,
    `<nav aria-label="${escapeHtml(pagesCopy.breadcrumb)}"><ol>${crumbs}</ol></nav>`,
    `<main${frame.live?.attributes ?? ''}>${frame.body}</main>`,
    frame.built === undefined
      ? ''
      : `<p class="built">${escapeHtml(pagesFormat.builtLead())} <time datetime="${escapeHtml(isoOf(frame.built.at))}">${escapeHtml(pagesFormat.moment(frame.built.at, frame.built.timeZone))}</time></p><p class="built-note">${escapeHtml(pagesFormat.builtNote())}</p>`,
    `<footer>${[
      link(INDEX_PATH, pagesCopy.schoolsByState),
      link('/', pagesCopy.liveMap),
      link('/?privacy', pagesCopy.privacy),
      link('/?terms', pagesCopy.terms),
    ].join(DOT)}</footer>`,
    '</body></html>\n',
  ].join('');
}

/** "Updated <time>", in the block's own zone, the time element carrying the file's instant. */
function updatedLine(block: Block): string {
  const shown = pagesFormat.moment(block.at, block.timeZone);
  return `<p class="at">${escapeHtml(pagesFormat.updatedLead())} <time datetime="${escapeHtml(isoOf(block.at))}">${escapeHtml(shown)}</time></p>`;
}

/**
 * A section of dated lines, the chance's one plain reason where it has one, and their time, or
 * the words pointing to the live map; then `after`, a sentence that holds either way.
 */
function blockSection(
  heading: string,
  block: Block | null,
  missing: string,
  after: string | null = null,
  season: string | null = null,
): string {
  const reason = block?.reason ?? null;
  const inner =
    block === null
      ? `<p>${escapeHtml(missing)}</p>`
      : `<ul>${block.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>${
          reason === null ? '' : `<p class="reason">${escapeHtml(reason)}</p>`
        }${updatedLine(block)}`;
  const tail = [
    after === null ? '' : `<p class="for">${escapeHtml(after)}</p>`,
    season === null ? '' : `<p class="for season">${escapeHtml(season)}</p>`,
  ].join('');
  return `<section><h2>${escapeHtml(heading)}</h2>${inner}${tail}</section>`;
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
  return `<section><h2>${escapeHtml(pagesCopy.pastWinters)}</h2>${parts.join('')}</section>`;
}

/** A district in a list: how many schools, what is posted, and its chance where it has one. */
function districtItem(district: DistrictEntry, schools: string): string {
  const forecast = district.chance?.forecast;
  return listItem(
    district.same ?? district.path,
    district.name,
    [schools],
    [
      ...(district.status?.posted ?? []),
      ...(forecast === undefined ? [] : [pagesFormat.chanceIn(forecast.day, forecast.noSchool)]),
    ],
  );
}

/** The button to the map, or to the school or district on it. */
function mapLink(path: string, words: string): string {
  return `<p class="map">${link(path, words)}</p>`;
}

/** The button of a page of many schools: the map has no view of a state, a county or a town. */
const OPEN_MAP = mapLink('/', pagesCopy.openMap);

/** Links to places, one after another, in a section of their own; nothing for none. */
function placeLinks(heading: string, places: readonly PlaceLink[], id?: string): string {
  if (places.length === 0) return '';
  const links = places.map(({ path, name }) => link(path, name)).join(DOT);
  return `<section${id === undefined ? '' : ` id="${id}"`}><h2>${escapeHtml(heading)}</h2><p class="places">${links}</p></section>`;
}

/** A place or a school in a list: its name and a fact or two, and what is posted on lines below. */
function listItem(
  path: string,
  name: string,
  facts: readonly (string | null)[],
  posted: readonly string[] = [],
): string {
  const after = facts.flatMap((fact) => (fact === null ? [] : [escapeHtml(`${DOT}${fact}`)]));
  const below = posted.map((line) => ` <small>${escapeHtml(line)}</small>`);
  return `<li>${link(path, name)}${after.join('')}${below.join('')}</li>`;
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
  const kind = `${escapeHtml(pagesFormat.kindIn(school.kind, placeOf(school)))}${
    school.district === null || school.district.same !== undefined
      ? ''
      : `${DOT}${link(school.district.path, school.district.name)}`
  }`;
  const facts: [string, string][] = [];
  const address = addressLines(school);
  if (address.length > 0) facts.push([pagesCopy.address, address.map(escapeHtml).join('<br>')]);
  if (paths.town !== undefined) {
    facts.push([pagesCopy.town, link(paths.town.path, paths.town.name)]);
  }
  if (school.county !== null) {
    const county = paths.county;
    facts.push([
      pagesCopy.county,
      county === undefined ? escapeHtml(school.county) : link(county.path, county.name),
    ]);
  }
  const grades = gradesOf(school.grades);
  if (grades !== null) facts.push([pagesCopy.grades, escapeHtml(grades)]);
  if (school.enrollment !== null && school.enrollment > 0) {
    facts.push([pagesCopy.students, escapeHtml(format.number(school.enrollment))]);
  }
  if (school.district !== null) {
    const { path, name, same, schools } = school.district;
    facts.push([
      pagesCopy.district,
      same === undefined
        ? `${link(path, name)}${escapeHtml(`${DOT}${format.schools(schools)}`)}`
        : escapeHtml(name),
    ]);
  }
  const body = [
    `<h1>${escapeHtml(school.name)}</h1>`,
    `<p class="kind">${kind}</p>`,
    blockSection(
      pagesCopy.latestStatus,
      school.status,
      pagesCopy.statusMissing,
      null,
      school.season,
    ),
    mapLink(`/?school=${school.id}`, pagesFormat.openOnMap(school.name)),
    blockSection(
      pagesCopy.chance,
      school.chance,
      pagesCopy.chanceMissing,
      // Only beside a forecast: with none, "This forecast" would speak of nothing.
      school.chance?.forecast === undefined
        ? null
        : pagesFormat.forecastFor(
            school.name,
            grades,
            address.length === 0 ? null : address.join(', '),
          ),
    ),
    pastSection(school.past),
    facts.length === 0
      ? ''
      : `<section><h2>${escapeHtml(pagesCopy.about)}</h2><dl>${facts
          .map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${value}</dd>`)
          .join('')}</dl></section>`,
    school.nearby.length === 0
      ? ''
      : `<section><h2>${escapeHtml(pagesCopy.nearby)}</h2><ul>${school.nearby
          .map((near) => listItem(near.path, near.name, [near.town, format.miles(near.metres)]))
          .join('')}</ul></section>`,
  ].join('');
  return page(
    {
      ...frame,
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
              attributes: ` data-school="${String(school.index)}" data-district="${String(paths.live.district)}"`,
            },
          }),
    },
    paths.css,
  );
}

// Districts, states and the list of states ---------------------------------------------------

function memberItems(schools: readonly SchoolEntry[]): string {
  return `<ul>${schools
    .map((school) => listItem(school.path, school.name, [school.city], school.status?.posted))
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
    `<h1>${escapeHtml(district.name)}</h1>`,
    `<p class="kind">${escapeHtml([pagesFormat.districtIn(district.stateName), ...district.extra, format.schools(district.schools)].join(DOT))}</p>`,
    blockSection(
      pagesCopy.latestStatus,
      district.status,
      pagesCopy.statusMissing,
      null,
      district.season,
    ),
    mapLink(`/?district=${district.id}`, pagesFormat.openOnMap(district.name)),
    blockSection(pagesCopy.chance, district.chance, pagesCopy.chanceMissing),
    pastSection(district.past),
    `<section><h2>${escapeHtml(pagesFormat.schoolsIn(district.name))}</h2>${memberItems(district.members)}</section>`,
    placeLinks(pagesCopy.counties, counties),
    placeLinks(pagesCopy.towns, towns),
  ].join('');
  return page(
    {
      ...frame,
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
    `<h1>${escapeHtml(pagesFormat.closingsIn(state.name))}</h1>`,
    blockSection(pagesCopy.latestStatus, state.status, pagesCopy.statusMissing),
    OPEN_MAP,
    blockSection(pagesCopy.chance, state.chance, pagesCopy.chanceMissing),
    jumps.length < 2 ? '' : `<p class="places">${jumps.join(DOT)}</p>`,
    state.privates.length === 0
      ? ''
      : `<p>${link(state.privatePath, pagesFormat.privateIn(state.name))}${escapeHtml(`${DOT}${format.schools(state.privates.length)}`)}</p>`,
    placeLinks(pagesCopy.counties, state.counties, 'counties'),
    placeLinks(pagesCopy.towns, state.towns, 'towns'),
    `<section id="districts"><h2>${escapeHtml(pagesCopy.districts)}</h2><ul>${districts}</ul></section>`,
    state.others.length === 0
      ? ''
      : `<section><h2>${escapeHtml(pagesCopy.otherSchools)}</h2>${memberItems(state.others)}</section>`,
  ].join('');
  const modified = newestOf([state.status, state.chance]);
  return page(
    { ...frame, jsonLd: pageLd('CollectionPage', frame.path, modified, null), body },
    css,
  );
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
  const districts = place.districts
    .map(({ district, here }) => districtItem(district, pagesFormat.schoolsHere(here.length)))
    .join('');
  // Every school of a small place; in a large one its districts' pages list them.
  const inDistricts = place.districts.flatMap(({ here }) => here);
  const listed = place.schools.length <= PLACE_SCHOOLS_LISTED;
  const body = [
    `<h1>${escapeHtml(pagesFormat.closingsIn(name))}</h1>`,
    `<p class="kind">${escapeHtml(pagesFormat.placeHolds(place.districts.length, place.schools.length))}</p>`,
    blockSection(pagesCopy.latestStatus, status, pagesCopy.statusMissing),
    OPEN_MAP,
    blockSection(pagesCopy.chance, chance, pagesCopy.chanceMissing),
    `<section><h2>${escapeHtml(pagesCopy.districts)}</h2><ul>${districts}</ul></section>`,
    listed
      ? `<section><h2>${escapeHtml(pagesCopy.schoolsHere)}</h2>${memberItems([...inDistricts].sort(byName))}</section>`
      : '',
    place.others.length === 0
      ? ''
      : `<section><h2>${escapeHtml(pagesCopy.privateHere)}</h2>${memberItems(place.others)}</section>`,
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
    `<h1>${escapeHtml(pagesFormat.privateIn(state.name))}</h1>`,
    blockSection(pagesCopy.latestStatus, state.privateStatus, pagesCopy.statusMissing),
    OPEN_MAP,
    blockSection(pagesCopy.chance, state.privateChance, pagesCopy.chanceMissing),
    memberItems(state.privates),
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
  };
  // The one closings file every state's line is read from.
  const status = states.find((state) => state.status !== null)?.status ?? undefined;
  const body = [
    `<h1>${escapeHtml(pagesCopy.schoolsByState)}</h1>`,
    status === undefined ? '' : updatedLine(status),
    OPEN_MAP,
    `<ul>${states.map((state) => listItem(state.path, state.name, [format.schools(state.schools)], state.status?.posted)).join('')}</ul>`,
  ].join('');
  return page({ ...frame, jsonLd: pageLd('CollectionPage', frame.path, null, null), body }, css);
}

/** The pages' one style sheet: the site's dark look, readable on a 360 px screen. */
export const PAGE_CSS = `:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0 auto;max-width:44rem;padding:16px;background:#000;color:#fff;font:1rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow-wrap:anywhere}
a{color:#fff}
header a{font-weight:600;text-decoration:none}
nav ol{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 .5em;margin:8px 0 16px;padding:0;list-style:none;font-size:.875rem;color:#bbb}
nav li{margin:0}
nav li+li::before{content:"\\203A";margin-right:.5em}
nav a{color:#bbb}
h1{font-size:1.75rem;line-height:1.2;margin:0 0 4px}
h2{font-size:1.125rem;margin:24px 0 8px}
h3{font-size:1rem;margin:16px 0 4px}
.kind,.at,.for,.key{color:#bbb}
.at{font-size:.875rem;margin-top:4px}
.for,.key,small{font-size:.875rem}
small{display:block;color:#bbb}
ul{padding-left:20px}
li{margin:8px 0}
li>a,footer a,header a{display:inline-block;padding:4px 0}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:0}
dt{color:#bbb}
dd{margin:0}
.map a{display:inline-block;padding:10px 18px;border:1px solid #fff;border-radius:24px;background:#fff;color:#000;font-weight:600;text-decoration:none}
.map{margin:20px 0}
.places{line-height:2.25}
.places a{display:inline-block}
.built,.built-note{margin:24px 0 0;font-size:.875rem;color:#bbb}
.built-note{margin-top:4px}
footer{margin-top:32px;padding-top:16px;border-top:1px solid #333;font-size:.875rem;color:#bbb}
header+main{margin-top:16px}
@media print{:root{color-scheme:light}body,a,.map a{background:#fff;color:#000}.map a{border-color:#000}small,.kind,.at,.for,.key,nav ol,nav a,dt,.built,.built-note,footer{color:#444}}
`;
