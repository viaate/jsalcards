// The Competitor tab's trial section (CompetitorTrial.svelte): A, B and C on the trial's rows, the
// rule's checklist and the switch, read from a SYNTHETIC scoreboard made by the pipeline's own
// trial scorer on made-up rows (no real district, day or outcome).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';

import { adminCopy } from '../../copy-account';
import CompetitorTrial from '../CompetitorTrial.svelte';
import {
  TRIAL_MEASURES,
  better,
  parseScoreboard,
  stormOf,
  trialOf,
  type Trial,
} from '../competitor';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TRIAL: unknown = JSON.parse(
  readFileSync(path.join(HERE, 'fixtures/competitor-trial.json'), 'utf8'),
);
const OLDER: unknown = JSON.parse(
  readFileSync(path.join(HERE, '../../../e2e/fixtures/competitor-scoreboard.json'), 'utf8'),
);
const copy = adminCopy.competitor.trial;

let component: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (component !== undefined) void unmount(component);
  component = undefined;
  document.body.innerHTML = '';
});

function show(trial: Trial): HTMLElement {
  const target = document.createElement('div');
  document.body.append(target);
  component = mount(CompetitorTrial, { target, props: { trial } });
  flushSync();
  return target;
}

function trialOfFixture(): Trial {
  const found = parseScoreboard(TRIAL)?.trial;
  if (found === null || found === undefined) throw new Error('the fixture has no trial key');
  return found;
}

describe('the trial on the scoreboard', () => {
  it('reads the trial key: the 8 measures, the gain, Missouri, the last 6 and the rule', () => {
    const trial = trialOfFixture();
    expect(trial.served).toBe('C');
    expect(trial.checkedThrough).toBe('2027-03-19');
    expect(trial.rows).toBe(1840);
    expect(trial.closedDistrictDays).toBe(472);
    expect(trial.closingStorms.length).toBeGreaterThanOrEqual(8);
    expect(trial.moClosingStorms).toBe(2);
    expect(Object.keys(trial.a?.values ?? {})).toEqual([...TRIAL_MEASURES]);
    expect(trial.c?.values.brier).toBeLessThan(trial.a?.values.brier ?? 0);
    expect(Object.values(trial.verdicts)).toEqual(Array(8).fill('pass'));
    expect(trial.gain?.storms?.[0]).toBeGreaterThan(0);
    expect(trial.gain?.days?.[0]).toBeGreaterThan(0);
    expect(trial.missouri?.closingStorms).toBe(2);
    expect(trial.last6?.storms).toHaveLength(6);
    expect(trial.rule.map((line) => line.name)).toEqual([
      'closing_storms',
      'closed_district_days',
      'mo_closing_storms',
      'measures',
      'gain_storms',
      'gain_days',
      'missouri',
      'last6',
    ]);
    expect(trial.rule.every((line) => line.met)).toBe(true);
    expect(trial.rule[0]?.need).toBe(8);
    expect(trial.board?.b.values.brier).toBeGreaterThan(0);
    expect(trial.history.map((entry) => entry.action)).toEqual(['switch']);
    expect(trial.killSwitch).toBe('auto');
    expect(trial.failed).toBe(false);
  });

  it('leaves an older scoreboard without the trial as it was', () => {
    const board = parseScoreboard(OLDER);
    expect(board?.trial).toBeNull();
    expect(board?.live?.units.school_day?.rows).toBeGreaterThan(0);
    expect(trialOf(null)).toBeNull();
  });

  it('reads a trial that failed or scored nothing yet', () => {
    const failed = trialOf({ error: 'trial.json has sha256 0, not the pinned 5' });
    expect(failed?.failed).toBe(true);
    expect(failed?.a).toBeNull();
    expect(failed?.rule).toEqual([]);
    expect(failed?.served).toBeNull();
    const early = trialOf({
      checked_through: null,
      rule: [{ name: 'closing_storms', met: false, value: 0, need: 8 }, { name: 'other' }, 3],
      history: [{ at: 'x' }, { at: '2026-12-11T13:00:00Z', action: 'rule changed: served A' }],
      verdicts: { brier: 'maybe' },
      served: 'B',
      kill_switch: 'on',
    });
    expect(early?.rule).toHaveLength(1);
    expect(early?.history).toEqual([
      { at: '2026-12-11T13:00:00Z', action: 'rule changed: served A', through: null },
    ]);
    expect(early?.verdicts).toEqual({});
    expect(early?.served).toBeNull();
    expect(early?.killSwitch).toBeNull();
    expect(stormOf('northeast:2026-12-14')).toEqual({ region: 'northeast', first: '2026-12-14' });
    expect(stormOf('northeast')).toBeNull();
    expect(stormOf('x:soon')).toBeNull();
    expect(stormOf(4)).toBeNull();
    expect(better('brier', 0.1, 0.2)).toBe(true);
    expect(better('auc', 0.1, 0.2)).toBe(false);
    expect(better('auc', null, 0.2)).toBe(false);
  });
});

describe('the trial section', () => {
  it('labels A, B and C only, with the legend', () => {
    const target = show(trialOfFixture());
    const text = target.textContent;
    const legend = target.querySelector('[data-testid="competitor-trial-legend"]');
    expect(legend?.textContent).toBe(
      'A: the public chance. B: the competitor’s formula. C: the trial.',
    );
    // In the section's own flow: index.html pins anything of class "legend" to the map's corner.
    expect(legend?.classList.contains('legend')).toBe(false);
    expect(text).not.toMatch(/\bOurs\b|\bCompetitor\b/u);
    const heads = [...target.querySelectorAll('[data-testid="competitor-trial-board"] th')];
    expect(heads.slice(1, 4).map((th) => th.textContent)).toEqual(['A', 'B', 'C']);
    const measures = target.querySelectorAll('[data-testid="competitor-trial-measures"] tbody tr');
    expect(measures).toHaveLength(8 + 3);
    expect(target.querySelector('[data-testid="competitor-trial-stage"]')?.textContent).toBe(
      copy.ruleMet,
    );
    const rule = target.querySelectorAll('[data-testid="competitor-trial-rule"] tbody tr');
    expect(rule).toHaveLength(8);
    expect(text).toContain(copy.actions.switch);
    expect(text).toContain(copy.killAuto);
  });

  it('says nothing is scored yet, and what failed, without a table', () => {
    const empty = trialOf({ checked_through: null, served: 'A', history: [], kill_switch: 'off' });
    if (empty === null) throw new Error('unread');
    const target = show(empty);
    expect(target.textContent).toContain(copy.notChecked);
    expect(target.textContent).toContain(copy.noHistory);
    expect(target.textContent).toContain(copy.killOff);
    expect(target.querySelector('[data-testid="competitor-trial-measures"]')).toBeNull();
    expect(target.querySelector('[data-testid="competitor-trial-stage"]')).toBeNull();
  });

  it('says what failed and what was held or given up', () => {
    const failed = trialOf({
      error: 'x',
      hold: 'a C file did not read this run',
      gave_up: ['2026-12-11'],
    });
    if (failed === null) throw new Error('unread');
    const again = show(failed);
    expect(again.textContent).toContain(copy.failed);
    expect(again.textContent).toContain(copy.held);
    expect(again.textContent).toContain(copy.gaveUp);
  });
});
