// @ts-check
/**
 * Where search puts a city.
 *
 * A Census place's point is inside the place, but a city whose limits take in
 * open water can have it out on the water: San Francisco's is 48 km out at
 * sea, by the Farallon Islands, where the map would open on nothing. (The
 * map's own city names have the same trap: namePoint in build-geo.mjs.)
 */

/** Schools of its own a city needs for them to say where it is. */
const OWN_SCHOOLS = 5;
/** A point with no school at all within this many metres is no city's middle. */
const SCHOOL_METRES = 20_000;

/** @param {number[]} values */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  const upper = sorted[half] ?? NaN;
  return sorted.length % 2 === 1 ? upper : ((sorted[half - 1] ?? NaN) + upper) / 2;
}

/**
 * The cities, each one whose point is far from every school, though it has
 * OWN_SCHOOLS or more by town and state, put at the middle of its own. A
 * point near other towns' schools is on land people live on, and the schools
 * of its name are a namesake's (a township elsewhere in the state). A name two
 * places of one state have is left alone too.
 * @template {{ name: string, state: string, lat: number, lon: number }} City
 * @param {readonly City[]} cities
 * @param {readonly { sub: string, lat: number, lon: number }[]} schools their `sub` "Town, ST"
 * @param {(lon1: number, lat1: number, lon2: number, lat2: number) => number} metresBetween
 * @returns {{ cities: City[], moved: string[] }}
 */
export function cityPoints(cities, schools, metresBetween) {
  /** @type {Map<string, { sub: string, lat: number, lon: number }[]>} */
  const byTown = new Map();
  for (const school of schools) {
    const town = school.sub.toLowerCase();
    const list = byTown.get(town);
    if (list) list.push(school);
    else byTown.set(town, [school]);
  }
  const townOf = (/** @type {City} */ city) => `${city.name}, ${city.state}`.toLowerCase();
  /** @type {Map<string, number>} */
  const named = new Map();
  for (const city of cities) named.set(townOf(city), (named.get(townOf(city)) ?? 0) + 1);
  /** @type {string[]} */
  const moved = [];
  const placed = cities.map((city) => {
    const own = byTown.get(townOf(city)) ?? [];
    if (own.length < OWN_SCHOOLS || named.get(townOf(city)) !== 1) return city;
    const near = (/** @type {{ lat: number, lon: number }} */ { lat, lon }) =>
      metresBetween(city.lon, city.lat, lon, lat) <= SCHOOL_METRES;
    if (own.some(near) || schools.some(near)) return city;
    moved.push(`${city.name}, ${city.state}`);
    return {
      ...city,
      lat: Number(median(own.map(({ lat }) => lat)).toFixed(6)),
      lon: Number(median(own.map(({ lon }) => lon)).toFixed(6)),
    };
  });
  return { cities: placed, moved };
}
