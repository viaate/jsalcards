// The fair board at the top of the Competitor tab (FairBoard.svelte): the scoreboard's `fair` key
// read and checked, its words, and the tab with an older scoreboard that has none. SYNTHETIC: the
// key the pipeline's own code makes from made-up districts (tests/competitor/test_fair.py).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Services } from '../../app/boot';
import { accountFormat, adminCopy } from '../../copy-account';
import { createDataFiles } from '../../data/files';
import Competitor from '../Competitor.svelte';
import { parseScoreboard } from '../competitor';
import { FAIR_CHOICES, fairOf, fairVerdict, type Fair } from '../fair';
import { adminLiveFetch } from '../live-read';
import { oldNames, wordsIn } from './names';

vi.mock('../live-read', () => ({ adminLiveFetch: vi.fn() }));

const HERE = path.dirname(fileURLToPath(import.meta.url));
type Raw = Record<string, unknown>;
const read = (file: string): Raw => JSON.parse(readFileSync(path.join(HERE, file), 'utf8')) as Raw;
const KEY = read('fixtures/fair-golden.json');
const BOARD = read('../../../e2e/fixtures/competitor-scoreboard.json');
const copy = adminCopy.competitor.fair;
const APP = {
  data: { files: createDataFiles(['predictions/latest.json'], 'https://live.example.test/v1/') },
} as unknown as Services;

let component: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (component !== null) void unmount(component);
  component = null;
  document.body.innerHTML = '';
  vi.mocked(adminLiveFetch).mockReset();
});

function fair(raw: unknown): Fair {
  const found = fairOf(raw);
  if (found === null) throw new Error('the fair key does not read');
  return found;
}

async function opened(body: Raw): Promise<HTMLElement> {
  vi.mocked(adminLiveFetch).mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));
  const target = document.createElement('div');
  document.body.append(target);
  component = mount(Competitor, { target, props: { app: APP } });
  flushSync();
  await vi.waitFor(() => {
    expect(target.querySelector('[data-testid="competitor-counts"]')).not.toBeNull();
  });
  return target;
}

function cells(root: HTMLElement, id: string): string[][] {
  return [...root.querySelectorAll(`[data-testid="${id}"] tbody tr`)].map((row) =>
    [...row.children].map((cell) => cell.textContent.trim()),
  );
}

describe('the fair key', () => {
  it('reads as the pipeline writes it', () => {
    const found = fair(KEY);
    expect([found.since, found.through, found.changed]).toEqual([
      '2026-12-14',
      '2026-12-17',
      '2026-12-22',
    ]);
    expect(Object.keys(found.sets.trial)).toEqual([...FAIR_CHOICES]);
    expect(Object.keys(found.sets.trial.fair?.sides ?? {})).toEqual(['A', 'B', 'C']);
    expect(Object.keys(found.sets.winter.fair?.sides ?? {})).toEqual(['A', 'B']);
    expect(found.sets.trial.fair?.gaps.map((gap) => `${gap.of}${gap.less}`)).toEqual([
      'AB',
      'AC',
      'BC',
    ]);
    expect(found.daysSinceChange).toEqual({ trial: 0, winter: 0 });
    expect(found.leftOut.trial.dark).toBeGreaterThan(0);
    expect(fair({ ...KEY, left_out: undefined }).leftOut.winter).toEqual({ dark: 0, part: 0 });
    // The present choice's rows: nearly every one closed.
    expect(found.sets.trial.board?.closedShare).toBeGreaterThan(0.6);
    expect(found.sets.trial.fair?.closedShare).toBeLessThan(0.5);
  });

  it('is null on an older scoreboard, with no rows, or when it does not read', () => {
    expect(parseScoreboard(BOARD)?.fair).toBeNull();
    expect(parseScoreboard({ ...BOARD, fair: KEY })?.fair).not.toBeNull();
    // The rest of the scoreboard reads the same with it.
    expect({ ...parseScoreboard({ ...BOARD, fair: KEY }), fair: null }).toEqual(
      parseScoreboard(BOARD),
    );
    const none = { rows: 0 };
    for (const raw of [
      null,
      [],
      {},
      { ...KEY, sets: {} },
      { ...KEY, since: null },
      { ...KEY, sets: { trial: { fair: none }, winter: { fair: none } } },
      { ...KEY, sets: { trial: { fair: { rows: 3, closed_share: 0.1, models: { A: {} } } } } },
    ]) {
      expect(fairOf(raw)).toBeNull();
    }
  });

  it('names a side only where the pipeline does, and says why it does not', () => {
    const found = fair(KEY);
    const scores = found.sets.trial.fair;
    const gap = scores?.gaps[0];
    if (scores === undefined || gap === undefined) throw new Error('no gap');
    expect(fairVerdict({ ...gap, ahead: null }, scores, found)).toBe('few');
    const enough = { ...scores, closingStorms: found.minStorms };
    expect(fairVerdict({ ...gap, ahead: null }, enough, found)).toBe('unclear');
    expect(fairVerdict({ ...gap, ahead: 'B' }, enough, found)).toBe('B');
  });
});

describe('the fair board on the Competitor tab', () => {
  it('says which board to trust, why they differ, what it rests on and how each picks its days', async () => {
    const root = await opened({ ...BOARD, fair: KEY });
    const section = root.querySelector<HTMLElement>('[data-testid="competitor-fair"]');
    if (section === null) throw new Error('no fair board');
    const text = section.textContent;
    for (const words of [copy.title, copy.trust, copy.why, copy.limits, copy.rule]) {
      expect(text).toContain(words);
    }
    const found = fair(KEY);
    const scores = found.sets.trial.fair;
    expect(
      section.querySelector('[data-testid="competitor-fair-trial-storms"]')?.textContent.trim(),
    ).toBe(accountFormat.fairStorms(scores?.closedStorms ?? -1, scores?.closingStorms ?? -1, 3, 8));
    const gaps = cells(section, 'competitor-fair-trial-gaps');
    expect(gaps.map((row) => row.slice(0, 2))).toEqual([
      ['Snowlight · Competitor', copy.few],
      ['Snowlight · Snowlight test', copy.few],
      ['Competitor · Snowlight test', copy.few],
    ]);
    const choices = cells(section, 'competitor-fair-trial-choices');
    expect(choices.map((row) => row[0])).toEqual(FAIR_CHOICES.map((name) => copy.choices[name]));
    expect(choices[0]?.slice(3)).toEqual(
      (['A', 'B', 'C'] as const).map((name) =>
        accountFormat.score(scores?.sides[name]?.brier ?? -1),
      ),
    );
    const lines = cells(section, 'competitor-fair-winter-scores');
    expect(lines).toHaveLength(6);
    expect(lines[0]).toHaveLength(3); // the test version has no chances since launch
    // The whole tab, its fair board and its boards, says the three names and no letter.
    expect(oldNames(wordsIn(root))).toEqual([]);
    expect(
      section.querySelector('[data-testid="competitor-fair-trial-changed"]')?.textContent,
    ).toContain('None of the 4 days here is from after that');
    const left = section.querySelector('[data-testid="competitor-fair-trial-left"]')?.textContent;
    expect(left).toContain(accountFormat.fairLeftOut(found.leftOut.trial.dark, 0));
    // Above the boards it is read against, which stand as they were.
    const headline = root.querySelector('[data-testid="competitor-headline"]');
    if (headline === null) throw new Error('no board');
    expect(section.compareDocumentPosition(headline)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('says nothing of rows left out where there are none', async () => {
    const root = await opened({ ...BOARD, fair: { ...KEY, left_out: {} } });
    expect(root.querySelector('[data-testid="competitor-fair-trial-storms"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="competitor-fair-trial-left"]')).toBeNull();
  });

  it('is left out with a scoreboard that has none', async () => {
    const root = await opened(BOARD);
    expect(root.querySelector('[data-testid="competitor-fair"]')).toBeNull();
    expect(root.querySelector('[data-testid="competitor-headline"]')).not.toBeNull();
  });
});

describe('the fair board’s words', () => {
  it('count storms and days', () => {
    expect(accountFormat.fairStorms(4, 2, 3, 8)).toBe(
      'Rests on 4 storms with a closing. 2 of them had 3 or more closings among these districts, each district counted once a day. No side is called better before 8 storms like that.',
    );
    expect(accountFormat.fairStorms(1, 0, 3, 8)).toContain('Rests on 1 storm with a closing.');
    expect(accountFormat.fairLeftOut(61, 3)).toBe(
      '64 more rows are left out, as what the district did is not known: its line was taken down before 9:30 (61) or covered only some of its schools (3).',
    );
    expect(accountFormat.fairLeftOut(1, 0)).toContain('1 more row is left out');
    expect(accountFormat.fairChanged('2026-12-22', 1, 6)).toContain('1 of the 6 days here is ');
    expect(accountFormat.fairChanged('2026-12-22', 2, 6)).toContain('2 of the 6 days here are ');
    expect(accountFormat.rightOf(1_069, 2_107)).toBe('1,069 of 2,107');
  });
});
