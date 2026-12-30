/**
 * schools/open/<version>/: what a link to one school or one district needs
 * from the directory before its panel can show, cut small, so such a link
 * reads one file of a few KB in place of the details' index and a shard of
 * them (details-format.ts), or of the whole directory. The build writes them
 * from the staged directory (tools/open-files.ts), each gzipped, so that a
 * site of 118,000 schools stays small:
 *
 *   s<k>.bin   the schools whose bucket is k (open-address.ts schoolBucket): their detail rows
 *              and where each is (SchoolsFile)
 *   d<k>.bin   the districts whose bucket is k (districtBucket): each one's
 *              schools, where they are and what each is (DistrictsFile)
 *
 * <version> is made from the names of the directory's own files, which name
 * their content (OPEN_FORMAT with them), so a page never reads one made from
 * another directory than its build's. The buckets are found from the id alone:
 * the page asks for its file before it has read anything else (open-address.ts,
 * app/opener.ts).
 *
 * This module has no imports but types, so Node loads it directly.
 */

import type { DetailRow, NearbyEntry } from './details-format.ts';

/** The files' format: a change of it changes every file's address. */
export const OPEN_FORMAT = 1;

const MILLION = 1e6;

/** The directory the files are made from, as every published file names it. */
export interface OpenStamp {
  readonly generated_on: string;
  readonly schools: number;
  readonly districts: number;
}

/**
 * A school named in a SchoolsFile: [position, id, name, longitude, latitude], the last two in
 * millionths of a degree, as points.bin has them.
 */
type NamedSchool = readonly [position: number, id: string, name: string, lon: number, lat: number];

/** A detail row (DETAIL_COLUMNS) less what `t` and `d` hold; nearby as [place in `t`, metres, ...]. */
type PackedRow = readonly [
  flags: number,
  district: string | null,
  street: string | null,
  city: string | null,
  state: string,
  zip: string | null,
  county: string | null,
  gradeLow: string | null,
  gradeHigh: string | null,
  enrollment: number | null,
  phone: string | null,
  nearby: readonly number[],
];

export interface SchoolsFile {
  readonly v: typeof OPEN_FORMAT;
  readonly directory: OpenStamp;
  /** Every school the rows name: the rows' own first, in their order, then those only nearby. */
  readonly t: readonly NamedSchool[];
  /** The rows' districts by id: [position, name as the directory spells it]. */
  readonly d: Readonly<Record<string, readonly [number, string]>>;
  readonly r: readonly PackedRow[];
}

/** A district in a DistrictsFile. Its schools are one run of positions in the directory. */
export interface OpenDistrict {
  /** Its position in the directory, and its name as the directory spells it. */
  readonly index: number;
  readonly name: string;
  /**
   * Its schools' state, which its page's address has, where its id names none (the Bureau of
   * Indian Education's); tools/open-files.ts puts it in.
   */
  readonly state?: string;
  /** The position of its first school (0 with none). */
  readonly first: number;
  /** Its schools in the directory's order, a column each: ids less the district's own digits. */
  readonly ids: readonly string[];
  readonly names: readonly string[];
  /** Longitude, latitude of each, interleaved, in millionths of a degree. */
  readonly at: readonly number[];
  readonly flags: readonly number[];
  readonly low: readonly (string | null)[];
  readonly high: readonly (string | null)[];
}

export interface DistrictsFile {
  readonly v: typeof OPEN_FORMAT;
  readonly directory: OpenStamp;
  readonly d: Readonly<Record<string, OpenDistrict>>;
}

/** Where school `position` is, in millionths of a degree: [longitude, latitude]. */
type PlaceOf = (position: number) => readonly [number, number];

/** The SchoolsFile of `rows`, each at its position in the directory. */
export function packSchools(
  rows: readonly { readonly position: number; readonly row: DetailRow }[],
  directory: OpenStamp,
  placeOf: PlaceOf,
): SchoolsFile {
  const t: NamedSchool[] = [];
  const at = new Map<number, number>();
  const name = (
    position: number,
    id: string,
    spelled: string,
    lon: number,
    lat: number,
  ): number => {
    const known = at.get(position);
    if (known !== undefined) return known;
    at.set(position, t.length);
    return t.push([position, id, spelled, lon, lat]) - 1;
  };
  for (const { position, row } of rows) name(position, row[0], row[1], ...placeOf(position));
  const d: Record<string, readonly [number, string]> = {};
  const r = rows.map(({ row }): PackedRow => {
    const [, , flags, index, districtId, districtName, ...rest] = row;
    const [street, city, state, zip, county, low, high, enrollment, phone, nearby] = rest;
    if (index !== null && districtId !== null && districtName !== null) {
      d[districtId] = [index, districtName];
    }
    const near = nearby.flatMap(([position, id, spelled, metres, lon, lat]) => [
      name(position, id, spelled, Math.round(lon * MILLION), Math.round(lat * MILLION)),
      metres,
    ]);
    return [
      flags,
      districtId,
      street,
      city,
      state,
      zip,
      county,
      low,
      high,
      enrollment,
      phone,
      near,
    ];
  });
  return { v: OPEN_FORMAT, directory, t, d, r };
}

/** A school of a SchoolsFile: its detail row, as its shard has it, its position and its place. */
export interface OpenSchool {
  readonly row: DetailRow;
  readonly position: number;
  /** In millionths of a degree. */
  readonly lon: number;
  readonly lat: number;
}

/** The school `id` in `file`, or null when it has none, or a row that does not read. */
export function unpackSchool(file: SchoolsFile, id: string): OpenSchool | null {
  const n = file.t.findIndex((each) => each[1] === id);
  const own = file.t[n];
  const packed = file.r[n];
  if (own === undefined || packed === undefined) return null;
  const [position, , name, lon, lat] = own;
  const [flags, districtId, ...rest] = packed;
  const [street, city, state, zip, county, low, high, enrollment, phone, refs] = rest;
  const district = districtId === null ? null : file.d[districtId];
  if (district === undefined) return null;
  const nearby: NearbyEntry[] = [];
  for (let i = 0; i < refs.length; i += 2) {
    const near = file.t[refs[i] ?? -1];
    const metres = refs[i + 1];
    if (near === undefined || metres === undefined) return null;
    nearby.push([near[0], near[1], near[2], metres, near[3] / MILLION, near[4] / MILLION]);
  }
  const row: DetailRow = [
    id,
    name,
    flags,
    district?.[0] ?? null,
    districtId,
    district?.[1] ?? null,
    street,
    city,
    state,
    zip,
    county,
    low,
    high,
    enrollment,
    phone,
    nearby,
  ];
  return { row, position, lon, lat };
}

/**
 * A district of the directory with its schools' `rows`, or null when they are not one unbroken
 * run of positions, each with the district's digits first in its id: it is left out then, and a
 * link to it opens from the whole directory.
 */
export function packDistrict(
  id: string,
  index: number,
  name: string,
  rows: readonly { readonly position: number; readonly row: DetailRow }[],
  placeOf: PlaceOf,
): OpenDistrict | null {
  const first = rows[0]?.position ?? 0;
  const whole = rows.every(
    ({ position, row }, n) =>
      position === first + n && row[0].length === 12 && row[0].startsWith(id),
  );
  if (!whole) return null;
  return {
    index,
    name,
    first,
    ids: rows.map(({ row }) => row[0].slice(id.length)),
    names: rows.map(({ row }) => row[1]),
    at: rows.flatMap(({ position }) => placeOf(position)),
    flags: rows.map(({ row }) => row[2]),
    low: rows.map(({ row }) => row[11]),
    high: rows.map(({ row }) => row[12]),
  };
}
