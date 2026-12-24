/**
 * One day, ready to tell: its record beside the school directory, which school is in which
 * state, and the story of any place in it. Pure: site.ts reads the files.
 */
import { stateOf } from './place.ts';
import type { Place, Shape } from './place.ts';
import { LATE, darkThen, minuteOn, offsetOf, onOneClock } from './record.ts';
import type { DayRecord, Run } from './record.ts';
import type { Site } from './site.ts';
import { NothingLit, tell } from './story.ts';
import type { School, Story } from './story.ts';

/** A place's day: its story and the clock it is told on. */
export interface Told {
  readonly story: Story;
  /** The time zone most of the place's lit schools keep. */
  readonly clock: string;
  /** The schools of the place lit at the story's end, by their place in the directory. */
  readonly lit: readonly number[];
  /** How many of those the site's own map had dark at that minute (record.ts settle). */
  readonly dark: number;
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

export interface Day {
  readonly record: DayRecord;
  /** The story of `place`, or null when nothing was lit there, or nothing stayed so. */
  tell(place: Place): Told | null;
}

/** The clock of the news: what a day is told on when no place's own does. */
export const EAST = 'America/New_York';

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
  const zoneOf = (school: number): string => site.zoneOf(school) ?? EAST;
  // The map lights no school whose clock it does not know.
  const runs = record.runs.filter(({ school }) => site.zoneOf(school) !== null);
  const states = new Map(
    runs.map(({ school }) => {
      const { lon, lat } = at(school);
      return [school, stateOf(site.ids[school] ?? '', lon, lat, shapes)];
    }),
  );
  return {
    record,
    tell(place) {
      const inPlace = ({ school }: Run): boolean => {
        const state = states.get(school) ?? null;
        return state !== null && place.states.has(state);
      };
      const own = runs.filter(inPlace);
      if (own.length === 0) return null;
      const zones = new Map<string, number>();
      for (const { school } of own) zones.set(zoneOf(school), (zones.get(zoneOf(school)) ?? 0) + 1);
      const clock = [...zones].sort((a, b) => b[1] - a[1])[0]?.[0] ?? EAST;
      const changes = onOneClock({ day, runs: own }, zoneOf, clock);
      const around = onOneClock({ day, runs: runs.filter((run) => !inPlace(run)) }, zoneOf, clock);
      let story: Story;
      try {
        story = tell(changes, at, around);
      } catch (error) {
        // One quiet state must not take the whole table of a storm morning with it.
        if (error instanceof NothingLit) return null;
        throw error;
      }
      const lit = new Set<number>();
      for (const { school, minute, status } of changes) {
        if (minute > story.end) break;
        if (status === null) lit.delete(school);
        else lit.add(school);
      }
      const base = offsetOf(clock, day);
      const dark = own.filter(
        (run) =>
          lit.has(run.school) &&
          darkThen(run, story.end - base + offsetOf(zoneOf(run.school), day)),
      ).length;
      return { story, clock, lit: [...lit], dark, now: minuteOn(record.written, day, clock) };
    },
  };
}
