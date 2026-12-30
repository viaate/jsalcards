/**
 * "Is this school closed, and what is its chance of a snow day": one question in, the answer out
 * (docs/ask.md). The text finds its schools and districts (finder.ts); what is posted for them comes
 * from live/closings.json and their chance from their part of the forecast, the files the site's own
 * pages are made from, by the API's code (open/), never from the words of a page.
 *
 * Every answer is typed, and has one sentence ready to be read out. It never says that a school is
 * open, nor a chance of 0%: a list that names nobody is "no closing posted", and where there is no
 * chance it says why and when the next one comes.
 */
import { isSchoolDay, nextChance } from '../../web/src/data/school-calendar.ts';
import { MAP_DAY_TURN } from '../../web/src/data/map-day.ts';
import { partOf } from '../../web/src/data/open-address.ts';
import { districtPath, schoolPath } from '../../web/src/pages/slug.ts';
import type { Entry } from '../../web/src/search/find-format.ts';
import { stateNamed } from '../../web/src/search/said.ts';
import { STATES } from '../../web/src/search/states.ts';
import type { ClosingsFile, PredictionsFile } from '../../web/src/types/generated';
import { addDays, localDate, localMinute, zonedIso } from './days';
import { SITE, Unreadable, readAtOf, reportOn, type Counts } from './open/answer';
import { TOO_OLD, outlookAt, percent } from './open/chance';
import { OpenError } from './open/errors';
import { plainGrades } from './open/find';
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
  /** When the closings lists were last read. Null where they could not be. */
  readonly updated_at: string | null;
  /** When the closing was first seen, why, and by how long a delay is or when the day ends. */
  readonly posted_at: string | null;
  readonly reason: string | null;
  readonly delay_minutes: number | null;
  readonly time: string | null;
  /** The other days something is posted for. */
  readonly other_days: readonly Posted[];
}

export interface Chance {
  readonly available: boolean;
  /** Of no school that day: whole, never 0 and never 100. */
  readonly percent: number | null;
  readonly for_date: string | null;
  readonly updated_at: string | null;
  readonly reason: WhyNone | null;
  /** The day the next chance first shows, and the school day it is for. */
  readonly next_available_date: string | null;
  readonly next_for_date: string | null;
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
  /** one, several (none is picked: ask which), close (no such name; these come nearest), none. */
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
function dayText(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  return `${DAYS[at.getUTCDay()]!}, ${MONTHS[at.getUTCMonth()]!} ${at.getUTCDate()}`;
}

/** "2:05 PM", from minutes since midnight. */
function clockText(minute: number): string {
  const hour = Math.floor(minute / 60);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** "2:05 PM on Tue, Dec 29", on the place's own clock. */
const momentText = (at: number, zone: string): string =>
  `${clockText(localMinute(at, zone))} on ${dayText(localDate(at, zone))}`;

const STATUS_TEXT: Readonly<Record<StatusCode, string>> = {
  none_posted: 'No closing or delay posted',
  closed: 'Closed',
  delayed: 'Delayed start',
  remote: 'Remote day',
  early_dismissal: 'Early dismissal',
  some_schools: 'Some schools closed or delayed',
  no_report: 'Closings could not be read',
};
/** What a school does, for the sentence: "is closed on Tue, Dec 29". */
const SAYS: Readonly<Record<StatusCode, string>> = {
  none_posted: 'has no closing or delay posted for',
  closed: 'is closed on',
  delayed: 'has a delayed start on',
  remote: 'has a remote day on',
  early_dismissal: 'lets out early on',
  some_schools: 'has some schools closed or delayed on',
  no_report: 'could not be checked for closings for',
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

/**
 * "10 of 12 schools closed", where not every school of a district has the same posted, or null.
 * Said of the whole district it would be false for the others.
 */
function someText(counts: Counts, schools: number): string | null {
  const kinds = (Object.keys(DOES) as (keyof Counts)[]).filter((kind) => counts[kind] > 0);
  if (kinds.length === 0 || counts[kinds[0]!] === schools) return null;
  return kinds
    .map((kind, n) => `${counts[kind]} of ${schools}${n === 0 ? ' schools' : ''} ${DOES[kind]}`)
    .join(' and ');
}

/** "Delayed start by 120 minutes for Tue, Dec 29". */
function postedText(code: StatusCode, some: string | null, day: string, minutes: number | null) {
  const by = code === 'delayed' && minutes !== null ? ` by ${minutes} minutes` : '';
  return `${some ?? STATUS_TEXT[code]}${by} for ${dayText(day)}`;
}

/** The status, and what the sentence says of the place: "is closed on". */
function statusOf(
  entry: Entry,
  file: ClosingsFile | null,
  now: number,
  zone: string,
): { status: Status; says: string } {
  const shown = shownDay(now, zone);
  const nothing = { posted_at: null, reason: null, delay_minutes: null, time: null };
  if (file === null)
    return {
      status: {
        code: 'no_report',
        for_date: shown,
        updated_at: null,
        ...nothing,
        other_days: [],
        text: `${STATUS_TEXT.no_report} right now`,
      },
      says: SAYS.no_report,
    };
  const today = localDate(now, zone);
  const days = [...new Set([today, shown, ...file.days.map(({ day }) => day)])]
    .filter((day) => day >= today)
    .sort();
  const reports = days.map((day) => {
    const { word, counts, reason, posted_at, minutes, time } = reportOn(
      file,
      day,
      entry.first,
      entry.schools,
    );
    const code: StatusCode = word === 'no_report' ? 'none_posted' : word;
    const at = posted_at === null ? null : zonedIso(Date.parse(posted_at), zone);
    const some = someText(counts, entry.schools);
    return { day, code, some, reason, posted_at: at, delay_minutes: minutes, time };
  });
  const main = reports.find(({ day }) => day === shown)!;
  const { day, code, some, ...facts } = main;
  const readAt = readAtOf(file);
  const status: Status = {
    code,
    for_date: day,
    updated_at: zonedIso(readAt, zone),
    ...(code === 'none_posted' ? nothing : facts),
    other_days: reports
      .filter((report) => report !== main && report.code !== 'none_posted')
      .map((other) => ({
        code: other.code,
        for_date: other.day,
        text: postedText(other.code, other.some, other.day, other.delay_minutes),
      })),
    text: postedText(code, some, day, facts.delay_minutes),
  };
  return { status, says: some === null ? SAYS[code] : `has ${some} on` };
}

/** A chance in whole percent. The forecast keeps them from 1 to 99 (map-day.ts parsePredictions). */
const percentOf = (chance: number): number => Math.min(99, Math.max(1, Math.round(chance * 100)));

const WHY: Readonly<Record<WhyNone, string>> = {
  closing_posted: 'No chance now, as a closing or delay is posted',
  winter_break: 'No chance now, as most schools are on winter break',
  summer_break: 'No chance now, as most schools are out for the summer',
  weekend: 'No chance now, as the next day is no school day',
  not_a_school_day: 'No chance now, as the next day is no school day',
  not_made_yet: 'The next chance is not made yet',
  not_read: 'The chance could not be read right now',
};

function chanceOf(
  entry: Entry,
  closings: ClosingsFile | null,
  file: PredictionsFile | null | undefined,
  now: number,
  zone: string,
): Chance {
  const without = (reason: WhyNone, next: ReturnType<typeof nextChance> | null): Chance => ({
    available: false,
    percent: null,
    for_date: null,
    updated_at:
      file === null || file === undefined ? null : zonedIso(Date.parse(file.generated_at), zone),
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
  if (closings === null || file === null || file === undefined) return without('not_read', null);
  const place = {
    district: entry.districtPosition,
    school: entry.first,
    schools: entry.schools,
  };
  const outlook = outlookAt(place, closings, file, now);
  if (outlook.none === null) {
    const { day, forecast } = outlook;
    // Most of a district's schools have that day decided: its chance is for the few others.
    const { word } = reportOn(closings, day, entry.first, entry.schools);
    if (word !== 'no_report' && word !== 'some_schools')
      return without('closing_posted', nextChance(day));
    return {
      available: true,
      percent: percentOf(forecast.p_no_school),
      for_date: day,
      updated_at: zonedIso(Date.parse(file.generated_at), zone),
      reason: null,
      next_available_date: null,
      next_for_date: null,
      text: `Chance of no school on ${dayText(day)}: ${percent(forecast.p_no_school)}`,
    };
  }
  const today = localDate(now, zone);
  switch (outlook.none) {
    case 'posted':
      return without('closing_posted', nextChance(outlook.posted ?? today));
    case 'no_school_day': {
      const next = nextChance(today);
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

function sentenceOf(
  called: string,
  { status, says }: ReturnType<typeof statusOf>,
  chance: Chance,
  now: number,
  zone: string,
): string {
  const { code, for_date: day, updated_at: updated, other_days: others } = status;
  const by =
    code === 'delayed' && status.delay_minutes !== null
      ? `, by ${status.delay_minutes} minutes`
      : '';
  // The day the closings are as of; without them, now.
  const at = updated === null ? now : Date.parse(updated);
  const also = others.map(({ text }) => ` Also posted: ${text}.`).join('');
  return `${called} ${says} ${dayText(day)}${by} (as of ${momentText(at, zone)}, local time).${also} ${chance.text}.`;
}

function answered(
  entry: Entry,
  closings: ClosingsFile | null,
  /** Undefined: it was not read, as others came first (PARTS). */
  file: PredictionsFile | null | undefined,
  now: number,
): Answered {
  // Its own clock is in the forecast; without that, its state's.
  const own = closings === null || !file ? null : outlookZone(entry, closings, file, now);
  const zone = own ?? zoneOf(entry.state);
  const posted = statusOf(entry, closings, now, zone);
  const chance = chanceOf(entry, closings, file, now, zone);
  const place = { name: entry.name, city: entry.town, state: entry.state };
  const path = (entry.isDistrict ? districtPath : schoolPath)(entry.state, entry.name, entry.id);
  return {
    kind: entry.isDistrict ? 'district' : 'school',
    ...place,
    grades: plainGrades(entry.grades),
    id: entry.id,
    url: SITE + path,
    status: posted.status,
    chance,
    answer: sentenceOf(calledOf(place), posted, chance, now, zone),
  };
}

function outlookZone(
  entry: Entry,
  closings: ClosingsFile,
  file: PredictionsFile,
  now: number,
): string | null {
  const place = { district: entry.districtPosition, school: entry.first, schools: entry.schools };
  return outlookAt(place, closings, file, now).zone;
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

function nothingFound(text: string | null, state: string | null, isCut: boolean): string {
  const where = state === null ? '' : ` in ${NAME_OF.get(state) ?? state}`;
  if (state !== null && isOutside(state))
    return `Snowlight has no schools${where} yet, so it can't say.`;
  if (text === null)
    return 'Which school or district do you mean? Ask again with its name, city and state.';
  // There may be one: only not every way to read so much was looked up.
  if (isCut)
    return "That is too much to look up at once, so Snowlight can't say. Ask again with just the school's name, city and state.";
  return `Snowlight found no school or district called "${text}"${where}, so it can't say if it is closed. Check the spelling, or give the full name with the city and state.`;
}

function whole(
  text: string | null,
  state: string | null,
  placed: Placed,
  matches: Answered[],
): string {
  const { match, alike, strange, isCut } = placed.finding;
  if (match === 'none') return nothingFound(text, state, isCut);
  const says = matches.map(({ answer }) => answer);
  if (match === 'one') return says[0]!;
  if (match === 'close') {
    // It can be a place or a name that the site does not have.
    const unsure =
      strange.length === 0
        ? ''
        : ` Snowlight doesn't know "${strange.join('" or "')}", so this may not be the one you mean.`;
    const none = `No school or district is called just "${text}".${unsure}`;
    return alike === 1
      ? `${none} The closest is: ${says[0]!}`
      : `${none} ${alike} are close: ${placesText(matches, alike)}. Which one do you mean?`;
  }
  const head = `${alike} fit "${text}" equally well. `;
  if (alike <= SENTENCES) return `${head}${says.join(' ')}`;
  // Campuses of one school in one town: its place tells none of them from the others.
  const places = placed.finding.found.slice(0, alike).map(({ entry: e }) => `${e.town} ${e.state}`);
  const say = new Set(places).size === 1 ? 'its full name' : 'the city and state';
  return `${head}Which one do you mean? ${placesText(matches, alike)}. Ask again with ${say}.`;
}

const placesText = (matches: readonly Answered[], alike: number): string =>
  matches.map(calledOf).join('; ') +
  (alike > matches.length ? `; and ${alike - matches.length} more` : '');

/** Answers a text for `state` (two letters) or for all of them, with what was found for it. */
export async function ask(
  text: string,
  state: string | null,
  now: number,
  reader = new Reader(now),
): Promise<{ answer: Asked; placed: Placed }> {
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
  const matches = chosen.map((entry) =>
    answered(entry, closings, files[parts.indexOf(partOf(entry.id))], now),
  );
  // The name is said back as it was typed, but on one line and without what could close its quotes.
  const said = finding.name === null ? null : finding.name.replace(/["\s]+/gu, ' ').trim();
  return {
    placed,
    answer: {
      match: finding.match,
      match_count: finding.alike,
      matches,
      answer: whole(said, state, placed, matches),
    },
  };
}

/** A state by its two letters or its name; null for none given, undefined for no such state. */
export function stateGiven(value: string | null): string | null | undefined {
  if (value === null || value.trim() === '') return null;
  if (value.length > STATE_MOST) return undefined;
  return stateNamed(value) ?? undefined;
}
