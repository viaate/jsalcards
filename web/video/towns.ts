/**
 * The cities a reel's hashtags name: where most of its schools' students are.
 *
 * A city is one the site's own map names (public/geo/us-names.*.json) with no bigger one within 25
 * miles, as the posts on X have their areas (pipeline/snowlight/social/storm.py), and each school
 * counts for the nearest within 40 miles. The city itself has to have closed too, not only towns
 * far out. Where the map names none, the town of the schools' own addresses is taken when it is no
 * small one. Never a school's or a district's name.
 */
import { metresBetween } from '../src/data/details-format.ts';

export interface City {
  readonly name: string;
  /** The state it is in, by postal code. */
  readonly state: string;
  readonly lon: number;
  readonly lat: number;
}

/** A school as the directory has it. */
export interface Row {
  readonly lon: number;
  readonly lat: number;
  /** The town of its address, as NCES writes it ("GRAND RAPIDS"), or null. */
  readonly town: string | null;
  readonly students: number;
}

const MILE = 1609.344;
/** storm.py RADIUS_MILES and NEAR_MILES. */
const SAME = 25 * MILE;
const NEAR = 40 * MILE;

/** A city is named from this many of the reel's schools on ... */
const SCHOOLS = 10;
/** ... with this share of its students ... */
const SHARE = 0.1;
/**
 * ... and this share of all the schools close to its middle: people there know if it was open. On
 * Dec 15, 2026, 2 of the 338 schools this close to Indianapolis were late, and 98 of the 703 within
 * 40 miles.
 */
const CLOSED_THERE = 0.1;
const CLOSE = 12 * MILE;
/** A town the map does not name is no small one from this many of the reel's students on. */
const TOWN_STUDENTS = 5000;

/** The map's cities, biggest first, without those beside a bigger one. */
export function citiesOf(
  names: unknown,
  stateAt: (lon: number, lat: number) => string | null,
): City[] {
  const { features } = names as {
    features: {
      properties: { kind: string; name: string; rank: number };
      geometry: { coordinates: [number, number] };
    }[];
  };
  const kept: City[] = [];
  const points = features
    .filter(({ properties }) => properties.kind === 'city')
    .sort((a, b) => a.properties.rank - b.properties.rank);
  for (const { properties, geometry } of points) {
    const [lon, lat] = geometry.coordinates;
    if (kept.some((city) => metresBetween(lon, lat, city.lon, city.lat) <= SAME)) continue;
    // The map draws no shape of its own for the District of Columbia.
    const state = properties.name === 'Washington' ? 'DC' : stateAt(lon, lat);
    if (state !== null) kept.push({ name: properties.name, state, lon, lat });
  }
  return kept;
}

/** The city a school is nearest to, within 40 miles, or null. */
export function nearest(cities: readonly City[], lon: number, lat: number): City | null {
  let found: City | null = null;
  let least = NEAR;
  for (const city of cities) {
    // A degree of latitude is 69 miles: most cities are out of the question at once.
    if (Math.abs(city.lat - lat) > 0.6) continue;
    const off = metresBetween(lon, lat, city.lon, city.lat);
    if (off <= least) [found, least] = [city, off];
  }
  return found;
}

/** "Grand Rapids", for "GRAND RAPIDS". */
function townName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z ]/g, '')
    .replace(/^saint /, 'st ')
    .replaceAll(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

interface Group {
  schools: number;
  students: number;
}

export interface Named {
  readonly name: string;
  readonly state: string;
  /** False for a town only the addresses name: its hashtag always says its state. */
  readonly onMap: boolean;
}

/**
 * At most `most` cities of `state` for the reel of `rows`, those with the most students first.
 * `all` are where the schools of the whole state are, closed or not.
 */
export function townsOf(
  rows: readonly Row[],
  {
    state,
    cities,
    all,
    most,
  }: {
    state: string;
    cities: readonly City[];
    all: readonly { readonly lon: number; readonly lat: number }[];
    most: number;
  },
): Named[] {
  const add = <K>(
    groups: Map<K, { schools: number; students: number }>,
    key: K,
    row: Row,
  ): void => {
    const group = groups.get(key) ?? { schools: 0, students: 0 };
    group.schools += 1;
    group.students += row.students;
    groups.set(key, group);
  };
  const students = rows.reduce((sum, row) => sum + row.students, 0);
  const bySize = <K>(groups: Map<K, Group>): [K, Group][] =>
    [...groups]
      .filter(([, group]) => group.schools >= SCHOOLS && group.students >= SHARE * students)
      .sort((a, b) => b[1].students - a[1].students);

  const near = new Map<City, Group>();
  const cityOf = rows.map(({ lon, lat }) => nearest(cities, lon, lat));
  rows.forEach((row, i) => {
    const city = cityOf[i];
    if (city?.state === state) add(near, city, row);
  });
  const closeTo = (city: City, spots: readonly { lon: number; lat: number }[]): number =>
    spots.filter(({ lon, lat }) => metresBetween(lon, lat, city.lon, city.lat) <= CLOSE).length;
  const named: City[] = [];
  for (const [city] of bySize(near)) {
    // Two cities this close are one place: St. Louis says O'Fallon too.
    const same = named.some(
      (other) => metresBetween(city.lon, city.lat, other.lon, other.lat) <= NEAR,
    );
    if (same) continue;
    const there = closeTo(city, rows);
    if (there > 0 && there >= CLOSED_THERE * closeTo(city, all)) named.push(city);
  }

  // A city of the map that is not named above was open, or is told by the one beside it: the
  // addresses do not bring it back.
  const mapped = new Set(
    cities.filter((city) => city.state === state).map(({ name }) => townName(name)),
  );
  const towns = new Map<string, Group>();
  rows.forEach((row) => {
    if (row.town === null) return;
    const town = townName(row.town);
    const told = named.some(({ lon, lat }) => metresBetween(row.lon, row.lat, lon, lat) <= NEAR);
    if (!told && !mapped.has(town)) add(towns, town, row);
  });
  const found: Named[] = named.map(({ name }) => ({ name, state, onMap: true }));
  for (const [name, group] of bySize(towns)) {
    if (group.students >= TOWN_STUDENTS) found.push({ name, state, onMap: false });
  }
  return found.slice(0, most);
}
