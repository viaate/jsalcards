/**
 * The chance's place on a school's and a district's page while no school day is ahead in the
 * predictions file (src/pages/lines.ts): a Friday from 7:30 AM, a weekend, a break. It says when
 * the next chance shows, in the school panel's own words, on the page, in the id file and after the
 * page's live refresh alike; a chance that leaves the page for it is a change, the words turning later
 * are none; and a page with a chance is as it was.
 */
import { describe, expect, it } from 'vitest';

import { waitLine } from '../src/app/chance';
import { schoolView } from '../src/app/school';
import { chanceCopy } from '../src/copy-chance';
import { format } from '../src/copy-format';
import { pagesCopy } from '../src/copy-pages';
import { parseClosings } from '../src/data/closings';
import { parsePredictions } from '../src/data/map-day';
import { schoolOutlook, schoolStatus } from '../src/data/school-day';
import { recordOf } from '../src/data/details';
import { buildPages } from '../src/pages/build';
import type { PagesSummary, RawInputs } from '../src/pages/build';
import type { ChangedPage } from '../src/pages/changes';
import { refresh } from '../src/pages/live';
import { pickAddresses } from '../tools/indexnow';
import {
  BELINDER,
  BORDER_STAR,
  NO_FIXES,
  NORTH,
  ROWS,
  SHAWNEE_MISSION_EAST,
  STAMP,
  closings,
  detailsIndex,
  meta,
  predictions,
  shard,
} from './fixtures/school-pages';
import type { FixtureRow } from './fixtures/school-pages';

const CENTRAL = 'America/Chicago';
const EASTERN = 'America/New_York';
const BREAK = 'Most schools are on winter break. Snow day chances are back Sunday, Jan\u00a03.';
const EVE = 'Snow day chances are back Sunday, Jan\u00a03, after winter break.';
const WEEKEND = 'Monday’s chance of no school shows up here on Sunday.';

/** A moment of the site: the live files of its instant, read by a build five minutes later. */
interface Moment {
  /** When both live files were made. */
  readonly at: string;
  /** The two days the predictions file holds, by the Pacific's clock, and each one's chance. */
  readonly days: readonly [string, string];
  readonly chances: readonly [number | null, number | null];
  readonly zone?: string;
  readonly posted?: Readonly<Record<string, readonly FixtureRow[]>>;
}

function files(moment: Moment): {
  readonly closings: unknown;
  readonly predictions: { districts: { time_zone: string }[] };
} {
  const [today, tomorrow] = moment.chances;
  const file = predictions(moment.at, moment.days, [today, 0.1, tomorrow, 0.1]) as {
    districts: { time_zone: string }[];
  };
  for (const district of file.districts) district.time_zone = moment.zone ?? CENTRAL;
  return { closings: closings(moment.at, moment.posted ?? {}), predictions: file };
}

function later(at: string, minutes: number): Date {
  return new Date(Date.parse(at) + minutes * 60_000);
}

interface Built {
  readonly files: ReadonlyMap<string, string>;
  readonly summary: PagesSummary;
  readonly seen: unknown;
  readonly changed: readonly ChangedPage[];
}

function build(moment: Moment, overrides: Partial<RawInputs> = {}): Built {
  const written = new Map<string, string>();
  let seen: unknown = null;
  let changed: readonly ChangedPage[] = [];
  const summary = buildPages(
    {
      meta: meta(),
      detailsIndex: detailsIndex(),
      shard: () => shard(),
      fixes: NO_FIXES,
      alike: [],
      standing: null,
      ...files(moment),
      builtAt: later(moment.at, 5),
      css: '/pages/0.css',
      live: '/pages/0.js',
      keep: (file, pages) => {
        seen = JSON.parse(JSON.stringify(file));
        changed = pages;
      },
      ...overrides,
    },
    (file, text) => written.set(file, text),
  );
  return { files: written, summary, seen, changed };
}

function pageOf(built: Built, id: string): string {
  const found = [...built.files].find(([file]) => file.endsWith(`-${id}/index.html`));
  if (found === undefined) throw new Error(`no page for ${id}`);
  return found[1];
}
const idOf = (row: number): string => ROWS[row]?.[0] ?? '';

/** A page's part under "Snow day chance", up to the link to the map. */
function chanceIn(html: string): string {
  return /<h2>Snow day chance<\/h2>(.*?)<p><a /u.exec(html)?.[1] ?? '';
}

/** The one line in the chance's place. */
function lineIn(html: string): string {
  return /^<ul><li>([^<]*)<\/li><\/ul>/u.exec(chanceIn(html))?.[1] ?? '';
}

/** What the id file says for the school in the chance's place. */
function idFileSays(built: Built, id: string): string {
  const line = [...built.files]
    .filter(([file]) => file.startsWith('schools/ids/'))
    .flatMap(([, text]) => text.split('\n'))
    .find((each) => each.startsWith(`${id} | `));
  return line?.split(' | ')[4] ?? '';
}

/** What the school's panel says in the chance's place from the same files at their own time. */
function panelSays(moment: Moment, row: number): string | null {
  const now = new Date(moment.at);
  const read = files(moment);
  const record = recordOf(ROWS[row] as never, row, STAMP);
  const live = parseClosings(read.closings);
  const timeZone = moment.zone ?? CENTRAL;
  const view = schoolView({
    id: record.id,
    hint: null,
    record,
    settled: true,
    status: schoolStatus({
      school: row,
      directory: STAMP,
      closings: live,
      covered: null,
      now,
      timeZone,
    }),
    closings: live,
    outlook: schoolOutlook({
      district: record.district?.index ?? null,
      directory: STAMP,
      shipped: true,
      predictions: parsePredictions(read.predictions),
      now,
    }),
    now,
    timeZone,
  });
  return view?.waitLine ?? null;
}

/** A normal Friday, 7:50 AM in Kansas City: its own day is under way, and Saturday is none. */
const FRIDAY: Moment = {
  at: '2026-12-11T13:50:00Z',
  days: ['2026-12-11', '2026-12-12'],
  chances: [0.06, null],
};
const SATURDAY: Moment = {
  at: '2026-12-12T18:00:00Z',
  days: ['2026-12-12', '2026-12-13'],
  chances: [null, null],
};
/** 12:30 AM on Sunday in the east, when the file still holds the Pacific's Saturday and Sunday. */
const SUNDAY_EARLY: Moment = {
  at: '2026-12-13T05:30:00Z',
  days: ['2026-12-12', '2026-12-13'],
  chances: [null, null],
  zone: EASTERN,
};
/** After the first pass past midnight in the west, the file holds Monday. */
const SUNDAY: Moment = {
  at: '2026-12-13T09:00:00Z',
  days: ['2026-12-13', '2026-12-14'],
  chances: [null, 0.02],
};
/** The last school day before the break, Wednesday, Dec 23, once it is under way. */
const LAST_DAY: Moment = {
  at: '2026-12-23T14:00:00Z',
  days: ['2026-12-23', '2026-12-24'],
  chances: [0.11, null],
};
/** 6 PM in Kansas City on Sunday, Dec 27. */
const DEC_27: Moment = {
  at: '2026-12-28T00:00:00Z',
  days: ['2026-12-27', '2026-12-28'],
  chances: [null, null],
};
/** Saturday, Jan 2: the break's last day but for the weekend it ends in. */
const JAN_2: Moment = {
  at: '2027-01-02T18:00:00Z',
  days: ['2027-01-02', '2027-01-03'],
  chances: [null, null],
};
const JAN_3_EARLY: Moment = {
  at: '2027-01-03T05:30:00Z',
  days: ['2027-01-02', '2027-01-03'],
  chances: [null, null],
  zone: EASTERN,
};
/** Just after the first pass past midnight in the west on Sunday, Jan 3. */
const JAN_3: Moment = {
  at: '2027-01-03T08:20:00Z',
  days: ['2027-01-03', '2027-01-04'],
  chances: [null, 0.04],
};

describe('a page with no school day ahead says when the next chance shows', () => {
  it('in the panel’s words, on the school’s page, its district’s and in the id file, with its Updated time', () => {
    // Each with the last day before the next one shows, after which a copy of the page is old.
    for (const [moment, line, updated, until] of [
      [FRIDAY, WEEKEND, 'Fri, Dec 11, 7:50\u00a0AM CST', 'Sat, Dec 12'],
      [SATURDAY, WEEKEND, 'Sat, Dec 12, 12:00\u00a0PM CST', 'Sat, Dec 12'],
      [LAST_DAY, EVE, 'Wed, Dec 23, 8:00\u00a0AM CST', 'Sat, Jan 2'],
      [DEC_27, BREAK, 'Sun, Dec 27, 6:00\u00a0PM CST', 'Sat, Jan 2'],
      [JAN_2, BREAK, 'Sat, Jan 2, 12:00\u00a0PM CST', 'Sat, Jan 2'],
    ] as const) {
      const built = build(moment);
      expect(panelSays(moment, BELINDER)).toBe(line);
      const said = `<ul><li>${line}</li></ul><p class=at>Updated <time datetime=${moment.at}>${updated}</time>. After ${until}, this copy is old: open this page again.</p>`;
      for (const id of [...ROWS.map(([own]) => own), '2011640', '2916400']) {
        expect(chanceIn(pageOf(built, id)), `${id} ${moment.at}`).toBe(said);
      }
      for (const [id] of ROWS) expect(idFileSays(built, id)).toBe(`${line} · Updated ${updated}`);
      // It is no chance: none is counted, and no sentence says which school it is for.
      expect([built.summary.withChance, built.summary.withWait]).toEqual([0, ROWS.length]);
      for (const [file, text] of built.files) {
        if (!file.endsWith('.html') && !file.startsWith('schools/ids/')) continue;
        expect(text, file).not.toContain(pagesCopy.chanceMissing);
        expect(text, file).not.toContain('This chance is for');
      }
    }
  });

  it('names the day it shows even on that day, in the hours after midnight in the east', () => {
    for (const [moment, line, panel, until] of [
      [
        SUNDAY_EARLY,
        WEEKEND,
        'Monday’s chance of no school shows up here later today.',
        'Sun, Dec 13',
      ],
      [
        JAN_3_EARLY,
        BREAK,
        'Most schools are on winter break. Snow day chances are back later today.',
        'Sun, Jan 3',
      ],
    ] as const) {
      const built = build(moment);
      expect(panelSays(moment, BELINDER)).toBe(panel);
      expect(lineIn(pageOf(built, idOf(BELINDER)))).toBe(line);
      // A copy is old after that same day: no day already over is ever named.
      expect(chanceIn(pageOf(built, idOf(BELINDER)))).toContain(
        `</time>. After ${until}, this copy is old: open this page again.</p>`,
      );
      expect(lineIn(pageOf(built, '2011640'))).toBe(line);
      expect(idFileSays(built, idOf(BELINDER))).toContain(`${line} · Updated Sun, `);
    }
  });

  it('gives the chance itself from the first pass that has one', () => {
    for (const [moment, said] of [
      [SUNDAY, 'Chance of no school on Mon, Dec 14: 2% · Delayed start: 10%'],
      [JAN_3, 'Chance of no school on Mon, Jan 4: 4% · Delayed start: 10%'],
      // A Friday's own chance, until 7:30 AM there.
      [
        { ...FRIDAY, at: '2026-12-11T13:20:00Z' },
        'Chance of no school on Fri, Dec 11: 6% · Delayed start: 10%',
      ],
    ] as const) {
      const built = build(moment);
      expect(lineIn(pageOf(built, idOf(BELINDER)))).toBe(said);
      expect(lineIn(pageOf(built, '2011640'))).toBe(said);
      expect(idFileSays(built, idOf(BELINDER))).toContain(said);
    }
  });

  it('names no day where the file and the calendar differ on tomorrow, as the panel does', () => {
    const moment: Moment = {
      at: '2027-01-12T14:00:00Z',
      days: ['2027-01-12', '2027-01-13'],
      chances: [0.05, null],
    };
    expect(panelSays(moment, BELINDER)).toBe(chanceCopy.waitLine);
    expect(lineIn(pageOf(build(moment), idOf(BELINDER)))).toBe(chanceCopy.waitLine);
  });

  it('still points to the live map where the file cannot say: none, stale, another directory’s, no zone', () => {
    const read = files(DEC_27);
    const other = { ...STAMP, generated_on: '2026-10-15' };
    for (const overrides of [
      { predictions: null },
      { builtAt: later(DEC_27.at, 91) },
      { predictions: { ...read.predictions, directory: other } },
      { predictions: { ...read.predictions, districts: [] } },
    ]) {
      const built = build(DEC_27, overrides);
      for (const id of [idOf(BELINDER), '2011640']) {
        expect(chanceIn(pageOf(built, id))).toBe(`<p>${pagesCopy.chanceMissing}</p>`);
      }
      expect(idFileSays(built, idOf(BELINDER))).toBe(pagesCopy.chanceMissing);
    }
  });

  it('points to the live map where the next chance’s own day is decided: for the school, and for a district by all its schools', () => {
    // On Friday, East is closed for Monday already: its panel gives no line.
    const moment: Moment = {
      ...FRIDAY,
      posted: { '2026-12-14': [{ school: SHAWNEE_MISSION_EAST, status: 0, ago: 5 }] },
    };
    const built = build(moment);
    expect(panelSays(moment, SHAWNEE_MISSION_EAST)).toBeNull();
    const map = `<p>${pagesCopy.chanceMissing}</p>`;
    expect(chanceIn(pageOf(built, idOf(SHAWNEE_MISSION_EAST)))).toBe(map);
    expect(panelSays(moment, NORTH)).toBe(WEEKEND);
    // Its district too: one school of several decides no day for the others, whose chance is to come.
    for (const id of [idOf(NORTH), '2011640', idOf(BORDER_STAR), '2916400']) {
      expect(lineIn(pageOf(built, id))).toBe(WEEKEND);
    }
    // Every school of it: no chance is to come for that day, its own or a later one.
    const own = ROWS.flatMap(([id], school) => (id.startsWith('201164') ? [school] : []));
    expect(own.length).toBeGreaterThan(1);
    for (const [day, said] of [
      // The day under way: Monday's chance still comes on Sunday.
      ['2026-12-11', WEEKEND],
      ['2026-12-14', null],
    ] as const) {
      const posted = { [day]: own.map((school) => ({ school, status: 0, ago: 90 }) as const) };
      const all = build({ ...FRIDAY, posted });
      const own2011640 = pageOf(all, '2011640');
      if (said === null) expect(chanceIn(own2011640), day).toBe(map);
      else expect(lineIn(own2011640), day).toBe(said);
      expect(lineIn(pageOf(all, '2916400')), day).toBe(WEEKEND);
      const but = { [day]: posted[day]?.slice(1) ?? [] };
      expect(lineIn(pageOf(build({ ...FRIDAY, posted: but }), '2011640')), day).toBe(WEEKEND);
    }
  });

  it('says when the next chance shows for a school with a closing posted before then', () => {
    // A closing for the day itself, for tomorrow and for both, on a Friday and in the winter break;
    // the school's panel, whose place for a chance the closing takes, gives no line.
    for (const [moment, day, line] of [
      [FRIDAY, '2026-12-11', WEEKEND],
      [LAST_DAY, '2026-12-23', EVE],
      [DEC_27, '2026-12-27', BREAK],
      [DEC_27, '2026-12-28', BREAK],
      [DEC_27, '2026-12-30', BREAK],
    ] as const) {
      const closed: Moment = {
        ...moment,
        posted: { [day]: [{ school: NORTH, status: 0, ago: 90 }] },
      };
      const built = build(closed);
      const page = pageOf(built, idOf(NORTH));
      // Once, under the closing, by the day the map shows: from 3:30 PM the next.
      const until = [...page.matchAll(/After ([^<]+?), this copy is old/gu)].map(([, on]) => on);
      expect(until, day).toEqual([format.day(moment.days[moment === DEC_27 ? 1 : 0])]);
      expect(page.indexOf('this copy is old'), day).toBeLessThan(
        page.indexOf('<h2>Snow day chance</h2>'),
      );
      expect(panelSays(closed, NORTH), day).toBeNull();
      expect(lineIn(page), day).toBe(line);
      expect(page, day).toContain('Closed ');
      expect(idFileSays(built, idOf(NORTH)), day).toContain(`${line} · Updated `);
      // And the live refresh of a page from ten minutes before writes the same.
      const before = { ...moment, at: later(moment.at, -10).toISOString().replace('.000', '') };
      const doc = new DOMParser().parseFromString(pageOf(build(before), idOf(NORTH)), 'text/html');
      expect(refresh(doc, files(closed), later(closed.at, 5), STAMP)).toBe(true);
      const said = new DOMParser().parseFromString(page, 'text/html');
      expect(doc.querySelector('main')?.innerHTML).toBe(said.querySelector('main')?.innerHTML);
    }
    // Closed on the first day after the break too: no chance is to come for that day.
    const after: Moment = {
      ...DEC_27,
      posted: { '2027-01-04': [{ school: NORTH, status: 0, ago: 90 }] },
    };
    expect(chanceIn(pageOf(build(after), idOf(NORTH)))).toBe(`<p>${pagesCopy.chanceMissing}</p>`);
  });
});

describe('a chance that leaves a page is a change of it, the words in its place later are none', () => {
  /**
   * One build after another: how many pages each finds changed, and what IndexNow would be told: of
   * low chances only the high school's and the districts' whose turn it is that day.
   */
  function builds(moments: readonly Moment[]): { changed: number; told: number; dates: string }[] {
    let seen: unknown = null;
    return moments.map((moment) => {
      const built = build(moment, { seen });
      seen = built.seen;
      const before = { schema_version: 1, day: '2026-01-01', sent: 0, other: 0, urls: [] };
      const dates = [...built.files]
        .flatMap(([, text]) => [
          ...text.matchAll(/<lastmod>[^<]*<\/lastmod>|"dateModified":"[^"]*"/gu),
        ])
        .map(([date]) => date);
      return {
        changed: built.changed.length,
        told: pickAddresses(built.changed, before, later(moment.at, 5)).urls.length,
        dates: dates.join(' '),
      };
    });
  }
  const central = (moment: Moment): Moment => ({ ...moment, zone: CENTRAL });

  it('over a Friday, a Saturday and a Sunday, until Monday’s chance is there', () => {
    const early = { ...FRIDAY, at: '2026-12-11T13:20:00Z' };
    const [first, ...rest] = builds([early, FRIDAY, SATURDAY, central(SUNDAY_EARLY), SUNDAY]);
    expect(first).toEqual({ changed: 0, told: 0, dates: '' });
    // Friday's own chance leaves the four schools of Shawnee Mission and their district as the day
    // gets under way; Kansas City 33 had none. Then nothing moves for two days.
    const left = rest[0]?.dates ?? '';
    expect(rest[0]).toMatchObject({ changed: 5, told: 1 });
    expect(left).toContain('2026-12-11T13:55:00Z');
    const none = { changed: 0, told: 0, dates: left };
    expect(rest.slice(1, 3)).toEqual([none, none]);
    expect(rest[3]).toMatchObject({ changed: 5, told: 1 });
    expect(rest[3]?.dates).toContain('2026-12-13T09:05:00Z');
    expect(rest[3]?.dates).not.toContain('2026-12-11');
  });

  it('over the winter break, its last school day and its last day, until the first chance is there', () => {
    const early = { ...LAST_DAY, at: '2026-12-23T13:00:00Z' };
    const found = builds([
      {
        at: '2026-12-22T13:00:00Z',
        days: ['2026-12-22', '2026-12-23'],
        chances: [0.06, 0.11],
      },
      early,
      LAST_DAY,
      DEC_27,
      JAN_2,
      central(JAN_3_EARLY),
      JAN_3,
      { ...JAN_3, at: '2027-01-03T18:00:00Z' },
    ]);
    // Dec 23's chance is news, and leaves as Dec 23 gets under way; then nothing moves for ten days.
    const moved = found[2]?.dates ?? '';
    expect(found.map(({ changed }) => changed)).toEqual([0, 5, 5, 0, 0, 0, 5, 0]);
    expect(found.map(({ told }) => told)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(found[1]?.dates).toContain('2026-12-23T13:05:00Z');
    expect(moved).toContain('2026-12-23T14:05:00Z');
    for (const { dates } of found.slice(3, 6)) expect(dates).toBe(moved);
    expect(found[6]?.dates).not.toBe(moved);
    expect(found[7]?.dates).toBe(found[6]?.dates);
  });

  it('nor is the record of what was seen, so a build in a break keeps nothing new', () => {
    const first = build(LAST_DAY);
    const second = build(DEC_27, { seen: first.seen });
    expect(second.seen).toEqual(first.seen);
  });

  it('counts the first chance also for a page first seen in the break, and only once', () => {
    // No earlier build has a chance to compare with: the record starts with none yet.
    const found = builds([
      DEC_27,
      JAN_2,
      central(JAN_3_EARLY),
      JAN_3,
      { ...JAN_3, at: '2027-01-03T18:00:00Z' },
    ]);
    expect(found.map(({ changed, told }) => [changed, told])).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
      [5, 0],
      [0, 0],
    ]);
    expect(found.slice(0, 3).map(({ dates }) => dates)).toEqual(['', '', '']);
    expect(found[3]?.dates).toContain('2027-01-03T08:25:00Z');
    expect(found[4]?.dates).toBe(found[3]?.dates);
  });
});

describe('the live refresh of such a page (src/pages/live.ts)', () => {
  const parsed = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
  const main = (doc: Document): string => doc.querySelector('main')?.innerHTML ?? '';

  it('writes when the next chance shows, and the chance once there is one, as the build writes them', () => {
    const id = idOf(BELINDER);
    const doc = parsed(pageOf(build({ ...FRIDAY, at: '2026-12-11T13:20:00Z' }), id));
    expect(doc.querySelectorAll('main p.for')).toHaveLength(1);
    for (const moment of [FRIDAY, SATURDAY, SUNDAY, LAST_DAY, DEC_27, JAN_2, JAN_3]) {
      expect(refresh(doc, files(moment), later(moment.at, 5), STAMP)).toBe(true);
      expect(main(doc), moment.at).toBe(main(parsed(pageOf(build(moment), id))));
    }
    // And the live map again once the file is stale.
    refresh(doc, files(DEC_27), later(DEC_27.at, 91), STAMP);
    expect(main(doc)).toContain(`<h2>Snow day chance</h2><p>${pagesCopy.chanceMissing}</p>`);
  });
});

describe('a page with a chance', () => {
  it('says it with its day, its time, the day after which a copy of the page is old, and which school it is for', () => {
    const built = build(JAN_3);
    expect(chanceIn(pageOf(built, idOf(BELINDER)))).toBe(
      '<ul><li>Chance of no school on Mon, Jan 4: 4% · Delayed start: 10%</li></ul><p class=at>Updated <time datetime=2027-01-03T08:20:00Z>Sun, Jan 3, 2:20\u00a0AM CST</time>. After Mon, Jan 4, this copy is old: open this page again.</p><p class=for>This chance is for Belinder Elementary, grades PK–6, at 7230 Belinder Rd, Prairie Village, KS 66208.</p>',
    );
    expect(chanceIn(pageOf(built, '2011640'))).toBe(
      '<ul><li>Chance of no school on Mon, Jan 4: 4% · Delayed start: 10%</li></ul><p class=at>Updated <time datetime=2027-01-03T08:20:00Z>Sun, Jan 3, 2:20\u00a0AM CST</time>. After Mon, Jan 4, this copy is old: open this page again.</p>',
    );
    expect(idFileSays(built, idOf(BELINDER))).toBe(
      'Chance of no school on Mon, Jan 4: 4% · Delayed start: 10% · Updated Sun, Jan 3, 2:20\u00a0AM CST',
    );
  });

  it('and the words for the panels are as they were: only a page asks for the day by name', () => {
    const now = new Date(SUNDAY_EARLY.at);
    const outlook = schoolOutlook({
      district: 0,
      directory: STAMP,
      shipped: true,
      predictions: parsePredictions(files(SUNDAY_EARLY).predictions),
      now,
    });
    expect(waitLine(outlook, now)).toContain('later today');
    expect(waitLine(outlook, now, true)).toBe(WEEKEND);
  });
});
