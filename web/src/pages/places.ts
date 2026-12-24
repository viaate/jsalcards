/**
 * The county and town pages' places (docs/school-pages.md): each county and town that more than
 * one public school district runs schools in, with its schools and districts, from the addresses
 * the directory gives. A place with one district has no page: its page would say again what the
 * district's own page says. A state's prisons or a county's office of education is no second
 * district. Of a town and its county that hold nearly the same schools, one has a page.
 */

import type { PlaceKind } from '../copy-pages.ts';
import type { DistrictEntry, SchoolEntry } from './render.ts';
import { connecticutCounty } from './connecticut.ts';
import { countyPath, slugOf, townPath } from './slug.ts';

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
 * writes "ESD" for an elementary school district and Texas and Minnesota "ISD" for a real one, so
 * those letters alone say nothing (AGENCY_ESD, AGENCY_ID); "Special School District" is a real
 * one's name in Arkansas and Tennessee.
 */
const AGENCY = new RegExp(
  [
    // Prisons, courts, health and family services, and their schools.
    'corrections?|juvenile|jdc|detention|human (?:services|resources)|mental health|hospital',
    'youth (?:emergency )?services?|department of|dept\\.? of|treatment (?:unit|cent(?:er|re))',
    'judicial cent(?:er|re)s?|jail|(?:training|state|rehabilitation) cent(?:er|re)|behavioral institute|administration office',
    // A state's schools for the deaf and the blind.
    'deaf|blind(?! brook)|severely disabled',
    // What several districts, a county or a region run together.
    'offices? of|boces|roe|isc|resa|resd|esa|intermediate (?:school district|unit)',
    '(?:education(?:al)?|school) services? (?:agency|cent(?:er|re)|district|unit|commission)',
    'educational services commission|jointure commission|interdistrict council|education council',
    'sp(?:ec(?:ial)?)?\\.? (?:ed(?:uc(?:ation)?)?|serv(?:ices?)?)|cooperative educational services',
    'service co-?op(?:erative)?|cooperative cent(?:er|re)|voc\\. coop|interlocal co-?op',
    'regional esd',
  ]
    .map((words) => `\\b(?:${words})(?![a-z])`)
    // Illinois names a regional office by its counties: "Clk/Cls/Cmbn/Dglas/Edgr/Mltr/Shlb".
    .concat('\\b(?:cooperative|co-?op)\\.?$', '(?:/[^/]+){4}')
    .join('|'),
  'iu',
);

/** Where "ESD" is an education service district, not an elementary one. */
const AGENCY_ESD: ReadonlySet<string> = new Set(['OR', 'WA']);

/** The NCES ids of Michigan's intermediate districts, which it names "Kent ISD". */
const AGENCY_ID = '268';

function isAgency({ id, name, state }: DistrictEntry): boolean {
  return (
    AGENCY.test(name) ||
    id.startsWith(AGENCY_ID) ||
    (AGENCY_ESD.has(state) && /\bESD\b/u.test(name))
  );
}

/** How much of a town's and its county's schools both hold, from which they are one place. */
const ONE_PLACE = 0.9;

/** The most schools of such a place people name by its county: Brooklyn is more than Kings County. */
const COUNTY_MOST = 60;

/** How far apart the first three digits of ZIP codes in one town are: two towns can share a name. */
const ZIP_REACH = 3;

/** A town's words as addresses shorten them; "St" is as often written so as whole. */
const SHORT: ReadonlyMap<string, string> = new Map([
  ['ft', 'Fort'],
  ['mt', 'Mount'],
  ['mtn', 'Mountain'],
  ['twp', 'Township'],
  ['hts', 'Heights'],
  ['hgts', 'Heights'],
  ['vly', 'Valley'],
  ['hls', 'Hills'],
  ['jct', 'Junction'],
  ['spgs', 'Springs'],
  ['spg', 'Spring'],
  ['bch', 'Beach'],
  ['pk', 'Park'],
  ['vlg', 'Village'],
]);
/** The same before a town's name: "N Little Rock". */
const SIDES: ReadonlyMap<string, string> = new Map([
  ['n', 'North'],
  ['s', 'South'],
  ['e', 'East'],
  ['w', 'West'],
]);

/** A town's name with its shortened words whole: "Ft. Worth" as "Fort Worth". */
export function wholeTown(name: string): string {
  const words = name.split(' ');
  return words
    .map((word, i) => {
      const plain = word.replace(/\.$/u, '').toLowerCase();
      const side = i === 0 && words.length > 1 ? SIDES.get(plain) : undefined;
      return side ?? SHORT.get(plain) ?? word;
    })
    .join(' ');
}

/** What every spelling of one town's name shares: "St Louis", "St. Louis" and "Saint Louis". */
function townKey(state: string, name: string): string {
  const plain = slugOf(wholeTown(name), 'town')
    .replace(/(^|-)(?:st|ste|sainte)(?=-)/gu, '$1saint')
    .replace(/^mc-/u, 'mc');
  return `${state} ${plain}`;
}

/** New York City, whose schools' addresses name its boroughs: its five counties together. */
export const NYC = 'New York City';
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
    /** Each spelling of its name ("St. Paul", "Saint Paul"), and how many schools give it. */
    readonly names: Map<string, number>;
    readonly schools: SchoolEntry[];
  }
  const found = new Map<string, Found>();
  const put = (kind: PlaceKind, name: string, key: string, school: SchoolEntry): void => {
    let place = found.get(key);
    if (place === undefined) {
      place = { kind, names: new Map(), schools: [] };
      found.set(key, place);
    }
    place.names.set(name, (place.names.get(name) ?? 0) + 1);
    place.schools.push(school);
  };
  const elsewhere = misplaced(schools);
  // Where a district has schools: its school misplaced by its address stands there all the same.
  const stands = new Map<string, number>();
  const standing = (school: SchoolEntry): string =>
    `${school.district?.id ?? ''} ${school.county ?? ''}`;
  for (const school of schools) {
    if (school.district !== null)
      stands.set(standing(school), (stands.get(standing(school)) ?? 0) + 1);
  }
  for (const school of schools) {
    const lost = elsewhere.has(school.index);
    const county = countyNameOf(school);
    if (county !== null && (!lost || (stands.get(standing(school)) ?? 0) > 1)) {
      put('county', county, countyPath(school.state, county), school);
    }
    if (lost) continue;
    if (school.state === 'NY' && NYC_COUNTIES.has(school.county ?? '')) {
      put('town', NYC, townKey('NY', NYC), school);
    }
    if (school.city !== null) {
      put('town', wholeTown(school.city), townKey(school.state, school.city), school);
    }
  }
  const places = new Map<string, PlaceEntry>();
  for (const { kind, names, schools: here } of found.values()) {
    const near = once(kind === 'town' ? sameTown(here) : here);
    const name = [...names].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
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
      if (!isAgency(district) && list.some((school) => school.kind === 'public')) {
        regular.push([district, list]);
      } else others.push(...list);
    }
    const first = near[0];
    if (regular.length < PLACE_DISTRICTS || first === undefined) continue;
    const path = (kind === 'town' ? townPath : countyPath)(first.state, name);
    places.set(path, {
      kind,
      name,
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
  // Of two places that are one, the page is the name people give it.
  for (const town of [...places.values()].filter(({ kind }) => kind === 'town')) {
    const counties = new Set(
      town.schools.map((school) => countyPath(school.state, countyNameOf(school) ?? '')),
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

/**
 * A town's schools near one another: another town of its name is left out, by its ZIP codes, unless
 * it is in a county the rest are in (one town can have far codes, and an address a wrong one).
 */
function sameTown(here: readonly SchoolEntry[]): readonly SchoolEntry[] {
  if (here.some((school) => NYC_COUNTIES.has(school.county ?? ''))) return here;
  const areas = new Map<number, number>();
  for (const school of here) {
    const area = areaOf(school);
    if (area !== null) areas.set(area, (areas.get(area) ?? 0) + 1);
  }
  const most = [...areas].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (most === undefined) return here;
  const near = (school: SchoolEntry): boolean =>
    Math.abs((areaOf(school) ?? most) - most) <= ZIP_REACH;
  const counties = new Set(here.filter(near).map((school) => school.county));
  return here.filter(
    (school) => near(school) || (school.county !== null && counties.has(school.county)),
  );
}

/** The county people search a school's closings by: Connecticut's own, not its planning region. */
function countyNameOf({ state, county, city }: SchoolEntry): string | null {
  return (state === 'CT' && city !== null ? connecticutCounty(city) : null) ?? county;
}

/** The first three digits of a school's ZIP code, or null for none. */
function areaOf(school: SchoolEntry): number | null {
  return school.zip === null ? null : Number(school.zip.slice(0, 3));
}

/** A school the federal list has twice (build.ts samePages) counts once in a place of both. */
function once(here: readonly SchoolEntry[]): readonly SchoolEntry[] {
  const paths = new Set(here.map((school) => school.path));
  return here.filter((school) => school.same === undefined || !paths.has(school.same));
}

/**
 * The schools whose address and position name two places, by index: a chain's far school listed at
 * its office, or one put at its office's place. Its county is where it stands, its town and ZIP
 * code where its mail goes; no other district's school with its ZIP code (or else its town) is in
 * its county, and no school next to it has its town or a ZIP code near its own. Its town is not
 * given it, nor its county unless its district has another school there: either would count a
 * district, a closing and a chance from hundreds of miles away.
 */
function misplaced(schools: readonly SchoolEntry[]): Set<number> {
  const groups = new Map<string, SchoolEntry[]>();
  const keysOf = ({ state, zip, city }: SchoolEntry): string[] => [
    ...(zip === null ? [] : [`zip ${zip}`]),
    ...(city === null ? [] : [townKey(state, city)]),
  ];
  for (const school of schools) {
    for (const key of keysOf(school)) {
      const list = groups.get(key);
      if (list === undefined) groups.set(key, [school]);
      else list.push(school);
    }
  }
  const at = new Map(schools.map((school) => [school.path, school]));
  const found = new Set<number>();
  for (const school of schools) {
    const area = areaOf(school);
    if (school.county === null || area === null) continue;
    const next = school.nearby.flatMap(({ path }) => at.get(path) ?? []);
    if (next.length === 0) continue;
    const town = school.city === null ? null : townKey(school.state, school.city);
    const beside = next.some(
      (other) =>
        Math.abs((areaOf(other) ?? area) - area) <= ZIP_REACH ||
        (other.city !== null && townKey(other.state, other.city) === town),
    );
    if (beside) continue;
    const others = keysOf(school)
      .map((key) =>
        (groups.get(key) ?? []).filter(
          (other) =>
            other !== school &&
            (school.district === null || other.district?.id !== school.district.id),
        ),
      )
      .find((list) => list.length > 0);
    if (
      others?.every(({ state, county }) => state !== school.state || county !== school.county) ===
      true
    ) {
      found.add(school.index);
    }
  }
  return found;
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
