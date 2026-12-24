/**
 * The county and town pages' places (docs/school-pages.md): each county and town that more than
 * one public school district runs schools in, with its schools and districts, from the addresses
 * the directory gives. A place with one district has no page: its page would say again what the
 * district's own page says. A town whose schools are its county's schools has none either.
 */

import type { PlaceKind } from '../copy-pages.ts';
import type { DistrictEntry, SchoolEntry } from './render.ts';
import { countyPath, townPath } from './slug.ts';

/** A district in a place, and how many of its schools are there. */
export interface PlaceDistrict {
  readonly district: DistrictEntry;
  readonly here: readonly SchoolEntry[];
}

export interface PlaceEntry {
  readonly kind: PlaceKind;
  /** "Johnson County", "Overland Park". */
  readonly name: string;
  readonly state: string;
  readonly stateName: string;
  readonly path: string;
  readonly schools: readonly SchoolEntry[];
  readonly districts: readonly PlaceDistrict[];
  /** Its schools in no district, and those of districts of charter or online schools alone. */
  readonly others: readonly SchoolEntry[];
}

/** A place as another page links it. */
export type PlaceLink = Pick<PlaceEntry, 'name' | 'path'> & { readonly schools: number };

/** The fewest districts, each with a regular public school there, that give a place a page. */
export const PLACE_DISTRICTS = 2;

/** New York City, whose schools' addresses name its boroughs: its five counties together. */
const NYC = 'New York City';
const NYC_COUNTIES: ReadonlySet<string> = new Set([
  'Bronx County',
  'Kings County',
  'New York County',
  'Queens County',
  'Richmond County',
]);

/** Every county and town with a page, by path. */
export function placesOf(
  schools: readonly SchoolEntry[],
  districtOf: (school: SchoolEntry) => DistrictEntry | undefined,
): Map<string, PlaceEntry> {
  interface Found {
    readonly kind: PlaceKind;
    /** Each spelling of its name ("St. Paul", "St Paul"), and how many schools give it. */
    readonly names: Map<string, number>;
    readonly schools: SchoolEntry[];
  }
  const found = new Map<string, Found>();
  const put = (kind: PlaceKind, name: string, path: string, school: SchoolEntry): void => {
    let place = found.get(path);
    if (place === undefined) {
      place = { kind, names: new Map(), schools: [] };
      found.set(path, place);
    }
    place.names.set(name, (place.names.get(name) ?? 0) + 1);
    place.schools.push(school);
  };
  for (const school of schools) {
    if (school.county !== null) {
      put('county', school.county, countyPath(school.state, school.county), school);
    }
    if (school.state === 'NY' && NYC_COUNTIES.has(school.county ?? '')) {
      put('town', NYC, townPath('NY', NYC), school);
    }
    if (school.city !== null) put('town', school.city, townPath(school.state, school.city), school);
  }
  const places = new Map<string, PlaceEntry>();
  for (const [path, { kind, names, schools: here }] of found) {
    const districts = new Map<DistrictEntry, SchoolEntry[]>();
    const others: SchoolEntry[] = [];
    for (const school of here) {
      const district = districtOf(school);
      if (district === undefined) others.push(school);
      else {
        const list = districts.get(district);
        if (list === undefined) districts.set(district, [school]);
        else list.push(school);
      }
    }
    // The federal directory lists each charter network as a district of its own: here its schools
    // are listed with the private ones, as schools, so "7 districts" counts what people call one.
    const regular = [...districts.entries()].filter(([, list]) =>
      list.some((school) => school.kind === 'public'),
    );
    for (const [, list] of [...districts.entries()].filter((entry) => !regular.includes(entry))) {
      others.push(...list);
    }
    const first = here[0];
    if (regular.length < PLACE_DISTRICTS || first === undefined) continue;
    if (kind === 'town' && first.county !== null) {
      const county = found.get(countyPath(first.state, first.county));
      if (county !== undefined && sameSchools(county.schools, here)) continue;
    }
    places.set(path, {
      kind,
      name: [...names].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '',
      state: first.state,
      stateName: first.stateName,
      path,
      schools: here,
      districts: regular
        .map(([district, list]) => ({ district, here: list }))
        .sort((a, b) => byName(a.district, b.district)),
      others: others.sort(byName),
    });
  }
  return places;
}

/** By name, a number in it by its worth: "District #2" before "District #10". */
export function byName(a: { readonly name: string }, b: { readonly name: string }): number {
  return a.name.localeCompare(b.name, 'en', { numeric: true });
}

/** Whether two lists, each in the directory's order, are the same schools. */
function sameSchools(a: readonly SchoolEntry[], b: readonly SchoolEntry[]): boolean {
  return a.length === b.length && a.every((school, i) => school.index === b[i]?.index);
}
