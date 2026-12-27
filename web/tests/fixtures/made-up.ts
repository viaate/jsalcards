/**
 * A made-up directory for the tests of what the pages say across a state and near a place
 * (tests/pages-near.test.ts): districts and private schools with invented names at invented
 * places along the line between Kansas and Missouri, in the files npm run stage writes, and the
 * live files of an invented day. No school, district or status here is a real one.
 */
import { NO_FIXES } from './school-pages.ts';
import { cssPath } from '../../tools/school-pages-writer.ts';
import { PAGE_CSS } from '../../src/pages/build.ts';
import type { RawInputs } from '../../src/pages/build.ts';

/** A school to be: its district by position, or null for a private one. */
export interface MadeSchool {
  readonly name: string;
  readonly district: number | null;
  readonly state?: string;
  readonly city?: string;
  /** Null for a school whose county the directory does not give. */
  readonly county?: string | null;
  readonly lon?: number;
  readonly lat?: number;
  readonly virtual?: boolean;
  readonly charter?: boolean;
  /** A public school outside a district. */
  readonly stateRun?: boolean;
}

/** A district to be: its NCES id's first two digits are its state's (20 Kansas, 29 Missouri). */
export interface MadeDistrict {
  readonly id: string;
  readonly name: string;
}

export interface World {
  readonly districts: readonly MadeDistrict[];
  readonly schools: readonly MadeSchool[];
}

/** One row: a school, its day and what is posted for it. */
export interface MadeRow {
  readonly school: number;
  readonly status: 0 | 1 | 2 | 3;
  readonly shift?: number;
  /** The minute of the day it starts or ends at. */
  readonly clock?: number;
  readonly reason?: number;
}

/** The schools of a details shard. */
const SHARD = 256;

const stampOf = (world: World): Record<string, unknown> => ({
  generated_on: '2026-10-14',
  schools: world.schools.length,
  districts: world.districts.length,
});

/** The schools' NCES ids: a public one's starts with its district's; ids rise with position. */
export function idsOf(world: World): string[] {
  return world.schools.map((school, i) => {
    const n = String(i).padStart(5, '0');
    const district = school.district === null ? undefined : world.districts[school.district];
    return district === undefined ? `A99${n}` : `${district.id}${n}`;
  });
}

/** Every input of a build of `world` at `builtAt`, its live files stamped 10 minutes before. */
export function madeInputs(
  world: World,
  builtAt: string,
  days: Readonly<Record<string, readonly MadeRow[]>>,
  options: { readonly zone?: (district: number) => string } = {},
): RawInputs {
  const ids = idsOf(world);
  const stamp = stampOf(world);
  const zone = options.zone ?? ((): string => 'America/Chicago');
  const generated = new Date(Date.parse(builtAt) - 10 * 60_000).toISOString().replace('.000', '');
  const today = builtAt.slice(0, 10);
  const next = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const points = new DataView(new ArrayBuffer(16 + 13 * world.schools.length));
  // "SLPT", as points.bin starts.
  [0x53, 0x4c, 0x50, 0x54].forEach((code, i) => {
    points.setUint8(i, code);
  });
  points.setUint16(4, 1, true);
  points.setUint16(6, 13, true);
  points.setUint32(8, world.schools.length, true);
  points.setUint32(12, world.districts.length, true);
  world.schools.forEach((school, i) => {
    const at = 16 + 13 * i;
    points.setInt32(at, Math.round((school.lon ?? -95) * 1e6), true);
    points.setInt32(at + 4, Math.round((school.lat ?? 39) * 1e6), true);
    points.setUint32(at + 8, school.district ?? 0xffffffff, true);
    points.setUint8(at + 12, school.district === null && !school.stateRun ? 1 : 0);
  });
  const rows = world.schools.map((school, i) => {
    const district = school.district === null ? undefined : world.districts[school.district];
    const flags =
      (district === undefined && !school.stateRun ? 1 : 0) |
      (school.charter ? 2 : 0) |
      (school.virtual ? 4 : 0);
    return [
      ids[i],
      school.name,
      flags,
      district === undefined ? null : school.district,
      district?.id ?? null,
      district?.name ?? null,
      '1 Example Rd',
      school.city ?? 'Exampleton',
      school.state ?? (district?.id.startsWith('29') === true ? 'MO' : 'KS'),
      '66000',
      school.county === undefined ? 'Example County' : school.county,
      'KG',
      '05',
      100,
      null,
      [],
    ];
  });
  return {
    meta: {
      schema_version: 1,
      generated_on: stamp.generated_on,
      count: world.schools.length,
      ids,
      names: world.schools.map((school) => school.name),
      districts: {
        ids: world.districts.map((district) => district.id),
        names: world.districts.map((district) => district.name),
      },
      school_years: { public: '2024-2025', private: '2023-2024' },
    },
    points: points.buffer,
    detailsIndex: {
      schema_version: 1,
      directory: stamp,
      shards: Math.ceil(ids.length / SHARD),
      first_ids: ids.filter((_id, i) => i % SHARD === 0),
      files: ids.filter((_id, i) => i % SHARD === 0).map((_id, n) => `${String(n)}.json`),
    },
    shard: (name) => {
      const first = parseInt(name, 10) * SHARD;
      return {
        schema_version: 1,
        directory: stamp,
        first,
        rows: rows.slice(first, first + SHARD),
      };
    },
    fixes: NO_FIXES,
    alike: [],
    closings: {
      schema_version: 1,
      generated_at: generated,
      directory: stamp,
      days: Object.keys(days)
        .sort()
        .map((day) => {
          const list = [...(days[day] ?? [])].sort((a, b) => a.school - b.school);
          const shifted = list.filter((row) => row.status === 1 || row.status === 3);
          return {
            day,
            gaps: list.map((row, i) => row.school - (list[i - 1]?.school ?? -1) - 1),
            statuses: list.map((row) => row.status),
            reasons: list.map((row) => row.reason ?? null),
            announced: list.map(() => 30),
            shifts: shifted.map((row) => row.shift ?? null),
            clocks: shifted.map((row) => row.clock ?? null),
            manual: [],
            details: [],
          };
        }),
    },
    predictions: {
      schema_version: 1,
      generated_at: generated,
      directory: stamp,
      days: [today, next],
      districts: world.districts.map((_district, district) => ({
        district,
        time_zone: zone(district),
        days: [
          { state: 'forecast', p_no_school: 0.6, p_delay: 0.2, reasons: [] },
          { state: 'forecast', p_no_school: 0.3, p_delay: 0.1, reasons: [] },
        ],
      })),
      schools: world.schools.flatMap((school, i) =>
        school.district === null ? [{ school: i, zone: 0, days: [0, 1] }] : [],
      ),
      zones: ['America/Chicago'],
      outlooks: [
        { state: 'forecast', p_no_school: 0.6, p_delay: 0.2, reasons: [] },
        { state: 'forecast', p_no_school: 0.3, p_delay: 0.1, reasons: [] },
      ],
    },
    standing: null,
    builtAt: new Date(builtAt),
    css: cssPath(PAGE_CSS),
  };
}
