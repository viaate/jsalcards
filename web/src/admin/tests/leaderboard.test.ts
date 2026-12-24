// Who's winning (live): the leaderboard's measures, periods, day resamples, breakdown and sorting,
// held to a SYNTHETIC golden fixture the pipeline makes (pipeline/tests/competitor/
// test_leaderboard.py: made-up rows, no real district, school, ZIP code or day). Python scores the
// fixture's rows with the rule's own measures (score.py, calibration.py); the page scores its
// histograms here, and the two agree to 1e-12.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';

import { adminCopy } from '../../copy-account';
import LeaderboardView from '../LeaderboardView.svelte';
import {
  MEASURES,
  MODELS,
  SCALE,
  addDays,
  breakdown,
  bucketOf,
  gapRange,
  generator,
  leaderWins,
  localToday,
  parseLeaderboard,
  percentile,
  presetPeriod,
  scoreOf,
  sortRows,
  tooClose,
  weekOf,
  winsOf,
  type Comparison,
  type IssueFilter,
  type Leaderboard,
  type Measure,
  type Unit,
  type Values,
} from '../leaderboard';
import { oldNames, wordsIn } from './names';
import { fullWinter } from './winter';

const HERE = path.dirname(fileURLToPath(import.meta.url));

interface GoldenCase {
  readonly comparison: Comparison;
  readonly unit: Unit;
  readonly from: string | null;
  readonly to: string | null;
  readonly issue: IssueFilter;
  readonly rows: number;
  readonly weight: number;
  readonly closed: number;
  readonly measures: Readonly<Record<string, Readonly<Record<Measure, number | null>>>>;
  readonly calls: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

const GOLDEN = JSON.parse(
  readFileSync(path.join(HERE, 'fixtures/leaderboard-golden.json'), 'utf8'),
) as {
  readonly leaderboard: unknown;
  readonly cases: readonly GoldenCase[];
};
const EXACT = 1e-12;
const copy = adminCopy.winning;

function golden(): Leaderboard {
  const found = parseLeaderboard(GOLDEN.leaderboard);
  if (found === null) throw new Error('the golden leaderboard does not read');
  return found;
}

describe('the leaderboard file', () => {
  it('reads the golden file: every issue, oldest first, with its comparisons', () => {
    const board = golden();
    expect(board.first).toBe('2026-10-28');
    expect(board.last).toBe('2026-12-18');
    expect(board.issues.length).toBe(76);
    const days = board.issues.map((entry) => `${entry.day} ${entry.issue}`);
    expect(days).toEqual([...days].sort());
    const trial = board.issues.filter((entry) => entry.blocks.ac !== undefined);
    expect(trial[0]?.day).toBe('2026-12-10');
    expect(trial.every((entry) => entry.blocks.abc?.school_day !== undefined)).toBe(true);
  });

  it('reads nothing that is not of its schema, its bins or its own sums', () => {
    const raw = GOLDEN.leaderboard as Record<string, unknown>;
    expect(parseLeaderboard({ ...raw, schema_version: 2 })).toBeNull();
    expect(parseLeaderboard({ ...raw, scale: 100 })).toBeNull();
    expect(parseLeaderboard(null)).toBeNull();
    const day = { day: '2026-12-07', issue: 'morning' };
    const block = (a: unknown, b: unknown): unknown => ({
      schema_version: 1,
      scale: SCALE,
      updated_at: '2026-12-09T13:00:00Z',
      days: [{ ...day, ab: { school_day: { rows: 1, models: { A: a, B: b } } } }],
    });
    expect(parseLeaderboard(block([[10, 1, 0]], [[20, 1, 0]]))).not.toBeNull();
    // A and B on other rows (other weight), a bin past 100%, a missing chance: not read.
    expect(parseLeaderboard(block([[10, 1, 0]], [[20, 2, 0]]))).toBeNull();
    expect(parseLeaderboard(block([[1001, 1, 0]], [[20, 1, 0]]))).toBeNull();
    expect(parseLeaderboard(block([[10, 1, 0]], undefined))).toBeNull();
  });
});

describe('the measures, from the histograms', () => {
  it('equal the rule’s own measures on the rows (Python’s) to 1e-12, for every golden case', () => {
    const board = golden();
    expect(GOLDEN.cases.length).toBeGreaterThanOrEqual(10);
    for (const want of GOLDEN.cases) {
      const scored = scoreOf(board, want.comparison, want.unit, want, want.issue);
      if (scored === null) throw new Error(`no rows for ${want.comparison}`);
      const where = `${want.comparison} ${want.unit} ${String(want.from)} ${String(want.to)} ${want.issue}`;
      expect(scored.rows, where).toBe(want.rows);
      expect(scored.weight, where).toBe(want.weight);
      expect(scored.closed, where).toBe(want.closed);
      for (const model of MODELS[want.comparison]) {
        const values = scored.values[model];
        const expected = want.measures[model];
        if (values === undefined || expected === undefined) throw new Error(`no ${model}`);
        for (const name of MEASURES) {
          const found = values[name];
          const value = expected[name];
          if (value === null) expect(found, `${where} ${model} ${name}`).toBeNull();
          else {
            expect(found, `${where} ${model} ${name}`).not.toBeNull();
            expect(
              Math.abs((found ?? NaN) - value),
              `${where} ${model} ${name}`,
            ).toBeLessThanOrEqual(EXACT);
          }
        }
        for (const [name, value] of Object.entries(want.calls[model] ?? {})) {
          const found = scored.calls[model]?.[name as 'calls50'];
          expect(Math.abs((found ?? NaN) - value), `${where} ${model} ${name}`).toBeLessThanOrEqual(
            EXACT,
          );
        }
      }
    }
  });

  it('counts a measure won only where one chance is strictly the best and all have one', () => {
    const values = (brier: number, auc: number | null): Values => ({
      auc,
      brier,
      ece: 0.02,
      prec50: 0.8,
      fa_at_a_recall: 4,
      prec90: 0.9,
      prec99: null,
      log_loss: brier * 3,
    });
    const wins = winsOf({ A: values(0.1, 0.8), B: values(0.2, 0.9), C: values(0.3, 0.7) });
    // Brier and log loss to A, AUC to B; ECE, precision at 50% and 90% and false alarms tie;
    // precision at 99% none has.
    expect(wins).toEqual({ A: 2, B: 1, C: 0 });
    expect(winsOf({ A: values(0.1, null), B: values(0.1, 0.9) })).toEqual({ A: 0, B: 0, C: 0 });
  });
});

describe('the periods', () => {
  it('counts the presets back from today, by the date itself', () => {
    expect(presetPeriod('last7', '2026-12-09')).toEqual({ from: '2026-12-03', to: '2026-12-09' });
    expect(presetPeriod('last30', '2026-12-09')).toEqual({ from: '2026-11-10', to: '2026-12-09' });
    expect(presetPeriod('thisMonth', '2026-12-09')).toEqual({
      from: '2026-12-01',
      to: '2026-12-09',
    });
    expect(presetPeriod('lastMonth', '2026-12-09')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(presetPeriod('lastMonth', '2027-01-04')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(presetPeriod('lastMonth', '2028-03-15')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
    expect(presetPeriod('thisWinter', '2026-12-09')).toEqual({
      from: '2026-07-01',
      to: '2026-12-09',
    });
    expect(presetPeriod('thisWinter', '2027-02-02')).toEqual({
      from: '2026-07-01',
      to: '2027-02-02',
    });
    expect(presetPeriod('all', '2026-12-09')).toEqual({ from: null, to: null });
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09'); // a clock change is no day of its own
    expect(localToday(new Date(2026, 11, 9, 23, 59))).toBe('2026-12-09');
  });

  it('puts a school day in its week, Monday to Sunday, and its month, by its own date', () => {
    expect(weekOf('2026-12-07')).toBe('2026-12-07'); // a Monday
    expect(weekOf('2026-12-13')).toBe('2026-12-07'); // its Sunday
    expect(weekOf('2026-12-14')).toBe('2026-12-14');
    expect(weekOf('2027-01-01')).toBe('2026-12-28');
    expect(bucketOf('2026-12-31', 'month')).toBe('2026-12');
    expect(bucketOf('2026-12-31', 'day')).toBe('2026-12-31');
  });

  it('scores only the issues of the period and the issue asked', () => {
    const board = golden();
    const both = scoreOf(board, 'ab', 'school_day', { from: '2026-12-01', to: null }, 'both');
    const evening = scoreOf(board, 'ab', 'school_day', { from: '2026-12-01', to: null }, 'evening');
    const morning = scoreOf(board, 'ab', 'school_day', { from: '2026-12-01', to: null }, 'morning');
    expect((evening?.rows ?? 0) + (morning?.rows ?? 0)).toBe(both?.rows);
    expect(both?.days).toBe(14);
    // Before the trial began: no rows of A and C; a weekend alone: no rows at all.
    expect(scoreOf(board, 'ac', 'school_day', { from: null, to: '2026-12-09' }, 'both')).toBeNull();
    expect(
      scoreOf(board, 'ab', 'school_day', { from: '2026-12-12', to: '2026-12-13' }, 'both'),
    ).toBeNull();
    // From after to: nothing.
    expect(
      scoreOf(board, 'ab', 'school_day', { from: '2026-12-10', to: '2026-12-01' }, 'both'),
    ).toBeNull();
  });
});

describe('the day-resampled range', () => {
  it('is the same on every load, holds the gap and narrows only with more days', () => {
    const board = golden();
    const period = { from: null, to: null };
    const scored = scoreOf(board, 'ab', 'school_day', period, 'both');
    if (scored === null) throw new Error('no rows');
    expect(scored.leader).toBe('A');
    expect(scored.runnerUp).toBe('B');
    const range = gapRange(board, scored, 'school_day', period, 'both');
    expect(range).toEqual(gapRange(board, scored, 'school_day', period, 'both'));
    if (range === null || scored.gap === null) throw new Error('no range');
    expect(range[0]).toBeLessThan(scored.gap);
    expect(range[1]).toBeGreaterThan(scored.gap);
    // A ahead by far on 38 days: the range is wholly above 0.
    expect(tooClose(range)).toBe(false);
    // Another seed moves the range a little, not the verdict.
    const other = gapRange(board, scored, 'school_day', period, 'both', 1000, 7);
    expect(other).not.toEqual(range);
    expect(tooClose(other)).toBe(false);
    // One day: no range, so too close to call.
    const one = { from: '2026-12-15', to: '2026-12-15' };
    const day = scoreOf(board, 'abc', 'school_day', one, 'both');
    if (day === null) throw new Error('no rows');
    expect(day.days).toBe(1);
    expect(gapRange(board, day, 'school_day', one, 'both')).toBeNull();
    expect(tooClose(null)).toBe(true);
    expect(tooClose([-0.001, 0.01])).toBe(true);
    expect(tooClose([0, 0.01])).toBe(true);
    expect(tooClose([0.0001, 0.01])).toBe(false);
  });

  it('resamples with a seeded generator and numpy’s percentile', () => {
    const a = generator(1);
    const b = generator(1);
    const draws = Array.from({ length: 5 }, () => a());
    expect(draws).toEqual(Array.from({ length: 5 }, () => b()));
    expect(draws.every((x) => x >= 0 && x < 1)).toBe(true);
    const sorted = Float64Array.from([1, 2, 3, 4]);
    expect(percentile(sorted, 0.05)).toBeCloseTo(1.15, 12);
    expect(percentile(sorted, 0.95)).toBeCloseTo(3.85, 12);
    expect(percentile(Float64Array.from([2]), 0.5)).toBe(2);
  });
});

describe('the breakdown', () => {
  it('scores each day, week and month on its own issues', () => {
    const board = golden();
    const period = { from: null, to: null };
    const days = breakdown(board, 'ab', 'school_day', period, 'both', 'day');
    const weeks = breakdown(board, 'ab', 'school_day', period, 'both', 'week');
    const months = breakdown(board, 'ab', 'school_day', period, 'both', 'month');
    expect(days.length).toBe(38);
    expect(weeks.map((row) => row.key)[0]).toBe('2026-10-26');
    expect(weeks.every((row) => weekOf(row.key) === row.key)).toBe(true);
    expect(months.map((row) => row.key)).toEqual(['2026-10', '2026-11', '2026-12']);
    const total = (rows: typeof days): number => rows.reduce((n, row) => n + row.scored.rows, 0);
    const all = scoreOf(board, 'ab', 'school_day', period, 'both');
    expect(total(days)).toBe(all?.rows);
    expect(total(weeks)).toBe(all?.rows);
    expect(total(months)).toBe(all?.rows);
    // A month's measures are those of its days together.
    const december = months[2]?.scored;
    const direct = scoreOf(
      board,
      'ab',
      'school_day',
      { from: '2026-12-01', to: '2026-12-31' },
      'both',
    );
    expect(december?.values.A?.brier).toBeCloseTo(direct?.values.A?.brier ?? NaN, 14);
  });

  it('sorts by any column either way, newest first by default, ties newest first', () => {
    const board = golden();
    const rows = breakdown(board, 'abc', 'school_day', { from: null, to: null }, 'both', 'day');
    const keys = (sorted: typeof rows): string[] => sorted.map((row) => row.key);
    expect(keys(sortRows(rows, 'period', true))).toEqual(keys(rows).reverse());
    expect(keys(sortRows(rows, 'period', false))).toEqual(keys(rows));
    for (const [key, of] of [
      ['brierA', (row: (typeof rows)[number]) => row.scored.values.A?.brier ?? 0],
      ['brierB', (row: (typeof rows)[number]) => row.scored.values.B?.brier ?? 0],
      ['brierC', (row: (typeof rows)[number]) => row.scored.values.C?.brier ?? 0],
      ['rows', (row: (typeof rows)[number]) => row.scored.rows],
      ['closed', (row: (typeof rows)[number]) => row.scored.closed],
    ] as const) {
      const down = sortRows(rows, key, true).map(of);
      const up = sortRows(rows, key, false).map(of);
      expect(down, key).toEqual([...down].sort((x, y) => y - x));
      expect(up, key).toEqual([...up].sort((x, y) => x - y));
    }
    const leaders = sortRows(rows, 'leader', false).map((row) => row.scored.leader);
    expect(leaders).toEqual([...leaders].sort());
    // A row with no leader (no closings, or even) has no wins, and sorts last either way.
    const wins = sortRows(rows, 'wins', true).map((row) => leaderWins(row.scored));
    const known = wins.filter((n): n is number => n !== null);
    expect(wins.slice(0, known.length)).toEqual(known);
    expect(known).toEqual([...known].sort((x, y) => y - x));
    expect(
      sortRows(rows, 'wins', false)
        .map((row) => leaderWins(row.scored))
        .slice(known.length),
    ).toEqual(wins.slice(known.length));
  });
});

// --- the section ----------------------------------------------------------------------------------

let component: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (component !== undefined) void unmount(component);
  component = undefined;
  document.body.innerHTML = '';
});

function show(board: Leaderboard, today = '2026-12-19'): HTMLElement {
  const target = document.createElement('div');
  document.body.append(target);
  component = mount(LeaderboardView, { target, props: { board, today } });
  flushSync();
  return target;
}

function button(target: HTMLElement, name: string): HTMLButtonElement {
  const found = [...target.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
  if (found === undefined) throw new Error(`no button ${name}`);
  return found;
}

function cells(target: HTMLElement, column: number): string[] {
  return [...target.querySelectorAll('[data-testid="winning-breakdown"] tbody tr')].map(
    (row) => row.children[column]?.textContent.trim() ?? '',
  );
}

describe('the section', () => {
  it('says what it scores, then who is ahead in each comparison', () => {
    const target = show(golden());
    expect(target.querySelector('[data-testid="winning-legend"]')?.textContent).toBe(copy.legend);
    expect(target.textContent).toContain(copy.intro);
    const head = target.querySelector('[data-testid="winning-ab"]');
    expect(head?.textContent).toContain('Snowlight · Competitor');
    expect(head?.querySelector('[data-testid="winning-verdict"]')?.textContent).toBe(
      'Snowlight ahead',
    );
    expect(head?.textContent).toContain('Wins ');
    expect(head?.textContent).toContain(copy.rangeAbove);
    expect(target.querySelector('[data-testid="winning-ac"]')?.textContent).toContain(
      'Snowlight · Snowlight test',
    );
    expect(target.querySelector('[data-testid="winning-abc"]')?.textContent).toContain(
      'Snowlight · Competitor · Snowlight test',
    );
    // The section says the three names only, never the data's letters.
    expect(oldNames(wordsIn(target))).toEqual([]);
  });

  it('marks the better value of each measure and counts the rows', () => {
    const target = show(golden());
    const table = target.querySelector('[data-testid="winning-measures"]');
    expect(table?.querySelectorAll('tbody tr').length).toBe(8 + 1 + 3 + 4);
    expect(table?.querySelectorAll('thead th').length).toBe(3);
    // Snowlight's Brier score is the lower on every live row it shares with the competitor: its
    // cell is marked.
    const brier = [...(table?.querySelectorAll('tbody tr') ?? [])][1];
    expect(brier?.children[1]?.classList.contains('best')).toBe(true);
    expect(brier?.querySelectorAll('td.best').length).toBe(1);
    button(target, 'Snowlight · Competitor · Snowlight test').click();
    flushSync();
    expect(table?.isConnected).toBe(true);
    expect(target.querySelectorAll('[data-testid="winning-measures"] thead th').length).toBe(4);
  });

  it('picks the period and the issue, and says when a period has no finished day', () => {
    const target = show(golden());
    const rows = (): number =>
      target.querySelectorAll('[data-testid="winning-breakdown"] tbody tr').length;
    expect(rows()).toBe(38);
    button(target, copy.presets.last7).click();
    flushSync();
    expect(rows()).toBe(5); // Dec 14 to 18, as of Dec 19
    button(target, copy.presets.lastMonth).click();
    flushSync();
    expect(rows()).toBe(21); // November's weekdays
    button(target, copy.issues.evening).click();
    flushSync();
    expect(rows()).toBe(21);
    button(target, copy.presets.custom).click();
    flushSync();
    const from = target.querySelector<HTMLInputElement>('[data-testid="winning-from"]');
    const to = target.querySelector<HTMLInputElement>('[data-testid="winning-to"]');
    expect(from?.value).toBe('2026-11-01');
    expect(to?.value).toBe('2026-11-30');
    if (from === null || to === null) throw new Error('no dates');
    from.value = '2026-12-12';
    from.dispatchEvent(new Event('input'));
    to.value = '2026-12-13';
    to.dispatchEvent(new Event('input'));
    flushSync();
    expect(target.querySelector('[data-testid="winning-empty"]')?.textContent).toBe(copy.empty);
    expect(target.querySelector('[data-testid="winning-breakdown"]')).toBeNull();
    // Long after the last finished day: none in the last 7 days either.
    if (component !== undefined) void unmount(component);
    document.body.innerHTML = '';
    const later = show(golden(), '2027-02-01');
    button(later, copy.presets.last7).click();
    flushSync();
    expect(later.querySelector('[data-testid="winning-empty"]')?.textContent).toBe(copy.empty);
  });

  it('sorts the breakdown by a clicked column, newest first by default', () => {
    const target = show(golden());
    const header = (name: string): HTMLElement | null => button(target, name).closest('th');
    expect(header(copy.bucketNames.day)?.getAttribute('aria-sort')).toBe('descending');
    const first = cells(target, 0);
    expect(first[0]).toBe('Fri, Dec 18, 2026');
    button(target, copy.bucketNames.day).click();
    flushSync();
    expect(header(copy.bucketNames.day)?.getAttribute('aria-sort')).toBe('ascending');
    expect(cells(target, 0)).toEqual([...first].reverse());
    button(target, copy.rows).click();
    flushSync();
    expect(header(copy.rows)?.getAttribute('aria-sort')).toBe('descending');
    expect(header(copy.bucketNames.day)?.getAttribute('aria-sort')).toBe('none');
    const counts = cells(target, 5).map((text) => Number(text.replace(/,/gu, '')));
    expect(counts).toEqual([...counts].sort((x, y) => y - x));
    button(target, copy.buckets.month).click();
    flushSync();
    expect(cells(target, 0)).toContain('December 2026');
    button(target, copy.buckets.week).click();
    flushSync();
    expect(cells(target, 0)).toContain('Dec 14 to Dec 20, 2026');
    // Sorted by the test version's Brier score, then back to the two without it: newest first
    // again.
    button(target, 'Snowlight · Competitor · Snowlight test').click();
    flushSync();
    button(target, copy.c).click();
    flushSync();
    expect(header(copy.c)?.getAttribute('aria-sort')).toBe('descending');
    const briers = cells(target, 3).map(Number);
    expect(briers).toEqual([...briers].sort((x, y) => y - x));
    button(target, 'Snowlight · Competitor').click();
    flushSync();
    expect(header(copy.bucketNames.week)?.getAttribute('aria-sort')).toBe('descending');
    expect(cells(target, 0)[0]).toBe('Dec 14 to Dec 20, 2026');
  });
});

// --- speed ----------------------------------------------------------------------------------------

/**
 * A fixed loop of the day resample's shape (seeded draws from a typed array, summed), not the
 * page's own code: its time tells how fast this machine is, whatever the page's code does.
 */
function reference(): number {
  let state = 3;
  const days = new Float64Array(133).fill(0.5);
  let sum = 0;
  for (let i = 0; i < 400_000; i += 1) {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    sum += days[((t ^ (t >>> 14)) >>> 0) % 133] ?? 0;
  }
  return sum;
}
/** Past this the machine is taken to be slow and the limit grows; the loop took 1 to 2.5 ms where this was written. */
const REFERENCE_MS = 4;

/**
 * The time `work` took, ms: by the clock, or the CPU time this process used where that is less,
 * so time spent waiting for a busy CPU does not count. Never less than the work itself takes.
 */
function timeOf(work: () => unknown): number {
  const cpu = process.cpuUsage();
  const start = performance.now();
  work();
  const clock = performance.now() - start;
  const used = process.cpuUsage(cpu);
  return Math.min(clock, (used.user + used.system) / 1000);
}

describe('speed', () => {
  it('scores a full winter in the page in under 50 ms (perf)', () => {
    const board = fullWinter();
    expect(board.issues.length).toBe(266);
    const period = { from: null, to: null };
    const everything = (): void => {
      for (const comparison of ['ab', 'ac', 'abc'] as const) {
        const scored = scoreOf(board, comparison, 'school_day', period, 'both');
        if (scored !== null) gapRange(board, scored, 'school_day', period, 'both');
      }
      sortRows(breakdown(board, 'abc', 'school_day', period, 'both', 'day'), 'period', true);
    };
    everything();
    reference();
    // The fastest of 15, each beside a run of the loop: what the code takes, not what else ran.
    let fastest = Infinity;
    let loop = Infinity;
    for (let run = 0; run < 15; run += 1) {
      fastest = Math.min(fastest, timeOf(everything));
      loop = Math.min(loop, timeOf(reference));
    }
    // 50 ms, and more only where the loop takes longer than REFERENCE_MS, by as much as it does.
    const limit = 50 * Math.max(1, loop / REFERENCE_MS);
    const said = `${fastest.toFixed(1)} ms of ${limit.toFixed(1)}, the loop ${loop.toFixed(2)} ms`;
    expect(fastest, `a full winter in ${said} (fastest of 15)`).toBeLessThan(limit);
  });
});
