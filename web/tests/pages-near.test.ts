/**
 * What the pages say across a state and near a place (src/pages/posted.ts and the pages that show
 * it), over a made-up directory and made-up days (fixtures/made-up.ts).
 */
import { describe, expect, it } from 'vitest';

import { buildPages } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { LIST_WHOLE, saidDays } from '../src/pages/posted';
import { idsOf, madeInputs } from './fixtures/made-up';
import type { MadeRow, World } from './fixtures/made-up';

/** 6:10 AM in Kansas on Tuesday, Dec 1; the live files are of 6:00. */
const MORNING = '2026-12-01T12:10:00Z';
const TODAY = '2026-12-01';
const TOMORROW = '2026-12-02';

function build(inputs: RawInputs): Map<string, string> {
  const files = new Map<string, string>();
  buildPages(inputs, (file, text) => files.set(file, text));
  return files;
}

function page(files: Map<string, string>, start: string): string {
  const found = [...files].find(([file]) => file.startsWith(start) && file.endsWith('index.html'));
  if (found === undefined) throw new Error(`no page at ${start}`);
  return found[1];
}

/** A piece of markup as its lines read: one for each heading, paragraph and list item. */
function lines(html: string): string[] {
  return html
    .replace(/<\/(?:h\d|p|li|dt|dd)>/gu, '\n')
    .replace(/<[^>]+>/gu, '')
    .replace(/&amp;/gu, '&')
    .replace(/\u00a0/gu, ' ')
    .split('\n')
    .filter((line) => line !== '');
}

/** The section of a page under `heading`. */
function section(html: string, heading: string): string {
  const found = [...html.matchAll(/<section>.*?<\/section>/gu)].find(([text]) =>
    text.includes(`<h2>${heading}</h2>`),
  );
  if (found === undefined) throw new Error(`no section ${heading}`);
  return found[0];
}

/** Two districts of three schools (one online) and two, and a private school, all in Kansas. */
const SMALL: World = {
  districts: [
    { id: '2000001', name: 'Alder Valley' },
    { id: '2000002', name: 'Birch Creek' },
  ],
  schools: [
    { name: 'Alder Elementary', district: 0 },
    { name: 'Alder High', district: 0 },
    { name: 'Alder Online Academy', district: 0, virtual: true },
    { name: 'Birch Elementary', district: 1 },
    { name: 'Birch High', district: 1 },
    { name: 'Cedar Hill Academy', district: null },
  ],
};

const small = (
  days: Readonly<Record<string, readonly MadeRow[]>>,
  change: Partial<RawInputs> = {},
): Map<string, string> => build({ ...madeInputs(SMALL, MORNING, days), ...change });

const closedIn = (files: Map<string, string>): string[] =>
  lines(section(files.get('schools/ks/index.html') ?? '', 'What’s closed'));

describe('a state’s page says what is closed', () => {
  it('says so in a line a day where nothing is posted, with the time it was read', () => {
    expect(closedIn(small({}))).toEqual([
      'What’s closed',
      'No closing, delay or remote day posted for Tue, Dec 1.',
      'No closing, delay or remote day posted for Wed, Dec 2.',
      'Updated Tue, Dec 1, 6:00 AM CST',
    ]);
  });

  it('gives each district and private school with its status and its page, by day', () => {
    const files = small({
      [TODAY]: [
        { school: 0, status: 0, reason: 0 },
        { school: 1, status: 0, reason: 0 },
        { school: 3, status: 1, shift: 120 },
        { school: 5, status: 2 },
      ],
      [TOMORROW]: [
        { school: 3, status: 0 },
        { school: 4, status: 3, shift: 60 },
      ],
    });
    expect(closedIn(files)).toEqual([
      'What’s closed',
      'Tue, Dec 1',
      // The online school of it is not counted: the closing is the whole district's.
      'Alder Valley · Closed · Winter storm',
      'Birch Creek · Delayed start · 1 of 2 schools · 2-hour delay',
      'Cedar Hill Academy · Remote learning',
      'Wed, Dec 2',
      'Birch Creek · Closed · 1 of 2 schools; Early dismissal · 1 of 2 schools · 1 hour early',
      'Updated Tue, Dec 1, 6:00 AM CST',
    ]);
    const html = files.get('schools/ks/index.html') ?? '';
    // Before the list of districts, each linked.
    expect(html.indexOf('What’s closed')).toBeLessThan(html.indexOf('<h2>Districts</h2>'));
    const links = [...section(html, 'What’s closed').matchAll(/href="([^"]+)"/gu)].map((m) => m[1]);
    expect(links).toEqual([
      '/districts/ks/alder-valley-2000001/',
      '/districts/ks/birch-creek-2000002/',
      `/schools/ks/cedar-hill-academy-${idsOf(SMALL)[5] ?? ''}/`,
      '/districts/ks/birch-creek-2000002/',
    ]);
    for (const link of links) expect(files.has(`${(link ?? '').slice(1)}index.html`)).toBe(true);
    // Its private schools' page says theirs alone.
    expect(
      lines(section(files.get('schools/ks/private/index.html') ?? '', 'What’s closed')),
    ).toEqual([
      'What’s closed',
      'Tue, Dec 1',
      'Cedar Hill Academy · Remote learning',
      'No closing, delay or remote day posted for Wed, Dec 2.',
      'Updated Tue, Dec 1, 6:00 AM CST',
    ]);
  });

  it('points to the live map where the live files are missing, old or another directory’s', () => {
    const inputs = madeInputs(SMALL, MORNING, { [TODAY]: [{ school: 0, status: 0 }] });
    const other = { ...(inputs.closings as object), directory: { generated_on: '2025-01-01' } };
    for (const change of [
      { closings: null },
      { predictions: null },
      { closings: other },
      {
        closings: { ...other, directory: { generated_on: '2026-10-15', schools: 6, districts: 2 } },
      },
      { builtAt: new Date('2026-12-01T13:31:00Z') },
    ]) {
      expect(closedIn(build({ ...inputs, ...change }))).toEqual([
        'What’s closed',
        'What is closed is on the live map.',
      ]);
    }
  });

  it('names the next school day over a weekend, and any later day something is posted for', () => {
    expect(saidDays('2026-12-03')).toEqual(['2026-12-03', '2026-12-04']);
    expect(saidDays('2026-12-04')).toEqual(['2026-12-04', '2026-12-07']);
    expect(saidDays('2026-12-05')).toEqual(['2026-12-07']);
    expect(saidDays('2026-12-06')).toEqual(['2026-12-07']);
    const files = build(
      madeInputs(SMALL, '2026-12-04T12:10:00Z', {
        '2026-12-07': [{ school: 5, status: 0 }],
        '2026-12-09': [{ school: 5, status: 1 }],
        // A day already over says nothing.
        '2026-12-03': [{ school: 5, status: 0 }],
      }),
    );
    expect(closedIn(files)).toEqual([
      'What’s closed',
      'No closing, delay or remote day posted for Fri, Dec 4.',
      'Mon, Dec 7',
      'Cedar Hill Academy · Closed',
      'Wed, Dec 9',
      'Cedar Hill Academy · Delayed start',
      'Updated Fri, Dec 4, 6:00 AM CST',
    ]);
  });

  it('lists 400 closings whole, by county', () => {
    const counties = ['Aspen County', 'Beech County', 'Clover County', 'Dogwood County'];
    const world: World = {
      districts: Array.from({ length: 400 }, (_, i) => ({
        id: `20${String(i).padStart(5, '0')}`,
        name: `Made-up District ${String(i).padStart(3, '0')}`,
      })),
      schools: Array.from({ length: 400 }, (_, i) => ({
        name: `Made-up School ${String(i)}`,
        district: i,
        county: counties[i % 4] ?? '',
      })),
    };
    const rows = world.schools.map((_, school): MadeRow => ({ school, status: 0 }));
    const text = section(
      build(madeInputs(world, MORNING, { [TODAY]: rows })).get('schools/ks/index.html') ?? '',
      'What’s closed',
    );
    expect(text.match(/<li>/gu)).toHaveLength(400);
    expect([...text.matchAll(/<h4>(.*?)<\/h4>/gu)].map((m) => m[1])).toEqual(counties);
    // The most that stand in one run, and one more.
    for (const [n, groups] of [
      [LIST_WHOLE, 0],
      [LIST_WHOLE + 1, 4],
    ] as const) {
      const some = section(
        build(madeInputs(world, MORNING, { [TODAY]: rows.slice(0, n) })).get(
          'schools/ks/index.html',
        ) ?? '',
        'What’s closed',
      );
      expect(some.match(/<li>/gu)).toHaveLength(n);
      expect(some.match(/<h4>/gu) ?? []).toHaveLength(groups);
    }
  });

  it('keeps people on it: only a school’s and a district’s page go on to the map', () => {
    const files = small({});
    for (const file of [
      'schools/index.html',
      'schools/ks/index.html',
      'schools/ks/private/index.html',
    ])
      expect(files.get(file), file).not.toContain('location.replace');
    expect(page(files, 'districts/ks/alder')).toContain('location.replace("/?district=2000001")');
  });
});
