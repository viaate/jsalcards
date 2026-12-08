/**
 * The admin's Competitor tab: the scoreboard the competitor job publishes on the live host
 * (v1/competitor/scoreboard.json, docs/competitor.md), read and checked. Our chance and our
 * competitor's formula are scored on the same rows; nothing here moves a published chance.
 */

import type { DataFiles } from '../data/files';
import { PUBLISHED_PATHS } from '../types/generated';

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
  };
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
