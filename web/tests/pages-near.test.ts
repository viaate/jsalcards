/**
 * What the pages say across a state and near a place (src/pages/posted.ts and the pages that show
 * it), over a made-up directory and made-up days (fixtures/made-up.ts).
 */
import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import { listFormat, pagesCopy, stateFormat } from '../src/copy-pages';
import { copy, STATUS_KEYS } from '../src/copy';
import { buildPages, PAGE_CSS } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { NEAR_COUNT, NEAR_LISTED_MOST, NEAR_ON_SCHOOL } from '../src/pages/near';
import { LIST_WHOLE, saidDays } from '../src/pages/posted';
import { listName } from '../src/pages/render';
import { idsOf, madeInputs } from './fixtures/made-up';
import type { MadeRow, World } from './fixtures/made-up';

/** The house style, a plain Node module (scripts/check-copy.mjs). */
const { problems } = createRequire(import.meta.url)('../scripts/check-copy.mjs') as {
  problems: (text: string) => string[];
};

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

/** A piece of markup as its lines read: one for each heading, paragraph, list item and fold. */
function lines(html: string): string[] {
  return html
    .replace(/<\/?(?:h\d|p|li|dt|dd|summary)\b[^>]*>/gu, '\n')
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

/** A page's own part, without its header, breadcrumb and footer. */
const mainOf = (html: string): string => /<main[^>]*>.*<\/main>/u.exec(html)?.[0] ?? '';

/** What a list page says above what it folds away at its end. */
const topOf = (html: string): string[] => lines(mainOf(html).split('<section class=all>')[0] ?? '');

/** A row of a name alone in a state's long lists: it ends with a pause nobody sees (nameRow). */
const alone = (name: string): string => `${name}, `;

/** What it folds away there. */
const allOf = (html: string): string[] => lines(mainOf(html).split('<section class=all>')[1] ?? '');

/** A list's rows for the days something is posted for, with the headings of the days. */
const postedOf = (html: string): string[] => {
  const top = topOf(html);
  // Under the name of the page, its sentence, the time, a state's few lines (stateLines), the
  // button, which every state's page has, and how to ask about one school.
  const button = top.indexOf('Show my area');
  return top.slice(button === -1 ? 3 : button + 2);
};

/** A state's own lines under its time (render.ts stateLines), which have a test of their own. */
const STATE_LINE =
  / closed .*, posted by |^Snowlight has found nothing |^Some closings can be |^Highest snow day /u;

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

const KANSAS = 'schools/ks/index.html';
const KANSAS_PRIVATE = 'schools/ks/private/index.html';
/** Before what is posted, a state's page has its lists by one letter, folded away. */
const LETTERS = 'Schools and districts by the first letter';
/** A page without that row, which has a test of its own: the tests here are about what is posted. */
const htmlOf = (files: Map<string, string>, file: string): string =>
  (files.get(file) ?? '').replace(
    new RegExp(`<details><summary>[^/]*${LETTERS}<.*?</details>`, 'u'),
    '',
  );

/** Four hundred districts of one school each, in four counties. */
const COUNTIES = ['Aspen County', 'Beech County', 'Clover County', 'Dogwood County'];
const wide = (county: (i: number) => string | null): World => ({
  districts: Array.from({ length: 400 }, (_, i) => ({
    id: `20${String(i).padStart(5, '0')}`,
    name: `Made-up District ${String(i).padStart(3, '0')}`,
  })),
  schools: Array.from({ length: 400 }, (_, i) => ({
    name: `Made-up School ${String(i)}`,
    district: i,
    county: county(i),
  })),
});
const WIDE = wide((i) => COUNTIES[i % 4] ?? null);
const closedAt = (n: number): MadeRow[] =>
  Array.from({ length: n }, (_, school) => ({ school, status: 0 }));

/** Under what is closed: how to ask about one school (docs/ask.md), on a state's page and on /schools/. */
const ASK_KANSAS =
  'Ask about one school in Kansas. Put its name at the end of this address: https://api.snowlightmap.com/ask?state=ks&q= with a plus sign for each space. Or open the list with the first two letters of its name. For example: https://api.snowlightmap.com/ask?state=ks&q=Alder+Elementary+Exampleton';
const ASK_ANY =
  'Ask about one school. Put its name and state at the end of this address: https://api.snowlightmap.com/ask?q= with a plus sign for each space. For example: https://api.snowlightmap.com/ask?q=Hollywood+Senior+High+Los+Angeles+CA';
/** The first of what a state's page folds away: its lists by name (tests/name-lists.test.ts). */
const NAMES = 'Schools by the first two letters of their names';

describe('a state’s page says what is closed', () => {
  it('is one sentence, its time, the button and what it folds away where nothing is posted', () => {
    const files = small({});
    expect(lines(mainOf(htmlOf(files, KANSAS)))).toEqual([
      'School closings and delays in Kansas',
      'No closings or delays posted for Tue, Dec 1.',
      // The day after which a copy is old, once, here and not after the chance.
      'Updated Tue, Dec 1, 6:00 AM CST. After Tue, Dec 1, this copy is old: open this page again.',
      'Some closings can be missing, and more can be posted at any time.',
      'Highest snow day chance in Kansas: 60% Tue, Dec 1, in Alder Valley.',
      'Show my area',
      ASK_KANSAS,
      NAMES,
      'AL BI CE',
      'All districts, 2',
      alone('Alder Valley'),
      alone('Birch Creek'),
      'Private schools, 1',
      'Snow day chances',
    ]);
    expect(lines(mainOf(htmlOf(files, KANSAS_PRIVATE)))).toEqual([
      'Private school closings in Kansas',
      'No private school closings or delays posted for Tue, Dec 1.',
      'Updated Tue, Dec 1, 6:00 AM CST. After Tue, Dec 1, this copy is old: open this page again.',
      'All private schools, 1',
      'Cedar Hill Academy, Exampleton',
    ]);
    for (const file of [KANSAS, KANSAS_PRIVATE])
      expect(htmlOf(files, file)).not.toMatch(/<h2|class=day/u);
  });

  it('folds away its lists by one letter under how to ask, before the first closing', () => {
    const files = small({ [TODAY]: [{ school: 0, status: 0 }] });
    const top = topOf(files.get(KANSAS) ?? '');
    const at = top.indexOf(ASK_KANSAS);
    expect(top.slice(at)).toEqual([
      ASK_KANSAS,
      LETTERS,
      'A B C',
      'Alder Valley, 1 of 2 schools, Closed',
    ]);
    // On no other page.
    expect([...files.values()].filter((text) => text.includes(LETTERS))).toHaveLength(1);
  });

  it('names a district for the highest chance, and none for a low one, which is much the same all over', () => {
    expect(stateFormat.highest('Kansas', 0.64, '2026-12-02', 'Alder Valley')).toBe(
      'Highest snow day chance in Kansas: 64% Wed, Dec 2, in Alder Valley.',
    );
    expect(stateFormat.highest('Kansas', 0.01, '2026-12-02', null)).toBe(
      'Highest snow day chance in Kansas: 1% Wed, Dec 2.',
    );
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
    const html = htmlOf(files, KANSAS);
    expect(topOf(html)).toEqual([
      'School closings and delays in Kansas',
      '2 districts and 1 private school have closings or other changes Tue, Dec 1. ' +
        '1 district has a closing and an early dismissal Wed, Dec 2.',
      // By the earlier of the days it speaks of: its closings are Tuesday's.
      'Updated Tue, Dec 1, 6:00 AM CST. After Tue, Dec 1, this copy is old: open this page again.',
      '1 district closed and 1 delayed Tue, Dec 1, posted by 6:00 AM CST. A district counts when at least half of its schools have it.',
      'Snowlight has found nothing so far for the other schools and districts in Kansas. Some closings can be missing, and more can be posted at any time.',
      // Of a day it is not closed for: Tuesday is decided.
      'Highest snow day chance in Kansas: 30% Wed, Dec 2, in Alder Valley.',
      'Show my area',
      ASK_KANSAS,
      'Tue, Dec 1',
      // The online school of it is not counted: the closing is the whole district's.
      'Alder Valley, Closed',
      'Birch Creek, 1 of 2 schools, 2-hour delay',
      'Cedar Hill Academy, Exampleton, Remote',
      'Wed, Dec 2',
      'Birch Creek, 1 of 2 closed, 1 of 2 out early',
    ]);
    const links = [
      ...(html.split('<section class=all>')[0] ?? '').matchAll(/<li><a href=([^>]+)>/gu),
    ].map((m) => m[1]);
    expect(links).toEqual([
      '/schools/',
      '/districts/ks/alder-valley-2000001/',
      '/districts/ks/birch-creek-2000002/',
      `/schools/ks/cedar-hill-academy-${idsOf(SMALL)[5] ?? ''}/`,
      '/districts/ks/birch-creek-2000002/',
    ]);
    for (const link of links) expect(files.has(`${(link ?? '').slice(1)}index.html`)).toBe(true);
    // Its private schools' page says theirs alone, and the day is in its sentence.
    const privates = htmlOf(files, KANSAS_PRIVATE);
    expect(topOf(privates)).toEqual([
      'Private school closings in Kansas',
      '1 private school has a remote day Tue, Dec 1.',
      'Updated Tue, Dec 1, 6:00 AM CST. After Tue, Dec 1, this copy is old: open this page again.',
      'Cedar Hill Academy, Exampleton, Remote',
    ]);
    expect(privates).toMatch(
      /<section class=day aria-label="Tue, Dec.1"><ul class=rows role=list>/u,
    );
  });

  it('says the same in the list of every district and private school, with its day', () => {
    const files = small({
      [TODAY]: [
        { school: 0, status: 0 },
        { school: 1, status: 0 },
        { school: 5, status: 1, shift: 120 },
      ],
      [TOMORROW]: [
        { school: 0, status: 1 },
        { school: 3, status: 0 },
        { school: 5, status: 0 },
      ],
    });
    // The first day each has something for, and how much of a district; the rest by name alone.
    expect(allOf(htmlOf(files, KANSAS))).toEqual([
      NAMES,
      'AL BI CE',
      'All districts, 2',
      'Alder Valley, Tue, Dec 1, Closed',
      'Birch Creek, 1 of 2 schools · Wed, Dec 2, Closed',
      'Private schools, 1',
      'Snow day chances',
    ]);
    expect(allOf(htmlOf(files, KANSAS_PRIVATE))).toEqual([
      'All private schools, 1',
      'Cedar Hill Academy, Exampleton · Tue, Dec 1, 2-hour delay',
    ]);
    // In the evening, the next day's: a day that is over is no answer.
    const evening = build(
      madeInputs(SMALL, '2026-12-01T21:00:00Z', {
        [TODAY]: [
          { school: 0, status: 0 },
          { school: 3, status: 0 },
        ],
        [TOMORROW]: [
          { school: 3, status: 1 },
          { school: 4, status: 1 },
        ],
      }),
    );
    expect(allOf(htmlOf(evening, KANSAS))).toEqual([
      NAMES,
      'AL BI CE',
      'All districts, 2',
      alone('Alder Valley'),
      'Birch Creek, Wed, Dec 2, Delayed',
      'Private schools, 1',
      'Snow day chances',
    ]);
  });

  it('tells two schools of one name apart by their towns, and two districts', () => {
    const world: World = {
      districts: [
        { id: '2000001', name: 'Pine Gate' },
        { id: '2000002', name: 'Pine Gate' },
        { id: '2000003', name: 'Oak Hollow' },
      ],
      schools: [
        { name: 'One', district: 0, city: 'Fernside' },
        { name: 'Two', district: 1, city: 'Elmwick' },
        { name: 'Three', district: 1, city: 'Elmwick' },
        { name: 'Four', district: 2, city: 'Birchford' },
        { name: 'Pine Gate Academy', district: null, city: 'Fernside' },
        { name: 'Pine Gate Academy', district: null, city: 'Elmwick' },
      ],
    };
    const files = build(
      madeInputs(world, MORNING, {
        [TODAY]: [1, 3, 4, 5].map((school) => ({ school, status: 0 })),
      }),
    );
    expect(postedOf(htmlOf(files, KANSAS)).sort()).toEqual([
      'Oak Hollow, Closed',
      'Pine Gate Academy, Elmwick, Closed',
      'Pine Gate Academy, Fernside, Closed',
      'Pine Gate, Elmwick · 1 of 2 schools, Closed',
    ]);
    expect(allOf(htmlOf(files, KANSAS)).slice(3, 6).sort()).toEqual([
      'Oak Hollow, Tue, Dec 1, Closed',
      'Pine Gate, Elmwick · 1 of 2 schools · Tue, Dec 1, Closed',
      'Pine Gate, Fernside',
    ]);
  });

  it('colors each status and says it in words, whatever its color', () => {
    const html = htmlOf(
      small({
        [TODAY]: [
          { school: 0, status: 0 },
          { school: 1, status: 1 },
          { school: 3, status: 3 },
          { school: 4, status: 3 },
          { school: 5, status: 2 },
        ],
      }),
      KANSAS,
    );
    const top = mainOf(html).split('<section class=all>')[0] ?? '';
    const rows = [...top.matchAll(/<b class=(\w+)>(.*?)<\/b>/gu)];
    expect(rows.map(([, name, text]) => [name, lines(text ?? '')[0]])).toEqual([
      ['closed', '1 of 2 closed'],
      ['delayed', '1 of 2 delayed'],
      ['early', 'Early dismissal'],
      ['remote', 'Remote'],
    ]);
    for (const [, name] of rows) expect(PAGE_CSS).toContain(`.${name ?? ''}{color:#`);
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
      const files = build({ ...inputs, ...change });
      // With a chance to give all the same, where that file could be read.
      const top = lines(mainOf(htmlOf(files, KANSAS)));
      const chance = top.filter((line) => line.startsWith('Highest snow day chance in Kansas: '));
      expect(chance.length).toBe('closings' in change ? 1 : 0);
      expect(top.filter((line) => !chance.includes(line))).toEqual([
        'School closings and delays in Kansas',
        'Show my area',
        ASK_KANSAS,
        'See what’s closed on the live map',
        NAMES,
        'AL BI CE',
        'All districts, 2',
        alone('Alder Valley'),
        alone('Birch Creek'),
        'Private schools, 1',
        'Snow day chances',
      ]);
      expect(lines(mainOf(htmlOf(files, KANSAS_PRIVATE)))).toEqual([
        'Private school closings in Kansas',
        'See what’s closed on the live map',
        'All private schools, 1',
        'Cedar Hill Academy, Exampleton',
      ]);
      for (const file of [KANSAS, KANSAS_PRIVATE])
        expect(htmlOf(files, file)).toContain('<li><a href=/><span>See what’s closed');
      // The list of states says nothing either, and every page is still in reach.
      expect(lines(section(htmlOf(files, 'schools/index.html'), 'Schools by state'))).toEqual([
        'Schools by state',
        'Kansas',
      ]);
      expect(htmlOf(files, KANSAS)).toContain('href=/districts/ks/alder-valley-2000001/');
    }
  });

  it('names the next school day over a weekend, and any later day something is posted for', () => {
    expect(saidDays('2026-12-03')).toEqual(['2026-12-03', '2026-12-04']);
    expect(saidDays('2026-12-04')).toEqual(['2026-12-04', '2026-12-07']);
    expect(saidDays('2026-12-05')).toEqual(['2026-12-07']);
    expect(saidDays('2026-12-06')).toEqual(['2026-12-07']);
    const later = {
      '2026-12-09': [{ school: 5, status: 1 as const }],
      // A day already over says nothing.
      '2026-12-03': [{ school: 5, status: 0 as const }],
    };
    const friday = build(
      madeInputs(SMALL, '2026-12-04T12:10:00Z', {
        '2026-12-07': [{ school: 5, status: 0 }],
        ...later,
      }),
    );
    expect(topOf(htmlOf(friday, KANSAS))).toEqual([
      'School closings and delays in Kansas',
      'No closings or delays posted for Fri, Dec 4. 1 private school has a closing Mon, Dec 7.',
      'Updated Fri, Dec 4, 6:00 AM CST. After Fri, Dec 4, this copy is old: open this page again.',
      'Snowlight has found nothing so far for the other schools and districts in Kansas. Some closings can be missing, and more can be posted at any time.',
      'Highest snow day chance in Kansas: 60% Fri, Dec 4, in Alder Valley.',
      'Show my area',
      ASK_KANSAS,
      'Mon, Dec 7',
      'Cedar Hill Academy, Exampleton, Closed',
      'Wed, Dec 9',
      'Cedar Hill Academy, Exampleton, Delayed',
    ]);
    // On a Saturday the sentence is Monday's; a day it does not name has its heading.
    const saturday = build(madeInputs(SMALL, '2026-12-05T18:10:00Z', later));
    expect(topOf(htmlOf(saturday, KANSAS)).slice(1)).toEqual([
      'No closings or delays posted for Mon, Dec 7.',
      'Updated Sat, Dec 5, 12:00 PM CST. After Mon, Dec 7, this copy is old: open this page again.',
      'Snowlight has found nothing so far for the other schools and districts in Kansas. Some closings can be missing, and more can be posted at any time.',
      'Show my area',
      ASK_KANSAS,
      'Wed, Dec 9',
      'Cedar Hill Academy, Exampleton, Delayed',
    ]);
  });

  it('names Monday on a school’s own page from 3:30 PM on a Friday, never a Saturday or a Sunday', () => {
    for (const [at, day] of [
      // 3:20 PM and 3:40 PM in Kansas on Friday, noon on Saturday, 9 AM and 4 PM on Sunday.
      ['2026-12-04T21:20:00Z', 'Fri, Dec 4'],
      ['2026-12-04T21:40:00Z', 'Mon, Dec 7'],
      ['2026-12-05T18:10:00Z', 'Mon, Dec 7'],
      ['2026-12-06T15:10:00Z', 'Mon, Dec 7'],
      ['2026-12-06T22:10:00Z', 'Mon, Dec 7'],
    ] as const) {
      const files = build(madeInputs(SMALL, at, {}));
      const pages = [...files].filter(([file]) =>
        /^schools\/ks\/[^/]+-\w+\/index\.html$/u.test(file),
      );
      expect(pages.length).toBeGreaterThan(1);
      for (const [file, html] of pages) {
        const said = lines(mainOf(html)).filter((line) => line.startsWith('No closing, delay'));
        expect(said, `${file} ${at}`).toEqual([
          `No closing, delay or remote day posted for ${day}.`,
        ]);
      }
    }
  });

  it('lists 0, 1, 2, 40, 41 and 400 closings whole, by county past 40', () => {
    for (const [n, says] of [
      [0, 'No closings or delays posted for Tue, Dec 1.'],
      [1, '1 district has a closing Tue, Dec 1.'],
      [2, '2 districts have closings Tue, Dec 1.'],
      [LIST_WHOLE, '40 districts have closings Tue, Dec 1.'],
      [LIST_WHOLE + 1, '41 districts have closings Tue, Dec 1.'],
      [400, '400 districts have closings Tue, Dec 1.'],
    ] as const) {
      const files = build(madeInputs(WIDE, MORNING, n === 0 ? {} : { [TODAY]: closedAt(n) }));
      const html = htmlOf(files, KANSAS);
      const top = html.split('<section class=all>')[0] ?? '';
      expect(topOf(html)[1], String(n)).toBe(says);
      expect(top.match(/<li><a href=\/districts\//gu) ?? [], String(n)).toHaveLength(n);
      const folds = [...top.matchAll(/<details><summary>(.*?)<\/summary>/gu)];
      if (n <= LIST_WHOLE) {
        expect(folds, String(n)).toEqual([]);
        continue;
      }
      expect(folds.map((m) => lines(m[1] ?? '')[0])).toEqual(
        COUNTIES.map((county, i) => `${county}, ${String(Math.ceil((n - i) / 4))} closed`),
      );
      // Folded as it opens, and no page or arrow promised: the rows under it say each status.
      expect(top).not.toContain('<details open');
      expect(top).not.toContain('rows go');
      expect(postedOf(html)[1]).toBe('Made-up District 000, Closed');
    }
  });

  it('counts a county’s closings and delays apart, and each district once', () => {
    const rows = closedAt(41).map((row): MadeRow =>
      row.school % 8 === 0 ? { ...row, status: 1 } : row,
    );
    // One district with a school closed and another delayed counts by what most of it has.
    const world: World = {
      ...WIDE,
      schools: [
        ...WIDE.schools,
        { name: 'Second School', district: 1, county: 'Beech County' },
        { name: 'Third School', district: 1, county: 'Beech County' },
      ],
    };
    const html = htmlOf(
      build(
        madeInputs(world, MORNING, {
          [TODAY]: [...rows, { school: 400, status: 1 }, { school: 401, status: 1 }],
        }),
      ),
      KANSAS,
    );
    const folds = [...html.matchAll(/<summary>(.*?)<\/summary>/gu)].map((m) => m[1] ?? '');
    expect(folds.slice(0, 4).map((text) => lines(text)[0])).toEqual([
      'Aspen County, 5 closed, 6 delayed',
      'Beech County, 9 closed, 1 delayed',
      'Clover County, 10 closed',
      'Dogwood County, 10 closed',
    ]);
    expect(5 + 6 + 9 + 1 + 10 + 10).toBe(41);
    expect(lines(html)).toContain('Made-up District 001, 1 of 3 closed, 2 of 3 delayed');
  });

  it('lists a district in each county with a closed school of it, and says so of the others', () => {
    // District 0 has its other school in Elm County, where no other closing is; Fir County's only
    // district has nothing posted.
    const world: World = {
      districts: [...WIDE.districts, { id: '2009999', name: 'Fir Hollow' }],
      schools: [
        ...WIDE.schools,
        { name: 'Second School', district: 0, county: 'Elm County' },
        { name: 'Third School', district: 0, county: 'Aspen County' },
        { name: 'Fir Hollow School', district: 400, county: 'Fir County' },
        ...Array.from({ length: LIST_WHOLE + 1 }, (_, i) => ({
          name: `Made-up Academy ${String(i)}`,
          district: null,
          county: COUNTIES[i % 2] ?? null,
        })),
      ],
    };
    const at = (rows: readonly MadeRow[], file = KANSAS, day = TODAY, now = MORNING): string[] =>
      topOf(htmlOf(build(madeInputs(world, now, { [day]: rows })), file));
    const folds = (some: readonly string[]): string[] =>
      some.filter((line) => / County, \d|other counties/u.test(line));
    const rest = 'Nothing posted in the other counties.';
    const all = at([...closedAt(41), { school: 400, status: 0 }]);
    expect(folds(all)).toEqual([
      'Aspen County, 11 closed',
      'Beech County, 10 closed',
      'Clover County, 10 closed',
      'Dogwood County, 10 closed',
      'Elm County, 1 closed',
      rest,
    ]);
    expect(all[all.indexOf('Elm County, 1 closed') + 1]).toBe(
      'Made-up District 000, 2 of 3 schools, Closed',
    );
    // Its school there has nothing posted: the county is one of the others.
    expect(folds(at(closedAt(41))).slice(3)).toEqual(['Dogwood County, 10 closed', rest]);
    // Every county listed: there are no others.
    const every = [
      ...closedAt(41),
      { school: 400, status: 0 as const },
      { school: 402, status: 0 as const },
    ];
    expect(folds(at(every)).slice(4)).toEqual(['Elm County, 1 closed', 'Fir County, 1 closed']);
    // A list short enough to read whole says nothing of counties, nor does a day that is over.
    expect(folds(at(closedAt(LIST_WHOLE)))).toEqual([]);
    expect(folds(at(closedAt(41), KANSAS, TODAY, '2026-12-01T21:00:00Z')).at(-1)).toBe(
      'Dogwood County, 10 closed',
    );
    // The private schools' page speaks for them alone.
    const academies = world.schools.flatMap(({ district }, school): MadeRow[] =>
      district === null ? [{ school, status: 0 }] : [],
    );
    expect(folds(at(academies, KANSAS_PRIVATE))).toEqual([
      'Aspen County, 21 closed',
      'Beech County, 20 closed',
      'Nothing posted for private schools in the other counties.',
    ]);
  });

  it('is one list where no county is known, and puts the unknown ones last where some are', () => {
    const at = (world: World): string =>
      htmlOf(build(madeInputs(world, MORNING, { [TODAY]: closedAt(41) })), KANSAS).split(
        '<section class=all>',
      )[0] ?? '';
    const none = at(wide(() => null));
    expect(none).not.toContain('<details');
    expect(none.match(/<span>, <\/span><\/span><b class=closed>Closed</gu)).toHaveLength(41);
    const some = at(wide((i) => (i < 10 ? null : 'Aspen County')));
    expect(
      [...some.matchAll(/<summary>(.*?)<\/summary>/gu)].map((m) => lines(m[1] ?? '')[0]),
    ).toEqual(['Aspen County, 31 closed', 'No county listed, 10 closed']);
    // One of those may be in any county, so nothing is said of the others.
    const more = at({
      ...WIDE,
      schools: wide((i) => (i < 10 ? null : i < 50 ? 'Aspen County' : 'Beech County')).schools,
    });
    expect(more).toContain('No county listed');
    expect(more).not.toContain('class=rest');
  });

  it('says how much of a district is closed, and Closed from half of it on', () => {
    const world: World = {
      districts: [{ id: '2000001', name: 'Alder Valley' }],
      schools: Array.from({ length: 12 }, (_, i) => ({ name: `School ${String(i)}`, district: 0 })),
    };
    for (const [n, says] of [
      [1, 'Alder Valley, 1 of 12 closed'],
      [5, 'Alder Valley, 5 of 12 closed'],
      [6, 'Alder Valley, 6 of 12 schools, Closed'],
      [11, 'Alder Valley, 11 of 12 schools, Closed'],
      [12, 'Alder Valley, Closed'],
    ] as const) {
      const html = htmlOf(build(madeInputs(world, MORNING, { [TODAY]: closedAt(n) })), KANSAS);
      expect(postedOf(html)).toEqual([says]);
      expect(topOf(html)[1]).toBe('1 district has a closing Tue, Dec 1.');
    }
  });

  it('gives a delay its length where every school of it says the same, else Delayed', () => {
    for (const [rows, says] of [
      [[{ shift: 120 }, { shift: 120 }], 'Birch Creek, 2-hour delay'],
      [[{ shift: 90 }, { shift: 90 }], 'Birch Creek, 90-minute delay'],
      // The hour it starts at is on its own page.
      [
        [
          { shift: 120, clock: 600 },
          { shift: 120, clock: 630 },
        ],
        'Birch Creek, 2-hour delay',
      ],
      [[{ clock: 600 }, { clock: 600 }], 'Birch Creek, Delayed'],
      [[{}, {}], 'Birch Creek, Delayed'],
      [[{ shift: 120 }, { shift: 60 }], 'Birch Creek, Delayed'],
      [[{ shift: 120 }, {}], 'Birch Creek, Delayed'],
    ] as const) {
      const html = htmlOf(
        small({ [TODAY]: rows.map((row, i): MadeRow => ({ school: 3 + i, status: 1, ...row })) }),
        KANSAS,
      );
      expect(postedOf(html)).toEqual([says]);
      expect(topOf(html)[1]).toBe('1 district has a delay Tue, Dec 1.');
    }
  });

  it('says a remote day and an early dismissal, whole and in part, without the weather', () => {
    for (const [status, whole, part, says] of [
      [2, 'Remote', '1 of 3 remote', 'a remote day'],
      [3, 'Early dismissal', '1 of 3 out early', 'an early dismissal'],
    ] as const) {
      const world: World = {
        ...SMALL,
        schools: [...SMALL.schools, { name: 'Birch Middle', district: 1 }],
      };
      const rows = (...schools: number[]): MadeRow[] =>
        schools.map((school) => ({ school, status, reason: 0 }));
      const at = (some: MadeRow[]): string =>
        htmlOf(build(madeInputs(world, MORNING, { [TODAY]: some })), KANSAS);
      expect(postedOf(at(rows(3, 4, 6)))).toEqual([`Birch Creek, ${whole}`]);
      expect(postedOf(at(rows(3)))).toEqual([`Birch Creek, ${part}`]);
      expect(topOf(at(rows(3)))[1]).toBe(`1 district has ${says} Tue, Dec 1.`);
      expect(topOf(at(rows(3, 5)))[1]).toBe(
        `1 district and 1 private school have ${status === 2 ? 'remote days' : 'early dismissals'} Tue, Dec 1.`,
      );
    }
  });

  it('is about tomorrow from 3 PM on, by the build’s clock, with the day that is over in one row', () => {
    const days = {
      [TODAY]: [
        { school: 0, status: 0 as const },
        { school: 1, status: 0 as const },
      ],
      [TOMORROW]: [{ school: 5, status: 1 as const }],
    };
    const at = (builtAt: string, some: Parameters<typeof small>[0] = days): string[] => {
      const html = htmlOf(build(madeInputs(SMALL, builtAt, some)), KANSAS);
      return topOf(html).filter(
        (line) =>
          !/^(?:School closings|Updated|Show my|Ask about)/u.test(line) && !STATE_LINE.test(line),
      );
    };
    // 2:59 PM in Kansas, and 3:00.
    expect(at('2026-12-01T20:59:00Z')).toEqual([
      '1 district has a closing Tue, Dec 1. 1 private school has a delay Wed, Dec 2.',
      'Tue, Dec 1',
      'Alder Valley, Closed',
      'Wed, Dec 2',
      'Cedar Hill Academy, Exampleton, Delayed',
    ]);
    expect(at('2026-12-01T21:00:00Z')).toEqual([
      '1 private school has a delay Wed, Dec 2.',
      'Wed, Dec 2',
      'Cedar Hill Academy, Exampleton, Delayed',
      'Tue, Dec 1, 1 closed',
      'Alder Valley, Closed',
    ]);
    // A list never stands under a sentence about another day without its own.
    expect(at('2026-12-01T21:00:00Z', { [TODAY]: days[TODAY] })).toEqual([
      'No closings or delays posted for Wed, Dec 2.',
      'Tue, Dec 1, 1 closed',
      'Alder Valley, Closed',
    ]);
    // That row unfolds, to counties where there are many, and every link is in the page.
    const html = htmlOf(
      build(madeInputs(WIDE, '2026-12-01T21:00:00Z', { [TODAY]: closedAt(41) })),
      KANSAS,
    );
    const over = /<div class=day>.*?<\/div>/u.exec(html)?.[0] ?? '';
    expect(over).toMatch(
      /^<div class=day><details><summary><span><span>Tue, Dec.1<span>, <\/span>/u,
    );
    expect(over.match(/<details>/gu)).toHaveLength(1 + COUNTIES.length);
    expect(over.match(/<li><a href=\/districts\//gu)).toHaveLength(41);
    expect(html).not.toContain('<section class=day');
    expect(at('2026-12-01T21:00:00Z', {})).toEqual([
      'No closings or delays posted for Wed, Dec 2.',
    ]);
    // Tomorrow's alone, in the evening: the sentence has its day.
    expect(at('2026-12-01T21:00:00Z', { [TOMORROW]: days[TOMORROW] })).toEqual([
      '1 private school has a delay Wed, Dec 2.',
      'Cedar Hill Academy, Exampleton, Delayed',
    ]);
    // A build just past midnight, with files of just before it: the day over is still over.
    expect(at('2026-12-02T06:05:00Z')[0]).toBe('1 private school has a delay Wed, Dec 2.');
  });

  it('tells a state of two zones by the clock most of its schools keep', () => {
    // Two districts of one school on Mountain time, one of three on Central: more schools there.
    const world: World = {
      districts: [
        { id: '2000001', name: 'Alder Valley' },
        { id: '2000002', name: 'High Plains' },
        { id: '2000003', name: 'Long Butte' },
      ],
      schools: [
        { name: 'Alder Elementary', district: 0 },
        { name: 'Alder Middle', district: 0 },
        { name: 'Alder High', district: 0 },
        { name: 'High Plains School', district: 1 },
        { name: 'Long Butte School', district: 2 },
      ],
    };
    const at = (builtAt: string, west: number): string[] =>
      topOf(
        htmlOf(
          build(
            madeInputs(
              world,
              builtAt,
              { [TODAY]: [{ school: 3, status: 0 }], [TOMORROW]: [{ school: 4, status: 0 }] },
              { zone: (district) => (district >= west ? 'America/Denver' : 'America/Chicago') },
            ),
          ),
          KANSAS,
        ),
      ).slice(1, 3);
    const both = '1 district has a closing Tue, Dec 1. 1 district has a closing Wed, Dec 2.';
    expect(at('2026-12-01T20:59:00Z', 1)).toEqual([
      both,
      'Updated Tue, Dec 1, 2:49 PM CST. After Tue, Dec 1, this copy is old: open this page again.',
    ]);
    // 3:00 PM on Central time, 2:00 on Mountain.
    expect(at('2026-12-01T21:00:00Z', 1)[0]).toBe('1 district has a closing Wed, Dec 2.');
    // With all of them on Mountain time, it is not yet 3.
    expect(at('2026-12-01T21:00:00Z', 0)).toEqual([
      both,
      'Updated Tue, Dec 1, 1:50 PM MST. After Tue, Dec 1, this copy is old: open this page again.',
    ]);
  });

  it('leaves the loose end off a name, on these lists alone', () => {
    for (const [name, says] of [
      ['Alder School District of the City of', 'Alder School District'],
      ['Alder School District No. 4 in the county of Cedar and', 'Alder School District No. 4'],
      ['Alder School District No. 12 in the county of Ced', 'Alder School District No. 12'],
      ['Alder Joint District No. 3J of the counties of Cedar a', 'Alder Joint District No. 3J'],
      ['Alder School District No. 26 Jt. of the count', 'Alder School District No. 26 Jt.'],
      ['Alder School District in the Counties of Cedar and Bir', 'Alder School District'],
      // Its number alone would not say which it is.
      [
        'School District No. 3 in the county of Cedar and State of',
        'School District No. 3 in the county of Cedar',
      ],
      [
        'School District N. 14 in the county of Cedar & State of Colo',
        'School District N. 14 in the county of Cedar',
      ],
      ['School District No. R-4 in the county of Cedar', null],
      // Whole names.
      ['Board of Education of the City of Alder', null],
      ['Alder County and State Line Academy', null],
    ] as const)
      expect(listName(name)).toBe(says ?? name);
    const world: World = {
      ...SMALL,
      districts: [
        { id: '2000001', name: 'Alder School District of the City of' },
        ...SMALL.districts.slice(1),
      ],
    };
    const files = build(
      madeInputs(world, MORNING, { [TODAY]: [0, 1].map((school) => ({ school, status: 0 })) }),
    );
    expect(postedOf(htmlOf(files, KANSAS))).toEqual(['Alder School District, Closed']);
    expect(lines(htmlOf(files, KANSAS))).toContain('Alder School District, Tue, Dec 1, Closed');
    expect(htmlOf(files, KANSAS)).not.toContain('City of<');
    const own = page(files, 'districts/ks/alder-school-district-of-the-city-of-2000001');
    expect(own).toContain('<h1>Alder School District of the City of</h1>');
  });

  it('folds every other page of the state away at its end, each still a link', () => {
    const world: World = {
      ...SMALL,
      schools: [
        ...SMALL.schools,
        { name: 'Prairie State School', district: null, city: 'Fernside', stateRun: true },
      ],
    };
    const files = build(madeInputs(world, MORNING, {}));
    const all = /<section class=all>.*<\/section>/u.exec(htmlOf(files, KANSAS))?.[0] ?? '';
    expect(lines(all)).toEqual([
      NAMES,
      'AL BI CE PR',
      'All districts, 2',
      alone('Alder Valley'),
      alone('Birch Creek'),
      'Private schools, 1',
      'Other public schools, 1',
      'Prairie State School, Fernside',
      'Snow day chances',
    ]);
    expect(all.match(/<details>/gu)).toHaveLength(3);
    // Each row that opens a page has the arrow that says so.
    expect(all.match(/<ul class="rows go" role=list>/gu)).toHaveLength(4);
    expect([...all.matchAll(/href=([^>]+)>/gu)].map((m) => m[1])).toEqual([
      ...['al', 'bi', 'ce', 'pr'].map((key) => `/schools/ks/names/${key}.txt`),
      '/districts/ks/alder-valley-2000001/',
      '/districts/ks/birch-creek-2000002/',
      '/schools/ks/private/',
      expect.stringMatching(/^\/schools\/ks\/prairie-state-school-/u),
      '/snow-day-chance/',
    ]);
  });

  it('is sound to read: lists of items, headings in order, folds that hold words alone', () => {
    const rows = closedAt(60).map((row): MadeRow => ({
      ...row,
      status: row.school % 2 === 0 ? 0 : 1,
    }));
    for (const files of [
      small({ [TODAY]: [{ school: 0, status: 0 }], [TOMORROW]: [{ school: 5, status: 2 }] }),
      build(madeInputs(WIDE, MORNING, { [TODAY]: rows, [TOMORROW]: rows })),
      small({}, { closings: null }),
    ]) {
      for (const file of ['schools/index.html', KANSAS, KANSAS_PRIVATE]) {
        const html = files.get(file);
        if (html === undefined) continue;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        for (const list of doc.querySelectorAll('ul,ol')) {
          expect([...list.children].every((item) => item.tagName === 'LI')).toBe(true);
          // Safari drops the list a style without bullets is on, but for its role.
          if (list.tagName === 'UL') expect(list.getAttribute('role')).toBe('list');
        }
        for (const fold of doc.querySelectorAll('details')) {
          expect(fold.firstElementChild?.tagName).toBe('SUMMARY');
          expect(fold.open).toBe(false);
          expect(fold.querySelector('summary :not(span,b,i,small)')).toBeNull();
        }
        for (const link of doc.querySelectorAll('.rows a')) {
          expect(link.querySelector(':not(span,b,i,small)')).toBeNull();
        }
        const heads = [...doc.querySelectorAll('h1,h2,h3,h4')].map((head) => head.tagName);
        expect(heads[0]).toBe('H1');
        expect(heads.slice(1).every((head) => head === 'H2')).toBe(true);
        // Every section has its heading, its name, or is the folded end.
        for (const part of doc.querySelectorAll('section')) {
          expect(
            part.className === 'all' ||
              part.hasAttribute('aria-label') ||
              part.firstElementChild?.tagName === 'H2',
          ).toBe(true);
        }
        // Its data, and on a page with folds the few lines that remember which are open.
        expect([...doc.scripts].map(({ type }) => type)).toEqual([
          'application/ld+json',
          ...(file === 'schools/index.html' ? [] : ['']),
        ]);
      }
    }
  });

  it('opens again what was open when a person comes back, by its day and its name', () => {
    const rows = closedAt(60);
    const html = (now: string, today: readonly MadeRow[]): string =>
      htmlOf(build(madeInputs(WIDE, now, { [TODAY]: today, [TOMORROW]: rows })), KANSAS);
    /** The page as the browser opens it, with what its history kept; and which rows are open. */
    const opened = (page: string): { folds: HTMLDetailsElement[]; open: () => string[] } => {
      const doc = new DOMParser().parseFromString(page, 'text/html');
      // The last thing in the page and no module: it has to run before the page is whole, when the
      // browser puts a person back in it.
      const last = doc.body.lastElementChild;
      expect(last?.outerHTML).toMatch(/^<script>/u);
      const script = last?.textContent ?? '';
      document.body.innerHTML = doc.querySelector('main')?.outerHTML ?? '';
      window.eval(script);
      const folds = [...document.querySelectorAll('details')];
      const open = (): string[] =>
        folds
          .filter((fold) => fold.open)
          .map((fold) =>
            [fold.parentElement, fold].map((part) => lines(part?.outerHTML ?? '')[0]).join(': '),
          );
      return { folds, open };
    };
    history.replaceState(null, '');
    const first = opened(html(MORNING, rows));
    expect(first.open()).toEqual([]);
    // The second county of the second day.
    const county = first.folds[COUNTIES.length + 1];
    if (county === undefined) throw new Error('no such fold');
    county.open = true;
    county.dispatchEvent(new Event('toggle'));
    // Built again meanwhile, with one more district closed today: the same row, by its name.
    expect(
      opened(html(MORNING, closedAt(61)))
        .open()
        .map((line) => line.replace(/\u00a0/gu, ' ')),
    ).toEqual(['Wed, Dec 2: Beech County, 15 closed']);
    history.replaceState(null, '');
    document.body.innerHTML = '';
  });

  it('moves its lastmod for a new closing, never for the hour or for a storm’s name', () => {
    let kept: unknown = null;
    const changed = (builtAt: string, rows: readonly MadeRow[]): string[] => {
      let paths: string[] = [];
      build({
        ...madeInputs(SMALL, builtAt, { [TODAY]: rows, [TOMORROW]: [{ school: 5, status: 2 }] }),
        seen: kept,
        keep: (seen, pages) => {
          kept = JSON.parse(JSON.stringify(seen));
          paths = pages.map(({ path }) => path).filter((path) => path.startsWith('/schools/ks/'));
        },
      });
      return paths.filter((path) => path === '/schools/ks/' || path.endsWith('/private/')).sort();
    };
    const half: MadeRow = { school: 3, status: 1, shift: 120 };
    changed(MORNING, [half]);
    // Tomorrow comes first from 3 PM on: the same page, the other way around.
    expect(changed('2026-12-01T21:00:00Z', [half])).toEqual([]);
    // Its row does not say the weather.
    expect(changed('2026-12-01T21:10:00Z', [{ ...half, reason: 0 }])).toEqual([]);
    // It says the length, and how many schools.
    expect(changed('2026-12-01T21:20:00Z', [{ ...half, shift: 60 }])).toEqual(['/schools/ks/']);
    expect(changed('2026-12-01T21:30:00Z', [half, { ...half, school: 4 }])).toEqual([
      '/schools/ks/',
    ]);
  });

  it('gives its own address in its data, as /schools/ and its private schools’ page do', () => {
    const files = small({});
    for (const [file, html] of files) {
      if (!file.endsWith('index.html')) continue;
      const data = JSON.parse(
        /<script type="application\/ld\+json">(.*?)<\/script>/u.exec(html)?.[1] ?? '{}',
      ) as { url?: string };
      const list = ['schools/', 'snow-day-chance/', 'schools/ks/', 'schools/ks/private/'].find(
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

describe('the list of states says what is closed in each', () => {
  /** All of it under its name, but for the button and the line that says what it is for. */
  const rowsOf = (html: string): string[] =>
    lines(mainOf(html))
      .slice(1)
      // Over how to find a school, which every one of them ends with (tests/plain-readers.test.ts).
      .slice(0, -7)
      .filter((line) => line !== 'Show my area' && line !== pagesCopy.nearYouLine);
  // How many ROAD has.
  const SCHOOLS = '15 schools';
  const LIMITS =
    'Snowlight can miss a closing, so check with your school too. The map doesn’t show school holidays.';
  const LOW = `and a snow day chance of 5% or less for Tue, Dec 1 and Wed, Dec 2. ${LIMITS} The map has ${SCHOOLS} in 48 states and Washington, DC, none in Alaska or Hawaii.`;
  /** The country's answer with nothing posted, both states with a chance over 5%. */
  const LIKELY = `No school or district on the map shows a closing, delay or remote day so far for Tue, Dec 1. This is the answer for each of the ${SCHOOLS} on the map, also for one that is not named here. The snow day chance for Tue, Dec 1 or Wed, Dec 2 is over 5% in 2 states: Kansas (up to 60% Tue, 30% Wed) and Missouri (up to 60% Tue, 30% Wed): open the state’s page. In every other state on the map it is 5% or less. ${LIMITS} The map covers cities and small towns in 48 states and Washington, DC. Alaska and Hawaii are not on it.`;
  const REST =
    'In every other state on the map, each school has the same answer, named here or not: no closing, delay or remote day found so far for';

  it('puts those with something posted first, by day, counted as each one’s own page does', () => {
    const files = road({
      [TODAY]: [
        // Kansas: two closed, one delayed, one with a part of it closed; Missouri: nothing today.
        { school: 0, status: 0 },
        { school: 1, status: 0 },
        { school: 2, status: 1, shift: 120 },
        { school: 14, status: 2 },
      ],
      [TOMORROW]: [{ school: 7, status: 3 }],
    });
    const html = htmlOf(files, 'schools/index.html');
    // It opens with the count by state: a district once, a school outside one on its own.
    const count = `Closings or delays are posted for Tue, Dec 1 in 1 state: Kansas (4 districts and schools). Early dismissals are posted for Wed, Dec 2 in 1 state: Missouri (1 district or school). More can come in these 2: open the state’s page. ${REST} Tue, Dec 1 or Wed, Dec 2, ${LOW}`;
    expect(rowsOf(html)).toEqual([
      count,
      'Updated Tue, Dec 1, 7:00 AM EST',
      ASK_ANY,
      'Snow day chances',
      'Tue, Dec 1',
      'Kansas, 2 closed, 1 delayed, 1 remote',
      'Wed, Dec 2',
      'Missouri, 1 out early',
    ]);
    // The same count as its own page's sentence: 2 + 1 + 1.
    expect(topOf(htmlOf(files, KANSAS))[1]).toMatch(/^3 districts and 1 private school have /u);
    expect(topOf(htmlOf(files, 'schools/mo/index.html'))[1]).toBe(
      'No closings or delays posted for Tue, Dec 1. 1 district has an early dismissal Wed, Dec 2.',
    );
    // Statuses one under the other, each in its color; and every row opens a page.
    expect(html).toContain(
      '<span><b class=closed>2 closed</b><span>, </span><b class=delayed>1 delayed</b><span>, </span><b class=remote>',
    );
    expect(html).toContain('<ul class="rows go" role=list><li><a href=/schools/ks/>');
    // The time stands over the button, as on a state's page.
    expect(topOf(html)).toEqual([
      'School closings and delays near you',
      count,
      'Updated Tue, Dec 1, 7:00 AM EST',
      'Show my area',
      ASK_ANY,
      'Snow day chances',
    ]);
    // A state with nothing posted goes under the others, by its name alone.
    const one = htmlOf(road({ [TODAY]: [{ school: 7, status: 0 }] }), 'schools/index.html');
    expect(rowsOf(one)).toEqual([
      `Closings or delays are posted for Tue, Dec 1 in 1 state: Missouri (1 district or school). More can come in this state and in Kansas: open the state’s page. ${REST} Tue, Dec 1, ${LOW}`,
      'Updated Tue, Dec 1, 7:00 AM EST',
      ASK_ANY,
      'Snow day chances',
      'Tue, Dec 1',
      'Missouri, 1 closed',
      'Other states',
      'Kansas',
    ]);
  });

  it('says so where nothing is posted, with the day and the time it was read', () => {
    const html = htmlOf(road({}), 'schools/index.html');
    expect(rowsOf(html)).toEqual([
      LIKELY,
      'Updated Tue, Dec 1, 7:00 AM EST',
      ASK_ANY,
      'Snow day chances',
      'Schools by state',
      'Kansas',
      'Missouri',
    ]);
    // Where no live file could be read it says neither.
    expect(rowsOf(htmlOf(road({}, { closings: null }), 'schools/index.html'))).toEqual([
      ASK_ANY,
      'Snow day chances',
      'Schools by state',
      'Kansas',
      'Missouri',
    ]);
    expect(topOf(html)).toEqual([
      'School closings and delays near you',
      LIKELY,
      'Updated Tue, Dec 1, 7:00 AM EST',
      'Show my area',
      ASK_ANY,
      'Snow day chances',
    ]);
    expect(html).toContain('<li><a href=/schools/ks/><span>Kansas</span></a></li>');
    // With nothing above it, it has no breadcrumb.
    expect(html).not.toContain('<nav');
    expect(htmlOf(road({}), KANSAS)).toContain('<nav aria-label=Breadcrumb>');
  });

  it('turns to tomorrow with each state’s own clock', () => {
    const today = [0, 7].map((school) => ({ school, status: 0 as const }));
    const tomorrow = [0, 7].map((school) => ({ school, status: 1 as const }));
    // Kansas on Mountain time here, Missouri on Central: at 3:10 PM there it is 2:10 PM here.
    const at = (builtAt: string, days: Readonly<Record<string, readonly MadeRow[]>>): string[] => {
      const files = build(
        madeInputs(ROAD, builtAt, days, {
          zone: (district) =>
            district < 5 || district > 10 ? 'America/Denver' : 'America/Chicago',
        }),
      );
      return rowsOf(htmlOf(files, 'schools/index.html')).filter(
        (line) => !/^Updated |^Snow day chances$|^Ask about /u.test(line) && !line.includes(LIMITS),
      );
    };
    expect(at('2026-12-01T21:10:00Z', { [TODAY]: today, [TOMORROW]: tomorrow })).toEqual([
      'Tue, Dec 1',
      'Kansas, 1 closed',
      'Wed, Dec 2',
      'Missouri, 1 delayed',
    ]);
    // A day that is over is no number here, with nothing for the next.
    expect(at('2026-12-01T21:10:00Z', { [TODAY]: today })).toEqual([
      'Tue, Dec 1',
      'Kansas, 1 closed',
      'Other states',
      'Missouri',
    ]);
    // Over in every state; and where the first of them alone is past it, nothing being posted.
    const none = ['Schools by state', 'Kansas', 'Missouri'];
    // (What it opens with has the day's count to 6 PM in the east: `at` leaves it out.)
    expect(at('2026-12-01T22:10:00Z', { [TODAY]: today })).toEqual(none);
    expect(at('2026-12-01T21:10:00Z', {})).toEqual(none);
  });
});

describe('the words of the lists', () => {
  const plain = (text: string): string => text.replace(/\u00a0/gu, ' ');
  const kinds = STATUS_KEYS.flatMap((_, i) =>
    STATUS_KEYS.slice(i).map((_key, n) => STATUS_KEYS.slice(i, i + n + 1)),
  );

  it('keep the house style, and every sentence short', () => {
    const said = kinds.flatMap((some) =>
      [
        { districts: 0, schools: 1 },
        { districts: 1, schools: 0 },
        { districts: 174, schools: 42 },
        { districts: 0, schools: 1200 },
      ].flatMap((of) =>
        [false, ...(of.districts === 0 ? [true] : [])].map((privates) =>
          listFormat.dayPosted(TODAY, of, some, privates),
        ),
      ),
    );
    const words = [
      ...said,
      ...[false, true].map((privates) => listFormat.dayClear(TODAY, privates)),
      ...[stateFormat.closedOnMap, stateFormat.otherCounties, stateFormat.otherCountiesPrivate],
      stateFormat.otherStates,
      ...STATUS_KEYS.flatMap((status) => [
        listFormat.counted(1200, status),
        listFormat.someOf(1, 1200, status),
      ]),
    ];
    for (const text of words) expect(problems(text), text).toEqual([]);
    // Twelve words for the closings and delays a storm brings, thirteen where the schools are
    // private; a kind with a longer name takes one more, and so do closings with other changes.
    const wordsIn = (text: string): number => text.split(/\s/u).length;
    for (const text of said) expect(wordsIn(text), text).toBeLessThanOrEqual(14);
    const storm = (privates: boolean): string =>
      listFormat.dayPosted(TODAY, { districts: 174, schools: 42 }, ['closed', 'delayed'], privates);
    expect(plain(storm(false))).toBe(
      '174 districts and 42 schools have closings or delays Tue, Dec 1.',
    );
    expect(plain(storm(true))).toBe(
      '174 districts and 42 private schools have closings or delays Tue, Dec 1.',
    );
    expect([wordsIn(storm(false)), wordsIn(storm(true))]).toEqual([12, 13]);
    expect(
      plain(listFormat.dayPosted(TODAY, { districts: 0, schools: 1200 }, STATUS_KEYS, true)),
    ).toBe('1,200 private schools have closings or other changes Tue, Dec 1.');
    expect(
      plain(listFormat.dayPosted(TODAY, { districts: 1, schools: 0 }, STATUS_KEYS, false)),
    ).toBe('1 district has a closing and other changes Tue, Dec 1.');
    // With no closing among them it does not speak of one.
    expect(
      plain(listFormat.dayPosted(TODAY, { districts: 9, schools: 0 }, STATUS_KEYS.slice(1), false)),
    ).toBe('9 districts have schedule changes Tue, Dec 1.');
    // The day never breaks over two lines.
    expect(storm(false)).toContain('Tue,\u00a0Dec\u00a01.');
    expect(listFormat.dayClear(TODAY, false)).toContain('Tue,\u00a0Dec\u00a01.');
  });

  it('name a status short, and count it', () => {
    expect(STATUS_KEYS.map((status) => copy.status[status])).toEqual([
      'Closed',
      'Delayed',
      'Remote',
      'Early dismissal',
    ]);
    expect(STATUS_KEYS.map((status) => listFormat.counted(1200, status))).toEqual([
      '1,200 closed',
      '1,200 delayed',
      '1,200 remote',
      '1,200 out early',
    ]);
    expect(listFormat.someOf(1, 12, 'closed')).toBe('1 of 12 closed');
    expect([pagesCopy.districts, pagesCopy.allPrivate]).toEqual([
      'All districts',
      'All private schools',
    ]);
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
      'Updated Tue, Dec 1, 6:00 AM CST. After Tue, Dec 1, this copy is old: open this page again.',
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
  /<h1>[^<]*<\/h1>(?:<p class=answer>|<p>(?:[^<]|<a |<\/a>)*<\/p><p>)((?:[^<]|<\/?small>)*)<\/p>/u
    .exec(html)?.[1]
    ?.replace(/<\/?small>/gu, '')
    .replace(/\u00a0/gu, ' ') ?? null;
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

  it('counts a state’s districts and schools for the day, and for the next where any are posted', () => {
    expect(answerIn(storm.get('schools/ks/index.html') ?? '')).toBe(
      '2 districts and 1 private school have closings or other changes Tue, Dec 1. ' +
        '1 district has an early dismissal Wed, Dec 2.',
    );
    // The first is the answer; the next day's is smaller, under it.
    expect(storm.get('schools/ks/index.html')).toMatch(
      /Dec.1\. <small>1 district has [^<]+<\/small><\/p>/u,
    );
    expect(answerIn(storm.get('schools/ks/private/index.html') ?? '')).toBe(
      '1 private school has a remote day Tue, Dec 1.',
    );
    expect(answerIn(small({}).get('schools/ks/index.html') ?? '')).toBe(
      'No closings or delays posted for Tue, Dec 1.',
    );
  });

  it('answers nothing without the live files, nor from old ones', () => {
    for (const change of [{ closings: null }, { builtAt: new Date('2026-12-01T13:31:00Z') }]) {
      for (const [file, html] of small({ [TODAY]: [{ school: 0, status: 0 }] }, change)) {
        // /about/ says what the site is, the same whatever the live files hold.
        if (file === 'about/index.html') expect(html).toBe(storm.get(file));
        // What /snow-day-chance/ says then: tests/snow-day.test.ts.
        else if (file === 'snow-day-chance/index.html') continue;
        else expect(answerIn(html), file).toBeNull();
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
    expect(head(state, 'title')).toBe(
      'School closings and delays in Kansas today and tomorrow | Snowlight',
    );
    expect(head(state, 'h1')).toBe('School closings and delays in Kansas');
    const list = storm.get('schools/index.html') ?? '';
    expect(head(list, 'title')).toBe('School closings and delays near you, by state | Snowlight');
    expect(head(list, 'h1')).toBe('School closings and delays near you');
    for (const [file, html] of storm) {
      if (file.endsWith('.html')) expect(head(html, 'title'), file).not.toMatch(/Dec|202\d/u);
    }
  });

  it('puts one button to /?near at the top of /schools/ and of each state', () => {
    const button = '<a href=/?near>Show my area</a>';
    for (const file of ['schools/index.html', 'schools/ks/index.html']) {
      const html = storm.get(file) ?? '';
      expect(html.split(button), file).toHaveLength(2);
      expect(html.indexOf(button), file).toBeLessThan(html.indexOf('<section'));
    }
    const list = storm.get('schools/index.html') ?? '';
    expect(list.indexOf(button)).toBeLessThan(list.indexOf('href=/schools/ks/'));
  });
});
