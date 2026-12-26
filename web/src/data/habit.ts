/**
 * A place's habit file (predictions/habits/<k>.json): how easily a district, or a private school
 * with its own record, closes next to the districts nearby, for those of one part. Read only when
 * a panel is opened and the predictions file says there are such files (its `habits`). A place
 * that is not in it, a file that cannot be read or a row that does not add up is null, and the
 * page says nothing at all.
 *
 * A row, in order: its id, its tier (1 closes least easily, 5 most), the storm days compared, those
 * of them it had no school, those of these at home, the days the districts nearby had no school on
 * the same days (rounded), the storms and the winters the days are from, and 1 where all its
 * schools are counted (0: its charter schools are left out). The tier comes ready-made: it is
 * never worked out here.
 */
import type { Tier, Whose } from '../copy-habit';
import { READ_TIMEOUT_MS, readJsonFile } from './files';
import type { Fetch } from './files';
import { liveFetch } from './live-roots';

/** What a panel asks with (app/school.ts habitAsk). */
export interface HabitAsk {
  /** The folder the files are in, beside predictions/latest.json. */
  readonly root: string;
  /** Its district's id, or a private school's own. */
  readonly id: string;
  /** A school by its district's row, the district itself, or a private school by its own. */
  readonly whose: Whose;
  readonly charter: boolean;
  /** Closed today for snow, ice, cold or no named reason (a district: every school of it). */
  readonly closedToday: boolean;
}

export interface Habit {
  readonly part: number;
  readonly tier: Tier;
  readonly days: number;
  readonly none: number;
  readonly home: number;
  readonly near: number;
  readonly storms: number;
  readonly winters: number;
}

/** How many files the rows are cut into: data/open-address.ts PREDICTION_PARTS. */
export const HABIT_PARTS = 127;

/**
 * The file a district's or a private school's row is in: data/open-address.ts partOf, which must
 * stay in the opener's one file, so it is said again here (tests/habit.test.ts holds them equal).
 */
export function habitPart(id: string): number {
  return parseInt(id, id.length === 8 ? 36 : 10) % HABIT_PARTS;
}

const COLUMNS = 9;
/** The fewest storms and days a row stands on. */
const LEAST = 6;

/** The place's row of its file, or null where there is none or it does not add up. */
export function habitOf(
  file: unknown,
  ask: Pick<HabitAsk, 'id' | 'whose' | 'charter'>,
): Habit | null {
  if (typeof file !== 'object' || file === null) return null;
  const part = habitPart(ask.id);
  const { schema_version, part: said, parts, districts, schools } = file as Record<string, unknown>;
  const rows = ask.whose === 'private' ? schools : districts;
  if (schema_version !== 1 || said !== part || parts !== HABIT_PARTS || !Array.isArray(rows))
    return null;
  const row = (rows as unknown[]).find((one) => Array.isArray(one) && one[0] === ask.id) as
    unknown[] | undefined;
  if (row?.length !== COLUMNS) return null;
  const numbers = row.slice(1);
  if (!numbers.every((n) => Number.isInteger(n) && (n as number) >= 0)) return null;
  const [tier, days, none, home, near, storms, winters, all] = numbers as [
    ...[number, number, number, number, number, number, number, number],
  ];
  if (tier < 1 || tier > 5 || days < storms || storms < LEAST || winters < 1 || all > 1)
    return null;
  if (none > days || home > none || near > days) return null;
  // The big words and the counts under them never say two things: strict only with fewer days
  // than nearby, easy only with more.
  if (tier < 3 ? none >= near : tier > 3 && none <= near) return null;
  // A regular district's row leaves its charter schools out, so it says nothing of one.
  if (ask.charter && all !== 1) return null;
  return { part, tier: tier as Tier, days, none, home, near, storms, winters };
}

/** How long after a read that got no answer the one more try waits. */
export const HABIT_RETRY_MS = 60_000;

/** Each file as this visit read it: asked for once, and once more where it got no answer. */
const held = new Map<string, Promise<unknown>>();

function read(url: string, fetchImpl: Fetch): Promise<unknown> {
  const once = (): Promise<unknown> =>
    readJsonFile<unknown>(url, (value) => value, fetchImpl, READ_TIMEOUT_MS);
  return once().catch(async () => {
    await new Promise((resolve) => setTimeout(resolve, HABIT_RETRY_MS));
    return once().catch(() => null);
  });
}

/** The place's habit, or null where it is not known. */
export async function readHabit(
  ask: HabitAsk,
  fetchImpl: Fetch = liveFetch,
): Promise<Habit | null> {
  const part = habitPart(ask.id);
  if (!Number.isInteger(part)) return null;
  const url = `${ask.root}${String(part)}.json`;
  let file = held.get(url);
  if (file === undefined) {
    file = read(url, fetchImpl);
    held.set(url, file);
  }
  return habitOf(await file, ask);
}
