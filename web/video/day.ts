/**
 * One day, ready to tell: its record beside the school directory, which school is in which
 * state, and the story of any place in it. The video (storm.ts) and the plan of the reels
 * (reels.ts) both tell a day with this and nothing else, so the words under a video never say
 * another number than its last picture. Pure: open.ts reads the files.
 */
import { stateOf } from './place.ts';
import type { Place, Shape } from './place.ts';
import { CLOSED, LATE, darkThen, minuteOn, offsetOf, onOneClock } from './record.ts';
import type { Change, DayRecord, Shown } from './record.ts';
import type { Site } from './site.ts';
import { tell } from './story.ts';
import type { School, Story } from './story.ts';

/** A place's day: its story and the clock it is told on. */
export interface Told {
  readonly place: Place;
  readonly story: Story;
  /** The time zone most of the place's lit schools keep. */
  readonly clock: string;
  /** The schools of the place lit at the story's end, by their place in the directory. */
  readonly lit: ReadonlyMap<number, Shown>;
  /** How many of those the site's own map had dark at that minute (record.ts settle). */
  readonly dark: number;
  /** How many of its closed schools were late or remote after all, by their last word before noon. */
  readonly turned: number;
  /** How many more of the place's schools were closed or late by then, but not for the weather. */
  readonly others: number;
  /** Whether the lit schools that name a cause name floods, a hurricane or storms before snow and ice. */
  readonly warm: boolean;
  /** When the site wrote the record, on the story's clock. */
  readonly now: number;
}

/**
 * Until this hour late starts still turn into closings by the dozen, so a story of a day in
 * progress that is mostly about late starts may not hold.
 */
const TURNED_BY = 9 * 60;

/** Whether a story of a day in progress is mostly late starts too early to trust them. */
export function mayTurn({ story, now }: Told, final: boolean): boolean {
  return !final && story.lead === LATE && now < TURNED_BY;
}

const NOON = 12 * 60;

/** Causes the record names (schemas/vocab.py Reason): winter storm and ice; floods, hurricane and severe storms. */
const WINTER = new Set([0, 1]);
const WARM = new Set([3, 4, 5]);

export interface Day {
  readonly record: DayRecord;
  /** Where a school stands. */
  at(school: number): School;
  /** The state it is in by postal code, or null outside the map. */
  stateOf(school: number): string | null;
  /** The story of `place`, or null when it has none: nothing was lit there, or not for long. */
  tell(place: Place): Told | null;
}

/** The clock of the news: what a day is told on when no place's own does. */
const EAST = 'America/New_York';

export function dayIn(
  record: DayRecord,
  site: Pick<Site, 'ids' | 'lngLat' | 'zoneOf'>,
  shapes: readonly Shape[],
): Day {
  const { day } = record;
  const at = (school: number): School => ({
    lon: site.lngLat[school * 2] ?? 0,
    lat: site.lngLat[school * 2 + 1] ?? 0,
  });
  const states = new Map<number, string | null>();
  const stateIn = (school: number): string | null => {
    let state = states.get(school);
    if (state === undefined) {
      const { lon, lat } = at(school);
      state = stateOf(site.ids[school] ?? '', lon, lat, shapes);
      states.set(school, state);
    }
    return state;
  };
  const zoneOf = (school: number): string => site.zoneOf(school) ?? EAST;
  // The map lights no school whose clock it does not know.
  const known = ({ school }: { school: number }): boolean => site.zoneOf(school) !== null;
  const runs = record.runs.filter(known);
  const others = record.others.filter(known);
  return {
    record,
    at,
    stateOf: stateIn,
    tell(place) {
      const inPlace = ({ school }: { school: number }): boolean => {
        const state = stateIn(school);
        return state !== null && place.states.has(state);
      };
      const own = runs.filter(inPlace);
      if (own.length === 0) return null;
      const zones = new Map<string, number>();
      for (const { school } of own) zones.set(zoneOf(school), (zones.get(zoneOf(school)) ?? 0) + 1);
      const clock = [...zones].sort((a, b) => b[1] - a[1])[0]?.[0] ?? EAST;
      const changes = onOneClock({ day, runs: own }, zoneOf, clock);
      const around = onOneClock({ day, runs: runs.filter((run) => !inPlace(run)) }, zoneOf, clock);
      const story = tell(changes, at, around);
      if (story === null) return null;
      const lit = new Map<number, Shown>();
      for (const { school, minute, status } of changes) {
        if (minute > story.end) break;
        if (status === null) lit.delete(school);
        else lit.set(school, status);
      }
      const last = new Map<number, Change>();
      for (const change of changes) if (change.minute <= NOON) last.set(change.school, change);
      const turned = [...lit].filter(([school, status]) => {
        const word = last.get(school);
        return status === CLOSED && (word?.status === LATE || word?.turned === true);
      }).length;
      /** The story's last minute on a school's own clock. */
      const endAt = (school: number): number =>
        story.end - offsetOf(clock, day) + offsetOf(zoneOf(school), day);
      const shown = own.filter(({ school }) => lit.has(school));
      const naming = (some: ReadonlySet<number>): number =>
        shown.filter(({ cause }) => cause !== null && some.has(cause)).length;
      return {
        place,
        story,
        clock,
        lit,
        dark: shown.filter((run) => darkThen(run, endAt(run.school))).length,
        turned,
        others: others.filter(
          (one) => inPlace(one) && !lit.has(one.school) && one.minute <= endAt(one.school),
        ).length,
        warm: naming(WARM) > naming(WINTER),
        now: minuteOn(record.written, day, clock),
      };
    },
  };
}
