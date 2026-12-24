// The test version's section before it has a scored row (CompetitorTrial.svelte). A teammate read
// its first days as the test version doing badly: every rule line said "Not met" though nothing
// was counted (a count of 0, or nothing measured), and a big "A" stood under "The switch says". A
// line with nothing counted says so, and "Off" says it is the default until the rule is met over
// the whole country (stage 3 serves the test version on a part of it, and shows the rule's
// measures on that part between the tile and the rule). SYNTHETIC trial keys in the
// scoreboard's shape: no district, day or outcome.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';

import { adminCopy } from '../../copy-account';
import CompetitorTrial from '../CompetitorTrial.svelte';
import {
  TRIAL_MEASURES,
  ruleCounted,
  trialOf,
  type Trial,
  type TrialRuleLine,
} from '../competitor';
import { oldNames, wordsIn } from './names';

const copy = adminCopy.competitor.trial;
/** The words, as the section shows them. */
const NOTHING_YET = 'Nothing counted yet';
/** A gain's range over storms or days, with the scored rows all of one: a range needs two. */
const ONE_STORM = 'One storm counted: a range needs two';
const ONE_DAY = 'One day counted: a range needs two';
const DEFAULT_OFF =
  'The test version on the public site, until the rule is met over the whole country';
const SITE = 'The test version on the public site';
const SITE_ON = 'The test version on the public site, in the states that pass its checks';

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
    serving_why: 'switch.json says A',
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

describe('the test version’s section before a row is scored', () => {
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
      // No names with no scores beside them: nothing is scored yet on either side.
      [copy.rules.missouri, '', '', NOTHING_YET],
      [copy.rules.last6, '', '', NOTHING_YET],
    ]);
    expect(target.textContent).not.toContain(copy.notMet);
    expect(target.textContent).not.toContain(copy.noBlock);
  });

  it('says off is the default until the rule is met', () => {
    const target = show(read(emptyKey()));
    expect(switchTile(target)).toEqual(['Off', DEFAULT_OFF]);
    // The three names, with the legend, and no letter of the data.
    expect(target.textContent).toContain(
      'Snowlight: the site’s usual chance. Competitor: the competitor’s formula. Snowlight test: the test version of our chance.',
    );
    expect(oldNames(wordsIn(target))).toEqual([]);
  });

  it('says only on or off where off is not the default: kill switch off, a revert, the switch on', () => {
    // The kill switch keeps the test version off whatever the rule says.
    expect(switchTile(show(read(emptyKey({ kill_switch: 'off' }))))).toEqual(['Off', SITE]);
    // Switched back this winter: off until the winter ends, whatever the rule says.
    const reverted = emptyKey({
      history: [
        { at: '2027-02-01T12:00:00Z', action: 'switch', through: '2027-01-30' },
        { at: '2027-02-20T12:00:00Z', action: 'revert', through: '2027-02-19' },
      ],
    });
    expect(switchTile(show(read(reverted)))).toEqual(['Off', SITE]);
    // After a fresh start, off is the default again.
    const fresh = emptyKey({
      history: [{ at: '2027-02-20T12:00:00Z', action: 'rule changed: served A', through: null }],
    });
    expect(switchTile(show(read(fresh)))).toEqual(['Off', DEFAULT_OFF]);
    const served = emptyKey({ served: 'C', serving: 'C', serving_why: null });
    expect(switchTile(show(read(served)))).toEqual(['On', SITE_ON]);
    // The rule met at one look, the switch waiting on the second: off, but not "until it is met".
    const pending = emptyKey({
      rule: EMPTY_RULE.map((line) => ({ ...line, met: true })),
    });
    expect(switchTile(show(read(pending)))).toEqual(['Off', SITE]);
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
      // 12 rows scored, a range over storms (two regions' storms on one day), none over days.
      [copy.rules.gain_days, '', '', ONE_DAY],
      [copy.rules.missouri, `${copy.a}  · ${copy.c}`, '', copy.met],
      [copy.rules.last6, `${copy.a} 0.1856 · ${copy.c}`, '', copy.notMet],
    ]);
  });
});

describe('a gain’s range with the scored rows all of one storm or one day', () => {
  // The job's own score_trial over the rule's reference season (seed 1), checked through its
  // first storm: 184 rows of one Northeast storm, over more than one day. A range over storms needs two
  // storms, so there is none: one storm is counted, not nothing.
  const oneStorm = [
    { met: false, name: 'closing_storms', need: 8, value: 1 },
    { met: false, name: 'closed_district_days', need: 300, value: 50 },
    { met: false, name: 'mo_closing_storms', need: 2, value: 0 },
    { met: false, name: 'measures', need: 'all 8', value: { beats: 7, blocks: ['ece'] } },
    { met: false, name: 'gain_storms', need: 'above 0', value: null },
    { met: true, name: 'gain_days', need: 'above 0', value: 0.015544 },
    { met: false, name: 'missouri', need: 'no worse', value: [null, null] },
    { met: true, name: 'last6', need: 'no worse', value: [0.135719, 0.114853] },
  ];

  it('says one storm is counted and a range needs two, not that nothing is', () => {
    const target = show(read(emptyKey({ rows: 184, closed_district_days: 50, rule: oneStorm })));
    const rows = ruleRows(target);
    expect(rows[4]).toEqual([copy.rules.gain_storms, '', '', ONE_STORM]);
    expect(rows[5]).toEqual([copy.rules.gain_days, '+0.0155', '', copy.met]);
    // Nothing is counted on Missouri yet: no Missouri row.
    expect(rows[2]?.[3]).toBe(NOTHING_YET);
    expect(rows[6]?.[3]).toBe(NOTHING_YET);
    expect(rows[4]?.[3]).not.toBe(NOTHING_YET);
  });

  it('says one day is counted on a first day, and nothing counted before a row', () => {
    const first = oneStorm.map((line) =>
      line.name === 'gain_days' ? { ...line, met: false, value: null } : line,
    );
    const rows = ruleRows(show(read(emptyKey({ rows: 40, rule: first }))));
    expect(rows[4]?.[3]).toBe(ONE_STORM);
    expect(rows[5]).toEqual([copy.rules.gain_days, '', '', ONE_DAY]);
    // No row scored: no storm and no day counted.
    const none = ruleRows(show(read(emptyKey())));
    expect(none[4]?.[3]).toBe(NOTHING_YET);
    expect(none[5]?.[3]).toBe(NOTHING_YET);
  });
});

describe('the test version’s section on stage 3’s scoreboard', () => {
  // The where block of the newest pass's dry plan the day after the trial began: no row is
  // labeled yet, so there is no in-season fit, and every state is kept with nothing to show of it.
  const WHERE_EMPTY = {
    day: '2026-12-11',
    issue: 'morning',
    served: 'A',
    at_a: 240,
    rows: 240,
    states: Object.fromEntries(
      Object.entries({ MO: 120, KS: 70, WA: 50 }).map(([state, active]) => [
        state,
        {
          active,
          at_a: active,
          inside: 0,
          why: 'no in-season fit',
          days: null,
          neff: null,
          key: null,
        },
      ]),
    ),
  };
  // No scored row anywhere: no measures, and no share of rows that are not there.
  const NO_SHARE = { states: [], rows: 0, row_share: null, school_share: null };

  /** Whether `one` comes before `other` in the section. */
  function before(one: Element | null | undefined, other: Element | null | undefined): boolean {
    if (!one || !other) return false;
    return (one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  }

  it('names the rule over the whole country, as the measures below the tile are of a part', () => {
    const target = show(read(emptyKey({ where: WHERE_EMPTY, served_share: NO_SHARE })));
    expect(switchTile(target)).toEqual(['Off', DEFAULT_OFF]);
    expect(switchTile(target)[1]).not.toMatch(/\bbelow\b/u);
    // Between the tile and the rule: the where block, with the rule's measures on the states
    // that would serve (display only), so "the rule below" could be read as those.
    const tile = target.querySelector('[data-testid="competitor-trial-switch"]');
    const where = target.querySelector('[data-testid="competitor-trial-where-block"]');
    const rule = target.querySelector('[data-testid="competitor-trial-rule"]');
    expect(before(tile, where)).toBe(true);
    expect(before(where, rule)).toBe(true);
    expect(where?.textContent).toContain(copy.where.share);
    // The rest says what is true the day after the trial began, before a switch.
    expect(
      target.querySelector('[data-testid="competitor-trial-where-title"]')?.textContent.trim(),
    ).toBe(copy.where.titleWould);
    expect(
      target.querySelector('[data-testid="competitor-trial-no-share"]')?.textContent.trim(),
    ).toBe(copy.where.noShareWould);
    expect(ruleRows(target).map((row) => row[3])).toEqual(Array<string>(8).fill(NOTHING_YET));
    expect(target.textContent).not.toContain(copy.notMet);
    expect(target.textContent).not.toContain(copy.where.serves);
  });

  it('says on, in the states that pass, once the newest issue showed it in one state', () => {
    // A week after the switch: the rule met on every line, Missouri serving, two states kept.
    const one = {
      day: '2027-02-11',
      issue: 'morning',
      served: 'C',
      at_a: 120,
      rows: 240,
      states: {
        MO: { active: 120, at_a: 0, inside: 0, why: 'serves', days: 9, neff: 61.2, key: -0.4 },
        KS: {
          active: 70,
          at_a: 70,
          inside: 0,
          why: '2 alert days of 3',
          days: 2,
          neff: 9.5,
          key: 0.12,
        },
        WA: {
          active: 50,
          at_a: 50,
          inside: 0,
          why: 'an effective count of 14.2 of 20',
          days: 5,
          neff: 14.2,
          key: -1.1,
        },
      },
    };
    const met = [
      { met: true, name: 'closing_storms', need: 8, value: 13 },
      { met: true, name: 'closed_district_days', need: 300, value: 366 },
      { met: true, name: 'mo_closing_storms', need: 2, value: 2 },
      { met: true, name: 'measures', need: 'all 8', value: { beats: 8, blocks: [] } },
      { met: true, name: 'gain_storms', need: 'above 0', value: 0.0245 },
      { met: true, name: 'gain_days', need: 'above 0', value: 0.024 },
      { met: true, name: 'missouri', need: 'no worse', value: [0.2204, 0.1912] },
      { met: true, name: 'last6', need: 'no worse', value: [0.2083, 0.1811] },
    ];
    const side = (brier: number) => Object.fromEntries(TRIAL_MEASURES.map((name) => [name, brier]));
    const target = show(
      read(
        emptyKey({
          served: 'C',
          serving: 'C',
          serving_why: null,
          since: '2027-02-04T13:00:00Z',
          checked_through: '2027-02-10',
          rows: 1200,
          rule: met,
          history: [{ at: '2027-02-04T13:00:00Z', action: 'switch', through: '2027-02-03' }],
          where: one,
          served_share: {
            states: ['MO'],
            rows: 260,
            row_share: 0.2167,
            school_share: 0.24,
            measures: { A: side(0.2204), C: side(0.1912) },
          },
        }),
      ),
    );
    expect(switchTile(target)).toEqual(['On', SITE_ON]);
    expect(oldNames(wordsIn(target))).toEqual([]);
    expect(
      target.querySelector('[data-testid="competitor-trial-where-title"]')?.textContent.trim(),
    ).toBe(copy.where.titleServes);
    const first = target.querySelector('[data-testid="competitor-trial-where"] tbody tr');
    expect(first?.querySelector('th')?.textContent).toBe('MO');
    expect(first?.textContent).toContain(copy.where.serves);
    expect(target.textContent).not.toContain(DEFAULT_OFF);
    expect(target.textContent).not.toContain(copy.where.would);
    expect(ruleRows(target).map((row) => row[3])).toEqual(Array<string>(8).fill(copy.met));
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
