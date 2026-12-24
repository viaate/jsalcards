/**
 * The school pages' live refresh (src/pages/live.ts, docs/school-pages.md): the script's address
 * and what <main> tells it on every school page of a build with a live root, the page's lines
 * worked out again from newer live files, left as built when they cannot be, and the reads.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildPages, PAGE_CSS } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { REFRESH_MS, readLive, refresh, start } from '../src/pages/live';
import { THEME_SCRIPT } from '../src/pages/render';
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

const SCRIPT = '/pages/live.0123456789.js';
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
function eastPage(overrides: Partial<RawInputs> = {}): Document {
  const html = [...pages({ live: SCRIPT, ...overrides }).entries()].find(
    ([file, text]) =>
      file.startsWith('schools/') && text.includes('Shawnee Mission East High</h1>'),
  )?.[1];
  if (html === undefined) throw new Error('no page for East');
  return new DOMParser().parseFromString(html, 'text/html');
}

function section(doc: Document, heading: string): string {
  const found = [...doc.querySelectorAll('section')].find(
    (element) => element.querySelector('h2')?.textContent === heading,
  );
  return found?.textContent ?? '';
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
      expect(/<main data-school=\d+,-?\d+>/u.test(html), file).toBe(school);
    }
  });

  it('nowhere in a build without one, whose one script file is the theme’s', () => {
    for (const [file, html] of pages()) {
      if (!file.endsWith('.html')) continue;
      const named = [...html.matchAll(/<script [^>]*src=([^\s>]+)[^>]*>/gu)].map(([, src]) => src);
      expect(named, file).toEqual([THEME_SCRIPT]);
      expect(html, file).not.toContain('/pages/live.');
      expect(html, file).not.toContain('data-school');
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
    expect(doc.querySelector('section time')?.getAttribute('datetime')).toBe(
      '2026-12-01T12:38:00Z',
    );
    // Its Tuesday is decided: the chance is Wednesday's, from the newer file.
    const chance = section(doc, 'Snow day chance');
    expect(chance).toContain('Chance of no school on Wed, Dec 2: 40% · Delayed start: 10%');
    expect(chance).toContain('Updated Tue, Dec 1, 6:37 AM CST');
  });

  /** East's page with a reason under its chance, as a build with the panel's why writes it. */
  function withReason(): Document {
    const doc = eastPage();
    const chance = [...doc.querySelectorAll('section')].find(
      (element) => element.querySelector('h2')?.textContent === 'Snow day chance',
    );
    const reason = doc.createElement('p');
    reason.className = 'w';
    reason.textContent = 'A winter storm warning is out for Wednesday. That sets this chance.';
    const updated = chance?.querySelector('time')?.parentElement;
    expect(updated).toBeTruthy();
    updated?.before(reason);
    return doc;
  }

  it('leaves a section built from the same file as built, its reason and all', () => {
    const doc = withReason();
    const before = doc.body.innerHTML;
    const same = { closings: inputs().closings, predictions: inputs().predictions };
    expect(refresh(doc, same, new Date('2026-12-01T12:20:00Z'), STAMP)).toBe(true);
    expect(doc.body.innerHTML).toBe(before);
    expect(doc.querySelector('p.w')).not.toBeNull();
  });

  it('keeps the sentence under the chance, and leaves out a reason the newer file may not give', () => {
    const doc = withReason();
    const sentence = doc.querySelector('section > p')?.textContent ?? '';
    expect(sentence).toMatch(/^This forecast is for Shawnee Mission East High /u);
    expect(refresh(doc, NEWER, AT, STAMP)).toBe(true);
    expect(doc.querySelector('section > p')?.textContent).toBe(sentence);
    expect(doc.querySelectorAll('section > p')).toHaveLength(1);
    expect(doc.querySelector('p.w')).toBeNull();
  });

  it('writes each section as the build writes it from the same files', () => {
    const doc = eastPage();
    expect(refresh(doc, NEWER, AT, STAMP)).toBe(true);
    const rebuilt = [...pages({ ...NEWER, builtAt: AT, live: SCRIPT }).values()].find((text) =>
      text.includes('Shawnee Mission East High</h1>'),
    );
    const built = new DOMParser().parseFromString(rebuilt ?? '', 'text/html');
    const sections = (page: Document): string[] =>
      [...page.querySelectorAll('section')].map((element) => element.outerHTML);
    expect(sections(doc)).toEqual(sections(built));
    // and gone stale, the words pointing to the live map, as the build writes them
    const late = new Date('2026-12-01T14:10:00Z');
    const stale = eastPage();
    expect(refresh(stale, NEWER, late, STAMP)).toBe(true);
    const old = [...pages({ ...NEWER, builtAt: late, live: SCRIPT }).values()].find((text) =>
      text.includes('Shawnee Mission East High</h1>'),
    );
    expect(sections(stale)).toEqual(
      sections(new DOMParser().parseFromString(old ?? '', 'text/html')),
    );
  });

  it('gives the chance again when only the closings file changed and a status is taken back', () => {
    const doc = eastPage();
    expect(section(doc, 'Snow day chance')).toContain('Wed, Dec 2');
    const { predictions } = inputs();
    const taken = { predictions, closings: closings('2026-12-01T12:38:00Z', {}) };
    expect(refresh(doc, taken, new Date('2026-12-01T12:40:00Z'), STAMP)).toBe(true);
    expect(section(doc, 'Latest status')).toContain('No closing, delay or remote day posted');
    expect(section(doc, 'Snow day chance')).toContain('Chance of no school on Tue, Dec 1');
  });

  it('keeps the school year’s line, once, with newer news', () => {
    const season = {
      schema_version: 1,
      season: '2026-2027',
      since: '2026-10-01',
      through: '2026-11-30',
      directory: STAMP,
      content_sha256: 'a'.repeat(64),
      gaps: [SHAWNEE_MISSION_EAST],
      closed: [2],
      delayed: [1],
      remote: [0],
      early_dismissal: [0],
    };
    const doc = eastPage({ season });
    const line = 'This school year, since Oct 1: closed 2 days, delayed 1.';
    expect(section(doc, 'Latest status')).toContain(line);
    expect(refresh(doc, NEWER, AT, STAMP)).toBe(true);
    expect(section(doc, 'Latest status')).toContain('Delayed start Tue, Dec 1');
    expect(section(doc, 'Latest status').split(line)).toHaveLength(2);
  });

  it('puts the status first or second as the chance goes and comes, its words the same', () => {
    // North's district has a status on Wednesday alone; its chance's file grows old and is new.
    const later = closings('2026-12-01T11:50:00Z', {
      '2026-12-02': [{ school: SHAWNEE_MISSION_EAST, status: 1, shift: 120, ago: 5 }],
    });
    const chance = inputs().predictions;
    const old = predictions('2026-12-01T10:00:00Z', DAYS, [0.62, 0.2, 0.3, 0.1]);
    const now = new Date('2026-12-01T12:05:00Z');
    const doc = eastPage({ closings: later });
    const status = (): Element | null => doc.querySelector('section');
    const words = status()?.textContent;
    expect(status()?.className).toBe('s');
    expect(refresh(doc, { closings: later, predictions: old }, now, STAMP)).toBe(true);
    expect(status()?.hasAttribute('class')).toBe(false);
    expect(status()?.textContent).toBe(words);
    expect(refresh(doc, { closings: later, predictions: chance }, now, STAMP)).toBe(true);
    expect(status()?.className).toBe('s');
    expect(status()?.textContent).toBe(words);
  });

  it('changes only the time where the news is the same, and keeps the very same elements', () => {
    const doc = eastPage();
    const elements = [...doc.querySelectorAll('main *')];
    const words = doc.querySelector('main')?.textContent ?? '';
    // The files written again 10 minutes later, with nothing else new in them.
    const again = {
      closings: closings('2026-12-01T12:00:00Z', {
        '2026-12-01': [{ school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 50 }],
      }),
      predictions: { ...(inputs().predictions as object), generated_at: '2026-12-01T11:40:00Z' },
    };
    expect(refresh(doc, again, new Date('2026-12-01T12:10:00Z'), STAMP)).toBe(true);
    const after = [...doc.querySelectorAll('main *')];
    expect(after).toHaveLength(elements.length);
    expect(after.every((element, at) => element === elements[at])).toBe(true);
    const times = [...doc.querySelectorAll('section time')];
    expect(times.map((time) => time.getAttribute('datetime'))).toEqual([
      '2026-12-01T12:00:00Z',
      '2026-12-01T11:40:00Z',
    ]);
    expect(doc.querySelector('main')?.textContent).toBe(
      words
        .replace('Updated Tue, Dec 1, 5:50', 'Updated Tue, Dec 1, 6:00')
        .replace('Updated Tue, Dec 1, 5:30', 'Updated Tue, Dec 1, 5:40'),
    );
  });

  it('gives no reason from an older file under a newer time, though the chance is the same', () => {
    const doc = withReason();
    const reason = doc.querySelector('p.w')?.textContent ?? '';
    const words = doc.querySelector('main')?.textContent ?? '';
    const later = { ...(inputs().predictions as object), generated_at: '2026-12-01T11:40:00Z' };
    const again = { closings: inputs().closings, predictions: later };
    expect(refresh(doc, again, new Date('2026-12-01T12:10:00Z'), STAMP)).toBe(true);
    expect(doc.querySelector('p.w')).toBeNull();
    expect(doc.querySelector('main')?.textContent).toBe(
      words.replace(reason, '').replace('Updated Tue, Dec 1, 5:30', 'Updated Tue, Dec 1, 5:40'),
    );
  });

  it('gives a later day its own shape once the page asks about that day', () => {
    // Closed Tuesday and Wednesday: at 3:20 PM Wednesday is the later day, at 3:40 PM the one shown.
    const both = (at: string): unknown =>
      closings(at, {
        '2026-12-01': [{ school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 40 }],
        '2026-12-02': [{ school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 40 }],
      });
    const at = '2026-12-01T21:15:00Z';
    const chances = predictions(at, DAYS, [0.62, 0.2, 0.3, 0.1]);
    const built = { closings: both(at), predictions: chances };
    const doc = eastPage({ ...built, builtAt: new Date('2026-12-01T21:20:00Z') });
    const now = new Date('2026-12-01T21:40:00Z');
    expect(refresh(doc, built, now, STAMP)).toBe(true);
    const fresh = eastPage({ ...built, builtAt: now });
    const shapes = (page: Document): string[] =>
      [...page.querySelectorAll('section p[class]')].map((line) => line.className);
    expect(shapes(doc)).toEqual(shapes(fresh));
    expect(shapes(doc).length).toBeGreaterThan(1);
  });

  it('says what the forecast is for again once there is a forecast again', () => {
    const doc = eastPage();
    const sentence = doc.querySelector('section > p')?.textContent ?? '';
    expect(sentence).not.toBe('');
    expect(refresh(doc, NEWER, new Date('2026-12-01T14:10:00Z'), STAMP)).toBe(true);
    expect(doc.querySelector('section > p')).toBeNull();
    expect(refresh(doc, NEWER, AT, STAMP)).toBe(true);
    expect(doc.querySelector('section > p')?.textContent).toBe(sentence);
  });

  it('keeps no height free for words that may come, before or after newer news', () => {
    // A hole in a page looks unfinished: the sheet sets no height on an answer, nor does the script.
    const answers = [...PAGE_CSS.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter(
      ([, where, what]) =>
        (what ?? '').includes('min-height') && !/^\s*(?:body|header|\.m a)$/u.test(where ?? ''),
    );
    expect(answers.map(([rule]) => rule)).toEqual([]);
    const doc = eastPage();
    expect(doc.querySelector('main [style]')).toBeNull();
    expect(refresh(doc, NEWER, AT, STAMP)).toBe(true);
    expect(doc.querySelector('main [style]')).toBeNull();
  });

  it('gives way to the live map when the files are more than 90 minutes old', () => {
    const doc = eastPage();
    expect(refresh(doc, NEWER, new Date('2026-12-01T14:10:00Z'), STAMP)).toBe(true);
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
      '<main><section><h2>x</h2></section></main>',
      'text/html',
    );
    expect(refresh(plain, NEWER, AT, STAMP)).toBe(false);
  });

  it('reads the school’s own district: North’s Wednesday delay', () => {
    const files = pages({ live: SCRIPT });
    const html = [...files.values()].find((text) =>
      text.includes(`<main data-school=${String(NORTH)},`),
    );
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
