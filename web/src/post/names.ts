/** The districts of the directory as a post names them: each by its name in use, New York City as one. */
import { ownDistrict } from '../app/school';
import { districtName } from '../copy-post';
import type { Directory } from '../data/directory';

/** A district's name, by its position ("Fort Wayne", "Joliet District 86"). */
export function nameOf(directory: Directory, district: number): string {
  const id = directory.meta.districts.ids[district] ?? '';
  return districtName(id, ownDistrict(id, directory.meta.districts.names[district] ?? '').district);
}

/** New York City's 32 numbered districts, as the directory writes them (pipeline social/storm.py NYC_PART). */
const NEW_YORK_PART = /^new york city geographic district #/iu;

/** What an area's words count as one district. */
export interface Units {
  /** The district it stands for: the first of New York City's for each of them, else itself. */
  readonly of: (district: number) => number;
  /** Every district of a unit. */
  readonly members: (unit: number) => readonly number[];
  /** Whether a unit is New York City. */
  readonly city: (unit: number) => boolean;
}

const known = new WeakMap<Directory, Units>();

export function unitsOf(directory: Directory): Units {
  const made = known.get(directory);
  if (made !== undefined) return made;
  const parts = directory.meta.districts.names.flatMap((name, district) =>
    NEW_YORK_PART.test(name) ? [district] : [],
  );
  const own = new Set(parts);
  const units: Units = {
    of: (district) => (own.has(district) ? (parts[0] ?? district) : district),
    members: (unit) => (own.has(unit) ? parts : [unit]),
    city: (unit) => own.has(unit),
  };
  known.set(directory, units);
  return units;
}
