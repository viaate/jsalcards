/**
 * Two rules on past storm days that the why (app/steps.ts) and the files it reads share: when a
 * place's two counts bear out which way it went, and which days of a state's own record the standing
 * file says more of. Alone in a file, as the school pages' build reads the why without the page's
 * readers.
 */

/** At least this many days, and those this share in 100 of the storm days or of the nearby number. */
type Gap = readonly [days: number, ofDays: number, ofNear: number];
/**
 * How far apart a row's two counts must be for its tier. These are the pipeline's numbers, and there
 * they rule: SHOWS and BIG in pipeline/snowlight/schemas/habits.py. A row the pipeline would refuse
 * is never read here: tests/habit.test.ts holds both to one file, row by row.
 */
const SHOWS: Gap = [2, 5, 15];
const BIG: Gap = [3, 10, 30];

function reaches(more: number, days: number, near: number, [least, ofDays, ofNear]: Gap): boolean {
  return more >= least && (100 * more >= ofDays * days || 100 * more >= ofNear * near);
}

/** Whether the two counts under the big words carry them (schemas/habits.py borne_out). */
export function borneOut(tier: number, days: number, none: number, near: number): boolean {
  if (tier === 3) return !reaches(Math.abs(none - near), days, near, SHOWS);
  return reaches(tier > 3 ? none - near : near - none, days, near, tier % 4 === 1 ? BIG : SHOWS);
}

/** Whether a base is a state's own record of an alert day that the standing file says more of: how
 * another state than Missouri compares with most, or, on a snow or ice alert's day, what of the
 * start is the district's own past. */
export function recordDay(base: {
  readonly kind?: string;
  readonly state?: string;
  readonly alert?: string | null;
  readonly weather?: string | null;
  readonly floor?: string | null;
}): boolean {
  const named = base.alert ?? base.weather ?? null;
  if (base.kind === 'state_level') return true;
  if (base.kind !== 'state_record' || named === null || base.floor === 'day_after') return false;
  return base.state !== 'MO' || (named !== 'cold' && named !== 'extreme_cold_warning');
}
