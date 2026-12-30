/**
 * The school pages' live refresh (src/pages/live.ts, docs/school-pages.md): the script's address
 * and what <main> tells it on every school page of a build with a live root, the page's lines
 * worked out again from newer live files, left as built when they cannot be, and the reads.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NOT_FOUND_FINDER } from '../src/pages/site-files';
import { buildPages, PAGE_CSS } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { REFRESH_MS, readLive, refresh, start } from '../src/pages/live';
import { stampOf } from '../tools/data-files';
import { liveRoots } from '../tools/school-pages';
import { cssPath } from '../tools/school-pages-writer';
import {
  NO_FIXES,
  NORTH,
  SHAWNEE_MISSION_EAST,
  STAMP,
  closings,
  detailsIndex,
  meta,
  predictions,
  shard,
} from './fixtures/school-pages';

const SCRIPT = '/pages/012345.js';
const LIVE = 'https://live.snow.test/v1/';
const SECOND = 'https://status.snow.test/api/live/v1/';
const DAYS: [string, string] = ['2026-12-01', '2026-12-02'];

function inputs(overrides: Partial<RawInputs> = {}): RawInputs {
  return {
    meta: meta(),
    detailsIndex: detailsIndex(),
    shard: () => shard(),
    fixes: NO_FIXES,
    alike: [],
    standing: null,
    closings: closings('2026-12-01T11:50:00Z', {
      '2026-12-01': [{ school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 40 }],
    }),
    predictions: predictions('2026-12-01T11:30:00Z', DAYS, [0.62, 0.2, 0.3, 0.1]),
    builtAt: new Date('2026-12-01T12:00:00Z'),
    css: cssPath(PAGE_CSS),
    ...overrides,
  };
}

function pages(overrides: Partial<RawInputs> = {}): Map<string, string> {
  const files = new Map<string, string>();
  buildPages(inputs(overrides), (file, text) => files.set(file, text));
  return files;
}

/** East's page, as a document. */
function eastPage(): Document {
  const html = [...pages({ live: SCRIPT }).entries()].find(
    ([file, text]) =>
      file.startsWith('schools/') && text.includes('Shawnee Mission East High</h1>'),
  )?.[1];
  if (html === undefined) throw new Error('no page for East');
  return new DOMParser().parseFromString(html, 'text/html');
}

/** What a page has under `heading`: the elements up to the next heading or the link to the map. */
function under(doc: Document, heading: string): Element[] {
  const title = [...doc.querySelectorAll('h2')].find((h2) => h2.textContent === heading);
  if (title === undefined) throw new Error(`no part ${heading}`);
  const found: Element[] = [];
  for (let next = title.nextElementSibling; next !== null; next = next.nextElementSibling) {
    if (next.tagName === 'H2' || next.querySelector('a') !== null) break;
    found.push(next);
  }
  return found;
}

function section(doc: Document, heading: string): string {
  return under(doc, heading)
    .map((element) => element.textContent)
    .join('');
}

/** Newer live files: East delayed two hours on its Tuesday, read at 6:40 AM in Kansas City. */
const NEWER = {
  closings: closings('2026-12-01T12:38:00Z', {
    '2026-12-01': [{ school: SHAWNEE_MISSION_EAST, status: 1, shift: 120, reason: 0, ago: 2 }],
  }),
  predictions: predictions('2026-12-01T12:37:00Z', DAYS, [0.7, 0.2, 0.4, 0.1]),
};
const AT = new Date('2026-12-01T12:40:00Z');

describe('the page names the script (tools/school-pages.ts, src/pages/render.ts)', () => {
  it('on every school page of a build with a live root, and on no other page', () => {
    const files = pages({ live: SCRIPT });
    const schools = [...files].filter(([file]) =>
      /^schools\/[a-z]{2}\/[^/]+\/index\.html$/u.test(file),
    );
    expect(schools.length).toBeGreaterThan(0);
    for (const [file, html] of files) {
      if (!file.endsWith('.html')) continue;
      const school = schools.some(([name]) => name === file) && !file.includes('/private/');
      expect(html.includes(`<script src=${SCRIPT} defer></script>`), file).toBe(school);
      expect(/<main data-live=\d+,-?\d+>/u.test(html), file).toBe(school);
    }
  });

  it('nowhere in a build without one, whose pages are as before', () => {
    for (const [file, html] of pages()) {
      // The page for a wrong address has its finder, which no other page has.
      const own =
        file === '404.html' ? html.replace(`<script src="${NOT_FOUND_FINDER}" defer>`, '') : html;
      expect(own, file).not.toContain('<script src=');
      expect(html, file).not.toContain('data-live');
    }
  });

  it('gives the script the directory stamp and the live roots, first one first', () => {
    expect(stampOf(meta())).toEqual(STAMP);
    expect(stampOf({ generated_on: 1 })).toBeNull();
    expect(stampOf(null)).toBeNull();
    expect(liveRoots(undefined)).toEqual([]);
    expect(liveRoots({ VITE_SNOWLIGHT_LIVE_ROOT: LIVE })).toEqual([LIVE]);
    expect(
      liveRoots({ VITE_SNOWLIGHT_LIVE_ROOT: LIVE, VITE_SNOWLIGHT_LIVE_FALLBACK: SECOND }),
    ).toEqual([LIVE, SECOND]);
    expect(() => liveRoots({ VITE_SNOWLIGHT_LIVE_ROOT: 'http://live.snow.test/v1/' })).toThrow();
  });
});

describe('the refresh (src/pages/live.ts)', () => {
  it('works the status and chance out again from newer files, each with its Updated time', () => {
    const doc = eastPage();
    expect(section(doc, 'Latest status')).toContain('Closed Tue, Dec 1 · Winter storm');
    expect(refresh(doc, NEWER, AT, STAMP)).toBe(true);
    const status = section(doc, 'Latest status');
    expect(status).toContain('Delayed start Tue, Dec 1 · 2-hour delay · Winter storm');
    expect(status).not.toContain('Closed');
    expect(status).toContain('Updated Tue, Dec 1, 6:38 AM CST');
    expect(doc.querySelector('main time')?.getAttribute('datetime')).toBe('2026-12-01T12:38:00Z');
    // Its Tuesday is decided: the chance is Wednesday's, from the newer file.
    const chance = section(doc, 'Snow day chance');
    expect(chance).toContain('Chance of no school on Wed, Dec 2: 40% · Delayed start: 10%');
    expect(chance).toContain('Updated Tue, Dec 1, 6:37 AM CST');
  });

  /** East's page with a reason under its chance, as a build with the panel's why writes it. */
  function withReason(): Document {
    const doc = eastPage();
    const reason = doc.createElement('p');
    reason.className = 'reason';
    reason.textContent = 'A winter storm warning is out for Wednesday. That sets this chance.';
    const at = under(doc, 'Snow day chance').find((element) => element.className === 'at');
    if (at === undefined) throw new Error('no Updated time under the chance');
    at.before(reason);
    return doc;
  }

  it('writes the first sentence again with the status, and takes it away where nothing can be said', () => {
    const doc = eastPage();
    const answer = (): string | null | undefined =>
      doc.querySelector('h1 + p + p')?.textContent.replace(/\u00a0/gu, ' ');
    expect(answer()).toBe('Shawnee Mission East High is closed Tue, Dec 1.');
    refresh(doc, NEWER, AT, STAMP);
    expect(answer()).toBe('Shawnee Mission East High has a delayed start Tue, Dec 1.');
    refresh(doc, NEWER, new Date('2026-12-01T15:00:00Z'), STAMP);
    expect(answer()).toBeUndefined();
    refresh(doc, NEWER, AT, STAMP);
    expect(answer()).toBe('Shawnee Mission East High has a delayed start Tue, Dec 1.');
  });

  it('leaves a section built from the same file as built, its reason and all', () => {
    const doc = withReason();
    const before = doc.body.innerHTML;
    const same = { closings: inputs().closings, predictions: inputs().predictions };
    expect(refresh(doc, same, new Date('2026-12-01T12:20:00Z'), STAMP)).toBe(true);
    expect(doc.body.innerHTML).toBe(before);
    expect(doc.querySelector('p.reason')).not.toBeNull();
  });

  it('keeps the sentence under the chance, and leaves out a reason the newer file may not give', () => {
    const doc = withReason();
    const sentence = doc.querySelector('main p.for')?.textContent ?? '';
    expect(sentence).toMatch(/^This chance is for Shawnee Mission East High, grades 9–12, at /u);
    expect(refresh(doc, NEWER, AT, STAMP)).toBe(true);
    expect(doc.querySelector('main p.for')?.textContent).toBe(sentence);
    expect(doc.querySelectorAll('p.for')).toHaveLength(1);
    expect(doc.querySelector('p.reason')).toBeNull();
  });

  it('writes each section as the build writes it from the same files', () => {
    const doc = eastPage();
    expect(refresh(doc, NEWER, AT, STAMP)).toBe(true);
    const rebuilt = [...pages({ ...NEWER, builtAt: AT, live: SCRIPT }).values()].find((text) =>
      text.includes('Shawnee Mission East High</h1>'),
    );
    const built = new DOMParser().parseFromString(rebuilt ?? '', 'text/html');
    // The whole of the page's main part: its first sentence, both parts and all around them.
    const main = (page: Document): string => page.querySelector('main')?.innerHTML ?? '';
    expect(main(built)).toContain('2-hour delay');
    expect(main(doc)).toBe(main(built));
    // and gone stale, the words pointing to the live map, as the build writes them
    const late = new Date('2026-12-01T14:10:00Z');
    const stale = eastPage();
    expect(refresh(stale, NEWER, late, STAMP)).toBe(true);
    const old = [...pages({ ...NEWER, builtAt: late, live: SCRIPT }).values()].find((text) =>
      text.includes('Shawnee Mission East High</h1>'),
    );
    expect(main(stale)).toBe(main(new DOMParser().parseFromString(old ?? '', 'text/html')));
  });

  it('says once after what day the page is old, also where only one part is from a newer file', () => {
    const main = (doc: Document): string => doc.querySelector('main')?.innerHTML ?? '';
    const old = (doc: Document): (string | null)[] =>
      [...doc.querySelectorAll('p.at')].map(
        (line) => /After (.+), this copy is old/u.exec(line.textContent)?.[1] ?? null,
      );
    /** The page a build makes of these files, as the refresh is to leave it. */
    const built = (files: Partial<RawInputs>): string =>
      main(
        new DOMParser().parseFromString(
          [...pages({ ...files, builtAt: AT, live: SCRIPT }).values()].find((text) =>
            text.includes('Shawnee Mission East High</h1>'),
          ) ?? '',
          'text/html',
        ),
      );
    const doc = eastPage();
    const { closings: posted, predictions: forecast } = inputs();
    // Closed on Tuesday, with a chance for Wednesday.
    expect(old(doc)).toEqual(['Tue, Dec 1', null]);
    for (const [files, says] of [
      // The closing taken down: Tuesday's own chance is the page's one day, under it.
      [
        { closings: closings('2026-12-01T12:38:00Z', {}), predictions: forecast },
        [null, 'Tue, Dec 1'],
      ],
      // Closed on Wednesday alone, and only the closings file newer: Tuesday comes first.
      [
        {
          closings: closings('2026-12-01T12:39:00Z', {
            '2026-12-02': [{ school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 1 }],
          }),
          predictions: forecast,
        },
        ['Tue, Dec 1', null],
      ],
      [
        { closings: closings('2026-12-01T12:38:00Z', {}), predictions: NEWER.predictions },
        [null, 'Tue, Dec 1'],
      ],
      [{ closings: posted, predictions: NEWER.predictions }, ['Tue, Dec 1', null]],
    ] as const) {
      expect(refresh(doc, files, AT, STAMP)).toBe(true);
      expect(old(doc)).toEqual(says);
      expect(main(doc)).toBe(built(files));
    }
  });

  it('says which school a chance is for as soon as there is one, on every page, and no more once there is none', () => {
    const at = { builtAt: AT, live: SCRIPT };
    const without = [...pages({ closings: null, predictions: null, ...at }).values()];
    const built = [...pages({ ...NEWER, ...at }).values()];
    const mains = (texts: string[]): Document[] =>
      texts
        .filter((text) => text.includes('data-live='))
        .map((text) => new DOMParser().parseFromString(text, 'text/html'));
    const chanceOf = (doc: Document): string =>
      under(doc, 'Snow day chance')
        .map((element) => element.outerHTML)
        .join('');
    const blank = mains(without);
    const whole = mains(built);
    expect(blank.length).toBe(5);
    let said = 0;
    for (const [n, doc] of blank.entries()) {
      expect(doc.querySelector('p.for')).toBeNull();
      const bare = chanceOf(doc);
      expect(refresh(doc, NEWER, AT, STAMP)).toBe(true);
      // The very part the build writes from the same files, its name, grades and address too.
      const same = whole[n];
      if (same === undefined) throw new Error('a page only one build has');
      expect(doc.querySelector('h1')?.textContent).toBe(same.querySelector('h1')?.textContent);
      expect(chanceOf(doc)).toBe(chanceOf(same));
      said += doc.querySelectorAll('p.for').length;
      expect(refresh(doc, NEWER, new Date('2026-12-01T14:10:00Z'), STAMP)).toBe(true);
      expect(doc.querySelector('p.for')).toBeNull();
      expect(chanceOf(doc)).toBe(bare);
    }
    expect(said).toBeGreaterThan(1);
  });

  it('gives way to the live map when the files are more than 90 minutes old', () => {
    const doc = eastPage();
    const asks = (): number => doc.querySelectorAll('a[href*="/ask?q="]').length;
    expect(asks()).toBe(1);
    expect(refresh(doc, NEWER, new Date('2026-12-01T14:10:00Z'), STAMP)).toBe(true);
    // The link to its own answer stays: it has the data of that minute.
    expect(asks()).toBe(1);
    expect(section(doc, 'Latest status')).not.toContain('Delayed');
    expect(section(doc, 'Latest status')).not.toContain('Closed');
    expect(section(doc, 'Snow day chance')).toContain('on the live map');
  });

  it('leaves the page as built while a file is unread or for another directory', () => {
    const other = { ...STAMP, generated_on: '2026-10-15' };
    for (const files of [
      { ...NEWER, closings: null },
      { ...NEWER, predictions: null },
      { ...NEWER, predictions: { schema_version: 2 } },
      { ...NEWER, closings: closings('2026-12-01T12:38:00Z', {}, other) },
      {
        ...NEWER,
        predictions: { ...(NEWER.predictions as Record<string, unknown>), directory: other },
      },
    ]) {
      const doc = eastPage();
      const before = doc.body.innerHTML;
      expect(refresh(doc, files, AT, STAMP)).toBe(false);
      expect(doc.body.innerHTML).toBe(before);
    }
    // A page without the script's attributes (a district's) is never touched.
    const plain = new DOMParser().parseFromString(
      '<main><h2>Latest status</h2><p>x</p></main>',
      'text/html',
    );
    expect(refresh(plain, NEWER, AT, STAMP)).toBe(false);
  });

  it('reads the school’s own district: North’s Wednesday delay', () => {
    const files = pages({ live: SCRIPT });
    const html = [...files.values()].find((text) => text.includes(`data-live=${String(NORTH)},`));
    expect(html).toBeDefined();
    const doc = new DOMParser().parseFromString(html ?? '', 'text/html');
    const newer = {
      ...NEWER,
      closings: closings('2026-12-01T12:38:00Z', {
        '2026-12-02': [{ school: NORTH, status: 1, shift: 120, ago: 5 }],
      }),
    };
    expect(refresh(doc, newer, AT, STAMP)).toBe(true);
    expect(section(doc, 'Latest status')).toContain('Delayed start Wed, Dec 2 · 2-hour delay');
  });
});

describe('the reads', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const answer = (body: unknown, status = 200): Promise<Response> =>
    Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    );
  /** A fetch that answers each address with `reply` (the test's own stand-in). */
  const fetcher = (reply: (url: string) => Promise<Response>): typeof fetch =>
    vi.fn((input: string | URL | Request) =>
      reply(input instanceof Request ? input.url : input.toString()),
    );
  const unreachable = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));

  it('asks the second root only when the first cannot be reached', async () => {
    const asked: string[] = [];
    const reach = fetcher((url) => {
      asked.push(url);
      return url.startsWith(LIVE) ? unreachable() : answer({ ok: 1 });
    });
    expect(await readLive([LIVE, SECOND], 'live/closings.json', reach)).toEqual({ ok: 1 });
    expect(asked).toEqual([`${LIVE}live/closings.json`, `${SECOND}live/closings.json`]);
    const notFound = fetcher(() => answer('', 404));
    expect(await readLive([LIVE, SECOND], 'x.json', notFound)).toBeNull();
    expect(notFound).toHaveBeenCalledTimes(1);
    expect(
      await readLive(
        [LIVE],
        'x.json',
        fetcher(() => answer('<html>')),
      ),
    ).toBeNull();
    expect(await readLive([LIVE, SECOND], 'x.json', fetcher(unreachable))).toBeNull();
  });

  it('reads both files when the page is shown, then every 5 minutes, and never with no root', async () => {
    vi.useFakeTimers({ now: AT });
    const doc = eastPage();
    const files: Record<string, unknown> = {
      'live/closings.json': NEWER.closings,
      'predictions/latest.json': NEWER.predictions,
    };
    const asked: string[] = [];
    const reach = fetcher((url) => {
      const file = url.slice(LIVE.length);
      asked.push(file);
      return answer(files[file]);
    });
    start({ roots: [], stamp: STAMP }, doc, reach);
    expect(reach).not.toHaveBeenCalled();
    start({ roots: [LIVE], stamp: STAMP }, doc, reach);
    await vi.waitFor(() => {
      expect(section(doc, 'Latest status')).toContain('Delayed start');
    });
    expect(asked.sort()).toEqual(['live/closings.json', 'predictions/latest.json']);
    await vi.advanceTimersByTimeAsync(REFRESH_MS - 60_000);
    expect(asked).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveLength(4);
  });
});
