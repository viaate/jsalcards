import { describe, expect, it } from 'vitest';

import { PageChanges, shortKey } from '../src/pages/changes';
import type { ChangesFile, PageKeys } from '../src/pages/changes';

const FIRST = new Date('2026-12-01T12:00:00.400Z');
const LATER = new Date('2026-12-01T12:05:00.900Z');
const LAST = new Date('2026-12-01T12:10:00Z');

const OPEN: PageKeys = { status: '', chance: '2026-12-02', facts: 'a' };

/** One build after another, each seeing one page's keys: what each says of when it changed. */
function builds(...seen: readonly (readonly [Date, PageKeys])[]): (string | null)[] {
  let before: unknown = null;
  return seen.map(([at, keys]) => {
    const changes = new PageChanges(before, at);
    const modified = changes.see('201164001574', '/x/', keys);
    before = JSON.parse(JSON.stringify(changes.file()));
    return modified?.toISOString() ?? null;
  });
}

describe('when a page last really changed (src/pages/changes.ts)', () => {
  it('is unknown until something changes, and never moves for a build that sees the same', () => {
    expect(builds([FIRST, OPEN], [LATER, OPEN], [LAST, OPEN])).toEqual([null, null, null]);
    const closed = { ...OPEN, status: '2026-12-01:0:::0:0' };
    expect(builds([FIRST, OPEN], [LATER, closed], [LAST, closed])).toEqual([
      null,
      '2026-12-01T12:05:00.000Z',
      '2026-12-01T12:05:00.000Z',
    ]);
  });

  it('moves for a status posted or taken down, a chance’s new day, and the page’s own facts', () => {
    const closed = { ...OPEN, status: '2026-12-01:0:::0:0' };
    for (const [was, is] of [
      [OPEN, closed],
      [closed, OPEN],
      [closed, { ...OPEN, status: '2026-12-01:1:120::0:0' }],
      [OPEN, { ...OPEN, chance: '2026-12-03' }],
      [OPEN, { ...OPEN, facts: 'b' }],
    ] as const) {
      expect(builds([FIRST, was], [LATER, is])).toEqual([null, '2026-12-01T12:05:00.000Z']);
    }
  });

  it('keeps what it saw last through a build that cannot say, and takes the next as it is', () => {
    const blind = { status: null, chance: null, facts: null };
    expect(builds([FIRST, OPEN], [LATER, blind], [LAST, OPEN])).toEqual([null, null, null]);
    const closed = { ...OPEN, status: '2026-12-01:0:::0:0' };
    expect(builds([FIRST, OPEN], [LATER, blind], [LAST, closed])[2]).toBe(
      '2026-12-01T12:10:00.000Z',
    );
    // A part never seen before is news to the build, not to a reader: its time is unknown.
    expect(builds([FIRST, blind], [LATER, closed])).toEqual([null, null]);
  });

  it('takes no chance yet as no change, and the first one after it as one', () => {
    const none = { ...OPEN, chance: '' };
    const blind = { ...OPEN, chance: null };
    const next = { ...OPEN, chance: '2026-12-05' };
    const LATE = '2026-12-01T12:10:00.000Z';
    // A chance, none yet, then the next one: one change, at the end.
    expect(builds([FIRST, OPEN], [LATER, none], [LAST, next])).toEqual([null, null, LATE]);
    // The same chance again after none, as a file read late gives it: no change.
    expect(builds([FIRST, OPEN], [LATER, none], [LAST, OPEN])).toEqual([null, null, null]);
    // Seen first with none, even through a build that cannot say.
    expect(builds([FIRST, none], [LATER, none], [LAST, next])).toEqual([null, null, LATE]);
    expect(builds([FIRST, none], [LATER, blind], [LAST, next])).toEqual([null, null, LATE]);
    expect(builds([FIRST, blind], [LATER, none], [LAST, next])).toEqual([null, null, LATE]);
  });

  it('counts what changed, dates nothing it has no record of, and refuses a record it cannot read', () => {
    const first = new PageChanges(null, FIRST);
    for (const id of ['1', '2', '3']) first.see(id, `/${id}/`, OPEN);
    expect([first.changed, first.dated]).toEqual([[], 0]);
    const second = new PageChanges(first.file(), LATER);
    second.see('1', '/1/', { ...OPEN, facts: 'b' });
    second.see('2', '/2/', OPEN);
    expect(second.see('4', '/4/', OPEN)).toBeNull();
    expect(second.changed).toEqual([{ path: '/1/', why: 'facts', chance: null }]);
    expect(second.dated).toBe(1);
    // A page gone from the site is gone from the record.
    expect(Object.keys(second.file().pages)).toEqual(['1', '2', '4']);
    for (const bad of [undefined, 'x', [], { schema_version: 2, pages: {} }, { schema_version: 1 }])
      expect(new PageChanges(bad, LATER).see('1', '/1/', { ...OPEN, facts: 'b' })).toBeNull();
    for (const row of [
      null,
      [],
      ['', '', 'a'],
      ['', '', 'a', 'x'],
      [1, '', 'a', 0],
      ['', '', 2, 0],
    ]) {
      const record = { schema_version: 1, pages: { 1: row } };
      expect(new PageChanges(record, LATER).see('1', '/1/', { ...OPEN, facts: 'b' })).toBeNull();
    }
  });

  it('says what of a page changed, a status before a chance before a fact', () => {
    const first = new PageChanges(null, FIRST);
    for (const id of ['1', '2']) first.see(id, `/${id}/`, OPEN);
    const second = new PageChanges(first.file(), LATER);
    second.see('1', '/1/', { status: 'x', chance: '2026-12-03', facts: 'b' }, 0.4);
    second.see('2', '/2/', { ...OPEN, chance: '2026-12-03', facts: 'b' }, 0.1);
    expect(second.changed).toEqual([
      { path: '/1/', why: 'status', chance: 0.4 },
      { path: '/2/', why: 'chance', chance: 0.1 },
    ]);
  });

  describe('a closing whose day is only over', () => {
    const MON = '2026-12-07:0:::0:0';
    const TUE = '2026-12-08:0:::0:0';
    const posted = (today: string, ...rows: readonly string[]): PageKeys => ({
      ...OPEN,
      status: shortKey(rows),
      posted: { rows: rows.join(' '), today },
    });
    /** One build after another of one page: what each found changed, and the last record. */
    function whys(
      seen: readonly PageKeys[],
      from: unknown = null,
    ): { whys: (string | null)[]; record: unknown } {
      let record = from;
      const found = seen.map((keys) => {
        const changes = new PageChanges(record, LATER);
        const modified = changes.see('1', '/1/', keys);
        const why = changes.changed[0]?.why ?? null;
        // Whatever it is called, it moves the page's lastmod.
        if (why !== null) expect(modified?.toISOString()).toBe('2026-12-01T12:05:00.000Z');
        record = JSON.parse(JSON.stringify(changes.file()));
        return why;
      });
      return { whys: found, record };
    }
    const monday = '2026-12-07';
    const tuesday = '2026-12-08';

    it('is told apart from one posted, changed or taken back', () => {
      for (const [was, is, why] of [
        [posted(monday, MON), posted(tuesday), 'over'],
        // Monday and Tuesday, of which Monday ends.
        [posted(monday, MON, TUE), posted(tuesday, TUE), 'over'],
        // Taken back during its day, or before it.
        [posted(monday, MON), posted(monday), 'status'],
        [posted(monday, MON, TUE), posted(monday, MON), 'status'],
        [posted(monday, MON, TUE), posted(tuesday), 'status'],
        // Over, with a new one or a changed one beside it.
        [posted(monday, MON), posted(tuesday, TUE), 'status'],
        [posted(monday, MON, TUE), posted(tuesday, '2026-12-08:1:120::0:0'), 'status'],
        [posted(monday), posted(monday, MON), 'status'],
        // Something else of the page changed with it.
        [posted(monday, MON), { ...posted(tuesday), chance: '2026-12-09' }, 'chance'],
        [posted(monday, MON), { ...posted(tuesday), facts: 'b' }, 'facts'],
      ] as const) {
        expect(whys([was, is]).whys, JSON.stringify([was, is])).toEqual([null, why]);
      }
    });

    it('is still told apart after builds that could not read the closings', () => {
      const blind = { ...OPEN, status: null };
      expect(whys([posted(monday, MON), blind, blind, posted(tuesday)]).whys).toEqual([
        null,
        null,
        null,
        'over',
      ]);
    });

    it('is a status after a record that kept no days, which tells nothing again', () => {
      const { record } = whys([posted(monday, MON)]);
      const older = { schema_version: 1, pages: (record as ChangesFile).pages };
      expect(whys([posted(monday, MON), posted(tuesday)], older).whys).toEqual([null, 'over']);
      expect(whys([posted(tuesday)], older).whys).toEqual(['status']);
      for (const bad of [null, 'x', [], { 1: 5 }]) {
        expect(whys([posted(tuesday)], { ...older, posted: bad }).whys).toEqual(['status']);
      }
    });

    it('is kept beside the pages, whose own rows are as every build before read them', () => {
      const { record } = whys([posted(monday, MON)]);
      expect(record).toEqual({
        schema_version: 1,
        pages: { 1: [shortKey([MON]), '2026-12-02', 'a', 0] },
        posted: { 1: MON },
      });
      expect(whys([posted(tuesday)], record).record).toMatchObject({ posted: {} });
    });
  });

  it('gives the same words the same key, and other words another', () => {
    expect(shortKey(['Alpha', 3])).toBe(shortKey(['Alpha', 3]));
    const keys = Array.from({ length: 20_000 }, (_, i) => shortKey({ name: 'School', n: i }));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
