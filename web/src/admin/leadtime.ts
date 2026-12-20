/**
 * How early (live): the lead-time file the competitor job publishes on the live host
 * (v1/competitor/leadtime.json, docs/competitor.md), read and summed in the page. For each
 * finished live school day it holds, per time ahead of 7 AM on the district's own clock and per
 * comparison (each chance in it holding a number on the row), each chance's district-days closed
 * and open at each tenth of a percent; and, per comparison, each chance's first reach of 10%, 25%
 * and 50% among the closings, in tenths of an hour ahead, with those that never reached it. The
 * page works out every number for any stretch of days from those sums, as the pipeline's own
 * summary does (pipeline/snowlight/competitor/leadtime.py; a file the pipeline writes holds both
 * to 1e-12 in the tests).
 */

import type { DataFiles } from '../data/files';
import { PUBLISHED_PATHS } from '../types/generated';
import type { Period } from './leaderboard';

export const LEADTIME_PATH = 'competitor/leadtime.json';
/** A histogram's bins: tenths of a percent, 0 to 1000. */
export const SCALE = 1000;
const SIZE = SCALE + 1;
/** Hours before 7 AM: midnight the day before, 7 AM the day before, 4 PM, 9 PM and 6 AM. */
export const LEADS = [31, 24, 15, 10, 1] as const;
export type Lead = (typeof LEADS)[number];
/** The thresholds, in percent. */
export const THRESHOLDS = [10, 25, 50] as const;
export type Threshold = (typeof THRESHOLDS)[number];
/** A first reach's hours ahead are kept in tenths of an hour: 0 to 310. */
const TENTH_OF_HOUR = 360;
const REACH_BINS = 311;

export type Model = 'A' | 'B' | 'C';
export type Comparison = 'a' | 'ab' | 'ac' | 'abc';
export const COMPARISONS: readonly Comparison[] = ['a', 'ab', 'ac', 'abc'];
export const MODELS: Readonly<Record<Comparison, readonly Model[]>> = {
  a: ['A'],
  ab: ['A', 'B'],
  ac: ['A', 'C'],
  abc: ['A', 'B', 'C'],
};

/** One chance's district-days closed and open at each bin. */
export interface Counts {
  readonly closed: Float64Array;
  readonly open: Float64Array;
}

/** One comparison's district-days at one lead of one day. */
interface Block {
  readonly rows: number;
  readonly models: Readonly<Partial<Record<Model, Counts>>>;
}

/** One chance's first reaches of one threshold among one day's closings. */
interface Reach {
  readonly ahead: Float64Array;
  readonly never: number;
}

/** One comparison's closings of one day that each chance in it held a number for. */
interface FirstBlock {
  readonly rows: number;
  readonly models: Readonly<Partial<Record<Model, Readonly<Record<Threshold, Reach>>>>>;
}

export interface DayEntry {
  readonly day: string;
  readonly closed: number;
  readonly open: number;
  /** Districts left out: no known time zone (none named, or one no district can have). */
  readonly noZone: number;
  readonly leads: Readonly<Partial<Record<Lead, Readonly<Partial<Record<Comparison, Block>>>>>>;
  readonly first: Readonly<Partial<Record<Comparison, FirstBlock>>>;
}

export interface LeadTime {
  readonly updatedAt: string;
  /** Oldest first. */
  readonly days: readonly DayEntry[];
  readonly first: string | null;
  readonly last: string | null;
}

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

function countsOf(raw: unknown): Counts | null {
  if (!Array.isArray(raw)) return null;
  const closed = new Float64Array(SIZE);
  const open = new Float64Array(SIZE);
  for (const item of raw as unknown[]) {
    if (!Array.isArray(item) || item.length !== 3) return null;
    const [at, c, o] = item as unknown[];
    if (!isCount(at) || at > SCALE || !isCount(c) || !isCount(o)) return null;
    closed[at] = (closed[at] ?? 0) + c;
    open[at] = (open[at] ?? 0) + o;
  }
  return { closed, open };
}

function sum(values: Float64Array): number {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

function blockOf(raw: unknown, models: readonly Model[]): Block | null {
  if (!isObject(raw) || !isObject(raw.models) || !isCount(raw.rows)) return null;
  const found: Partial<Record<Model, Counts>> = {};
  for (const name of models) {
    const counts = countsOf(raw.models[name]);
    // Every chance of a comparison is on the same rows.
    if (counts === null || sum(counts.closed) + sum(counts.open) !== raw.rows) return null;
    found[name] = counts;
  }
  return { rows: raw.rows, models: found };
}

function reachOf(raw: unknown): Reach | null {
  if (!isObject(raw) || !Array.isArray(raw.ahead) || !isCount(raw.never)) return null;
  const ahead = new Float64Array(REACH_BINS);
  for (const item of raw.ahead as unknown[]) {
    if (!Array.isArray(item) || item.length !== 2) return null;
    const [at, n] = item as unknown[];
    if (!isCount(at) || at >= REACH_BINS || !isCount(n)) return null;
    ahead[at] = (ahead[at] ?? 0) + n;
  }
  return { ahead, never: raw.never };
}

function firstOf(raw: unknown, models: readonly Model[]): FirstBlock | null {
  if (!isObject(raw) || !isObject(raw.models) || !isCount(raw.rows)) return null;
  const found: Partial<Record<Model, Record<Threshold, Reach>>> = {};
  for (const name of models) {
    const held = raw.models[name];
    if (!isObject(held)) return null;
    const reaches: Partial<Record<Threshold, Reach>> = {};
    for (const t of THRESHOLDS) {
      const reach = reachOf(held[String(t)]);
      if (reach === null || sum(reach.ahead) + reach.never !== raw.rows) return null;
      reaches[t] = reach;
    }
    found[name] = reaches as Record<Threshold, Reach>;
  }
  return { rows: raw.rows, models: found };
}

function dayOf(raw: unknown): DayEntry | null {
  if (!isObject(raw)) return null;
  const { day, closed, open, leads, first } = raw;
  const noZone = raw.no_zone;
  if (typeof day !== 'string' || !DAY.test(day)) return null;
  if (!isCount(closed) || !isCount(open) || !isCount(noZone)) return null;
  if (!isObject(leads) || !isObject(first)) return null;
  const foundLeads: Partial<Record<Lead, Partial<Record<Comparison, Block>>>> = {};
  for (const lead of LEADS) {
    const held = leads[String(lead)];
    if (held === undefined) continue;
    if (!isObject(held)) return null;
    const blocks: Partial<Record<Comparison, Block>> = {};
    for (const name of COMPARISONS) {
      if (held[name] === undefined) continue;
      const block = blockOf(held[name], MODELS[name]);
      if (block === null) return null;
      blocks[name] = block;
    }
    foundLeads[lead] = blocks;
  }
  const foundFirst: Partial<Record<Comparison, FirstBlock>> = {};
  for (const name of COMPARISONS) {
    if (first[name] === undefined) continue;
    const block = firstOf(first[name], MODELS[name]);
    if (block === null) return null;
    foundFirst[name] = block;
  }
  return { day, closed, open, noZone, leads: foundLeads, first: foundFirst };
}

const sameList = (raw: unknown, want: readonly number[]): boolean =>
  Array.isArray(raw) && raw.length === want.length && want.every((v, i) => raw[i] === v);

/** The published lead-time file, or null when it does not read. */
export function parseLeadTime(raw: unknown): LeadTime | null {
  if (!isObject(raw) || raw.schema_version !== 1 || raw.scale !== SCALE) return null;
  if (!sameList(raw.leads, LEADS) || !sameList(raw.thresholds, THRESHOLDS)) return null;
  if (raw.tenth_of_hour !== TENTH_OF_HOUR) return null;
  const updatedAt = raw.updated_at;
  if (typeof updatedAt !== 'string' || !Array.isArray(raw.days)) return null;
  const days: DayEntry[] = [];
  for (const item of raw.days as unknown[]) {
    const found = dayOf(item);
    if (found === null) return null;
    days.push(found);
  }
  days.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return {
    updatedAt,
    days,
    first: days[0]?.day ?? null,
    last: days[days.length - 1]?.day ?? null,
  };
}

/** Where the lead-time file is: beside the scoreboard on the live root, or null without one. */
export function leadTimeUrl(files: DataFiles): string | null {
  const predictions = files.url(PUBLISHED_PATHS.predictions);
  return predictions === null ? null : new URL(`../${LEADTIME_PATH}`, predictions).href;
}

// --- the numbers --------------------------------------------------------------------------------

/** The median of a histogram's values (each index counted as often as it holds; the mean of the
 * two middle ones), or null when it counts nothing. */
export function medianOf(counts: Float64Array): number | null {
  const n = Math.round(sum(counts));
  if (n === 0) return null;
  const lowAt = Math.floor((n - 1) / 2);
  const highAt = Math.floor(n / 2);
  let low = -1;
  let high = -1;
  let seen = 0;
  for (let k = 0; k < counts.length; k += 1) {
    seen += counts[k] ?? 0;
    if (low < 0 && seen > lowAt) low = k;
    if (seen > highAt) {
      high = k;
      break;
    }
  }
  return (low + high) / 2;
}

type Shares = Readonly<Record<string, number | null>>;

/** One chance's numbers at one lead. */
export interface LeadNumbers {
  readonly closed: number;
  readonly open: number;
  /** The closings' median chance, 0 to 1. */
  readonly median: number | null;
  /** The share of the closings at each threshold or more, by threshold ("10", "25", "50"). */
  readonly closed_at: Shares;
  /** The share of the open days at each threshold or more. */
  readonly open_at: Shares;
  readonly brier: number | null;
}

export interface LeadSummary {
  readonly rows: number;
  readonly days: number;
  readonly from: string | null;
  readonly to: string | null;
  readonly models: Readonly<Partial<Record<Model, LeadNumbers>>>;
}

export interface ReachNumbers {
  readonly reached: number;
  /** The median hours ahead of 7 AM at the first reach, to the tenth. */
  readonly median_hours: number | null;
  readonly never: number;
}

export interface FirstSummary {
  readonly rows: number;
  readonly days: number;
  readonly from: string | null;
  readonly to: string | null;
  readonly models: Readonly<Partial<Record<Model, Readonly<Record<string, ReachNumbers>>>>>;
}

export interface Summary {
  readonly comparison: Comparison;
  readonly leads: Readonly<Record<string, LeadSummary>>;
  readonly first: FirstSummary;
}

function share(part: number, whole: number): number | null {
  return whole === 0 ? null : part / whole;
}

function numbersOf(counts: Counts): LeadNumbers {
  const closed = sum(counts.closed);
  const open = sum(counts.open);
  const middle = medianOf(counts.closed);
  const closedAt: Record<string, number | null> = {};
  const openAt: Record<string, number | null> = {};
  for (const t of THRESHOLDS) {
    closedAt[String(t)] = share(sum(counts.closed.subarray(t * 10)), closed);
    openAt[String(t)] = share(sum(counts.open.subarray(t * 10)), open);
  }
  let squared = 0;
  for (let k = 0; k < SIZE; k += 1) {
    const p = k / SCALE;
    squared += (counts.closed[k] ?? 0) * (p - 1) ** 2 + (counts.open[k] ?? 0) * p * p;
  }
  return {
    closed: Math.round(closed),
    open: Math.round(open),
    median: middle === null ? null : middle / SCALE,
    closed_at: closedAt,
    open_at: openAt,
    brier: closed + open === 0 ? null : squared / (closed + open),
  };
}

function inPeriod(day: string, period: Period): boolean {
  return (period.from === null || day >= period.from) && (period.to === null || day <= period.to);
}

/** What the page shows of one comparison over the days of ``period``: per lead each chance's
 * numbers on the comparison's rows, the rows and the days they come from; per chance and
 * threshold the closings' median hours ahead at the first reach and how many never reached it. */
export function summaryOf(file: LeadTime, comparison: Comparison, period: Period): Summary {
  const names = MODELS[comparison];
  const days = file.days.filter((entry) => inPeriod(entry.day, period));
  const leads: Record<string, LeadSummary> = {};
  for (const lead of LEADS) {
    const totals = new Map<Model, Counts>(
      names.map((m) => [m, { closed: new Float64Array(SIZE), open: new Float64Array(SIZE) }]),
    );
    let rows = 0;
    const used: string[] = [];
    for (const entry of days) {
      const block = entry.leads[lead]?.[comparison];
      if (block === undefined) continue;
      rows += block.rows;
      used.push(entry.day);
      for (const m of names) {
        const into = totals.get(m);
        const from = block.models[m];
        if (into === undefined || from === undefined) continue;
        for (let k = 0; k < SIZE; k += 1) {
          into.closed[k] = (into.closed[k] ?? 0) + (from.closed[k] ?? 0);
          into.open[k] = (into.open[k] ?? 0) + (from.open[k] ?? 0);
        }
      }
    }
    const models: Partial<Record<Model, LeadNumbers>> = {};
    for (const [m, counts] of totals) models[m] = numbersOf(counts);
    leads[String(lead)] = {
      rows,
      days: used.length,
      from: used[0] ?? null,
      to: used[used.length - 1] ?? null,
      models,
    };
  }
  const ahead = new Map<string, Float64Array>();
  const never = new Map<string, number>();
  let rows = 0;
  const used: string[] = [];
  for (const entry of days) {
    const block = entry.first[comparison];
    if (block === undefined) continue;
    rows += block.rows;
    used.push(entry.day);
    for (const m of names) {
      for (const t of THRESHOLDS) {
        const reach = block.models[m]?.[t];
        if (reach === undefined) continue;
        const key = `${m}${String(t)}`;
        const into = ahead.get(key) ?? new Float64Array(REACH_BINS);
        for (let k = 0; k < REACH_BINS; k += 1) into[k] = (into[k] ?? 0) + (reach.ahead[k] ?? 0);
        ahead.set(key, into);
        never.set(key, (never.get(key) ?? 0) + reach.never);
      }
    }
  }
  const firstModels: Partial<Record<Model, Record<string, ReachNumbers>>> = {};
  for (const m of names) {
    const per: Record<string, ReachNumbers> = {};
    for (const t of THRESHOLDS) {
      const key = `${m}${String(t)}`;
      const counts = ahead.get(key) ?? new Float64Array(REACH_BINS);
      const middle = medianOf(counts);
      per[String(t)] = {
        reached: Math.round(sum(counts)),
        median_hours: middle === null ? null : middle / 10,
        never: never.get(key) ?? 0,
      };
    }
    firstModels[m] = per;
  }
  return {
    comparison,
    leads,
    first: {
      rows,
      days: used.length,
      from: used[0] ?? null,
      to: used[used.length - 1] ?? null,
      models: firstModels,
    },
  };
}

/** The closings and open days of the period's days, and the districts left out with no zone. */
export function coverageOf(
  file: LeadTime,
  period: Period,
): {
  days: number;
  closed: number;
  open: number;
  noZone: number;
  from: string | null;
  to: string | null;
} {
  const days = file.days.filter((entry) => inPeriod(entry.day, period));
  let closed = 0;
  let open = 0;
  let noZone = 0;
  for (const entry of days) {
    closed += entry.closed;
    open += entry.open;
    noZone += entry.noZone;
  }
  return {
    days: days.length,
    closed,
    open,
    noZone,
    from: days[0]?.day ?? null,
    to: days[days.length - 1]?.day ?? null,
  };
}
