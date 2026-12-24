/**
 * The school pages' look (src/pages/style.ts, src/pages/theme.ts): the app's own tokens, faces and
 * kept theme, on pages that read whole without a script.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Block, DayStatus } from '../src/pages/lines';
import { answerSection, statusSecond } from '../src/pages/render';
import type { Answer } from '../src/pages/render';
import { PAGE_CSS } from '../src/pages/style';
import { PAGE_TOKENS, themeScript } from '../src/pages/theme';
import { THEME_STORAGE_KEY } from '../src/theme/event';
import { THEME_IDS, THEMES_UNRELEASED, themeOf } from '../src/theme/themes';
import { fontFaces } from '../tools/school-pages-writer';

describe('the pages wear the app’s themes', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.head.innerHTML = '';
    vi.restoreAllMocks();
  });

  const run = (kept: string | null): string | undefined => {
    if (kept !== null) localStorage.setItem(THEME_STORAGE_KEY, kept);
    // The script as a page runs it: on its own, before the body.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the pages' own script
    const script = new Function(themeScript()) as () => void;
    script();
    return document.documentElement.dataset.theme;
  };
  const bar = (): string | undefined =>
    document.querySelector<HTMLMetaElement>('meta[name=theme-color]')?.content;

  it('puts the theme the device keeps on the page, and its ground on the browser’s bar', () => {
    expect(run('{"id":"daylight"}')).toBe('daylight');
    expect(bar()).toBe(themeOf('daylight').tokens.bg);
  });

  it('is Midnight with nothing kept, and for anything it does not know', () => {
    for (const kept of [null, '', '{', 'null', '5', '{"id":"constructor"}', '{"id":[]}']) {
      localStorage.clear();
      document.head.innerHTML = '';
      expect(run(kept), String(kept)).toBe('midnight');
      expect(bar(), String(kept)).toBe(themeOf('midnight').tokens.bg);
    }
  });

  it('is Midnight where the browser keeps nothing for the site', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('no', 'SecurityError');
    });
    expect(run(null)).toBe('midnight');
  });

  it('has every released theme’s own colors, and reads no token it does not set', () => {
    for (const id of THEME_IDS) {
      if (THEMES_UNRELEASED.has(id)) continue;
      const rule = id === 'midnight' ? ':root{' : `:root[data-theme=${id}]{`;
      const at = PAGE_CSS.indexOf(rule);
      expect(at, id).toBeGreaterThan(-1);
      const block = PAGE_CSS.slice(at, PAGE_CSS.indexOf('}', at));
      for (const token of PAGE_TOKENS) expect(block, `${id} ${token}`).toContain(`${token}:`);
      expect(block, id).toContain(`--text-1:${themeOf(id).tokens.text1}`);
    }
    const set = new Set([...PAGE_CSS.matchAll(/(?<![\w-])(--[\w-]+):/gu)].map(([, name]) => name));
    for (const [, name] of PAGE_CSS.matchAll(/var\((--[\w-]+)/gu)) {
      expect(set.has(name), name).toBe(true);
    }
  });
});

describe('the pages’ sheet (src/pages/style.ts)', () => {
  it('prints dark on white, whatever theme is kept, and the button keeps its words', () => {
    const print = PAGE_CSS.slice(PAGE_CSS.indexOf('@media print'));
    expect(print).toContain(':root,:root[data-theme]{color-scheme:light;--bg:#fff;');
    expect(print).toContain('--text-1:#000;--text-2:#444');
    expect(print).toContain('.m a{background:none;color:var(--text-1);border:1px solid}');
    // Last in the sheet, so no theme and no width puts it back.
    expect(print.match(/@media/gu)).toHaveLength(1);
  });

  it('keeps the button’s words in its own color under a pointer', () => {
    const hover = PAGE_CSS.indexOf('a:hover{color:var(--text-1)}');
    expect(hover).toBeGreaterThan(-1);
    expect(PAGE_CSS.indexOf('.m a:hover{color:var(--bg)')).toBeGreaterThan(hover);
  });
});

describe('an answer’s markup (src/pages/render.ts answerSection)', () => {
  const at = new Date('2026-12-01T11:54:00Z');
  const SHOWN = '2026-12-01';
  const block = (over: Partial<Block>): Block => ({
    lines: [],
    at,
    generatedAt: '2026-12-01T11:54:00Z',
    timeZone: 'America/Chicago',
    shown: SHOWN,
    ...over,
  });
  const read = (html: string): Element => {
    const box = document.createElement('template');
    box.innerHTML = html;
    const section = box.content.firstElementChild;
    if (section === null || box.content.children.length !== 1) throw new Error('not one section');
    return section;
  };
  const UPDATED = 'Updated Tue, Dec 1, 5:54 AM CST';
  /** Each line of a section as it is read, no-break spaces as spaces. */
  const linesOf = (section: Element): string[] =>
    [...section.querySelectorAll('div > p, div > ul > li')].map((line) =>
      line.textContent.replace(/\s+/gu, ' '),
    );
  const STATUSES = [
    ['closed', 'c', 'Closed'],
    ['delayed', 'd', 'Delayed start'],
    ['remote', 'r', 'Remote learning'],
    ['earlyDismissal', 'e', 'Early dismissal'],
  ] as const;

  it('gives each status a class and a shape of its own, and a later day the ringed one', () => {
    const shapes = new Set<string>();
    for (const [status, letter, word] of STATUSES) {
      for (const [day, name, said] of [
        [SHOWN, letter, `${word} Tue, Dec 1`],
        ['2026-12-02', letter.toUpperCase(), `${word} Wed, Dec 2`],
      ] as const) {
        const section = read(
          answerSection({
            title: 'Latest status',
            missing: '',
            block: block({ lines: [said], posted: [said], rows: [{ day, status, detail: null }] }),
          }),
        );
        expect(section.querySelector('b')?.parentElement?.className, said).toBe(name);
        expect(linesOf(section)).toEqual([said, UPDATED]);
        // The sheet knows the class, so no status is without its shape.
        expect(PAGE_CSS, name).toMatch(new RegExp(`\\.${name}(?![\\w-])`, 'u'));
      }
      const own = new RegExp(`[^{}]*\\.${letter}(?![\\w-])[^{}]*\\{([^}]*--k:[^}]*)\\}`, 'u');
      shapes.add(own.exec(PAGE_CSS)?.[1] ?? '');
    }
    expect(shapes.has('')).toBe(false);
    expect(shapes.size).toBe(STATUSES.length);
  });

  it('says a block’s lines word for word, in order, with no word of its own', () => {
    const status = [
      'Closed Tue, Dec 1 · Winter storm · Posted Tue, Dec 1, 5:16 AM CST',
      'Delayed start Wed, Dec 2 · 2-hour delay · Extreme cold · Posted Tue, Dec 1, 5:20 AM CST',
    ];
    const posted = ['Closed Tue, Dec 1', 'Delayed start Wed, Dec 2 · 2-hour delay'];
    const rows: DayStatus[] = [
      { day: SHOWN, status: 'closed', detail: null },
      { day: '2026-12-02', status: 'delayed', detail: '2-hour delay' },
    ];
    const said = (answer: Partial<Answer> & { block: Block }): string[] =>
      linesOf(read(answerSection({ title: 'x', missing: 'none', ...answer })));
    expect(
      said({ block: block({ lines: status, posted, rows }), season: 'A year & a day.' }),
    ).toEqual([...status, UPDATED, 'A year & a day.']);
    // A place's: one status of some schools, several, and the one status of all of them.
    const counts = ['Closed Tue, Dec 1: 12 of 58 schools', `${posted[1] ?? ''}: 5 of 58 schools`];
    expect(said({ block: block({ lines: counts, posted: counts, rows }), place: true })).toEqual([
      ...counts,
      UPDATED,
    ]);
    // Only a status of every school is told in a headline: one of some stays a row of the counts.
    const counted = (line: string): Element =>
      read(
        answerSection({
          title: 'x',
          missing: 'none',
          block: block({ lines: [line], posted: [line], rows }),
          place: true,
        }),
      );
    expect(counted(counts[0] ?? '').querySelector('div > ul > li.c')).not.toBeNull();
    const headline = counted('Closed Tue, Dec 1: 16 of 16 schools');
    expect(headline.querySelector('div > p.c')).not.toBeNull();
    expect(headline.querySelector('ul')).toBeNull();
    const all = ['Closed Tue, Dec 1: 16 of 16 schools'];
    expect(said({ block: block({ lines: all, posted: all, rows }), place: true })).toEqual([
      ...all,
      UPDATED,
    ]);
    for (const line of [
      'Chance of no school on Tue, Dec 1: 64% · Delayed start: 22%',
      'Chance of no school on Tue, Dec 1: <1% · Delayed start: <1%',
      'Chance of no school on Tue, Dec 1: from <1% to 62%, by district',
      'Chance of no school on Tue, Dec 1 where nothing is posted yet: from 8% to 58%, by district',
      'Chance of no school on Tue, Dec 1 where nothing is posted yet: 30%',
      'The next chance shows up here the day before school.',
    ]) {
      expect(said({ block: block({ lines: [line], reason: 'Why, plainly.' }) })).toEqual([
        line,
        'Why, plainly.',
        UPDATED,
      ]);
    }
    const missing = read(answerSection({ title: 'x', missing: 'It is on the map.', block: null }));
    expect(linesOf(missing)).toEqual(['It is on the map.']);
  });

  it('puts the status second when nothing is posted for the day asked about', () => {
    const chance = block({ lines: ['Chance of no school on Tue, Dec 1: 30%'] });
    // A place's chance, which has no forecast of its own.
    const places = block({
      lines: ['Chance of no school on Tue, Dec 1: from 2% to 58%, by district'],
    });
    const on = (day: string): Block =>
      block({ rows: [{ day, status: 'closed', detail: null }], lines: ['x'], posted: ['x'] });
    expect(statusSecond(on(SHOWN), chance)).toBe(false);
    // On a later day, and on the day that is over once the next one is asked about.
    for (const day of ['2026-12-02', '2026-11-30']) {
      expect(statusSecond(on(day), chance), day).toBe(true);
      expect(statusSecond(on(day), places), day).toBe(true);
    }
    // No chance to give: the status that is there leads.
    expect(statusSecond(on('2026-12-02'), block({ lines: ['x'] }))).toBe(false);
    expect(statusSecond(block({ rows: [] }), chance)).toBe(true);
    const section = answerSection({ title: 'x', missing: 'y', block: null }, true);
    expect(read(section).className).toBe('s');
  });
});

describe('the pages’ faces (tools/school-pages-writer.ts fontFaces)', () => {
  it('are the very files the map loads, and none where the build wrote none', () => {
    const out = mkdtempSync(path.join(tmpdir(), 'school-pages-faces-'));
    try {
      expect(fontFaces(out)).toBe('');
      mkdirSync(path.join(out, 'assets'));
      for (const file of ['geist-latin-wght-normal-AbC-1.woff2', 'geist-mono-latin.woff2']) {
        writeFileSync(path.join(out, 'assets', file), '');
      }
      const css = fontFaces(out);
      expect(css).toContain('url(/assets/geist-latin-wght-normal-AbC-1.woff2)');
      expect(css.match(/@font-face/gu)).toHaveLength(1);
      expect(css).toContain('font-display:swap');
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
