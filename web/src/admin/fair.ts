/**
 * The scoreboard's `fair` key (docs/competitor.md, "The fair board"): A, B and C on districts
 * chosen before the day, beside the same scores by the present boards' own choice. Read and
 * checked; nothing here moves a chance, and an older scoreboard has none.
 */

export type FairModel = 'A' | 'B' | 'C';
/** The rows: the districts with a trial chance, and every district with winter weather in sight. */
export type FairSet = 'trial' | 'winter';
/** How the districts are picked: the fair way, two checks beside it, and as the boards do. */
export type FairChoice = 'fair' | 'lists' | 'every' | 'board';

export const FAIR_SETS: readonly FairSet[] = ['trial', 'winter'];
export const FAIR_CHOICES: readonly FairChoice[] = ['fair', 'lists', 'every', 'board'];
export const FAIR_MODELS: Readonly<Record<FairSet, readonly FairModel[]>> = {
  trial: ['A', 'B', 'C'],
  winter: ['A', 'B'],
};

export interface FairSide {
  readonly brier: number;
  readonly logLoss: number;
  readonly mean: number;
  /** Of a day's closings paired with its other districts, the share ranked right. */
  readonly order: number | null;
  readonly right25: number;
  readonly made25: number;
  readonly right50: number;
  readonly made50: number;
}

export interface FairGap {
  readonly of: FairModel;
  readonly less: FairModel;
  /** `of`'s Brier score less `less`'s: above 0, `less` has the lower one. */
  readonly brier: number;
  readonly range: readonly [number, number] | null;
  /** The better one, only with enough storms and a range that leaves out 0. */
  readonly ahead: FairModel | null;
}

export interface FairScores {
  readonly rows: number;
  readonly scoredDays: number;
  readonly closedShare: number;
  /** Storms with a closing among these districts, and those with 3 or more. */
  readonly closedStorms: number;
  readonly closingStorms: number;
  readonly sides: Readonly<Partial<Record<FairModel, FairSide>>>;
  readonly gaps: readonly FairGap[];
}

export interface Fair {
  readonly since: string;
  readonly through: string;
  /** The day the chance we show on alert days last changed. */
  readonly changed: string;
  readonly minStorms: number;
  readonly closingStorm: number;
  /** Each set's scores by each choice; a choice with no rows is left out. */
  readonly sets: Readonly<Record<FairSet, Readonly<Partial<Record<FairChoice, FairScores>>>>>;
  /** Each set's scored days since that change, by the fair choice. */
  readonly daysSinceChange: Readonly<Record<FairSet, number>>;
  /** Each set's rows the fair choice leaves out, what the district did being unknown: its line
   * was taken down during the day, or covered only some of its schools. */
  readonly leftOut: Readonly<Record<FairSet, FairLeftOut>>;
}

export interface FairLeftOut {
  readonly dark: number;
  readonly part: number;
}

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const model = (value: unknown): FairModel | null =>
  value === 'A' || value === 'B' || value === 'C' ? value : null;

function sideOf(raw: unknown): FairSide | null {
  if (!isObject(raw)) return null;
  const brier = num(raw.brier);
  const logLoss = num(raw.log_loss);
  const mean = num(raw.mean);
  if (brier === null || logLoss === null || mean === null) return null;
  return {
    brier,
    logLoss,
    mean,
    order: num(raw.order),
    right25: num(raw.right25) ?? 0,
    made25: num(raw.made25) ?? 0,
    right50: num(raw.right50) ?? 0,
    made50: num(raw.made50) ?? 0,
  };
}

function gapOf(raw: unknown): FairGap | null {
  if (!isObject(raw)) return null;
  const of = model(raw.of);
  const less = model(raw.less);
  const brier = num(raw.brier);
  if (of === null || less === null || brier === null) return null;
  const range: readonly unknown[] = Array.isArray(raw.range) ? raw.range : [];
  const low = num(range[0]);
  const high = num(range[1]);
  return {
    of,
    less,
    brier,
    range: low === null || high === null ? null : [low, high],
    ahead: model(raw.ahead),
  };
}

function scoresOf(raw: unknown, models: readonly FairModel[]): FairScores | null {
  if (!isObject(raw) || !isObject(raw.models)) return null;
  const rows = num(raw.rows);
  const closedShare = num(raw.closed_share);
  if (rows === null || rows === 0 || closedShare === null) return null;
  const sides: Partial<Record<FairModel, FairSide>> = {};
  for (const name of models) {
    const side = sideOf(raw.models[name]);
    if (side === null) return null;
    sides[name] = side;
  }
  const gaps: readonly unknown[] = Array.isArray(raw.gaps) ? raw.gaps : [];
  return {
    rows,
    scoredDays: num(raw.scored_days) ?? 0,
    closedShare,
    closedStorms: num(raw.closed_storms) ?? 0,
    closingStorms: num(raw.closing_storms) ?? 0,
    sides,
    gaps: gaps.map(gapOf).filter((gap) => gap !== null),
  };
}

/** The scoreboard's `fair` key, or null when there is none, it holds no rows or does not read. */
export function fairOf(raw: unknown): Fair | null {
  if (!isObject(raw) || !isObject(raw.sets)) return null;
  const { since, through, a_changed: changed } = raw;
  if (typeof since !== 'string' || typeof through !== 'string' || typeof changed !== 'string') {
    return null;
  }
  const after = isObject(raw.since_change) ? raw.since_change : {};
  const sets: Record<FairSet, Partial<Record<FairChoice, FairScores>>> = { trial: {}, winter: {} };
  const daysSinceChange: Record<FairSet, number> = { trial: 0, winter: 0 };
  const left = isObject(raw.left_out) ? raw.left_out : {};
  const leftIn = (set: FairSet): FairLeftOut => {
    const found = isObject(left[set]) ? left[set] : {};
    return { dark: num(found.dark) ?? 0, part: num(found.part) ?? 0 };
  };
  for (const set of FAIR_SETS) {
    const choices = isObject(raw.sets[set]) ? raw.sets[set] : {};
    for (const choice of FAIR_CHOICES) {
      const found = scoresOf(choices[choice], FAIR_MODELS[set]);
      if (found !== null) sets[set][choice] = found;
    }
    daysSinceChange[set] = scoresOf(after[set], FAIR_MODELS[set])?.scoredDays ?? 0;
  }
  if (sets.trial.fair === undefined && sets.winter.fair === undefined) return null;
  return {
    since,
    through,
    changed,
    minStorms: num(raw.min_storms) ?? 0,
    closingStorm: num(raw.closing_storm) ?? 0,
    sets,
    daysSinceChange,
    leftOut: { trial: leftIn('trial'), winter: leftIn('winter') },
  };
}

/** What a gap says: the better one, or why none is named. */
export function fairVerdict(
  gap: FairGap,
  scores: FairScores,
  fair: Fair,
): FairModel | 'few' | 'unclear' {
  if (gap.ahead !== null) return gap.ahead;
  return scores.closingStorms < fair.minStorms ? 'few' : 'unclear';
}
