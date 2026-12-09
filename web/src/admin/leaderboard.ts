/**
 * Who's winning (live): the leaderboard the competitor job publishes on the live host
 * (v1/competitor/leaderboard.json, docs/competitor.md), read and scored in the page. For each
 * finished live school day and issue it holds, per comparison (A and B on the live board's rows,
 * A and C on the trial's, all three where all three exist), unit and chance, the weight that
 * closed and the weight that stayed open at each tenth of a percent. Those sums make every
 * measure exact for any stretch of days, but B's at district days (a district's B, a mean, is held
 * to its nearest tenth, so those are close, not exact): the same 8 measures the trial's rule scores
 * (pipeline/snowlight/competitor/leaderboard.py; a file the pipeline writes holds both to 1e-12 in the tests).
 */

import type { DataFiles } from '../data/files';
import { PUBLISHED_PATHS } from '../types/generated';

export const LEADERBOARD_PATH = 'competitor/leaderboard.json';
/** A histogram's bins: tenths of a percent, 0 to 1000. */
export const SCALE = 1000;
const SIZE = SCALE + 1;

export type Model = 'A' | 'B' | 'C';
export type Comparison = 'ab' | 'ac' | 'abc';
export type Unit = 'school_day' | 'district_day';
export type IssueFilter = 'both' | 'evening' | 'morning';
export type Bucket = 'day' | 'week' | 'month';
export type Measure =
  'auc' | 'brier' | 'ece' | 'prec50' | 'fa_at_a_recall' | 'prec90' | 'prec99' | 'log_loss';

export const COMPARISONS: readonly Comparison[] = ['ab', 'ac', 'abc'];
export const MODELS: Readonly<Record<Comparison, readonly Model[]>> = {
  ab: ['A', 'B'],
  ac: ['A', 'C'],
  abc: ['A', 'B', 'C'],
};
export const UNITS: readonly Unit[] = ['school_day', 'district_day'];
export const ISSUES: readonly IssueFilter[] = ['both', 'evening', 'morning'];
export const BUCKETS: readonly Bucket[] = ['day', 'week', 'month'];
/** The 8 measures, in the rule's order. */
export const MEASURES: readonly Measure[] = [
  'auc',
  'brier',
  'ece',
  'prec50',
  'fa_at_a_recall',
  'prec90',
  'prec99',
  'log_loss',
];
const LOWER_IS_BETTER: ReadonlySet<Measure> = new Set([
  'brier',
  'ece',
  'log_loss',
  'fa_at_a_recall',
]);
const THRESHOLDS: Readonly<Partial<Record<Measure, number>>> = {
  prec50: 0.5,
  prec90: 0.9,
  prec99: 0.99,
};
export type CallName = 'calls50' | 'calls90' | 'calls99';
export const CALLS: readonly (readonly [CallName, number])[] = [
  ['calls50', 0.5],
  ['calls90', 0.9],
  ['calls99', 0.99],
];
/** A chance this close under a threshold counts on it (the rule's own). */
const TOL = 1e-9;
const RECALL_TOL = 1e-12;
/** Log loss holds chances to 1% to 99% (score.EPS). */
const EPS = 0.01;
/** The calibration module's bin edges (calibration.EDGES): 5% steps, finer from 90%. */
const EDGES: readonly number[] = [
  0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85,
  0.9, 0.95, 0.97, 0.98, 0.99, 0.995, 1,
];
export const DRAWS = 1000;
export const SEED = 20261209;
/** The headline's range: the 5th to the 95th percentile of the resampled gaps. */
export const LEVEL = 0.9;

/** Each bin's chance, and its calibration bin. */
const GRID = Float64Array.from({ length: SIZE }, (_, k) => k / SCALE);
const ECE_BINS = EDGES.length - 1;
const ECE_BIN = Int32Array.from(GRID, (p) => {
  let found = 0;
  for (const edge of EDGES) if (edge <= p + TOL) found += 1;
  return Math.min(Math.max(found - 1, 0), ECE_BINS - 1);
});

/** One chance's sparse histogram: its bins with weight, the weight closed and open at each. */
export interface Hist {
  readonly bins: Int32Array;
  readonly closed: Float64Array;
  readonly open: Float64Array;
  /** Its squared error's sum, Σ closed (p − 1)² + open p², for the day resamples. */
  readonly squared: number;
}

/** One comparison's rows of one issue and unit. */
export interface Block {
  readonly rows: number;
  readonly weight: number;
  readonly closed: number;
  readonly models: Readonly<Partial<Record<Model, Hist>>>;
}

export interface IssueEntry {
  readonly day: string;
  readonly issue: 'evening' | 'morning';
  readonly blocks: Readonly<Partial<Record<Comparison, Readonly<Partial<Record<Unit, Block>>>>>>;
}

export interface Leaderboard {
  readonly updatedAt: string;
  /** Oldest first. */
  readonly issues: readonly IssueEntry[];
  /** The first and the last finished day it holds, or null when it holds none. */
  readonly first: string | null;
  readonly last: string | null;
}

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function histOf(raw: unknown): Hist | null {
  if (!Array.isArray(raw)) return null;
  const n = raw.length;
  const bins = new Int32Array(n);
  const closed = new Float64Array(n);
  const open = new Float64Array(n);
  let squared = 0;
  for (let i = 0; i < n; i += 1) {
    const item: unknown = raw[i];
    if (!Array.isArray(item) || item.length !== 3) return null;
    const [at, c, o] = item as unknown[];
    if (typeof at !== 'number' || typeof c !== 'number' || typeof o !== 'number') return null;
    if (!Number.isInteger(at) || at < 0 || at > SCALE || !(c >= 0) || !(o >= 0)) return null;
    bins[i] = at;
    closed[i] = c;
    open[i] = o;
    const p = at / SCALE;
    squared += c * (p - 1) ** 2 + o * p * p;
  }
  return { bins, closed, open, squared };
}

function blockOf(raw: unknown, models: readonly Model[]): Block | null {
  if (!isObject(raw) || !isObject(raw.models)) return null;
  const rows = raw.rows;
  if (typeof rows !== 'number' || !Number.isInteger(rows) || rows < 0) return null;
  const found: Partial<Record<Model, Hist>> = {};
  let weight = -1;
  let closed = -1;
  for (const name of models) {
    const hist = histOf(raw.models[name]);
    if (hist === null) return null;
    let w = 0;
    let c = 0;
    for (let i = 0; i < hist.bins.length; i += 1) {
      w += (hist.closed[i] ?? 0) + (hist.open[i] ?? 0);
      c += hist.closed[i] ?? 0;
    }
    // Every chance of a comparison is on the same rows: the same weight and closings.
    if (weight >= 0 && (w !== weight || c !== closed)) return null;
    weight = w;
    closed = c;
    found[name] = hist;
  }
  return { rows, weight, closed, models: found };
}

/** The published leaderboard, or null when it does not read. */
export function parseLeaderboard(raw: unknown): Leaderboard | null {
  if (!isObject(raw) || raw.schema_version !== 1 || raw.scale !== SCALE) return null;
  const updatedAt = raw.updated_at;
  if (typeof updatedAt !== 'string' || !Array.isArray(raw.days)) return null;
  const issues: IssueEntry[] = [];
  for (const entry of raw.days as unknown[]) {
    if (!isObject(entry)) return null;
    const { day, issue } = entry;
    if (typeof day !== 'string' || !DAY.test(day)) return null;
    if (issue !== 'evening' && issue !== 'morning') return null;
    const blocks: Partial<Record<Comparison, Partial<Record<Unit, Block>>>> = {};
    for (const name of COMPARISONS) {
      const units = entry[name];
      if (units === undefined) continue;
      if (!isObject(units)) return null;
      const found: Partial<Record<Unit, Block>> = {};
      for (const unit of UNITS) {
        if (units[unit] === undefined) continue;
        const block = blockOf(units[unit], MODELS[name]);
        if (block === null) return null;
        found[unit] = block;
      }
      blocks[name] = found;
    }
    issues.push({ day, issue, blocks });
  }
  issues.sort((a, b) =>
    a.day === b.day ? a.issue.localeCompare(b.issue) : a.day < b.day ? -1 : 1,
  );
  return {
    updatedAt,
    issues,
    first: issues[0]?.day ?? null,
    last: issues[issues.length - 1]?.day ?? null,
  };
}

/** Where the leaderboard is: beside the scoreboard on the live root, or null without one. */
export function leaderboardUrl(files: DataFiles): string | null {
  const predictions = files.url(PUBLISHED_PATHS.predictions);
  return predictions === null ? null : new URL(`../${LEADERBOARD_PATH}`, predictions).href;
}

// --- the measures ---------------------------------------------------------------------------------

/** One chance's weight closed and open at every bin. */
export interface Totals {
  readonly closed: Float64Array;
  readonly open: Float64Array;
}

export function emptyTotals(): Totals {
  return { closed: new Float64Array(SIZE), open: new Float64Array(SIZE) };
}

export function addHist(into: Totals, hist: Hist): void {
  for (let i = 0; i < hist.bins.length; i += 1) {
    const at = hist.bins[i] ?? 0;
    into.closed[at] = (into.closed[at] ?? 0) + (hist.closed[i] ?? 0);
    into.open[at] = (into.open[at] ?? 0) + (hist.open[i] ?? 0);
  }
}

export type Values = Readonly<Record<Measure, number | null>>;

/**
 * The 8 measures of one chance's totals, as the rule scores them on the rows (``a``: A's totals on
 * the same rows; ``ofA``: these are A's): AUC with ties counted half, Brier, the calibration
 * module's ECE, precision at 50%, 90% and 99% or more (null with no calls), false alarms at A's
 * recall at 50% (A's own at 50%; another's open weight at its highest bin reaching that recall;
 * null when nothing closed or A's recall is 0) and log loss held to 1% to 99%.
 */
export function measures(found: Totals, a: Totals, ofA: boolean): Values {
  const { closed, open } = found;
  let wp = 0;
  let wn = 0;
  let brierSum = 0;
  let logSum = 0;
  let aucSum = 0;
  let below = 0;
  const binWeight = new Float64Array(ECE_BINS);
  const binChance = new Float64Array(ECE_BINS);
  const binClosed = new Float64Array(ECE_BINS);
  for (let k = 0; k < SIZE; k += 1) {
    const c = closed[k] ?? 0;
    const o = open[k] ?? 0;
    if (c === 0 && o === 0) continue;
    const p = GRID[k] ?? 0;
    wp += c;
    wn += o;
    brierSum += c * (p - 1) ** 2 + o * p ** 2;
    const q = Math.min(Math.max(p, EPS), 1 - EPS);
    logSum += c * Math.log(q) + o * Math.log(1 - q);
    aucSum += c * (below + 0.5 * o);
    below += o;
    const at = ECE_BIN[k] ?? 0;
    binWeight[at] = (binWeight[at] ?? 0) + c + o;
    binChance[at] = (binChance[at] ?? 0) + (c + o) * p;
    binClosed[at] = (binClosed[at] ?? 0) + c;
  }
  const weight = wp + wn;
  let ece = 0;
  for (let b = 0; b < ECE_BINS; b += 1) {
    const w = binWeight[b] ?? 0;
    if (w > 0) ece += w * (Math.abs((binChance[b] ?? 0) - (binClosed[b] ?? 0)) / w);
  }
  const values: Record<Measure, number | null> = {
    auc: wp === 0 || wn === 0 ? null : aucSum / (wp * wn),
    brier: brierSum / weight,
    ece: ece / weight,
    prec50: null,
    fa_at_a_recall: null,
    prec90: null,
    prec99: null,
    log_loss: -logSum / weight,
  };
  for (const name of ['prec50', 'prec90', 'prec99'] as const) {
    const t = THRESHOLDS[name] ?? 0;
    let made = 0;
    let hits = 0;
    for (let k = 0; k < SIZE; k += 1) {
      if ((GRID[k] ?? 0) >= t - TOL) {
        made += (closed[k] ?? 0) + (open[k] ?? 0);
        hits += closed[k] ?? 0;
      }
    }
    values[name] = made <= 0 ? null : hits / made;
  }
  let positives = 0;
  let caughtA = 0;
  let openA = 0;
  for (let k = 0; k < SIZE; k += 1) {
    positives += a.closed[k] ?? 0;
    if ((GRID[k] ?? 0) >= 0.5 - TOL) {
      caughtA += a.closed[k] ?? 0;
      openA += a.open[k] ?? 0;
    }
  }
  const recall = positives <= 0 ? null : caughtA / positives;
  if (recall !== null && recall > 0) {
    values.fa_at_a_recall = ofA ? openA : falseAlarmsAt(found, recall);
  }
  return values;
}

/** The open weight at the highest bin whose calls (that bin and above) reach ``recall``. */
function falseAlarmsAt(found: Totals, recall: number): number {
  let positives = 0;
  for (let k = 0; k < SIZE; k += 1) positives += found.closed[k] ?? 0;
  let caught = 0;
  let opened = 0;
  for (let k = SIZE - 1; k >= 0; k -= 1) {
    const c = found.closed[k] ?? 0;
    const o = found.open[k] ?? 0;
    caught += c;
    opened += o;
    if ((c > 0 || o > 0) && caught / positives >= recall - RECALL_TOL) return opened;
  }
  return opened;
}

/** The weight of the calls at 50%, 90% and 99% or more. */
export function callsOf(found: Totals): Readonly<Record<CallName, number>> {
  const out: Record<CallName, number> = { calls50: 0, calls90: 0, calls99: 0 };
  for (const [name, t] of CALLS) {
    let made = 0;
    for (let k = 0; k < SIZE; k += 1) {
      if ((GRID[k] ?? 0) >= t - TOL) made += (found.closed[k] ?? 0) + (found.open[k] ?? 0);
    }
    out[name] = made;
  }
  return out;
}

/** Whether ``one`` is the better value of a measure than ``other`` (false where either is null). */
export function better(name: Measure, one: number | null, other: number | null): boolean {
  if (one === null || other === null) return false;
  return LOWER_IS_BETTER.has(name) ? one < other : one > other;
}

/**
 * How many of the 8 measures each chance is strictly the best on (a measure any of them has no
 * value for counts for none).
 */
export function winsOf(values: Readonly<Partial<Record<Model, Values>>>): Record<Model, number> {
  const out: Record<Model, number> = { A: 0, B: 0, C: 0 };
  const names = Object.keys(values) as Model[];
  for (const measure of MEASURES) {
    let best: Model | null = null;
    let bestValue = 0;
    let tied = false;
    let missing = false;
    for (const name of names) {
      const value = values[name]?.[measure] ?? null;
      if (value === null) {
        missing = true;
        break;
      }
      if (best === null || better(measure, value, bestValue)) {
        best = name;
        bestValue = value;
        tied = false;
      } else if (value === bestValue) {
        tied = true;
      }
    }
    if (!missing && !tied && best !== null) out[best] += 1;
  }
  return out;
}

// --- periods ------------------------------------------------------------------------------------

export type Preset =
  'last7' | 'last30' | 'thisMonth' | 'lastMonth' | 'thisWinter' | 'all' | 'custom';
export const PRESETS: readonly Preset[] = [
  'last7',
  'last30',
  'thisMonth',
  'lastMonth',
  'thisWinter',
  'all',
  'custom',
];

/** A stretch of school days, both ends in (null: open). */
export interface Period {
  readonly from: string | null;
  readonly to: string | null;
}

function parts(day: string): [number, number, number] {
  return [Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10))];
}

function dayOf(year: number, month: number, date: number): string {
  const at = new Date(Date.UTC(year, month - 1, date));
  const y = String(at.getUTCFullYear()).padStart(4, '0');
  const m = String(at.getUTCMonth() + 1).padStart(2, '0');
  const d = String(at.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** A calendar date ``n`` days on (YYYY-MM-DD in, YYYY-MM-DD out: no time zone in it). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = parts(day);
  return dayOf(y, m, d + n);
}

/** The viewer's calendar date today, YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  return dayOf(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** A preset's days, as of ``today`` (a winter runs July 1 to June 30). */
export function presetPeriod(preset: Exclude<Preset, 'custom'>, today: string): Period {
  const [y, m] = parts(today);
  switch (preset) {
    case 'last7':
      return { from: addDays(today, -6), to: today };
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'thisMonth':
      return { from: dayOf(y, m, 1), to: today };
    case 'lastMonth':
      return { from: dayOf(y, m - 1, 1), to: dayOf(y, m, 0) };
    case 'thisWinter':
      return { from: dayOf(m < 7 ? y - 1 : y, 7, 1), to: today };
    case 'all':
      return { from: null, to: null };
  }
}

function inPeriod(entry: IssueEntry, period: Period, issue: IssueFilter): boolean {
  return (
    (period.from === null || entry.day >= period.from) &&
    (period.to === null || entry.day <= period.to) &&
    (issue === 'both' || entry.issue === issue)
  );
}

/** The Monday of a school day's week (Monday to Sunday), by its own date. */
export function weekOf(day: string): string {
  const [y, m, d] = parts(day);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

/** A school day's bucket: the day itself, its week's Monday, or its month (YYYY-MM). */
export function bucketOf(day: string, bucket: Bucket): string {
  if (bucket === 'week') return weekOf(day);
  if (bucket === 'month') return day.slice(0, 7);
  return day;
}

// --- a comparison over a set of issues ----------------------------------------------------------

/** What the page says of one comparison over a set of issues. */
export interface Scored {
  readonly comparison: Comparison;
  readonly models: readonly Model[];
  readonly rows: number;
  readonly weight: number;
  readonly closed: number;
  /** The school days with rows (the day resamples' clusters). */
  readonly days: number;
  readonly values: Readonly<Partial<Record<Model, Values>>>;
  readonly calls: Readonly<Partial<Record<Model, Readonly<Record<CallName, number>>>>>;
  readonly wins: Readonly<Record<Model, number>>;
  /**
   * The lowest Brier score's chance; `none` when nothing closed (rows that all stayed open cannot
   * say which calls a closing better), `even` when the lowest two are equal.
   */
  readonly leader: Model | 'none' | 'even';
  /** The next lowest Brier score's chance, where there is a leader. */
  readonly runnerUp: Model | null;
  /** Brier(runner-up) − Brier(leader): how far ahead the leader is. */
  readonly gap: number | null;
}

interface Picked {
  readonly entries: readonly IssueEntry[];
}

function picked(
  board: Leaderboard,
  comparison: Comparison,
  unit: Unit,
  period: Period,
  issue: IssueFilter,
): Picked {
  return {
    entries: board.issues.filter(
      (entry) => entry.blocks[comparison]?.[unit] !== undefined && inPeriod(entry, period, issue),
    ),
  };
}

/** One comparison's totals and counts over issues (all of them hold its block). */
function scoreEntries(
  entries: readonly IssueEntry[],
  comparison: Comparison,
  unit: Unit,
): Scored | null {
  if (entries.length === 0) return null;
  const models = MODELS[comparison];
  const totals: Partial<Record<Model, Totals>> = {};
  for (const name of models) totals[name] = emptyTotals();
  let rows = 0;
  let weight = 0;
  let closed = 0;
  const days = new Set<string>();
  for (const entry of entries) {
    const block = entry.blocks[comparison]?.[unit];
    if (block === undefined) continue;
    rows += block.rows;
    weight += block.weight;
    closed += block.closed;
    days.add(entry.day);
    for (const name of models) {
      const hist = block.models[name];
      const into = totals[name];
      if (hist !== undefined && into !== undefined) addHist(into, hist);
    }
  }
  if (weight <= 0) return null;
  const a = totals.A ?? emptyTotals();
  const values: Partial<Record<Model, Values>> = {};
  const calls: Partial<Record<Model, Readonly<Record<CallName, number>>>> = {};
  for (const name of models) {
    const found = totals[name] ?? emptyTotals();
    values[name] = measures(found, a, name === 'A');
    calls[name] = callsOf(found);
  }
  const ranked = [...models].sort(
    (x, y) => (values[x]?.brier ?? Infinity) - (values[y]?.brier ?? Infinity),
  );
  const first = ranked[0] ?? 'A';
  const second = ranked[1] ?? null;
  const low = values[first]?.brier ?? null;
  const next = second === null ? null : (values[second]?.brier ?? null);
  let leader: Scored['leader'] = first;
  if (closed <= 0) leader = 'none';
  else if (low !== null && next !== null && low === next) leader = 'even';
  const ahead = leader !== 'none' && leader !== 'even';
  return {
    comparison,
    models,
    rows,
    weight,
    closed,
    days: days.size,
    values,
    calls,
    wins: winsOf(values),
    leader,
    runnerUp: ahead ? second : null,
    gap: ahead && low !== null && next !== null ? next - low : null,
  };
}

/** One comparison over a period and issue, or null when the period holds none of its rows. */
export function scoreOf(
  board: Leaderboard,
  comparison: Comparison,
  unit: Unit,
  period: Period,
  issue: IssueFilter,
): Scored | null {
  return scoreEntries(picked(board, comparison, unit, period, issue).entries, comparison, unit);
}

// --- the day-resampled range --------------------------------------------------------------------

/** A small seeded generator (mulberry32): the same draws on every load. */
export function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A sorted list's percentile, interpolated linearly (numpy's default). */
export function percentile(sorted: Float64Array, q: number): number {
  const at = q * (sorted.length - 1);
  const low = Math.floor(at);
  const high = Math.min(low + 1, sorted.length - 1);
  const lo = sorted[low] ?? 0;
  const hi = sorted[high] ?? 0;
  return lo + (hi - lo) * (at - low);
}

/**
 * The 90% range of Brier(runner-up) − Brier(leader) over ``draws`` resamples of whole school days
 * (both issues of a day together, as ``score.margin_interval`` resamples), or null with fewer than
 * two days or no leader.
 */
export function gapRange(
  board: Leaderboard,
  scored: Scored,
  unit: Unit,
  period: Period,
  issue: IssueFilter,
  draws: number = DRAWS,
  seed: number = SEED,
): readonly [number, number] | null {
  const leader = scored.leader;
  const runner = scored.runnerUp;
  if (leader === 'none' || leader === 'even' || runner === null || scored.days < 2) return null;
  const byDay = new Map<string, [number, number, number]>();
  for (const entry of picked(board, scored.comparison, unit, period, issue).entries) {
    const block = entry.blocks[scored.comparison]?.[unit];
    if (block === undefined) continue;
    const held = byDay.get(entry.day) ?? [0, 0, 0];
    held[0] += block.weight;
    held[1] += block.models[leader]?.squared ?? 0;
    held[2] += block.models[runner]?.squared ?? 0;
    byDay.set(entry.day, held);
  }
  const n = byDay.size;
  const weight = new Float64Array(n);
  const lead = new Float64Array(n);
  const next = new Float64Array(n);
  let i = 0;
  for (const [w, l, r] of byDay.values()) {
    weight[i] = w;
    lead[i] = l;
    next[i] = r;
    i += 1;
  }
  const random = generator(seed);
  const gaps = new Float64Array(draws);
  for (let d = 0; d < draws; d += 1) {
    let w = 0;
    let l = 0;
    let r = 0;
    for (let j = 0; j < n; j += 1) {
      const at = Math.floor(random() * n);
      w += weight[at] ?? 0;
      l += lead[at] ?? 0;
      r += next[at] ?? 0;
    }
    gaps[d] = (r - l) / w;
  }
  gaps.sort();
  const tail = (1 - LEVEL) / 2;
  return [percentile(gaps, tail), percentile(gaps, 1 - tail)];
}

/** Too close to call: no range (one day), or a range that does not lie wholly above 0. */
export function tooClose(range: readonly [number, number] | null): boolean {
  return range === null || range[0] <= 0;
}

// --- the breakdown ------------------------------------------------------------------------------

export interface BreakdownRow {
  /** The bucket: a day, its week's Monday, or a month (YYYY-MM). */
  readonly key: string;
  readonly scored: Scored;
}

/** One comparison over a period and issue, by day, week (Monday to Sunday) or month, oldest first. */
export function breakdown(
  board: Leaderboard,
  comparison: Comparison,
  unit: Unit,
  period: Period,
  issue: IssueFilter,
  bucket: Bucket,
): BreakdownRow[] {
  const groups = new Map<string, IssueEntry[]>();
  for (const entry of picked(board, comparison, unit, period, issue).entries) {
    const key = bucketOf(entry.day, bucket);
    const held = groups.get(key);
    if (held === undefined) groups.set(key, [entry]);
    else held.push(entry);
  }
  const rows: BreakdownRow[] = [];
  for (const [key, entries] of groups) {
    const scored = scoreEntries(entries, comparison, unit);
    if (scored !== null) rows.push({ key, scored });
  }
  return rows.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export type SortKey =
  'period' | 'brierA' | 'brierB' | 'brierC' | 'leader' | 'wins' | 'rows' | 'closed';

/** The leader's wins of 8 (null where no one leads). */
export function leaderWins(scored: Scored): number | null {
  const leader = scored.leader;
  return leader === 'none' || leader === 'even' ? null : scored.wins[leader];
}

function sortValue(row: BreakdownRow, key: SortKey): number | string | null {
  const s = row.scored;
  switch (key) {
    case 'period':
      return row.key;
    case 'brierA':
      return s.values.A?.brier ?? null;
    case 'brierB':
      return s.values.B?.brier ?? null;
    case 'brierC':
      return s.values.C?.brier ?? null;
    case 'leader':
      return s.leader;
    case 'wins':
      return leaderWins(s);
    case 'rows':
      return s.rows;
    case 'closed':
      return s.closed;
  }
}

/**
 * The rows sorted by a column, descending or not; a missing value always last, and ties newest
 * first.
 */
export function sortRows(
  rows: readonly BreakdownRow[],
  key: SortKey,
  descending: boolean,
): BreakdownRow[] {
  return [...rows].sort((a, b) => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if (x === null || y === null) {
      if (x !== y) return x === null ? 1 : -1;
    } else if (x !== y) {
      const order = x < y ? -1 : 1;
      return descending ? -order : order;
    }
    return a.key < b.key ? 1 : a.key > b.key ? -1 : 0;
  });
}
