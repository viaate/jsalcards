// The Competitor tab's section on the test version (CompetitorTrial.svelte): Snowlight, the
// competitor and the test version on the trial's rows, whether it is on the public site, the
// rule's checklist and the switch, read from a SYNTHETIC scoreboard made by the pipeline's own
// trial scorer on made-up rows (no real district, day or outcome).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';

import { accountFormat, adminCopy } from '../../copy-account';
import CompetitorTrial from '../CompetitorTrial.svelte';
import {
  STEPPED,
  TRIAL_MEASURES,
  better,
  lastChange,
  newestShowed,
  parseScoreboard,
  parityOf,
  stormOf,
  testOn,
  trialOf,
  type Trial,
} from '../competitor';
import { oldNames, wordsIn } from './names';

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

/** The section's first tile as read: "Off: The test version on the public site". */
function tile(target: HTMLElement): string {
  const found = target.querySelector('.tiles .tile');
  expect(found?.getAttribute('data-testid')).toBe('competitor-trial-switch');
  return [...(found?.querySelectorAll('span') ?? [])].map((span) => span.textContent).join(': ');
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

  it('says the rule is met and the fair board does not agree yet, and what it needs', () => {
    const trial = trialOfFixture();
    // A scoreboard from before the second key shows none of it.
    expect([trial.fairKey, trial.heldBack]).toEqual([null, null]);
    const older = show(trial);
    expect(older.textContent).not.toContain(copy.key.title);
    expect(older.querySelector('[data-testid="competitor-trial-held-back"]')).toBeNull();
    const raw = (TRIAL as { trial: Record<string, unknown> }).trial;
    const read = (extra: Record<string, unknown>): Trial => {
      const found = trialOf({ ...raw, served: 'A', serving: 'A', ...extra });
      if (found === null) throw new Error('unread');
      return found;
    };
    const rows = (target: HTMLElement): string[][] =>
      [...target.querySelectorAll('[data-testid="competitor-trial-key"] tbody tr')].map((row) =>
        [...row.querySelectorAll('th, td')].map((cell) => cell.textContent.trim()),
      );
    const words = (target: HTMLElement): string =>
      (target.querySelector('[data-testid="competitor-trial-held-back"]')?.textContent ?? '')
        .replaceAll(/\s+/gu, ' ')
        .trim();
    const key = { storms: 3, need_storms: 5, gain: 0.02, low: -0.0104, agrees: false };
    const held = read({ fair_key: key, held_back: '2027-02-08' });
    expect(held.fairKey).toEqual({ storms: 3, needStorms: 5, low: -0.0104, agrees: false });
    const target = show(held);
    expect(words(target)).toBe(
      'The rule is met, the fair board does not agree yet. Nothing switches. Held back since: ' +
        accountFormat.scoredDay('2027-02-08'),
    );
    expect(rows(target)).toEqual([
      [copy.key.storms, '3', '5', copy.notMet],
      [copy.key.gain, accountFormat.signedScore(-0.0104), '', copy.notMet],
    ]);
    // A decision that stands while the rule no longer holds says so, never that it is met.
    const line = { met: false, name: 'closing_storms', need: 8, value: 7 };
    const now = words(show(read({ fair_key: key, held_back: '2027-02-08', rule: [line] })));
    expect(now).toContain('The rule was met and is not now');
    // Nothing counted, both met, and a fair board that failed.
    const none = { ...key, storms: 0, gain: null, low: null };
    expect(rows(show(read({ fair_key: none })))).toEqual([
      [copy.key.storms, '0', '5', copy.nothingYet],
      [copy.key.gain, '', '', copy.nothingYet],
    ]);
    const agrees = read({ fair_key: { ...key, storms: 5, low: 0.004, agrees: true } });
    expect(rows(show(agrees)).map((row) => row[3])).toEqual([copy.met, copy.met]);
    const failed = show(read({ fair_key: null, held_back: '2027-02-08' }));
    expect(failed.textContent).toContain(copy.key.unscored);
    expect(words(failed)).toContain('the fair board does not agree yet');
    // A key that does not read is no key.
    expect(read({ fair_key: { storms: 'x' } }).fairKey).toBeNull();
    // A switch held back that ended is in the list of switches, in words.
    const entry = { at: '2027-03-16T12:00:00Z', action: 'dropped', through: '2027-03-15' };
    expect(show(read({ history: [entry] })).textContent).toContain(copy.actions.dropped);
  });

  it('reads what the newest issue served, why, and the parity block (stage 2)', () => {
    const trial = trialOfFixture();
    expect(trial.serving).toBe('A');
    expect(trial.servingWhy).toBe('parity: only 3 compared issues');
    expect(trial.parity?.verdicts.map((line) => line.verdict)).toEqual([
      'compared',
      'compared',
      'explained',
      'compared',
      'none',
    ]);
    expect(trial.parity?.counts).toEqual({ compared: 3, explained: 1, none: 1 });
    expect(trial.parity?.causes).toEqual([['directory', 1]]);
    expect(trial.parity?.faults).toEqual([]);
    const fault = parityOf({
      verdicts: [
        { day: '2027-03-19', issue: 'evening', verdict: 'fault', faults: 2 },
        { day: '2027-03-18', issue: 'morning', verdict: 'other' },
        { day: 3 },
      ],
      counts: { fault: 1, other: 4 },
      faults: [
        {
          day: '2027-03-19',
          issue: 'evening',
          rows: [
            [1, 40, 52, 51],
            [2, 30, 31, 30],
          ],
        },
      ],
    });
    expect(fault?.verdicts).toEqual([
      { day: '2027-03-19', issue: 'evening', verdict: 'fault', faults: 2 },
    ]);
    expect(fault?.counts).toEqual({ fault: 1 });
    expect(fault?.faults).toEqual([{ day: '2027-03-19', issue: 'evening', rows: 2 }]);
  });

  it('reads a stage-1 scoreboard without parity or serving as it was', () => {
    const raw = structuredClone(TRIAL) as { trial: Record<string, unknown> };
    delete raw.trial.parity;
    delete raw.trial.serving;
    delete raw.trial.serving_why;
    const trial = parseScoreboard(raw)?.trial;
    expect(trial?.parity).toBeNull();
    expect(trial?.serving).toBeNull();
    expect(trial?.servingWhy).toBeNull();
    expect(trial?.served).toBe('C');
    expect(trial?.rule).toHaveLength(8);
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
  it('says Snowlight, Competitor and the test version’s name only, with the legend', () => {
    const target = show(trialOfFixture());
    const text = target.textContent;
    const legend = target.querySelector('[data-testid="competitor-trial-legend"]');
    expect(legend?.textContent).toBe(
      'Snowlight: the site’s usual chance. Competitor: the competitor’s formula. Snowlight test: the test version of our chance.',
    );
    // In the section's own flow: index.html pins anything of class "legend" to the map's corner.
    expect(legend?.classList.contains('legend')).toBe(false);
    expect(oldNames(wordsIn(target))).toEqual([]);
    const heads = [...target.querySelectorAll('[data-testid="competitor-trial-board"] th')];
    expect(heads.slice(1, 4).map((th) => th.textContent)).toEqual([
      'Snowlight',
      'Competitor',
      'Snowlight test',
    ]);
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

  it('can’t tell where the switch is on and the newest issue showed the usual chance, and why', () => {
    const target = show(trialOfFixture());
    expect(tile(target)).toBe('Can’t tell: The test version on the public site');
    expect(target.querySelector('[data-testid="competitor-trial-unsure"]')?.textContent).toBe(
      'The switch is on. The newest issue showed the site’s usual chance only.',
    );
    expect(target.querySelector('[data-testid="competitor-trial-why"]')?.textContent.trim()).toBe(
      'Why the newest issue showed the site’s usual chance only: Only 3 compared issues',
    );
    const rows = target.querySelectorAll('[data-testid="competitor-trial-parity"] tbody tr');
    expect(rows).toHaveLength(5);
    expect(rows[0]?.textContent).toContain(copy.parity.verdicts.compared);
    expect(
      target.querySelector('[data-testid="competitor-trial-parity-counts"]')?.textContent.trim(),
    ).toBe('Compared 3 · Explained 1 · No record 1');
    // An issue's code and an explained issue's cause, in words.
    expect(rows[0]?.children[1]?.textContent).toBe('Morning of');
    expect(rows[1]?.children[1]?.textContent).toBe('Evening before');
    expect(target.textContent).toContain(`${copy.parity.causes}: ${copy.parity.because.other} 1`);
    expect(target.textContent).toContain(copy.parity.intro);
    expect(target.textContent).not.toMatch(/until the pass path ships/u);
  });

  it('shows no parity table on a stage-1 scoreboard, and says when no record came yet', () => {
    const older = trialOf({ served: 'A', history: [] });
    if (older === null) throw new Error('unread');
    const target = show(older);
    expect(target.querySelector('[data-testid="competitor-trial-parity"]')).toBeNull();
    expect(tile(target)).toBe('Can’t tell: The test version on the public site');
    const empty = trialOf({ served: 'A', serving: 'A', parity: { verdicts: [] } });
    if (empty === null) throw new Error('unread');
    if (component !== undefined) void unmount(component);
    component = undefined;
    const again = show(empty);
    expect(again.textContent).toContain(copy.parity.none);
    expect(again.querySelector('[data-testid="competitor-trial-parity"]')).toBeNull();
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

  it('says only that a run held, never that no storm day is finished, once it has checked one', () => {
    // A C file that did not read on a weekday after final ones: the job writes the day it is
    // checked through and no numbers (trial_switch.evaluate holds), whatever days came before.
    const key = {
      checked_through: '2027-01-20',
      hold: 'a C file did not read this run',
      served: 'A',
      serving: 'A',
      kill_switch: 'auto',
      history: [],
      gave_up: [],
    };
    /** The section drawn alone on `raw`. */
    const alone = (raw: Record<string, unknown>): HTMLElement => {
      if (component !== undefined) void unmount(component);
      component = undefined;
      document.body.innerHTML = '';
      const found = trialOf(raw);
      if (found === null) throw new Error('unread');
      return show(found);
    };
    const target = alone(key);
    expect(target.textContent).toContain('Held this run: a file of the test version did not read.');
    expect(target.textContent).not.toContain('No finished storm day yet.');
    expect(target.textContent).not.toContain(copy.notChecked);
    // Held before any day is checked: not checked yet, as it is.
    expect(alone({ ...key, checked_through: null }).textContent).toContain(copy.notChecked);
    // Not held, checked, no row scored: no finished storm day yet, as it is.
    expect(alone({ ...key, hold: null }).textContent).toContain('No finished storm day yet.');
  });
});

describe('the trial section after a switch', () => {
  /**
   * The words while the switch is on. The job's own score_trial, run once a day over the rule's
   * reference season (tests/competitor/trial_scenarios.py, seed 1, q 0.8, served in one state),
   * switched checked through Feb 3, 2027, then had a line at "Not met" on 15 of its 65 runs
   * serving it, the first checked through Feb 22 (it was not ahead on calls at 50% that closed):
   * the lines are worked out again on every run, each row on what its file showed, and only the
   * revert, on a new checked-through day, or a fresh start turns the switch off.
   */
  const RULE_MET =
    'The rule was met when the switch went on. The switch goes off on a new checked-through day where the test version’s score over the newest 6 closing storms is worse than the score of the site’s usual chance, on the rule’s rows or on the fair board’s. It also goes off when the rule, the test version or the winter changes.';
  const base = (TRIAL as { trial: Record<string, unknown> }).trial;
  const read = (more: Record<string, unknown>): Trial => {
    const found = trialOf({ ...base, ...more });
    if (found === null) throw new Error('unread');
    return found;
  };

  it('says the rule was met at the switch, while a line of it is not met now', () => {
    const lines = (base.rule as Record<string, unknown>[]).map((line) =>
      line.name === 'measures'
        ? { ...line, met: false, value: { beats: 7, blocks: ['prec50'] } }
        : line,
    );
    const target = show(read({ rule: lines, checked_through: '2027-02-22' }));
    const states = [
      ...target.querySelectorAll('[data-testid="competitor-trial-rule"] tbody tr td:last-child'),
    ].map((cell) => cell.textContent.trim());
    expect(states).toEqual(['Met', 'Met', 'Met', 'Not met', 'Met', 'Met', 'Met', 'Met']);
    const stage = target.querySelector('[data-testid="competitor-trial-stage"]');
    expect(stage?.textContent).toBe(RULE_MET);
    // Never that the rule is met now, under a line that is not.
    expect(target.textContent).not.toMatch(/The rule is met/u);
  });

  it('says the same with every line met, and nothing of it once the switch is off', () => {
    expect(
      show(read({})).querySelector('[data-testid="competitor-trial-stage"]')?.textContent,
    ).toBe(RULE_MET);
    if (component !== undefined) void unmount(component);
    component = undefined;
    const reverted = show(
      read({
        served: 'A',
        reverted: true,
        history: [
          ...(base.history as unknown[]),
          { at: '2027-03-03T13:00:00Z', action: 'revert', through: '2027-03-02' },
        ],
      }),
    );
    expect(reverted.querySelector('[data-testid="competitor-trial-stage"]')).toBeNull();
  });

  it('writes each switch with a space either side of each dot', () => {
    const target = show(
      read({
        served: 'A',
        history: [
          ...(base.history as unknown[]),
          { at: '2027-03-03T13:00:00Z', action: 'revert', through: '2027-03-02' },
          { at: '2027-07-06T13:00:00Z', action: 'new winter: served A' },
        ],
      }),
    );
    const items = [...target.querySelectorAll('.history li')].map((li) => li.textContent);
    expect(items).toEqual([
      `${accountFormat.when('2027-07-06T13:00:00Z')} · Started fresh, with the switch off`,
      `${accountFormat.when('2027-03-03T13:00:00Z')} · The switch went off again · Checked through Tue, Mar 2, 2027`,
      `${accountFormat.when('2027-02-04T13:00:00Z')} · The switch went on · Checked through Wed, Feb 3, 2027`,
    ]);
    for (const item of items) expect(item).not.toMatch(/\S·|·\S/u);
  });
});

describe('whether the test version is on the public site', () => {
  const read = (more: Record<string, unknown>): Trial => {
    const found = trialOf({ history: [], kill_switch: 'auto', ...more });
    if (found === null) throw new Error('unread');
    return found;
  };
  const OFF = { serving: 'A', serving_why: 'switch.json says A' };
  const ON = { serving: 'C', serving_why: null };
  /** As the job writes it with no record of any issue (trial_board.py serving_of). */
  const NO_RECORD = { serving: 'A', serving_why: null };

  it('says on or off only where the switch file and the newest issue agree', () => {
    for (const [served, issue, showed, site] of [
      ['A', OFF, 'usual', 'off'],
      ['C', ON, 'test', 'on'],
      ['C', { serving: 'A', serving_why: 'kill switch off' }, 'usual', 'unknown'],
      ['A', ON, 'test', 'unknown'],
      // One of them missing: no record of the newest issue, an older scoreboard, no switch file.
      ['A', NO_RECORD, null, 'unknown'],
      ['C', NO_RECORD, null, 'unknown'],
      ['A', {}, null, 'unknown'],
      ['C', {}, null, 'unknown'],
      [undefined, OFF, 'usual', 'unknown'],
      [undefined, ON, 'test', 'unknown'],
      [undefined, {}, null, 'unknown'],
    ] as const) {
      const unread = served === undefined ? { switch_error: 'switch.json does not read' } : {};
      const trial = read({ served, ...issue, ...unread });
      const name = JSON.stringify([served, issue]);
      expect(newestShowed(trial), name).toBe(showed);
      expect(testOn(trial), name).toBe(site);
      const target = show(trial);
      expect(tile(target), name).toBe(
        `${copy.site[site]}: ${site === 'on' ? copy.site.labelOn : copy.site.label}`,
      );
      expect(target.querySelector('[data-testid="competitor-trial-unsure"]') === null, name).toBe(
        site !== 'unknown',
      );
      if (component !== undefined) void unmount(component);
      component = undefined;
      document.body.innerHTML = '';
    }
  });

  it('reads no newest issue where its verdict is no record, whatever an older one showed', () => {
    const verdicts = [
      { day: '2027-03-19', issue: 'morning', verdict: 'none', faults: 0 },
      { day: '2027-03-19', issue: 'evening', verdict: 'compared', faults: 0 },
    ];
    const trial = read({ served: 'C', ...ON, parity: { verdicts } });
    expect(newestShowed(trial)).toBeNull();
    expect(testOn(trial)).toBe('unknown');
    expect(testOn(read({ served: 'C', ...ON, parity: { verdicts: verdicts.slice(1) } }))).toBe(
      'on',
    );
  });

  it('says what each of them says where it can’t tell', () => {
    const said = (more: Record<string, unknown>): string => {
      if (component !== undefined) void unmount(component);
      component = undefined;
      document.body.innerHTML = '';
      const target = show(read(more));
      return ['unsure', 'why']
        .map(
          (name) =>
            target.querySelector(`[data-testid="competitor-trial-${name}"]`)?.textContent.trim() ??
            '',
        )
        .join(' | ');
    };
    const why = 'Why the newest issue showed the site’s usual chance only: ';
    expect(said({ served: 'C', serving: 'A', serving_why: 'no in-season fit' })).toBe(
      `The switch is on. The newest issue showed the site’s usual chance only. | ${why}No fit from this winter yet`,
    );
    expect(said({ served: 'A', ...ON })).toBe(
      'The switch is off. The newest issue showed the test version. | ',
    );
    expect(said({ served: 'A', ...NO_RECORD })).toBe(
      'The switch is off. There is no record of what the newest issue showed. | ',
    );
    // The run wrote nothing of the newest issue: not that there is no record of it.
    expect(said({ switch_error: 'switch.json does not read: left as it is' })).toBe(
      'The switch file does not read right now. This run did not say what the newest issue showed. | ',
    );
    expect(said({ served: 'C' })).toBe(
      'The switch is on. This run did not say what the newest issue showed. | ',
    );
    // They agree: nothing to explain but why the newest issue showed the usual chance.
    expect(said({ served: 'A', ...OFF })).toBe(` | ${why}The switch was off`);
    expect(said({ served: 'C', ...ON })).toBe(' | ');
  });

  it('reads the newest issue by its file where that showed it and no record says so', () => {
    // The newest file carried the test step with no record of it (or one that says it did not):
    // `serving` is an older issue's, so neither "Off" nor "the usual chance only" is true.
    const day = '2027-03-19';
    const older = { day, issue: 'evening', verdict: 'compared', faults: 0 };
    const newest = { day, issue: 'morning', verdict: 'fault', faults: 1 };
    const fault = (why: string, issue = 'morning'): Trial =>
      read({
        served: 'A',
        ...OFF,
        parity: { verdicts: [newest, older], faults: [{ day, issue, rows: [{ why }] }] },
      });
    for (const why of STEPPED) {
      expect(newestShowed(fault(why)), why).toBe('test');
      expect(testOn(fault(why)), why).toBe('unknown');
    }
    const target = show(fault('a served file with no record'));
    expect(tile(target)).toBe('Can’t tell: The test version on the public site');
    expect(target.querySelector('[data-testid="competitor-trial-unsure"]')?.textContent).toBe(
      'The switch is off. The newest issue showed the test version.',
    );
    expect(target.querySelector('[data-testid="competitor-trial-why"]')).toBeNull();
    // Another fault, or an older issue's, leaves what the newest record says.
    expect(testOn(fault('the record is of 2027-03-18'))).toBe('off');
    expect(testOn(fault('a served file with no record', 'evening'))).toBe('off');
    // The two lines are the job's own, word for word.
    const job = readFileSync(
      path.join(HERE, '../../../../pipeline/snowlight/competitor/trial_issue.py'),
      'utf8',
    );
    for (const why of STEPPED) expect(job).toContain(`"${why}"`);
  });

  it('can’t tell once the kill switch is off after an issue that showed it', () => {
    const target = show(read({ served: 'C', ...ON, kill_switch: 'off' }));
    expect(tile(target)).toBe('Can’t tell: The test version on the public site');
    expect(target.querySelector('[data-testid="competitor-trial-unsure"]')?.textContent).toBe(
      'The switch is on. The newest issue showed the test version. The kill switch now keeps the test version off.',
    );
    expect(target.textContent).toContain(copy.killOff);
    // Off with the switch off too: the two agree.
    expect(testOn(read({ served: 'A', ...OFF, kill_switch: 'off' }))).toBe('off');
  });

  it('claims nothing of the switch, the issue or the days on a run that did not score it', () => {
    const target = show(read({ history: undefined, kill_switch: undefined, error: 'PairError()' }));
    expect(tile(target)).toBe('Can’t tell: The test version on the public site');
    const text = target.textContent;
    expect(text).toContain(copy.failed);
    for (const line of [
      copy.unsure.switchUnread,
      copy.unsure.noRecord,
      copy.notChecked,
      copy.noHistory,
      copy.killAuto,
      copy.checked,
    ])
      expect(text, line).not.toContain(line);
    // No table of the rule with a head and no line.
    for (const table of target.querySelectorAll('table'))
      expect(table.querySelector('tbody tr')).not.toBeNull();
    // A switch file alone unread: the run's numbers stand, and its switches are not known.
    if (component !== undefined) void unmount(component);
    component = undefined;
    document.body.innerHTML = '';
    const unread = show(
      read({ history: undefined, switch_error: 'x', checked_through: '2027-03-18' }),
    ).textContent;
    expect(unread).toContain(copy.unsure.switchUnread);
    expect(unread).toContain(copy.killAuto);
    expect(unread).not.toContain(copy.failed);
    expect(unread).not.toContain(copy.noHistory);
  });

  it('says when the switch last went on or off, and before that when the test began', () => {
    const began = '2026-12-10T03:00:00Z';
    const [on, back, fresh] = [
      '2027-02-04T13:00:00Z',
      '2027-03-03T13:00:00Z',
      '2027-07-06T13:00:00Z',
    ];
    const entry = (at: string, action: string): Record<string, unknown> => ({ at, action });
    // `since` as the job writes it: the last switch or revert, else the last fresh start, else the
    // test's start (trial_board.py _since).
    const said = (since: string, history: readonly unknown[]): string => {
      if (component !== undefined) void unmount(component);
      component = undefined;
      document.body.innerHTML = '';
      const target = show(read({ served: 'A', ...OFF, since, history }));
      const found = target.querySelector('[data-testid="competitor-trial-since"]');
      return [...(found?.querySelectorAll('span') ?? [])]
        .map((span) => span.textContent)
        .join(': ');
    };
    const when = accountFormat.when;
    expect(said(began, [])).toBe(`${when(began)}: The test began`);
    // A switch held back that ended changed nothing.
    expect(said(began, [entry(on, 'dropped')])).toBe(`${when(began)}: The test began`);
    expect(said(on, [entry(on, 'switch')])).toBe(`${when(on)}: The switch last changed`);
    expect(said(back, [entry(on, 'switch'), entry(back, 'revert')])).toBe(
      `${when(back)}: The switch last changed`,
    );
    // A fresh start with the switch off changed nothing; after a switch it turned it off, though
    // the job's `since` is still the day it went on.
    expect(said(fresh, [entry(fresh, 'new winter: served A')])).toBe(
      `${when(fresh)}: The test started fresh`,
    );
    expect(said(on, [entry(on, 'switch'), entry(fresh, 'model changed: served A')])).toBe(
      `${when(fresh)}: The switch last changed`,
    );
    expect(
      said(back, [
        entry(on, 'switch'),
        entry(back, 'revert'),
        entry(fresh, 'new winter: served A'),
      ]),
    ).toBe(`${when(back)}: The switch last changed`);
    expect(lastChange([])).toBeNull();
  });
});

describe('where the test version is shown (stage 3)', () => {
  // SYNTHETIC: the scoreboard's stage-3 keys as the pipeline's board writes them, on made-up
  // states and numbers.
  const HELD = {
    day: '2027-01-14',
    issue: 'evening',
    served: 'A',
    at_a: 160,
    rows: 260,
    states: {
      KY: {
        active: 60,
        at_a: 60,
        inside: 0,
        why: 'advisory_mean 1.19 > 1 and > A 0.35',
        days: 4,
        neff: 31.5,
        key: 0.3,
      },
      MO: { active: 100, at_a: 2, inside: 2, why: 'serves', days: 5, neff: 44.25, key: -0.5 },
      WA: {
        active: 100,
        at_a: 100,
        inside: 0,
        why: '2 alert days of 3',
        days: 2,
        neff: 12,
        key: -2,
      },
    },
  };
  const SHARE = {
    states: ['MO'],
    rows: 410,
    row_share: 0.22,
    school_share: 0.25,
    measures: {
      A: Object.fromEntries(TRIAL_MEASURES.map((name) => [name, 0.1])),
      C: Object.fromEntries(TRIAL_MEASURES.map((name) => [name, 0.09])),
    },
  };
  const withWhere = (more: Record<string, unknown>): Trial => {
    const base = (TRIAL as { trial: Record<string, unknown> }).trial;
    const found = trialOf({ ...base, ...more });
    if (found === null) throw new Error('unread');
    return found;
  };

  // The revert window before a switch: every file made with the switch off.
  const BEFORE = {
    rows: 300,
    under_a: { rows: 300, differ: 280, storms: 6 },
    under_c: { rows: 0, moved: 0, storms: 0 },
  };
  // Right after one: the older storms' files made with it off, the newest one's with it on.
  const AFTER = {
    rows: 300,
    under_a: { rows: 250, differ: 240, storms: 5 },
    under_c: { rows: 50, moved: 12, storms: 1 },
  };

  it('reads the held set, the measures where it would serve and the revert window', () => {
    const trial = withWhere({ where: HELD, served_share: SHARE, moved_last6: AFTER });
    expect(trial.where?.states.map((s) => s.state)).toEqual(['MO', 'WA', 'KY']);
    expect(trial.where?.atA).toBe(160);
    expect(trial.where?.states[0]).toEqual({
      state: 'MO',
      active: 100,
      atA: 2,
      inside: 2,
      why: 'serves',
      days: 5,
      neff: 44.25,
      key: -0.5,
    });
    expect(trial.servedShare?.rowShare).toBe(0.22);
    expect(trial.servedShare?.c?.brier).toBe(0.09);
    expect(trial.movedLast6).toEqual({
      rows: 300,
      underA: { rows: 250, differ: 240, storms: 5 },
      underC: { rows: 50, moved: 12, storms: 1 },
    });
    // The board's own evaluation hold keeps its name; the trial's kept districts are `where`.
    expect(withWhere({ held: HELD }).where).toBeNull();
    // A revert window of no known shape shows nothing rather than a count it cannot word.
    expect(withWhere({ moved_last6: { rows: 300, moved: 40, storms_moved: 3 } }).movedLast6).toBe(
      null,
    );
    expect(trialOfFixture().where).toBeNull();
    expect(trialOfFixture().servedShare).toBeNull();
  });

  it('shows where the newest issue would have shown it before a switch, and showed it after one', () => {
    const before = show(withWhere({ where: HELD, served_share: SHARE, moved_last6: BEFORE }));
    expect(
      before.querySelector('[data-testid="competitor-trial-where-title"]')?.textContent.trim(),
    ).toBe(copy.where.titleWould);
    const rows = [...before.querySelectorAll('[data-testid="competitor-trial-where"] tbody tr')];
    expect(rows.map((tr) => tr.querySelector('th')?.textContent)).toEqual(['MO', 'WA', 'KY']);
    expect(rows[0]?.textContent).toContain(copy.where.would);
    expect(rows[0]?.textContent).toContain('−0.50');
    expect(rows[0]?.textContent).toContain('44.3');
    // A kept state's line in words, never as the pass writes it.
    expect(rows[1]?.lastElementChild?.textContent).toBe('2 alert days so far, and it takes 3');
    expect(rows[2]?.lastElementChild?.textContent).toBe(
      'Too many closings a winter on advisory days: 1.19, where the most allowed is 1 and the site’s usual chance has 0.35',
    );
    expect(oldNames(wordsIn(before))).toEqual([]);
    // The block is the newest record's that lists the states, which can be an older issue's than
    // the one the section says showed the usual chance: its titles do not say "newest".
    for (const title of [copy.where.titleWould, copy.where.titleServes])
      expect(title).not.toMatch(/newest/u);
    expect(before.textContent).toContain(copy.where.share);
    // The share counts every finished day, past the rule's checked-through day too: it says so,
    // and the section's intro says the rule's rows stop there, so its rows are not read as the
    // rule's.
    expect(before.textContent).toContain(
      'The rule’s measures in the states that would have shown it, on every finished day',
    );
    expect(before.textContent).toContain(
      'Scored on every finished school day with a winter alert since the test began, up to the checked-through day, each chance on the same rows.',
    );
    expect(copy.where.shareServes).toBe(
      'The rule’s measures in the states that showed it, on every finished day',
    );
    const measures = before.querySelectorAll(
      '[data-testid="competitor-trial-where-measures"] tbody tr',
    );
    expect(measures).toHaveLength(8);
    // "Held" is the board's own word for a run's evaluation hold: the test version's districts are
    // kept. Before a switch it is shown nowhere: the block's words that change with it say would,
    // and none says it moved.
    const block = before.querySelector('[data-testid="competitor-trial-where-block"]');
    const words = block?.textContent ?? '';
    expect(words).toContain(copy.where.keptWould);
    expect(words).toContain(copy.where.insideWould);
    expect(words).not.toMatch(/\bmoved\b/i);
    expect(words).not.toContain(copy.where.serves);
    expect(words).not.toContain(copy.where.inside);
    expect(words).not.toContain(copy.where.kept);
    expect(before.querySelector('[data-testid="competitor-trial-moved"]')).toBeNull();
    expect(
      before.querySelector('[data-testid="competitor-trial-differ"]')?.textContent.trim(),
    ).toBe(`${copy.where.differ}: 280 / 300 · ${copy.where.differStorms}: 6`);
    if (component !== undefined) void unmount(component);
    component = undefined;
    const after = show(withWhere({ where: { ...HELD, served: 'C' }, moved_last6: AFTER }));
    expect(
      after.querySelector('[data-testid="competitor-trial-where-title"]')?.textContent.trim(),
    ).toBe(copy.where.titleServes);
    const first = after.querySelector('[data-testid="competitor-trial-where"] tbody tr');
    expect(first?.textContent).toContain(copy.where.serves);
    expect(first?.textContent).not.toContain(copy.where.would);
    expect(oldNames(wordsIn(after))).toEqual([]);
    const head = [...after.querySelectorAll('[data-testid="competitor-trial-where"] thead th')];
    expect(head.map((th) => th.textContent)).toContain(copy.where.kept);
    expect(head.map((th) => th.textContent)).toContain(copy.where.inside);
    expect(after.textContent).not.toContain(copy.where.keptWould);
    // Moved counts only the rows of files made with the switch on; the older storms differ.
    expect(after.querySelector('[data-testid="competitor-trial-moved"]')?.textContent.trim()).toBe(
      `${copy.where.moved}: 12 / 50 · ${copy.where.movedStorms}: 1`,
    );
    expect(after.querySelector('[data-testid="competitor-trial-differ"]')?.textContent.trim()).toBe(
      `${copy.where.differ}: 240 / 250 · ${copy.where.differStorms}: 5`,
    );
  });

  // No measures yet: the states the held set picked have no scored row, or there are none.
  const NO_ROWS = { states: ['MO'], rows: 0, row_share: 0, school_share: 0 };
  const NO_STATE = { states: [], rows: 0, row_share: 0, school_share: 0 };
  const noShare = (trial: Trial): string | undefined => {
    if (component !== undefined) void unmount(component);
    component = undefined;
    const target = show(trial);
    expect(target.querySelector('[data-testid="competitor-trial-where-measures"]')).toBeNull();
    return target.querySelector('[data-testid="competitor-trial-no-share"]')?.textContent.trim();
  };

  it('says no state that would have shown it has a scored row yet, before a switch', () => {
    for (const share of [NO_ROWS, NO_STATE]) {
      const line = noShare(withWhere({ where: HELD, served_share: share }));
      expect(line).toBe(copy.where.noShareWould);
      expect(line).not.toMatch(/\bshowed\b/u);
    }
  });

  it('says no state that showed it has a scored row yet, after one', () => {
    for (const share of [NO_ROWS, NO_STATE]) {
      const line = noShare(withWhere({ where: { ...HELD, served: 'C' }, served_share: share }));
      expect(line).toBe(copy.where.noShareServes);
      expect(line).not.toMatch(/\bwould\b/);
    }
  });

  it('shows nothing new on a scoreboard without the held set', () => {
    const target = show(trialOfFixture());
    expect(target.querySelector('[data-testid="competitor-trial-where"]')).toBeNull();
    expect(target.querySelector('[data-testid="competitor-trial-where-title"]')).toBeNull();
    expect(target.querySelector('[data-testid="competitor-trial-moved"]')).toBeNull();
    expect(target.textContent).not.toContain(copy.where.intro);
  });
});
