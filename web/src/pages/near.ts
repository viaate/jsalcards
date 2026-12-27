/**
 * The districts near a place, for the "Near here" of the district and school pages (render.ts):
 * the nearest ones by the nearest school of each, across state lines too. A district whose schools
 * are all charter or online ones (often a single school with an NCES district of its own) comes
 * only where there are too few others in reach, so a city's list names the districts around it.
 */

import { metresBetween } from '../data/details-format.ts';
import type { Points } from '../data/directory.ts';

/** How many districts a district's page names. */
export const NEAR_COUNT = 8;
/** How many of them a school's page names whatever is posted; the rest only with something posted. */
export const NEAR_ON_SCHOOL = 4;
/**
 * With more schools than this listed (a sixth of the country, a storm larger than any yet), a
 * school's page names those nearest alone, so the site stays under Pages' 1 GB on that day too.
 */
export const NEAR_LISTED_MOST = 20_000;
/** How far one may be and still be near, in metres: 100 miles. */
export const NEAR_REACH = 160_934;

/** A district near a place: its position in the directory, and how far its nearest school is. */
export interface Near {
  readonly district: number;
  readonly metres: number;
}

/** A place on the map, in degrees. */
export interface Spot {
  readonly lon: number;
  readonly lat: number;
}

/** A cell of the grid the schools are kept in, in degrees, and a degree of latitude in metres. */
const CELL = 0.1;
const DEGREE = 111_195;
/** More columns than a row of cells has, so each cell has one number. */
const COLUMNS = 4000;

/** Finds the districts nearest a place; `skip` is the place's own district, or -1. */
export type NearFinder = (from: Spot, skip: number) => Near[];

/** The finder for the schools at `points`; `kinds(i)` says whether school i is a charter or online one. */
export function nearFinder(points: Points, special: (school: number) => boolean): NearFinder {
  const column = (lon: number): number => Math.floor((lon + 180) / CELL);
  const row = (lat: number): number => Math.floor((lat + 90) / CELL);
  const cells = new Map<number, number[]>();
  const plain = new Set<number>();
  points.district.forEach((district, i) => {
    if (district < 0) return;
    if (!special(i)) plain.add(district);
    const cell = row(points.lngLat[i * 2 + 1] ?? 0) * COLUMNS + column(points.lngLat[i * 2] ?? 0);
    const schools = cells.get(cell);
    if (schools === undefined) cells.set(cell, [i]);
    else schools.push(i);
  });

  return (from, skip) => {
    const best = new Map<number, number>();
    const look = (x: number, y: number): void => {
      for (const i of cells.get(y * COLUMNS + x) ?? []) {
        const district = points.district[i] ?? -1;
        if (district === skip) continue;
        const metres = metresBetween(
          from.lon,
          from.lat,
          points.lngLat[i * 2] ?? 0,
          points.lngLat[i * 2 + 1] ?? 0,
        );
        if (metres < (best.get(district) ?? NEAR_REACH)) best.set(district, metres);
      }
    };
    const x = column(from.lon);
    const y = row(from.lat);
    // Every school within `ring` cells of the place's own is at least this far away, or looked at.
    // A cell is narrowest at its northern edge; a degree of room keeps the measure safe.
    const width = CELL * DEGREE * Math.cos(((Math.abs(from.lat) + 1) * Math.PI) / 180);
    for (let ring = 0; ring * width <= NEAR_REACH + width; ring++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.abs(dx) === ring) for (let dy = -ring; dy <= ring; dy++) look(x + dx, y + dy);
        else {
          look(x + dx, y - ring);
          look(x + dx, y + ring);
        }
      }
      let sure = 0;
      for (const [district, metres] of best) {
        if (plain.has(district) && metres <= ring * width) sure++;
      }
      if (sure >= NEAR_COUNT) break;
    }
    const byDistance = (a: Near, b: Near): number => a.metres - b.metres || a.district - b.district;
    const found = [...best].map(([district, metres]) => ({ district, metres })).sort(byDistance);
    const first = found.filter(({ district }) => plain.has(district)).slice(0, NEAR_COUNT);
    const rest = found.filter(({ district }) => !plain.has(district));
    return [...first, ...rest.slice(0, NEAR_COUNT - first.length)].sort(byDistance);
  };
}

/** The middle of some schools, or null for none. */
export function middleOf(points: Points, schools: readonly number[]): Spot | null {
  if (schools.length === 0) return null;
  let lon = 0;
  let lat = 0;
  for (const i of schools) {
    lon += points.lngLat[i * 2] ?? 0;
    lat += points.lngLat[i * 2 + 1] ?? 0;
  }
  return { lon: lon / schools.length, lat: lat / schools.length };
}
