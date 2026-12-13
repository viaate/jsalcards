// The trial section before the trial has a scored row (CompetitorTrial.svelte). A teammate read
// its first days as "C is doing badly and A is taking the lead": every rule line said "Not met"
// though nothing was counted (a count of 0, or nothing measured), and a big "A" stood under "The
// switch says". A line with nothing counted now says so, and the switch's A says it is the default
// until the rule is met. SYNTHETIC trial keys in the scoreboard's shape: no district, day or outcome.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';

import { adminCopy } from '../../copy-account';
import CompetitorTrial from '../CompetitorTrial.svelte';
import { ruleCounted, trialOf, type Trial, type TrialRuleLine } from '../competitor';

const copy = adminCopy.competitor.trial;
/** The words, as the section shows them. */
const NOTHING_YET = 'Nothing counted yet';
const DEFAULT_A = 'The switch’s default until the rule below is met';

/** The rule's 8 lines as the score run writes them with no scored row: counts of 0, nothing else. */
const EMPTY_RULE = [
  { met: false, name: 'closing_storms', need: 8, value: 0 },
  { met: false, name: 'closed_district_days', need: 300, value: 0 },
  { met: false, name: 'mo_closing_storms', need: 2, value: 0 },
  {
    met: false,
    name: 'measures',
    need: 'C beats A on all 8 (a measure neither has is neutral)',
    value: { beats: 0, blocks: [] },
  },
  { met: false, name: 'gain_storms', need: 'the low end of the 90% range above 0', value: null },
  { met: false, name: 'gain_days', need: 'the low end of the 90% range above 0', value: null },
  { met: false, name: 'missouri', need: 'no worse on Missouri rows', value: [null, null] },
  { met: false, name: 'last6', need: 'no worse, newest 6 closing storms', value: [null, null] },
];

/** A trial key the day after the trial began: checked through its first day, no row scored. */
function emptyKey(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    start: '2026-12-10T03:00:00Z',
    since: '2026-12-10T03:00:00Z',
    checked_through: '2026-12-10',
    rows: 0,
    closed_district_days: 0,
    closing_storms: [],
    mo_closing_storms: [],
    board: { rows: 0 },
    rule: EMPTY_RULE,
    served: 'A',
    serving: 'A',
    kill_switch: 'auto',
    history: [],
    note: null,
    hold: null,
    gave_up: [],
    ...extra,
  };
}

function read(raw: Record<string, unknown>): Trial {
  const found = trialOf(raw);
  if (found === null) throw new Error('unread');
  return found;
}

let component: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (component !== undefined) void unmount(component);
  component = undefined;
  document.body.innerHTML = '';
});

function show(trial: Trial): HTMLElement {
  if (component !== undefined) void unmount(component);
  document.body.innerHTML = '';
  const target = document.createElement('div');
  document.body.append(target);
  component = mount(CompetitorTrial, { target, props: { trial } });
  flushSync();
  return target;
}

/** Each rule row as shown: its name, now, needs and state. */
function ruleRows(target: HTMLElement): string[][] {
  return [...target.querySelectorAll('[data-testid="competitor-trial-rule"] tbody tr')].map((row) =>
    [...row.querySelectorAll('th, td')].map((cell) => cell.textContent.trim()),
  );
}

function switchTile(target: HTMLElement): [string, string] {
  // The section's first tile.
  const tile = target.querySelector('.tiles .tile');
  expect(tile?.getAttribute('data-testid') ?? 'competitor-trial-switch').toBe(
    'competitor-trial-switch',
  );
  return [
    tile?.querySelector('.value')?.textContent ?? '',
    tile?.querySelector('.label')?.textContent ?? '',
  ];
}

describe('the trial section before a row is scored', () => {
  it('says nothing is counted yet on every rule line, never "Not met"', () => {
    const target = show(read(emptyKey()));
    expect(target.textContent).toContain(copy.none);
    const rows = ruleRows(target);
    expect(rows).toEqual([
      [copy.rules.closing_storms, '0', '8', NOTHING_YET],
      [copy.rules.closed_district_days, '0', '300', NOTHING_YET],
      [copy.rules.mo_closing_storms, '0', '2', NOTHING_YET],
      // No "None" not ahead on: nothing is compared yet.
      [copy.rules.measures, '', '', NOTHING_YET],
      [copy.rules.gain_storms, '', '', NOTHING_YET],
      [copy.rules.gain_days, '', '', NOTHING_YET],
      // No "A  · C ": no score yet on either side.
      [copy.rules.missouri, '', '', NOTHING_YET],
      [copy.rules.last6, '', '', NOTHING_YET],
    ]);
    expect(target.textContent).not.toContain(copy.notMet);
    expect(target.textContent).not.toContain(copy.noBlock);
  });

  it('says the switch’s A is the default until the rule is met', () => {
    const target = show(read(emptyKey()));
    expect(switchTile(target)).toEqual(['A', DEFAULT_A]);
    // Labels A, B and C only, with the legend; the competitor is never named.
    expect(target.textContent).toContain(
      'A: the chance without the test step. B: the competitor’s formula. C: the trial.',
    );
    expect(target.textContent).not.toMatch(/\bOurs\b|\bCompetitor\b/u);
  });

  it('says only what the switch says where A is not the default: kill switch off, a revert, C', () => {
    // The kill switch off serves A whatever the rule says.
    expect(switchTile(show(read(emptyKey({ kill_switch: 'off' }))))).toEqual([
      'A',
      copy.switchSays,
    ]);
    // Switched back this winter: A until the winter ends, whatever the rule says.
    const reverted = emptyKey({
      history: [
        { at: '2027-02-01T12:00:00Z', action: 'switch', through: '2027-01-30' },
        { at: '2027-02-20T12:00:00Z', action: 'revert', through: '2027-02-19' },
      ],
    });
    expect(switchTile(show(read(reverted)))).toEqual(['A', copy.switchSays]);
    // After a fresh start, A is the default again.
    const fresh = emptyKey({
      history: [{ at: '2027-02-20T12:00:00Z', action: 'rule changed: served A', through: null }],
    });
    expect(switchTile(show(read(fresh)))).toEqual(['A', DEFAULT_A]);
    const served = emptyKey({ served: 'C' });
    expect(switchTile(show(read(served)))).toEqual(['C', copy.switchSays]);
    // The rule met at one look, the switch waiting on the second: A, but not "until it is met".
    const pending = emptyKey({
      rule: EMPTY_RULE.map((line) => ({ ...line, met: true })),
    });
    expect(switchTile(show(read(pending)))).toEqual(['A', copy.switchSays]);
  });

  it('says "Not met" once a line counts something, and nothing counted on the rest', () => {
    const counted = emptyKey({
      rows: 12,
      rule: [
        { met: false, name: 'closing_storms', need: 8, value: 1 },
        { met: false, name: 'closed_district_days', need: 300, value: 2 },
        { met: false, name: 'mo_closing_storms', need: 2, value: 0 },
        { met: false, name: 'measures', need: 'all 8', value: { beats: 3, blocks: ['ece'] } },
        { met: false, name: 'gain_storms', need: 'above 0', value: -0.0091 },
        { met: false, name: 'gain_days', need: 'above 0', value: null },
        { met: true, name: 'missouri', need: 'no worse', value: [null, null] },
        { met: false, name: 'last6', need: 'no worse', value: [0.1856, null] },
      ],
    });
    expect(ruleRows(show(read(counted)))).toEqual([
      [copy.rules.closing_storms, '1', '8', copy.notMet],
      [copy.rules.closed_district_days, '2', '300', copy.notMet],
      [copy.rules.mo_closing_storms, '0', '2', NOTHING_YET],
      [copy.rules.measures, copy.measures.ece, '', copy.notMet],
      [copy.rules.gain_storms, '−0.0091', '', copy.notMet],
      [copy.rules.gain_days, '', '', NOTHING_YET],
      [copy.rules.missouri, `${copy.a}  · ${copy.c}`, '', copy.met],
      [copy.rules.last6, `${copy.a} 0.1856 · ${copy.c}`, '', copy.notMet],
    ]);
  });
});

describe('ruleCounted', () => {
  const line = (over: Partial<TrialRuleLine>): TrialRuleLine => ({
    name: 'closing_storms',
    met: false,
    value: null,
    need: 8,
    blocks: [],
    ...over,
  });

  it('counts a count from 1, any measured score or gain, a compared measure, and any met line', () => {
    expect(ruleCounted(line({ value: 0 }))).toBe(false);
    expect(ruleCounted(line({ value: null }))).toBe(false);
    expect(ruleCounted(line({ value: 1 }))).toBe(true);
    // A gain of exactly 0 is measured: not met, never "nothing counted".
    expect(ruleCounted(line({ name: 'gain_storms', need: null, value: 0 }))).toBe(true);
    expect(ruleCounted(line({ name: 'gain_storms', need: null, value: null }))).toBe(false);
    expect(ruleCounted(line({ name: 'missouri', need: null, value: [null, null] }))).toBe(false);
    expect(ruleCounted(line({ name: 'missouri', need: null, value: [null, 0.2] }))).toBe(true);
    expect(ruleCounted(line({ name: 'measures', need: null, value: 0 }))).toBe(false);
    expect(ruleCounted(line({ name: 'measures', need: null, value: 0, blocks: ['brier'] }))).toBe(
      true,
    );
    expect(ruleCounted(line({ name: 'measures', need: null, value: 2 }))).toBe(true);
    expect(ruleCounted(line({ met: true, value: 0 }))).toBe(true);
  });

  it('reads the measures line’s count of measures the trial is ahead on', () => {
    const trial = read(emptyKey({ rule: [EMPTY_RULE[3]] }));
    expect(trial.rule[0]?.value).toBe(0);
    const ahead = read(
      emptyKey({
        rule: [{ met: false, name: 'measures', need: 'x', value: { beats: 7, blocks: ['ece'] } }],
      }),
    );
    expect(ahead.rule[0]?.value).toBe(7);
    expect(ahead.rule[0]?.blocks).toEqual(['ece']);
  });
});
