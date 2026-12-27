/**
 * The words of the school pages (tools/school-pages.ts): one page for each school on the map,
 * for each district and state, and the list of states, built as plain HTML with the site.
 * The same rules hold here as in src/copy.ts, and `npm run lint:copy` reads this file as the
 * site's copy (scripts/check-copy.mjs COPY_MODULES).
 *
 * A page is read hours or days after it is built, so nothing here says "today" or "tomorrow":
 * every status and every chance names its day, and the time it is as of.
 */

import { copy } from './copy.ts';
import { format } from './copy-format.ts';
import type { StatusKey } from './copy.ts';

/** Recursively freezes an object graph so no string can be changed at runtime. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

const DOT = ' · ';

export const pagesCopy = /* @__PURE__ */ deepFreeze({
  schools: 'Schools',
  schoolsByState: 'Schools by state',
  /** The list of states' own heading, and the line under it, over the button to /?near. */
  nearYou: 'School closings near you',
  nearYouLine: 'See which schools near you are closed, delayed or remote.',
  liveMap: 'Live map',
  privacy: 'Privacy',
  terms: 'Terms',
  privateSchools: 'Private schools',
  breadcrumb: 'Breadcrumb',
  latestStatus: 'Latest status',
  chance: 'Snow day chance',
  /** A page's section on its district's past winters, or a private school's own (history.ts). */
  pastWinters: 'Past winters',
  about: 'About the school',
  nearby: 'Schools nearby',
  address: 'Address',
  county: 'County',
  grades: 'Grades',
  students: 'Students',
  district: 'District',
  statusMissing: 'The latest status is on the live map.',
  chanceMissing: 'The chance of a snow day is on the live map.',
  districts: 'Districts',
  otherSchools: 'Other public schools',
  /** A state page's list of what is posted, and its words where the live file could not be read. */
  whatsClosed: 'What’s closed',
  closedMissing: 'What is closed is on the live map.',
  /** A district's and a school's section on the districts around it (near.ts). */
  nearHere: 'Near here',
  /** Under it, where some of those districts have something posted: of the rest. */
  nothingElseNear: 'No closing, delay or remote day posted for the others.',
  /** Over the schools whose county the directory does not give, in a list by county. */
  noCounty: 'No county listed',
  kind: {
    public: 'Public school',
    charter: 'Public charter school',
    virtual: 'Virtual school',
    private: 'Private school',
  },
  /** A name list's word for a school's kind: public (charter and virtual too) or private. */
  listKind: {
    public: 'Public',
    private: 'Private',
  },
  /** The site's page for an address it has no page at (404.html). */
  notFound: 'Page not found',
  notFoundIntro: 'There is no page at this address. To find a school’s page:',
  notFoundAll: 'Every state, district and school:',
});

/** The map's search field where /?near has no place to show (app/near-link.ts). */
export const nearCopy = /* @__PURE__ */ deepFreeze({
  typeTown: 'Type your town or ZIP code',
});

export type PagesCopy = typeof pagesCopy;

/** What kind of school a page is for. */
export type SchoolKind = keyof PagesCopy['kind'];

const zoneNames = new Map<string, Intl.DateTimeFormat>();

/** "Mon, Nov 30, 11:55 AM CST": an instant on a time zone's clock, with the zone's short name. */
function moment(instant: Date, timeZone: string): string {
  let named = zoneNames.get(timeZone);
  if (named === undefined) {
    named = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' });
    zoneNames.set(timeZone, named);
  }
  const parts = named.formatToParts(format.checkInstant(instant));
  const zone = format.part(parts, 'timeZoneName');
  return `${format.day(format.localDay(instant, timeZone))}, ${format.time(instant, timeZone)} ${zone}`;
}

/** Under a school page's build time, for a reader that may hold an old copy of the page. */
function builtNote(): string {
  return 'If this is more than 15 minutes old, load the page again with ?t= and the current time added to its address.';
}

/** The words before a school page's build time: "Page built Mon, Nov 30, 11:55 AM CST". */
function builtLead(): string {
  return 'Page built';
}

/** "Updated Mon, Nov 30, 11:55 AM CST". */
function updated(instant: Date, timeZone: string): string {
  return `${copy.live.updated} ${moment(instant, timeZone)}`;
}

/** The written words for "Updated" before the time, which a page writes in a time element. */
function updatedLead(): string {
  return copy.live.updated;
}

/** A school's status on a day, dated: "Closed Mon, Nov 30". */
function statusOn(status: StatusKey, day: string): string {
  return format.statusDated(status, day);
}

/** When a status was posted, dated: "Posted Mon, Nov 30, 5:12 AM CST". */
function posted(instant: Date, timeZone: string): string {
  return `${copy.detail.posted} ${moment(instant, timeZone)}`;
}

/** A school's status under a heading that names its day: "Closed", "Delayed start". */
function statusName(status: StatusKey): string {
  return copy.statusLine[status].on;
}

/** How many of a district's schools have a status, where not all do: "12 of 41 schools". */
function someSchools(some: number, all: number): string {
  return `${format.number(some)} of ${format.schools(all)}`;
}

/** A day with no row: "No closing, delay or remote day posted for Mon, Nov 30." */
function nothingPosted(day: string): string {
  return `No closing, delay or remote day posted for ${format.day(day)}.`;
}

/** Under the districts nearby, none with anything posted: "Nothing posted for these districts for Tue, Dec 1 or Wed, Dec 2." */
function nothingNear(days: readonly string[]): string {
  return `Nothing posted for these districts for ${days.map(format.day).join(' or ')}.`;
}

/** "Chance of no school on Tue, Dec 1: 4% · Delayed start: 2%". */
function chanceLine(day: string, noSchool: number, delay: number): string {
  return `Chance of no school on ${format.day(day)}: ${format.chance(noSchool)}${DOT}Delayed start: ${format.chance(delay)}`;
}

/**
 * What a school's forecast is for, by the one directory entry the page is for, in the facts the
 * page shows: "This forecast is for Hollywood Senior High as the federal school directory lists
 * it: one entry, grades 9–12, at 1521 N Highland Ave, Los Angeles, CA 90028." Each part only where
 * the directory gives it.
 */
function forecastFor(name: string, grades: string | null, address: string | null): string {
  const parts = ['one entry'];
  if (grades !== null) parts.push(`${grades.includes('–') ? 'grades' : 'grade'} ${grades}`);
  if (address !== null) parts.push(`at ${address}`);
  return `This forecast is for ${name} as the federal school directory lists it: ${parts.join(', ')}.`;
}

/** A name list's first line: "Schools in California whose names start with HO. Each line: ...". */
function namesHeader(state: string, key: string): string {
  return `Schools in ${state} whose names start with ${key.toUpperCase()}. Each line: name | city | grades | Public or Private | page`;
}

/** A long name list's first line, before the longer lists it is split into. */
function namesSplit(state: string, key: string): string {
  return `Schools in ${state} whose names start with ${key.toUpperCase()}, by their next letter or digit. Each line: a list and its address, or name | city | grades | Public or Private | page`;
}

/** An id file's first line: "Schools whose NCES ids start with 0622710. Each line: ...". */
function idsHeader(key: string): string {
  return `Schools whose NCES ids start with ${key}. Each line: NCES id | name | city, state | latest status · Updated time | snow day chance · Updated time | page`;
}

/**
 * A section's lines as an id file gives them, with their Updated time, as the page says it:
 * "Closed Tue, Dec 1 · Winter storm · Posted Tue, Dec 1, 5:10 AM CST · Updated Tue, Dec 1, 5:50 AM CST".
 */
function linesAsOf(lines: readonly string[], instant: Date, timeZone: string): string {
  return `${lines.join('; ')}${DOT}${updated(instant, timeZone)}`;
}

/** The 404 page's title. */
function notFoundTitle(): string {
  return `${pagesCopy.notFound} | ${copy.appName}`;
}

/** How the 404 page says to find a school by its name, at `site`. */
function notFoundByName(site: string): string {
  return `By name: ${site}/schools/<state>/names/<first two letters of the name>.txt, with the state’s two letters and the name’s first two letters or digits, all lower case. Each line ends with the school’s page.`;
}

/** How the 404 page says to find a school by its NCES id, at `site`. */
function notFoundById(site: string): string {
  return `By NCES id: ${site}/schools/ids/<first 7 digits of the id>.txt, or for a private school’s id, its first 5 characters. Each line gives the school’s latest status and snow day chance, and ends with its page.`;
}

/** "Open Hollywood Senior High on the live map". */
function openOnMap(name: string): string {
  return `Open ${name} on the live map`;
}

/** "Public school in Los Angeles, CA", "Private school in California". */
function kindIn(kind: SchoolKind, place: string): string {
  return `${pagesCopy.kind[kind]} in ${place}`;
}

/** "School district in California". */
function districtIn(state: string): string {
  return `School district in ${state}`;
}

/** "Schools in California", "Schools in Los Angeles Unified". */
function schoolsIn(place: string): string {
  return `Schools in ${place}`;
}

/** "Private schools in California". */
function privateIn(state: string): string {
  return `Private schools in ${state}`;
}

/** "All 783 schools in Los Angeles Unified". */
function allSchools(n: number, district: string): string {
  return `All ${format.schools(n)} in ${district}`;
}

/** A page's title: "Hollywood Senior High, Los Angeles, CA: closings and snow day chance | Snowlight". */
function schoolTitle(name: string, place: string): string {
  return `${name}, ${place}: closings and snow day chance | ${copy.appName}`;
}

/** "Los Angeles Unified, CA: school closings and snow day chance | Snowlight". */
function districtTitle(name: string, state: string): string {
  return `${name}, ${state}: school closings and snow day chance | ${copy.appName}`;
}

/** "California: school closings and snow day chances | Snowlight". */
function stateTitle(state: string): string {
  return `${state}: school closings and snow day chances | ${copy.appName}`;
}

/** "Private schools in California: closings and snow day chances | Snowlight". */
function privateTitle(state: string): string {
  return `${privateIn(state)}: closings and snow day chances | ${copy.appName}`;
}

/** The list of states' title. */
function indexTitle(): string {
  return `${pagesCopy.schoolsByState}: school closings and snow day chances | ${copy.appName}`;
}

/** A school page's description: lasting facts only, never a status or a chance. */
function schoolDescription(name: string, place: string): string {
  return `Is ${name} closed or delayed? Live status and the chance of a snow day for ${name} in ${place}, on the ${copy.appName} map.`;
}

/** A district page's description. */
function districtDescription(name: string, state: string, schools: number): string {
  return `School closings, delays and the chance of a snow day for the ${format.schools(schools)} of ${name} in ${state}, on the ${copy.appName} map.`;
}

/** A state page's description. */
function stateDescription(state: string): string {
  return `School closings, delays and the chance of a snow day for every school district in ${state}, on the ${copy.appName} map.`;
}

/** A state's private schools' description. */
function privateDescription(state: string): string {
  return `School closings, delays and the chance of a snow day for the private schools in ${state}, on the ${copy.appName} map.`;
}

/** The list of states' description. */
function indexDescription(schools: number): string {
  return `School closings, delays and the chance of a snow day for ${format.schools(schools)}, by state and district, on the ${copy.appName} map.`;
}

export const pagesFormat = /* @__PURE__ */ deepFreeze({
  moment,
  updated,
  updatedLead,
  builtLead,
  builtNote,
  statusOn,
  posted,
  nothingPosted,
  statusName,
  someSchools,
  nothingNear,
  chanceLine,
  forecastFor,
  namesHeader,
  namesSplit,
  openOnMap,
  kindIn,
  districtIn,
  schoolsIn,
  privateIn,
  allSchools,
  schoolTitle,
  districtTitle,
  stateTitle,
  privateTitle,
  indexTitle,
  schoolDescription,
  districtDescription,
  stateDescription,
  privateDescription,
  indexDescription,
});

export type PagesFormat = typeof pagesFormat;

/**
 * The words of the id files and the 404 page, apart from pagesFormat, so the school page's live
 * refresh (src/pages/live.ts), which bundles pagesFormat whole, carries none of them.
 */
export const lookupFormat = /* @__PURE__ */ deepFreeze({
  idsHeader,
  linesAsOf,
  notFoundTitle,
  notFoundByName,
  notFoundById,
});
