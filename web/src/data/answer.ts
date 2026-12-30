/**
 * What the front page's answer (copy-answer.ts) says, counted from the live files: the days it
 * speaks of, and in each state how many districts and schools have something posted for them. A
 * district counts once, as on its state's page, and a school outside one on its own. The build
 * (pages/answer.ts) and the running map (app/words.ts) count by these same rules, so the two say
 * the same of the same file.
 *
 * The days go by the clock most schools keep, New York's: today until 6 PM there, when the school
 * day is over in California too, and the next school day from 3 PM on, or as soon as something is
 * posted for it. A Saturday and a Sunday are no school day.
 */
import type { StatusKey } from '../copy.ts';
import type { AnswerChance, AnswerDay, AnswerInput, NamedUnit } from '../copy-answer.ts';
import type { ClosingsFile, DirectoryStamp, LocalDate } from '../types/generated';
import { STATUS_KEYS } from '../copy.ts';
import { LOW_CHANCE } from '../copy-answer.ts';
import { decodedDay } from './closings.ts';
import { localDay, nextDay } from './map-day.ts';
import { isSchoolDay, nextChance } from './school-calendar.ts';
import { sameStamp } from './school-day.ts';

const ZONE = 'America/New_York';
const HOUR_MS = 3_600_000;

/** A closings file's age from which the answer it gave no longer stands (school-day.ts). */
export const ANSWER_FRESH_MS = 90 * 60_000;
/** A stamp more than this ahead of now is a clock gone wrong (school-day.ts PREDICTIONS_AHEAD_MS). */
const AHEAD_MS = 15 * 60_000;

/** The most districts and schools the answer names one by one. */
export const NAMED_UNITS_MOST = 3;

/** Where the schools are: what of the directory the count needs. */
export interface AnswerPlaces {
  /** The district a school is in, by its position in the directory, or -1. */
  readonly districtOf: (school: number) => number;
  /** The state of a school outside a district, and of a district. */
  readonly stateOfSchool: (school: number) => string | null;
  readonly stateOfDistrict: (district: number) => string | null;
}

/** A district ("d12") or a school outside one ("s96500") that has something posted. */
export type UnitKey = `${'d' | 's'}${string}`;

/** What the build keeps beside the front page for the running map (pages/now.json). */
export interface AnswerFacts {
  readonly v: 1;
  /** When the chances were made; null where the build had none. */
  readonly at: string | null;
  readonly chance: AnswerChance | null;
  /** The directory the names' keys are positions in. */
  readonly directory: DirectoryStamp | null;
  /**
   * The names of the few units posted at the build: its name, its place, its page, and how many
   * schools it has.
   */
  readonly names: Readonly<
    Record<string, readonly [name: string, place: string, href: string, schools: number]>
  >;
}

/** pages/now.json, checked; null for anything else. */
export function parseFacts(value: unknown): AnswerFacts | null {
  if (typeof value !== 'object' || value === null) return null;
  const { v, at, chance, names } = value as Record<string, unknown>;
  if (v !== 1 || typeof names !== 'object' || names === null) return null;
  if (at !== null && (typeof at !== 'string' || Number.isNaN(Date.parse(at)))) return null;
  if (chance === undefined || (chance !== null && typeof chance !== 'object')) return null;
  const known = chance as { none?: unknown; days?: unknown; over?: unknown } | null;
  if (known !== null && known.none !== true) {
    const { days, over } = known;
    if (!Array.isArray(days) || !Array.isArray(over)) return null;
    const whole = (row: unknown): boolean =>
      Array.isArray(row) && Array.isArray(row[1]) && row[1].length === days.length;
    if (!over.every(whole)) return null;
  }
  return value as AnswerFacts;
}

/** The day it is, and the days the answer speaks of, those with something posted known. */
export function answerDays(
  now: Date,
  posted: ReadonlySet<LocalDate>,
): { readonly today: LocalDate; readonly days: readonly LocalDate[] } | null {
  const today = localDay(now, ZONE);
  // The hours of the clock are read as days, which a change of the clocks at night leaves alone.
  const later = (hours: number): LocalDate | null =>
    localDay(new Date(now.getTime() + hours * HOUR_MS), ZONE);
  if (today === null) return null;
  const weekend = (day: LocalDate): boolean => [0, 6].includes(new Date(day).getUTCDay());
  let next = nextDay(today);
  while (weekend(next)) next = nextDay(next);
  const days: LocalDate[] = [];
  // Before 6 PM.
  if (!weekend(today) && later(6) === today) days.push(today);
  // From 3 PM.
  if (days.length === 0 || later(9) !== today || posted.has(next)) days.push(next);
  return { today, days };
}

/**
 * Of `days`, the school days a chance is still said for at `now`: those not under way in the east.
 * From 7:30 AM there (app/chance.ts UNDER_WAY_AT) the eastern states have no chance for today any
 * more, so nothing can be said of every state's.
 */
export function daysAhead(days: readonly LocalDate[], now: Date): LocalDate[] {
  const today = localDay(now, ZONE);
  const underWay = localDay(new Date(now.getTime() + 16.5 * HOUR_MS), ZONE) !== today;
  return days.filter(
    (day) => today !== null && isSchoolDay(day) && (underWay ? day > today : day >= today),
  );
}

/** With no day ahead in the file: none where tomorrow is a day off, else not known. */
export function noDayAhead(now: Date): AnswerChance | null {
  const today = localDay(now, ZONE);
  return today !== null && !isSchoolDay(nextDay(today)) ? { none: true } : null;
}

/** The states over LOW_CHANCE on any of the days, the highest first. */
export function overLow(
  rows: readonly (readonly [code: string, percents: readonly number[]])[],
): (readonly [code: string, percents: readonly number[]])[] {
  const most = ([, percents]: (typeof rows)[number]): number => Math.max(...percents);
  return rows
    .filter((row) => most(row) > LOW_CHANCE)
    .sort((a, b) => most(b) - most(a) || (a[0] < b[0] ? -1 : 1));
}

/** What a school counts as: its district, or itself outside one. */
export function unitKey(school: number, places: AnswerPlaces): UnitKey {
  const district = places.districtOf(school);
  return district < 0 ? `s${String(school)}` : `d${String(district)}`;
}

interface Unit {
  readonly key: UnitKey;
  readonly state: string;
  /** How many of its schools have each status. */
  readonly having: Map<StatusKey, number>;
}

/**
 * The units with something posted for a day; null where a state of one is not known, since then
 * nothing can be said of "every other state".
 */
function unitsOn(closings: ClosingsFile, day: LocalDate, places: AnswerPlaces): Unit[] | null {
  const units = new Map<UnitKey, Unit>();
  for (const group of closings.days) {
    if (group.day !== day) continue;
    const { schools, statuses } = decodedDay(group);
    for (const [i, school] of schools.entries()) {
      const district = places.districtOf(school);
      const key = unitKey(school, places);
      let unit = units.get(key);
      if (unit === undefined) {
        const state =
          district < 0 ? places.stateOfSchool(school) : places.stateOfDistrict(district);
        if (state === null) return null;
        unit = { key, state, having: new Map() };
        units.set(key, unit);
      }
      const status = STATUS_KEYS[statuses[i] ?? 0] ?? 'closed';
      unit.having.set(status, (unit.having.get(status) ?? 0) + 1);
    }
  }
  return [...units.values()];
}

/** The units posted on the days the answer speaks of, where they are few enough to be named. */
export function fewUnits(
  closings: ClosingsFile,
  now: Date,
  places: AnswerPlaces,
): readonly UnitKey[] {
  const spoken = answerDays(now, new Set(closings.days.map(({ day }) => day)));
  const keys = (spoken?.days ?? []).flatMap((day) =>
    (unitsOn(closings, day, places) ?? []).map(({ key }) => key),
  );
  const each = [...new Set(keys)];
  return each.length > NAMED_UNITS_MOST ? [] : each;
}

/** A unit by its name, where one status is the whole of it; null for any other. */
function namedUnit({ key, having }: Unit, names: AnswerFacts['names']): NamedUnit | null {
  const known = names[key];
  const [only, more] = having;
  if (known === undefined || only === undefined || more !== undefined) return null;
  const [name, place, href, schools] = known;
  const [status, count] = only;
  const unit = { status, name, place, href };
  return count < schools ? { ...unit, some: [count, schools] } : unit;
}

/** Whether a file made at `time` still stands at `now`. */
function isFresh(time: number, now: Date): boolean {
  const age = now.getTime() - time;
  return age <= ANSWER_FRESH_MS && age >= -AHEAD_MS;
}

/**
 * The answer at `now`, or null where the closings file is too old to answer from, or lists a
 * school whose state is not known. `places` is asked only where the file lists a school for a day the answer speaks of.
 */
export function answerInput(
  closings: ClosingsFile,
  facts: Pick<AnswerFacts, 'at' | 'chance' | 'directory' | 'names'>,
  now: Date,
  places: AnswerPlaces,
): AnswerInput | null {
  const at = new Date(closings.generated_at);
  if (!isFresh(at.getTime(), now)) return null;
  const filed = new Set(
    closings.days.filter((group) => group.gaps.length > 0).map(({ day }) => day),
  );
  const spoken = answerDays(now, filed);
  if (spoken === null) return null;
  const { today } = spoken;
  // Another directory's positions are other schools.
  const own = facts.directory !== null && sameStamp(facts.directory, closings.directory);
  const names = own ? facts.names : {};
  const days: AnswerDay[] = [];
  for (const day of spoken.days) {
    const units = filed.has(day) ? unitsOn(closings, day, places) : [];
    if (units === null) return null;
    const counts = new Map<string, number>();
    for (const { state } of units) counts.set(state, (counts.get(state) ?? 0) + 1);
    const named =
      units.length > NAMED_UNITS_MOST ? [null] : units.map((unit) => namedUnit(unit, names));
    days.push({
      day,
      states: [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)),
      kinds: STATUS_KEYS.filter((status) => units.some(({ having }) => having.has(status))),
      named: named.every((unit) => unit !== null) ? named : null,
    });
  }
  const { schools } = closings.directory;
  return { at, today, days, chance: chanceNow(facts, now), schools };
}

/**
 * The chances the build kept, while they stand, for the days still ahead; else, in the days off
 * every chance is left out for (the calendar the chances are made by), none, which needs no file;
 * else not known. The one rule for the front page's answer and for /snow-day-chance/.
 */
export function chanceNow(
  { at, chance }: Pick<AnswerFacts, 'at' | 'chance'>,
  now: Date,
): AnswerChance | null {
  const today = localDay(now, ZONE);
  if (today === null) return null;
  if (at !== null && chance !== null && isFresh(Date.parse(at), now)) {
    if (chance.none) return chance;
    const days = daysAhead(chance.days, now);
    if (days.length === 0) return noDayAhead(now);
    const ahead = chance.days.map((day) => days.includes(day));
    const over = chance.over.map(
      ([code, percents]) => [code, percents.filter((_percent, i) => ahead[i])] as const,
    );
    return { none: false, days, over: overLow(over) };
  }
  const off = !isSchoolDay(today) && !isSchoolDay(nextDay(today));
  return off && nextChance(today).after !== null ? { none: true } : null;
}
