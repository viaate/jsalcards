/**
 * The school pages ask the live files about every school of the country in one build
 * (docs/school-pages.md, "The size of the site"), so a lookup may not read a whole day's rows again
 * for each: in a national storm that took minutes. These count what is read.
 */
import { describe, expect, it } from 'vitest';

import { standings } from '../src/app/chance';
import type { Names } from '../src/app/chance';
import { rowOn } from '../src/data/school-day';
import { schoolSeason } from '../src/data/season-file';
import type { ClosingsFile, SeasonFile } from '../src/types/generated';

const N = 3000;
const DAY = '2027-01-11';
const STAMP = { generated_on: '2026-10-14', schools: N, districts: N / 10 };

/** An array that counts how often its items are read. */
function counted<T>(items: T[], reads: { n: number }): T[] {
  return new Proxy(items, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/u.test(key)) reads.n++;
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
}

/** Every school listed: every second one delayed by its own number of minutes, with details. */
function storm(reads: { n: number }): ClosingsFile {
  const rows = Array.from({ length: N }, (_, i) => i);
  const late = rows.filter((i) => i % 2 === 1);
  return {
    schema_version: 1,
    generated_at: `${DAY}T12:00:00Z`,
    directory: STAMP,
    days: [
      {
        day: DAY,
        gaps: rows.map(() => 0),
        statuses: counted(
          rows.map((i) => i % 2),
          reads,
        ),
        reasons: rows.map(() => null),
        announced: rows.map(() => 5),
        shifts: late.map((i) => 1 + (i % 200)),
        clocks: late.map(() => null),
        manual: [7],
        details: counted(
          rows.map((i) => [i, [i % 3]]),
          reads,
        ),
      },
    ],
  } as unknown as ClosingsFile;
}

describe('looking every school up in a national storm', () => {
  it('reads a day’s rows a few times, not once for each school', () => {
    const reads = { n: 0 };
    const file = storm(reads);
    for (let i = 0; i < N; i++) {
      const row = rowOn(file, DAY, i);
      expect(row?.shiftMinutes).toBe(i % 2 === 1 ? 1 + (i % 200) : null);
      expect(row?.details).toEqual([i % 3]);
      expect(row?.manual).toBe(i === 7);
    }
    expect(reads.n).toBeLessThan(20 * N);
  });

  it('finds the districts next door without asking for every school’s district again', () => {
    const asked = { n: 0 };
    const names: Names = {
      stamp: STAMP,
      districtOf: (school) => {
        asked.n++;
        return Math.floor(school / 10);
      },
      schools: () => 10,
      naming: () => null,
    };
    const file = storm({ n: 0 });
    for (let d = 0; d + 1 < N / 10; d++) {
      const found = standings(file, DAY, [d, d + 1], names, new Date(`${DAY}T12:00:00Z`));
      expect(found.map(({ district }) => district)).toEqual([d, d + 1]);
    }
    expect(asked.n).toBeLessThan(5 * N);
  });

  it('counts every school’s days this school year in one reading of the file', () => {
    const reads = { n: 0 };
    const ones = Array.from({ length: N }, () => 1);
    const none = ones.map(() => 0);
    const file = {
      schema_version: 1,
      season: '2026-2027',
      since: '2026-10-01',
      through: '2027-01-10',
      directory: STAMP,
      content_sha256: 'a'.repeat(64),
      gaps: counted([...none], reads),
      closed: ones,
      delayed: none,
      remote: none,
      early_dismissal: none,
    } as unknown as SeasonFile;
    const now = new Date(`${DAY}T12:00:00Z`);
    for (let i = 0; i < N; i++) {
      expect(schoolSeason(file, i, STAMP, now)?.days.closed).toBe(1);
    }
    expect(reads.n).toBeLessThan(5 * N);
  });
});
