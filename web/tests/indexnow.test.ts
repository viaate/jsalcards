// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { heldUntil, refusal, requestFor, tell } from '../scripts/indexnow.mjs';
import {
  DAY_MOST,
  DAY_MOST_OTHER,
  DAY_MOST_OVER,
  HIGH_CHANCE,
  ROUND_DAYS,
  indexNowSettings,
  pickAddresses,
} from '../tools/indexnow';
import type { Changed } from '../tools/indexnow';

const ROOT = path.resolve(import.meta.dirname, '..');
const AT = new Date('2026-12-01T12:00:00Z');
const NONE_YET = { schema_version: 1, day: '2026-11-30', sent: 9_000, other: 3_000, urls: [] };
const ON_DEFAULT = {
  GITHUB_ACTIONS: 'true',
  GITHUB_REPOSITORY: 'viaate/jsalcards',
  GITHUB_RUN_ATTEMPT: '1',
  GITHUB_EVENT_NAME: 'workflow_run',
  GITHUB_REF: 'refs/heads/main',
  DEFAULT_BRANCH: 'main',
};

/** Pages changed by `why`; a chance is one that is told whatever the page's turn is. */
function many(why: Changed['why'], count: number): Changed[] {
  return Array.from({ length: count }, (_, i) => ({
    path: `/${why}/${String(i)}/`,
    why,
    chance: why === 'chance' ? HIGH_CHANCE : null,
  }));
}

/** The pages an answer names, without the site. */
const told = ({ urls }: { readonly urls: readonly string[] }): string[] =>
  urls.map((url) => url.replace('https://snowlightmap.com', ''));

describe('which addresses IndexNow is told about (tools/indexnow.ts)', () => {
  it('puts what a status changed first, then the highest chances, then new facts', () => {
    const picked = pickAddresses(
      [
        { path: '/facts/', why: 'facts', chance: 0.9 },
        { path: '/low/', why: 'chance', chance: 0.29, kind: 'school' },
        { path: '/none/', why: 'chance', chance: null, kind: 'school' },
        { path: '/fair/', why: 'chance', chance: 0.3, kind: 'school' },
        { path: '/high/', why: 'chance', chance: 0.8, kind: 'school' },
        { path: '/closed/', why: 'status', chance: null },
      ],
      NONE_YET,
      AT,
    );
    expect(picked).toEqual({
      schema_version: 1,
      day: '2026-12-01',
      sent: 4,
      other: 3,
      over: 0,
      urls: ['/closed/', '/high/', '/fair/', '/facts/'].map(
        (page) => `https://snowlightmap.com${page}`,
      ),
    });
  });

  it('never goes over the day’s most, whatever changes, and leaves room for closings', () => {
    const first = pickAddresses(many('chance', 100_000), NONE_YET, AT);
    expect(first.urls).toHaveLength(DAY_MOST_OTHER);
    const second = pickAddresses(many('chance', 10), first, AT);
    expect(second.urls).toEqual([]);
    const third = pickAddresses([...many('status', 9_000), ...many('chance', 9)], second, AT);
    expect(third.urls).toHaveLength(DAY_MOST - DAY_MOST_OTHER);
    expect(third.sent).toBe(DAY_MOST);
    expect(pickAddresses(many('status', 5), third, AT).urls).toEqual([]);
    const nextDay = pickAddresses(many('status', 5), third, new Date('2026-12-02T00:00:00Z'));
    expect([nextDay.sent, nextDay.urls.length]).toEqual([5, 5]);
  });

  it('leaves the morning’s new closings their room after a night in which thousands were only over', () => {
    const day = (time: string): Date => new Date(`2026-12-01T${time}:00Z`);
    // Midnight in the east, in the center and in the mountains, then the new morning.
    let record: unknown = NONE_YET;
    let told = 0;
    for (const time of ['05:05', '06:05', '07:05']) {
      const night = pickAddresses(many('over', 4_000), record, day(time));
      told += night.urls.length;
      record = night;
    }
    expect(told).toBe(DAY_MOST_OVER);
    const morning = pickAddresses(
      [...many('over', 50), ...many('status', 2_200)],
      record,
      day('10:40'),
    );
    expect(morning.urls).toHaveLength(2_200);
    expect(morning.urls.every((url) => url.includes('/status/'))).toBe(true);
    // Nor do they take what the day's chances have: only their own part of it.
    const chances = pickAddresses(many('chance', 9_000), morning, day('12:35'));
    expect(chances.urls).toHaveLength(DAY_MOST_OTHER - DAY_MOST_OVER);
    expect([chances.sent, chances.other, chances.over]).toEqual([
      2_200 + DAY_MOST_OTHER,
      DAY_MOST_OTHER,
      DAY_MOST_OVER,
    ]);
  });

  it('tells pages whose closings are only over after a new one and before a chance', () => {
    const one = { chance: null };
    const picked = pickAddresses(
      [
        { path: '/chance/', why: 'chance', chance: 0.9 },
        { path: '/over/', why: 'over', ...one },
        { path: '/closed/', why: 'status', ...one },
      ],
      NONE_YET,
      AT,
    );
    expect(picked.urls.map((url) => url.replace('https://snowlightmap.com', ''))).toEqual([
      '/closed/',
      '/over/',
      '/chance/',
    ]);
    expect([picked.sent, picked.other, picked.over]).toEqual([3, 2, 1]);
  });

  it('goes on from a record of the same day that counts none of them, or counts them wrongly', () => {
    const today = { ...NONE_YET, day: '2026-12-01', sent: 4_000, other: 4_500 };
    for (const before of [today, { ...today, over: -1 }, { ...today, over: 'x' }]) {
      const next = pickAddresses([...many('over', 900), ...many('status', 9_000)], before, AT);
      expect([next.sent, next.other, next.over]).toEqual([DAY_MOST, 4_500, 0]);
      const calm = pickAddresses(many('over', 900), before, AT);
      expect([calm.sent, calm.other, calm.over]).toEqual([4_500, 5_000, 500]);
    }
  });

  it('counts today as used where no record says how much of it was, and starts tomorrow', () => {
    for (const lost of [
      null,
      'x',
      {},
      { ...NONE_YET, schema_version: 2 },
      { ...NONE_YET, sent: -1 },
    ]) {
      const today = pickAddresses(many('status', 5), lost, AT);
      expect([today.sent, today.urls.length]).toEqual([DAY_MOST, 0]);
      const tomorrow = pickAddresses(many('status', 5), today, new Date('2026-12-02T00:05:00Z'));
      expect(tomorrow.urls).toHaveLength(5);
    }
  });
});

describe('the rounds of districts and high schools (tools/indexnow.ts)', () => {
  const DAY = 86_400_000;
  const DISTRICTS = 18_227;
  const HIGH = 19_066;
  /** The country's pages, all changed at once by `why`. */
  const country = (why: Changed['why']): Changed[] =>
    (
      [
        ['district', DISTRICTS, 'districts/ks/alder-valley'],
        ['high', HIGH, 'schools/ks/alder-high'],
        ['school', 9_000, 'schools/ks/alder-elementary'],
      ] as const
    ).flatMap(([kind, count, name]) =>
      Array.from({ length: count }, (_, i) => ({
        path: `/${name}-${String(2_000_000 + 37 * i)}/`,
        why,
        chance: why === 'chance' ? 0.02 : null,
        kind,
      })),
    );
  const from = (start: Date, days: number): Date => new Date(start.getTime() + days * DAY);

  it('tell every district and high school once in a round of new chance days, within each day’s room', () => {
    let record: unknown = NONE_YET;
    const seen = new Map<string, number>();
    for (let n = 0; n < ROUND_DAYS; n++) {
      const picked = pickAddresses(country('chance'), record, from(AT, n));
      expect(picked.urls.length).toBeGreaterThan(4_300);
      expect(picked.other).toBeLessThan(DAY_MOST_OTHER);
      for (const page of told(picked)) seen.set(page, (seen.get(page) ?? 0) + 1);
      // Districts come first, if ever there is not room for all of the day's part.
      const kinds = told(picked).map((page) => page.startsWith('/districts/'));
      expect(kinds.indexOf(false)).toBe(kinds.filter(Boolean).length);
      // What the same day says again it has only once.
      expect(pickAddresses([], picked, from(AT, n)).urls).toEqual([]);
      record = picked;
    }
    expect(seen.size).toBe(DISTRICTS + HIGH);
    expect(new Set(seen.values())).toEqual(new Set([1]));
    expect([...seen.keys()].some((page) => page.includes('elementary'))).toBe(false);
  });

  it('leave a storm’s chances and every closing before them', () => {
    const picked = pickAddresses(
      [...country('chance'), ...many('chance', 4_000), ...many('status', 6_000)],
      NONE_YET,
      AT,
    );
    expect(told(picked).filter((page) => page.startsWith('/status/'))).toHaveLength(6_000);
    expect(told(picked).filter((page) => page.startsWith('/chance/'))).toHaveLength(4_000);
    expect([picked.sent, picked.other]).toEqual([DAY_MOST, 4_000]);
  });

  it('tell new words from the next day on, every district before the first high school, each once', () => {
    const at = new Date('2027-06-20T18:00:00Z');
    const words = { at, pages: country('words') };
    const first = pickAddresses(country('words'), { ...NONE_YET, day: '2027-06-19' }, at, true, {
      at,
      pages: [],
    });
    expect(first.urls).toEqual([]);
    let record: unknown = first;
    const seen: string[] = [];
    const days: number[] = [];
    for (let n = 1; n < 12; n++) {
      // Not before the day's new chances are there.
      const early = new Date('2027-06-20T15:55:00Z');
      const morning = pickAddresses([], record, from(early, n), true, words);
      expect(morning.urls).toEqual([]);
      const picked = pickAddresses([], morning, from(at, n), true, words);
      seen.push(...told(picked));
      days.push(picked.urls.length);
      const later = pickAddresses(
        [],
        picked,
        from(new Date(at.getTime() + 300_000), n),
        true,
        words,
      );
      if (picked.urls.length === DAY_MOST_OTHER) expect(later.urls).toEqual([]);
      record = later;
    }
    const all = DISTRICTS + HIGH;
    expect(days).toEqual([...Array<number>(7).fill(DAY_MOST_OTHER), all - 35_000, 0, 0, 0]);
    expect(new Set(seen).size).toBe(all);
    expect(seen).toHaveLength(all);
    expect(seen.findIndex((page) => page.startsWith('/schools/'))).toBe(DISTRICTS);
    expect(seen.some((page) => page.includes('elementary'))).toBe(false);
  });

  it('go on where they were after a day whose room the closings took, and new chances wait for them', () => {
    const at = new Date('2026-12-01T18:00:00Z');
    const words = { at, pages: country('words') };
    const one = pickAddresses([], NONE_YET, from(at, 1), true, words);
    // A storm's morning, on which every page has a chance for a new day as well.
    const storm = [...many('status', 11_000), ...country('chance')];
    const two = pickAddresses(storm, one, from(new Date('2026-12-01T12:35:00Z'), 2), true, {
      at,
      pages: [],
    });
    expect([two.sent, two.other]).toEqual([DAY_MOST, 0]);
    const none = pickAddresses([], two, from(at, 2), true, words);
    expect(none.urls).toEqual([]);
    const calm = from(new Date('2026-12-01T12:35:00Z'), 3);
    const chances = pickAddresses(country('chance'), none, calm, true, { at, pages: [] });
    expect(chances.urls).toEqual([]);
    const three = pickAddresses([], chances, from(at, 3), true, words);
    expect(told(three)).toHaveLength(DAY_MOST_OTHER);
    expect(told(one).some((page) => told(three).includes(page))).toBe(false);
  });

  it('begin anew when the words of every page change again, and pass over a high chance', () => {
    const at = new Date('2026-12-01T18:00:00Z');
    const one = pickAddresses([], NONE_YET, from(at, 1), true, { at, pages: country('words') });
    const again = { at: from(at, 2), pages: country('words').slice(0, 10) };
    const two = pickAddresses([], one, from(at, 3), true, again);
    expect(told(two)).toEqual(again.pages.map(({ path: page }) => page).sort());
    const high = again.pages.map((page) => ({ ...page, chance: HIGH_CHANCE }));
    expect(pickAddresses([], one, from(at, 3), true, { ...again, pages: high }).urls).toEqual([]);
  });

  it('are none for pages whose words came at a time no record says', () => {
    const words = { at: null, pages: country('words') };
    expect(pickAddresses([], NONE_YET, new Date('2026-12-01T18:00:00Z'), true, words).urls).toEqual(
      [],
    );
  });

  it('stop by one switch, and what is told besides them goes on', () => {
    const changed = [...country('chance'), ...many('chance', 3), ...many('status', 2)];
    const words = { at: from(AT, -1), pages: country('words') };
    const at = new Date('2026-12-01T18:00:00Z');
    expect(pickAddresses(changed, NONE_YET, at, false, words).urls).toHaveLength(5);
  });
});

describe('the switch (web/indexnow.json)', () => {
  it('has a key that its own file on the site serves, and nothing else in that file', () => {
    const { key } = indexNowSettings(path.join(ROOT, 'indexnow.json'));
    expect(key).toMatch(/^[0-9a-f]{32}$/u);
    expect(readFileSync(path.join(ROOT, 'public', `${key}.txt`), 'utf8')).toBe(key);
  });

  it('is off for anything but a plain true, a file it cannot read included', () => {
    expect(indexNowSettings(path.join(ROOT, 'no-such-file.json')).on).toBe(false);
    const dir = mkdtempSync(path.join(tmpdir(), 'indexnow-'));
    const file = path.join(dir, 'x.json');
    const key = 'a'.repeat(32);
    for (const [text, on] of [
      [`{"on":true,"key":"${key}"}`, true],
      [`{"on":"true","key":"${key}"}`, false],
      [`{"on":false,"key":"${key}"}`, false],
      ['{"on":true,"key":"short"}', false],
      ['{', false],
    ] as const) {
      writeFileSync(file, text);
      expect(indexNowSettings(file).on, text).toBe(on);
      expect(indexNowSettings(file).rounds, text).toBe(false);
    }
    writeFileSync(file, `{"on":true,"rounds":true,"key":"${key}"}`);
    expect(indexNowSettings(file)).toEqual({ on: true, rounds: true, key });
    rmSync(dir, { recursive: true });
  });
});

describe('the one request (scripts/indexnow.mjs)', () => {
  const KEY = 'b'.repeat(32);
  const PICK = { urls: ['https://snowlightmap.com/schools/ks/x-1/'] };
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
  });

  it('is the host, the key, where the key is served, and the addresses', () => {
    expect(requestFor({ on: true, key: KEY }, PICK)).toEqual({
      body: {
        host: 'snowlightmap.com',
        key: KEY,
        keyLocation: `https://snowlightmap.com/${KEY}.txt`,
        urlList: PICK.urls,
      },
    });
  });

  it('is none while switched off, with nothing changed, with no record, or for another site', () => {
    for (const [settings, record] of [
      [{ on: false, key: KEY }, PICK],
      [null, PICK],
      [{ on: true, key: '' }, PICK],
      [{ on: true, key: KEY }, null],
      [{ on: true, key: KEY }, { urls: [] }],
      [{ on: true, key: KEY }, { urls: ['https://example.com/'] }],
      [{ on: true, key: KEY }, { urls: Array(10_001).fill(PICK.urls[0]) }],
    ] as const) {
      expect(requestFor(settings, record)).toHaveProperty('none');
    }
  });

  it('is never sent from a side branch, a pull request or a computer that is not GitHub’s', () => {
    expect(refusal(ON_DEFAULT)).toBeNull();
    expect(refusal({})).not.toBeNull();
    expect(refusal({ ...ON_DEFAULT, GITHUB_ACTIONS: undefined })).not.toBeNull();
    expect(refusal({ ...ON_DEFAULT, GITHUB_REF: 'refs/heads/side/x' })).not.toBeNull();
    expect(refusal({ ...ON_DEFAULT, DEFAULT_BRANCH: undefined })).not.toBeNull();
    for (const event of ['pull_request', 'pull_request_target']) {
      expect(refusal({ ...ON_DEFAULT, GITHUB_EVENT_NAME: event })).not.toBeNull();
    }
  });

  it('is never sent a second time by a run started again, nor from a copy of the repository', async () => {
    const send = vi.fn(() => Promise.resolve(new Response(null, { status: 200 })));
    for (const env of [
      { ...ON_DEFAULT, GITHUB_RUN_ATTEMPT: '2' },
      { ...ON_DEFAULT, GITHUB_RUN_ATTEMPT: undefined },
      { ...ON_DEFAULT, GITHUB_REPOSITORY: 'someone/jsalcards' },
      { ...ON_DEFAULT, GITHUB_REPOSITORY: undefined },
    ]) {
      expect(await tell(folder(), false, env, send, on)).toContain('sent nothing');
    }
    expect(send).not.toHaveBeenCalled();
    expect(await tell(folder(), false, ON_DEFAULT, send, on)).toContain('sent 1 addresses');
    // The workflow that sends is this repository's own, by the name its other workflows know.
    expect(
      readFileSync(path.join(ROOT, '..', '.github', 'workflows', 'social-post.yml'), 'utf8'),
    ).toContain(`github.repository == '${ON_DEFAULT.GITHUB_REPOSITORY}'`);
  });

  /** A folder with this pick. */
  function folder(): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'indexnow-'));
    dirs.push(dir);
    writeFileSync(path.join(dir, 'indexnow.json'), JSON.stringify(PICK));
    return dir;
  }
  const on = { on: true, key: KEY };

  it('waits after an answer of too many, as long as it says, and tells the workflow to keep that', async () => {
    const hold = path.join(folder(), 'hold');
    const output = path.join(folder(), 'output');
    const env = { ...ON_DEFAULT, GITHUB_OUTPUT: output };
    const send = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 429, headers: { 'Retry-After': '7200' } })),
    );
    expect(await tell(folder(), false, env, send, on, hold)).toContain('nothing more until');
    const { until } = JSON.parse(readFileSync(path.join(hold, 'indexnow.json'), 'utf8')) as {
      until: string;
    };
    const wait = Date.parse(until) - Date.now();
    expect(wait).toBeGreaterThan(7_100_000);
    expect(wait).toBeLessThanOrEqual(7_200_000);
    expect(readFileSync(output, 'utf8')).toBe(`held=${String(Date.parse(until))}\n`);
    expect(await tell(folder(), false, env, send, on, hold)).toContain('told to wait');
    expect(send).toHaveBeenCalledTimes(1);
    // Over, and it sends again, with nothing more to keep.
    writeFileSync(path.join(hold, 'indexnow.json'), '{"until":"2026-01-01T00:00:00Z"}');
    const fine = vi.fn(() => Promise.resolve(new Response(null, { status: 200 })));
    expect(await tell(folder(), false, env, fine, on, hold)).toBe(
      'sent 1 addresses: the answer was 200',
    );
    const now = Date.parse('2027-01-04T12:00:00Z');
    const DAY = 86_400_000;
    for (const [said, ms] of [
      ['60', 60_000],
      ['Mon, 04 Jan 2027 13:00:00 GMT', 3_600_000],
      ['Mon, 04 Jan 2027 11:00:00 GMT', DAY],
      ['0', DAY],
      ['soon', DAY],
      [null, DAY],
      ['99999999', 7 * DAY],
    ] as const) {
      expect(heldUntil(said, now) - now, String(said)).toBe(ms);
    }
  });

  it('is sent once, whatever the answer, and a failure is only said', async () => {
    const send = vi.fn(() => Promise.resolve(new Response(null, { status: 429 })));
    expect(await tell(folder(), false, ON_DEFAULT, send, on)).toContain(
      'sent 1 addresses: the answer was 429',
    );
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.indexnow.org/indexnow');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toMatchObject({ key: KEY, urlList: PICK.urls });
    const down = vi.fn(() => Promise.reject(new Error('no network')));
    expect(await tell(folder(), false, ON_DEFAULT, down, on)).toContain('no network');
    expect(down).toHaveBeenCalledTimes(1);
  });

  it('sends nothing on a dry run, from anywhere else, or by the switch as it is kept', async () => {
    const send = vi.fn(() => Promise.reject(new Error('sent')));
    expect(await tell(folder(), true, ON_DEFAULT, send, on)).toBe('would send 1 addresses');
    expect(await tell(folder(), false, {}, send, on)).toContain('sent nothing');
    expect(await tell(folder(), false, ON_DEFAULT, send, { on: false, key: KEY })).toContain(
      'switched off',
    );
    expect(send).not.toHaveBeenCalled();
  });
});
