/** Days, incidents and the summary, from one sample at a time. Pure. */

import { DAY, DAYS_KEPT, FILE_PARTS, LATER, PARTS, SHOWN, TICK } from './types.ts';
import type {
  DayRow,
  Incident,
  Miss,
  Part,
  Sample,
  State,
  Summary,
  SummaryIncident,
  SummaryPart,
} from './types.ts';

/** With no known reading for longer than this, an open incident ends where the readings stopped. */
export const GAP_SECONDS = 900;
/** The summary carries this many incidents at most. */
export const INCIDENTS_MAX = 100;
/**
 * The summary carries this many runs of checks with no answer a part at most. Past it, the
 * oldest go and `since` moves up to where they ended: before it the page claims only what the
 * day counts prove.
 */
export const MISS_RUNS_MAX = 300;

/** The UTC day of an instant, 'YYYY-MM-DD'. */
export function dayOf(t: number): string {
  return new Date(t * 1000).toISOString().slice(0, 10);
}

/** The first second of a UTC day. */
export function dayStart(day: string): number {
  return Date.parse(`${day}T00:00:00Z`) / 1000;
}

/** The first second of the oldest of the 90 days kept at `t`: 89 days before `t`'s UTC day. */
export function windowStart(t: number): number {
  return Math.floor(t / DAY) * DAY - (DAYS_KEPT - 1) * DAY;
}

/** What the store holds before a sample: the window's day rows and its incidents. */
export interface Before {
  /** The first tick ever taken in; null on an empty store. */
  first: number | null;
  days: readonly DayRow[];
  incidents: readonly Incident[];
  /** The checks with no answer up to the last tick taken in; null: not known (an older store). */
  miss?: Miss | null;
  /** The last tick taken in; null or left out on an empty store. */
  last?: number | null;
  /** The first tick of each part checked from later than `first` (LATER) the store holds. */
  starts?: Partial<Record<Part, number>> | null;
}

/** What a sample changes in the store. */
export interface Advanced {
  first: number;
  /** The checks with no answer, this sample's taken in. */
  miss: Miss;
  /** What to add to the sample's UTC day, one row a part (all zero for `unknown`). */
  add: DayRow[];
  /** Incidents to insert. */
  opened: Incident[];
  /** Incidents already in the store (an `id` each) to write again. */
  changed: Incident[];
  /** The first tick of each part of LATER: kept, or this one for a part checked first now. */
  starts: Partial<Record<Part, number>>;
  /** The parts of LATER checked first at this tick: their first tick is to be kept. */
  begun: Part[];
}

/** What a sample changes, and the summary after it. */
export interface Stepped extends Advanced {
  summary: Summary;
}

function counted(s: State): [number, number, number] {
  return [s === 'ok' ? 1 : 0, s === 'late' ? 1 : 0, s === 'down' ? 1 : 0];
}

/**
 * The first tick a part was checked at: `first`, or for a part added later (LATER) its own,
 * when that is later. Before it, the part's days are before its checks began.
 */
export function startOf(
  at: { first: number; starts?: Partial<Record<Part, number>> | null },
  part: Part,
): number {
  return Math.max(at.first, at.starts?.[part] ?? at.first);
}

/** The rows one sample changes: its day's counts and its parts' incidents. */
export function advance(before: Before, sample: Sample): Advanced {
  const t = sample.t;
  const first = before.first ?? t;
  const starts: Partial<Record<Part, number>> = {};
  const begun: Part[] = [];
  for (const part of LATER) {
    const kept = before.starts?.[part];
    if (kept === undefined) begun.push(part);
    starts[part] = kept ?? t;
  }
  const day = dayOf(t);
  const add: DayRow[] = [];
  const opened: Incident[] = [];
  const changed: Incident[] = [];
  for (const part of PARTS) {
    const s = sample.parts[part].s;
    const [ok, late, down] = counted(s);
    add.push({ day, part, ok, late, down });
    let open: Incident | null = null;
    for (const incident of before.incidents) {
      if (incident.part !== part || incident.ended !== null) continue;
      if (open === null || incident.start > open.start) open = incident;
    }
    // (a) The readings stopped: it ends one tick after its last bad reading.
    if (open !== null && t - open.last > GAP_SECONDS) {
      changed.push({ ...open, ended: open.last + TICK, gap: 1 });
      open = null;
    }
    if (s === 'late' || s === 'down') {
      if (open !== null) {
        const kind = s === 'down' ? 'down' : open.kind;
        changed.push({ ...open, last: t, kind });
      } else {
        opened.push({ id: null, part, kind: s, start: t, last: t, ended: null, gap: 0 });
      }
    } else if (s === 'ok' && open !== null) {
      changed.push({ ...open, ended: t });
    }
  }
  return {
    first,
    add,
    opened,
    changed,
    starts,
    begun,
    miss: missAfter(before, sample, first, starts),
  };
}

function emptyRuns(): Record<Part, [number, number][]> {
  const runs = {} as Record<Part, [number, number][]>;
  for (const part of PARTS) runs[part] = [];
  return runs;
}

/** Adds `n` ticks with no answer from `t` on to a part's runs, joining a run they continue. */
function addRun(runs: [number, number][], t: number, n: number): void {
  if (n <= 0) return;
  const lastRun = runs[runs.length - 1];
  if (lastRun !== undefined && lastRun[0] + lastRun[1] * TICK === t) lastRun[1] += n;
  else runs.push([t, n]);
}

/** The runs kept inside the 90 days of `t`, at most `MISS_RUNS_MAX` a part. */
function trimmed(miss: Miss, t: number): Miss {
  let since = Math.max(miss.since, windowStart(t));
  for (const part of PARTS) {
    const over = miss.runs[part].length - MISS_RUNS_MAX;
    if (over > 0) {
      const gone = miss.runs[part][over - 1]!;
      since = Math.max(since, gone[0] + gone[1] * TICK);
    }
  }
  const runs = emptyRuns();
  for (const part of PARTS) {
    for (const [from, n] of miss.runs[part]) {
      const end = from + n * TICK;
      if (end <= since) continue;
      const start = Math.max(from, Math.ceil(since / TICK) * TICK);
      runs[part].push([start, (end - start) / TICK]);
    }
  }
  return { since, runs };
}

/**
 * The checks with no answer once `sample` is taken in: those before, every tick between the
 * last taken and this one (none of them was taken), and each part this one could not check.
 * With no runs kept before (an older store), they are exact from this tick on. A part is
 * missed only from its own first tick (`starts`, LATER): before it, it was not to be checked.
 */
export function missAfter(
  before: Before,
  sample: Sample,
  first: number,
  starts: Partial<Record<Part, number>> = {},
): Miss {
  const t = sample.t;
  const known = before.miss ?? null;
  const last = before.last ?? null;
  const miss: Miss =
    known === null || last === null
      ? { since: before.first === null ? first : t, runs: emptyRuns() }
      : { since: known.since, runs: emptyRuns() };
  for (const part of PARTS) {
    const start = Math.ceil(startOf({ first, starts }, part) / TICK) * TICK;
    if (known !== null && last !== null) {
      for (const [from, n] of known.runs[part]) miss.runs[part].push([from, n]);
      const from = Math.max(last + TICK, start);
      addRun(miss.runs[part], from, Math.max(0, (t - from) / TICK));
    }
    if (sample.parts[part].s === 'unknown' && t >= start) addRun(miss.runs[part], t, 1);
  }
  return trimmed(miss, t);
}

/** A sample as the store keeps it: the tick and each part's state. */
export type StoredStates = { t: number } & Record<Part, State>;

/**
 * The checks with no answer, made once from the samples the store keeps (each tick of the 90
 * days to `last`): for a store that kept no runs yet. A part is missed only from its own first
 * tick (`starts`, LATER).
 */
export function missOf(
  rows: readonly StoredStates[],
  first: number,
  last: number,
  starts: Partial<Record<Part, number>> = {},
): Miss {
  const since = Math.max(first, windowStart(last));
  const runs = emptyRuns();
  const byTick = new Map(rows.map((row) => [row.t, row]));
  for (let t = Math.ceil(since / TICK) * TICK; t <= last; t += TICK) {
    const row = byTick.get(t);
    for (const part of PARTS) {
      if (t < startOf({ first, starts }, part)) continue;
      if (row === undefined || row[part] === 'unknown') addRun(runs[part], t, 1);
    }
  }
  return trimmed({ since, runs }, last);
}

/** A stored summary's runs, or null when it has none fit to go on from. */
export function missIn(value: unknown): Miss | null {
  if (typeof value !== 'object' || value === null) return null;
  const { since, runs } = value as { since?: unknown; runs?: unknown };
  if (typeof since !== 'number' || !Number.isFinite(since)) return null;
  if (typeof runs !== 'object' || runs === null) return null;
  const out = emptyRuns();
  for (const part of PARTS) {
    const list = (runs as Record<string, unknown>)[part];
    // A part added later (LATER) has no runs in a summary written before it was checked.
    if (list === undefined && LATER.includes(part)) continue;
    if (!Array.isArray(list)) return null;
    for (const run of list) {
      if (!Array.isArray(run) || run.length !== 2) return null;
      const [from, n] = run as unknown[];
      if (typeof from !== 'number' || typeof n !== 'number') return null;
      if (!Number.isInteger(from / TICK) || !Number.isInteger(n) || n < 1) return null;
      out[part].push([from, n]);
    }
  }
  return { since, runs: out };
}

/**
 * The summary as the store holds it (JSON text), with each part added later (LATER) of `shown`
 * that it lacks put in. Such a summary was written before that part's first check, and the
 * checker's next tick has the part. Until then the part is drawn as not checked: its checks begin
 * at the next tick, so it has no reading, no day before them and no problem, and the page draws
 * the parts the summary has beside it rather than nothing. Any other text is given back as it is.
 */
export function withLaterParts(text: string, shown: readonly Part[] = PARTS): string {
  let read: unknown;
  try {
    read = JSON.parse(text);
  } catch {
    return text;
  }
  if (typeof read !== 'object' || read === null) return text;
  const summary = read as Partial<Summary>;
  const { parts, days, now } = summary;
  const lacking = LATER.filter((part) => shown.includes(part) && (!parts?.[part] || !days?.[part]));
  if (lacking.length === 0 || !parts || !days?.site || typeof now !== 'number') return text;
  const next = (Math.floor(now / TICK) + 1) * TICK;
  for (const part of lacking) {
    parts[part] = { s: 'unknown' };
    days[part] = days.site.map((): [number, number, number] => [0, 0, 0]);
    summary.starts = { ...summary.starts, [part]: next };
  }
  return JSON.stringify(summary);
}

/**
 * The summary as `/api/status` serves it (JSON text): the stored one with only the parts the site
 * shows (`shown`, SHOWN). Each of them added later that it lacks is put in (withLaterParts); each
 * other part is left out whole: its reading, its days, its problems, its checks with no answer and
 * its first tick. Incidents the checker had cut to the newest INCIDENTS_MAX stay read as cut
 * (`full`). A summary with only the parts shown, and any text that is not one, is given back as
 * it is.
 */
export function publicSummary(text: string, shown: readonly Part[] = SHOWN): string {
  const filled = withLaterParts(text, shown);
  let read: unknown;
  try {
    read = JSON.parse(filled);
  } catch {
    return filled;
  }
  if (typeof read !== 'object' || read === null) return filled;
  const summary = read as Partial<Summary>;
  const hidden = PARTS.filter((part) => !shown.includes(part));
  const incidents = Array.isArray(summary.incidents) ? summary.incidents : [];
  const held = (part: Part): boolean =>
    summary.parts?.[part] !== undefined ||
    summary.days?.[part] !== undefined ||
    summary.miss?.runs?.[part] !== undefined ||
    summary.starts?.[part] !== undefined ||
    incidents.some((incident) => incident.p === part);
  if (!hidden.some(held)) return filled;
  for (const part of hidden) {
    delete summary.parts?.[part];
    delete summary.days?.[part];
    delete summary.miss?.runs?.[part];
    delete summary.starts?.[part];
  }
  if (summary.starts !== undefined && Object.keys(summary.starts).length === 0) {
    delete summary.starts;
  }
  const kept = incidents.filter((incident) => shown.includes(incident.p));
  if (kept.length < incidents.length) {
    // Cut to the newest INCIDENTS_MAX of every part: older ones of the parts shown may be gone.
    if (incidents.length >= INCIDENTS_MAX) summary.full = true;
    summary.incidents = kept;
  }
  return JSON.stringify(summary);
}

/** Take one sample in: the rows it changes, and the summary once they are written. */
export function step(before: Before, sample: Sample): Stepped {
  const { first, add, opened, changed, miss, starts, begun } = advance(before, sample);
  const replaced = new Set(changed.map((row) => row.id));
  const days = new Map<string, DayRow>();
  for (const row of before.days) days.set(`${row.day} ${row.part}`, row);
  for (const row of add) {
    const was = days.get(`${row.day} ${row.part}`);
    days.set(`${row.day} ${row.part}`, {
      day: row.day,
      part: row.part,
      ok: (was?.ok ?? 0) + row.ok,
      late: (was?.late ?? 0) + row.late,
      down: (was?.down ?? 0) + row.down,
    });
  }
  const incidents = [...before.incidents.filter((i) => !replaced.has(i.id)), ...changed, ...opened];
  const summary = summarize(sample, first, [...days.values()], incidents, miss, starts);
  return { first, add, opened, changed, miss, starts, begun, summary };
}

/** The summary the page draws from: the parts now, 90 days of counts, the window's incidents. */
export function summarize(
  sample: Sample,
  first: number,
  days: readonly DayRow[],
  incidents: readonly Incident[],
  miss?: Miss,
  starts: Partial<Record<Part, number>> = {},
): Summary {
  const t = sample.t;
  const start = windowStart(t);
  const parts = {} as Record<Part, SummaryPart>;
  const counts = {} as Record<Part, [number, number, number][]>;
  const found = new Map<string, DayRow>();
  for (const row of days) found.set(`${row.day} ${row.part}`, row);
  for (const part of PARTS) {
    const reading = sample.parts[part];
    const files = (FILE_PARTS as readonly Part[]).includes(part);
    parts[part] =
      files && reading.made !== null ? { s: reading.s, made: reading.made } : { s: reading.s };
    const bars: [number, number, number][] = [];
    for (let i = 0; i < DAYS_KEPT; i += 1) {
      const row = found.get(`${dayOf(start + i * DAY)} ${part}`);
      bars.push([row?.ok ?? 0, row?.late ?? 0, row?.down ?? 0]);
    }
    counts[part] = bars;
  }
  const listed = incidents
    .filter((i) => i.ended === null || i.ended >= start)
    .sort((a, b) => {
      if ((a.ended === null) !== (b.ended === null)) return a.ended === null ? -1 : 1;
      if (a.start !== b.start) return b.start - a.start;
      return PARTS.indexOf(a.part) - PARTS.indexOf(b.part);
    })
    .slice(0, INCIDENTS_MAX)
    .map((i): SummaryIncident => {
      const row: SummaryIncident = { p: i.part, k: i.kind, s: i.start, e: i.ended, g: i.gap };
      if (i.ended === null) row.l = i.last;
      return row;
    });
  const summary: Summary = {
    v: 1,
    now: t,
    first,
    parts,
    from: dayOf(start),
    days: counts,
    incidents: listed,
  };
  if (miss !== undefined) summary.miss = miss;
  // Only the parts checked from later than `first`: a summary of parts that all began together
  // carries none.
  const later = Object.fromEntries(
    PARTS.flatMap((part) => {
      const start = starts[part];
      return start !== undefined && start > first ? [[part, start]] : [];
    }),
  ) as Partial<Record<Part, number>>;
  if (Object.keys(later).length > 0) summary.starts = later;
  return summary;
}

/**
 * How many ticks of the UTC day starting at `start` fall in `[first, now]`: 288 for a whole day,
 * 0 for a day before checks began or after `now`.
 */
export function expected(start: number, first: number, now: number): number {
  const from = Math.max(start, Math.ceil(first / TICK) * TICK);
  const to = Math.min(start + DAY - TICK, Math.floor(now / TICK) * TICK);
  return to < from ? 0 : Math.floor((to - from) / TICK) + 1;
}

export type BarClass = 'before' | 'none' | 'down' | 'late' | 'ok';

export interface Bar {
  cls: BarClass;
  /** Ticks the day should hold so far, readings it does hold, and the ticks with none. */
  e: number;
  k: number;
  m: number;
}

/** A day's bar. A gap is never drawn as working: under half the day's readings is `none`. */
export function barOf(counts: readonly [number, number, number], e: number): Bar {
  const [ok, late, down] = counts;
  const k = ok + late + down;
  const m = Math.max(0, e - k);
  let cls: BarClass;
  if (e === 0) cls = 'before';
  else if (k === 0) cls = 'none';
  else if (down > 0) cls = 'down';
  else if (late > 0) cls = 'late';
  else if (2 * k < e) cls = 'none';
  else cls = 'ok';
  return { cls, e, k, m };
}

export interface Share {
  /** '100%', '99.9%', or null when no check gave a reading. */
  pct: string | null;
  /** The count of days that could hold a reading. */
  days: number;
}

/** The share of the checks that gave a reading and found the part working, over the bars. */
export function shareOf(
  counts: readonly (readonly [number, number, number])[],
  expectedByDay: readonly number[],
): Share {
  let ok = 0;
  let bad = 0;
  let days = 0;
  counts.forEach((triple, i) => {
    ok += triple[0];
    bad += triple[1] + triple[2];
    if ((expectedByDay[i] ?? 0) > 0) days += 1;
  });
  const k = ok + bad;
  if (k === 0) return { pct: null, days };
  if (bad === 0) return { pct: '100%', days };
  return { pct: `${(Math.floor((1000 * ok) / k) / 10).toFixed(1)}%`, days };
}
