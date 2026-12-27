/**
 * What the pages say across a state and near a place (src/pages/posted.ts and the pages that show
 * it), over a made-up directory and made-up days (fixtures/made-up.ts).
 */
import { describe, expect, it } from 'vitest';

import { buildPages } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { NEAR_COUNT, NEAR_LISTED_MOST, NEAR_ON_SCHOOL } from '../src/pages/near';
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
    .replace(/<\/?(?:h\d|p|li|dt|dd)\b[^>]*>/gu, '\n')
    .replace(/<[^>]+>/gu, '')
    .replace(/&amp;/gu, '&')
    .replace(/\u00a0/gu, ' ')
    .split('\n')
    .filter((line) => line !== '');
}

/** What a page has under `heading`, to the next heading of its kind, with the heading. */
function section(html: string, heading: string): string {
  const start = html.indexOf(`<h2>${heading}</h2>`);
  if (start === -1) throw new Error(`no section ${heading}`);
  return /^<h2>.*?(?=<h2>|<section>|<\/section>|<\/main>)/u.exec(html.slice(start))?.[0] ?? '';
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
    const links = [...section(html, 'What’s closed').matchAll(/href="?([^">]+)"?>/gu)].map(
      (m) => m[1],
    );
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

  it('gives its own address in its data, as /schools/ and its private schools’ page do', () => {
    const files = small({});
    for (const [file, html] of files) {
      if (!file.endsWith('index.html')) continue;
      const data = JSON.parse(
        /<script type="application\/ld\+json">(.*?)<\/script>/u.exec(html)?.[1] ?? '{}',
      ) as { url?: string };
      const list = ['schools/', 'schools/ks/', 'schools/ks/private/'].find(
        (address) => file === `${address}index.html`,
      );
      expect(data.url, file).toBe(
        list === undefined ? undefined : `https://snowlightmap.com/${list}`,
      );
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

/**
 * Eleven districts in a row along a road, ten miles or so apart, from Kansas into Missouri, each
 * with one school; a charter school's own district and an online one beside the first; a private
 * school at the state line; and one far away.
 */
const ROAD: World = {
  districts: [
    ...Array.from({ length: 11 }, (_, i) => ({
      id: `${i < 5 ? '20' : '29'}${String(i + 1).padStart(5, '0')}`,
      name: `Mile ${String(i)} District`,
    })),
    { id: '2000050', name: 'Lantern Charter' },
    { id: '2000051', name: 'Harbor Online' },
    { id: '2000099', name: 'Far Prairie' },
  ],
  schools: [
    ...Array.from({ length: 11 }, (_, i) => ({
      name: `Mile ${String(i)} School`,
      district: i,
      lon: -95.4 + 0.185 * i,
      lat: 39,
    })),
    { name: 'Lantern Charter School', district: 11, lon: -95.39, lat: 39, charter: true },
    { name: 'Harbor Online School', district: 12, lon: -95.38, lat: 39, virtual: true },
    { name: 'Far Prairie School', district: 13, lon: -101.5, lat: 39 },
    { name: 'State Line Academy', district: null, lon: -94.59, lat: 39 },
  ],
};

const road = (
  days: Readonly<Record<string, readonly MadeRow[]>>,
  change: Partial<RawInputs> = {},
): Map<string, string> => build({ ...madeInputs(ROAD, MORNING, days), ...change });

const nearIn = (html: string): string[] => lines(section(html, 'Near here'));
const nearNames = (html: string): string[] =>
  nearIn(html)
    .filter((line) => line.includes(' mi'))
    .map((line) => line.split(' · ')[0] ?? '');

describe('a district’s and a school’s page say what is closed near here', () => {
  it('names the 8 nearest districts, across the state line, each linked, and says none is closed', () => {
    const files = road({});
    const html = page(files, 'districts/ks/mile-4');
    expect(nearIn(html)).toEqual([
      'Near here',
      'Mile 3 District · 9.9 mi',
      'Mile 5 District · MO · 9.9 mi',
      'Mile 2 District · 20 mi',
      'Mile 6 District · MO · 20 mi',
      'Mile 1 District · 30 mi',
      'Mile 7 District · MO · 30 mi',
      'Mile 0 District · 40 mi',
      'Mile 8 District · MO · 40 mi',
      'Nothing posted for these districts for Tue, Dec 1 or Wed, Dec 2.',
    ]);
    for (const [, href] of section(html, 'Near here').matchAll(/href="?([^">]+)"?>/gu)) {
      expect(files.has(`${(href ?? '').slice(1)}index.html`), href).toBe(true);
    }
    // From the other side the Kansas ones carry their state.
    expect(nearIn(page(files, 'districts/mo/mile-5'))).toContain('Mile 4 District · KS · 9.9 mi');
    // Under the page's own status and chance.
    expect(html.indexOf('Latest status')).toBeLessThan(html.indexOf('Near here'));
  });

  it('says what is posted for each, and when it was read', () => {
    const files = road({
      [TODAY]: [
        { school: 5, status: 0, reason: 0 },
        { school: 8, status: 1, shift: 120 },
      ],
      [TOMORROW]: [{ school: 5, status: 1 }],
    });
    expect(nearIn(page(files, 'districts/ks/mile-4'))).toEqual([
      'Near here',
      'Mile 3 District · 9.9 mi',
      'Mile 5 District · MO · 9.9 mi · Closed Tue, Dec 1 · Winter storm; Delayed start Wed, Dec 2',
      'Mile 2 District · 20 mi',
      'Mile 6 District · MO · 20 mi',
      'Mile 1 District · 30 mi',
      'Mile 7 District · MO · 30 mi',
      'Mile 0 District · 40 mi',
      'Mile 8 District · MO · 40 mi · Delayed start Tue, Dec 1 · 2-hour delay',
      'No closing, delay or remote day posted for the others.',
      'Updated Tue, Dec 1, 6:00 AM CST',
    ]);
    // A school's page: the four nearest, and any more of the eight with something posted.
    expect(nearNames(page(files, 'schools/ks/mile-4'))).toEqual([
      'Mile 3 District',
      'Mile 5 District',
      'Mile 2 District',
      'Mile 6 District',
      'Mile 8 District',
    ]);
    // A private school's is measured from the school itself.
    expect(nearNames(page(files, 'schools/ks/state-line-academy'))).toEqual([
      'Mile 4 District',
      'Mile 5 District',
      'Mile 3 District',
      'Mile 6 District',
      'Mile 8 District',
    ]);
  });

  it('keeps a school’s page to the four nearest in a storm so wide the site would grow too large', () => {
    const world: World = {
      districts: [...ROAD.districts, { id: '2000100', name: 'Wide Plains' }],
      schools: [
        ...ROAD.schools,
        ...Array.from({ length: NEAR_LISTED_MOST }, (_, i) => ({
          name: `Wide Plains ${String(i)}`,
          district: 14,
          lon: -100,
        })),
      ],
    };
    const rows = world.schools.slice(15).map((_, i): MadeRow => ({ school: i + 15, status: 0 }));
    const files = build(
      madeInputs(world, MORNING, { [TODAY]: [{ school: 8, status: 0 }, ...rows] }),
    );
    expect(nearNames(page(files, 'schools/ks/mile-4'))).toHaveLength(NEAR_ON_SCHOOL);
    expect(nearNames(page(files, 'districts/ks/mile-4'))).toHaveLength(NEAR_COUNT);
  }, 30_000);

  it('gives names and links alone where the live files are missing, old or another directory’s', () => {
    const days = { [TODAY]: [{ school: 5, status: 0 as const }] };
    const { closings } = madeInputs(ROAD, MORNING, days);
    for (const change of [
      { closings: null },
      { builtAt: new Date('2026-12-01T13:31:00Z') },
      { closings: { ...(closings as object), directory: { generated_on: '2025-01-01' } } },
      {
        closings: {
          ...(closings as object),
          directory: { generated_on: '2026-10-15', schools: 15, districts: 14 },
        },
      },
    ]) {
      const html = page(road(days, change), 'districts/ks/mile-4');
      expect(nearIn(html)).toHaveLength(9);
      expect(section(html, 'Near here')).not.toMatch(/Closed|posted|Updated/u);
      expect(section(html, 'Latest status')).toContain('The latest status is on the live map.');
    }
  });

  it('moves no page’s lastmod for a closing near it, only the closed one’s own pages and its state’s', () => {
    let kept: unknown = null;
    const changed = (days: Readonly<Record<string, readonly MadeRow[]>>): string[] => {
      let paths: string[] = [];
      road(days, {
        seen: kept,
        keep: (seen, pages) => {
          kept = JSON.parse(JSON.stringify(seen));
          paths = pages.map(({ path }) => path);
        },
      });
      return paths.sort();
    };
    expect(changed({})).toEqual([]);
    const own = [
      '/districts/mo/mile-5-district-2900006/',
      '/schools/mo/',
      `/schools/mo/mile-5-school-${idsOf(ROAD)[5] ?? ''}/`,
    ];
    expect(changed({ [TODAY]: [{ school: 5, status: 0 }] })).toEqual(own);
    expect(changed({ [TODAY]: [{ school: 5, status: 0 }] })).toEqual([]);
    expect(changed({})).toEqual(own);
  });

  it('puts a charter or online school’s own district last, where too few others are near', () => {
    const files = road({});
    // Eight others within reach: neither is named, though both are nearest.
    expect(nearNames(page(files, 'districts/ks/mile-0'))).not.toContain('Lantern Charter');
    // Nothing within 100 miles: no section.
    expect(page(files, 'districts/ks/far-prairie')).not.toContain('Near here');
    const few: World = {
      districts: ROAD.districts.slice(0, 3).concat(ROAD.districts[11] ?? []),
      schools: ROAD.schools
        .slice(0, 3)
        .concat({ name: 'Lantern Charter School', district: 3, lon: -95.39, charter: true }),
    };
    const near = page(build(madeInputs(few, MORNING, {})), 'districts/ks/mile-0');
    expect(nearNames(near)).toEqual(['Lantern Charter', 'Mile 1 District', 'Mile 2 District']);
  });

  it('has no such section without the schools’ places', () => {
    for (const html of road({}, { points: null }).values()) expect(html).not.toContain('Near here');
  });

  it('gives the district its own status, and its schools’ where they differ', () => {
    const files = small({
      [TODAY]: [
        { school: 0, status: 0 },
        { school: 1, status: 0 },
        { school: 3, status: 1 },
      ],
    });
    const alder = page(files, 'districts/ks/alder');
    expect(lines(section(alder, 'Latest status'))).toEqual([
      'Latest status',
      'Closed Tue, Dec 1',
      'No closing, delay or remote day posted for Wed, Dec 2.',
      'Updated Tue, Dec 1, 6:00 AM CST',
    ]);
    expect(section(alder, 'Schools in Alder Valley')).not.toContain('Closed');
    const birch = page(files, 'districts/ks/birch');
    expect(lines(section(birch, 'Latest status'))[1]).toBe(
      'Delayed start Tue, Dec 1 · 1 of 2 schools',
    );
    expect(lines(section(birch, 'Schools in Birch Creek'))).toEqual([
      'Schools in Birch Creek',
      'Birch Elementary · Exampleton · Delayed start Tue, Dec 1',
      'Birch High · Exampleton',
    ]);
  });
});

describe('every page is a few clicks from the list of states', () => {
  it('reaches each district and school in four at most', () => {
    const files = road({});
    const clicks = new Map([['schools/index.html', 0]]);
    for (const [file, n] of clicks) {
      for (const [, href] of (files.get(file) ?? '').matchAll(
        /<a href="?\/([^">?]+\/)(?:\?[^">]*)?"?>/gu,
      )) {
        const next = `${href ?? ''}index.html`;
        if (!clicks.has(next)) clicks.set(next, n + 1);
      }
    }
    const pages = [...files.keys()].filter((file) => file.endsWith('index.html'));
    expect(pages.length).toBeGreaterThan(30);
    for (const file of pages) expect(clicks.get(file), file).toBeLessThanOrEqual(4);
  });
});

/** A page's first sentence: under its name, and on a school's or a district's page what it is. */
const answerIn = (html: string): string | null =>
  /<h1>[^<]*<\/h1>(?:<p class=answer>|<p>(?:[^<]|<a |<\/a>)*<\/p><p>)([^<]*)<\/p>/u
    .exec(html)?.[1]
    ?.replace(/\u00a0/gu, ' ') ?? null;
const head = (html: string, tag: 'title' | 'h1'): string =>
  new RegExp(`<${tag}>(.*?)</${tag}>`, 'u').exec(html)?.[1] ?? '';

describe('titles and first sentences answer the question', () => {
  const storm = small({
    [TODAY]: [
      { school: 0, status: 0 },
      { school: 1, status: 0 },
      { school: 3, status: 1 },
      { school: 5, status: 2 },
    ],
    [TOMORROW]: [
      { school: 3, status: 3 },
      { school: 4, status: 3 },
    ],
  });

  it('says of a district and a school whether they are closed, with the day', () => {
    expect(answerIn(page(storm, 'districts/ks/alder'))).toBe(
      'Alder Valley is closed Tue, Dec 1. It has no closing, delay or remote day posted for Wed, Dec 2.',
    );
    expect(answerIn(page(storm, 'districts/ks/birch'))).toBe(
      '1 of 2 schools in Birch Creek has a delayed start Tue, Dec 1. It has an early dismissal Wed, Dec 2.',
    );
    expect(answerIn(page(storm, 'schools/ks/alder-high'))).toBe('Alder High is closed Tue, Dec 1.');
    expect(answerIn(page(storm, 'schools/ks/cedar-hill'))).toBe(
      'Cedar Hill Academy has a remote day Tue, Dec 1.',
    );
    expect(answerIn(page(small({}), 'districts/ks/alder'))).toBe(
      'Alder Valley has no closing, delay or remote day posted for Tue, Dec 1 or Wed, Dec 2.',
    );
    // The first sentence of its page, above its status and everything else.
    const html = page(storm, 'districts/ks/alder');
    expect(html.indexOf('Alder Valley is closed Tue')).toBeLessThan(html.indexOf('<h2>'));
  });

  it('counts a state’s districts and schools for each day', () => {
    expect(answerIn(storm.get('schools/ks/index.html') ?? '')).toBe(
      'On Tue, Dec 1, 2 school districts and 1 school in Kansas have a closing, delay or remote day posted. ' +
        'On Wed, Dec 2, 1 school district in Kansas has a closing, delay or remote day posted.',
    );
    expect(answerIn(storm.get('schools/ks/private/index.html') ?? '')).toBe(
      'On Tue, Dec 1, 1 private school in Kansas has a closing, delay or remote day posted. ' +
        'No private school in Kansas has a closing, delay or remote day posted for Wed, Dec 2.',
    );
    expect(answerIn(small({}).get('schools/ks/index.html') ?? '')).toBe(
      'No school in Kansas has a closing, delay or remote day posted for Tue, Dec 1 or Wed, Dec 2.',
    );
  });

  it('answers nothing without the live files, nor from old ones', () => {
    for (const change of [{ closings: null }, { builtAt: new Date('2026-12-01T13:31:00Z') }]) {
      for (const [file, html] of small({ [TODAY]: [{ school: 0, status: 0 }] }, change)) {
        expect(answerIn(html), file).toBeNull();
      }
    }
  });

  it('names the town and the state in a district’s title, and never “school” twice', () => {
    const world: World = {
      districts: [
        { id: '2000001', name: 'Alder Valley' },
        { id: '2000002', name: 'Birch Creek Schools' },
        { id: '2000003', name: 'Clover Unified' },
      ],
      schools: [
        { name: 'One', district: 0, city: 'Fernside', county: 'Aspen County' },
        { name: 'Two', district: 0, city: 'Fernside', county: 'Beech County' },
        { name: 'Three', district: 0, city: 'Elmwick', county: 'Aspen County' },
        { name: 'Four', district: 1, city: 'Birch Creek' },
        { name: 'Five', district: 2, city: 'Clover' },
      ],
    };
    const files = build(madeInputs(world, MORNING, { [TODAY]: [{ school: 3, status: 0 }] }));
    const alder = page(files, 'districts/ks/alder');
    expect(head(alder, 'title')).toBe(
      'Alder Valley, Fernside, KS: school closings today and tomorrow, snow day chance | Snowlight',
    );
    expect(alder).toContain('School district in Fernside, KS');
    expect(lines(section(alder, 'About the district'))).toEqual([
      'About the district',
      'Towns',
      'Elmwick, Fernside',
      'Counties',
      'Aspen County, Beech County',
    ]);
    const birch = page(files, 'districts/ks/birch');
    expect(head(birch, 'title')).toBe(
      'Birch Creek Schools, KS: closings today and tomorrow, snow day chance | Snowlight',
    );
    expect(answerIn(birch)).toBe(
      'Birch Creek Schools are closed Tue, Dec 1. They have no closing, delay or remote day posted for Wed, Dec 2.',
    );
    expect(head(page(files, 'districts/ks/clover'), 'title')).toMatch(/^Clover Unified, KS: /u);
  });

  it('says the words people type on the states’ pages and on /schools/, with no date in any title', () => {
    const state = storm.get('schools/ks/index.html') ?? '';
    expect(head(state, 'title')).toBe('School closings in Kansas today and tomorrow | Snowlight');
    expect(head(state, 'h1')).toBe('School closings in Kansas');
    const list = storm.get('schools/index.html') ?? '';
    expect(head(list, 'title')).toBe('School closings near you, state by state | Snowlight');
    expect(head(list, 'h1')).toBe('School closings near you');
    for (const [file, html] of storm) {
      if (file.endsWith('.html')) expect(head(html, 'title'), file).not.toMatch(/Dec|202\d/u);
    }
  });

  it('puts one button to /?near at the top of /schools/ and of each state', () => {
    const button = '<a href=/?near>Show my area</a>';
    for (const file of ['schools/index.html', 'schools/ks/index.html']) {
      const html = storm.get(file) ?? '';
      expect(html.split(button), file).toHaveLength(2);
      expect(html.indexOf(button), file).toBeLessThan(html.indexOf('<section>'));
    }
    const list = storm.get('schools/index.html') ?? '';
    expect(list.indexOf(button)).toBeLessThan(list.indexOf('href=/schools/ks/'));
  });
});
