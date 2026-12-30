/**
 * The words of the school pages (tools/school-pages.ts): one page for each school on the map,
 * for each district and state, and the list of states, built as plain HTML with the site.
 * The same rules hold here as in src/copy.ts, and `npm run lint:copy` reads this file as the
 * site's copy (scripts/check-copy.mjs COPY_MODULES).
 *
 * A page is read hours or days after it is built, so nothing on it says "today" or "tomorrow":
 * every status and every chance names its day, and the time it is as of. Only a title and a
 * description do, which say what the page is for, never what is so.
 */

import { copy } from './copy.ts';
import { format } from './copy-format.ts';
import { ASK, SITE } from './pages/slug.ts';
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
  nearYou: 'School closings and delays near you',
  nearYouLine: 'See which schools near you are closed, delayed or remote.',
  liveMap: 'Live map',
  /** To /snow-day-chance/ (copy-snow-day.ts), from the lists and /about/. */
  snowDays: 'Snow day chances',
  privacy: 'Privacy',
  terms: 'Terms',
  privateSchools: 'Private schools',
  breadcrumb: 'Breadcrumb',
  latestStatus: 'Latest status',
  chance: 'Snow day chance',
  /** A page's section on its district's past winters, or a private school's own (history.ts). */
  pastWinters: 'Past winters',
  about: 'About the school',
  aboutDistrict: 'About the district',
  nearby: 'Schools nearby',
  address: 'Address',
  county: 'County',
  counties: 'Counties',
  town: 'Town',
  towns: 'Towns',
  grades: 'Grades',
  students: 'Students',
  district: 'District',
  statusMissing: 'The latest status is on the live map.',
  chanceMissing: 'The chance of a snow day is on the live map.',
  /** What a state's page folds away at its end, and its private schools' page: every page of it. */
  districts: 'All districts',
  allPrivate: 'All private schools',
  otherSchools: 'Other public schools',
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

/**
 * Under a school page's build time, for a person who may hold an old copy of the page. How an AI
 * tool gets a new copy is in /llms.txt (pages/site-files.ts LLMS_FRESH).
 */
function builtNote(): string {
  return 'The live map may be newer than this page.';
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
 * Once on a page with a chance, the words in its place or a closing, after the Updated time: the day
 * after which nothing on a copy of it is right any more, so that one read later is never told as
 * today's. "After Tue, Dec 1, this copy is old: open this page again." It can be old long before: a
 * page changes whenever something is posted (/llms.txt, pages/site-files.ts LLMS_OLD).
 */
function oldAfter(day: string): string {
  return `After ${format.day(day)}, this copy is old: open this page again.`;
}
/** The same after the time in the "Updated" line, or nothing where the block has no such day. */
function thenOld(day: string | undefined): string {
  return day === undefined ? '' : `. ${oldAfter(day)}`;
}

/**
 * Which school a chance is for, so nobody takes it for another of the same name, in the facts the
 * page shows: "This chance is for Hollywood Senior High, grades 9–12, at 1521 N Highland Ave, Los
 * Angeles, CA 90028." Each part only where the directory gives it.
 */
function forecastFor(name: string, grades: string | null, address: string | null): string {
  const parts = [name];
  if (grades !== null) parts.push(`${grades.includes('–') ? 'grades' : 'grade'} ${grades}`);
  if (address !== null) parts.push(`at ${address}`);
  return `This chance is for ${parts.join(', ')}.`;
}

/** A name list's first line: "Schools in California whose names start with HO. Each line: ...". */
function namesHeader(state: string, key: string): string {
  return `Schools in ${state} whose names start with ${key.toUpperCase()}. Each line: name | city | grades | Public or Private | page`;
}

/** A long name list's first line, before the longer lists it is split into. */
function namesSplit(state: string, key: string): string {
  return `Schools in ${state} whose names start with ${key.toUpperCase()}, by their next letter or digit. Each line: a list and its address, or name | city | grades | Public or Private | page`;
}

/** An id file's first line: "Schools whose NCES ids start with 0622710. Each line: ... When a line’s day is over, ...". */
function idsHeader(key: string): string {
  return `Schools whose NCES ids start with ${key}. Each line: NCES id | name | city, state | latest status · Updated time | snow day chance · Updated time | page. When a line’s day is over, this copy is old: open this list again.`;
}

/**
 * A section's lines as an id file gives them, with their Updated time, as the page says it:
 * "Closed Tue, Dec 1 · Winter storm · Posted Tue, Dec 1, 5:10 AM CST · Updated Tue, Dec 1, 5:50 AM CST".
 */
function linesAsOf(lines: readonly string[], instant: Date, timeZone: string): string {
  return `${lines.join('; ')}${DOT}${updated(instant, timeZone)}`;
}

/** The site's page for an address it has no page at (404.html): its heading, and its title. */
const NOT_FOUND = 'Page not found';

/** The 404 page's title. */
function notFoundTitle(): string {
  return `${NOT_FOUND} | ${copy.appName}`;
}

/** The first line of a letter's list: "Schools and districts in California whose names start with S. ...". */
function letterHeader(state: string, letter: string): string {
  return `Schools and districts in ${state} whose names start with ${letter.toUpperCase()}. Each line: the next letter and the list with those names, or a name | its page`;
}

/** The first line of a list of districts alone. */
function districtsHeader(state: string, key: string): string {
  return `Districts in ${state} whose names start with ${key.toUpperCase()}. Each line: name | page`;
}

/** A line of a letter's list: "SA schools: https://...", "SA districts: https://...". */
function letterLine(key: string, districts: boolean, address: string): string {
  return `${key.toUpperCase()} ${districts ? 'districts' : 'schools'}: ${address}`;
}

/** How the 404 page says to find a school by its name, at `site`. */
function notFoundByName(site: string): string {
  return `By name: ${site}/schools/<state>/names/<first two letters of the name>.txt, with the state’s two letters and the name’s first two letters or digits. Use small letters only, like ${site}/schools/ca/names/ho.txt. Each line has the school’s page.`;
}

/** How the 404 page says to find a school by its NCES id, at `site`. */
function notFoundById(site: string): string {
  return `By NCES id: ${site}/schools/ids/<first 7 digits of the id>.txt, or for a private school’s id, its first 5 characters, where a letter can be capital or small. Each line gives the school’s latest status and snow day chance, and ends with its page.`;
}

/** "Open Hollywood Senior High on the live map". */
function openOnMap(name: string): string {
  return `Open ${name} on the live map`;
}

/** "Public school in Los Angeles, CA", "Private school in California". */
function kindIn(kind: SchoolKind, place: string): string {
  return `${pagesCopy.kind[kind]} in ${place}`;
}

/** "School district in Los Angeles, CA", "School district in California". */
function districtIn(place: string): string {
  return `School district in ${place}`;
}

/** What each status says of a school or a district in a sentence: for one, and for several. */
const HAS: Readonly<Record<StatusKey, readonly [one: string, several: string]>> = {
  closed: ['is closed', 'are closed'],
  delayed: ['has a delayed start', 'have a delayed start'],
  remote: ['has a remote day', 'have a remote day'],
  earlyDismissal: ['has an early dismissal', 'have an early dismissal'],
};

/** A day as a page's first sentence gives it: what is posted, and for how many where not for all. */
interface AnswerDay {
  readonly day: string;
  readonly status: StatusKey | null;
  readonly some?: readonly [some: number, all: number];
}

/** "Tue, Dec 1", "Tue, Dec 1 or Wed, Dec 2". */
function orDays(days: readonly string[]): string {
  return days.map(format.day).join(' or ');
}

/**
 * A page's first sentence: whether the school or the district is closed, with its day, and one
 * more for the next day it speaks of: "Alder Valley is closed Tue, Dec 1. It has no closing, delay
 * or remote day posted for Wed, Dec 2."; "1 of 5 schools in Alder Valley is closed Tue, Dec 1."
 * Two days at most: the lines under it give the rest.
 */
function answer(name: string, days: readonly AnswerDay[]): string {
  const two = days.slice(0, 2);
  // "Bath Community Schools are closed", "Alder Valley is closed".
  const several = /\bschools$/iu.test(name);
  const none = `${several ? 'have' : 'has'} no closing, delay or remote day posted for`;
  if (two.every(({ status }) => status === null)) {
    return `${name} ${none} ${orDays(two.map(({ day }) => day))}.`;
  }
  return two
    .map(({ day, status, some }, i) => {
      if (some !== undefined && status !== null) {
        const [count, all] = some;
        return `${someSchools(count, all)} ${i === 0 ? `in ${name}` : 'there'} ${HAS[status][count === 1 ? 0 : 1]} ${format.day(day)}.`;
      }
      const who = i === 0 ? name : several ? 'They' : 'It';
      const has = status === null ? none : HAS[status][several ? 1 : 0];
      return `${who} ${has} ${format.day(day)}.`;
    })
    .join(' ');
}

/** "Private school closings in California". */
function privateClosingsIn(state: string): string {
  return `Private school closings in ${state}`;
}

/** "Schools in California", "Schools in Los Angeles Unified". */
function schoolsIn(place: string): string {
  return `Schools in ${place}`;
}

/** "All 783 schools in Los Angeles Unified". */
function allSchools(n: number, district: string): string {
  return `All ${format.schools(n)} in ${district}`;
}

/** A page's title: "Hollywood Senior High, Los Angeles, CA: closings and snow day chance | Snowlight". */
function schoolTitle(name: string, place: string): string {
  return `${name}, ${place}: closings and snow day chance | ${copy.appName}`;
}

/**
 * "Los Angeles Unified, CA: school closings today and tomorrow, snow day chance | Snowlight", its
 * town in the place where its name does not say it; a name with "School" in it is not told
 * "school" again: "Bath Community Schools, MI: closings today and tomorrow, snow day chance".
 */
function districtTitle(name: string, place: string): string {
  const closings = /\bschools?\b/iu.test(name) ? 'closings' : 'school closings';
  return `${name}, ${place}: ${closings} today and tomorrow, snow day chance | ${copy.appName}`;
}

/** "Private school closings in California today and tomorrow | Snowlight". */
function privateTitle(state: string): string {
  return `${privateClosingsIn(state)} today and tomorrow | ${copy.appName}`;
}

/** A school page's description: lasting facts only, never a status or a chance. */
function schoolDescription(name: string, place: string): string {
  return `Is ${name} closed or delayed? Live status and the chance of a snow day for ${name} in ${place}, on the ${copy.appName} map.`;
}

/** A district page's description. */
function districtDescription(name: string, state: string, schools: number): string {
  return `Is ${name} closed today or tomorrow? Closings, delays and the chance of a snow day for its ${format.schools(schools)} in ${state}, and what is closed near it.`;
}

/** A state page's description. */
function stateDescription(state: string): string {
  return `Which schools in ${state} are closed today or tomorrow? Every district and private school with a closing, delay or remote day posted.`;
}

/** A state's private schools' description. */
function privateDescription(state: string): string {
  return `Which private schools in ${state} are closed today or tomorrow? Each one with a closing, delay or remote day posted.`;
}

/** The list of states' description. */
function indexDescription(schools: number): string {
  return `Which schools near you are closed today or tomorrow? Closings, delays and the chance of a snow day for ${format.schools(schools)}, on a map and by state.`;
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
  answer,
  privateClosingsIn,
  someSchools,
  nothingNear,
  chanceLine,
  thenOld,
  forecastFor,
  openOnMap,
  kindIn,
  districtIn,
  schoolsIn,
  allSchools,
  schoolTitle,
  districtTitle,
  privateTitle,
  schoolDescription,
  districtDescription,
  stateDescription,
  privateDescription,
  indexDescription,
});

export type PagesFormat = typeof pagesFormat;

/** What the schools of a name list have posted, over them (namesPosted). */
export interface NamesPosted {
  readonly state: string;
  /** The letters their names start with. */
  readonly key: string;
  readonly schools: number;
  /** How many of them have something posted. */
  readonly posted: number;
  readonly days: readonly string[];
  readonly at: Date;
  readonly timeZone: string;
}

/**
 * A name list's second line: "As of Tue, Dec 1, 5:50 AM CST: none of the 12 schools in Kansas whose
 * names start with AL has a closing, delay or remote day posted for Tue, Dec 1. Some closings can be
 * missing, so check with the school." Where some have one, it stands at the end of their own lines.
 */
function namesPosted({ state, key, schools, posted, days, at, timeZone }: NamesPosted): string {
  const letters = key.toUpperCase();
  const of = `the ${format.schools(schools)} in ${state} whose names start with ${letters}`;
  const one =
    schools === 1 ? `the one school in ${state} whose name starts with ${letters} has` : null;
  const on = days.map((day) => format.day(day)).join(' or ');
  const others = posted === schools ? '' : `. The other schools have nothing posted for ${on}`;
  const said =
    posted === 0
      ? `${one === null ? `none of ${of} has a` : `${one} no`} closing, delay or remote day posted for ${on}`
      : `${one ?? `${format.number(posted)} of ${of} ${posted === 1 ? 'has' : 'have'}`} a closing or another change posted. It is at the end of the school’s line, with its day${others}`;
  return `As of ${moment(at, timeZone)}: ${said}. Some closings can be missing, so check with the school.`;
}

/**
 * The words of the lists by id and by name and of the 404 page, apart from pagesFormat, so the school page's live
 * refresh (src/pages/live.ts), which bundles pagesFormat whole, carries none of them.
 */
export const lookupFormat = /* @__PURE__ */ deepFreeze({
  /** A name list's word for a school's kind: public (charter and virtual too) or private. */
  listKind: {
    public: 'Public',
    private: 'Private',
  },
  notFound: NOT_FOUND,
  notFoundIntro:
    'There is no page at this address. You can find your school on the live map, or by its state.',
  /** Above the two address patterns (notFoundByName and notFoundById). */
  notFoundTools: 'For apps and other tools:',
  idsHeader,
  oldAfter,
  namesHeader,
  namesSplit,
  namesPosted,
  /** The same line where the closings, or the schools' clocks (in the forecast), could not be read. */
  namesUnread: `This list can’t say what is posted right now. The latest is on the live map: ${SITE}/`,
  /** A name list's third line, where chances are given; else it says when the next one shows. */
  namesChance: 'Each school’s page has its chance of a snow day.',
  linesAsOf,
  notFoundTitle,
  letterHeader,
  districtsHeader,
  letterLine,
  /** The second line of both: a list with no word on closings was read as "nothing is posted". */
  letterStatus: 'What is posted is on each page, not in this list.',
  /** How it says to ask about one school (docs/ask.md). */
  notFoundAsk: `By name, with the answer in plain words: ${ASK}?q= with its name and state at the end, and a plus sign for each space.`,
  notFoundByName,
  notFoundById,
});

/**
 * How to find a school, at the foot of /schools/ (render.ts indexPage), and what the 404 page's
 * finder offers (site-files.ts notFoundFinder). Apart from pagesCopy, which every school page's
 * live refresh bundles: a word more there would give all 118,000 of them another script to name.
 */
export const findCopy = /* @__PURE__ */ deepFreeze({
  heading: 'How to find a school',
  /** At the top of /schools/: a link, and the address with a name in it. */
  askOne: 'Ask about one school',
  askAt: `Put its name and state at the end of this address: ${ASK}?q= with a plus sign for each space.`,
  pick: 'Pick a state, then a district, to see its schools. Each school has its own page, with its latest status and its chance of no school.',
  address: 'A school’s address ends with an id number, so take it from a list and never guess it.',
  tools:
    'Apps and other tools can find it in a plain list, by the state and the first two letters of the name. Here are one school, one such list and the guide:',
  guide: 'Guide for apps and other tools',
  /** On a school's and a district's page, after what it is and where: its own answer at /ask. */
  latest: 'Ask for its latest',
  /** Over the pages the finder offers, and over one alone. */
  mean: 'Did you mean one of these?',
  meanOne: 'Did you mean this one?',
});

/** The list of names shown as the example at the foot of /schools/: "Schools in California that start with “ho”". */
function findListIn(state: string, start: string): string {
  return `Schools in ${state} that start with “${start}”`;
}

export const findFormat = /* @__PURE__ */ deepFreeze({ listIn: findListIn });

/** What each status is called where districts and schools with it are counted: "10 closed". */
const COUNTED: Readonly<Record<StatusKey, string>> = {
  closed: 'closed',
  delayed: 'delayed',
  remote: 'remote',
  earlyDismissal: 'out early',
};

/** What a day's list holds, in its first sentence: one of the kind, and several. */
const KINDS: Readonly<Record<StatusKey, readonly [one: string, several: string]>> = {
  closed: ['a closing', 'closings'],
  delayed: ['a delay', 'delays'],
  remote: ['a remote day', 'remote days'],
  earlyDismissal: ['an early dismissal', 'early dismissals'],
};

/** What it says instead of three kinds or four, whose names would be a line: a closing is named. */
const CLOSINGS_AND_MORE = ['a closing and other changes', 'closings or other changes'] as const;

/** The same where nothing is closed, and instead of the two longest kinds. */
const MANY_KINDS = 'schedule changes';

/** "Tue, Dec 1" as one piece, so no line of a large sentence ends inside it. */
function wholeDay(day: string): string {
  return format.day(day).replace(/ /gu, '\u00a0');
}

/** How many of a county's or a state's districts and schools have a status: "10 closed", "2 out early". */
function counted(n: number, status: StatusKey): string {
  return `${format.number(n)} ${COUNTED[status]}`;
}

/** A district's status in a list where fewer than half its schools have it: "1 of 12 closed". */
function someOf(some: number, all: number, status: StatusKey): string {
  return `${format.number(some)} of ${counted(all, status)}`;
}

/**
 * A state's first sentence for a day with something posted, and its private schools', with only
 * the kinds that are posted: "60 districts and 3 private schools have closings or delays Tue, Dec
 * 1."; "1 school has a closing Tue, Dec 1." `privates` where every one of `schools` is private.
 */
function dayPosted(
  day: string,
  of: { readonly districts: number; readonly schools: number },
  kinds: readonly StatusKey[],
  privates: boolean,
): string {
  const count = (n: number, one: string): string[] =>
    n === 0 ? [] : [`${format.number(n)} ${n === 1 ? one : `${one}s`}`];
  const who = [
    ...count(of.districts, 'district'),
    ...count(of.schools, privates ? 'private school' : 'school'),
  ];
  const one = of.districts + of.schools === 1;
  const longest = kinds.length === 2 && !kinds.includes('closed') && !kinds.includes('delayed');
  const what =
    kinds.length > 2 && kinds.includes('closed')
      ? CLOSINGS_AND_MORE[one ? 0 : 1]
      : kinds.length > 2 || (longest && !one)
        ? MANY_KINDS
        : kinds.map((kind) => KINDS[kind][one ? 0 : 1]).join(one ? ' and ' : ' or ');
  return `${who.join(' and ')} ${one ? 'has' : 'have'} ${what} ${wholeDay(day)}.`;
}

/** The same with nothing posted: "No closings or delays posted for Mon, Dec 28." */
function dayClear(day: string, privates: boolean): string {
  return `No ${privates ? 'private school ' : ''}closings or delays posted for ${wholeDay(day)}.`;
}

/**
 * The words of the lists (a state's page, its private schools' and /schools/), apart from
 * pagesFormat for the same reason: a school's page shows none of them.
 */
export const listFormat = /* @__PURE__ */ deepFreeze({ counted, someOf, dayPosted, dayClear });

/** "School closings and delays in California". */
function stateHeading(state: string): string {
  return `School closings and delays in ${state}`;
}

/** "School closings and delays in California today and tomorrow | Snowlight". */
function stateTitle(state: string): string {
  return `${stateHeading(state)} today and tomorrow | ${copy.appName}`;
}

/** The list of states' title: "School closings and delays near you, by state | Snowlight". */
function indexTitle(): string {
  return `${pagesCopy.nearYou}, by state | ${copy.appName}`;
}

/**
 * How many of a state's districts are closed or delayed, by when, in one line somebody can quote,
 * and how they are counted: "12 districts closed and 4 delayed Tue, Dec 1, posted by 6:40 AM CST. A
 * district counts when at least half of its schools have it." Never "all": more can come.
 */
function stateDistricts(said: {
  readonly closed: number;
  readonly delayed: number;
  readonly day: string;
  readonly at: Date;
  readonly timeZone: string;
}): string {
  const { closed, delayed, day, at, timeZone } = said;
  const districts = (n: number): string => (n === 1 ? 'district' : 'districts');
  const counts = [
    closed > 0 ? `${format.number(closed)} ${districts(closed)} closed` : '',
    delayed > 0
      ? `${format.number(delayed)} ${closed > 0 ? '' : `${districts(delayed)} `}delayed`
      : '',
  ].filter((part) => part !== '');
  // The time alone where it was read on the day itself, else its day too.
  const read = moment(at, timeZone);
  const by = format.localDay(at, timeZone) === day ? read.split(', ').at(-1) : read;
  return `${counts.join(' and ')} ${format.day(day)}, posted by ${by ?? read}. A district counts when at least half of its schools have it.`;
}

/** What nothing found yet does not rule out. */
const MORE_CAN = 'Some closings can be missing, and more can be posted at any time.';

/** Under it, of everyone else in the state. */
function stateOthers(state: string): string {
  return `Snowlight has found nothing so far for the other schools and districts in ${state}. ${MORE_CAN}`;
}

/** "Highest snow day chance in Kansas: 64% Wed, Dec 2, in Alder Valley."; `where` null names no one. */
function stateHighest(state: string, noSchool: number, day: string, where: string | null): string {
  return `Highest snow day chance in ${state}: ${format.chance(noSchool)} ${format.day(day)}${where === null ? '' : `, in ${where}`}.`;
}

/** Near the top of a state's page, which lists districts: how to find one school by its name. */
function stateAskOne(state: string): string {
  return `Ask about one school in ${state}`;
}
/** After that link: the address with a name in it, and the lists under it. */
function stateAskAt(code: string): string {
  return `Put its name at the end of this address: ${ASK}?state=${code.toLowerCase()}&q= with a plus sign for each space. Or open the list with the first two letters of its name.`;
}
/** After that, before the address with one of the state's schools in it. */
const ASK_FOR_EXAMPLE = 'For example:';

/** The words of the states' pages and their list alone, apart from pagesFormat as listFormat is. */
export const stateFormat = /* @__PURE__ */ deepFreeze({
  heading: stateHeading,
  /** Over the lists by one letter, before all that is posted. */
  byLetter: 'Schools and districts by the first letter',
  title: stateTitle,
  indexTitle,
  districts: stateDistricts,
  others: stateOthers,
  more: MORE_CAN,
  highest: stateHighest,
  askOne: stateAskOne,
  askAt: stateAskAt,
  askExample: ASK_FOR_EXAMPLE,
  /** Over the lists by name, two letters each. */
  byName: 'Schools by the first two letters of their names',
  /** The row to the map on a state's page, where the live file could not be read. */
  closedOnMap: 'See what’s closed on the live map',
  /** Under the counties of a day, of the state's others; and on its private schools' page. */
  otherCounties: 'Nothing posted in the other counties.',
  otherCountiesPrivate: 'Nothing posted for private schools in the other counties.',
  /** On /schools/, over the states with nothing posted, under those with something. */
  otherStates: 'Other states',
});
