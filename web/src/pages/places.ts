/**
 * The county and town pages' places (docs/school-pages.md): each county and town that more than
 * one public school district runs schools in, with its schools and districts, from the addresses
 * the directory gives. A place with one district has no page: its page would say again what the
 * district's own page says. A state's prisons or a county's office of education is no second
 * district. Of a town and its county that hold nearly the same schools, one has a page.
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

/**
 * Agencies the federal list has as districts, which nobody searches a town's closings for: a
 * place's second district is a real one. Their schools are listed with the private ones. Illinois
 * writes "ESD" for an elementary school district, so the letters alone say nothing.
 */
const AGENCY =
  /\b(?:corrections?|juvenile|human (?:services|resources)|mental health|youth services|offices? of|department of children|boces|roe|isc|educational? service (?:agency|cent(?:er|re)|district|unit)|regional esd|intermediate (?:school district|unit))\b/iu;

/** How much of a town's and its county's schools both hold, from which they are one place. */
const ONE_PLACE = 0.9;

/** The most schools of such a place people name by its county: Brooklyn is more than Kings County. */
const COUNTY_MOST = 60;

/** How far apart the first three digits of ZIP codes in one town are: two towns can share a name. */
const ZIP_REACH = 3;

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
    const near = kind === 'town' ? sameTown(here) : here;
    const districts = new Map<DistrictEntry, SchoolEntry[]>();
    const others: SchoolEntry[] = [];
    for (const school of near) {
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
    const regular: [DistrictEntry, SchoolEntry[]][] = [];
    for (const [district, list] of districts) {
      if (!AGENCY.test(district.name) && list.some((school) => school.kind === 'public')) {
        regular.push([district, list]);
      } else others.push(...list);
    }
    const first = near[0];
    if (regular.length < PLACE_DISTRICTS || first === undefined) continue;
    places.set(path, {
      kind,
      name: [...names].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '',
      state: first.state,
      stateName: first.stateName,
      path,
      schools: near,
      districts: regular
        .map(([district, list]) => ({ district, here: list }))
        .sort((a, b) => byName(a.district, b.district)),
      others: others.sort(byName),
    });
  }
  for (const town of [...places.values()].filter(({ kind }) => kind === 'town')) {
    const counties = new Set(
      town.schools.map(({ state, county }) => countyPath(state, county ?? '')),
    );
    for (const path of counties) {
      const county = places.get(path);
      if (county === undefined || !onePlace(town.schools, county.schools)) continue;
      // Manhattan's addresses say "New York", which people type for the whole city.
      const manhattan = town.path === townPath('NY', 'New York');
      const byTown = county.schools.length > COUNTY_MOST && !manhattan;
      places.delete(byTown ? county.path : town.path);
    }
  }
  return places;
}

/** A town's schools near one another, by their ZIP codes: another town of its name is left out. */
function sameTown(here: readonly SchoolEntry[]): readonly SchoolEntry[] {
  if (here.some((school) => NYC_COUNTIES.has(school.county ?? ''))) return here;
  const areas = new Map<number, number>();
  const areaOf = (school: SchoolEntry): number | null =>
    school.zip === null ? null : Number(school.zip.slice(0, 3));
  for (const school of here) {
    const area = areaOf(school);
    if (area !== null) areas.set(area, (areas.get(area) ?? 0) + 1);
  }
  const most = [...areas].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (most === undefined) return here;
  return here.filter((school) => Math.abs((areaOf(school) ?? most) - most) <= ZIP_REACH);
}

/** By name, a number in it by its worth: "District #2" before "District #10". */
export function byName(a: { readonly name: string }, b: { readonly name: string }): number {
  return a.name.localeCompare(b.name, 'en', { numeric: true });
}

/** Whether a town and a county hold nearly the same schools. */
function onePlace(town: readonly SchoolEntry[], county: readonly SchoolEntry[]): boolean {
  const inCounty = new Set(county.map((school) => school.index));
  const both = town.filter((school) => inCounty.has(school.index)).length;
  return both >= ONE_PLACE * Math.max(town.length, county.length);
}
