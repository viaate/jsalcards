/**
 * A school's habit file (predictions/habits/<k>.json): how easily its district closes next to the
 * districts nearby, for the districts and private schools of one part. Read only when a school is
 * opened and the predictions file says there are such files. A school that is not in it, a file that
 * cannot be read or a row that does not add up is null, and the page says nothing at all.
 */
import type { Tier } from '../copy-habit';
import { liveFetch } from './live-roots';

/** What the panel asks with (app/school.ts). */
export interface HabitAsk {
  /** The folder the files are in, beside predictions/latest.json. */
  readonly root: string;
  /** Its district's id, or a private school's own. */
  readonly id: string;
  readonly private: boolean;
  readonly charter: boolean;
  /** The school is closed today for snow, ice, cold or no named reason. */
  readonly closedToday: boolean;
}

export interface Habit {
  readonly part: number;
  readonly tier: Tier;
  readonly days: number;
  readonly none: number;
  readonly home: number;
  readonly near: number;
  readonly winters: number;
}

/** The part an id is in: the rule of data/open-address.ts partOf, which must stay in its own file. */
export function habitPart(id: string): number {
  return parseInt(id, id.length === 8 ? 36 : 10) % 127;
}

const COLUMNS = 10;
const held = new Map<string, Promise<unknown>>();

function rowOf(file: unknown, ask: HabitAsk, part: number): Habit | null {
  const { schema_version, part: said, districts, schools } = file as Record<string, unknown>;
  const rows = ask.private ? schools : districts;
  if (schema_version !== 1 || said !== part || !Array.isArray(rows)) return null;
  const row = (rows as unknown[]).find((one) => Array.isArray(one) && one[0] === ask.id) as
    unknown[] | undefined;
  if (row?.length !== COLUMNS) return null;
  const numbers = row.slice(1);
  if (!numbers.every((n) => Number.isInteger(n) && (n as number) >= 0)) return null;
  const [tier, days, none, home, near, , , winters, all] = numbers as number[];
  if (
    tier === undefined ||
    days === undefined ||
    none === undefined ||
    home === undefined ||
    near === undefined ||
    winters === undefined
  )
    return null;
  if (tier < 1 || tier > 5 || days < 6 || none > days || home > none || near > days || winters < 1)
    return null;
  // A regular district's row leaves its charter schools out, so it says nothing of one.
  if (ask.charter && all !== 1) return null;
  return { part, tier: tier as Tier, days, none, home, near, winters };
}

/** The school's habit, or null where it is not known. */
export async function readHabit(ask: HabitAsk): Promise<Habit | null> {
  const part = habitPart(ask.id);
  if (!Number.isInteger(part)) return null;
  const url = `${ask.root}${String(part)}.json`;
  let file = held.get(url);
  if (file === undefined) {
    file = liveFetch(url).then((answer) => (answer.ok ? answer.json() : null));
    held.set(url, file);
  }
  try {
    const read = await file;
    return typeof read === 'object' && read !== null ? rowOf(read, ask, part) : null;
  } catch {
    held.delete(url);
    return null;
  }
}
