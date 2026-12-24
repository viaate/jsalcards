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
import type { WaitInput } from './copy-chance.ts';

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
  liveMap: 'Live map',
  /** The button to the map on a page of many schools, which the map has no view of. */
  openMap: 'Open the live map',
  /** The button and the link a page for an address with none leads with. */
  findOnMap: 'Find your school on the live map',
  notFoundTools: 'For tools that read pages',
  privacy: 'Privacy',
  terms: 'Terms',
  privateSchools: 'Private schools',
  breadcrumb: 'Breadcrumb',
  latestStatus: 'Latest status',
  chance: 'Snow day chance',
  /** A page's section on its district's past winters, or a private school's own (history.ts). */
  pastWinters: 'Past winters',
  /** Under the snow usual here, where it is counted at a district's main schools alone. */
  mainOnly: 'This leaves out the district’s charter and online schools.',
  about: 'About the school',
  nearby: 'Schools nearby',
  address: 'Address',
  county: 'County',
  grades: 'Grades',
  students: 'Students',
  district: 'District',
  statusMissing: 'The latest status is on the live map.',
  chanceMissing: 'The chance of a snow day is on the live map.',
  /** In the chance's place where every day ahead has a posted status. */
  chanceDecided: 'A status is already posted, so there is no chance to show.',
  /** The same where a few of a place's schools have none yet. */
  chanceMostDecided:
    'Most schools here have a status posted. The page of each other school gives its chance.',
  /** In the chance's place where none is given yet and no day can be named (waiting). */
  chanceWaits: 'The next chance shows up here the day before school.',
  districts: 'Districts',
  counties: 'Counties',
  towns: 'Towns',
  town: 'Town',
  schoolsHere: 'Schools',
  privateHere: 'Private, charter and online schools',
  otherSchools: 'Other public schools',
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
  notFoundIntro: 'There is no page at this address.',
  notFoundEvery: 'Every state, district and school:',
});

export type PagesCopy = typeof pagesCopy;

/** What kind of place a county or town page is for. */
export type PlaceKind = 'county' | 'town';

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
  return 'More than 15 minutes old? Load the page again. A tool can add ?t= and the time to its address.';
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

/** A day with no row: "No closing, delay or remote day posted for Mon, Nov 30." */
function nothingPosted(day: string): string {
  return `No closing, delay or remote day posted for ${format.day(day)}.`;
}

/** Whose chance a day's is, where some of a place's schools have a status for it already. */
function chanceLead(day: string, partly: boolean): string {
  return `Chance of no school on ${format.day(day)}${partly ? ' where nothing is posted yet' : ''}`;
}

/** "Chance of no school on Tue, Dec 1: 4% · Delayed start: 2%". */
function chanceLine(day: string, noSchool: number, delay: number, partly = false): string {
  return `${chanceLead(day, partly)}: ${format.chance(noSchool)}${DOT}Delayed start: ${format.chance(delay)}`;
}

/**
 * When the next chance shows, in the chance's place, in the school panel's words
 * (copy-chance.ts waiting) with every day dated, as a page may be read later: "Most schools are on
 * winter break. Snow day chances are back Sun, Jan 3." or "The chance for Mon, Jan 11 shows up here
 * on Sun, Jan 10."
 */
function waiting({ schoolToday, day, shows, after }: WaitInput): string {
  if (after === null) {
    return `The chance for ${format.day(day)} shows up here on ${format.day(shows)}.`;
  }
  const chances = after === 'winter' ? 'Snow day chances are' : 'Chances of no school are';
  const back = `${chances} back ${format.day(shows)}`;
  if (schoolToday) return `${back}, after ${after} break.`;
  return `Most schools are ${after === 'winter' ? 'on winter break' : 'out for the summer'}. ${back}.`;
}

/**
 * A status on a day at some of a place's schools, with what they all say of it, if anything:
 * "Closed Mon, Jan 11: 43 of 45 schools", "Delayed start Mon, Jan 11 · 2-hour delay: 9 of 9 schools".
 */
function statusAmong(
  status: StatusKey,
  detail: string | null,
  day: string,
  n: number,
  of: number,
): string {
  if (n < 1 || n > of) throw new RangeError(`copy: ${String(n)} of ${String(of)} schools`);
  const said = detail === null ? '' : `${DOT}${detail}`;
  return `${statusOn(status, day)}${said}: ${format.number(n)} of ${format.schools(of)}`;
}

/**
 * A day's statuses in a list, where there are two or more: "Mon, Jan 11, of 12 schools: 5 closed,
 * 3 delayed", the total once and not in each.
 */
function statusesAmong(
  day: string,
  of: number,
  counts: readonly { readonly status: StatusKey; readonly schools: number }[],
): string {
  const said = counts.map(({ status, schools }) => `${format.number(schools)} ${AMONG[status]}`);
  return `${format.day(day)}, of ${format.schools(of)}: ${said.join(', ')}`;
}

/** A status after a count of schools. */
const AMONG: Readonly<Record<StatusKey, string>> = {
  closed: 'closed',
  delayed: 'delayed',
  remote: 'remote',
  earlyDismissal: 'dismissed early',
};

/** A district's chance in a list: "30% chance of no school Mon, Jan 11". */
function chanceIn(day: string, noSchool: number): string {
  return `${format.chance(noSchool)} chance of no school ${format.day(day)}`;
}

/**
 * The chances of a place's districts: "Chance of no school on Mon, Jan 11: from 4% to 30%, by
 * district". Where some of its schools have a status for the day already, it says whose it is.
 */
function chanceRange(
  day: string,
  low: number,
  high: number,
  by: 'district' | 'school',
  partly: boolean,
): string {
  const [least, most] = [format.chance(low), format.chance(high)];
  const lead = chanceLead(day, partly);
  return least === most ? `${lead}: ${least}` : `${lead}: from ${least} to ${most}, by ${by}`;
}

/** The kinds of winter day a page's past winters tell of (app/steps.ts CLASSES). */
const WINTER_DAYS = {
  advisory: 'winter advisory days',
  warning: 'storm warning days',
  cold: 'cold warning days',
} as const;

/** The snow usual on a kind of winter day here: "About 1.2 to 4.6 inches of snow is usual here on storm warning days." */
function usualSnow(
  usual: number,
  alone: number | null,
  days: 'advisory' | 'warning' | 'cold',
): string {
  const tenths = (inches: number): string => {
    if (!Number.isFinite(inches) || inches < 0)
      throw new RangeError('copy: an amount is 0 or more');
    return String(Math.round(inches * 10) / 10);
  };
  const most = tenths(usual);
  const least = alone === null ? most : tenths(alone);
  const said = least === most ? most : `${least} to ${most}`;
  return `About ${said} ${said === '1' ? 'inch' : 'inches'} of snow is usual here on ${WINTER_DAYS[days]}.`;
}

/** How many of a place's schools had any status this school year, by the season file's count. */
function seasonAmong(n: number, of: number, since: string | null): string {
  const when =
    since === null
      ? 'This school year'
      : `This school year, since ${format.dateTimeFormat('monthDay', 'UTC').format(format.parseLocalDate(since))}`;
  return `${when}: a closing, delay, remote day or early dismissal at ${format.number(n)} of ${format.schools(of)}.`;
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

/** "31 districts · 402 schools": what a county's or town's page covers. */
function placeHolds(districts: number, schools: number): string {
  return `${format.number(districts)} districts${DOT}${format.schools(schools)}`;
}

/** How many of a district's schools are in the place a page is for: "9 schools here". */
function schoolsHere(n: number): string {
  return `${format.schools(n)} here`;
}

/** A place with its state: "Johnson County, KS". */
function placeIn(name: string, state: string): string {
  return `${name}, ${state}`;
}

/** "Schools in California", "Schools in Los Angeles Unified". */
function schoolsIn(place: string): string {
  return `Schools in ${place}`;
}

/** A state's, county's or town's heading: "School closings in Johnson County, KS". */
function closingsIn(place: string): string {
  return `School closings in ${place}`;
}

/** "Private schools in California". */
function privateIn(state: string): string {
  return `Private schools in ${state}`;
}

/** A page's title: "Hollywood Senior High, Los Angeles, CA: closings and snow day chance | Snowlight". */
function schoolTitle(name: string, place: string): string {
  return `${name}, ${place}: closings and snow day chance | ${copy.appName}`;
}

/** Names that say by themselves that they are a district's or a school's. */
const SAYS_SCHOOL =
  /school|academ|district|charter|college|institut|learning|education|unified|union|elementary|high\b|prep|center|\b(?:[A-Z]*[IU]?SD|RE?-?\d+|BOCES|[MR]?SU|RSU|SAU|ESD|AOS)\b/iu;

/**
 * A district as people name it: "Jefferson County schools", where its name says no such word and
 * it has more than one.
 */
function districtLabel(name: string, schools: number): string {
  return schools < 2 || SAYS_SCHOOL.test(name) ? name : `${name} schools`;
}

/** "Los Angeles Unified, CA: closings, delays and snow day chance | Snowlight". */
function districtTitle(name: string, state: string, schools: number): string {
  return `${districtLabel(name, schools)}, ${state}: closings, delays and snow day chance | ${copy.appName}`;
}

/** "Johnson County, KS: school closings, delays and snow day chance | Snowlight". */
function placeTitle(name: string, state: string): string {
  return `${name}, ${state}: school closings, delays and snow day chance | ${copy.appName}`;
}

/** A county's or town's description: how many districts and schools, lasting facts only. */
function placeDescription(name: string, state: string, districts: number, schools: number): string {
  return `Is there school in ${name}, ${state}? Closings, delays and the chance of a snow day for its ${format.number(districts)} districts and ${format.schools(schools)}, updated through the day.`;
}

/** "California: school closings and snow day chances | Snowlight". */
function stateTitle(state: string): string {
  return `${state}: school closings, delays and snow day chances | ${copy.appName}`;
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
  return `Is ${name} in ${place} closed or delayed? Its latest status, the chance of a snow day and its past winters, updated through the day.`;
}

/** A district page's description. */
function districtDescription(name: string, state: string, schools: number): string {
  const which = schools === 1 ? 'its school' : `all ${format.schools(schools)}`;
  return `Is there school at ${districtLabel(name, schools)} in ${state}? Closings, delays and the chance of a snow day for ${which}, updated through the day.`;
}

/** A state page's description. */
function stateDescription(state: string): string {
  return `School closings, delays and the chance of a snow day for every school district in ${state}, by county, town and school, updated through the day.`;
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
  chanceLine,
  waiting,
  statusAmong,
  statusesAmong,
  chanceIn,
  chanceRange,
  seasonAmong,
  forecastFor,
  namesHeader,
  namesSplit,
  openOnMap,
  usualSnow,
  kindIn,
  districtIn,
  placeHolds,
  schoolsHere,
  placeIn,
  placeTitle,
  placeDescription,
  districtLabel,
  schoolsIn,
  closingsIn,
  privateIn,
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
