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
import { borneOut } from './past';

/** Whose row, and where it is (app/school.ts habitPlace). */
export interface HabitPlace {
  /** The folder the files are in, beside predictions/latest.json. */
  readonly root: string;
  /** Its district's id, or a private school's own. */
  readonly id: string;
  /** A school by its district's row, the district itself, or a private school by its own. */
  readonly whose: Whose;
  readonly charter: boolean;
}

/** What the block on a panel asks with (app/school.ts habitAsk). */
export interface HabitAsk extends HabitPlace {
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
/** The most any number of a row can be. */
const MOST = 9999;
/** The two states whose records are kept for a test, by a district's id: no row of theirs is read. */
const SEALED = /^(?:54|35)/;

/** The place's row of its file, or null where there is none or it does not add up. */
export function habitOf(
  file: unknown,
  ask: Pick<HabitPlace, 'id' | 'whose' | 'charter'>,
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
  if (!numbers.every((n) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= MOST))
    return null;
  const [tier, days, none, home, near, storms, winters, all] = numbers as [
    ...[number, number, number, number, number, number, number, number],
  ];
  if (tier < 1 || tier > 5 || days < storms || storms < LEAST || winters < 1 || all > 1)
    return null;
  if (none > days || home > none || near > days) return null;
  // The big words and the counts under them never say two things, and none calls a charter district
  // strict: a closing nobody filed looks just like that.
  if (!borneOut(tier, days, none, near) || (all === 1 && tier < 3)) return null;
  if (rows === districts && SEALED.test(ask.id)) return null;
  // A regular district's row leaves its charter schools out, so it says nothing of one.
  if (ask.charter && all !== 1) return null;
  return { part, tier: tier as Tier, days, none, home, near, storms, winters };
}

/** How long after a read that got no answer the one more try waits. */
export const HABIT_RETRY_MS = 60_000;

/** Each file as this visit read it: asked for once, and once more where it got no answer. */
const held = new Map<string, Promise<unknown>>();
/** The same once it is in (null: it could not be read). */
const known = new Map<string, unknown>();

function read(url: string, fetchImpl: Fetch): Promise<unknown> {
  const once = (): Promise<unknown> =>
    readJsonFile<unknown>(url, (value) => value, fetchImpl, READ_TIMEOUT_MS);
  return once().catch(async () => {
    await new Promise((resolve) => setTimeout(resolve, HABIT_RETRY_MS));
    return once().catch(() => null);
  });
}

/** Where the place's file is, or null for an id with none. */
function habitUrl(ask: HabitPlace): string | null {
  const part = habitPart(ask.id);
  return Number.isInteger(part) ? `${ask.root}${String(part)}.json` : null;
}

/** The place's habit, or null where it is not known. */
export async function readHabit(
  ask: HabitPlace,
  fetchImpl: Fetch = liveFetch,
): Promise<Habit | null> {
  const url = habitUrl(ask);
  if (url === null) return null;
  let file = held.get(url);
  if (file === undefined) {
    file = read(url, fetchImpl);
    held.set(url, file);
    void file.then((found) => known.set(url, found));
  }
  return habitOf(await file, ask);
}

/** The place's habit where this visit has read its file: null where it is not known, undefined
 * where the file is not in yet. */
export function heldHabit(ask: HabitPlace): Habit | null | undefined {
  const url = habitUrl(ask);
  if (url === null) return null;
  return known.has(url) ? habitOf(known.get(url), ask) : undefined;
}
