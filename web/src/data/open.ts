/**
 * What a link to one school or one district reads before the rest of the page
 * comes: its open file (open-format.ts) and its part of the chances. Each is
 * taken from the request the page's head made for it (app/opener.ts), checked
 * here, and refused unless it is whole and of the page's own directory: the
 * panel then reads the full files, as it does for any school opened later.
 */

import type { DirectoryStamp, DistrictId, PredictionsFile, SchoolId } from '../types/generated';
import { recordOf } from './details';
import type { SchoolRecord } from './details';
import { KIND_FLAGS, isDetailRow } from './details-format';
import type { Directory } from './directory';
import { fetchFile } from './files';
import type { Fetch } from './files';
import { liveFetch } from './live-roots';
import { parsePredictions, parseStamp } from './map-day';
import { OPEN_FORMAT, unpackSchool } from './open-format';
import type { DistrictsFile, OpenDistrict, SchoolsFile } from './open-format';

/** Degrees in a millionth of one: a place is worked out as the directory's is (directory.ts). */
const MICRODEGREES = 1e-6;

/** The JSON of the gzipped file at `url`; null when it cannot be had. */
async function readGzipped(url: string, fetchImpl: Fetch): Promise<unknown> {
  try {
    const response = await fetchImpl(url);
    if (!response.ok || response.body === null) return null;
    const text = response.body.pipeThrough(new DecompressionStream('gzip'));
    return (await new Response(text).json()) as unknown;
  } catch {
    return null;
  }
}

/** The directory `file` was made from, when it is an open file of this format; else null. */
function openStamp(file: unknown): DirectoryStamp | null {
  if (typeof file !== 'object' || file === null) return null;
  const { v, directory } = file as Record<string, unknown>;
  return v === OPEN_FORMAT ? parseStamp(directory) : null;
}

/** A school as its open file gives it. */
export interface OpenedSchool {
  /** Its record, the same as its detail shard's (details.ts). */
  readonly record: SchoolRecord;
  readonly lon: number;
  readonly lat: number;
}

/** The school `id` in the open file at `url`, or null: not there, or not a file that reads. */
export async function readOpenSchool(
  url: string,
  id: SchoolId,
  fetchImpl: Fetch = fetchFile,
): Promise<OpenedSchool | null> {
  const file = await readGzipped(url, fetchImpl);
  const stamp = openStamp(file);
  if (stamp === null) return null;
  try {
    const found = unpackSchool(file as SchoolsFile, id);
    if (found === null || !isDetailRow(found.row) || found.position >= stamp.schools) return null;
    return {
      record: recordOf(found.row, found.position, stamp),
      lon: found.lon * MICRODEGREES,
      lat: found.lat * MICRODEGREES,
    };
  } catch {
    return null;
  }
}

/** A district as its open file gives it. */
export interface OpenedDistrict {
  /**
   * The directory, holding this district and its schools alone, each at its own position: enough
   * for the district's own panel and its place on the map, and for nothing else.
   */
  readonly directory: Directory;
  /** [west, south, east, north] around its schools, or null when it has none. */
  readonly bounds: readonly [number, number, number, number] | null;
  /** What each of its schools is, by id. */
  readonly records: ReadonlyMap<string, SchoolRecord>;
}

function isColumn(value: unknown, length: number, of: (item: unknown) => boolean): boolean {
  return Array.isArray(value) && value.length === length && value.every(of);
}

const isText = (value: unknown): boolean => typeof value === 'string';
const isWhole = (value: unknown): boolean => Number.isInteger(value);
const isGrade = (value: unknown): boolean => value === null || typeof value === 'string';

/** Whether `district` reads: its columns whole, and in the directory's bounds. */
function reads(district: OpenDistrict | undefined, stamp: DirectoryStamp): boolean {
  if (district === undefined || !Array.isArray(district.ids)) return false;
  const { index, first, ids } = district;
  const count = ids.length;
  return (
    [index, first].every((n) => isWhole(n) && n >= 0) &&
    index < stamp.districts &&
    first + count <= stamp.schools &&
    typeof district.name === 'string' &&
    isColumn(ids, count, isText) &&
    isColumn(district.names, count, isText) &&
    isColumn(district.at, count * 2, isWhole) &&
    isColumn(district.flags, count, isWhole) &&
    isColumn(district.low, count, isGrade) &&
    isColumn(district.high, count, isGrade)
  );
}

/** A list of `length` with `values` from `first` on, and nothing anywhere else. */
function sparse(length: number, first: number, values: readonly string[]): string[] {
  const list: string[] = [];
  list.length = length;
  values.forEach((value, n) => {
    list[first + n] = value;
  });
  return list;
}

/** The district `id` in the open file at `url`, or null: not there, or not a file that reads. */
export async function readOpenDistrict(
  url: string,
  id: DistrictId,
  fetchImpl: Fetch = fetchFile,
): Promise<OpenedDistrict | null> {
  const file = (await readGzipped(url, fetchImpl)) as Partial<DistrictsFile> | null;
  const stamp = openStamp(file);
  const own = file?.d?.[id];
  if (stamp === null || own === undefined || !reads(own, stamp)) return null;
  const { index, first, name } = own;
  const ids = own.ids.map((rest) => `${id}${rest}`);
  const e6 = new Int32Array(stamp.schools * 2);
  e6.set(own.at, first * 2);
  const lngLat = new Float64Array(stamp.schools * 2);
  own.at.forEach((value, n) => {
    lngLat[first * 2 + n] = value * MICRODEGREES;
  });
  const district = new Int32Array(stamp.schools).fill(-1);
  district.fill(index, first, first + ids.length);
  const kind = new Uint8Array(stamp.schools);
  kind.set(own.flags, first);
  const at = new Map(ids.map((school, n) => [school, first + n]));
  const directory: Directory = {
    meta: {
      schema_version: 1,
      generated_on: stamp.generated_on,
      count: stamp.schools,
      ids: sparse(stamp.schools, first, ids),
      names: sparse(stamp.schools, first, own.names),
      districts: {
        ids: sparse(stamp.districts, index, [id]),
        names: sparse(stamp.districts, index, [name]),
      },
    } as unknown as Directory['meta'],
    count: stamp.schools,
    lngLat,
    e6,
    district,
    kind,
    schoolIndex: (school) => at.get(school) ?? -1,
    districtIndex: (other) => (other === id ? index : -1),
  };
  const records = new Map(
    ids.map((school, n): [string, SchoolRecord] => {
      const flags = own.flags[n] ?? 0;
      const low = own.low[n] ?? null;
      const high = own.high[n] ?? null;
      return [
        school,
        {
          id: school,
          index: first + n,
          name: own.names[n] ?? '',
          private: (flags & KIND_FLAGS.private) !== 0,
          charter: (flags & KIND_FLAGS.charter) !== 0,
          virtual: (flags & KIND_FLAGS.virtual) !== 0,
          district: { index, id, name },
          street: null,
          city: null,
          state: own.state ?? '',
          zip: null,
          county: null,
          grades: low === null || high === null ? null : { low, high },
          enrollment: null,
          phone: null,
          nearby: [],
          directory: stamp,
        },
      ];
    }),
  );
  const lons = ids.map((_id, n) => (own.at[n * 2] ?? 0) * MICRODEGREES);
  const lats = ids.map((_id, n) => (own.at[n * 2 + 1] ?? 0) * MICRODEGREES);
  const bounds =
    ids.length === 0
      ? null
      : ([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)] as const);
  return { directory, bounds, records };
}

/**
 * One part of the chances: predictions/latest.json with the districts and private schools of the
 * part alone, each entry as that file has it.
 */
export interface PredictionsPart extends PredictionsFile {
  /** Each of its private schools' place in latest.json's own list, which the standing file goes by. */
  readonly school_rows: readonly number[];
}

/** The part at `url` (its number in its name), checked as the whole file is; null for anything else. */
export async function readPart(
  url: string,
  fetchImpl: Fetch = liveFetch,
): Promise<PredictionsPart | null> {
  try {
    const response = await fetchImpl(url, { cache: 'no-cache' });
    if (!response.ok) return null;
    const value = (await response.json()) as unknown;
    if (parsePredictions(value) === null) return null;
    const {
      part,
      school_rows: rows,
      schools,
    } = value as Partial<PredictionsPart> & {
      part?: unknown;
    };
    if (!url.endsWith(`/${String(part)}.json`)) return null;
    if (!isColumn(rows, (schools ?? []).length, isWhole)) return null;
    return value as PredictionsPart;
  } catch {
    return null;
  }
}
