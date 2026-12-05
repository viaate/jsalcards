import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { FLIGHTS_SWITCH } from '../../web/tools/flights-switch.ts';
import { copy } from '../page/src/copy.ts';
import { mainHtml } from '../page/src/html.ts';
import { readAnswer, viewOf } from '../page/src/view.ts';
import { INCIDENTS_MAX, publicSummary } from '../shared/history.ts';
import { DAY, PARTS, SHOWN, TICK } from '../shared/types.ts';
import type { Part, State, Summary, SummaryIncident } from '../shared/types.ts';
import { simulate } from './fixtures/made-up.ts';
import { root } from './harness.ts';

/** The parts the page shows with Flights off. */
const OFF: readonly Part[] = PARTS.filter((part) => part !== 'flights');
/** Tue Nov 10 2026, 15:00 UTC. */
const NOW = Date.UTC(2026, 10, 10, 15, 0, 0) / 1000;

/**
 * Twenty days of every part checked, Flights from yesterday on (a part added later) and down for
 * the last hour, the website slow for 20 minutes two days ago: the store's summary, every part.
 */
function stored(): Summary {
  return simulate(
    NOW - 20 * DAY,
    NOW,
    (t) => {
      const states: Record<Part, State> = {
        site: 'ok',
        closings: 'ok',
        chances: 'ok',
        accounts: 'ok',
        flights: 'ok',
      };
      if (t >= NOW - 2 * DAY && t < NOW - 2 * DAY + 1200) states.site = 'late';
      if (t >= NOW - 3600) states.flights = 'down';
      return states;
    },
    { flights: NOW - DAY },
  );
}

const input = (summary: Summary): Parameters<typeof viewOf>[0] => ({
  kind: 'data',
  summary,
  clock: NOW + 100,
  kept: false,
  expanded: true,
  picked: null,
  zone: 'America/New_York',
});

test('the status page shows Flights exactly when the site does (web/tools/flights-switch.ts)', () => {
  // The switch as the site's build reads it, from its own file: the one line that turns Flights on.
  const text = readFileSync(join(root, '..', 'web', 'tools', 'flights-switch.ts'), 'utf8');
  const said = /^export const FLIGHTS_SWITCH: FlightsSwitch = '(on|off)';$/mu.exec(text)?.[1];
  assert.equal(said, FLIGHTS_SWITCH);
  assert.deepEqual(SHOWN, said === 'on' ? PARTS : OFF);
  // The page as built, before its script runs: a row for each part shown, and no other.
  const wait = viewOf({ kind: 'wait' });
  assert.deepEqual(
    wait.parts.map((row) => row.part),
    [...SHOWN],
  );
  assert.deepEqual(
    wait.history.map((block) => block.part),
    [...SHOWN],
  );
  assert.equal(mainHtml(wait).includes(copy.parts.flights.name), said === 'on');
  // The answer of /api/status, and the page drawn from it.
  const served = JSON.parse(publicSummary(JSON.stringify(stored()))) as Summary;
  assert.deepEqual(Object.keys(served.parts), [...SHOWN]);
  const read = readAnswer(200, { served: NOW + 100, summary: served });
  assert.notEqual(read, null);
  const view = viewOf(input(read!.summary!));
  assert.deepEqual(
    view.parts.map((row) => row.part),
    [...SHOWN],
  );
  assert.equal(view.banner.said.includes(copy.parts.flights.name), said === 'on');
  // A flip of the switch starts the status page's own deploy, so the page follows the site.
  const workflow = readFileSync(join(root, '..', '.github', 'workflows', 'status.yml'), 'utf8');
  assert.match(workflow, /\n {4}paths:\n(?: {6}[-#] .+\n)* {6}- web\/tools\/flights-switch\.ts\n/u);
});

test('a deployed site follows the switch alone, as this page does: nothing sets VITE_FLIGHTS', () => {
  // VITE_FLIGHTS is for local and test builds of the site; this page reads FLIGHTS_SWITCH alone,
  // so no workflow and no env file the site's build reads may say it.
  const workflows = join(root, '..', '.github', 'workflows');
  const names = readdirSync(workflows).filter((name) => /\.ya?ml$/u.test(name));
  assert.equal(names.includes('preview.yml'), true);
  for (const name of names) {
    assert.doesNotMatch(readFileSync(join(workflows, name), 'utf8'), /VITE_FLIGHTS/u, name);
  }
  for (const name of ['.env', '.env.production']) {
    const path = join(root, '..', 'web', name);
    if (existsSync(path)) assert.doesNotMatch(readFileSync(path, 'utf8'), /VITE_FLIGHTS/u, name);
  }
});

test('with Flights off, /api/status carries nothing of Flights, and the other parts as they are', () => {
  const summary = stored();
  assert.equal(summary.parts.flights.s, 'down');
  assert.equal(
    summary.incidents.some((incident) => incident.p === 'flights'),
    true,
  );
  assert.deepEqual(summary.starts, { flights: NOW - DAY });
  const text = JSON.stringify(summary);
  // With every part shown, the stored summary as it is.
  assert.equal(publicSummary(text, PARTS), text);
  const off = publicSummary(text, OFF);
  assert.equal(off.includes('flights'), false);
  const served = JSON.parse(off) as Summary;
  assert.deepEqual(Object.keys(served.parts), [...OFF]);
  assert.deepEqual(Object.keys(served.days), [...OFF]);
  assert.deepEqual(Object.keys(served.miss!.runs), [...OFF]);
  assert.equal(served.starts, undefined);
  for (const part of OFF) {
    assert.deepEqual(served.parts[part], summary.parts[part]);
    assert.deepEqual(served.days[part], summary.days[part]);
  }
  assert.deepEqual(
    served.incidents,
    summary.incidents.filter((incident) => incident.p !== 'flights'),
  );
  // Not cut: nothing says it was.
  assert.equal(served.full, undefined);
  // Given again, it is as it is.
  assert.equal(publicSummary(off, OFF), off);
  // The page draws it whole: four parts, all working now, and no Flights anywhere.
  const view = viewOf(input(served), OFF);
  assert.deepEqual(
    view.parts.map((row) => [row.part, row.word]),
    OFF.map((part) => [part, 'Working']),
  );
  assert.equal(view.banner.lead, 'Everything is working.');
  assert.equal(JSON.stringify(view).includes(copy.parts.flights.name), false);
  assert.equal(
    view.problems.days.some((day) => day.problems.some((p) => p.what.includes('Website'))),
    true,
  );
});

test('a summary that still holds Flights is drawn without it where the site does not show it', () => {
  // Never so from /api/status, which leaves it out: the page draws only the parts it shows.
  const view = viewOf(input(stored()), OFF);
  assert.deepEqual(
    view.parts.map((row) => row.part),
    [...OFF],
  );
  assert.equal(view.banner.lead, 'Everything is working.');
  assert.equal(JSON.stringify(view).includes(copy.parts.flights.name), false);
});

test('a list of problems cut at its most stays read as cut once Flights is left out of it', () => {
  const summary = stored();
  // The newest INCIDENTS_MAX, Flights' among them, as the checker cuts them.
  const site: SummaryIncident[] = Array.from({ length: INCIDENTS_MAX - 1 }, (_, i) => ({
    p: 'site',
    k: 'late',
    s: NOW - 2 * DAY - (i + 1) * 4 * TICK,
    e: NOW - 2 * DAY - (i + 1) * 4 * TICK + TICK,
    g: 0,
  }));
  summary.incidents = [{ p: 'flights', k: 'down', s: NOW - 3600, e: null, g: 0, l: NOW }, ...site];
  const served = JSON.parse(publicSummary(JSON.stringify(summary), OFF)) as Summary;
  assert.equal(served.incidents.length, INCIDENTS_MAX - 1);
  assert.equal(served.full, true);
  const view = viewOf(input(served), OFF);
  assert.notEqual(view.problems.cut, null);
  // One not cut is never said to be.
  summary.incidents = summary.incidents.slice(0, 10);
  const short = JSON.parse(publicSummary(JSON.stringify(summary), OFF)) as Summary;
  assert.equal(short.full, undefined);
  assert.equal(viewOf(input(short), OFF).problems.cut, null);
});
