// Which board the Competitor tab opens on, and the lines that say what each board and each score
// counts (Competitor.svelte). The tab used to open on the board of every closing, where most
// closings had no winter weather any forecast could see; it now opens on the winter-weather board
// when that board has rows, with the board of every closing one click away. SYNTHETIC scoreboard:
// made-up rows scored by the pipeline's own scorer (e2e/fixtures/competitor-scoreboard.json).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Services } from '../../app/boot';
import { accountFormat, adminCopy } from '../../copy-account';
import { createDataFiles } from '../../data/files';
import Competitor from '../Competitor.svelte';
import { BOARDS, openingBoard, parseScoreboard, type Scoreboard } from '../competitor';
import { adminLiveFetch } from '../live-read';

vi.mock('../live-read', () => ({ adminLiveFetch: vi.fn() }));

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = JSON.parse(
  readFileSync(path.join(HERE, '../../../e2e/fixtures/competitor-scoreboard.json'), 'utf8'),
) as Record<string, unknown>;
const copy = adminCopy.competitor;
const APP = {
  data: {
    files: createDataFiles(['predictions/latest.json'], 'https://live.example.test/v1/'),
  },
} as unknown as Services;

let body: unknown = FIXTURE;
let component: ReturnType<typeof mount> | null = null;
let target: HTMLElement;

beforeEach(() => {
  body = FIXTURE;
  vi.mocked(adminLiveFetch).mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200 })),
  );
  target = document.createElement('div');
  document.body.append(target);
});

afterEach(() => {
  if (component !== null) void unmount(component);
  component = null;
  target.remove();
  vi.mocked(adminLiveFetch).mockReset();
});

/** The tab, once its scoreboard has been read. */
async function opened(): Promise<HTMLElement> {
  component = mount(Competitor, { target, props: { app: APP } });
  flushSync();
  await vi.waitFor(() => {
    expect(target.querySelector('[data-testid="competitor-counts"]')).not.toBeNull();
  });
  return target;
}

function text(root: HTMLElement, id: string): string | null {
  return root.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;
}

function buttons(root: HTMLElement): HTMLButtonElement[] {
  return [...root.querySelectorAll<HTMLButtonElement>('.segments button')];
}

function pressed(root: HTMLElement): string | null {
  return root.querySelector('.segments button[aria-pressed="true"]')?.textContent ?? null;
}

/** The headline's last tile: the board's share closed. */
function shareClosed(root: HTMLElement): string | null {
  return (
    root.querySelector('[data-testid="competitor-headline"] .tile:last-child .value')
      ?.textContent ?? null
  );
}

function scoreboard(raw: unknown): Scoreboard {
  const found = parseScoreboard(raw);
  if (found === null) throw new Error('the scoreboard does not read');
  return found;
}

function without(...names: string[]): Record<string, unknown> {
  const found = { ...FIXTURE };
  for (const name of names) found[name] = { rows: 0 };
  return found;
}

describe('the board the Competitor tab opens on', () => {
  it('is the winter-weather board when it has rows, the board of every closing a click away', async () => {
    const board = scoreboard(FIXTURE);
    const root = await opened();
    expect(buttons(root).map((b) => b.textContent)).toEqual([
      'Since launch, winter weather',
      'Since launch, every closing',
      'Past winters, the archive’s chance',
    ]);
    expect(pressed(root)).toBe(copy.live_winter);
    expect(text(root, 'competitor-counts')).toBe(copy.counts.live_winter);
    expect(shareClosed(root)).toBe(
      accountFormat.share(board.live_winter?.units.school_day?.closedShare ?? -1),
    );
    expect(text(root, 'competitor-archive-rule')).toBeNull();
    buttons(root)[1]?.click();
    flushSync();
    expect(pressed(root)).toBe(copy.live);
    expect(text(root, 'competitor-counts')).toBe(copy.counts.live);
    expect(shareClosed(root)).toBe(
      accountFormat.share(board.live?.units.school_day?.closedShare ?? -1),
    );
    expect(shareClosed(root)).not.toBe(
      accountFormat.share(board.live_winter?.units.school_day?.closedShare ?? -1),
    );
  });

  it('keeps the board picked across a refresh', async () => {
    const root = await opened();
    buttons(root)[1]?.click();
    flushSync();
    root.querySelector<HTMLButtonElement>('.refresh')?.click();
    flushSync();
    expect(text(root, 'competitor-counts')).toBeNull();
    await vi.waitFor(() => {
      expect(vi.mocked(adminLiveFetch)).toHaveBeenCalledTimes(2);
      expect(text(root, 'competitor-counts')).toBe(copy.counts.live);
    });
    expect(pressed(root)).toBe(copy.live);
  });

  it('falls back to the board of every closing when the winter board is empty or missing', async () => {
    body = without('live_winter');
    const root = await opened();
    expect(pressed(root)).toBe(copy.live);
    expect(text(root, 'competitor-counts')).toBe(copy.counts.live);
    const missing = { ...FIXTURE };
    delete missing.live_winter;
    expect(openingBoard(scoreboard(missing))).toBe('live');
  });

  it('opens on the past winters only when neither live board has rows, as before', async () => {
    body = without('live_winter', 'live');
    const root = await opened();
    expect(pressed(root)).toBe(copy.backtest);
    expect(text(root, 'competitor-counts')).toBe(copy.counts.backtest);
    expect(text(root, 'competitor-archive-rule')).toBe(copy.archiveRule);
    expect(openingBoard(scoreboard(without('live_winter', 'live', 'backtest')))).toBe('live');
  });
});

describe('what the tab says each board and score counts', () => {
  it('names each board by what it counts, the past winters as the archive’s chance', () => {
    expect(BOARDS).toEqual(['live_winter', 'live', 'backtest']);
    expect(copy.live).toBe('Since launch, every closing');
    // Every closing holds closings no weather forecast can see; the winter board does not.
    expect(copy.counts.live).toContain('no winter weather');
    // Not every school day: the planned days off are left out of both live boards (copy.intro).
    expect(copy.counts.live).toContain('on any school day the boards score,');
    // A closing listed for a reason other than winter weather counts neither way (truth.py).
    expect(copy.counts.live).toContain('counts neither way');
    expect(copy.counts.live_winter).toContain('winter alert or snow or ice');
    // The past winters score the archive's chance, not the chance served today, whose alert days
    // start from the class levels.
    expect(copy.counts.backtest).toContain('not the chance we serve today');
    expect(copy.archiveRule).toContain('starts from its class level and then follows the forecast');
    // Whole days are left out (calendar.likely_break), with any closing on them.
    expect(copy.intro).toContain('December 18 to January 3');
    expect(copy.intro).toContain('with any closing on them');
    expect(copy.intro).toContain('six one-day holidays');
  });

  it('defines the scores table’s rows as score.py counts them, under the table', async () => {
    const root = await opened();
    const table = root.querySelector('[data-testid="competitor-scores"]');
    const rule = root.querySelector('[data-testid="competitor-rows-rule"]');
    expect(rule?.textContent).toBe(copy.rowsRule);
    expect(table?.parentElement?.nextElementSibling).toBe(rule);
    // A call is a chance of 50% or more (score.THRESHOLD), each issue on its own: the evening
    // before at 03:00 UTC and the morning of at 11:00 UTC (pairs.ISSUE_UTC), an hour later on
    // Eastern clocks while they are on daylight time (from March and in launch week).
    for (const name of [copy.caught, copy.precision, copy.falseAlarms]) {
      expect(copy.rowsRule).toContain(`${name}: `);
    }
    // Once per issue, not twice: a day whose other issue was skipped is scored at one alone.
    expect(copy.rowsRule).toMatch(/^Each day is scored once per issue: /u);
    expect(copy.rowsRule).toContain('so a closing can count at both.');
    expect(copy.rowsRule).toContain('50% or more');
    expect(copy.rowsRule).toContain('10 PM ET (11 PM ET while clocks are on daylight time)');
    expect(copy.rowsRule).toContain('6 AM ET (7 AM ET on daylight time)');
    expect(copy.rowsRule).toContain('Brier score: the mean squared gap');
  });
});
