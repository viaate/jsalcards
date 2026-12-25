/**
 * Which schools a town's post is about: its one clear district's, or the schools around it and
 * their biggest districts. Pure, over the site's own directory.
 */
import { KIND_FLAGS } from '../data/details-format';
import type { Directory } from '../data/directory';
import { unitsOf } from './names';

export interface Spot {
  readonly lat: number;
  readonly lon: number;
}

export interface Area {
  /**
   * The districts it speaks for, the one with most schools there first; one for a clear district.
   * Around a city, New York City's numbered districts are one, by the first of them (names.ts).
   */
  readonly districts: readonly number[];
  /** True where the numbers are for the schools around the town, not one district's. */
  readonly area: boolean;
  /** The schools it counts, by position: the district's own, or every one around the town. */
  readonly schools: readonly number[];
  /** Around a city, the schools of its wider area, for closings just outside it; else none. */
  readonly wider: readonly number[];
}

/** A town's middle: a small town's schools within it are the town's own. */
const NEAR_MILES = 3;
/** The rings tried in turn until one holds LEAST schools: farther out where it is rural. */
const RINGS = [8, 12, 20, 30] as const;
const LEAST = 3;
const WIDER_MILES = 20;
/** More schools than this in the middle is a city, spoken for by its area. */
const TOWN_SCHOOLS = 15;
/** One district with this share of the public schools is the clear one. */
const CLEAR = 0.8;
/** An area names at most this many districts, each with this share of its public schools. */
const MOST = 4;
const SHARE = 0.05;

export function miles(a: Spot, b: Spot): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}

/** Every school of one district, but those only online. */
export function districtSchools(directory: Directory, district: number): number[] {
  const all: number[] = [];
  for (let i = 0; i < directory.count; i++) {
    if (directory.district[i] !== district) continue;
    if (((directory.kind[i] ?? 0) & KIND_FLAGS.virtual) === 0) all.push(i);
  }
  return all;
}

/** Districts by how many of `schools` each has, the most first; `as` says which count as one. */
function ranked(
  directory: Directory,
  schools: readonly number[],
  as = (district: number): number => district,
): [number, number][] {
  const counts = new Map<number, number>();
  for (const school of schools) {
    const district = directory.district[school] ?? -1;
    if (district >= 0) counts.set(as(district), (counts.get(as(district)) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}

function clearOne(directory: Directory, schools: readonly number[]): number | null {
  const order = ranked(directory, schools);
  const total = order.reduce((sum, [, count]) => sum + count, 0);
  const first = order[0];
  return first !== undefined && first[1] >= CLEAR * total ? first[0] : null;
}

/** The schools a town's post is about, or null with none within the widest ring. */
export function areaAround(directory: Directory, spot: Spot): Area | null {
  const widest = RINGS[RINGS.length - 1] ?? 30;
  const found: { school: number; away: number }[] = [];
  for (let i = 0; i < directory.count; i++) {
    const lon = directory.lngLat[i * 2] ?? 0;
    const lat = directory.lngLat[i * 2 + 1] ?? 0;
    if (Math.abs(lat - spot.lat) > widest / 68 || Math.abs(lon - spot.lon) > widest / 25) continue;
    if (((directory.kind[i] ?? 0) & KIND_FLAGS.virtual) !== 0) continue;
    const away = miles(spot, { lat, lon });
    if (away <= widest) found.push({ school: i, away });
  }
  const within = (ring: number): number[] =>
    found.filter(({ away }) => away <= ring).map(({ school }) => school);
  const one = (district: number): Area => ({
    districts: [district],
    area: false,
    schools: districtSchools(directory, district),
    wider: [],
  });
  const middle = within(NEAR_MILES);
  if (middle.length > 0 && middle.length <= TOWN_SCHOOLS) {
    const own = clearOne(directory, middle);
    if (own !== null) return one(own);
  }
  const ring = RINGS.find((each) => within(each).length >= LEAST) ?? widest;
  const schools = within(ring);
  const own = clearOne(directory, schools);
  if (own !== null) return one(own);
  const order = ranked(directory, schools, unitsOf(directory).of);
  const total = order.reduce((sum, [, count]) => sum + count, 0);
  const big = order.filter(([, count]) => count >= SHARE * total).slice(0, MOST);
  if (big.length === 0) return null;
  return {
    districts: big.map(([district]) => district),
    area: true,
    schools,
    wider: within(WIDER_MILES),
  };
}
