/**
 * One school day as the reels plan it: the public record of every school, told for any place the
 * way a video of that place tells it (make.ts), so the numbers here are the numbers on its screen.
 */
import { onOneClock } from './record.ts';
import type { DayRecord, Shown } from './record.ts';
import type { Place } from './place.ts';
import { tell } from './story.ts';

/** What the plan needs to know of the school directory. */
export interface Schools {
  /** A school's time zone, or null where the site gives none: a video leaves it out. */
  zoneOf(school: number): string | null;
  /** The state it is in by postal code, or null outside the map. */
  stateOf(school: number): string | null;
  /** Its public school district, or -1. */
  districtOf(school: number): number;
}

/** The day in one place, at the end of its video. */
export interface Told {
  readonly place: Place;
  readonly closed: number;
  readonly late: number;
  /** The count the video is about. */
  readonly lead: Shown;
  /** Minutes after midnight, on `clock`. */
  readonly end: number;
  /** The clock most of the place's schools keep. */
  readonly clock: string;
  /** The schools lit at the end, by their status. */
  readonly lit: ReadonlyMap<number, Shown>;
}

/** The day in `place` as its video ends, or null when no school there was closed or late. */
export function told(record: DayRecord, schools: Schools, place: Place): Told | null {
  const runs = record.runs.filter(({ school }) => {
    const state = schools.stateOf(school);
    return state !== null && place.states.has(state) && schools.zoneOf(school) !== null;
  });
  const zoneOf = (school: number): string => schools.zoneOf(school) ?? 'America/New_York';
  const zones = new Map<string, number>();
  for (const { school } of runs) zones.set(zoneOf(school), (zones.get(zoneOf(school)) ?? 0) + 1);
  const clock = [...zones].sort((a, b) => b[1] - a[1])[0]?.[0];
  const changes = clock === undefined ? [] : onOneClock({ day: record.day, runs }, zoneOf, clock);
  if (clock === undefined || !changes.some(({ status }) => status !== null)) return null;
  // The story numbers its schools anew, in the order it asks where they are.
  const asked: number[] = [];
  const story = tell(changes, (school) => {
    asked.push(school);
    return { lon: 0, lat: 0 };
  });
  const lit = new Map<number, Shown>();
  for (const { school, status } of story.changes) {
    const id = asked[school] ?? -1;
    if (status === null) lit.delete(id);
    else lit.set(id, status);
  }
  const { closed, late, lead, end } = story;
  return { place, closed, late, lead, end, clock, lit };
}

/** Reasons the record names (pipeline/snowlight/schemas/vocab.py Reason). */
const WINTER = new Set([0, 1]);
const COLD = 2;
/** Flooding, hurricane, severe storms and heat: weather, and no snow day. */
const WARM = new Set([3, 4, 5, 6]);

/** What the record says of why. It names a reason for very few schools. */
export interface Reasons {
  /** The schools closed for something else than weather: a power cut, or a reason with no name. */
  readonly other: ReadonlySet<number>;
  /** The schools whose reason is weather that brings no snow, and those whose reason is snow or ice. */
  readonly warm: ReadonlySet<number>;
  readonly winter: ReadonlySet<number>;
}

/** Each school's last named reason. `file` is a record readDay has already checked. */
export function reasonsOf(file: unknown): Reasons {
  const { gaps, counts, reasons } = file as {
    gaps: number[];
    counts: number[];
    reasons?: (number | null)[];
  };
  const other = new Set<number>();
  const warm = new Set<number>();
  const winter = new Set<number>();
  let school = -1;
  let at = 0;
  gaps.forEach((gap, i) => {
    school += gap + 1;
    const until = at + (counts[i] ?? 0);
    const named = (reasons ?? [])
      .slice(at, until)
      .findLast((reason): reason is number => reason !== null);
    at = until;
    if (named === undefined || named === COLD) return;
    if (WINTER.has(named)) winter.add(school);
    else if (WARM.has(named)) warm.add(school);
    else other.add(school);
  });
  return { other, warm, winter };
}
