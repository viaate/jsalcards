/**
 * "Is this school closed, and what is its chance of a snow day": one question in, the answer out
 * (docs/ask.md). The text finds its schools and districts (finder.ts); what is posted for them comes
 * from live/closings.json and their chance from their part of the forecast, the files the site's own
 * pages are made from, by the API's code (open/), never from the words of a page.
 *
 * Every answer is typed, and has one sentence ready to be read out. It never says that a school is
 * open, nor a chance of 0%: a list that names nobody is "no closing posted", and where there is no
 * chance it says why and when the next one comes. It speaks of today and of tomorrow, each by its
 * date, whichever was asked for.
 */
import { isSchoolDay, nextChance } from '../../web/src/data/school-calendar.ts';
import { MAP_DAY_TURN, regionOf } from '../../web/src/data/map-day.ts';
import { partOf } from '../../web/src/data/open-address.ts';
import { districtPath, schoolPath } from '../../web/src/pages/slug.ts';
import type { Entry } from '../../web/src/search/find-format.ts';
import { stateNamed } from '../../web/src/search/said.ts';
import { STATES } from '../../web/src/search/states.ts';
import type { ClosingsFile, PredictionsFile } from '../../web/src/types/generated';
import { addDays, localDate, localMinute, zonedIso } from './days';
import {
  SITE,
  Unreadable,
  readAtOf,
  reportOn,
  reportOver,
  type Counts,
  type Runs,
} from './open/answer';
import { TOO_OLD, outlookAt, percent, type Outlook, type Place } from './open/chance';
import { OpenError } from './open/errors';
import { plainGrades } from './open/find';
import type { Finding } from './finder';
import { Reader, chancesOf, closingsOf, readPlaces, type Placed } from './open/source';
import { isOutside, zoneOf } from './open/zones';

/** The longest a state's name is read. */
const STATE_MOST = 40;
/** The most schools and districts one answer tells of. */
export const MATCHES = 8;
/** The most parts of the forecast one answer reads: 80 KB each, over a millisecond of the ten. */
const PARTS = 2;
/** The most whose whole answers go in the one sentence. */
const SENTENCES = 3;

export type StatusCode =
  | 'none_posted'
  | 'closed'
  | 'delayed'
  | 'remote'
  | 'early_dismissal'
  | 'some_schools'
  | 'no_report';

export type WhyNone =
  | 'closing_posted'
  | 'winter_break'
  | 'summer_break'
  | 'weekend'
  | 'not_a_school_day'
  | 'not_made_yet'
  | 'not_read';

interface Posted {
  readonly code: StatusCode;
  readonly for_date: string;
  readonly text: string;
}

export interface Status extends Posted {
  /** When the closings lists were last read, and the same in words. Null where they could not be. */
  readonly updated_at: string | null;
  readonly updated_text: string | null;
  /** When the closing was first seen, why, and by how long a delay is or when the day ends. */
  readonly posted_at: string | null;
  readonly reason: string | null;
  readonly delay_minutes: number | null;
  readonly time: string | null;
  /** The other one of today and tomorrow, and every further day something is posted for. */
  readonly other_days: readonly Posted[];
}

export interface Chance {
  readonly available: boolean;
  /** The snow day chance of that day: whole, never 0 and never 100. */
  readonly percent: number | null;
  readonly for_date: string | null;
  readonly updated_at: string | null;
  readonly reason: WhyNone | null;
  /** The day the next chance first shows, and the school day it is for. */
  readonly next_available_date: string | null;
  readonly next_for_date: string | null;
  /** In words, with tomorrow's too where `for_date` is today and both are there. */
  readonly text: string;
}

export interface Answered {
  readonly kind: 'school' | 'district';
  readonly name: string;
  readonly city: string | null;
  readonly state: string;
  readonly grades: string | null;
  readonly id: string;
  readonly url: string;
  readonly status: Status;
  readonly chance: Chance;
  readonly answer: string;
}

export interface Asked {
  /**
   * one, several (none is picked: ask which, but all that share one town are meant), close (no such
   * name; these come nearest), none.
   */
  readonly match: Placed['finding']['match'];
  /** How many fit equally well; `matches` has the first eight of them. */
  readonly match_count: number;
  readonly matches: readonly Answered[];
  readonly answer: string;
}

// --- Words -----------------------------------------------------------------------------------

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** "Mon, Jan 4". */
export function dayText(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  return `${DAYS[at.getUTCDay()]!}, ${MONTHS[at.getUTCMonth()]!} ${at.getUTCDate()}`;
}

/** "2:05 PM", from minutes since midnight. */
export function clockText(minute: number): string {
  const hour = Math.floor(minute / 60);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

const CLOCKS: Readonly<Record<ReturnType<typeof regionOf>, string>> = {
  eastern: 'Eastern',
  central: 'Central',
  mountain: 'Mountain',
  arizona: 'Arizona',
  pacific: 'Pacific',
  alaska: 'Alaska',
  hawaii: 'Hawaii',
  other: 'local',
};
/**
 * "2:05 PM Eastern time on Tue, Dec 29". The clock has its name: it is the place's own, or, where
 * the forecast was not read, the one most of its state keeps, and then "local time" would be false.
 */
const momentText = (at: number, zone: string): string =>
  `${clockText(localMinute(at, zone))} ${CLOCKS[regionOf(zone)]} time on ${dayText(localDate(at, zone))}`;

const STATUS_TEXT: Readonly<Record<StatusCode, string>> = {
  none_posted: 'No closing or delay posted so far',
  closed: 'Closed',
  delayed: 'Delayed start',
  remote: 'Remote day',
  early_dismissal: 'Early dismissal',
  some_schools: 'Some schools closed or delayed',
  no_report: "Closings can't be given right now",
};
/** What a school does, for the sentence: "is closed on Tue, Dec 29". */
const SAYS: Readonly<Record<StatusCode, string>> = {
  none_posted: 'has no closing or delay posted so far for',
  closed: 'is closed on',
  delayed: 'has a delayed start on',
  remote: 'has a remote day on',
  early_dismissal: 'lets out early on',
  some_schools: 'has some schools closed or delayed on',
  no_report: 'could not be checked for closings right now',
};

/** What some of a district's schools do: "10 of 12 schools closed". */
const DOES: Readonly<Record<keyof Counts, string>> = {
  closed: 'closed',
  delayed: 'with a delayed start',
  remote: 'with a remote day',
  early_dismissal: 'with an early dismissal',
};

const NAME_OF = new Map(STATES);

// --- One school or district ------------------------------------------------------------------

/** The day the site shows: today, and from 3:30 PM tomorrow (web/src/data/map-day.ts). */
function shownDay(now: number, zone: string): string {
  const today = localDate(now, zone);
  const turn = MAP_DAY_TURN.hour * 60 + MAP_DAY_TURN.minute;
  return localMinute(now, zone) >= turn ? addDays(today, 1) : today;
}

/** What is posted for one day. */
interface Report extends Posted {
  /** The same as a sentence about the place goes on: "is closed on Tue, Dec 29". */
  readonly says: string;
  /** Of a district's schools that none of it names, or ''. */
  readonly others: string;
  readonly reason: string | null;
  readonly posted_at: string | null;
  readonly delay_minutes: number | null;
  readonly time: string | null;
}

/**
 * "10 of 12 schools closed", where not every school of a district has the same posted, or null.
 * Said of the whole district it would be false for the others. `others` have nothing posted.
 */
function someOf(counts: Counts, schools: number): { some: string; others: number } | null {
  const kinds = (Object.keys(DOES) as (keyof Counts)[]).filter((kind) => counts[kind] > 0);
  if (kinds.length === 0 || counts[kinds[0]!] === schools) return null;
  const some = kinds
    .map((kind, n) => `${counts[kind]} of ${schools}${n === 0 ? ' schools' : ''} ${DOES[kind]}`)
    .join(' and ');
  return { some, others: schools - kinds.reduce((sum, kind) => sum + counts[kind], 0) };
}

/** What a day's list says of a place; it can be nothing. */
function reportAt(file: ClosingsFile, day: string, { runs, schools }: Whose, zone: string): Report {
  const found = reportOver(file, day, runs, schools);
  const { word, minutes, time } = found;
  const code: StatusCode = word === 'no_report' ? 'none_posted' : word;
  const on = dayText(day);
  const some = someOf(found.counts, schools);
  const by =
    code === 'delayed' && minutes !== null
      ? ` by ${minutes} minutes`
      : code === 'early_dismissal' && time !== null
        ? ` at ${clockText(Number(time.slice(0, 2)) * 60 + Number(time.slice(3)))}`
        : '';
  const others =
    some === null || some.others === 0
      ? ''
      : `Nothing posted so far for the other ${some.others === 1 ? 'one' : some.others}`;
  return {
    code,
    for_date: day,
    // "Delayed start by 120 minutes for Tue, Dec 29".
    text: `${some?.some ?? STATUS_TEXT[code]}${by} for ${on}${others === '' ? '' : `. ${others}`}`,
    says: `${some === null ? SAYS[code] : `has ${some.some} on`} ${on}${by === '' ? '' : `,${by}`}`,
    others,
    posted_at: found.posted_at === null ? null : zonedIso(Date.parse(found.posted_at), zone),
    reason: found.reason,
    delay_minutes: minutes,
    time,
  };
}

/**
 * What is posted, day by day, a sentence each and without the full stop: the days with something
 * first, whatever day it is, then those with nothing in one. Whoever asks of tomorrow at noon, or of
 * today in the evening, must not read "no closing" before the closing.
 */
export function daysText(status: Status): string[] {
  const days = [status, ...status.other_days];
  const none = days.filter(({ code }) => code === 'none_posted');
  return [
    ...days
      .filter((day) => !none.includes(day))
      .map(({ text }, n) => (n === 0 ? text : `Also posted: ${text}`)),
    ...(none.length === 0 ? [] : [`${STATUS_TEXT.none_posted} for ${orDays(none)}`]),
  ];
}
/** "Tue, Dec 29 or Wed, Dec 30". */
const orDays = (days: readonly Posted[]): string =>
  days
    .map(({ for_date: day }) => day)
    .sort()
    .map(dayText)
    .join(' or ');

/** Whose status it is: one run of schools, or a city's, a run for each of its districts. */
interface Whose {
  readonly runs: Runs;
  readonly schools: number;
}
const whoseIs = ({ first, schools }: Entry): Whose => ({
  runs: { from: [first], to: [first + schools] },
  schools,
});

/** The status, and what is said of the place in a sentence that begins with its name. */
function statusOf(
  whose: Whose,
  file: ClosingsFile | null,
  now: number,
  zone: string,
): { status: Status; says: string } {
  const shown = shownDay(now, zone);
  if (file === null)
    return {
      status: {
        code: 'no_report',
        for_date: shown,
        updated_at: null,
        updated_text: null,
        posted_at: null,
        reason: null,
        delay_minutes: null,
        time: null,
        other_days: [],
        text: STATUS_TEXT.no_report,
      },
      says: `${SAYS.no_report} (as of ${momentText(now, zone)}).`,
    };
  const today = localDate(now, zone);
  const readAt = readAtOf(file);
  // A reading has each school's own today and tomorrow: one from before midnight has no new tomorrow.
  const known = [today, addDays(today, 1)].filter(
    (day) => day === shown || day <= addDays(localDate(readAt, zone), 1),
  );
  const reports = [...new Set([...known, ...file.days.map(({ day }) => day)])]
    .filter((day) => day >= today)
    .sort()
    .map((day) => reportAt(file, day, whose, zone))
    .filter(({ code, for_date: day }) => code !== 'none_posted' || known.includes(day));
  const main = reports.find(({ for_date: day }) => day === shown)!;
  const rest = reports.filter((report) => report !== main);
  const { says: _, others: __, ...facts } = main;
  const status: Status = {
    ...facts,
    updated_at: zonedIso(readAt, zone),
    updated_text: momentText(readAt, zone),
    other_days: rest.map(({ code, for_date, text }) => ({ code, for_date, text })),
  };
  const first = [main, ...rest].find(({ code }) => code !== 'none_posted');
  const says = first?.says ?? `${SAYS.none_posted} ${orDays(reports)}`;
  const also = [first?.others ?? '', ...daysText(status).slice(1)].filter((each) => each !== '');
  return {
    status,
    says: `${says} (as of ${status.updated_text}).${also.map((each) => ` ${each}.`).join('')}`,
  };
}

/** A chance in whole percent. The forecast keeps them from 1 to 99 (map-day.ts parsePredictions). */
const percentOf = (chance: number): number => Math.min(99, Math.max(1, Math.round(chance * 100)));

/** Never "no chance", which reads as a chance of 0%. */
const NOT_GIVEN = 'The snow day chance is not given now, as';
const WHY: Readonly<Record<WhyNone, string>> = {
  closing_posted: `${NOT_GIVEN} a closing or other change is posted`,
  winter_break: `${NOT_GIVEN} most schools are on winter break`,
  summer_break: `${NOT_GIVEN} most schools are out for the summer`,
  weekend: `${NOT_GIVEN} the next day is not a school day`,
  not_a_school_day: `${NOT_GIVEN} the next day is not a school day`,
  not_made_yet: 'The next snow day chance is not made yet',
  not_read: "The snow day chance can't be given right now",
};

/**
 * The days from `today` on that are decided for a place: something is posted at every school of it,
 * or the same at most of them. A chance for such a day would speak against what is posted.
 */
function decidedDays(closings: ClosingsFile, { school, schools }: Place, today: string) {
  const days = closings.days.map(({ day }) => day).filter((day) => day >= today);
  return new Set(
    days.filter((day) => {
      const { word, counts } = reportOn(closings, day, school, schools);
      if (word !== 'some_schools') return word !== 'no_report';
      return Object.values(counts).reduce((sum, count) => sum + count, 0) === schools;
    }),
  );
}

function chanceOf(
  /** Null where the closings or the forecast could not be read. */
  outlook: Outlook | null,
  /** The same once today is over, which has tomorrow's chance beside today's own. */
  after: Outlook | null,
  file: PredictionsFile | null | undefined,
  now: number,
  zone: string,
): Chance {
  const updated = file ? zonedIso(Date.parse(file.generated_at), zone) : null;
  const without = (reason: WhyNone, next: ReturnType<typeof nextChance> | null): Chance => ({
    available: false,
    percent: null,
    for_date: null,
    updated_at: updated,
    reason,
    next_available_date: next?.shows ?? null,
    next_for_date: next?.day ?? null,
    text:
      next === null
        ? file === undefined
          ? 'Ask for just this one for its chance'
          : WHY[reason]
        : `${WHY[reason]}. The next one is for ${dayText(next.day)} and shows on ${dayText(next.shows)}`,
  });
  // A chance beside a closing nobody could read would be worse than none.
  if (outlook === null) return without('not_read', null);
  if (outlook.none === null) {
    const { day, forecast } = outlook;
    const tomorrow =
      after?.none === null
        ? `, and for ${dayText(after.day)}: ${percent(after.forecast.p_no_school)}`
        : '';
    return {
      available: true,
      percent: percentOf(forecast.p_no_school),
      for_date: day,
      updated_at: updated,
      reason: null,
      next_available_date: null,
      next_for_date: null,
      // Not "chance of no school": on a holiday that Snowlight doesn't know, 4% would be false.
      text: `Snow day chance for ${dayText(day)}: ${percent(forecast.p_no_school)}${tomorrow}`,
    };
  }
  const today = localDate(now, zone);
  switch (outlook.none) {
    case 'posted':
    case 'no_school_day': {
      const { posted } = outlook;
      if (posted !== null && posted > today) return without('closing_posted', nextChance(posted));
      const next = nextChance(today);
      // Only today is decided, and tomorrow's chance should be there by now: no day is named for it.
      if (next.shows === today) return without('closing_posted', null);
      if (next.after !== null)
        return without(next.after === 'winter' ? 'winter_break' : 'summer_break', next);
      const first = isSchoolDay(today) ? addDays(today, 1) : today;
      const weekend = [0, 6].includes(new Date(`${first}T00:00:00Z`).getUTCDay());
      return without(weekend ? 'weekend' : 'not_a_school_day', next);
    }
    case 'not_yet':
      return without('not_made_yet', null);
    default:
      return without('not_read', null);
  }
}

/** "Washburn High in Minneapolis, MN", and a district with its state. */
function calledOf({ name, city, state }: Pick<Answered, 'name' | 'city' | 'state'>): string {
  return city === null ? `${name} (${state})` : `${name} in ${city}, ${state}`;
}

const sentenceOf = (called: string, says: string, chance: Chance): string =>
  `${called} ${says} ${chance.text}.`;

function answered(
  entry: Entry,
  closings: ClosingsFile | null,
  /** Undefined: it was not read, as others came first (PARTS). */
  file: PredictionsFile | null | undefined,
  now: number,
): Answered {
  const { districtPosition: district, first: school, schools } = entry;
  const outlookOf = (postedOn: typeof decidedDays): Outlook | null =>
    closings === null || !file
      ? null
      : outlookAt({ district, school, schools }, closings, file, now, postedOn);
  const outlook = outlookOf(decidedDays);
  const after =
    outlook?.none === null ? outlookOf((...asked) => decidedDays(...asked).add(outlook.day)) : null;
  // Its own clock is in the forecast; without that, its state's.
  const zone = outlook?.zone ?? zoneOf(entry.state);
  const { status, says } = statusOf(whoseIs(entry), closings, now, zone);
  const chance = chanceOf(outlook, after, file, now, zone);
  const place = { name: entry.name, city: entry.town, state: entry.state };
  const path = (entry.isDistrict ? districtPath : schoolPath)(entry.state, entry.name, entry.id);
  return {
    kind: entry.isDistrict ? 'district' : 'school',
    ...place,
    grades: plainGrades(entry.grades),
    id: entry.id,
    url: SITE + path,
    status,
    chance,
    answer: sentenceOf(calledOf(place), says, chance),
  };
}

// --- The whole answer ------------------------------------------------------------------------

/** A file, or null where it can't be read or trusted now; anything else is our own fault. */
async function orNull<T>(reading: Promise<T>): Promise<T | null> {
  try {
    return await reading;
  } catch (error) {
    const known =
      error instanceof Unreadable ||
      error instanceof OpenError ||
      // A host that is slow, gone or half through.
      (error instanceof Error && ['TimeoutError', 'TypeError', 'SyntaxError'].includes(error.name));
    if (!known) throw error;
    return null;
  }
}

/** The directory's end, for whoever asks of a college. */
const NO_COLLEGES = 'Snowlight has no colleges or universities, only schools up to 12th grade';

function nothingFound(
  text: string | null,
  state: string | null,
  { isCut, college, town }: Finding,
): string {
  const where = state === null ? '' : ` in ${NAME_OF.get(state) ?? state}`;
  if (state !== null && isOutside(state))
    return `Snowlight has no schools${where} yet, so it can't say.`;
  if (town !== null)
    return `Snowlight doesn't know which district runs the schools in "${lineOf(town)}". Ask again with the name of a school or a district there.`;
  if (text === null)
    return 'Which school or district do you mean? Ask again with its name, city and state.';
  // There may be one: only not every way to read so much was looked up.
  if (isCut)
    return "That is too much to look up at once, so Snowlight can't say. Ask again with just the school's name, city and state.";
  if (college) return `${NO_COLLEGES}, so it can't say if "${text}" is closed.`;
  return `Snowlight found no school or district called "${text}"${where}, so it can't say if it is closed. Check the spelling, or give the full name with the city and state.`;
}

/**
 * All public schools of a city that is many districts in the directory, as one: how many are closed,
 * never "closed" where only some are. The chance is made for a district: it is the biggest one's.
 */
function citySentence(
  { city, cityCount, found, alike }: Finding,
  matches: readonly Answered[],
  closings: ClosingsFile | null,
  now: number,
): string {
  const parts = found
    .slice(0, alike)
    .map(({ entry }) => entry)
    .filter((entry) => entry.state === found[0]!.entry.state)
    .sort((a, b) => a.first - b.first);
  const runs = {
    from: parts.map(({ first }) => first),
    to: parts.map(({ first, schools }) => first + schools),
  };
  const schools = parts.reduce((sum, part) => sum + part.schools, 0);
  const zone = zoneOf(parts[0]!.state);
  const [biggest] = matches;
  const { chance } = biggest!;
  const text = chance.available ? `${chance.text} in ${biggest!.name}, its largest` : chance.text;
  const says = sentenceOf(
    `${city} (its ${cityCount} public school districts together)`,
    statusOf({ runs, schools }, closings, now, zone).says,
    { ...chance, text },
  );
  const others = matches.filter(({ state }) => state !== parts[0]!.state);
  return others.length === 0
    ? says
    : `${says} Or do you mean another one? ${placesText(others, others.length)}.`;
}

/** Whose day a town's district does not decide. */
const OTHERS_DECIDE = 'Private, charter and neighboring schools decide on their own.';
/** The most states named where a town of one name is in many. */
const STATES_NAMED = 5;
/** "Ohio, Iowa and Maine", and where there are more: "Ohio, Iowa and other states". */
function statesText(states: readonly string[], isMore: boolean): string {
  const names = states.slice(0, STATES_NAMED).map((state) => NAME_OF.get(state) ?? state);
  const last = isMore || states.length > STATES_NAMED ? 'other states' : names.pop();
  return `${names.join(', ')} and ${last}`;
}

/**
 * The public schools of a town: whose they are, and what each of those districts has posted, never
 * that the town's schools are closed. Where towns of that name are in more than one state, which.
 */
function townSentence(
  { town, isMore, found, alike }: Finding,
  matches: readonly Answered[],
): string {
  const fits = found.slice(0, alike).map(({ entry }) => entry);
  const states = [...new Set(fits.map(({ state }) => state))];
  const all = matches.map(({ answer }) => answer);
  const place = `${town}, ${states[0]!}`;
  if (states.length > 1)
    return `More than one town or district is called ${town}: in ${statesText(states, isMore)}. Which one do you mean? ${
      alike <= SENTENCES
        ? all.join(' ')
        : `Ask again with its state, as in "${town}, ${NAME_OF.get(states[0]!) ?? states[0]!}".`
    }`;
  const another = isMore ? ` For another ${town}, ask again with its state.` : '';
  if (alike === 1) {
    const called = calledOf(matches[0]!);
    return `${called}, the main public school district in ${place},${all[0]!.slice(called.length)} ${OTHERS_DECIDE}${another}`;
  }
  // Never a district without what it has posted, but where its name says to ask for that.
  const more = fits.slice(matches.length).map(({ name }) => name);
  const others = more.length === 0 ? '' : ` Ask for these by name: ${more.join('; ')}.`;
  return `${place} has ${alike} main public school districts. ${all.join(' ')}${others} ${OTHERS_DECIDE}${another}`;
}

/** What is at a ZIP code: its districts' answers, and the schools nearest by name. */
function nearSentence({ name, near }: Finding, matches: readonly Answered[]): string {
  const districts = matches.filter(({ kind }) => kind === 'district');
  const schools = matches.filter(({ kind }) => kind === 'school');
  const unknown =
    name !== near ? `Snowlight found no school or district called "${lineOf(name)}". ` : '';
  const says = districts.map(({ answer }) => ` ${answer}`).join('');
  const by = placesText(schools, schools.length);
  const nearest = districts.length === 0 ? by : `Schools near there: ${by}`;
  return `${unknown}Near ${near}:${says} ${nearest}. Which school do you mean? Ask again with its name.`;
}

/** A name as it was typed, but on one line and without what could close its quotes or turn it around. */
const lineOf = (name: string | null): string =>
  (name ?? '').replace(/["“”\p{Cc}\p{Cf}\s]+/gu, ' ').trim();

function whole(
  text: string | null,
  state: string | null,
  placed: Placed,
  matches: Answered[],
  closings: ClosingsFile | null,
  now: number,
): string {
  const { match, alike, strange, near, city, college, town } = placed.finding;
  if (near !== null)
    return match === 'none'
      ? `Snowlight can't place the ZIP code ${near}, or knows no school within 20 miles of it. Ask again with the school's name, city and state.`
      : nearSentence(placed.finding, matches);
  if (city !== null) return citySentence(placed.finding, matches, closings, now);
  if (match === 'none') return nothingFound(text, state, placed.finding);
  if (town !== null && match !== 'close') return townSentence(placed.finding, matches);
  const says = matches.map(({ answer }) => answer);
  if (match === 'one') return says[0]!;
  if (match === 'close') {
    // It can be a place or a name that the site does not have.
    const unsure =
      strange.length === 0
        ? ''
        : ` Snowlight doesn't know "${strange.join('" or "')}", so this may not be the one you mean.`;
    const none = college
      ? `${NO_COLLEGES}, so "${text}" may not be what is meant here.`
      : `No school or district is called just "${text}".${unsure}`;
    return alike === 1
      ? `${none} The closest is: ${says[0]!}`
      : `${none} ${alike} are close: ${placesText(matches, alike)}. Which one do you mean?`;
  }
  const head = `${alike} fit "${text}" equally well. Which one do you mean? `;
  if (alike <= SENTENCES) return `${head}${says.join(' ')}`;
  // Campuses of one school in one town: its place tells none of them from the others.
  const places = placed.finding.found.slice(0, alike).map(({ entry: e }) => `${e.town} ${e.state}`);
  const say = new Set(places).size === 1 ? 'its full name' : 'the city and state';
  return `${head}${placesText(matches, alike)}. Ask again with ${say}.`;
}

const placesText = (matches: readonly Answered[], alike: number): string =>
  matches.map(calledOf).join('; ') +
  (alike > matches.length ? `; and ${alike - matches.length} more` : '');

/**
 * Answers a text for `state` (two letters) or for all of them, with what was found for it, and
 * whether a file was out of reach: nobody should keep such an answer.
 */
export async function ask(
  text: string,
  state: string | null,
  now: number,
  reader = new Reader(now),
): Promise<{ answer: Asked; placed: Placed; unread: boolean }> {
  const placed = await readPlaces(reader, text, state);
  const { finding, directory } = placed;
  const chosen = finding.found.slice(0, Math.min(finding.alike, MATCHES)).map(({ entry }) => entry);
  const parts = [...new Set(chosen.map(({ id }) => partOf(id)))].slice(0, PARTS);
  const [closings, ...files] =
    chosen.length === 0
      ? [null]
      : await Promise.all([
          orNull(closingsOf(reader, directory)).then((file) =>
            // As the site's pages have it: an old list that names nobody says nothing of now.
            file !== null && now - readAtOf(file) <= TOO_OLD ? file : null,
          ),
          ...parts.map((part) =>
            orNull(chancesOf(reader, directory, chosen.find(({ id }) => partOf(id) === part)!.id)),
          ),
        ]);
  const fileOf = ({ id }: Entry) => files[parts.indexOf(partOf(id))];
  const matches = chosen.map((entry) => answered(entry, closings, fileOf(entry), now));
  const unread = matches.some(
    ({ status, chance }, n) =>
      status.code === 'no_report' ||
      (chance.reason === 'not_read' && fileOf(chosen[n]!) !== undefined),
  );
  const said = finding.name === null ? null : lineOf(finding.name);
  return {
    placed,
    unread,
    answer: {
      match: finding.match,
      match_count: finding.alike,
      matches,
      answer: whole(said, state, placed, matches, closings, now),
    },
  };
}

/** A state by its two letters or its name; null for none given, undefined for no such state. */
export function stateGiven(value: string | null): string | null | undefined {
  if (value === null || value.trim() === '') return null;
  if (value.length > STATE_MOST) return undefined;
  return stateNamed(value) ?? undefined;
}
