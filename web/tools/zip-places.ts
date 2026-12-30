/**
 * What the finder's files (find-files.ts) say of a ZIP code: the districts there and the few schools
 * nearest its point, from the area files the map's own ZIP codes open (src/data/areas-format.ts).
 * A ZIP code with no school of its own and none within two miles, about one in four, has the nearest
 * ones farther out, as the post page has it.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { AreaRow } from '../src/data/areas-format.ts';
import { KIND_FLAGS } from '../src/data/details-format.ts';
import type { Listed } from '../src/search/find-format.ts';
import type { OpenSources } from './open-files.ts';

/** points.bin (src/data/directory.ts): its header, a school's bytes, and where its flags are. */
const POINTS_HEADER = 16;
const POINTS_RECORD = 13;
const FLAGS_AT = 12;
const MILLIONTH = 1e6;

/** The most districts and schools of one ZIP code, and schools where no district is there. */
const DISTRICTS = 3;
const SCHOOLS = 3;
const ALONE = 5;
/** How far the nearest school of an empty ZIP code may be: 20 miles. */
const FAR_METRES = 20 * 1609.344;
const METRES_PER_DEGREE = 111_195;
/** Schools by the square of half a degree they are in, whose side is over 20 miles as far north as Juneau. */
const SQUARE = 0.5;

interface Point {
  readonly position: number;
  readonly lon: number;
  readonly lat: number;
}

/** Every school but those only online, by its square. */
function squares(points: Buffer): Map<string, Point[]> {
  const all = new Map<string, Point[]>();
  const count = (points.length - POINTS_HEADER) / POINTS_RECORD;
  for (let position = 0; position < count; position++) {
    const at = POINTS_HEADER + POINTS_RECORD * position;
    if (((points[at + FLAGS_AT] ?? 0) & KIND_FLAGS.virtual) !== 0) continue;
    const lon = points.readInt32LE(at) / MILLIONTH;
    const lat = points.readInt32LE(at + 4) / MILLIONTH;
    const key = `${String(Math.floor(lon / SQUARE))} ${String(Math.floor(lat / SQUARE))}`;
    const square = all.get(key);
    if (square === undefined) all.set(key, [{ position, lon, lat }]);
    else square.push({ position, lon, lat });
  }
  return all;
}

/** The positions of the schools nearest a point, within FAR_METRES. */
function nearest(all: ReadonlyMap<string, readonly Point[]>, lon: number, lat: number): number[] {
  const wide = Math.cos((lat * Math.PI) / 180);
  const found: { readonly position: number; readonly away: number }[] = [];
  for (const dx of [-1, 0, 1]) {
    for (const dy of [-1, 0, 1]) {
      const key = `${String(Math.floor(lon / SQUARE) + dx)} ${String(Math.floor(lat / SQUARE) + dy)}`;
      for (const point of all.get(key) ?? []) {
        const away = METRES_PER_DEGREE * Math.hypot(point.lat - lat, (point.lon - lon) * wide);
        if (away <= FAR_METRES) found.push({ position: point.position, away });
      }
    }
  }
  return found
    .sort((a, b) => a.away - b.away || a.position - b.position)
    .slice(0, ALONE)
    .map(({ position }) => position);
}

/** The districts and schools to tell for each ZIP code: the district with most schools there first. */
export function zipPlaces(
  dir: string,
  areas: string,
  sources: OpenSources,
  listed: readonly Listed[],
): Map<string, Listed[]> {
  const read = (file: string): unknown =>
    JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as unknown;
  const all = squares(readFileSync(path.join(dir, sources.points)));
  const schools = new Map<number, Listed>();
  const districts = new Map<number, Listed>();
  for (const each of listed) {
    const of = each.id.length === 7 ? districts : schools;
    if (!of.has(each.position)) of.set(each.position, each);
  }
  const places = new Map<string, Listed[]>();
  const folder = path.posix.dirname(areas);
  for (const file of (read(areas) as { readonly files: readonly string[] }).files) {
    for (const [zip, lon, lat, , own, near] of (
      read(`${folder}/${file}`) as { readonly areas: readonly AreaRow[] }
    ).areas) {
      const inside = [...own, ...near].map(([position]) => position);
      const there = (inside.length > 0 ? inside : nearest(all, lon, lat)).flatMap(
        (position) => schools.get(position) ?? [],
      );
      const counts = new Map<number, number>();
      for (const { district } of there)
        if (district !== null) counts.set(district, (counts.get(district) ?? 0) + 1);
      // A district of one school is told by its school.
      const big = [...counts]
        .flatMap(([position, count]) => {
          const district = districts.get(position);
          return district === undefined || (district.schools ?? 0) < 2 ? [] : [{ district, count }];
        })
        .sort((a, b) => b.count - a.count || (b.district.schools ?? 0) - (a.district.schools ?? 0))
        .slice(0, DISTRICTS)
        .map(({ district }) => district);
      const few = there.slice(0, big.length > 0 ? SCHOOLS : ALONE);
      if (few.length > 0) places.set(zip, [...big, ...few]);
    }
  }
  return places;
}
