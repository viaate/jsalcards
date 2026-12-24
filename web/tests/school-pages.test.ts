import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { chanceView } from '../src/app/chance';
import type { WhyView } from '../src/app/chance';
import { ownSchool } from '../src/app/school';
import { chanceFormat } from '../src/copy-chance';
import { format } from '../src/copy-format';
import { lookupFormat, pagesFormat } from '../src/copy-pages';
import { schoolOutlook } from '../src/data/school-day';
import { parsePredictions } from '../src/data/map-day';
import { standingOf } from '../src/data/standing';
import { buildPages, compact, ownName, PAGE_CSS } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { pastWinters } from '../src/pages/history';
import { liveContext, standingFor } from '../src/pages/lines';
import { tieBreaks } from '../src/pages/render';
import {
  AI_CRAWLERS,
  LLMS_CREDIT,
  LLMS_NO_GUESS,
  LLMS_TELL,
  LOCKED_ROBOTS,
  NAME_LIST_BYTES,
  NOT_FOUND_SCRIPT,
  nameLists,
  SITEMAP_BYTES,
  SITEMAP_URLS,
  openRobots,
} from '../src/pages/site-files';
import {
  districtPath,
  idKey,
  idsPath,
  nameKey,
  namesPath,
  schoolPath,
  slugOf,
} from '../src/pages/slug';
import { PAGE_PATHS, schoolPages, siteOpen } from '../tools/school-pages';
import type { SiteOpenInput } from '../tools/school-pages';
import { cssPath, standingStamp } from '../tools/school-pages-writer';
import type { PagesBuilder } from '../tools/school-pages-writer';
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
  directoryOf,
  kansasMoment,
  liveFiles,
  meta,
  predictions,
  shard,
  SHARED_TOWN,
} from './fixtures/school-pages';

const WEB = path.resolve(import.meta.dirname, '..');
const SITE = 'https://snowlightmap.com';
const CSS = cssPath(PAGE_CSS);

/** 6:00 AM in Kansas City on Tue, Dec 1. */
const MORNING = '2026-12-01T12:00:00Z';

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
      '2026-12-02': [{ school: NORTH, status: 1, shift: 120, ago: 5 }],
    }),
    predictions: predictions(
      '2026-12-01T11:30:00Z',
      ['2026-12-01', '2026-12-02'],
      [0.62, 0.2, 0.3, 0.1],
    ),
    builtAt: new Date(MORNING),
    css: CSS,
    ...overrides,
  };
}

function build(overrides: Partial<RawInputs> = {}): Map<string, string> {
  const files = new Map<string, string>();
  buildPages(inputs(overrides), (file, text) => {
    expect(files.has(file), file).toBe(false);
    files.set(file, text);
  });
  return files;
}

function pageOf(files: Map<string, string>, address: string): string {
  const text = files.get(`${address.slice(1)}index.html`);
  if (text === undefined) throw new Error(`no page at ${address}`);
  return text;
}

/** The tags within a line: words on both sides of one are read together. */
const INLINE = /<\/?(?:a|b|i|u|strong|time)(?: [^>]*)?>/gu;

/** What a person reads: the page's text from its header on, tags out, entities read. */
function visible(html: string): string {
  return html
    .slice(Math.max(0, html.indexOf('<header>')))
    .replace(INLINE, '')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ')
    .trim();
}

/** A page's Updated lines as a person reads them, each block's in order: "Updated Tue, Dec 1, …". */
function updatedLines(html: string): string[] {
  return [...html.matchAll(/<p>(Updated <time datetime=[^>]+>[^<]+<\/time>)/gu)].map((match) =>
    visible(match[1] ?? ''),
  );
}

/** The page's one JSON-LD script: its graph's first part (the page), which is what is checked. */
function jsonLd(html: string): Record<string, unknown> {
  const found = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gu)];
  if (found.length !== 1) throw new Error(`${String(found.length)} JSON-LD scripts`);
  const data = JSON.parse(found[0]?.[1] ?? '') as Record<string, unknown>;
  expect(data['@context']).toBe('https://schema.org');
  expect(Object.keys(data)).toEqual(['@context', '@graph']);
  const [first, ...rest] = data['@graph'] as Record<string, unknown>[];
  // Beside it, only the breadcrumb (school-pages-places.test.ts).
  expect(rest.map((part) => part['@type'])).toEqual(rest.length === 0 ? [] : ['BreadcrumbList']);
  return first ?? {};
}

/** The address of fixture row `row`'s page, found by its id. */
function address(files: Map<string, string>, row: number): string {
  const id = ROWS[row]?.[0] ?? '';
  const file = [...files.keys()].find(
    (name) => name.startsWith('schools/') && name.endsWith(`-${id}/index.html`),
  );
  if (file === undefined) throw new Error(`no page for ${id}`);
  return `/${file.replace(/index\.html$/u, '')}`;
}

/** The school page of fixture row `row`, found by its id. */
function schoolOf(files: Map<string, string>, row: number): string {
  const id = ROWS[row]?.[0] ?? '';
  const found = [...files.entries()].find(
    ([file]) => file.startsWith('schools/') && file.endsWith(`-${id}/index.html`),
  );
  if (found === undefined) throw new Error(`no page for ${id}`);
  return found[1];
}

/** The pages: every HTML file but the 404 page, which is no page of its own (tested below). */
const HTML = (files: Map<string, string>): [string, string][] =>
  [...files.entries()].filter(([file]) => file.endsWith('.html') && file !== NOT_FOUND);

const NOT_FOUND = '404.html';

describe('a status in a list’s row', () => {
  const files = build({
    closings: closings('2026-12-01T11:50:00Z', {
      '2026-12-01': [
        { school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 40 },
        { school: BELINDER, status: 2, reason: 0, ago: 40 },
      ],
      '2026-12-02': [{ school: SHAWNEE_MISSION_EAST, status: 1, shift: 120, ago: 5 }],
    }),
  });
  /** The rows of a page's lists, each with its words as they are read. */
  const rowsOf = (html: string): { row: Element; said: string }[] =>
    [
      ...new DOMParser()
        .parseFromString(html, 'text/html')
        .querySelectorAll('main > div > ul > li'),
    ].map((row) => ({ row, said: row.textContent.replace(/\s+/gu, ' ').trim() }));
  const rowOf = (html: string, name: string): { row: Element; said: string } => {
    const found = rowsOf(html).find(({ row }) => row.querySelector('a')?.textContent === name);
    if (found === undefined) throw new Error(`no row for ${name}`);
    return found;
  };
  /** Each status in a row: its element, its class and its word. */
  const shapes = (row: Element): string[] =>
    [...row.querySelectorAll('[class]')].map(
      (cell) => `${cell.localName}.${cell.className} ${cell.textContent.split(/\s/u)[0] ?? ''}`,
    );

  it('is each of a school’s, the first at the right and the next on a line of its own', () => {
    const district = pageOf(files, '/districts/ks/shawnee-mission-public-schools-2011640/');
    const east = rowOf(district, 'Shawnee Mission East High');
    expect(east.said).toBe(
      'Shawnee Mission East High · Prairie Village · Closed Tue, Dec 1 · Delayed start Wed, Dec 2 · 2-hour delay',
    );
    expect(shapes(east.row)).toEqual(['b.c Closed', 'u.d Delayed']);
    const remote = rowOf(
      district,
      visible(/<h1>.*?<\/h1>/u.exec(schoolOf(files, BELINDER))?.[0] ?? ''),
    );
    expect(remote.said).toContain('Remote learning Tue, Dec 1');
    expect(shapes(remote.row)).toEqual(['b.r Remote']);
  });

  it('is each count of a district’s and a state’s', () => {
    const { row } = rowOf(pageOf(files, '/schools/ks/'), 'Shawnee Mission Public Schools');
    expect(shapes(row).slice(0, 1)).toHaveLength(1);
    const kansas = rowOf(pageOf(files, '/schools/'), 'Kansas');
    for (const each of [row, kansas.row]) {
      expect(shapes(each)).toEqual(['b.r 1', 'b.c 1', 'u.d Delayed']);
      expect([...each.querySelectorAll('u > b')].map((count) => count.textContent)).toEqual([
        '1\u00a0remote',
        '1\u00a0closed',
      ]);
    }
    // The day's total once, before its counts.
    expect(kansas.said).toMatch(/Tue, Dec 1, of \d+ schools: 1 remote, 1 closed/u);
  });
});

describe('the gate: pages only on the open site (tools/school-pages.ts siteOpen)', () => {
  const open: SiteOpenInput = {
    waitlistOff: true,
    indexHtml: '<!doctype html><title>Snowlight</title>',
    base: '/',
    ship: true,
    staged: true,
  };

  it('is open only when every condition holds', () => {
    expect(siteOpen(open)).toBe(true);
    expect(siteOpen({ ...open, waitlistOff: false })).toBe(false);
    expect(siteOpen({ ...open, indexHtml: '<form id="lock-form"></form>' })).toBe(false);
    expect(siteOpen({ ...open, base: '/snowlight/' })).toBe(false);
    expect(siteOpen({ ...open, ship: false })).toBe(false);
    expect(siteOpen({ ...open, staged: false })).toBe(false);
  });

  it('writes none of its paths in a locked build, and every one in an open build', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'school-pages-gate-'));
    try {
      const data = path.join(root, 'public', 'data');
      mkdirSync(path.join(data, 'schools', 'details'), { recursive: true });
      // A town with two districts, so there is a page of every kind.
      const { meta, detailsIndex, shard } = directoryOf([...ROWS, SHARED_TOWN]);
      writeFileSync(path.join(data, 'schools', 'meta.json'), JSON.stringify(meta));
      writeFileSync(
        path.join(data, 'schools', 'details', 'index.json'),
        JSON.stringify(detailsIndex),
      );
      writeFileSync(path.join(data, 'schools', 'details', '0.json'), JSON.stringify(shard));
      let n = 0;
      const run = async (
        html: string,
        options: { waitlistOff?: boolean; ship?: boolean; base?: string } = {},
      ): Promise<string[]> => {
        n++;
        const indexFile = path.join(root, `index-${String(n)}.html`);
        writeFileSync(indexFile, html);
        const out = path.join(root, `out-${String(n)}`);
        mkdirSync(out);
        // The builder is this checkout's own (src/pages/build.ts under the web root).
        const plugin = schoolPages({
          waitlistOff: options.waitlistOff ?? true,
          ship: options.ship ?? true,
          root: WEB,
          indexFile,
          liveDir: path.join(root, 'no-live'),
        });
        (plugin.configResolved as (config: unknown) => void)({
          root,
          base: options.base ?? '/',
          publicDir: path.join(root, 'public'),
          build: { outDir: out, ssr: false },
          logger: { info: () => undefined },
        });
        await (plugin.closeBundle as { handler: () => Promise<void> }).handler();
        return readdirSync(out).sort();
      };
      expect(await run('<form id="lock-form"></form>')).toEqual([]);
      expect(await run('<p></p>', { waitlistOff: false })).toEqual([]);
      expect(await run('<p></p>', { ship: false })).toEqual([]);
      expect(await run('<p></p>', { base: '/snowlight/' })).toEqual([]);
      expect(await run('<p></p>')).toEqual([...PAGE_PATHS, 'robots.txt'].sort());
      // The open build's 404 page, id files and school pages, by name; a locked build has none.
      const written = (n: number): string[] =>
        readdirSync(path.join(root, `out-${String(n)}`), { recursive: true, encoding: 'utf8' });
      const open = written(5);
      for (const file of [
        NOT_FOUND,
        path.join('schools', 'ids', '2011640.txt'),
        path.join('schools', 'ks', 'shawnee-mission-east-high-201164001574', 'index.html'),
      ]) {
        expect(open, file).toContain(file);
      }
      // What a page's head names is there too: its style sheet, with the look, and its script.
      const east = readFileSync(
        path.join(root, 'out-5/schools/ks/shawnee-mission-east-high-201164001574/index.html'),
        'utf8',
      );
      const sheet = /<link rel=stylesheet href=\/([^\s>]+)>/u.exec(east)?.[1] ?? '';
      const scripts = [...east.matchAll(/<script src=\/([^\s>]+)/gu)].map(([, src]) => src);
      expect(scripts).toEqual(['pages/theme.js']);
      for (const file of [sheet, ...scripts]) expect(open).toContain(file);
      expect(readFileSync(path.join(root, 'out-5', sheet), 'utf8')).toContain(PAGE_CSS);
      for (const locked of [1, 2, 3, 4]) expect(written(locked)).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('writes the pages in a process of its own, whatever the building process has loaded', () => {
    // An e2e worker's loader once handed its build src/pages/slug.ts empty, and the build stopped:
    // "The requested module './slug.ts' does not provide an export named 'INDEX_PATH'" (CI, Dec
    // 12). Here the building process's own loader hands the module out empty, as that one did.
    const root = mkdtempSync(path.join(tmpdir(), 'school-pages-own-process-'));
    try {
      const data = path.join(root, 'public', 'data');
      mkdirSync(path.join(data, 'schools', 'details'), { recursive: true });
      // A town with two districts, so there is a page of every kind.
      const { meta, detailsIndex, shard } = directoryOf([...ROWS, SHARED_TOWN]);
      writeFileSync(path.join(data, 'schools', 'meta.json'), JSON.stringify(meta));
      writeFileSync(
        path.join(data, 'schools', 'details', 'index.json'),
        JSON.stringify(detailsIndex),
      );
      writeFileSync(path.join(data, 'schools', 'details', '0.json'), JSON.stringify(shard));
      const indexFile = path.join(root, 'index.html');
      writeFileSync(indexFile, '<p></p>');
      const out = path.join(root, 'out');
      mkdirSync(out);
      const source = (file: string): string =>
        JSON.stringify(pathToFileURL(path.join(WEB, file)).href);
      const options = {
        waitlistOff: true,
        ship: true,
        root: WEB,
        indexFile,
        liveDir: path.join(root, 'no-live'),
      };
      const config = {
        root,
        base: '/',
        publicDir: path.join(root, 'public'),
        build: { outDir: out, ssr: false },
      };
      // The build as vite runs it, in a Node process of its own, the plugin loaded from source.
      const build = `
        import { registerHooks } from 'node:module';
        registerHooks({
          load: (url, context, nextLoad) =>
            url.endsWith('/src/pages/slug.ts')
              ? { format: 'module', source: '', shortCircuit: true }
              : nextLoad(url, context),
        });
        if ('INDEX_PATH' in (await import(${source('src/pages/slug.ts')}))) {
          throw new Error('slug.ts came out whole');
        }
        const { schoolPages } = await import(${source('tools/school-pages.ts')});
        const plugin = schoolPages(${JSON.stringify(options)});
        plugin.configResolved({ ...${JSON.stringify(config)}, logger: { info: () => undefined } });
        await plugin.closeBundle.handler();
      `;
      execFileSync(process.execPath, ['--input-type=module', '--eval', build], { stdio: 'pipe' });
      expect(readdirSync(out).sort()).toEqual([...PAGE_PATHS, 'robots.txt'].sort());
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('loads the builder from src/pages/build.ts in the shape the plugin calls', async () => {
    const builder: PagesBuilder = await import('../src/pages/build');
    expect(typeof builder.buildPages).toBe('function');
    expect(builder.PAGE_CSS).toBe(PAGE_CSS);
    expect(PAGE_PATHS).toEqual([
      'schools',
      'districts',
      'counties',
      'towns',
      'sitemaps',
      'pages',
      'sitemap.xml',
      'llms.txt',
      '404.html',
    ]);
  });
});

describe('addresses (src/pages/slug.ts)', () => {
  it('makes plain slugs of at most 60 characters, never empty', () => {
    expect(slugOf('Hollywood Senior High')).toBe('hollywood-senior-high');
    expect(slugOf('École Sainte-Thérèse & Co.')).toBe('ecole-sainte-therese-and-co');
    expect(slugOf('!!!')).toBe('school');
    expect(slugOf('—', 'district')).toBe('district');
    const long = slugOf('A'.repeat(30) + ' ' + 'B'.repeat(40));
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith('-')).toBe(false);
    expect(schoolPath('CA', 'Hollywood Senior High', '062271003088')).toBe(
      '/schools/ca/hollywood-senior-high-062271003088/',
    );
    expect(districtPath('CA', 'Los Angeles Unified', '0622710')).toBe(
      '/districts/ca/los-angeles-unified-0622710/',
    );
  });

  it('gives every school of the fixture its own address', () => {
    const files = build();
    const schools = [...files.keys()].filter((file) =>
      /^schools\/[a-z]{2}\/.+-\w+\/index\.html$/u.test(file),
    );
    expect(schools.filter((file) => !file.includes('/private/'))).toHaveLength(ROWS.length);
    expect(address(files, SHAWNEE_MISSION_EAST)).toBe(
      schoolPath('KS', 'Shawnee Mission East High', '201164001574'),
    );
  });
});

describe('a school page (src/pages/render.ts)', () => {
  it('has the name, district, city and state, the map link and its canonical address', () => {
    const files = build();
    const html = schoolOf(files, SHAWNEE_MISSION_EAST);
    const text = visible(html);
    const canonical = /<link rel="canonical" href="([^\s">]+)">/u.exec(html)?.[1] ?? '';
    expect(canonical).toMatch(
      /^https:\/\/snowlightmap\.com\/schools\/ks\/shawnee-mission-east-high-201164001574\/$/u,
    );
    expect(pageOf(files, canonical.slice(SITE.length))).toBe(html);
    expect(html).toContain('<h1>Shawnee Mission East High</h1>');
    // Its kind and grades, name, place and county, as the app's sheet has them; its district above
    // it and among its facts, linked both times.
    expect(text).toContain(
      'Public school · 9–12 Shawnee Mission East High Prairie Village, KS · Johnson County',
    );
    const district = /<a href=(\/districts\/ks\/[^>]+)>Shawnee Mission Public Schools<\/a>/u;
    const [head = '', facts = ''] = html.split('<h2>About the school</h2>');
    expect(district.exec(head)?.[1]).toMatch(/-2011640\/$/u);
    expect(district.exec(facts)?.[1]).toBe(district.exec(head)?.[1]);
    expect(text).toContain('District Shawnee Mission Public Schools');
    expect(html).toContain('href="/?school=201164001574"');
    expect(text).toContain('Open Shawnee Mission East High on the live map');
    expect(text).toContain('7500 Mission Rd Prairie Village, KS 66208');
    expect(text).toContain('Grades 9–12');
    expect(text).toContain('Students 1,737');
    // Its neighbor, linked to its page.
    expect(html).toContain(
      `<a href=${address(files, BELINDER)}>Belinder Elementary</a> · <i>Prairie Village, KS</i> · <b>0.9\u00a0mi</b>`,
    );
  });

  it('dates every status and chance, each with its Updated time in a time element', () => {
    const files = build();
    const east = visible(schoolOf(files, SHAWNEE_MISSION_EAST));
    expect(east).toContain('Closed Tue, Dec 1 · Winter storm · Posted Tue, Dec 1, 5:10 AM CST');
    expect(schoolOf(files, SHAWNEE_MISSION_EAST)).toContain(
      'Updated <time datetime=2026-12-01T11:50:00Z>Tue, Dec 1, 5:50\u00a0AM CST</time>',
    );
    // Its Tuesday is decided: the chance is Wednesday's.
    expect(east).toContain('Chance of no school on Wed, Dec 2: 30% · Delayed start: 10%');
    expect(schoolOf(files, SHAWNEE_MISSION_EAST)).toContain(
      'Updated <time datetime=2026-12-01T11:30:00Z>Tue, Dec 1, 5:30\u00a0AM CST</time>',
    );
    const north = visible(schoolOf(files, NORTH));
    expect(north).toContain('No closing, delay or remote day posted for Tue, Dec 1.');
    expect(north).toContain(
      'Delayed start Wed, Dec 2 · 2-hour delay · Posted Tue, Dec 1, 5:45 AM CST',
    );
    const belinder = visible(schoolOf(files, BELINDER));
    expect(belinder).toContain('No closing, delay or remote day posted for Tue, Dec 1.');
    expect(belinder).toContain('Chance of no school on Tue, Dec 1: 62% · Delayed start: 20%');
    // A day with no storm in the forecast: no chance line, and when the next one comes.
    const star = visible(schoolOf(files, BORDER_STAR));
    expect(star).toContain('The next chance shows up here the day before school.');
    expect(star).not.toContain('is on the live map');
    expect(star).not.toContain('Chance of no school');
    for (const [file, html] of HTML(files)) {
      expect(visible(html), file).not.toMatch(/\b(?:today|tomorrow)\b/iu);
    }
  });

  it('names the day the map shows the school, before and after 3:30 PM on its clock', () => {
    const late = (at: string): string =>
      visible(
        schoolOf(
          build({
            closings: closings(at, { '2026-12-01': [{ school: NORTH, status: 0 }] }),
            builtAt: new Date(at),
          }),
          BELINDER,
        ),
      );
    expect(late('2026-12-01T21:29:00Z')).toContain('posted for Tue, Dec 1.');
    expect(late('2026-12-01T21:31:00Z')).toContain('posted for Wed, Dec 2.');
  });

  it('says the status is on the live map when it cannot be told', () => {
    const missing = (overrides: Partial<RawInputs>): string =>
      visible(schoolOf(build(overrides), BELINDER));
    const cases: Partial<RawInputs>[] = [
      // No live files.
      { closings: null, predictions: null },
      // A closings file for another directory.
      { closings: closings('2026-12-01T11:50:00Z', {}, { ...STAMP, generated_on: '2026-11-29' }) },
      // No time zone for the school: no predictions file.
      { predictions: null },
      // A closings file more than 90 minutes older than the build.
      { builtAt: new Date('2026-12-01T13:21:00Z') },
    ];
    for (const overrides of cases) {
      const text = missing(overrides);
      expect(text).toContain('The latest status is on the live map.');
      expect(text).not.toContain('posted for');
    }
    // The chance likewise, for no file and a stale one.
    expect(missing({ predictions: null })).toContain(
      'The chance of a snow day is on the live map.',
    );
    expect(missing({ builtAt: new Date('2026-12-01T13:01:00Z') })).toContain(
      'The chance of a snow day is on the live map.',
    );
  });

  it('sends a person with a script to the map with the school open, and a district’s to its own panel', () => {
    const files = build();
    const sendsTo = (html: string): string | null =>
      /location\.replace\("([^"]*)"\)/u.exec(html)?.[1] ?? null;
    expect(sendsTo(schoolOf(files, SHAWNEE_MISSION_EAST))).toBe('/?school=201164001574');
    // A district's page: the map's district panel, never a ZIP code's area in its place.
    for (const id of ['2011640', '2916400']) {
      const html = districtOf(files, id);
      expect(sendsTo(html), id).toBe(`/?district=${id}`);
      expect(html, id).toContain(`href="/?district=${id}"`);
      expect(html, id).not.toMatch(/\?zip=/u);
    }
    // Every other page, a state's, a county's or a town's too, keeps its visitor.
    for (const [file, html] of files) {
      const sent = /^(?:schools\/[a-z]{2}\/(?!private\/)|districts\/)[^/]+\/.*index\.html$/u.test(
        file,
      );
      if (file !== NOT_FOUND) expect(/location\.replace|userAgent/u.test(html), file).toBe(sent);
    }
  });
});

/** A why the predictions file gives for a day (pipeline/snowlight/schemas/predictions.py). */
const CALM = { base: { kind: 'pooled', points: 1, scope: 'region' } };
const WARNING = {
  base: { kind: 'class', points: 30, alert: 'winter_storm_warning', standing: 'more', usual: 40 },
  reasons: [],
};
/** A storm-class day whose part that moved it is one the headline does not weigh: the sun. */
const SUN = {
  base: { kind: 'class', points: 32, weather: 'advisory', standing: 'more', usual: 40 },
  reasons: [{ kind: 'sun', points: -2 }],
};

/** Belinder's page on Tue, Dec 1, with its district's chance `chance` and the why `why`. */
function withWhy(why: unknown, chance: number): string {
  return schoolOf(
    build({
      closings: closings('2026-12-01T11:50:00Z', {}),
      predictions: predictions(
        '2026-12-01T11:30:00Z',
        ['2026-12-01', '2026-12-02'],
        [chance, 0, chance, 0],
        [why, why],
      ),
    }),
    BELINDER,
  );
}

/** The one plain reason the school panel's chance section shows for Shawnee Mission then. */
function panelReason(why: unknown, chance: number): string | null {
  const file = parsePredictions(
    predictions(
      '2026-12-01T11:30:00Z',
      ['2026-12-01', '2026-12-02'],
      [chance, 0, chance, 0],
      [why, why],
    ),
  );
  const now = new Date('2026-12-01T11:30:00Z');
  const outlook = schoolOutlook({
    district: 0,
    directory: STAMP,
    shipped: true,
    predictions: file,
    now,
  });
  const view = chanceView({
    outlook,
    decided: { today: false, tomorrow: false },
    status: [],
    district: 'Shawnee Mission',
    state: 'KS',
    closings: null,
    names: null,
    now,
    timeZone: 'America/Chicago',
  });
  return (view?.bare ?? view)?.why?.headline ?? null;
}

describe('the e2e build’s live files (fixtures liveFiles, e2e/school-pages.spec.ts)', () => {
  // A build at any time of day gives the page the e2e checks: noon, and the minutes either side
  // of Kansas City's midnight (6:00Z in winter, 5:00Z in summer), on a winter night, on the CI
  // run of Dec 13 that read East's chance as the live map's, and on the nights of the clock
  // changes.
  for (const now of [
    '2026-12-15T18:00:00Z',
    '2026-12-15T05:55:00Z',
    '2026-12-15T05:59:59Z',
    '2026-12-15T06:00:00Z',
    '2026-12-15T06:03:00Z',
    '2026-12-15T06:05:00Z',
    '2026-12-15T06:09:59Z',
    '2026-12-15T06:10:00Z',
    '2026-12-15T06:15:00Z',
    '2026-12-13T06:01:00Z',
    '2026-07-14T05:05:00Z',
    '2026-03-08T06:05:00Z',
    '2026-11-01T05:05:00Z',
  ]) {
    it(`a build at ${now}: East closed on its day, and the next day's chance with its reason`, () => {
      const live = liveFiles(Date.parse(now));
      const [today, next] = live.days;
      const files = build({
        closings: live.closings,
        predictions: live.predictions,
        builtAt: new Date(now),
      });
      const html = schoolOf(files, SHAWNEE_MISSION_EAST);
      const east = visible(html);
      expect(east).toContain(`Closed ${format.day(today)} · Winter storm`);
      expect(east).toContain(
        `Chance of no school on ${format.day(next)}: 30% · Delayed start: 10%`,
      );
      expect(html).toContain(`<p class=w>${chanceFormat.plain.headline.calm(30)}<p>Updated `);
      // The status's and the chance's Updated time, the files' own, on Kansas City's clock: CST
      // or CDT as that instant has it, as the e2e reads them.
      const updated = `Updated ${kansasMoment(live.at)}`;
      expect(updatedLines(html)).toEqual([updated, updated]);
      expect(east).not.toContain('The chance of a snow day is on the live map.');
      // A district with no storm in the forecast: when its next chance comes, as the e2e says.
      const waits: Readonly<Record<string, string>> = {
        // The file's own Saturday night, before a Monday school day; and the summer.
        '2026-12-13T06:01:00Z': 'The chance for Mon, Dec 14 shows up here on Sun, Dec 13.',
        '2026-07-14T05:05:00Z':
          'Most schools are out for the summer. Chances of no school are back Sun, Aug 16.',
      };
      expect(visible(schoolOf(files, BORDER_STAR))).toContain(
        waits[now] ?? 'The next chance shows up here the day before school.',
      );
    });
  }
});

describe('what a chance is for, and why (the AI reader’s three gaps, Nov 30)', () => {
  it('says what every school’s forecast is for, from the directory facts the page shows', () => {
    const files = build();
    expect(visible(schoolOf(files, SHAWNEE_MISSION_EAST))).toContain(
      'This forecast is for Shawnee Mission East High as the federal school directory lists it: one entry, grades 9–12, at 7500 Mission Rd, Prairie Village, KS 66208.',
    );
    // With no chance to show, there is no forecast to speak of.
    expect(visible(schoolOf(files, BORDER_STAR))).not.toContain('This forecast');
    // One rule for every school: its own name, grades and address, never anything else.
    for (const row of ROWS.keys()) {
      if (row === BORDER_STAR) continue;
      const html = schoolOf(files, row);
      const name = /<h1>([^<]+)<\/h1>/u.exec(html)?.[1] ?? '';
      const found =
        /<\/div><p>This forecast is for (.+?) as the federal school directory lists it: one entry(?:, grades? ([^,]+))?(?:, at ([^<]+))?\.<\/section>/u.exec(
          html,
        );
      expect(found?.[1], name).toBe(name);
      expect(visible(html)).toContain(`Grades ${found?.[2] ?? ''}`);
      // The address as About the school shows it: the street, then the town on its own line.
      expect(found?.[3], name).toBeDefined();
      expect(visible(html)).toContain(`Address ${(found?.[3] ?? '').replace(', ', ' ')}`);
    }
    expect(pagesFormat.forecastFor('Lincoln Elementary', null, null)).toBe(
      'This forecast is for Lincoln Elementary as the federal school directory lists it: one entry.',
    );
    expect(pagesFormat.forecastFor('Lincoln Elementary', 'K', 'Springfield, IL')).toBe(
      'This forecast is for Lincoln Elementary as the federal school directory lists it: one entry, grade K, at Springfield, IL.',
    );
  });

  it('gives a chance the one plain reason the panel shows under it, and none where the file gives none', () => {
    // The fixture's files give no why: no reason line on any page, none made up.
    for (const [file, html] of HTML(build())) expect(html, file).not.toContain('class=w');
    const calm = withWhy(CALM, 0.01);
    expect(visible(calm)).toContain(
      'Chance of no school on Tue, Dec 1: 1% · Delayed start: <1% No winter warning or advisory is out, so the chance is low. Floods, thunderstorms, wind and fog do not change it. Updated',
    );
    expect(panelReason(CALM, 0.01)).toBe(chanceFormat.plain.headline.calm(1));
    const warning = withWhy(WARNING, 0.3);
    expect(panelReason(WARNING, 0.3)).toBe(
      'A winter storm warning is out for Tuesday. That sets this chance.',
    );
    expect(warning).toContain(
      '<p class=w>A winter storm warning is out for Tuesday. That sets this chance.<p>Updated ',
    );
    // The panel's reason points at the build-up's rows below it, which a page does not show.
    expect(panelReason(SUN, 0.3)).toBe(chanceFormat.plain.headline.parts('advisory', 'Tuesday'));
    expect(withWhy(SUN, 0.3)).not.toContain('class=w');
    // The alert is over: both say it was out, and the line that points below is left out as before.
    const over = { ...WARNING, alert_over: true };
    const was =
      'A winter storm warning was out for Tuesday. It is over now, but it still sets this chance.';
    expect(panelReason(over, 0.3)).toBe(was);
    expect(withWhy(over, 0.3)).toContain(`<p class=w>${was}<p>Updated `);
    expect(panelReason({ ...SUN, alert_over: true }, 0.3)).toBe(
      chanceFormat.plain.headline.parts('advisory', 'Tuesday', true),
    );
    expect(withWhy({ ...SUN, alert_over: true }, 0.3)).not.toContain('class=w');
    // A winter alert starts that day, too late to count for it (10 AM in Kansas City): both say so,
    // the page under the line that names its day.
    const late = {
      ...CALM,
      alert_out: true,
      alert_from: { alert: 'winter_storm_warning', at: '2026-12-01T16:00:00Z' },
    };
    const starts =
      'A winter storm warning starts at 10\u00a0AM. Most schools decide before then, so it does not raise this chance.';
    expect(panelReason(late, 0.01)).toBe(starts);
    expect(withWhy(late, 0.01)).toContain(`<p class=w>${starts}<p>Updated `);
    expect(visible(withWhy(late, 0.01))).toContain(
      'Chance of no school on Tue, Dec 1: 1% · Delayed start: <1% A winter storm warning starts',
    );
    expect(visible(withWhy(late, 0.01))).not.toMatch(/\b(?:today|tomorrow)\b/iu);
    // A why whose parts do not add up to the chance: the panel shows none, nor does the page.
    expect(panelReason(CALM, 0.3)).toBeNull();
    expect(withWhy(CALM, 0.3)).not.toContain('class=w');
    // The reason is the chance's, and no page says today or tomorrow in it.
    expect(visible(calm)).not.toMatch(/\b(?:today|tomorrow)\b/iu);
  });

  it('reads the standing file as the panel does, and names a private school as the panel does', () => {
    const stamp = '0123456789ab';
    const file = {
      schema_version: 1,
      stamp,
      directory: STAMP,
      winter: [null, null],
      flags: [0, 0],
      usual: { advisory: [0, 0], warning: [0, 0] },
      levels: {},
      ref: {},
      record: {},
    };
    for (const value of [file, { ...file, stamp: 'ba9876543210' }, { ...file, flags: [0] }, null]) {
      expect(standingFor(value, stamp)).toEqual(standingOf(value, stamp));
    }
    expect(standingFor(file, stamp)).not.toBeNull();
    expect(standingFor(file, 'not a stamp')).toBeNull();
    expect(standingStamp({ standing: stamp })).toBe(stamp);
    expect(standingStamp({ standing: '../x' })).toBeNull();
    for (const name of [
      'The Example Academy - North Campus',
      'Lincoln Elementary',
      'The Example School',
    ]) {
      const shown = name.split(' - ')[0] ?? name;
      expect(ownName(name)).toBe(ownSchool(shown));
    }
  });

  it('lists every school once by state and the first two letters of its name, linked from llms.txt', () => {
    const files = build();
    const lists = [...files.entries()].filter(([file]) => file.includes('/names/'));
    const lines = lists.flatMap(([, text]) => text.split('\n').slice(1, -1));
    expect(lines).toHaveLength(ROWS.length);
    expect(files.get(namesPath('KS', 'sh').slice(1))).toBe(
      [
        'Schools in Kansas whose names start with SH. Each line: name | city | grades | Public or Private | page',
        `Shawnee Mission East High | Prairie Village | 9–12 | Public | ${SITE}${address(files, SHAWNEE_MISSION_EAST)}`,
        `Shawnee Mission North High | Overland Park | 9–12 | Public | ${SITE}${address(files, NORTH)}`,
        '',
      ].join('\n'),
    );
    for (const [file] of lists)
      expect(file).toMatch(/^schools\/[a-z]{2}\/names\/[a-z0-9]{1,2}\.txt$/u);
    // For tools, not people: in no sitemap.
    for (const [file, text] of files) {
      if (file.startsWith('sitemap')) expect(text).not.toContain('/names/');
    }
    const llms = files.get('llms.txt') ?? '';
    expect(llms).toContain(`${SITE}/schools/<state>/names/<first two letters of the name>.txt`);
    expect(llms).toContain('/schools/ca/names/ho.txt');
    expect(nameKey('Hollywood Senior High')).toBe('ho');
    expect(nameKey('A&M Consolidated')).toBe('am');
    expect(nameKey('École Élémentaire')).toBe('ec');
    expect(nameKey('4 Rivers')).toBe('4r');
    expect(nameKey('!!!')).toBe('0');
  });

  it('lists a name that starts with "The" both with it and without it', () => {
    const school = {
      name: 'The Lakeview School',
      city: 'Springfield',
      grades: { low: 'PK', high: '12' },
      kind: 'public',
      state: 'NY',
      stateName: 'New York',
      path: '/schools/ny/the-lakeview-school-300000000000/',
    };
    const written = new Map<string, string>();
    nameLists([school] as unknown as Parameters<typeof nameLists>[0], (file, text) =>
      written.set(file, text),
    );
    expect([...written.keys()].sort()).toEqual([
      'schools/ny/names/la.txt',
      'schools/ny/names/th.txt',
    ]);
    for (const text of written.values()) expect(text).toContain('The Lakeview School | ');
  });

  it('splits a long list by the next letter or digit, so no list is over its size', () => {
    // 600 made-up schools whose names start alike, as a city's numbered schools do.
    const many = Array.from({ length: 600 }, (_, i) => ({
      name: `PS ${String(i)} Lincoln Avenue Elementary`,
      city: 'Springfield',
      grades: { low: 'PK', high: '05' },
      kind: 'public',
      state: 'NY',
      stateName: 'New York',
      path: `/schools/ny/ps-${String(i)}-${String(100000000000 + i)}/`,
    }));
    many.push({ ...many[0], name: 'P.S.', path: '/schools/ny/p-s-200000000000/' } as never);
    const written = new Map<string, string>();
    const found = nameLists(many as unknown as Parameters<typeof nameLists>[0], (file, text) =>
      written.set(file, text),
    );
    expect(found.files).toBe(written.size);
    expect(found.most).toBeLessThanOrEqual(NAME_LIST_BYTES);
    const top = written.get('schools/ny/names/ps.txt') ?? '';
    expect(top.split('\n')[0]).toBe(
      'Schools in New York whose names start with PS, by their next letter or digit. Each line: a list and its address, or name | city | grades | Public or Private | page',
    );
    // The name that ends at "ps" stays here; the rest are in the longer lists it names.
    expect(top).toContain('P.S. | Springfield | PK–5 | Public | ');
    expect(top).toContain(`PS1: ${SITE}/schools/ny/names/ps1.txt\n`);
    for (const [file, text] of written) {
      expect(new TextEncoder().encode(text).length, file).toBeLessThanOrEqual(NAME_LIST_BYTES);
      for (const [, list] of text.matchAll(/^[A-Z0-9]+: https:\/\/snowlightmap\.com\/(.+)$/gmu)) {
        expect(written.has(list ?? ''), list).toBe(true);
      }
    }
    const lines = [...written.values()].flatMap((text) =>
      text.split('\n').filter((line) => line.includes(' | Public | ')),
    );
    expect(lines).toHaveLength(many.length);
    expect(new Set(lines).size).toBe(many.length);
  });
});

/** The standing file's stamp the predictions file names (made up). */
const STANDING = '5a17e2c04b9d';
const LEVEL = { prior: 45, fit: 45, now: 45, storms: 0, q: 0.1, alpha: 0, tau: 1 };
const NO_ROWS = { advisory: [], warning: [], cold: [] };
const NO_SUMS = { advisory: [0, 0, 0], warning: [0, 0, 0], cold: [0, 0, 0] };

/**
 * A standing file for the fixture's directory in the shape the pipeline writes it (data/standing.ts):
 * Shawnee Mission's school days a winter with each kind of alert, its usual snow on them and its
 * past days, every number made up; nothing of Kansas City 33.
 */
function standingFile(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema_version: 1,
    generated_at: '2026-11-30T20:00:00Z',
    directory: STAMP,
    stamp: STANDING,
    ref: { advisory: 4, warning: 1.4, cold: 0.3 },
    nodes: 20,
    winters: [2015, 2024],
    climate_winters: [2018, 2025],
    record_winters: [2015, 2025],
    climate_window: 'whole',
    levels: { advisory: LEVEL, warning: LEVEL, cold: LEVEL },
    region_delta: NO_ROWS,
    winter: [[5.7, 3.1, 0], null],
    flags: [0, 0],
    usual: { advisory: [210, null], warning: [460, null] },
    alone: { advisory: [null, null], warning: [120, null] },
    own: { advisory: [0, 0], warning: [0, 0] },
    region: NO_ROWS,
    held: NO_ROWS,
    // Its storm warning days from the closing lists alone; its advisory days, complete.
    record: { advisory: [], warning: [[0, 3, 1, 5]], cold: [] },
    record_sum: { advisory: [0, 0, 0], warning: [3, 1, 5], cold: [0, 0, 0] },
    record_full: { advisory: [[0, 7, 1, 0, 9, 200, 5]], warning: [], cold: [] },
    private: { rows: [], of: [], record: NO_ROWS, record_sum: NO_SUMS, held: NO_ROWS },
    ...overrides,
  };
}

/** The predictions file at 5:30 AM on Tue, Dec 1, naming the standing file `stamp`. */
function naming(
  stamp: string | null,
  options: { why?: unknown; chance?: number; directory?: unknown } = {},
): unknown {
  const { why = null, chance = 0.3, directory = STAMP } = options;
  const file = predictions(
    '2026-12-01T11:30:00Z',
    ['2026-12-01', '2026-12-02'],
    [chance, 0, chance, 0],
    [why, why],
  ) as Record<string, unknown>;
  return { ...file, directory, standing: stamp };
}

/** The why the school panel shows for Shawnee Mission on Tue, Dec 1, the standing file read. */
function panelWhy(why: unknown, chance: number): WhyView | null {
  const now = new Date('2026-12-01T11:30:00Z');
  const outlook = schoolOutlook({
    district: 0,
    directory: STAMP,
    shipped: true,
    predictions: parsePredictions(naming(STANDING, { why, chance })),
    now,
  });
  const file = standingOf(standingFile(), STANDING);
  const view = chanceView({
    outlook,
    decided: { today: false, tomorrow: false },
    status: [],
    district: 'Shawnee Mission',
    state: 'KS',
    closings: null,
    names: null,
    now,
    timeZone: 'America/Chicago',
    steps: file === null ? null : { file, unit: { kind: 'district', index: 0 }, forecastCheck: [] },
  });
  return (view?.bare ?? view)?.why ?? null;
}

/** A page's past winters section, or null where it has none. */
function pastOf(html: string): string | null {
  return /<div><h2>Past winters<\/h2>.*?<\/div>/u.exec(html)?.[0] ?? null;
}

/** The page of the district whose NCES id is `id`. */
function districtOf(files: Map<string, string>, id: string): string {
  const found = [...files.entries()].find(
    ([file]) => file.startsWith('districts/') && file.endsWith(`-${id}/index.html`),
  );
  if (found === undefined) throw new Error(`no page for district ${id}`);
  return found[1];
}

describe('a page’s past winters (src/pages/history.ts)', () => {
  const withStanding = (overrides: Partial<RawInputs> = {}): Map<string, string> =>
    build({ predictions: naming(STANDING), standing: standingFile(), ...overrides });

  it('says what the standing file gives of the district, in the school panel’s words', () => {
    const files = withStanding();
    const district = pastOf(districtOf(files, '2011640'));
    expect(district).not.toBeNull();
    // Every school of the district says what its district's page says.
    for (const school of [BELINDER, NORTH, SHAWNEE_MISSION_EAST]) {
      expect(pastOf(schoolOf(files, school)), String(school)).toBe(district);
    }
    const { build: words, row } = chanceFormat.plain;
    expect(district).toBe(
      [
        '<div><h2>Past winters</h2>',
        '<h3>Winter advisories come more often here</h3>',
        '<p>About 6 a winter. It is 4 in a typical district.',
        '<p>About 2.1 inches of snow is usual here on winter advisory days.',
        '<h3>Shawnee Mission’s past winter advisory days</h3>',
        '<p class=k><b class=c>Closed 6</b> · <b class=r>Remote 1</b> · <b>School 2</b>',
        '<p><b>No school on 7 of 9.</b> It tends to close easily. Districts near it had no school on about 2 of those 9 days.',
        '<h3>Storm warnings are common here</h3>',
        '<p>About 3 a winter. That is 2 times a typical district.',
        '<p>About 1.2 to 4.6 inches of snow is usual here on storm warning days.',
        '<h3>Shawnee Mission’s past storm warning days</h3>',
        '<p>Closed on 3 of 5 in past closing lists. Those lists show mostly days off.',
        '<h3>Cold warnings are rare here</h3>',
        '<p>Almost none a winter. It is 0.3 in a typical district.',
        '</div>',
      ].join(''),
    );
    // The panel's own words for them: its place row and habit box on a storm warning day and on
    // an advisory day, and its usual snow, from the same file.
    for (const why of [WARNING, SUN]) {
      const panel = panelWhy(why, 0.3);
      const place = panel?.rows.find((one) => one.key === 'place');
      expect(place).toBeDefined();
      expect(district).toContain(`<h3>${place?.title ?? ''}</h3><p>${place?.text ?? ''}<p>`);
      const habit = panel?.habit;
      expect(district).toContain(`<h3>${habit?.title ?? ''}</h3>`);
      for (const text of [habit?.lead, habit?.text, ...(habit?.key ?? []).map((k) => k.label)]) {
        if (text !== null && text !== undefined) expect(district).toContain(text);
      }
      // The box's ending names a day's chance, which this section never does.
      expect(habit?.end).toMatch(/%/u);
      expect(district).not.toContain(habit?.end ?? '');
    }
    // The panel says these under its own line on the day's snow and warning; here they say both
    // themselves, as no day is named above them.
    for (const [said, days] of [
      [row.usual(2.1, null), 'winter advisory days'],
      [row.usual(4.6, 1.2), 'storm warning days'],
    ] as const) {
      expect(said).toContain('on days like this');
      const here = said.replace('inches is', 'inches of snow is').replace('days like this', days);
      expect(district).toContain(`<p>${here}<h3>`);
    }
    expect(district).toContain(`<p>${words.placeCount(0, 0.3)}</div>`);
    // Nothing of a day: no chance, no forecast, no today or tomorrow.
    expect(visible(district ?? '')).not.toMatch(/%|forecast|\b(?:today|tomorrow)\b/iu);
    // Kansas City 33, of which the file says nothing: no section, on its page or its school's.
    expect(pastOf(districtOf(files, '2916400'))).toBeNull();
    expect(pastOf(schoolOf(files, BORDER_STAR))).toBeNull();
    // Under the chance and its map link, before the school's facts.
    const east = schoolOf(files, SHAWNEE_MISSION_EAST);
    const at = east.indexOf('<h2>Past winters</h2>');
    expect(east.indexOf('Open Shawnee Mission East High on the live map')).toBeLessThan(at);
    expect(east.indexOf('<h2>About the school</h2>')).toBeGreaterThan(at);
    // Every page stays well under the page budget (e2e/shell.spec.ts PAGE_GZIP_BUDGET).
    for (const [file, html] of HTML(files)) {
      expect(gzipSync(html).length, file).toBeLessThanOrEqual(16_000);
    }
  });

  it('says whose snow days it counts where the district has charter or online schools', () => {
    const SAID = '<p>This leaves out the district’s charter and online schools.<';
    const files = withStanding({ standing: standingFile({ flags: [2, 0] }) });
    // True on the page of a school it leaves out, too: it names the district's, not "its" own.
    for (const html of [districtOf(files, '2011640'), schoolOf(files, SHAWNEE_MISSION_EAST)]) {
      expect(html).toContain(SAID);
    }
    expect(districtOf(withStanding(), '2011640')).not.toContain(SAID);
  });

  it('leaves it out without the standing file, and with one for another stamp or directory', () => {
    const other = { ...STAMP, generated_on: '2026-11-29' };
    const cases: Partial<RawInputs>[] = [
      // No standing file read.
      { standing: null },
      // No predictions file to name it.
      { predictions: null },
      // A predictions file that names none, or another stamp than the file's.
      { predictions: naming(null) },
      { standing: standingFile({ stamp: 'ffffffffffff' }) },
      // A standing file for another directory than the predictions file's.
      { standing: standingFile({ directory: other }) },
      // Both for another directory than the pages'.
      {
        predictions: naming(STANDING, { directory: other }),
        standing: standingFile({ directory: other }),
      },
    ];
    for (const overrides of cases) {
      const files = withStanding(overrides);
      for (const [file, html] of HTML(files)) {
        expect(html, `${file} ${JSON.stringify(Object.keys(overrides))}`).not.toContain(
          'Past winters',
        );
      }
    }
    // The fixture's own files, with no standing file: none on any page.
    for (const [file, html] of HTML(build())) expect(html, file).not.toContain('Past winters');
  });

  it('gives a private school its own past winters, by its place in the predictions file', () => {
    // Border Star Montessori read as a private school the predictions file lists first, with
    // its own made-up row of the standing file.
    const predictionsFile = parsePredictions({
      ...(naming(STANDING) as Record<string, unknown>),
      zones: ['America/Chicago'],
      outlooks: [{ state: 'no_threat' }],
      schools: [{ school: BORDER_STAR, zone: 0, days: [0, 0] }],
    });
    const file = standingFile({
      private: {
        rows: [[[2.2, 0.5, 0], 0, 0]],
        of: [0],
        record: { advisory: [], warning: [[0, 1, 0, 2]], cold: [] },
        record_sum: NO_SUMS,
        held: NO_ROWS,
      },
    });
    const context = liveContext(
      {
        closings: null,
        predictions: predictionsFile,
        standing: standingFor(file, STANDING),
        builtAt: new Date(MORNING),
      },
      STAMP,
    );
    const { build: words, row } = chanceFormat.plain;
    const county = (days: number, ref: number): string =>
      `${row.placeCountyPrivate} ${words.placeCount(days, ref)}`;
    expect(pastWinters(context, BORDER_STAR, -1, 'Border Star Montessori')).toEqual([
      {
        title: 'Winter advisories come less often here',
        key: [],
        lead: null,
        lines: [county(2.2, 4)],
      },
      { title: 'Storm warnings are rare here', key: [], lead: null, lines: [county(0.5, 1.4)] },
      {
        title: 'Border Star Montessori’s past storm warning days',
        key: [],
        lead: null,
        lines: [words.recordLists(1, 2)],
      },
      { title: 'Cold warnings are rare here', key: [], lead: null, lines: [county(0, 0.3)] },
    ]);
    expect(county(0.5, 1.4)).toBe(
      'For a private school, we use the districts in its county. About 0.5 a winter. That is under half a typical district.',
    );
    // A school the predictions file does not list has no row of its own.
    expect(pastWinters(context, NORTH, -1, 'Shawnee Mission North High')).toBeNull();
  });
});

/** HTML text as read: its entities written out. */
function unescaped(text: string): string {
  return text
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&amp;/gu, '&');
}

/**
 * What a school page's section headed `heading` says, as an id file gives it: its lines joined
 * by "; " and its Updated time (the time element's own text), or its words pointing to the map.
 */
function sectionSays(html: string, heading: string): string {
  const section = new RegExp(
    `<section(?: class=s)?><h2>${heading}</h2><div>(.*?)</div>.*?</section>`,
    'u',
  ).exec(html)?.[1];
  if (section === undefined) throw new Error(`no section ${heading}`);
  // Its lines, each a <p> of a class; the Updated line and the school year's have none.
  const paragraphs = section
    .split('<p')
    .slice(1)
    .map((text) => /^( class=\w)?>(.*)$/u.exec(text));
  const lines = paragraphs
    .filter((found) => found?.[1] !== undefined && found[1] !== ' class=w')
    .map((found) => unescaped((found?.[2] ?? '').replace(INLINE, '')));
  const at = /<p>Updated <time datetime=[^\s">]+>([^<]*)<\/time>/u.exec(section);
  if (at === null) {
    expect(section).toBe(`<p class=q>${lines.join('')}`);
    return lines.join('');
  }
  return `${lines.join('; ')} · Updated ${unescaped(at[1] ?? '')}`;
}

/** The id files a build wrote, by their key. */
function idFiles(files: Map<string, string>): Map<string, string> {
  const found = new Map<string, string>();
  for (const [file, text] of files) {
    const key = /^schools\/ids\/([^/]+)\.txt$/u.exec(file)?.[1];
    if (key !== undefined) found.set(key, text);
  }
  return found;
}

/** Where the 404 page's script goes at `pathname`, with the files `files`, and what it asked. */
async function notFoundGoes(
  files: Map<string, string>,
  pathname: string,
): Promise<{ went: string | null; asked: string[] }> {
  let went: string | null = null;
  const asked: string[] = [];
  const location = {
    pathname,
    href: `${SITE}${pathname}`,
    replace: (to: string) => {
      went = to;
    },
  };
  const fetcher = (url: string): Promise<unknown> => {
    asked.push(url);
    const text = files.get(url.slice(1));
    return Promise.resolve({ ok: text !== undefined, text: () => Promise.resolve(text ?? '') });
  };
  runInNewContext(NOT_FOUND_SCRIPT, { location, fetch: fetcher, URL });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { went, asked };
}

describe('finding a school by its NCES id (src/pages/site-files.ts idLists)', () => {
  it('keys a public school by its district, any other id by its first 5 characters', () => {
    expect(idKey('062271003088')).toBe('0622710');
    expect(idKey('201164001574')).toBe('2011640');
    // A made-up id of a private school's shape (8 characters).
    expect(idKey('A0000000')).toBe('A0000');
    expect(idsPath('0622710')).toBe('/schools/ids/0622710.txt');
  });

  it('lists every school in exactly one file, the one its id’s key names', () => {
    const files = build();
    const found = idFiles(files);
    expect([...found.keys()].sort()).toEqual(['2011640', '2916400']);
    const seen: string[] = [];
    for (const [key, text] of found) {
      expect(text.endsWith('\n')).toBe(true);
      const [header, ...lines] = text.slice(0, -1).split('\n');
      expect(header).toBe(lookupFormat.idsHeader(key));
      expect(header).toBe(
        `Schools whose NCES ids start with ${key}. Each line: NCES id | name | city, state | latest status · Updated time | snow day chance · Updated time | page`,
      );
      for (const line of lines) {
        const id = line.split(' | ')[0] ?? '';
        expect(idKey(id), id).toBe(key);
        seen.push(id);
      }
      // In the order of their ids.
      const ids = lines.map((line) => line.split(' | ')[0] ?? '');
      expect(ids).toEqual([...ids].sort());
    }
    expect(seen.sort()).toEqual(ROWS.map((row) => row[0]).sort());
    // For tools, not people: in no sitemap.
    for (const [file, text] of files) {
      if (file.startsWith('sitemap')) expect(text, file).not.toContain('/ids/');
    }
  });

  it('says each school’s status and chance as its page does, each with its Updated time', () => {
    const cases: Partial<RawInputs>[] = [
      {},
      // East closed on Tuesday and delayed on Wednesday: two status lines.
      {
        closings: closings('2026-12-01T11:50:00Z', {
          '2026-12-01': [{ school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 40 }],
          '2026-12-02': [{ school: SHAWNEE_MISSION_EAST, status: 1, shift: 120, ago: 5 }],
        }),
      },
      // No live files: the page's words pointing to the live map.
      { closings: null, predictions: null },
      // A closings file more than 90 minutes older than the build.
      { builtAt: new Date('2026-12-01T13:21:00Z') },
    ];
    for (const overrides of cases) {
      const files = build(overrides);
      const lines = [...idFiles(files).values()].flatMap((text) => text.split('\n').slice(1, -1));
      for (const row of ROWS.keys()) {
        const id = ROWS[row]?.[0] ?? '';
        const html = schoolOf(files, row);
        const line = lines.find((each) => each.startsWith(`${id} | `)) ?? '';
        const [lineId, name, place, status, chance, page, ...rest] = line.split(' | ');
        expect(rest).toEqual([]);
        expect(lineId).toBe(id);
        expect(name).toBe(unescaped(/<h1>([^<]+)<\/h1>/u.exec(html)?.[1] ?? ''));
        expect(visible(html)).toContain(`${name ?? ''} ${place ?? ''}`);
        expect(status, id).toBe(sectionSays(html, 'Latest status'));
        expect(chance, id).toBe(sectionSays(html, 'Snow day chance'));
        expect(page).toBe(`${SITE}${address(files, row)}`);
      }
    }
    // As the page says them, word for word: one status line, then two.
    const eastOf = (files: Map<string, string>): string | undefined =>
      [...idFiles(files).values()]
        .flatMap((text) => text.split('\n'))
        .find((each) => each.startsWith('201164001574 | '));
    const page = `${SITE}/schools/ks/shawnee-mission-east-high-201164001574/`;
    expect(eastOf(build())).toBe(
      `201164001574 | Shawnee Mission East High | Prairie Village, KS | Closed Tue, Dec 1 · Winter storm · Posted Tue, Dec 1, 5:10\u00a0AM CST · Updated Tue, Dec 1, 5:50\u00a0AM CST | Chance of no school on Wed, Dec 2: 30% · Delayed start: 10% · Updated Tue, Dec 1, 5:30\u00a0AM CST | ${page}`,
    );
    expect(eastOf(build(cases[1]))).toBe(
      `201164001574 | Shawnee Mission East High | Prairie Village, KS | Closed Tue, Dec 1 · Winter storm · Posted Tue, Dec 1, 5:10\u00a0AM CST; Delayed start Wed, Dec 2 · 2-hour delay · Posted Tue, Dec 1, 5:45\u00a0AM CST · Updated Tue, Dec 1, 5:50\u00a0AM CST | A status is already posted, so there is no chance to show. · Updated Tue, Dec 1, 5:30\u00a0AM CST | ${page}`,
    );
  });

  it('ends each school page with its build time, and tells AI tools to check it', () => {
    const files = build();
    const page =
      [...files.entries()].find(([file]) =>
        /^schools\/[a-z]{2}\/[^/]+-\w{8,12}\/index\.html$/u.test(file),
      )?.[1] ?? '';
    expect(page).toMatch(
      /<footer><p>Page built <time datetime=[^\s">]+Z>[^<]+ [A-Z]{2,5}<\/time><p>/u,
    );
    expect(files.get('llms.txt') ?? '').toContain('Each school page ends with "Page built"');
    expect(page).toContain(
      '<p>More than 15 minutes old? Load the page again. A tool can add ?t= and the time to its address.<p>',
    );
  });

  it('is linked from llms.txt, with the rule never to guess a page’s address', () => {
    const llms = build().get('llms.txt') ?? '';
    expect(llms).toContain(
      `fetch ${SITE}/schools/ids/<first 7 digits of the NCES school id>.txt (a private school's id is 8 characters, a letter and 7 digits, and its file is its first 5 characters, so a private school A1234567 is in /schools/ids/A1234.txt)`,
    );
    expect(llms).toContain('read its "Chance of no school" line');
    expect(llms).toContain('a name that starts with "The" is listed both with it and without it');
    expect(LLMS_NO_GUESS).toBe(
      "- Never guess a page's address; take it from the name lists or the id files.",
    );
    expect(llms).toContain(`${LLMS_TELL}\n${LLMS_NO_GUESS}\n`);
  });
});

describe('the 404 page (src/pages/site-files.ts notFoundPage)', () => {
  it('says how to find a school in its markup, for a reader that runs no script', () => {
    const html = build().get(NOT_FOUND) ?? '';
    const text = visible(html);
    expect(html).toContain('<title>Page not found | Snowlight</title>');
    expect(html).toContain('<meta name=robots content=noindex>');
    expect(text).toContain('Page not found');
    // What a person can do comes before what a tool can.
    const at = (words: string): number => text.indexOf(words);
    expect(at('Find your school on the live map')).toBeGreaterThan(0);
    expect(at('Schools by state')).toBeGreaterThan(at('Find your school on the live map'));
    expect(at('By name: ')).toBeGreaterThan(at('Schools by state'));
    expect(text).toContain(
      `By name: ${SITE}/schools/<state>/names/<first two letters of the name>.txt`,
    );
    expect(text).toContain(`By NCES id: ${SITE}/schools/ids/<first 7 digits of the id>.txt`);
    expect(html).toContain(`<a href="/schools/">${SITE}/schools/</a>`);
    expect(text).not.toMatch(
      /source:|\bcit(?:e|ation)|credit|attribution|licen[cs]e|courtesy of|\b(?:today|tomorrow)\b/iu,
    );
    // Small: one page, its script inline.
    expect(Buffer.byteLength(html)).toBeLessThan(3_000);
  });

  it('with a script, goes from a school’s guessed address to its page, by the id file', async () => {
    const files = build();
    const east = address(files, SHAWNEE_MISSION_EAST);
    for (const guess of [
      '/schools/ks/shawnee-mission-east-high-school-201164001574/',
      '/schools/ks/201164001574/',
      '/schools/mo/east-201164001574',
    ]) {
      const { went, asked } = await notFoundGoes(files, guess);
      expect(went, guess).toBe(east);
      expect(asked).toEqual(['/schools/ids/2011640.txt']);
    }
    // An id the file does not list, or a file that is not there: it stays.
    expect(await notFoundGoes(files, '/schools/ks/no-school-201164009999/')).toEqual({
      went: null,
      asked: ['/schools/ids/2011640.txt'],
    });
    // A made-up id of a private school's shape, asked for by its first 5 characters.
    expect(await notFoundGoes(files, '/schools/ks/no-school-a0000000/')).toEqual({
      went: null,
      asked: ['/schools/ids/A0000.txt'],
    });
    // Any other address asks for nothing.
    for (const other of [
      '/schools/ks/shawnee-mission-east-high/',
      '/districts/ks/shawnee-mission-2011640/',
      '/nothing-201164001574/',
      '/schools/ks/east-2011640015/',
    ]) {
      expect(await notFoundGoes(files, other), other).toEqual({ went: null, asked: [] });
    }
  });
});

describe('what no page says, and what llms.txt asks (the owner’s ruling of Nov 30)', () => {
  it('shows no credit, source, citation or license words on any page', () => {
    const files = build();
    for (const [file, html] of [...HTML(files), [NOT_FOUND, files.get(NOT_FOUND) ?? ''] as const]) {
      expect(visible(html), file).not.toMatch(
        /source:|\bcit(?:e|ation)|credit|attribution|licen[cs]e|courtesy of/iu,
      );
    }
  });

  it('asks an AI tool in llms.txt to give the Updated time and the page, and to credit the site', () => {
    const llms = build().get('llms.txt') ?? '';
    expect(llms).toContain(LLMS_TELL);
    expect(llms).toContain(`## Credit\n\n${LLMS_CREDIT}\n`);
    expect(LLMS_TELL).toMatch(/when the data was last updated.*date, time and time zone/u);
    expect(LLMS_TELL).toMatch(/link to that school's page.*open it to check the current status/u);
    expect(llms).toContain('5 public and private schools');
    expect(llms).toContain(`${SITE}/sitemap.xml`);
  });

  it('states every school page’s Updated time in the static HTML', () => {
    const files = build();
    // The closings file's time under the status, and the predictions file's under a chance, on
    // Kansas City's clock: Tue, Dec 1, in CST.
    const status = 'Updated Tue, Dec 1, 5:50 AM CST';
    const chance = 'Updated Tue, Dec 1, 5:30 AM CST';
    for (const [row, lines] of [
      [BELINDER, [status, chance]],
      [NORTH, [status, chance]],
      [SHAWNEE_MISSION_EAST, [status, chance]],
      [BORDER_STAR, [status, chance]],
    ] as const) {
      expect(updatedLines(schoolOf(files, row)), ROWS[row]?.[0]).toEqual(lines);
    }
  });
});

describe('the markup as written (src/pages/compact.ts)', () => {
  it('reads as the same page, tag for tag, and is smaller', () => {
    const read = (html: string): string =>
      new DOMParser().parseFromString(html, 'text/html').documentElement.outerHTML;
    for (const [file, html] of HTML(build())) {
      const written = compact(html);
      expect(read(written), file).toBe(read(html));
      expect(written.length, file).toBeLessThan(html.length);
    }
  });

  it('leaves text and scripts as they are', () => {
    const text =
      '<p class="kind">a class="b" &lt;/li&gt;</p><script>x = {"href":"/a/"}</script><p>c</p><div>d</div>';
    expect(compact(text)).toBe(
      '<p class=kind>a class="b" &lt;/li&gt;</p><script>x = {"href":"/a/"}</script><p>c</p><div>d</div>',
    );
    // A paragraph before a tag that does not end it keeps its end.
    expect(compact('<p>a</p><p>b</p><span>c</span>')).toBe('<p>a<p>b</p><span>c</span>');
    expect(compact('<a href="/?a=1" title="two words" rel="">x</a>')).toBe(
      '<a href="/?a=1" title="two words" rel="">x</a>',
    );
  });
});

describe('JSON-LD', () => {
  const ALLOWED = new Set([
    '@context',
    '@type',
    'url',
    'dateModified',
    'publisher',
    'name',
    'about',
    'address',
    'streetAddress',
    'addressLocality',
    'addressRegion',
    'postalCode',
    'addressCountry',
    'parentOrganization',
  ]);

  it('says only what the page shows, with no license or citation property', () => {
    const files = build();
    const sitemaps = [...files.entries()].filter(([file]) => file.startsWith('sitemaps/'));
    for (const [file, html] of HTML(files)) {
      const data = jsonLd(html);
      const strings: string[] = [];
      const walk = (value: unknown, key: string): void => {
        if (typeof value === 'string') {
          if (
            !key.startsWith('@') &&
            key !== 'url' &&
            key !== 'dateModified' &&
            key !== 'addressCountry'
          ) {
            strings.push(value);
          }
        } else if (typeof value === 'object' && value !== null) {
          for (const [inner, child] of Object.entries(value)) {
            expect(ALLOWED.has(inner), `${file} ${inner}`).toBe(true);
            walk(child, inner);
          }
        }
      };
      walk(data, '');
      expect(data.publisher).toEqual({
        '@type': 'Organization',
        name: 'Snowlight',
        url: `${SITE}/`,
      });
      for (const value of strings) expect(visible(html), `${file} ${value}`).toContain(value);
      const url = data.url as string;
      expect(html).toContain(`<link rel="canonical" href="${url}">`);
      // dateModified is the page's sitemap lastmod, or neither has one.
      const entry = sitemaps
        .map(([, xml]) =>
          new RegExp(`<loc>${url}</loc>(?:<lastmod>([^<]+)</lastmod>)?`, 'u').exec(xml),
        )
        .find((found) => found !== null);
      expect(entry, url).toBeDefined();
      expect(entry?.[1]).toBe(data.dateModified);
    }
    const school = jsonLd(schoolOf(files, SHAWNEE_MISSION_EAST));
    // Closed since 5:10 AM. Neither the 5:30 AM predictions file, which gives no other chance
    // before it, nor the 5:50 AM look at the closings changed what it says.
    expect(school.dateModified).toBe('2026-12-01T11:10:00Z');
    expect((school.about as Record<string, unknown>)['@type']).toBe('HighSchool');
  });
});

describe('sitemaps, links and titles', () => {
  it('lists every page in exactly one sitemap, each under the limits, all in the index', () => {
    const files = build();
    const pages = HTML(files).map(([file]) => `${SITE}/${file.replace(/index\.html$/u, '')}`);
    const locs: string[] = [];
    const sitemapNames = [...files.keys()].filter((file) => file.startsWith('sitemaps/'));
    for (const name of sitemapNames) {
      const xml = files.get(name) ?? '';
      const found = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((match) => match[1] ?? '');
      expect(found.length).toBeLessThanOrEqual(SITEMAP_URLS);
      expect(Buffer.byteLength(xml)).toBeLessThan(SITEMAP_BYTES);
      locs.push(...found);
      expect(files.get('sitemap.xml')).toContain(`<loc>${SITE}/${name}</loc>`);
    }
    expect([...locs].sort()).toEqual([...pages, `${SITE}/`].sort());
    expect(new Set(locs).size).toBe(locs.length);
  });

  it('links every school from its district or state, every district from its state, every state from /schools/', () => {
    const files = build();
    const linked = new Map<string, Set<string>>();
    const written = new Set(HTML(files).map(([file]) => `/${file.replace(/index\.html$/u, '')}`));
    for (const [file, html] of HTML(files)) {
      const links = [...html.matchAll(/<a href=(?:"([^"]+)"|([^\s">]+))>/gu)];
      expect(links.length, file).toBe(html.split('<a').length - 1);
      for (const [, quoted, bare] of links) {
        const href = quoted ?? bare ?? '';
        if (href.startsWith('/schools/') || href.startsWith('/districts/')) {
          expect(written.has(href), `${file} ${href}`).toBe(true);
          const from = linked.get(href) ?? new Set<string>();
          from.add(`/${file.replace(/index\.html$/u, '')}`);
          linked.set(href, from);
        } else {
          expect(href, file).toMatch(
            /^(?:\/|\/\?(?:school|district)=\w+|\/\?privacy|\/\?terms|\/favicon-32\.v2\.png|\/pages\/page\.[0-9a-f]{10}\.css)$/u,
          );
        }
      }
    }
    for (const page of written) {
      if (page === '/schools/') continue;
      const from = [...(linked.get(page) ?? [])].filter((source) => source !== page);
      expect(from.length, page).toBeGreaterThan(0);
    }
    // Each school from its district's page in particular.
    for (const row of [BELINDER, NORTH, SHAWNEE_MISSION_EAST, BORDER_STAR]) {
      const own = [...(linked.get(address(files, row)) ?? [])];
      expect(
        own.some((source) => source.startsWith('/districts/')),
        address(files, row),
      ).toBe(true);
    }
  });

  it('gives every page its own title and description', () => {
    const files = build();
    const titles = HTML(files).map(([, html]) => /<title>([^<]+)<\/title>/u.exec(html)?.[1]);
    const descriptions = HTML(files).map(
      ([, html]) => /<meta name=description content="([^"]+)">/u.exec(html)?.[1],
    );
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
    expect(titles).toContain(
      'Shawnee Mission East High, Prairie Village, KS: closings and snow day chance | Snowlight',
    );
    expect(titles).toContain(
      'Shawnee Mission Public Schools, KS: closings, delays and snow day chance | Snowlight',
    );
    expect(titles).toContain('Kansas: school closings, delays and snow day chances | Snowlight');
  });

  it('tells apart names that read the same, by district, grades, street, then NCES id', () => {
    // Four schools of one name and place: two in one district with the same grades and street.
    const names = [
      'Lincoln Elementary',
      'Lincoln Elementary',
      'Lincoln Elementary',
      'Lincoln Elementary',
      'Other',
    ];
    const parts = [
      ['District A', 'K–5', '1 Main St', 'NCES 1'],
      ['District A', 'K–5', '1 Main St', 'NCES 2'],
      ['District A', 'K–8', '2 Oak St', 'NCES 3'],
      ['District B', 'K–5', '1 Main St', 'NCES 4'],
      ['District A', 'K–5', '1 Main St', 'NCES 5'],
    ];
    const taken = tieBreaks(
      names.length,
      (i) => names[i] ?? '',
      (i) => parts[i] ?? [],
    );
    expect(taken).toEqual([4, 4, 2, 1, 0]);
    const labels = names.map(
      (name, i) => `${name} ${(parts[i] ?? []).slice(0, taken[i]).join(', ')}`,
    );
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('robots.txt', () => {
  it('lets the AI crawlers in and names the sitemap on the open site', () => {
    const text = openRobots();
    expect(text.startsWith('User-agent: *\nAllow: /\n\n')).toBe(true);
    for (const name of AI_CRAWLERS) expect(text).toContain(`User-agent: ${name}\n`);
    expect(text).toContain(`Allow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
    expect(text).not.toMatch(/Disallow/u);
    expect(build().get('robots.txt')).toBe(text);
  });

  it('is today’s exact text while the site is locked (public/robots.txt, which the plugin leaves)', () => {
    expect(readFileSync(path.join(WEB, 'public', 'robots.txt'), 'utf8')).toBe(LOCKED_ROBOTS);
    expect(LOCKED_ROBOTS).toBe('User-agent: *\nAllow: /\n');
  });
});
