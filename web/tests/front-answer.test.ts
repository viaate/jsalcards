// @vitest-environment node
/**
 * The front page's answer as the build writes it (tools/front-answer.ts, pages/answer.ts), and the
 * states of the schools outside a district it hands the running map (tools/private-states.ts).
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { build } from 'vite';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { describe, expect, it } from 'vitest';

import { buildPages } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { frontAnswer, withAnswer } from '../tools/front-answer';
import type { FrontWords } from '../tools/front-answer';
import { packStatesOf, privateStates } from '../tools/private-states';
import { madeInputs } from './fixtures/made-up';
import type { World } from './fixtures/made-up';

const WORLD: World = {
  districts: [
    { id: '2000001', name: 'Alder Valley' },
    { id: '2900001', name: 'Birch Creek' },
  ],
  schools: [
    { name: 'Alder Elementary', district: 0 },
    { name: 'Alder High', district: 0 },
    { name: 'Birch High', district: 1 },
    { name: 'Fern Hollow Academy', district: null },
  ],
};

/** What the build hands to the front page, and the running map's facts. */
function handed(inputs: RawInputs): { markup: string; facts: unknown } {
  let markup = '';
  let facts = 'null';
  const front = (words: string): void => void (markup = words);
  buildPages({ ...inputs, front }, (file, text) => {
    if (file === 'pages/now.json') facts = text;
  });
  return { markup, facts: JSON.parse(facts) as unknown };
}

describe('what the build hands on', () => {
  it('is the day in one paragraph with its time, and each state’s highest chance', () => {
    const { markup, facts } = handed(
      madeInputs(WORLD, '2026-12-01T12:10:00Z', { '2026-12-01': [{ school: 0, status: 0 }] }),
    );
    expect(markup).toMatch(/^<p data-at=2026-12-01T12:00Z>Tue, Dec 1, 2026, 7:00\u00a0AM EST\. /u);
    expect(markup).toContain(
      'Closings or delays are posted for today (Tue, Dec 1) in 1 state: <a href="/schools/ks/">Kansas</a> (1 district or school).',
    );
    expect(markup).toMatch(/<\/p>$/u);
    expect(facts).toMatchObject({
      v: 1,
      chance: {
        none: false,
        days: ['2026-12-01', '2026-12-02'],
        over: [
          ['KS', [60, 30]],
          ['MO', [60, 30]],
        ],
      },
    });
  });

  it('is an empty paragraph where the live files say nothing: the map fills it', () => {
    const inputs = madeInputs(WORLD, '2026-12-01T12:10:00Z', {});
    const { markup, facts } = handed({ ...inputs, closings: null, predictions: null });
    expect(markup).toBe('<p data-at=2026-12-01T12:10Z></p>');
    expect(facts).toMatchObject({ v: 1, at: null, chance: null, names: {} });
  });
});

describe('the words in the built page', () => {
  it('go in the marker’s place, and nowhere without one', () => {
    expect(withAnswer('a<!-- answer -->b', '<p>$& x</p>')).toBe('a<p>$& x</p>b');
    expect(withAnswer('a<!-- answer -->b', '')).toBe('a<!-- answer -->b');
    expect(() => withAnswer('ab', '<p>x</p>')).toThrow('no place');
  });

  it('are in no service worker: two builds with other words have one worker', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'front-answer-'));
    try {
      writeFileSync(
        path.join(root, 'index.html'),
        '<!doctype html><html lang="en"><body><!-- answer --></body></html>',
      );
      const made = async (markup: string): Promise<{ page: string; worker: string }> => {
        const front: FrontWords = { markup: '' };
        // As the school pages' plugin hands them on: at the close of the bundle.
        const pages: Plugin = {
          name: 'pages',
          closeBundle: { sequential: true, handler: () => void (front.markup = markup) },
        };
        const outDir = path.join(root, `out-${String(markup.length)}`);
        await build({
          root,
          configFile: false,
          logLevel: 'silent',
          build: { outDir },
          plugins: [
            pages,
            VitePWA({ manifest: false, workbox: { globPatterns: ['**/*.html'] } }),
            frontAnswer(front),
          ],
        });
        const read = (file: string): string => readFileSync(path.join(outDir, file), 'utf8');
        return { page: read('index.html'), worker: read('sw.js') };
      };
      const one = await made('<p>Tue: one.</p>');
      const two = await made('<p>Wed: two, longer.</p>');
      expect(one.page).toContain('<p>Tue: one.</p>');
      expect(two.page).toContain('<p>Wed: two, longer.</p>');
      expect(two.worker).toBe(one.worker);
      expect(one.worker).toContain('index.html');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('the states of the schools outside a district', () => {
  const row = (id: string, district: number | null, state: string): unknown[] => {
    const cells: unknown[] = Array.from({ length: 16 }, () => null);
    [cells[0], cells[3], cells[8]] = [id, district, state];
    return cells;
  };

  it('are one letter each, in the directory’s order, and no school in one is among them', () => {
    expect(
      packStatesOf([
        row('a', null, 'KS'),
        row('b', 0, 'MO'),
        row('c', null, 'MO'),
        row('d', null, 'KS'),
      ]),
    ).toEqual({ states: 'KSMO', schools: '010' });
    expect(() => packStatesOf([row('a', null, '')])).toThrow('no state of school a');
  });

  it('are read from the staged rows, and none from a build without data', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'private-states-'));
    try {
      const details = path.join(root, 'data/schools/details');
      mkdirSync(details, { recursive: true });
      writeFileSync(path.join(details, 'index.json'), '{"files":["0.json","1.json"]}');
      writeFileSync(path.join(details, '0.json'), JSON.stringify({ rows: [row('a', null, 'MO')] }));
      writeFileSync(path.join(details, '1.json'), JSON.stringify({ rows: [row('b', null, 'KS')] }));
      const load = (ship: boolean): unknown => {
        const plugin = privateStates('data/', { ship }) as unknown as {
          configResolved: (config: { publicDir: string }) => void;
          load: (id: string) => unknown;
        };
        plugin.configResolved({ publicDir: root });
        return plugin.load('\0virtual:snowlight/private-states');
      };
      expect(load(true)).toBe(
        'export const PRIVATE_STATES = "MOKS";\nexport const PRIVATE_SCHOOLS = "01";\n',
      );
      expect(load(false)).toContain('PRIVATE_SCHOOLS = ""');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
