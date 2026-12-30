/**
 * The count of closed districts on /schools/ and on each state's page (src/pages/closed-count.ts),
 * over made-up directories and days (fixtures/made-up.ts). Every number is held to a count of its
 * own (`tally`), made from the rows the closings file is written from.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { closedCountCopy, closedCountFormat } from '../src/copy-closed-count';
import { buildPages } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { CLOSED_ID } from '../src/pages/closed-count';
import { COUNTRY, countryAt, firstOf, MAP_STATES } from './fixtures/made-country';
import { madeInputs } from './fixtures/made-up';
import type { MadeRow, MadeSchool, World } from './fixtures/made-up';

/** The house style, a plain Node module (scripts/check-copy.mjs). */
const { problems } = createRequire(import.meta.url)('../scripts/check-copy.mjs') as {
  problems: (text: string) => string[];
};

const MON = '2026-11-30';
const TUE = '2026-12-01';
const WED = '2026-12-02';
type Days = Readonly<Record<string, readonly MadeRow[]>>;

/**
 * Twelve districts in Kansas and four in Missouri, of four schools each, the last of each online;
 * six private schools in Kansas, and one school of the state's own.
 */
const SIZE = 4;
const DISTRICTS = 16;
const inMissouri = (district: number): boolean => district >= 12;
const WORLD: World = {
  districts: Array.from({ length: DISTRICTS }, (_, d) => ({
    id: `${inMissouri(d) ? '29' : '20'}${String(d + 1).padStart(5, '0')}`,
    name: `Made-up District ${String(d + 1)}`,
  })),
  schools: [
    ...Array.from({ length: DISTRICTS * SIZE }, (_, i): MadeSchool => ({
      name: `Made-up School ${String(i)}`,
      district: Math.floor(i / SIZE),
      virtual: i % SIZE === SIZE - 1,
    })),
    ...Array.from({ length: 6 }, (_, i) => ({ name: `Academy ${String(i)}`, district: null })),
    { name: 'State School', district: null, stateRun: true },
  ],
};
const PRIVATE = DISTRICTS * SIZE;
const STATE_RUN = PRIVATE + 6;

/** The first `n` schools of a district with a status. */
const some = (district: number, n: number, status: MadeRow['status'] = 0): MadeRow[] =>
  Array.from({ length: n }, (_, i) => ({ school: district * SIZE + i, status }));

/**
 * A storm morning: closed whole 1–5 and 13–14 (its online school left out, but for 5), at two of
 * three schools 6, at one of three 7; delayed 8 and 15; remote 9; out early 10; at one school
 * delayed 11. 12 and 16 have nothing.
 */
const STORM: readonly MadeRow[] = [
  ...[0, 1, 2, 3, 12, 13].flatMap((d) => some(d, 3)),
  ...some(4, 4),
  ...some(5, 2),
  ...some(6, 1),
  ...some(7, 3, 1),
  ...some(14, 3, 1),
  ...some(8, 3, 2),
  ...some(9, 3, 3),
  ...some(10, 1, 1),
  { school: PRIVATE, status: 0 },
  { school: PRIVATE + 1, status: 0 },
  { school: PRIVATE + 2, status: 1 },
  { school: STATE_RUN, status: 0 },
];

/** The count by hand: the districts of a state (or all) with half or more of their schools closed. */
function tally(
  rows: readonly MadeRow[],
  within: (district: number) => boolean = () => true,
  world: World = WORLD,
): number {
  let closed = 0;
  world.districts.forEach((_district, d) => {
    if (!within(d)) return;
    let of = 0;
    let having = 0;
    world.schools.forEach((school, i) => {
      if (school.district !== d) return;
      const row = rows.find((each) => each.school === i);
      if (school.virtual !== true || row !== undefined) of++;
      if (row?.status === 0) having++;
    });
    if (having > 0 && having / of >= 0.5) closed++;
  });
  return closed;
}

function build(inputs: RawInputs): Map<string, string> {
  const files = new Map<string, string>();
  buildPages(inputs, (file, text) => files.set(file, text));
  return files;
}
const plain = (html: string): string =>
  html
    .replace(/<[^>]+>/gu, '')
    .replace(/\u00a0/gu, ' ')
    .trim();
/** The paragraphs of the count on a page: its days, then how it is counted, then the link. */
function countOf(files: Map<string, string>, file: string): string[] {
  const html = files.get(file) ?? '';
  // The place a link leads to is on the page once, whatever it can say.
  expect(html.match(new RegExp(`id="?${CLOSED_ID}\\b`, 'gu')), file).toHaveLength(1);
  const block = new RegExp(`<div id=${CLOSED_ID}>(.*?)</div>`, 'u').exec(html)?.[1] ?? '';
  return [...block.matchAll(/<p[^>]*>(.*?)<\/p>/gu)].map((found) => plain(found[1] ?? ''));
}
const INDEX = 'schools/index.html';
const KANSAS = 'schools/ks/index.html';
const MISSOURI = 'schools/mo/index.html';
/** What the day's paragraphs say, without how it is counted. */
const said = (files: Map<string, string>, file: string): string[] =>
  countOf(files, file).slice(0, -3);
const at = (builtAt: string, days: Days, zone?: (district: number) => string) =>
  build(madeInputs(WORLD, builtAt, days, zone === undefined ? {} : { zone }));

describe('the count of closed districts', () => {
  it('says on a storm morning how many are closed, with the day, the file’s time and the rest apart', () => {
    // Built at 6:50 AM in Kansas; the file is of 6:40.
    const files = at('2026-12-01T12:50:00Z', { [TUE]: STORM });
    const kansas = tally(STORM, (d) => !inMissouri(d));
    const missouri = tally(STORM, inMissouri);
    expect([kansas, missouri]).toEqual([6, 2]);
    expect(countOf(files, KANSAS)).toEqual([
      `${String(kansas)} school districts in Kansas are closed Tue, Dec 1, as posted by 6:40 AM CST. ` +
        'Also posted: 1 district delayed, 1 remote, 1 out early, 1 with some schools closed and 1 with other changes at some schools. ' +
        'Private schools: 2 closed and 1 delayed. Public schools outside a district: 1 closed.',
      closedCountCopy.from,
      `${closedCountCopy.counts} Snowlight has found nothing so far for the other schools and districts in Kansas. Some closings can be missing, and more can be posted at any time.`,
      closedCountCopy.link,
    ]);
    expect(said(files, MISSOURI)).toEqual([
      `${String(missouri)} school districts in Missouri are closed Tue, Dec 1, as posted by 6:40 AM CST. Also posted: 1 district delayed.`,
    ]);
    // The whole map's is the states' together, on the clock in the east.
    expect(countOf(files, INDEX)).toEqual([
      `${String(kansas + missouri)} school districts are closed Tue, Dec 1, as posted by 7:40 AM EST. ` +
        'Also posted: 2 districts delayed, 1 remote, 1 out early, 1 with some schools closed and 1 with other changes at some schools. ' +
        'Private schools: 2 closed and 1 delayed. Public schools outside a district: 1 closed.',
      closedCountCopy.from,
      `${closedCountCopy.counts} ${closedCountCopy.limits}`,
      closedCountCopy.link,
    ]);
    // The number the page's own list gives: the districts whose row says "Closed".
    const list = (files.get(KANSAS) ?? '').split('<section class=all>')[0] ?? '';
    const rows = [...list.matchAll(/<li><a href=\/districts\/.*?<\/a>/gu)].map(([row]) => row);
    expect(rows.filter((row) => row.includes('<b class=closed>Closed</b>'))).toHaveLength(kansas);
  });

  it('adds up over the whole map as the map’s own file has it', () => {
    const states = ['OH', 'PA', 'NY', 'CA'];
    const rows = states.flatMap((state) => [
      { school: firstOf(state), status: 0 as const },
      { school: firstOf(state) + 1, status: 0 as const },
    ]);
    const files = build(countryAt('2026-12-01T11:50:00Z', { posted: { [TUE]: rows } }));
    expect(tally(rows, undefined, COUNTRY)).toBe(8);
    expect(said(files, INDEX)).toEqual([
      '8 school districts are closed Tue, Dec 1, as posted by 6:40 AM EST.',
    ]);
    const each = MAP_STATES.map((state) => {
      const text = said(files, `schools/${state.toLowerCase()}/index.html`)[0] ?? '';
      return Number(/^(\d+) school district/u.exec(text)?.[1] ?? 0);
    });
    expect(each.reduce((sum, n) => sum + n, 0)).toBe(8);
  });

  it('says one district as one', () => {
    const files = at('2026-12-01T12:50:00Z', { [TUE]: some(2, 3) });
    expect(said(files, KANSAS)).toEqual([
      '1 school district in Kansas is closed Tue, Dec 1, as posted by 6:40 AM CST.',
    ]);
    expect(said(files, INDEX)).toEqual([
      '1 school district is closed Tue, Dec 1, as posted by 7:40 AM EST.',
    ]);
  });

  it('never calls a district closed for some of its schools, nor private schools a district', () => {
    // One of three in each of two districts, and a delay: no district is closed.
    const rows = [...some(0, 1), ...some(1, 1), ...some(2, 3, 1), { school: PRIVATE, status: 0 }];
    expect(tally(rows as MadeRow[])).toBe(0);
    const files = at('2026-12-01T12:50:00Z', { [TUE]: rows as MadeRow[] });
    expect(said(files, KANSAS)).toEqual([
      'No school district in Kansas is posted as closed for Tue, Dec 1 so far, as of 6:40 AM CST. ' +
        'Also posted: 1 district delayed and 2 with some schools closed. Private schools: 1 closed.',
    ]);
    // Half of its schools closed and half delayed: once, as closed.
    const half = [...some(0, 2), { school: 2, status: 1 }, { school: 3, status: 1 }] as MadeRow[];
    expect(tally(half)).toBe(1);
    expect(said(at('2026-12-01T12:50:00Z', { [TUE]: half }), KANSAS)).toEqual([
      '1 school district in Kansas is closed Tue, Dec 1, as posted by 6:40 AM CST.',
    ]);
  });

  it('says with nothing posted that nothing is so far, on a break day and a weekend too, never that schools are open', () => {
    const quiet = at('2026-12-01T12:50:00Z', {});
    expect(said(quiet, KANSAS)).toEqual([
      'Nothing is posted in Kansas for Tue, Dec 1 so far, as of 6:40 AM CST.',
    ]);
    expect(said(quiet, INDEX)).toEqual([
      'Nothing is posted for Tue, Dec 1 so far, as of 7:40 AM EST.',
    ]);
    const off = at('2026-12-29T12:50:00Z', {});
    expect(said(off, INDEX)).toEqual([
      'Nothing is posted for Tue, Dec 29 so far, as of 7:40 AM EST.',
    ]);
    // A Saturday: the Monday after it.
    const weekend = at('2026-12-05T14:00:00Z', { '2026-12-07': some(0, 3) });
    expect(said(weekend, INDEX)).toEqual([
      '1 school district will be closed Mon, Dec 7, as posted by 8:50 AM EST on Sat, Dec 5.',
    ]);
    for (const files of [quiet, off]) {
      for (const file of [INDEX, KANSAS]) {
        expect(countOf(files, file)).toHaveLength(4);
        expect(countOf(files, file).join(' ')).not.toMatch(/\bopen\b/iu);
        const head = (files.get(file) ?? '').split('</head>')[0] ?? '';
        expect(head).not.toMatch(/Nothing is posted|No closing|school districts? (?:is|are)/iu);
      }
    }
  });

  it('gives tomorrow a sentence of its own, and tells the day that is over as past', () => {
    const next = [...some(0, 3), ...some(12, 3), ...some(13, 3)];
    expect(tally(next)).toBe(3);
    const days = { [TUE]: STORM, [WED]: next };
    const starts = (files: Map<string, string>, file: string): string[] =>
      said(files, file).map((text) => /^.*?(?=\. |\.$)/u.exec(text)?.[0] ?? '');
    // 2:30 PM in Kansas: the day goes on.
    const noon = at('2026-12-01T20:30:00Z', days);
    expect(starts(noon, INDEX)).toEqual([
      '8 school districts are closed Tue, Dec 1, as posted by 3:20 PM EST',
      '3 school districts will be closed Wed, Dec 2, as posted by 3:20 PM EST on Tue, Dec 1',
    ]);
    // 7 PM there.
    const evening = at('2026-12-02T01:00:00Z', days);
    expect(starts(evening, INDEX)).toEqual([
      '3 school districts will be closed Wed, Dec 2, as posted by 7:50 PM EST on Tue, Dec 1',
      '8 school districts were closed Tue, Dec 1, as posted by 7:50 PM EST',
    ]);
    expect(starts(evening, KANSAS)).toEqual([
      '1 school district in Kansas will be closed Wed, Dec 2, as posted by 6:50 PM CST on Tue, Dec 1',
      '6 school districts in Kansas were closed Tue, Dec 1, as posted by 6:50 PM CST',
    ]);
    // In the evening of a day with nothing, the next one alone.
    expect(starts(at('2026-12-02T01:00:00Z', {}), KANSAS)).toEqual([
      'Nothing is posted in Kansas for Wed, Dec 2 so far, as of 6:50 PM CST on Tue, Dec 1',
    ]);
  });

  it('never calls yesterday’s closings those of the day it is, past midnight', () => {
    const days = { [TUE]: STORM, [WED]: some(0, 3) };
    const kansas = tally(STORM, (d) => !inMissouri(d));
    // 12:04 AM in Kansas, with the file of 11:54 PM.
    const files = at('2026-12-02T06:04:00Z', days);
    expect(said(files, KANSAS)[1]).toMatch(
      new RegExp(
        `^${String(kansas)} school districts in Kansas were closed Tue, Dec 1, as posted by 11:54 PM CST\\.`,
        'u',
      ),
    );
    // The file of 12:54 AM in the east is of Wednesday there, and has let go of Tuesday.
    expect(said(files, INDEX)).toEqual([
      '1 school district is closed Wed, Dec 2, as posted by 12:54 AM EST.',
    ]);
    // Half an hour later the file is of Wednesday in Kansas too.
    expect(said(at('2026-12-02T06:34:00Z', days), KANSAS)).toEqual([
      '1 school district in Kansas is closed Wed, Dec 2, as posted by 12:24 AM CST.',
    ]);
  });

  it('keeps the clock of most schools in a state of two zones, and no half of a day near midnight', () => {
    // Districts 1 to 3 in the east, the others of Kansas on Central time.
    const zone = (d: number): string => (d < 3 ? 'America/New_York' : 'America/Chicago');
    const days = { [TUE]: STORM, [WED]: some(0, 3) };
    const morning = at('2026-12-01T12:50:00Z', days, zone);
    expect(said(morning, KANSAS)[0]).toMatch(
      /^6 school districts in Kansas are closed Tue, Dec 1, as posted by 6:40 AM CST\./u,
    );
    // 10:50 PM Central: every closing of the day is still in the file.
    expect(said(at('2026-12-02T05:00:00Z', days, zone), KANSAS)[1]).toMatch(
      /^6 school districts in Kansas were closed Tue, Dec 1, as posted by 10:50 PM CST\./u,
    );
    // 11:20 PM Central, past midnight in the east: Tuesday is gone there, so no number is given.
    expect(said(at('2026-12-02T05:30:00Z', days, zone), KANSAS)).toEqual([
      '1 school district in Kansas will be closed Wed, Dec 2, as posted by 11:20 PM CST on Tue, Dec 1.',
    ]);
  });

  it('tells the time right on the days the clocks change', () => {
    // Sunday, Nov 1, 2026: 1:30 AM comes twice in the east, first in EDT, then in EST.
    const monday = { '2026-11-02': some(0, 3) };
    const text = (builtAt: string): string => said(at(builtAt, monday), INDEX).join(' ');
    expect(text('2026-11-01T05:40:00Z')).toBe(
      '1 school district will be closed Mon, Nov 2, as posted by 1:30 AM EDT on Sun, Nov 1.',
    );
    expect(text('2026-11-01T06:40:00Z')).toBe(
      '1 school district will be closed Mon, Nov 2, as posted by 1:30 AM EST on Sun, Nov 1.',
    );
    // Monday, Mar 15, 2027, the morning after the clocks go ahead.
    expect(said(at('2027-03-15T10:50:00Z', { '2027-03-15': some(0, 3) }), INDEX)).toEqual([
      '1 school district is closed Mon, Mar 15, as posted by 6:40 AM EDT.',
    ]);
  });

  it('gives no number from a file that is old, missing or of another directory, and keeps its place', () => {
    const inputs = madeInputs(WORLD, '2026-12-01T12:50:00Z', { [TUE]: STORM });
    const closings = inputs.closings as Record<string, unknown>;
    for (const [why, instead] of [
      ['missing', null],
      ['old', { ...closings, generated_at: '2026-12-01T11:19:00Z' }],
      [
        'another',
        {
          ...closings,
          directory: { ...(closings.directory as object), generated_on: '2026-10-13' },
        },
      ],
    ] as const) {
      const files = build({ ...inputs, closings: instead });
      for (const file of [INDEX, KANSAS, MISSOURI]) {
        expect(countOf(files, file), `${why} ${file}`).toEqual([closedCountCopy.missing]);
      }
    }
  });

  it('is on /schools/ and the states’ pages alone, with a link to itself', () => {
    for (const [file, html] of at('2026-12-01T12:50:00Z', { [TUE]: STORM })) {
      const has = [INDEX, KANSAS, MISSOURI].includes(file);
      expect(html.includes(CLOSED_ID), file).toBe(has);
      if (has) expect(html).toMatch(/<a class=ask href=#closed-today>Link to this count<\/a>/u);
    }
  });
});

describe('the count and the record of changes (src/pages/changes.ts)', () => {
  it('is one change of the state’s page when the number changes, and none for a new time', () => {
    let kept: unknown = null;
    const changed = (builtAt: string, days: Days): string[] => {
      let paths: string[] = [];
      build({
        ...madeInputs(WORLD, builtAt, days),
        seen: kept,
        keep: (seen, pages) => {
          kept = JSON.parse(JSON.stringify(seen));
          paths = pages.map(({ path }) => path).filter((path) => /^\/schools\/..\/$/u.test(path));
        },
      });
      return paths;
    };
    const text = (builtAt: string, days: Days): string => said(at(builtAt, days), KANSAS)[0] ?? '';
    const before = { [TUE]: some(0, 3) };
    const after = { [TUE]: [...some(0, 3), ...some(1, 3)] };
    changed('2026-12-01T12:00:00Z', before);
    // Another time in the sentence, and no change.
    expect(text('2026-12-01T12:05:00Z', before)).not.toBe(text('2026-12-01T12:00:00Z', before));
    expect(changed('2026-12-01T12:05:00Z', before)).toEqual([]);
    // One more district closed: once, for that state alone.
    expect(changed('2026-12-01T12:10:00Z', after)).toEqual(['/schools/ks/']);
    expect(changed('2026-12-01T12:15:00Z', after)).toEqual([]);
    // From some of a district's schools to half of them: the number moves, so does the page.
    const partly = { [TUE]: [...some(0, 3), ...some(1, 3), ...some(2, 1)] };
    changed('2026-12-01T12:20:00Z', partly);
    const most = { [TUE]: [...some(0, 3), ...some(1, 3), ...some(2, 2)] };
    expect(changed('2026-12-01T12:25:00Z', most)).toEqual(['/schools/ks/']);
    // The day over by the clock alone: the sentence says "were", and nothing new was posted.
    expect(changed('2026-12-01T21:10:00Z', most)).toEqual([]);
    expect(text('2026-12-01T21:10:00Z', most)).toMatch(/^Nothing is posted in Kansas for Wed/u);
  });
});

describe('the words of the count', () => {
  it('keep the house style, and never say all, only, today or open', () => {
    const none = { closed: 0, delayed: 0, remote: 0, earlyDismissal: 0 };
    const beside = {
      districts: { closed: 1212, delayed: 14, remote: 2, earlyDismissal: 1 },
      partly: { closed: 5, other: 1 },
      privates: { ...none, closed: 30 },
      publics: { ...none, remote: 1 },
    };
    const file = new Date('2026-11-30T23:40:00Z');
    const words = [
      ...Object.values(closedCountCopy),
      closedCountFormat.others(beside),
      ...(['over', 'now', 'ahead'] as const).flatMap((when) =>
        [beside, { ...beside, districts: none }].map((each) =>
          closedCountFormat.sentence(
            { day: when === 'ahead' ? TUE : MON, when, state: null, beside: each },
            file,
            'America/New_York',
          ),
        ),
      ),
    ];
    for (const text of words) {
      // The clock is as every time on a page has it ("6:40 AM EST").
      expect(problems(text.replaceAll(' EST', '')), text).toEqual([]);
      expect(text).not.toMatch(/\b(?:all|only|today|tomorrow|open)\b/iu);
    }
    expect(plain(words.at(-2) ?? '')).toBe(
      '1,212 school districts will be closed Tue, Dec 1, as posted by 6:40 PM EST on Mon, Nov 30.',
    );
  });

  it('say how often the lists are read as the reader does it (pipeline/snowlight/live/cadence.py)', () => {
    const cadence = readFileSync(
      path.join(process.cwd(), '../pipeline/snowlight/live/cadence.py'),
      'utf8',
    );
    expect(cadence).toContain('WINDOWS: Final = ((time(18), time(23)), (time(4), time(9)))');
    expect(cadence).toContain('BOOSTED: Final = timedelta(minutes=5)');
    expect(cadence).toContain('CALM_FLOOR: Final = timedelta(minutes=30)');
    expect(closedCountCopy.from).toContain(
      'about every 5 minutes in the morning and evening, and about every 30 minutes at other times.',
    );
  });
});
