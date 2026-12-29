// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { refusal, requestFor, tell } from '../scripts/indexnow.mjs';
import {
  DAY_MOST,
  DAY_MOST_OTHER,
  DAY_MOST_OVER,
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

function many(why: Changed['why'], count: number): Changed[] {
  return Array.from({ length: count }, (_, i) => ({
    path: `/${why}/${String(i)}/`,
    why,
    chance: 0,
  }));
}

describe('which addresses IndexNow is told about (tools/indexnow.ts)', () => {
  it('puts what a status changed first, then the highest chances, then the rest', () => {
    const picked = pickAddresses(
      [
        { path: '/facts/', why: 'facts', chance: 0.9 },
        { path: '/low/', why: 'chance', chance: 0.1 },
        { path: '/none/', why: 'chance', chance: null },
        { path: '/high/', why: 'chance', chance: 0.8 },
        { path: '/closed/', why: 'status', chance: null },
      ],
      NONE_YET,
      AT,
    );
    expect(picked).toEqual({
      schema_version: 1,
      day: '2026-12-01',
      sent: 5,
      other: 4,
      over: 0,
      urls: ['/closed/', '/high/', '/low/', '/none/', '/facts/'].map(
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
    const today = { ...NONE_YET, day: '2026-12-01', sent: 4_000, other: 2_500 };
    for (const before of [today, { ...today, over: -1 }, { ...today, over: 'x' }]) {
      const next = pickAddresses([...many('over', 900), ...many('status', 9_000)], before, AT);
      expect([next.sent, next.other, next.over]).toEqual([DAY_MOST, 2_500, 0]);
      const calm = pickAddresses(many('over', 900), before, AT);
      expect([calm.sent, calm.other, calm.over]).toEqual([4_500, 3_000, 500]);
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
    }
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

  it('is sent once, whatever the answer, and a failure is only said', async () => {
    const send = vi.fn(() => Promise.resolve(new Response(null, { status: 429 })));
    expect(await tell(folder(), false, ON_DEFAULT, send, on)).toBe(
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
