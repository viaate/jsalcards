/**
 * What keeps the site under GitHub Pages' 1 GB: the pages' markup without the bytes HTML does not
 * need (src/pages/tight.ts), the same page to every reader; and the build's own limit, past which
 * the school pages go without "Near here" and the build goes on (tools/school-pages-writer.ts).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildPages } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { ANSWER_LINE, KIND_LINE, PAGE_CSS } from '../src/pages/render';
import { tight } from '../src/pages/tight';
import { SITE_BYTES_MOST } from '../tools/school-pages-writer';
import type { PagesJob } from '../tools/school-pages-writer';
import { madeInputs } from './fixtures/made-up';
import type { MadeRow, World } from './fixtures/made-up';

const WEB = path.resolve(import.meta.dirname, '..');
const MORNING = '2026-12-01T12:10:00Z';
const LIVE = '/pages/012345.js';

/** Six districts 10 miles apart along a road, two schools each, and a private school. */
const ROAD: World = {
  districts: Array.from({ length: 6 }, (_, i) => ({
    id: `200000${String(i)}`,
    name: `Mile ${String(i)} "R&D" <Unified>`,
  })),
  schools: [
    ...Array.from({ length: 12 }, (_, i) => ({
      name: `Mile ${String(i >> 1)} ${i % 2 === 0 ? 'Elementary' : 'High = "Best" <of> A&B'}`,
      district: i >> 1,
      lon: -95 + (i >> 1) * 0.186,
    })),
    { name: 'Alder Gate Academy', district: null, lon: -94.9 },
  ],
};

const STORM: Readonly<Record<string, readonly MadeRow[]>> = {
  '2026-12-01': [
    { school: 2, status: 0, reason: 0 },
    { school: 3, status: 0, reason: 0 },
    { school: 8, status: 1, shift: 120 },
  ],
  '2026-12-02': [{ school: 12, status: 2 }],
};

function files(inputs: RawInputs, make = buildPages): Map<string, string> {
  const found = new Map<string, string>();
  make(inputs, (file, text) => found.set(file, text));
  return found;
}

const parse = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
/** The pages with a <style> of their own, whose rows to open have no script. */
const OWN_RULES: readonly string[] = ['snow-day-chance/index.html', 'ai-search/index.html'];
const isPage = ([file]: [string, string]): boolean => file.endsWith('index.html');
const isSchool = (file: string): boolean => /^schools\/[a-z]{2}\/(?!private\/)[^/]+\//u.test(file);

describe('a page’s markup without the bytes HTML does not need (src/pages/tight.ts)', () => {
  afterEach(() => {
    vi.doUnmock('../src/pages/tight');
    vi.resetModules();
  });

  it('leaves out the quotes no value needs, and no tag', () => {
    expect(
      tight(
        '<p class="kind">A <a href="/schools/ks/">b</a></p><ul><li>c</li><li>d &quot;e&quot;</li></ul><dl><dt>f</dt><dd>g</dd></dl>',
      ),
    ).toBe(
      '<p class=kind>A <a href=/schools/ks/>b</a></p><ul><li>c</li><li>d &quot;e&quot;</li></ul><dl><dt>f</dt><dd>g</dd></dl>',
    );
    // A value with a space, an "=" or nothing in it keeps them.
    for (const kept of ['<a href="/?school=1">', '<nav aria-label="Where you are">', '<i lang="">'])
      expect(tight(kept)).toBe(kept);
  });

  /** The kinds of page and of day: a storm, nothing posted, and live files that could not be read. */
  const inputs = { ...madeInputs(ROAD, MORNING, STORM), live: LIVE };
  const CASES: readonly RawInputs[] = [
    inputs,
    { ...madeInputs(ROAD, MORNING, {}), live: LIVE },
    { ...inputs, closings: null, predictions: null },
  ];

  it('is the same page to a parser, element for element, on every kind of page', async () => {
    const written = CASES.map((inputs) => files(inputs));
    vi.resetModules();
    vi.doMock('../src/pages/tight', () => ({ tight: (markup: string) => markup }));
    const whole = await import('../src/pages/build');
    let compared = 0;
    for (const [n, inputs] of CASES.entries()) {
      const long = files(inputs, whole.buildPages);
      expect([...long.keys()]).toEqual([...(written[n] ?? new Map<string, string>()).keys()]);
      for (const [file, html] of [...long].filter(isPage)) {
        const short = written[n]?.get(file) ?? '';
        expect(short.length, file).toBeLessThan(html.length);
        expect(parse(short).isEqualNode(parse(html)), file).toBe(true);
        compared += 1;
      }
    }
    // Twelve schools and a private one, six districts, /schools/, the state and its private schools,
    // /about/, /ai-search/ and /snow-day-chance/.
    expect(compared).toBe(3 * 25);
  });

  it('leaves no element open: every start tag has its own end tag', () => {
    // As a reader without a browser's rules takes it: an end tag closes the last element opened,
    // and nothing is closed for it.
    const EMPTY = new Set(['meta', 'link', 'br', 'input']);
    const closed = new Map<string, number>();
    for (const inputs of CASES) {
      for (const [file, html] of [...files(inputs)].filter(isPage)) {
        const open: string[] = [];
        const markup = html.replace(/<!doctype html>/u, '').replace(/(<script[^>]*>).*?</gu, '$1<');
        for (const [, end, tag = ''] of markup.matchAll(/<(\/?)([a-z][a-z0-9]*)[^>]*>/gu)) {
          if (end === '') {
            if (!EMPTY.has(tag)) open.push(tag);
            continue;
          }
          expect(open.pop(), `${file} </${tag}>`).toBe(tag);
          closed.set(tag, (closed.get(tag) ?? 0) + 1);
        }
        expect(open, file).toEqual([]);
      }
    }
    // On every page, but for the facts, which the lists have none of.
    for (const tag of ['html', 'head', 'body', 'p', 'li']) {
      expect(closed.get(tag), tag).toBeGreaterThanOrEqual(3 * 22);
    }
    for (const tag of ['dt', 'dd']) expect(closed.get(tag), tag).toBeGreaterThanOrEqual(3 * 19);
  });
});

describe('a page with its head and body apart, and no class on its first lines', () => {
  const written = files({ ...madeInputs(ROAD, MORNING, STORM), live: LIVE });

  it('has its title, links and data in its head and all it says in its body', () => {
    for (const [file, html] of [...written].filter(isPage)) {
      // A tool that drops the head from a page would drop its body too without the end tag.
      expect(html, file).toMatch(
        /^<!doctype html><html lang=en><head><meta .*<\/head><body><header>.*<\/body><\/html>\n$/u,
      );
      const { head, body } = parse(html);
      const tags = [...head.children].map((element) => element.tagName);
      // Rules of its own on the one page with a box to type in (snow-day.ts), and on the one with
      // graphs (ai-search.ts).
      const own = OWN_RULES.includes(file) ? ['STYLE'] : [];
      expect(new Set(tags), file).toEqual(new Set(['META', 'SCRIPT', 'TITLE', 'LINK', ...own]));
      expect(head.querySelector('link[rel=canonical]'), file).not.toBeNull();
      expect(head.querySelector('script[type="application/ld+json"]'), file).not.toBeNull();
      expect(body.firstElementChild?.tagName, file).toBe('HEADER');
      expect(body.querySelector('meta,title,link,script[type]'), file).toBeNull();
      // One script may stand there, as the last thing on a page with rows to open: it opens them again.
      // /snow-day-chance/ and /ai-search/ have rows to open and no script at all.
      const folds = body.querySelector('details') !== null && !OWN_RULES.includes(file);
      const scripts = [...body.querySelectorAll('script')];
      expect(scripts.length, file).toBe(folds ? 1 : 0);
      if (folds) expect(scripts[0], file).toBe(body.lastElementChild);
    }
  });

  it('is styled by their place: what it is, whether it is closed, and the link to the map', () => {
    for (const rule of [
      `main:not(.list)>${KIND_LINE},.at,.for,.key{color:#bbb}`,
      `main:not(.list)>${ANSWER_LINE}{margin:12px 0}`,
      '.map a,main:not(.list) a[href^="/?"]{display:inline-block;padding:8px 0;font-weight:600}',
    ])
      expect(PAGE_CSS).toContain(rule);
    const texts = (doc: Document, selector: string): string[] =>
      [...doc.querySelectorAll(selector)].map((element) => element.textContent);
    const count = { own: 0, list: 0 };
    // The page for an address with none too: its lines are its own.
    const all = [...written].filter((entry) => isPage(entry) || entry[0] === '404.html');
    for (const [file, html] of all) {
      const doc = parse(html);
      const kind = texts(doc, `main:not(.list)>${KIND_LINE}`);
      const answer = texts(doc, `main:not(.list)>${ANSWER_LINE}`);
      const map = texts(doc, 'main:not(.list) a[href^="/?"]');
      if (isSchool(file) || file.startsWith('districts/')) {
        const name = doc.querySelector('h1')?.textContent ?? '';
        expect(kind, file).toEqual([expect.stringMatching(/^(?:Public|Private|School) /u)]);
        expect(answer, file).toEqual([expect.stringContaining(`${name} `)]);
        expect(map, file).toEqual([`Open ${name} on the live map`]);
        count.own += 1;
      } else {
        expect([kind, answer, map], file).toEqual([[], [], []]);
        expect(doc.querySelector('main')?.className, file).toBe('list');
        count.list += 1;
      }
    }
    expect(count.own).toBeGreaterThan(15);
    // /schools/, the state, its private schools, /about/, /ai-search/, /snow-day-chance/ and 404.html.
    expect(count.list).toBe(7);
  });
});

describe('a site over its limit', () => {
  it('has its school pages without "Near here" and everything else as it was', () => {
    const inputs = madeInputs(ROAD, MORNING, STORM);
    const whole = files(inputs);
    const near = [...whole].filter(([, html]) => html.includes('<h2>Near here</h2>'));
    expect(near.filter(([file]) => isSchool(file))).toHaveLength(13);
    expect(near.filter(([file]) => file.startsWith('districts/'))).toHaveLength(6);

    // Asked once, with every file written.
    const written = new Map<string, string>();
    const asked: number[] = [];
    const over = (): boolean => asked.push(written.size) > 0;
    const summary = buildPages({ ...inputs, over }, (file, text) => written.set(file, text));
    expect(asked).toEqual([whole.size]);
    expect(summary.nearLeftOut).toBe(true);
    for (const [file, html] of whole) {
      const now = written.get(file) ?? '';
      if (!isSchool(file)) {
        expect(now, file).toBe(html);
        continue;
      }
      // The one part gone, the rest of the page the same.
      const doc = parse(html);
      let part: Element | null | undefined = [...doc.querySelectorAll('h2')].find(
        (h2) => h2.textContent === 'Near here',
      );
      do {
        const next: Element | null | undefined = part?.nextElementSibling;
        part?.remove();
        part = next;
      } while (part && part.tagName !== 'H2');
      expect(parse(now).isEqualNode(doc), file).toBe(true);
    }
  });

  it('is left as it is under its limit, and where there is nothing to leave out', () => {
    const inputs = madeInputs(ROAD, MORNING, STORM);
    const whole = files(inputs);
    const written = new Map<string, string>();
    const under = buildPages({ ...inputs, over: () => false }, (file, text) =>
      written.set(file, text),
    );
    expect(under.nearLeftOut).toBe(false);
    expect(written).toEqual(whole);
    const none = buildPages({ ...inputs, points: null, over: () => true }, () => undefined);
    expect(none.nearLeftOut).toBe(false);
  });

  it('is said in the build’s log, and never stops the build', () => {
    // Under GitHub Pages' 1 GB, with room for what a deploy adds after the pages.
    expect(SITE_BYTES_MOST).toBe(950_000_000);
    const root = mkdtempSync(path.join(tmpdir(), 'pages-size-'));
    try {
      const inputs = madeInputs(ROAD, MORNING, STORM);
      const write = (file: string, value: unknown): void => {
        const target = path.join(root, file);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, value instanceof Uint8Array ? value : JSON.stringify(value));
      };
      write('data/schools/meta.json', inputs.meta);
      write('data/schools/points.bin', new Uint8Array(inputs.points ?? new ArrayBuffer(0)));
      write('data/schools/details/index.json', inputs.detailsIndex);
      write('data/schools/details/0.json', inputs.shard('0.json'));
      write('live/live/closings.json', inputs.closings);
      write('live/predictions/latest.json', inputs.predictions);
      /** A build into `out`, beside `rest` bytes of the site's other files: its log and its bytes. */
      const run = (
        out: string,
        mostBytes?: number,
      ): { log: string; bytes: number; near: number } => {
        write(`${out}/assets/map.js`, new Uint8Array(100_000));
        const job: PagesJob = {
          root: WEB,
          dataDir: path.join(root, 'data'),
          staged: {
            meta: 'schools/meta.json',
            points: 'schools/points.bin',
            detailsIndex: 'schools/details/index.json',
          },
          liveDir: path.join(root, 'live'),
          builtAt: MORNING,
          outDir: path.join(root, out),
          seenDir: path.join(root, 'seen', out),
          ...(mostBytes === undefined ? {} : { mostBytes }),
        };
        const log = execFileSync(
          process.execPath,
          [path.join(WEB, 'tools', 'school-pages-writer.ts'), JSON.stringify(job)],
          { encoding: 'utf8' },
        );
        const texts = readdirSync(path.join(root, out), { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => readFileSync(path.join(entry.parentPath, entry.name)));
        return {
          log,
          bytes: texts.reduce((sum, text) => sum + text.length, 0),
          near: texts.filter((text) => text.includes('<h2>Near here</h2>')).length,
        };
      };
      const whole = run('whole');
      expect(whole.log).toBe('');
      expect(whole.near).toBe(19);
      // At its limit to the byte, a build is not over it.
      expect(run('full', whole.bytes)).toEqual(whole);
      const cut = run('cut', whole.bytes - 1);
      const mb = (bytes: number): string => (bytes / 1e6).toFixed(1);
      expect(cut.log).toBe(
        `::warning::school pages: the site came to ${mb(whole.bytes)} MB, over ${mb(whole.bytes - 1)} MB, so this build's school pages have no "Near here": it is now ${mb(cut.bytes)} MB\n`,
      );
      expect(cut.near).toBe(6);
      expect(cut.bytes).toBeLessThan(whole.bytes);
      // Where that is not enough, the line says so, and the build goes on all the same.
      const over = run('over', cut.bytes - 1);
      expect(over.log).toBe(
        `::warning::school pages: the site came to ${mb(whole.bytes)} MB, over ${mb(cut.bytes - 1)} MB, so this build's school pages have no "Near here": it is now ${mb(cut.bytes)} MB, still over\n`,
      );
      expect({ ...over, log: '' }).toEqual({ ...cut, log: '' });
      // At the limit to the byte once cut, it is not over it.
      expect(run('just', cut.bytes).log).not.toContain('still over');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
