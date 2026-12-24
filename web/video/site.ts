/**
 * The site's own public files a video is made from: the school directory and where each file is
 * (snowlightmap.com/data/files.json), each district's time zone (predictions/latest.json) and
 * the day's record (live/days/<day>.json). The directory's files are kept between runs, named by
 * their content; the rest is read fresh each time.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { readStamp, sameStamp } from './record.ts';
import type { Stamp } from './record.ts';

export const SITE = 'https://snowlightmap.com/';
/** Where the site reads its live files from (data/files.json names the same). */
const LIVE = 'https://viaate.github.io/snowlight-live/v1/';
const TIMEOUT_MS = 60_000;

async function read(url: string): Promise<Buffer> {
  let last: unknown;
  for (let go = 0; go < 3; go++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status === 404) throw new Error(`${url} is not there`);
      if (!response.ok) throw new Error(`${url} answered ${String(response.status)}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      last = error;
      if (error instanceof Error && error.message.endsWith('is not there')) break;
    }
  }
  throw last;
}

async function readJson(url: string): Promise<unknown> {
  return JSON.parse((await read(url)).toString('utf8')) as unknown;
}

async function kept(cache: string, path: string): Promise<Buffer> {
  const file = join(cache, basename(path));
  if (existsSync(file)) return readFileSync(file);
  const bytes = await read(`${SITE}data/${path}`);
  mkdirSync(cache, { recursive: true });
  writeFileSync(file, bytes);
  return bytes;
}

export interface Site {
  readonly stamp: Stamp;
  readonly ids: readonly string[];
  /** Longitude and latitude of each school in turn. */
  readonly lngLat: Float64Array;
  /** A school's time zone, or null where the site gives none. */
  zoneOf(school: number): string | null;
}

const HEADER = 16;
const RECORD = 13;
const NO_DISTRICT = 0xffffffff;

/** points.bin (pipeline/snowlight/directory/points.py): each school's place and district. */
export function readPoints(
  bytes: Buffer,
  stamp: Stamp,
): { lngLat: Float64Array; district: Int32Array } {
  if (
    bytes.toString('latin1', 0, 4) !== 'SLPT' ||
    bytes.readUInt16LE(4) !== 1 ||
    bytes.readUInt16LE(6) !== RECORD ||
    bytes.readUInt32LE(8) !== stamp.schools ||
    bytes.length !== HEADER + RECORD * stamp.schools
  ) {
    throw new Error("the directory's points do not read");
  }
  const lngLat = new Float64Array(stamp.schools * 2);
  const district = new Int32Array(stamp.schools);
  for (let i = 0, at = HEADER; i < stamp.schools; i++, at += RECORD) {
    lngLat[i * 2] = bytes.readInt32LE(at) / 1e6;
    lngLat[i * 2 + 1] = bytes.readInt32LE(at + 4) / 1e6;
    const index = bytes.readUInt32LE(at + 8);
    district[i] = index === NO_DISTRICT ? -1 : index;
  }
  return { lngLat, district };
}

interface Zoned {
  readonly directory: unknown;
  readonly zones: readonly string[];
  readonly districts: readonly { readonly district: number; readonly time_zone: string }[];
  readonly schools: readonly { readonly school: number; readonly zone: number }[];
}

/** The school directory alone: where every school is, by its id. */
export interface Schools {
  readonly stamp: Stamp;
  readonly ids: readonly string[];
  readonly names: readonly string[];
  readonly districtNames: readonly string[];
  /** Longitude and latitude of each school in turn. */
  readonly lngLat: Float64Array;
  readonly district: Int32Array;
  /** The files it was read from, kept on this machine. */
  readonly files: { readonly meta: string; readonly points: string };
}

export async function readSchools(cache: string): Promise<Schools> {
  const list = (await readJson(`${SITE}data/files.json`)) as {
    directory: unknown;
    files: Record<string, string>;
  };
  const stamp = readStamp(list.directory);
  const named = (plain: string): string => {
    const path = list.files[plain];
    if (path === undefined) throw new Error(`the site lists no ${plain}`);
    return path;
  };
  const paths = { meta: named('schools/meta.json'), points: named('schools/points.bin') };
  const [meta, points] = await Promise.all([kept(cache, paths.meta), kept(cache, paths.points)]);
  const { ids, names, districts } = JSON.parse(meta.toString('utf8')) as {
    ids: string[];
    names: string[];
    districts: { names: string[] };
  };
  if (ids.length !== stamp.schools || names.length !== ids.length) {
    throw new Error('the directory does not read');
  }
  const files = {
    meta: join(cache, basename(paths.meta)),
    points: join(cache, basename(paths.points)),
  };
  return { stamp, ids, names, districtNames: districts.names, ...readPoints(points, stamp), files };
}

/** Tonight's chances and closings, as the site publishes them, byte for byte. */
export async function tonight(): Promise<{ predictions: Buffer; closings: Buffer }> {
  const [predictions, closings] = await Promise.all([
    read(`${LIVE}predictions/latest.json`),
    read(`${LIVE}live/closings.json`),
  ]);
  return { predictions, closings };
}

/** The directory and its schools' time zones. */
export async function readSite(cache: string): Promise<Site> {
  const [{ stamp, ids, lngLat, district }, zoned] = await Promise.all([
    readSchools(cache),
    readJson(`${LIVE}predictions/latest.json`) as Promise<Zoned>,
  ]);
  if (!sameStamp(readStamp(zoned.directory), stamp)) {
    throw new Error('the time zones are for another edition of the directory: try again later');
  }
  const ofDistrict = new Map(zoned.districts.map((row) => [row.district, row.time_zone]));
  const ofSchool = new Map(zoned.schools.map((row) => [row.school, zoned.zones[row.zone]]));
  return {
    stamp,
    ids,
    lngLat,
    zoneOf: (school) => ofDistrict.get(district[school] ?? -1) ?? ofSchool.get(school) ?? null,
  };
}

/** The day's record, as the site publishes it. */
export async function dayFile(day: string): Promise<unknown> {
  try {
    return await readJson(`${LIVE}live/days/${day}.json`);
  } catch (error) {
    throw new Error(`the site has no record of ${day} to read`, { cause: error });
  }
}
