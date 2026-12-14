/**
 * The school directory: schools/meta.json (ids and names) and
 * schools/points.bin (where each school is), read together.
 *
 * Every other published file points into the directory by position, and
 * carries a stamp saying which directory it was written against. A file
 * whose stamp does not match the loaded directory is not read with it.
 *
 * points.bin (pipeline/snowlight/directory/points.py), little-endian:
 *
 *   header, 16 bytes: "SLPT", u16 format version, u16 record size (13),
 *                     u32 school count, u32 district count
 *   one 13-byte record per school, in meta.json order:
 *                     i32 longitude and i32 latitude in millionths of a degree,
 *                     u32 district index (0xFFFFFFFF for none), u8 kind flags
 */

import { PUBLISHED_PATHS } from '../types/generated';
import type { DirectoryStamp, DistrictId, SchoolDirectoryMeta, SchoolId } from '../types/generated';
import { DATA_PATHS, READ_TIMEOUT_MS, fetchFile, noAnswer } from './files';
import type { DataFiles, Fetch } from './files';

const MAGIC = 'SLPT';
const FORMAT_VERSION = 1;
const HEADER_BYTES = 16;
const RECORD_BYTES = 13;
const NO_DISTRICT = 0xffffffff;
const MICRODEGREES = 1e-6;
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SCHOOL_YEAR = /^\d{4}-\d{4}$/;

/** Where the directory puts each school. */
export interface Points {
  /** Longitude, latitude of each school in degrees, interleaved, in meta.json order. */
  readonly lngLat: Float64Array;
  /** Each school's position in meta.json districts, or -1 for none. */
  readonly district: Int32Array;
  /** Each school's kind flags: 0x01 private, 0x02 charter, 0x04 exclusively virtual. */
  readonly kind: Uint8Array;
  /**
   * Longitude, latitude of each school in millionths of a degree, as points.bin
   * keeps them, interleaved: what lngLat is read from. Worked out from lngLat
   * where a directory is made without points.bin.
   */
  readonly e6?: Int32Array;
}

export interface Directory extends Points {
  readonly e6: Int32Array;
  readonly meta: SchoolDirectoryMeta;
  readonly count: number;
  /** A school's position, or -1 when the directory has no such school. */
  schoolIndex(id: SchoolId): number;
  /** A district's position in meta.json districts, or -1. */
  districtIndex(id: DistrictId): number;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isStringArray(value: unknown, length: number): value is readonly string[] {
  return (
    Array.isArray(value) &&
    value.length === length &&
    value.every((item) => typeof item === 'string')
  );
}

/** meta.json, checked where the page depends on it; null for anything else. */
export function parseMeta(value: unknown): SchoolDirectoryMeta | null {
  if (typeof value !== 'object' || value === null) return null;
  const meta = value as Record<string, unknown>;
  const { districts, school_years: years } = meta;
  if (meta.schema_version !== 1) return null;
  if (typeof meta.generated_on !== 'string' || !LOCAL_DATE.test(meta.generated_on)) return null;
  if (!isCount(meta.count)) return null;
  if (!isStringArray(meta.ids, meta.count) || !isStringArray(meta.names, meta.count)) return null;
  if (typeof districts !== 'object' || districts === null) return null;
  const { ids, names } = districts as Record<string, unknown>;
  if (!Array.isArray(ids) || !isStringArray(ids, ids.length) || !isStringArray(names, ids.length)) {
    return null;
  }
  if (typeof years !== 'object' || years === null) return null;
  const { public: publicYear, private: privateYear } = years as Record<string, unknown>;
  if (typeof publicYear !== 'string' || !SCHOOL_YEAR.test(publicYear)) return null;
  if (typeof privateYear !== 'string' || !SCHOOL_YEAR.test(privateYear)) return null;
  return value as SchoolDirectoryMeta;
}

/** points.bin for `meta`; null when it is not one, or not the same directory's. */
export function parsePoints(bytes: ArrayBuffer, meta: SchoolDirectoryMeta): Points | null {
  if (bytes.byteLength < HEADER_BYTES) return null;
  const view = new DataView(bytes);
  const magic = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3),
  );
  if (magic !== MAGIC || view.getUint16(4, true) !== FORMAT_VERSION) return null;
  if (view.getUint16(6, true) !== RECORD_BYTES) return null;
  const count = view.getUint32(8, true);
  const districts = view.getUint32(12, true);
  if (count !== meta.count || districts !== meta.districts.ids.length) return null;
  if (bytes.byteLength !== HEADER_BYTES + RECORD_BYTES * count) return null;

  const lngLat = new Float64Array(count * 2);
  const e6 = new Int32Array(count * 2);
  const district = new Int32Array(count);
  const kind = new Uint8Array(count);
  for (let i = 0, at = HEADER_BYTES; i < count; i++, at += RECORD_BYTES) {
    const x = view.getInt32(at, true);
    const y = view.getInt32(at + 4, true);
    const lon = x * MICRODEGREES;
    const lat = y * MICRODEGREES;
    const index = view.getUint32(at + 8, true);
    if (Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
    if (index !== NO_DISTRICT && index >= districts) return null;
    lngLat[i * 2] = lon;
    lngLat[i * 2 + 1] = lat;
    e6[i * 2] = x;
    e6[i * 2 + 1] = y;
    district[i] = index === NO_DISTRICT ? -1 : index;
    kind[i] = view.getUint8(at + 12);
  }
  return { lngLat, district, kind, e6 };
}

/** Positions by id, built on first use: a lookup table for 100,000 ids takes a moment. */
function lookup(ids: readonly string[]): (id: string) => number {
  let table: Map<string, number> | null = null;
  return (id) => {
    table ??= new Map(ids.map((value, index) => [value, index]));
    return table.get(id) ?? -1;
  };
}

export function createDirectory(meta: SchoolDirectoryMeta, points: Points): Directory {
  return {
    meta,
    count: meta.count,
    lngLat: points.lngLat,
    e6:
      points.e6 ?? Int32Array.from(points.lngLat, (degrees) => Math.round(degrees / MICRODEGREES)),
    district: points.district,
    kind: points.kind,
    schoolIndex: lookup(meta.ids),
    districtIndex: lookup(meta.districts.ids),
  };
}

/** A response's body, whole, telling `heard` as each piece of it comes. */
async function bodyOf(response: Response, heard: () => void): Promise<Uint8Array<ArrayBuffer>> {
  const pieces: Uint8Array[] = [];
  let length = 0;
  const reader = response.body?.getReader();
  for (;;) {
    const piece = await reader?.read();
    if (piece === undefined || piece.done) break;
    heard();
    pieces.push(piece.value);
    length += piece.value.length;
  }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const piece of pieces) {
    bytes.set(piece, at);
    at += piece.length;
  }
  return bytes;
}

/**
 * Loads the directory this build ships. Null when it does not ship one, or
 * the server answers with no directory: a file it does not have (a 404), or
 * two files that do not read together as one. Fails when either file gets no
 * answer: a failed request, a server's error or a wait it asks for (files.ts
 * noAnswer), a body that stops coming, or nothing of it for `quiet` ms (files.ts
 * READ_TIMEOUT_MS), from the server or of its body: both requests are given up
 * then. A slow download that keeps coming is never cut, however long it takes
 * (the directory is some megabytes). Fails once both reads are over, so no
 * download is left going.
 */
export async function loadDirectory(
  files: DataFiles,
  init: RequestInit = {},
  fetchImpl: Fetch = fetchFile,
  quiet: number = READ_TIMEOUT_MS,
): Promise<Directory | null> {
  if (!files.has(PUBLISHED_PATHS.schoolDirectory) || !files.has(DATA_PATHS.points)) return null;
  // Gives up both requests, for a read that has had nothing for `quiet` ms, or as `init` does.
  const controller = new AbortController();
  const { signal } = init;
  if (signal?.aborted === true) controller.abort(signal.reason);
  signal?.addEventListener('abort', () => {
    controller.abort(signal.reason);
  });
  /** A success's body, taken by `take`; null for any other answer but none (noAnswer). */
  const read = async <T>(
    path: string,
    take: (bytes: Uint8Array<ArrayBuffer>) => T,
  ): Promise<T | null> => {
    const url = files.url(path) ?? '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const heard = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        controller.abort(new Error(`${url}: nothing for ${String(quiet)} ms`));
      }, quiet);
    };
    heard();
    try {
      const response = await fetchImpl(url, { ...init, signal: controller.signal });
      heard();
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        if (noAnswer(response.status)) throw new Error(`${url}: HTTP ${String(response.status)}`);
        return null;
      }
      return take(await bodyOf(response, heard));
    } finally {
      clearTimeout(timer);
    }
  };
  const reads = [
    read(PUBLISHED_PATHS.schoolDirectory, (bytes) => {
      // A body that came whole but is not JSON is an answer; one that stopped coming is none.
      try {
        return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
      } catch (error) {
        if (error instanceof SyntaxError) return null;
        throw error;
      }
    }),
    read(DATA_PATHS.points, (bytes) => bytes.buffer),
  ] as const;
  // Both over before either is judged: a read that failed leaves no download going.
  await Promise.allSettled(reads);
  const [rawMeta, bytes] = await Promise.all(reads);
  const meta = parseMeta(rawMeta);
  if (meta === null || bytes === null) return null;
  const points = parsePoints(bytes, meta);
  return points === null ? null : createDirectory(meta, points);
}

/** Whether a file stamped with `stamp` points into `directory`. */
export function sameDirectory(directory: Directory, stamp: DirectoryStamp): boolean {
  return (
    stamp.generated_on === directory.meta.generated_on &&
    stamp.schools === directory.count &&
    stamp.districts === directory.meta.districts.ids.length
  );
}

export interface LngLat {
  readonly lon: number;
  readonly lat: number;
}

/** Where a school is, or null when the directory has no such school. */
export function schoolLocation(directory: Directory, id: SchoolId): LngLat | null {
  const index = directory.schoolIndex(id);
  if (index < 0) return null;
  return { lon: directory.lngLat[index * 2] ?? 0, lat: directory.lngLat[index * 2 + 1] ?? 0 };
}

/** [west, south, east, north] around a district's schools, or null when it has none. */
export function districtBounds(
  directory: Directory,
  id: DistrictId,
): [number, number, number, number] | null {
  const target = directory.districtIndex(id);
  if (target < 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (let i = 0; i < directory.count; i++) {
    if (directory.district[i] !== target) continue;
    const lon = directory.lngLat[i * 2] ?? 0;
    const lat = directory.lngLat[i * 2 + 1] ?? 0;
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return west === Infinity ? null : [west, south, east, north];
}

export interface DirectorySource {
  /**
   * The directory, loaded once. With a stamp, the directory that stamp names:
   * when the loaded one is older (a cached copy from before a deploy), the
   * cached files are dropped and loaded again, once. Null when there is none,
   * or it could not be read.
   */
  get(stamp?: DirectoryStamp): Promise<Directory | null>;
  /**
   * The directory, as get gives it, but failing where a file it needs got no
   * answer (loadDirectory), for a panel that reads it again then: null only
   * when this build ships none or the server answered with none. A read that
   * got no answer is made again at the next call, whichever asks; one the
   * server answered is kept, so a directory that cannot be read is not
   * downloaded again at every call.
   */
  read(stamp?: DirectoryStamp): Promise<Directory | null>;
}

export interface DirectorySourceOptions {
  readonly fetch?: Fetch;
  /** Drops cached copies of these URLs, so the next fetch reaches the server. */
  readonly evict?: (urls: readonly string[]) => Promise<void>;
}

export function directorySource(
  files: DataFiles,
  options: DirectorySourceOptions = {},
): DirectorySource {
  let loading: Promise<Directory | null> | null = null;
  let reloaded = false;
  /** Reads it as `reading` does, kept unless it gets no answer: the failure can pass. */
  const hold = (reading: Promise<Directory | null>): Promise<Directory | null> => {
    loading = reading;
    reading.catch(() => {
      if (loading === reading) loading = null;
    });
    return reading;
  };
  const load = (): Promise<Directory | null> => loadDirectory(files, {}, options.fetch);
  const read = async (stamp?: DirectoryStamp): Promise<Directory | null> => {
    const directory = await (loading ?? hold(load()));
    if (directory === null || stamp === undefined || sameDirectory(directory, stamp)) {
      return directory;
    }
    if (reloaded || options.evict === undefined) return null;
    reloaded = true;
    const urls = [PUBLISHED_PATHS.schoolDirectory, DATA_PATHS.points]
      .map((path) => files.url(path))
      .filter((url): url is string => url !== null);
    const fresh = await hold(
      options
        .evict(urls)
        .catch(() => undefined)
        .then(load),
    );
    return fresh !== null && sameDirectory(fresh, stamp) ? fresh : null;
  };
  return {
    read,
    get: (stamp) => read(stamp).catch(() => null),
  };
}
