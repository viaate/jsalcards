/**
 * The admin's Competitor tab: the scoreboard the competitor job publishes on the live host
 * (v1/competitor/scoreboard.json, docs/competitor.md), read and checked. Our chance and our
 * competitor's formula are scored on the same rows, and with them the test version; this view
 * moves no chance. The data's keys and this code say A, B and C (A our chance without the test
 * step, B the competitor's formula, C the trial, our chance with the step); the page says
 * Snowlight, Competitor and the test version's name instead (copy-account.ts), never a letter.
 */

import type { DataFiles } from '../data/files';
import { PUBLISHED_PATHS } from '../types/generated';
import { fairOf, type Fair } from './fair';

export const SCOREBOARD_PATH = 'competitor/scoreboard.json';

export type Side = 'ours' | 'theirs';
/** `none`: nothing closed in the rows, so no side can be called better at calling a closing. */
export type Winner = Side | 'tie' | 'none';
export type UnitName = 'school_day' | 'zip_day' | 'district_day' | 'school_day_any';
export type SplitName = 'season' | 'issue' | 'region' | 'state' | 'month' | 'alert' | 'storm';
export type BandName = 'no_school' | 'possible_no_school' | 'delay_likely' | 'little_or_none';

export const UNITS: readonly UnitName[] = [
  'school_day',
  'zip_day',
  'district_day',
  'school_day_any',
];
export const SPLITS: readonly SplitName[] = [
  'season',
  'issue',
  'region',
  'state',
  'month',
  'alert',
  'storm',
];
export const BANDS: readonly BandName[] = [
  'no_school',
  'possible_no_school',
  'delay_likely',
  'little_or_none',
];

export interface SideScores {
  readonly brier: number;
  readonly logLoss: number;
  readonly auc: number | null;
  readonly mean: number;
  readonly caught: number | null;
  readonly precision: number | null;
  readonly falseAlarms: number;
  readonly reliability: readonly ReliabilityBin[];
}

export interface ReliabilityBin {
  readonly low: number;
  readonly weight: number;
  readonly chance: number;
  readonly closed: number;
}

export interface Scores {
  readonly rows: number;
  readonly weight: number;
  readonly days: number;
  readonly closed: number;
  readonly closedShare: number;
  readonly ours: SideScores;
  readonly theirs: SideScores;
  readonly winner: Winner;
  readonly margin: number;
  readonly interval: readonly [number, number] | null;
}

export interface Band {
  readonly band: BandName;
  readonly weight: number;
  readonly noSchool: number | null;
  readonly delayed: number | null;
}

export interface DayRow {
  readonly day: string;
  readonly issue: string;
  readonly weight: number;
  readonly closed: number;
  readonly ours: number;
  readonly theirs: number;
  readonly oursMean: number;
  readonly theirsMean: number;
}

export interface ZipRow {
  readonly zip: string;
  readonly state: string | null;
  readonly rows: number;
  readonly ours: number;
  readonly theirs: number;
}

export interface ZipDay {
  readonly day: string;
  readonly issue: string;
  readonly zip: string;
  readonly state: string | null;
  readonly closed: boolean;
  readonly ours: number;
  readonly theirs: number;
}

/** A past winter's fold: what its walk-forward fit was trained on (the seasons before it). */
export interface Fold {
  readonly trainingRows: number;
  readonly trainingClosings: number;
  /** Fit on so few labeled days that its scores say more about them than about the model. */
  readonly thin: boolean;
}

export interface Board {
  readonly units: Readonly<Partial<Record<UnitName, Scores>>>;
  readonly splits: Readonly<Partial<Record<SplitName, readonly (readonly [string, Scores])[]>>>;
  readonly bands: readonly Band[];
  readonly days: readonly DayRow[];
  readonly zips: { readonly theirs: number; readonly ours: number; readonly tie: number };
  readonly theirsMost: readonly ZipRow[];
  readonly gains: readonly ZipDay[];
  readonly worstOurs: readonly ZipDay[];
  readonly worstTheirs: readonly ZipDay[];
  readonly since: string | null;
  readonly through: string | null;
  /** The archive's folds by school year (`2020-21`); empty on a live board. */
  readonly folds: Readonly<Record<string, Fold>>;
}

export interface Scoreboard {
  readonly generatedAt: string;
  /** Every closing the live record shows. */
  readonly live: Board | null;
  /** Only the closings and delays of days with winter weather either side could see. */
  readonly live_winter: Board | null;
  readonly backtest: Board | null;
  /** A, B and C on the trial's rows (docs/competitor.md, "C, the trial"), or null without it. */
  readonly trial: Trial | null;
  /** The fair board (docs/competitor.md), or null on an older scoreboard. */
  readonly fair: Fair | null;
}

/** The scoreboard's three boards. */
export type BoardName = 'live' | 'live_winter' | 'backtest';
/** The tab's board buttons, the one it opens on when it has rows first. */
export const BOARDS: readonly BoardName[] = ['live_winter', 'live', 'backtest'];

/**
 * The board the tab opens on: the winter-weather board when it has rows, as winter weather is
 * what our chance answers; else the board on every closing, or the past winters' when only they
 * scored (docs/competitor.md, "The admin view").
 */
export function openingBoard(board: Scoreboard): BoardName {
  if (board.live_winter !== null) return 'live_winter';
  return board.live === null && board.backtest !== null ? 'backtest' : 'live';
}

/** The trial's 8 measures, in the rule's order. */
export type TrialMeasure =
  'auc' | 'brier' | 'ece' | 'prec50' | 'fa_at_a_recall' | 'prec90' | 'prec99' | 'log_loss';
export const TRIAL_MEASURES: readonly TrialMeasure[] = [
  'auc',
  'brier',
  'ece',
  'prec50',
  'fa_at_a_recall',
  'prec90',
  'prec99',
  'log_loss',
];
/** Where a higher value is the better one; lower is better for the rest. */
export const HIGHER_IS_BETTER: ReadonlySet<TrialMeasure> = new Set([
  'auc',
  'prec50',
  'prec90',
  'prec99',
]);
export type TrialVerdict = 'pass' | 'block' | 'neutral';
export type TrialRuleName =
  | 'closing_storms'
  | 'closed_district_days'
  | 'mo_closing_storms'
  | 'measures'
  | 'gain_storms'
  | 'gain_days'
  | 'missouri'
  | 'last6';

/** One chance's 8 measures (null: no calls, or one class only) and its calls' weight. */
export interface TrialSide {
  readonly values: Readonly<Record<TrialMeasure, number | null>>;
  readonly calls50: number;
  readonly calls90: number;
  readonly calls99: number;
}

export interface TrialRuleLine {
  readonly name: TrialRuleName;
  readonly met: boolean;
  /**
   * A count, a score, or [A, C] Brier scores; on the measures line, how many measures the trial
   * is ahead on; null where nothing is measured yet.
   */
  readonly value: number | readonly [number | null, number | null] | null;
  /** The count it needs, where the condition is a count. */
  readonly need: number | null;
  /** The measures that block, on the measures line. */
  readonly blocks: readonly string[];
}

export interface TrialHistory {
  readonly at: string;
  readonly action: string;
  readonly through: string | null;
}

export interface TrialStorm {
  readonly region: string;
  readonly first: string;
}

/** How the job's own C compared with a pass's record (docs/competitor.md, "Parity"). */
export type ParityVerdict = 'none' | 'not_ready' | 'explained' | 'unchecked' | 'compared' | 'fault';
export const PARITY_VERDICTS: readonly ParityVerdict[] = [
  'compared',
  'fault',
  'explained',
  'unchecked',
  'not_ready',
  'none',
];

/** One C file's parity verdict, newest first. */
export interface ParityLine {
  readonly day: string;
  readonly issue: string;
  readonly verdict: ParityVerdict;
  readonly faults: number;
}

/** The scoreboard's `parity` block (stage 2): the newest verdicts, their counts and faults. */
export interface TrialParity {
  readonly verdicts: readonly ParityLine[];
  readonly counts: Readonly<Partial<Record<ParityVerdict, number>>>;
  readonly causes: readonly (readonly [string, number])[];
  readonly faults: readonly {
    readonly day: string;
    readonly issue: string;
    readonly rows: number;
  }[];
  /** The newest issue's file showed the test version, though its record is missing or says not. */
  readonly newestStepped: boolean;
}

/**
 * The trial's second key (docs/competitor.md, "The fair key"): what the fair board says of a switch
 * to the trial, on its days since the chance without the test step last changed.
 */
export interface TrialFairKey {
  readonly storms: number;
  readonly needStorms: number;
  /** The low end of the Brier gain's 90% range over storms (null: no range yet). */
  readonly low: number | null;
  /** Whether it lets a switch through. */
  readonly agrees: boolean;
}

/** One state of the newest issue's held set (stage 3, display only). */
export interface TrialState {
  readonly state: string;
  readonly active: number;
  /** Active rows kept on the chance without the test step (every reason). */
  readonly atA: number;
  /** Of those, rows kept inside a state that serves (over 6 days off, exposure unknown). */
  readonly inside: number;
  /** The pass's verdict: `serves`, or why the state is kept. */
  readonly why: string;
  readonly days: number | null;
  readonly neff: number | null;
  readonly key: number | null;
}

/** Where the newest issue's pass would serve the trial, or serves it (stage 3). */
export interface TrialWhere {
  readonly day: string;
  readonly issue: string;
  readonly served: 'A' | 'C' | null;
  readonly rows: number;
  readonly atA: number;
  /** Serving states first, then by active rows. */
  readonly states: readonly TrialState[];
}

/**
 * The revert window's rows (the newest 6 closing storms), split by what each file was made under
 * (stage 3, display only).
 */
export interface TrialMoved {
  readonly rows: number;
  /** Files made with the switch off: the trial's chance, which no one saw, where it differs. */
  readonly underA: { readonly rows: number; readonly differ: number; readonly storms: number };
  /** Files made with the switch on: what each showed, where it carried the test step. */
  readonly underC: { readonly rows: number; readonly moved: number; readonly storms: number };
}

/** The rule's 8 measures on the rows of the states that would serve (display only). */
export interface TrialServedShare {
  readonly states: readonly string[];
  readonly rows: number;
  readonly rowShare: number | null;
  readonly schoolShare: number | null;
  readonly a: Readonly<Record<TrialMeasure, number | null>> | null;
  readonly c: Readonly<Record<TrialMeasure, number | null>> | null;
}

export interface Trial {
  readonly start: string | null;
  readonly checkedThrough: string | null;
  readonly held: boolean;
  readonly gaveUp: readonly string[];
  readonly rows: number;
  readonly schools: number | null;
  readonly closedDistrictDays: number;
  readonly closingStorms: readonly TrialStorm[];
  readonly moClosingStorms: number;
  readonly a: TrialSide | null;
  readonly c: TrialSide | null;
  readonly verdicts: Readonly<Partial<Record<TrialMeasure, TrialVerdict>>>;
  readonly gain: {
    readonly value: number | null;
    readonly storms: readonly [number, number] | null;
    readonly days: readonly [number, number] | null;
  } | null;
  readonly missouri: {
    readonly rows: number;
    readonly closedDistrictDays: number;
    readonly closingStorms: number;
    readonly a: number | null;
    readonly c: number | null;
  } | null;
  readonly last6: {
    readonly storms: readonly TrialStorm[];
    readonly a: number | null;
    readonly c: number | null;
  } | null;
  readonly rule: readonly TrialRuleLine[];
  /** A, B and C on the board's own rows (B is compared there only). */
  readonly board: {
    readonly rows: number;
    readonly a: TrialSide;
    readonly b: TrialSide;
    readonly c: TrialSide;
  } | null;
  /**
   * What switch.json says (null: it does not read). The pass serves C only where it says C and
   * every check on the pass holds: `serving` is what the newest issue served, by its record.
   */
  readonly served: 'A' | 'C' | null;
  /** What the newest issue's file served, by the pass's record (null: an older scoreboard). */
  readonly serving: 'A' | 'C' | null;
  /** Why it served A (the pass's own line), or null. */
  readonly servingWhy: string | null;
  /** The parity block, or null on an older scoreboard. */
  readonly parity: TrialParity | null;
  readonly since: string | null;
  /** The fair key, `unscored` when the fair board failed that run, or null (an older scoreboard). */
  readonly fairKey: TrialFairKey | 'unscored' | null;
  /** The checked-through day from which the fair board holds a switch the rule decided back. */
  readonly heldBack: string | null;
  readonly history: readonly TrialHistory[];
  readonly killSwitch: 'auto' | 'off' | null;
  /** The trial's part of the score run did not read or failed. */
  readonly failed: boolean;
  /** The score run could not read switch.json, so it wrote nothing of the switch. */
  readonly switchUnread: boolean;
  /** Stage 3: where the newest issue would serve or serves the trial (null: older). */
  readonly where: TrialWhere | null;
  /** Stage 3: the rule's measures where the trial would serve (null: older). */
  readonly servedShare: TrialServedShare | null;
  /** Stage 3: the rows of the newest 6 closing storms, by what each file was made under. */
  readonly movedLast6: TrialMoved | null;
}

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

function side(raw: unknown): SideScores | null {
  if (!isObject(raw)) return null;
  const brier = num(raw.brier);
  const logLoss = num(raw.log_loss);
  const mean = num(raw.mean);
  if (brier === null || logLoss === null || mean === null) return null;
  const bins: ReliabilityBin[] = [];
  for (const item of list(raw.reliability)) {
    if (!isObject(item)) continue;
    const low = num(item.low);
    const weight = num(item.weight);
    const chance = num(item.chance);
    const closed = num(item.closed);
    if (low !== null && weight !== null && chance !== null && closed !== null) {
      bins.push({ low, weight, chance, closed });
    }
  }
  return {
    brier,
    logLoss,
    auc: num(raw.auc),
    mean,
    caught: num(raw.caught),
    precision: num(raw.precision),
    falseAlarms: num(raw.false_alarms) ?? 0,
    reliability: bins,
  };
}

function winnerOf(value: unknown): Winner | null {
  return value === 'ours' || value === 'theirs' || value === 'tie' || value === 'none'
    ? value
    : null;
}

/** One set of scores (a unit or a group), or null when it holds no rows or does not read. */
export function scoresOf(raw: unknown): Scores | null {
  if (!isObject(raw)) return null;
  const rows = num(raw.rows);
  if (rows === null || rows === 0) return null;
  const ours = side(raw.ours);
  const theirs = side(raw.theirs);
  const winner = winnerOf(raw.winner);
  const weight = num(raw.weight);
  const margin = num(raw.margin);
  if (ours === null || theirs === null || winner === null || weight === null || margin === null) {
    return null;
  }
  const range = list(raw.margin_interval);
  const low = num(range[0]);
  const high = num(range[1]);
  return {
    rows,
    weight,
    days: num(raw.days) ?? 0,
    closed: num(raw.closed) ?? 0,
    closedShare: num(raw.closed_share) ?? 0,
    ours,
    theirs,
    winner,
    margin,
    interval: low !== null && high !== null ? [low, high] : null,
  };
}

function zipDay(raw: unknown): ZipDay | null {
  if (!isObject(raw)) return null;
  const day = text(raw.day);
  const issue = text(raw.issue);
  const zip = text(raw.zip);
  const ours = num(raw.ours);
  const theirs = num(raw.theirs);
  if (day === null || issue === null || zip === null || ours === null || theirs === null) {
    return null;
  }
  return { day, issue, zip, state: text(raw.state), closed: raw.closed === true, ours, theirs };
}

function kept<T>(items: readonly unknown[], read: (raw: unknown) => T | null): T[] {
  const found: T[] = [];
  for (const item of items) {
    const value = read(item);
    if (value !== null) found.push(value);
  }
  return found;
}

/** A board (the live one or the backtest's), or null when it scored nothing. */
export function boardOf(raw: unknown): Board | null {
  if (!isObject(raw) || !isObject(raw.units)) return null;
  const units: Partial<Record<UnitName, Scores>> = {};
  for (const unit of UNITS) {
    const found = scoresOf(raw.units[unit]);
    if (found !== null) units[unit] = found;
  }
  if (units.school_day === undefined) return null;
  const splits: Partial<Record<SplitName, (readonly [string, Scores])[]>> = {};
  const rawSplits = isObject(raw.breakdowns) ? raw.breakdowns : {};
  for (const split of SPLITS) {
    const groups = rawSplits[split];
    if (!isObject(groups)) continue;
    const rows: (readonly [string, Scores])[] = [];
    for (const [name, value] of Object.entries(groups)) {
      const found = scoresOf(value);
      if (found !== null) rows.push([name, found]);
    }
    splits[split] = rows;
  }
  const bands = kept(list(raw.bands), (item): Band | null => {
    if (!isObject(item)) return null;
    const band = BANDS.find((name) => name === item.band);
    const weight = num(item.weight);
    if (band === undefined || weight === null) return null;
    return { band, weight, noSchool: num(item.no_school), delayed: num(item.delayed) };
  });
  const days = kept(list(raw.days), (item): DayRow | null => {
    if (!isObject(item)) return null;
    const day = text(item.day);
    const issue = text(item.issue);
    const weight = num(item.weight);
    const closed = num(item.closed);
    const ours = num(item.ours);
    const theirs = num(item.theirs);
    const oursMean = num(item.ours_mean);
    const theirsMean = num(item.theirs_mean);
    if (
      day === null ||
      issue === null ||
      weight === null ||
      closed === null ||
      ours === null ||
      theirs === null ||
      oursMean === null ||
      theirsMean === null
    ) {
      return null;
    }
    return { day, issue, weight, closed, ours, theirs, oursMean, theirsMean };
  });
  const wins = isObject(raw.zip_wins) ? raw.zip_wins : {};
  const theirsMost = kept(list(wins.theirs_most), (item): ZipRow | null => {
    if (!isObject(item)) return null;
    const zip = text(item.zip);
    const rows = num(item.rows);
    const ours = num(item.ours);
    const theirs = num(item.theirs);
    if (zip === null || rows === null || ours === null || theirs === null) return null;
    return { zip, state: text(item.state), rows, ours, theirs };
  });
  const worst = isObject(raw.worst) ? raw.worst : {};
  const folds: Record<string, Fold> = {};
  for (const [name, item] of Object.entries(isObject(raw.folds) ? raw.folds : {})) {
    if (!isObject(item)) continue;
    const trainingRows = num(item.training_rows);
    const trainingClosings = num(item.training_closings);
    if (trainingRows === null || trainingClosings === null) continue;
    folds[name] = { trainingRows, trainingClosings, thin: item.thin === true };
  }
  return {
    units,
    splits,
    bands,
    days,
    zips: { theirs: num(wins.theirs) ?? 0, ours: num(wins.ours) ?? 0, tie: num(wins.tie) ?? 0 },
    theirsMost,
    gains: kept(list(raw.theirs_gains), zipDay),
    worstOurs: kept(list(worst.ours), zipDay),
    worstTheirs: kept(list(worst.theirs), zipDay),
    since: text(raw.since),
    through: text(raw.through),
    folds,
  };
}

/** The published scoreboard, or null when it does not read. */
export function parseScoreboard(raw: unknown): Scoreboard | null {
  if (!isObject(raw) || raw.schema_version !== 1) return null;
  const generatedAt = text(raw.generated_at);
  if (generatedAt === null) return null;
  return {
    generatedAt,
    live: boardOf(raw.live),
    live_winter: boardOf(raw.live_winter),
    backtest: boardOf(raw.backtest),
    trial: trialOf(raw.trial),
    fair: fairOf(raw.fair),
  };
}

function trialSide(raw: unknown): TrialSide | null {
  if (!isObject(raw)) return null;
  const values: Partial<Record<TrialMeasure, number | null>> = {};
  for (const name of TRIAL_MEASURES) values[name] = num(raw[name]);
  if (values.brier === null || values.brier === undefined) return null;
  return {
    values: values as Record<TrialMeasure, number | null>,
    calls50: num(raw.calls50) ?? 0,
    calls90: num(raw.calls90) ?? 0,
    calls99: num(raw.calls99) ?? 0,
  };
}

const RULE_NAMES: readonly TrialRuleName[] = [
  'closing_storms',
  'closed_district_days',
  'mo_closing_storms',
  'measures',
  'gain_storms',
  'gain_days',
  'missouri',
  'last6',
];

/** A region storm's id, `region:YYYY-MM-DD`, or null. */
export function stormOf(raw: unknown): TrialStorm | null {
  const id = text(raw);
  if (id === null) return null;
  const at = id.lastIndexOf(':');
  if (at <= 0) return null;
  const first = id.slice(at + 1);
  return /^\d{4}-\d{2}-\d{2}$/.test(first) ? { region: id.slice(0, at), first } : null;
}

function pairOf(raw: unknown): readonly [number, number] | null {
  const items = list(raw);
  const low = num(items[0]);
  const high = num(items[1]);
  return low !== null && high !== null ? [low, high] : null;
}

function ruleLine(raw: unknown): TrialRuleLine | null {
  if (!isObject(raw)) return null;
  const name = RULE_NAMES.find((item) => item === raw.name);
  if (name === undefined) return null;
  const items = list(raw.value);
  let value: TrialRuleLine['value'] = num(raw.value);
  if (Array.isArray(raw.value)) value = [num(items[0]), num(items[1])];
  // The measures line: how many the trial is ahead on, and those it is not.
  if (isObject(raw.value)) value = num(raw.value.beats);
  const blocks = isObject(raw.value)
    ? kept(list(raw.value.blocks), (item) => text(item))
    : ([] as string[]);
  return { name, met: raw.met === true, value, need: num(raw.need), blocks };
}

function parityVerdict(raw: unknown): ParityVerdict | null {
  return PARITY_VERDICTS.find((item) => item === raw) ?? null;
}

/**
 * The parity faults of a file that showed the test version though no record says so
 * (pipeline/snowlight/competitor/trial_issue.py): `serving` is then not what that file showed.
 */
export const STEPPED: ReadonlySet<string> = new Set([
  'a served file with no record',
  'a step on a file the record says served A',
]);

/** The scoreboard's `parity` block, or null when there is none (a stage-1 scoreboard). */
export function parityOf(raw: unknown): TrialParity | null {
  if (!isObject(raw)) return null;
  const counts: Partial<Record<ParityVerdict, number>> = {};
  const rawCounts = isObject(raw.counts) ? raw.counts : {};
  for (const verdict of PARITY_VERDICTS) {
    const n = num(rawCounts[verdict]);
    if (n !== null) counts[verdict] = n;
  }
  const rawCauses = isObject(raw.causes) ? raw.causes : {};
  const causes: (readonly [string, number])[] = [];
  for (const [cause, n] of Object.entries(rawCauses)) {
    const count = num(n);
    if (count !== null) causes.push([cause, count]);
  }
  const verdicts = kept(list(raw.verdicts), (item): ParityLine | null => {
    if (!isObject(item)) return null;
    const day = text(item.day);
    const issue = text(item.issue);
    const verdict = parityVerdict(item.verdict);
    if (day === null || issue === null || verdict === null) return null;
    return { day, issue, verdict, faults: num(item.faults) ?? 0 };
  });
  const newest = verdicts[0];
  return {
    verdicts,
    counts,
    causes,
    faults: kept(list(raw.faults), (item) => {
      if (!isObject(item)) return null;
      const day = text(item.day);
      const issue = text(item.issue);
      return day === null || issue === null ? null : { day, issue, rows: list(item.rows).length };
    }),
    newestStepped: list(raw.faults).some(
      (item) =>
        isObject(item) &&
        newest?.verdict === 'fault' &&
        item.day === newest.day &&
        item.issue === newest.issue &&
        list(item.rows).some((row) => isObject(row) && STEPPED.has(text(row.why) ?? '')),
    ),
  };
}

function valuesOf(raw: unknown): Readonly<Record<TrialMeasure, number | null>> | null {
  if (!isObject(raw)) return null;
  const found = {} as Record<TrialMeasure, number | null>;
  for (const name of TRIAL_MEASURES) found[name] = num(raw[name]);
  return found;
}

/** The scoreboard's `where` block (stage 3), or null on an older scoreboard. */
export function whereOf(raw: unknown): TrialWhere | null {
  if (!isObject(raw)) return null;
  const day = text(raw.day);
  const issue = text(raw.issue);
  if (day === null || issue === null) return null;
  const states = isObject(raw.states) ? raw.states : {};
  const found: TrialState[] = [];
  for (const [state, entry] of Object.entries(states)) {
    if (!isObject(entry)) continue;
    const why = text(entry.why);
    if (why === null) continue;
    found.push({
      state,
      active: num(entry.active) ?? 0,
      atA: num(entry.at_a) ?? 0,
      inside: num(entry.inside) ?? 0,
      why,
      days: num(entry.days),
      neff: num(entry.neff),
      key: num(entry.key),
    });
  }
  found.sort(
    (one, other) =>
      Number(other.why === 'serves') - Number(one.why === 'serves') ||
      other.active - one.active ||
      one.state.localeCompare(other.state),
  );
  const served = raw.served === 'A' || raw.served === 'C' ? raw.served : null;
  return { day, issue, served, rows: num(raw.rows) ?? 0, atA: num(raw.at_a) ?? 0, states: found };
}

/** The scoreboard's `moved_last6` block (stage 3), or null where it is missing or older. */
export function movedOf(raw: unknown): TrialMoved | null {
  if (!isObject(raw) || !isObject(raw.under_a) || !isObject(raw.under_c)) return null;
  const a = raw.under_a;
  const c = raw.under_c;
  return {
    rows: num(raw.rows) ?? 0,
    underA: { rows: num(a.rows) ?? 0, differ: num(a.differ) ?? 0, storms: num(a.storms) ?? 0 },
    underC: { rows: num(c.rows) ?? 0, moved: num(c.moved) ?? 0, storms: num(c.storms) ?? 0 },
  };
}

/** The scoreboard's `served_share` block (stage 3), or null on an older scoreboard. */
export function servedShareOf(raw: unknown): TrialServedShare | null {
  if (!isObject(raw)) return null;
  const measures = isObject(raw.measures) ? raw.measures : {};
  return {
    states: kept(list(raw.states), (item) => text(item)),
    rows: num(raw.rows) ?? 0,
    rowShare: num(raw.row_share),
    schoolShare: num(raw.school_share),
    a: valuesOf(measures.A),
    c: valuesOf(measures.C),
  };
}

/** The scoreboard's `trial` key, or null when there is none (an older scoreboard). */
export function trialOf(raw: unknown): Trial | null {
  if (!isObject(raw)) return null;
  const verdicts: Partial<Record<TrialMeasure, TrialVerdict>> = {};
  const rawVerdicts = isObject(raw.verdicts) ? raw.verdicts : {};
  for (const name of TRIAL_MEASURES) {
    const found = rawVerdicts[name];
    if (found === 'pass' || found === 'block' || found === 'neutral') verdicts[name] = found;
  }
  const measures = isObject(raw.measures) ? raw.measures : {};
  const gain = isObject(raw.gain) ? raw.gain : null;
  const mo = isObject(raw.missouri) ? raw.missouri : null;
  const last6 = isObject(raw.last6) ? raw.last6 : null;
  const board = isObject(raw.board) ? raw.board : null;
  const boardA = board === null ? null : trialSide(board.A);
  const boardB = board === null ? null : trialSide(board.B);
  const boardC = board === null ? null : trialSide(board.C);
  const served = raw.served === 'A' || raw.served === 'C' ? raw.served : null;
  const serving = raw.serving === 'A' || raw.serving === 'C' ? raw.serving : null;
  const killSwitch =
    raw.kill_switch === 'auto' || raw.kill_switch === 'off' ? raw.kill_switch : null;
  return {
    start: text(raw.start),
    checkedThrough: text(raw.checked_through),
    held: typeof raw.hold === 'string',
    gaveUp: kept(list(raw.gave_up), (item) => text(item)),
    rows: num(raw.rows) ?? 0,
    schools: num(raw.schools),
    closedDistrictDays: num(raw.closed_district_days) ?? 0,
    closingStorms: kept(list(raw.closing_storms), stormOf),
    moClosingStorms: list(raw.mo_closing_storms).length,
    a: trialSide(measures.A),
    c: trialSide(measures.C),
    verdicts,
    gain:
      gain === null
        ? null
        : { value: num(gain.value), storms: pairOf(gain.storms90), days: pairOf(gain.days90) },
    missouri:
      mo === null
        ? null
        : {
            rows: num(mo.rows) ?? 0,
            closedDistrictDays: num(mo.closed_district_days) ?? 0,
            closingStorms: num(mo.closing_storms) ?? 0,
            a: num(mo.A),
            c: num(mo.C),
          },
    last6:
      last6 === null
        ? null
        : { storms: kept(list(last6.storms), stormOf), a: num(last6.A), c: num(last6.C) },
    rule: kept(list(raw.rule), ruleLine),
    board:
      board !== null && boardA !== null && boardB !== null && boardC !== null
        ? { rows: num(board.rows) ?? 0, a: boardA, b: boardB, c: boardC }
        : null,
    served,
    serving,
    servingWhy: text(raw.serving_why),
    parity: parityOf(raw.parity),
    since: text(raw.since),
    fairKey: fairKeyOf(raw.fair_key),
    heldBack: text(raw.held_back),
    history: kept(list(raw.history), (item): TrialHistory | null => {
      if (!isObject(item)) return null;
      const at = text(item.at);
      const action = text(item.action);
      return at === null || action === null ? null : { at, action, through: text(item.through) };
    }),
    killSwitch,
    failed: typeof raw.error === 'string' || typeof raw.switch_error === 'string',
    switchUnread: typeof raw.switch_error === 'string',
    where: whereOf(raw.where),
    servedShare: servedShareOf(raw.served_share),
    movedLast6: movedOf(raw.moved_last6),
  };
}

/**
 * What the newest issue showed, by its file where that carried the test step and no record says so
 * (`serving` is then an older issue's, or wrong), else by its pass's own record: null with no
 * record of it (the newest verdict is `none`, or the job wrote "A" with no why, as it does for no
 * record at all) and on an older scoreboard.
 */
export function newestShowed(trial: Trial): 'test' | 'usual' | null {
  if (trial.parity?.newestStepped === true) return 'test';
  if (trial.parity?.verdicts[0]?.verdict === 'none') return null;
  if (trial.serving === 'C') return 'test';
  return trial.serving === 'A' && trial.servingWhy !== null ? 'usual' : null;
}

/**
 * Whether the test version is on the public site: said only where the switch file and the newest
 * issue agree. Where they disagree, or one of them is missing, the page can't tell; nor where the
 * kill switch has gone off since an issue that showed it, as the next pass shows it no more.
 */
export function testOn(trial: Trial): 'on' | 'off' | 'unknown' {
  const showed = newestShowed(trial);
  if (trial.served === 'C' && showed === 'test' && trial.killSwitch !== 'off') return 'on';
  if (trial.served === 'A' && showed === 'usual') return 'off';
  return 'unknown';
}

/** The action of a fresh start (a new rule, model or winter), as trial_switch.py writes it. */
export function freshStart(action: string): boolean {
  return action.endsWith('served A');
}

/**
 * When the switch last went on or off, or null where it never has. The job's `since` is the last
 * switch or revert, whatever came after (trial_board.py _since): a fresh start after a switch
 * turned it off, and one that found it off changed nothing.
 */
export function lastChange(history: readonly TrialHistory[]): string | null {
  let on = false;
  let at: string | null = null;
  for (const entry of history) {
    const now: boolean =
      entry.action === 'switch' || (on && entry.action !== 'revert' && !freshStart(entry.action));
    if (now !== on) at = entry.at;
    on = now;
  }
  return at;
}

/** The fair key as the scoreboard has it: the job writes null when the fair board failed. */
function fairKeyOf(raw: unknown): Trial['fairKey'] {
  if (raw === null) return 'unscored';
  if (!isObject(raw)) return null;
  const storms = num(raw.storms);
  const needStorms = num(raw.need_storms);
  if (storms === null || needStorms === null) return null;
  return { storms, needStorms, low: num(raw.low), agrees: raw.agrees === true };
}

/**
 * Whether a rule line has counted anything yet: a count above 0, a measured score, gain or range,
 * or a measure the trial is or is not ahead on. One that has not is not yet met or not met:
 * nothing is counted (CompetitorTrial.svelte says so), so a trial with no scored rows never reads
 * as losing. A met line has counted, whatever it holds.
 */
export function ruleCounted(line: TrialRuleLine): boolean {
  if (line.met) return true;
  const { value } = line;
  if (line.name === 'measures') {
    return (typeof value === 'number' && value > 0) || line.blocks.length > 0;
  }
  if (value === null) return false;
  // A count (a line with a need) counts from 1; a score or a gain counts as measured, 0 too.
  if (typeof value === 'number') return line.need === null || value > 0;
  return value[0] !== null || value[1] !== null;
}

/** Which of two values is better on a measure, or null where either is missing or they tie. */
export function better(name: TrialMeasure, one: number | null, other: number | null): boolean {
  if (one === null || other === null) return false;
  return HIGHER_IS_BETTER.has(name) ? one > other : one < other;
}

/**
 * Where the scoreboard is: beside the chances on the live root (v1/competitor/ next to
 * v1/predictions/), or null when this build reads no chances file.
 */
export function scoreboardUrl(files: DataFiles): string | null {
  const predictions = files.url(PUBLISHED_PATHS.predictions);
  return predictions === null ? null : new URL(`../${SCOREBOARD_PATH}`, predictions).href;
}

/**
 * What the headline says: a side only when the 95% range of the Brier gap over days leaves out
 * 0; `unclear` when the range holds 0 (the side with the lower score is still `scores.winner`).
 */
export type Verdict = Winner | 'unclear';

export function verdictOf(scores: Scores): Verdict {
  const range = scores.interval;
  if ((scores.winner === 'ours' || scores.winner === 'theirs') && range !== null) {
    if (range[0] <= 0 && range[1] >= 0) return 'unclear';
  }
  return scores.winner;
}

/** A Brier gap this small or smaller is even (the pipeline's `score.TIE`: our 1% floor). */
export const TIE = 1e-4;

/**
 * The side with the lower Brier score on one day, or null when nothing closed that day (our
 * floor alone would hand the competitor the lower score) or the gap is even.
 */
export function dayAhead(row: DayRow): Side | null {
  if (row.closed <= 0) return null;
  const gap = row.theirs - row.ours;
  if (Math.abs(gap) <= TIE + 1e-12) return null;
  return gap > 0 ? 'ours' : 'theirs';
}

/** The relative gap of the competitor's Brier score over ours (positive: ours is lower). */
export function relativeGap(scores: Scores): number {
  return scores.theirs.brier === 0
    ? 0
    : (scores.theirs.brier - scores.ours.brier) / scores.theirs.brier;
}
