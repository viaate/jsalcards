// @vitest-environment node
/**
 * The white map's water is one look on the site and in the iPhone app, with
 * its numbers in both: map/glow/water.ts here, GlowWater.swift there. Where
 * the app's file is in the tree, every number and color of it is read and has
 * to be the site's, so neither changes alone; and the app's shader has to be
 * the one WATER_FRAG was written from. An app without that file has to have no
 * water at all, so a file that is moved is not a check that is lost.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import * as water from '../water';

const IOS = fileURLToPath(new URL('../../../../../ios/', import.meta.url));
const NUMBERS = `${IOS}SnowlightCore/Sources/SnowlightCore/State/GlowWater.swift`;
const SHADER = `${IOS}SnowlightKit/Sources/SnowlightKit/Map/Glow/glow.msl`;

/**
 * The app's `water` and what it calls (glow.msl), as WATER_FRAG was written
 * from it. Where this differs: look at the app's change, change WATER_FRAG
 * with it, look at both pictures side by side, and put the new sha256 here.
 */
const FROM = '// The thin shade under a lower right shore';
const TO = '// The ground is read back from the map as it is drawn so far';
const WRITTEN_FROM = 'a57f775acda7c93718074d37006c43754ad93eb5b6e2f5549d43437341774861';

const swift = existsSync(NUMBERS) ? readFileSync(NUMBERS, 'utf8') : null;

/** The numbers in the brackets after `name = `, without a color's or a zoom's own names. */
function listed(name: string, open = '['): number[] {
  const at = (swift ?? '').indexOf(` ${name}`);
  expect(at, `${name} in GlowWater.swift`).toBeGreaterThan(-1);
  const from = (swift ?? '').indexOf(open, (swift ?? '').indexOf('=', at));
  const to = (swift ?? '').indexOf(open === '[' ? ']' : '\n', from);
  return ((swift ?? '').slice(from, to).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

/** The three rows of colors after `static let name = GlowPool(`. */
function pool(name: string): string[][] {
  const at = (swift ?? '').indexOf(`static let ${name} = GlowPool(`);
  expect(at, `${name} in GlowWater.swift`).toBeGreaterThan(-1);
  const text = (swift ?? '').slice(at, (swift ?? '').indexOf('\n\n', at));
  return ['pale', 'middle', 'deep'].map((tone) => {
    const row = new RegExp(`${tone}: \\[([^\\]]*)\\]`).exec(text)?.[1] ?? '';
    return (row.match(/0x[0-9A-F]{6}/g) ?? []).map((hex) => `#${hex.slice(2).toLowerCase()}`);
  });
}

describe.runIf(swift !== null)('the water’s numbers, on the site and in the app', () => {
  it.each([
    ['half', water.HALF_STOPS],
    ['level', water.LEVEL_STOPS],
    ['alone', water.ALONE_STOPS],
    ['wide', water.WIDE_STOPS],
    ['heart', water.HEART_STOPS],
    ['filling', water.FILLING_STOPS],
    ['depth', water.DEPTH_STOPS],
    ['found', water.FOUND_STOPS],
  ] as const)('has %s at the same zooms and as much', (name, stops) => {
    expect(stops.map(([zoom]) => zoom)).toEqual(listed('zooms'));
    expect(stops.map(([, value]) => value)).toEqual(listed(`${name} = stops`));
  });

  it.each([
    ['edge', water.EDGE_STOPS],
    ['clear', water.CLEAR_STOPS],
    ['seas', water.SEA_STOPS],
    ['lakes', water.LAKE_STOPS],
  ] as const)('has %s the same', (name, stops) => {
    expect(stops.flat()).toEqual(listed(`${name}: GlowNumbers.Stops`));
  });

  it('draws a drop as far, and turns the sea where the app does', () => {
    expect([water.DROP_REACH]).toEqual(listed('dropReach', ' '));
    expect([water.TURN.from, water.TURN.whole]).toEqual(listed('turn', '('));
  });

  it('has the same colors for what is posted and for tomorrow’s chances', () => {
    const rows = (of: water.WaterPool): string[][] =>
      [of.pale, of.middle, of.deep].map((r) => [...r]);
    expect(rows(water.STATUS_POOL)).toEqual(pool('lights'));
    expect(rows(water.CHANCE_POOL)).toEqual(pool('chances'));
  });

  it('is written from the app’s shader as it is', () => {
    const text = readFileSync(SHADER, 'utf8');
    const [from, to] = [text.indexOf(FROM), text.indexOf(TO)];
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    expect(createHash('sha256').update(text.slice(from, to)).digest('hex')).toBe(WRITTEN_FROM);
  });
});

it.runIf(swift === null)('compares nothing only where the app draws no water', () => {
  const sources = readdirSync(IOS, { recursive: true, encoding: 'utf8' }).filter((file) =>
    /(?:^|\/)Sources\/.*\.(?:swift|msl)$/.test(file),
  );
  expect(sources.length).toBeGreaterThan(50);
  expect(
    sources.filter((file) => readFileSync(`${IOS}${file}`, 'utf8').includes('GlowWater')),
  ).toEqual([]);
});
