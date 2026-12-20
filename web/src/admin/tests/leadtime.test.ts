// How early (live): the lead-time file's sums, the page's numbers and the section, held to a
// SYNTHETIC golden fixture the pipeline makes (pipeline/tests/competitor/test_leadtime.py:
// made-up district-days, no real district, school, ZIP code or day). Python works the fixture's
// numbers out on the rows themselves; the page sums its histograms here, and the two agree to 1e-12.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';

import { accountFormat, adminCopy } from '../../copy-account';
import LeadTimeView from '../LeadTimeView.svelte';
import {
  LEADS,
  MODELS,
  SCALE,
  THRESHOLDS,
  coverageOf,
  medianOf,
  parseLeadTime,
  summaryOf,
  type Comparison,
  type LeadTime,
  type Summary,
} from '../leadtime';

const HERE = path.dirname(fileURLToPath(import.meta.url));

interface GoldenCase extends Summary {
  readonly from: string | null;
  readonly to: string | null;
}

const GOLDEN = JSON.parse(
  readFileSync(path.join(HERE, 'fixtures/leadtime-golden.json'), 'utf8'),
) as {
  readonly leadtime: unknown;
  readonly cases: readonly GoldenCase[];
};
const EXACT = 1e-12;
const copy = adminCopy.early;

function golden(): LeadTime {
  const found = parseLeadTime(GOLDEN.leadtime);
  if (found === null) throw new Error('the golden lead-time file does not read');
  return found;
}

/** Whether two parsed values agree, numbers to 1e-12. */
function close(found: unknown, want: unknown, where: string): void {
  if (typeof want === 'number') {
    expect(typeof found, where).toBe('number');
    expect(Math.abs((found as number) - want), where).toBeLessThanOrEqual(EXACT);
  } else if (want !== null && typeof want === 'object') {
    expect(found, where).toBeTypeOf('object');
    const held = found as Record<string, unknown>;
    expect(Object.keys(held).sort(), where).toEqual(Object.keys(want).sort());
    for (const [key, value] of Object.entries(want)) close(held[key], value, `${where}.${key}`);
  } else {
    expect(found, where).toBe(want);
  }
}

describe('the lead-time file', () => {
  it('reads the golden file: every day, oldest first, with its leads and first reaches', () => {
    const file = golden();
    expect(file.first).toBe('2026-12-01');
    expect(file.last).toBe('2026-12-18');
    expect(file.days.length).toBe(14);
    const days = file.days.map((entry) => entry.day);
    expect(days).toEqual([...days].sort());
    // C from the trial's first day on.
    const trial = file.days.filter((entry) => entry.first.ac !== undefined);
    expect(trial[0]?.day).toBe('2026-12-10');
  });

  it('reads nothing that is not of its schema, its bins or its own sums', () => {
    const raw = GOLDEN.leadtime as Record<string, unknown>;
    expect(parseLeadTime({ ...raw, schema_version: 2 })).toBeNull();
    expect(parseLeadTime({ ...raw, scale: 100 })).toBeNull();
    expect(parseLeadTime({ ...raw, leads: [24, 15, 10, 1] })).toBeNull();
    expect(parseLeadTime({ ...raw, thresholds: [10, 50] })).toBeNull();
    expect(parseLeadTime({ ...raw, tenth_of_hour: 60 })).toBeNull();
    expect(parseLeadTime(null)).toBeNull();
    const day = (lead: unknown, first: unknown): unknown => ({
      schema_version: 1,
      scale: SCALE,
      leads: [...LEADS],
      thresholds: [...THRESHOLDS],
      tenth_of_hour: 360,
      updated_at: '2026-12-19T13:00:00Z',
      days: [
        {
          day: '2026-12-15',
          rows_sha256: 'x',
          closed: 1,
          open: 0,
          no_zone: 0,
          leads: { '1': { ab: lead } },
          first: { a: first },
        },
      ],
    });
    const reach = { ahead: [[10, 1]], never: 0 };
    const reaches = { '10': reach, '25': reach, '50': { ahead: [], never: 1 } };
    const ok = { rows: 1, models: { A: [[100, 1, 0]], B: [[200, 1, 0]] } };
    expect(parseLeadTime(day(ok, { rows: 1, models: { A: reaches } }))).not.toBeNull();
    // A and B on other rows, a bin past 100%, a reach past 31 hours, reaches that are not the
    // closings: not read.
    const other = { rows: 1, models: { A: [[100, 1, 0]], B: [[200, 2, 0]] } };
    expect(parseLeadTime(day(other, { rows: 1, models: { A: reaches } }))).toBeNull();
    const past = { rows: 1, models: { A: [[1001, 1, 0]], B: [[200, 1, 0]] } };
    expect(parseLeadTime(day(past, { rows: 1, models: { A: reaches } }))).toBeNull();
    const late = { ...reaches, '10': { ahead: [[311, 1]], never: 0 } };
    expect(parseLeadTime(day(ok, { rows: 1, models: { A: late } }))).toBeNull();
    expect(parseLeadTime(day(ok, { rows: 2, models: { A: reaches } }))).toBeNull();
  });
});

describe('the numbers, from the sums', () => {
  it('equal what the rows themselves give (Python’s) to 1e-12, for every golden case', () => {
    const file = golden();
    expect(GOLDEN.cases.length).toBeGreaterThanOrEqual(7);
    for (const want of GOLDEN.cases) {
      const found = summaryOf(file, want.comparison, want);
      const where = `${want.comparison} ${String(want.from)} ${String(want.to)}`;
      close(found.leads, want.leads, `${where} leads`);
      close(found.first, want.first, `${where} first`);
    }
  });

  it('takes the median of a histogram as the middle value, or the mean of the two', () => {
    expect(medianOf(new Float64Array([0, 0, 0]))).toBeNull();
    expect(medianOf(new Float64Array([0, 3, 0]))).toBe(1);
    expect(medianOf(new Float64Array([1, 0, 1]))).toBe(1);
    expect(medianOf(new Float64Array([2, 0, 1, 1]))).toBe(1);
    expect(medianOf(new Float64Array([1, 1, 0, 1]))).toBe(1);
  });

  it('counts the period’s closings and open days, and none for a period with no day', () => {
    const file = golden();
    const every = coverageOf(file, { from: null, to: null });
    expect(every.days).toBe(14);
    expect(every.closed + every.open).toBe(
      file.days.reduce((n, entry) => n + entry.closed + entry.open, 0),
    );
    expect(coverageOf(file, { from: '2026-12-12', to: '2026-12-13' }).days).toBe(0);
  });
});

let component: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (component !== undefined) void unmount(component);
  component = undefined;
  document.body.innerHTML = '';
});

function show(file: LeadTime, today = '2026-12-19'): HTMLElement {
  const target = document.createElement('div');
  document.body.append(target);
  component = mount(LeadTimeView, { target, props: { file, today } });
  flushSync();
  return target;
}

function button(target: HTMLElement, name: string): HTMLButtonElement {
  const found = [...target.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
  if (found === undefined) throw new Error(`no button ${name}`);
  return found;
}

function rowsOf(target: HTMLElement, table: string): string[][] {
  return [...target.querySelectorAll(`[data-testid="${table}"] tbody tr`)].map((row) =>
    [...row.children].map((cell) => cell.textContent.trim()),
  );
}

describe('the section', () => {
  it('says what it counts, when each chance has a number, and the days it covers', () => {
    const target = show(golden());
    expect(target.querySelector('[data-testid="early-legend"]')?.textContent).toBe(copy.legend);
    expect(target.textContent).toContain(copy.intro);
    expect(target.textContent).toContain(copy.whenA);
    expect(target.textContent).toContain(copy.whenBC);
    // Who's winning can hold days this tab does not; and A at each lead is just before a pass.
    expect(target.querySelector('[data-testid="early-board"]')?.textContent).toBe(copy.board);
    expect(target.querySelector('[data-testid="early-passes"]')?.textContent).toBe(copy.passes);
    const every = coverageOf(golden(), { from: null, to: null });
    expect(target.querySelector('[data-testid="early-covered"]')?.textContent).toContain(
      accountFormat.districtDays(every.closed, every.open),
    );
    expect(target.querySelector('[data-testid="early-covered"]')?.textContent).toContain(
      accountFormat.daysFrom(14, '2026-12-01', '2026-12-18'),
    );
    // A, B and C only, in this section.
    expect(target.textContent).not.toMatch(/\b(?:ours|theirs)\b/iu);
  });

  it('shows A and B at each lead on the same rows, and says where B has no number', () => {
    const target = show(golden());
    const want = GOLDEN.cases.find((c) => c.comparison === 'ab' && c.from === null);
    if (want === undefined) throw new Error('no case of A and B');
    const rows = rowsOf(target, 'early-closings');
    for (const lead of LEADS) {
      const held = want.leads[String(lead)];
      const mine = [...target.querySelectorAll(`[data-testid="early-closings-${String(lead)}"]`)];
      if (held === undefined || held.rows === 0) {
        expect(mine.length).toBe(1);
        expect(mine[0]?.textContent).toContain(copy.noNumber);
        continue;
      }
      expect(mine.length).toBe(2);
      const a = held.models.A;
      if (a === undefined) throw new Error('no A');
      expect(mine[0]?.textContent).toContain(accountFormat.share(a.median ?? 0));
      expect(mine[0]?.textContent).toContain(accountFormat.number(a.closed));
    }
    expect(rows.length).toBeGreaterThan(LEADS.length);
    // The Brier scores of the same rows, the lower is better.
    const brier = rowsOf(target, 'early-brier');
    expect(brier.length).toBe(LEADS.length);
    const at10 = want.leads['10'];
    const b10 = brier[3];
    if (at10?.models.A?.brier !== undefined && at10.models.A.brier !== null) {
      expect(b10?.[1]).toBe(accountFormat.score(at10.models.A.brier));
    }
    // First reached: each threshold, each chance's median hours ahead and the closings that never.
    const first = rowsOf(target, 'early-first');
    expect(first.length).toBe(THRESHOLDS.length * 2);
    const reach = want.first.models.B?.['50'];
    if (reach?.median_hours !== undefined && reach.median_hours !== null) {
      expect(first[5]?.join(' ')).toContain(accountFormat.hours(reach.median_hours));
    }
  });

  it('names each row’s chance A, B or C, in the comparison’s order, in every table', () => {
    const target = show(golden());
    const letters = (rows: Element[]): string[] =>
      rows.map((row) => row.querySelector('td')?.textContent.trim() ?? '');
    const letterOf = { A: adminCopy.winning.a, B: adminCopy.winning.b, C: adminCopy.winning.c };
    for (const name of ['ab', 'abc'] as const) {
      button(target, copy.comparisons[name]).click();
      flushSync();
      const want = MODELS[name].map((m) => letterOf[m]);
      const shown = GOLDEN.cases.find((c) => c.comparison === name && c.from === null);
      if (shown === undefined) throw new Error(`no case of ${name}`);
      let checked = 0;
      for (const lead of LEADS) {
        if ((shown.leads[String(lead)]?.rows ?? 0) === 0) continue;
        const rows = [...target.querySelectorAll(`[data-testid="early-closings-${String(lead)}"]`)];
        expect(letters(rows), `${name} ${String(lead)} h`).toEqual(want);
        checked += 1;
      }
      expect(checked).toBeGreaterThan(0);
      const brierHead = [...target.querySelectorAll('[data-testid="early-brier"] thead th')];
      expect(brierHead.slice(1, 1 + want.length).map((th) => th.textContent.trim())).toEqual(want);
      const first = [...target.querySelectorAll('[data-testid="early-first"] tbody tr')];
      expect(letters(first)).toEqual(THRESHOLDS.flatMap(() => want));
    }
  });

  it('counts the closings and open days of each lead’s Brier scores, A alone and A · B', () => {
    const target = show(golden());
    for (const name of ['a', 'ab'] as const) {
      button(target, copy.comparisons[name]).click();
      flushSync();
      const want = GOLDEN.cases.find((c) => c.comparison === name && c.from === null);
      if (want === undefined) throw new Error(`no case of ${name}`);
      const brier = rowsOf(target, 'early-brier');
      const after = 1 + MODELS[name].length;
      let checked = 0;
      LEADS.forEach((lead, i) => {
        const held = want.leads[String(lead)];
        const a = held?.models.A;
        if (held === undefined || held.rows === 0 || a === undefined) return;
        expect(brier[i]?.[after], `${name} ${String(lead)} h closings`).toBe(
          accountFormat.number(a.closed),
        );
        expect(brier[i]?.[after + 1], `${name} ${String(lead)} h open days`).toBe(
          accountFormat.number(a.open),
        );
        checked += 1;
      });
      expect(checked).toBeGreaterThan(1);
    }
  });

  it('switches the rows between A alone and the comparisons with C', () => {
    const target = show(golden());
    const pick = (name: Comparison): void => {
      button(target, copy.comparisons[name]).click();
      flushSync();
    };
    pick('a');
    expect(rowsOf(target, 'early-closings').length).toBe(LEADS.length);
    expect(target.querySelector('[data-testid="early-closings-31"]')?.textContent).not.toContain(
      copy.noNumber,
    );
    pick('abc');
    expect(target.querySelector('[data-testid="early-closings"] thead')?.textContent).toContain(
      copy.chance,
    );
    expect(rowsOf(target, 'early-first').length).toBe(THRESHOLDS.length * MODELS.abc.length);
    const abc = GOLDEN.cases.find((c) => c.comparison === 'abc' && c.from === null)?.first;
    if (abc?.from === undefined || abc.from === null || abc.to === null)
      throw new Error('no case of all three');
    expect(target.querySelector('[data-testid="early-first-covered"]')?.textContent).toBe(
      `${accountFormat.daysFrom(abc.days, abc.from, abc.to)} · ${accountFormat.closingsCount(abc.rows)}`,
    );
  });

  it('says so when the period holds no finished day', () => {
    const target = show(golden());
    button(target, adminCopy.winning.presets.custom).click();
    flushSync();
    const from = target.querySelector<HTMLInputElement>('[data-testid="early-from"]');
    const to = target.querySelector<HTMLInputElement>('[data-testid="early-to"]');
    if (from === null || to === null) throw new Error('no dates');
    from.value = '2026-12-12';
    from.dispatchEvent(new Event('input'));
    to.value = '2026-12-13';
    to.dispatchEvent(new Event('input'));
    flushSync();
    expect(target.querySelector('[data-testid="early-empty"]')?.textContent).toBe(copy.empty);
    expect(target.querySelector('[data-testid="early-closings"]')).toBeNull();
  });
});
