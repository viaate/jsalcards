import { describe, expect, it } from 'vitest';

import { PageChanges, REWRITTEN, chanceKey, shortKey } from '../src/pages/changes';
import type { ChangesFile, PageKeys } from '../src/pages/changes';
import type { WhyDetail } from '../src/data/forecast-detail';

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

  it('moves for a chance that leaves the page and for the next one, and never while it waits', () => {
    const none = { ...OPEN, chance: '' };
    const blind = { ...OPEN, chance: null };
    const next = { ...OPEN, chance: '2026-12-05' };
    const SECOND = '2026-12-01T12:05:00.000Z';
    const THIRD = '2026-12-01T12:10:00.000Z';
    expect(builds([FIRST, OPEN], [LATER, none], [LAST, next])).toEqual([null, SECOND, THIRD]);
    expect(builds([FIRST, OPEN], [LATER, none], [LAST, none])).toEqual([null, SECOND, SECOND]);
    // Seen first with none, even through a build that cannot say.
    expect(builds([FIRST, none], [LATER, none], [LAST, next])).toEqual([null, null, THIRD]);
    expect(builds([FIRST, none], [LATER, blind], [LAST, next])).toEqual([null, null, THIRD]);
    expect(builds([FIRST, blind], [LATER, none], [LAST, next])).toEqual([null, null, THIRD]);
    // A chance no build could say for a while had not left.
    expect(builds([FIRST, OPEN], [LATER, blind], [LAST, OPEN])).toEqual([null, null, null]);
  });

  it('moves for a chance’s step only as it climbs within its day', () => {
    const chance = (day: string, noSchool: number, why?: WhyDetail): PageKeys => ({
      ...OPEN,
      chance: chanceKey(day, noSchool, why),
    });
    const [WED, THU] = ['2026-12-02', '2026-12-03'];
    const SECOND = '2026-12-01T12:05:00.000Z';
    const THIRD = '2026-12-01T12:10:00.000Z';
    for (const [was, then, is, says] of [
      [0.02, 0.09, 0.0999, [null, null, null]],
      [0.02, 0.1, 0.29, [null, SECOND, SECOND]],
      [0.29, 0.3, 0.5, [null, SECOND, THIRD]],
      // Down and up again over the same step.
      [0.31, 0.02, 0.4, [null, null, null]],
      [0.6, 0.2, 0.99, [null, null, null]],
      [0.31, 0.02, 0.5, [null, null, THIRD]],
    ] as const) {
      expect(
        builds([FIRST, chance(WED, was)], [LATER, chance(WED, then)], [LAST, chance(WED, is)]),
        `${String(was)} ${String(then)} ${String(is)}`,
      ).toEqual(says);
    }
    // Another day begins anew, at its own step, and climbs from there.
    expect(
      builds([FIRST, chance(WED, 0.6)], [LATER, chance(THU, 0.2)], [LAST, chance(THU, 0.3)]),
    ).toEqual([null, SECOND, THIRD]);
    // An alert that comes is a change though the chance falls, and it keeps its step.
    const calm: WhyDetail = { base: { kind: 'pooled', points: 1, scope: 'region' } } as WhyDetail;
    const alert = {
      base: { kind: 'class', points: 30, alert: 'winter_storm_warning', standing: 'usual' },
    } as WhyDetail;
    expect(
      builds(
        [FIRST, chance(WED, 0.6, calm)],
        [LATER, chance(WED, 0.4, alert)],
        [LAST, chance(WED, 0.6, alert)],
      ),
    ).toEqual([null, SECOND, SECOND]);
  });

  it('keys a chance by its day, its step and the alert or weather its reason is from', () => {
    const base = { kind: 'class', points: 30, standing: 'usual' } as const;
    const why = (detail: object): WhyDetail => detail as WhyDetail;
    const pooled = { kind: 'pooled', points: 1, scope: 'region' } as const;
    for (const [noSchool, detail, key] of [
      [0, null, '2026-12-02 0'],
      [0.1, null, '2026-12-02 1'],
      [0.3, null, '2026-12-02 2'],
      [0.5, null, '2026-12-02 3'],
      [0.05, why({ base: pooled }), '2026-12-02 0'],
      [0.05, why({ base: pooled, alertOver: true }), '2026-12-02 0 over'],
      [0.05, why({ base: pooled, alertOut: true }), '2026-12-02 0 out'],
      [
        0.4,
        why({ base: { ...base, alert: 'ice_storm_warning' } }),
        '2026-12-02 2 ice_storm_warning',
      ],
      [0.4, why({ base: { ...base, weather: 'advisory' } }), '2026-12-02 2 advisory'],
    ] as const) {
      expect(chanceKey('2026-12-02', noSchool, detail), key).toBe(key);
    }
    // While the page says when the next one shows, no number and no reason count.
    expect(chanceKey('', 0.7, why({ base: { ...base, alert: 'ice_storm_warning' } }))).toBe('');
  });

  it('counts what changed and what is new, and refuses a record it cannot read', () => {
    const first = new PageChanges(null, FIRST);
    for (const id of ['1', '2', '3']) first.see(id, `/${id}/`, OPEN);
    expect([first.changed, first.dated]).toEqual([[], 0]);
    const second = new PageChanges(first.file(), LATER);
    second.see('1', '/1/', { ...OPEN, facts: 'b' });
    second.see('2', '/2/', OPEN);
    // A page the record does not have is on the site since this build.
    expect(second.see('4', '/4/', OPEN)?.toISOString()).toBe('2026-12-01T12:05:00.000Z');
    expect(second.changed).toEqual([
      { path: '/1/', why: 'facts', chance: null },
      { path: '/4/', why: 'facts', chance: null },
    ]);
    expect(second.dated).toBe(2);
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
    second.see('1', '/1/', { status: 'x', chance: '2026-12-03', facts: 'b' }, 'school', 0.4);
    second.see('2', '/2/', { ...OPEN, chance: '2026-12-03', facts: 'b' }, 'school', 0.1);
    expect(second.changed).toEqual([
      { path: '/1/', why: 'status', chance: 0.4, kind: 'school' },
      { path: '/2/', why: 'chance', chance: 0.1, kind: 'school' },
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
        rewritten: REWRITTEN,
      });
      expect(whys([posted(tuesday)], record).record).toMatchObject({ posted: {} });
    });
  });

  describe('the words all the pages share, written anew (REWRITTEN)', () => {
    /** A build after `record`, LATER, of a school's page, a district's and a list. */
    function next(
      record: object,
      keys: PageKeys = OPEN,
    ): { times: (string | null)[]; whys: string[]; file: ChangesFile } {
      const changes = new PageChanges(record, LATER);
      const times = [
        changes.see('1', '/1/', keys, 'school'),
        changes.see('2', '/2/', keys, 'district'),
        changes.see('list', '/list/', { status: '', chance: null, facts: 'a' }),
      ].map((at) => at?.toISOString() ?? null);
      return { times, whys: changes.changed.map(({ why }) => why), file: changes.file() };
    }
    const row = ['', '2026-12-02', 'a', 0];
    const pages = { 1: row, 2: ['', '2026-12-02', 'a', 1_795_000_000], list: ['', null, 'a', 0] };
    const NOW = '2026-12-01T12:05:00.000Z';

    it('date every school’s and district’s page by the first build that has them, once', () => {
      const other = { schema_version: 1, pages, rewritten: '2026-11-01T00:00:00Z' };
      const first = next(other);
      expect(first.times).toEqual([NOW, NOW, null]);
      expect(first.whys).toEqual(['words', 'words']);
      expect(first.file.rewritten).toBe(REWRITTEN);
      // Anything else new of a page comes before its words.
      expect(next(other, { ...OPEN, chance: '' }).whys).toEqual(['chance', 'chance']);
      const again = next(first.file);
      expect([again.times, again.whys]).toEqual([[NOW, NOW, null], []]);
    });

    it('are given on, for the districts’ and high schools’ pages, with when they came', () => {
      const other = { schema_version: 1, pages, rewritten: '2026-11-01T00:00:00Z' };
      const see = (record: object, at: Date, keys: PageKeys): PageChanges => {
        const changes = new PageChanges(record, at);
        changes.see('1', '/1/', keys, 'school');
        changes.see('2', '/2/', keys, 'high');
        return changes;
      };
      const first = see(other, FIRST, OPEN);
      expect(first.rewrite()).toEqual({ at: new Date('2026-12-01T12:00:00Z'), pages: [] });
      const second = see(first.file(), LATER, OPEN);
      expect(second.rewrite()).toEqual({
        at: new Date('2026-12-01T12:00:00Z'),
        pages: [{ path: '/2/', why: 'words', chance: null, kind: 'high' }],
      });
      // One that this build found changed is among those, and is not said twice.
      const third = see(second.file(), LAST, { ...OPEN, chance: '' });
      expect(third.rewrite().pages).toEqual([]);
      expect(third.changed).toHaveLength(2);
      expect(see(third.file(), LAST, { ...OPEN, chance: '' }).rewrite().pages).toHaveLength(1);
      // Nor one that was told of its closing.
      const posted = { rows: '2026-12-02:a', today: '2026-12-02' };
      const closed = see(third.file(), LAST, { ...OPEN, status: 'x', chance: '', posted });
      expect(
        see(closed.file(), LAST, { ...OPEN, status: 'x', chance: '', posted }).rewrite(),
      ).toEqual({
        at: new Date('2026-12-01T12:00:00Z'),
        pages: [],
      });
      // After a record that does not say when they came, none is.
      expect(
        see({ schema_version: 1, pages, rewritten: REWRITTEN }, LATER, OPEN).rewrite(),
      ).toEqual({
        at: null,
        pages: [{ path: '/2/', why: 'words', chance: null, kind: 'high' }],
      });
    });

    it('leave a page of a record that knows no time of it without one', () => {
      const { times, whys } = next({ schema_version: 1, pages, rewritten: REWRITTEN });
      expect([times, whys]).toEqual([[null, '2026-11-18T11:06:40.000Z', null], []]);
    });

    it('date them all after a record from before REWRITTEN was kept, too', () => {
      const { times, whys, file } = next({ schema_version: 1, pages });
      expect([times, whys]).toEqual([
        [NOW, NOW, null],
        ['words', 'words'],
      ]);
      expect(next(file).whys).toEqual([]);
    });
  });

  it('gives the same words the same key, and other words another', () => {
    expect(shortKey(['Alpha', 3])).toBe(shortKey(['Alpha', 3]));
    const keys = Array.from({ length: 20_000 }, (_, i) => shortKey({ name: 'School', n: i }));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
