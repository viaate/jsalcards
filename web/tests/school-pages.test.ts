import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { gzipSync } from 'node:zlib';

import { DISTRICT_NAME_FIXES, SCHOOL_NAME_FIXES } from 'virtual:snowlight/school-names';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { chanceView } from '../src/app/chance';
import type { WhyView } from '../src/app/chance';
import { districtView } from '../src/app/district';
import { ownSchool, schoolView } from '../src/app/school';
import { chanceCopy, chanceFormat } from '../src/copy-chance';
import { format } from '../src/copy-format';
import { lookupFormat, pagesCopy, pagesFormat } from '../src/copy-pages';
import { snowDayCopy } from '../src/copy-snow-day';
import { parseShard, recordOf } from '../src/data/details';
import { createDirectory, parseMeta, parsePoints } from '../src/data/directory';
import { NO_STATUS, PREDICTIONS_FRESH_MS, schoolOutlook } from '../src/data/school-day';
import { parsePredictions } from '../src/data/map-day';
import { standingOf } from '../src/data/standing';
import { buildPages, ownName, PAGE_CSS } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import type { ChangesFile } from '../src/pages/changes';
import { pastWinters } from '../src/pages/history';
import { liveContext, standingFor } from '../src/pages/lines';
import { tieBreaks } from '../src/pages/render';
import {
  AI_CRAWLERS,
  LLMS_CREDIT,
  LLMS_FRESH,
  LLMS_NO_CHANCE,
  LLMS_NOT_YET,
  LLMS_NOW,
  LLMS_NO_GUESS,
  LLMS_OLD,
  LLMS_TELL,
  LOCKED_ROBOTS,
  NAME_LIST_BYTES,
  NOT_FOUND_SCRIPT,
  nameLists,
  SITEMAP_BYTES,
  SITEMAP_URLS,
  openRobots,
  sitemapFiles,
} from '../src/pages/site-files';
import {
  ASK,
  ASK_EXAMPLE,
  askAddress,
  districtPath,
  idKey,
  idsPath,
  nameKey,
  namesPath,
  schoolPath,
  slugOf,
} from '../src/pages/slug';
import { dayAfterLent } from '../tools/day-after-switch';
import { PAGE_PATHS, schoolPages, siteOpen } from '../tools/school-pages';
import type { SiteOpenInput } from '../tools/school-pages';
import { cssPath, standingStamp } from '../tools/school-pages-writer';
import type { PagesBuilder, PagesJob } from '../tools/school-pages-writer';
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
  kansasMoment,
  liveFiles,
  meta,
  points,
  predictions,
  shard,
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

/** What a build that found something else on every page would have kept (src/pages/changes.ts). */
function seenOtherwise(): unknown {
  let kept: ChangesFile | null = null;
  build({ keep: (file) => (kept = file) });
  const { pages } = kept as unknown as ChangesFile;
  return {
    schema_version: 1,
    pages: Object.fromEntries(Object.entries(pages).map(([id, seen]) => [id, seen.with(2, '')])),
  };
}

function pageOf(files: Map<string, string>, address: string): string {
  const text = files.get(`${address.slice(1)}index.html`);
  if (text === undefined) throw new Error(`no page at ${address}`);
  return text;
}

/** What a person reads: the body's text, tags out, entities read. */
function visible(html: string): string {
  const body = html.slice(html.indexOf('<header>'));
  return body
    .replace(/<br>/gu, ' ')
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
  return [...html.matchAll(/<p class=at>(.*?)<\/p>/gu)].map((match) =>
    (match[1] ?? '')
      .replace(/<[^>]+>/gu, '')
      .replace(/\s+/gu, ' ')
      .trim(),
  );
}

function jsonLd(html: string): Record<string, unknown> {
  const match = /<script type="application\/ld\+json">(.*?)<\/script>/u.exec(html);
  if (match === null) throw new Error('no JSON-LD');
  return JSON.parse(match[1] ?? '') as Record<string, unknown>;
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
      writeFileSync(path.join(data, 'schools', 'meta.json'), JSON.stringify(meta()));
      writeFileSync(
        path.join(data, 'schools', 'details', 'index.json'),
        JSON.stringify(detailsIndex()),
      );
      writeFileSync(path.join(data, 'schools', 'details', '0.json'), JSON.stringify(shard()));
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
          seenDir: path.join(root, 'seen'),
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
      writeFileSync(path.join(data, 'schools', 'meta.json'), JSON.stringify(meta()));
      writeFileSync(
        path.join(data, 'schools', 'details', 'index.json'),
        JSON.stringify(detailsIndex()),
      );
      writeFileSync(path.join(data, 'schools', 'details', '0.json'), JSON.stringify(shard()));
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
        seenDir: path.join(root, 'seen'),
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
      'about',
      'snow-day-chance',
      'schools',
      'districts',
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

describe('the page the map names for an open panel (src/app/page-link.ts)', () => {
  const now = new Date(MORNING);
  const timeZone = 'America/Chicago';

  it('is a page the build writes, for every school and every district', () => {
    // Named by the page's own fixes, as the panels name them.
    const files = build({ fixes: { schools: SCHOOL_NAME_FIXES, districts: DISTRICT_NAME_FIXES } });
    const read = parseShard(shard());
    const directoryMeta = parseMeta(meta());
    const bytes = points();
    if (read === null || directoryMeta === null) throw new Error('no directory');
    const located = parsePoints(new Uint8Array(bytes).buffer, directoryMeta);
    if (located === null) throw new Error('no points');
    const directory = createDirectory(directoryMeta, located);
    const pages = new Set<string>();
    read.rows.forEach((row, index) => {
      const record = recordOf(row, index, STAMP);
      const input = { id: record.id, hint: null, settled: true, now, timeZone };
      const view = { ...input, record, status: NO_STATUS, outlook: null };
      pages.add(schoolView(view)?.page ?? `none for ${record.id}`);
      // Until its record is read, a school has a name at most, and no page.
      expect(schoolView({ ...view, record: null, settled: false })?.page).toBeUndefined();
    });
    const live = { closings: null, covered: null, predictions: null };
    for (const id of directory.meta.districts.ids) {
      const view = { id, directory, settled: true, live, shipped: true, now, timeZone };
      pages.add(districtView(view)?.page ?? `none for ${id}`);
      expect(districtView({ ...view, directory: null, settled: false })?.page).toBeUndefined();
    }
    const built = [...files.keys()]
      .filter((file) => /^(?:schools|districts)\/[a-z]{2}\/[^/]+-\w+\/index\.html$/u.test(file))
      .map((file) => `/${file.replace(/index\.html$/u, '')}`);
    expect([...pages].sort()).toEqual(built.sort());
  });
});

describe('a school page (src/pages/render.ts)', () => {
  it('has the name, district, city and state, the map link and its canonical address', () => {
    const files = build();
    const html = schoolOf(files, SHAWNEE_MISSION_EAST);
    const text = visible(html);
    const canonical = /<link rel=canonical href="([^"]+)">/u.exec(html)?.[1] ?? '';
    expect(canonical).toMatch(
      /^https:\/\/snowlightmap\.com\/schools\/ks\/shawnee-mission-east-high-201164001574\/$/u,
    );
    expect(pageOf(files, canonical.slice(SITE.length))).toBe(html);
    expect(html).toContain('<h1>Shawnee Mission East High</h1>');
    expect(text).toContain('Public school in Prairie Village, KS · Shawnee Mission');
    expect(html).toContain('href="/?school=201164001574"');
    expect(text).toContain('Open Shawnee Mission East High on the live map');
    expect(text).toContain('7500 Mission Rd Prairie Village, KS 66208');
    expect(text).toContain('Grades 9–12');
    expect(text).toContain('Students 1,737');
    // Its neighbor, linked to its page.
    expect(html).toContain(
      `<a href=${address(files, BELINDER)}>Belinder Elementary</a> · Prairie Village, KS · 0.9\u00a0mi`,
    );
  });

  it('links its own answer at /ask under its name, by its name, place and id, as a district’s page does', () => {
    const files = build();
    const linkOf = (html: string): string => {
      const all = [...html.matchAll(/<a href="([^"]+)" rel=nofollow>([^<]+)<\/a>/gu)];
      expect(all.map((found) => found[2])).toEqual(['Ask for its latest']);
      expect(html).toMatch(
        /<\/h1><p>[^\n]{1,200} · <a href="https:\/\/api\.[^>]+>[^<]+<\/a><\/p>/u,
      );
      return all[0]?.[1] ?? '';
    };
    expect(linkOf(schoolOf(files, SHAWNEE_MISSION_EAST))).toBe(
      'https://api.snowlightmap.com/ask?q=Shawnee+Mission+East+High+Prairie+Village+KS+201164001574',
    );
    const district = [...files].find(([file]) => /^districts\/ks\/.*-2011640\//u.test(file))?.[1];
    expect(linkOf(district ?? '')).toMatch(/\/ask\?q=Shawnee\+Mission\+[A-Za-z+]+\+KS\+2011640$/u);
    // In llms.txt it is one school's, named beside it and in it: nobody takes it for another's.
    expect(files.get('llms.txt')).toContain(`\n${LLMS_NOW}\n`);
    expect(LLMS_NOW).toMatch(
      /For Hollywood Senior High in Los Angeles it is \S+\?q=Hollywood\+Senior\+High\+\S+\+062271003088$/u,
    );
    expect(files.get('llms.txt')).not.toMatch(/\?q=\d/u);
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
    // A file with no school day in it for its district: no chance line, when one shows instead.
    const star = visible(schoolOf(files, BORDER_STAR));
    expect(star).toContain(`${chanceCopy.waitLine} Updated Tue, Dec 1, 5:30 AM CST`);
    expect(star).not.toContain('Chance of no school');
    expect(star).not.toContain(pagesCopy.chanceMissing);
    for (const [file, html] of HTML(files)) {
      // One heading names tomorrow, as titles do: every line under it has its date.
      const said = visible(html).replaceAll(snowDayCopy.heading, '');
      expect(said, file).not.toMatch(/\b(?:today|tomorrow)\b/iu);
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
  });

  it('keeps a person on a list wherever they came from, and a crawler on every page', () => {
    const files = build();
    /** Where the page of `file` sends a reader, or null where it lets it stay. */
    const sent = (file: string, referrer: string, userAgent: string): string | null => {
      const html = files.get(file);
      if (html === undefined) throw new Error(`no ${file}`);
      // A list's one script of its own keeps its rows open, and has no word of where the page is.
      const code = [...html.matchAll(/<script>(.*?)<\/script>/gu)]
        .map((script) => script[1] ?? '')
        .find((script) => script.includes('location'));
      if (code === undefined) return null;
      let to: string | null = null;
      runInNewContext(code, {
        document: { referrer },
        navigator: { userAgent },
        location: {
          origin: 'https://snowlightmap.com',
          replace: (href: string) => {
            to = href;
          },
        },
      });
      return to;
    };
    const person = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/604.1';
    const crawler = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    const site = 'https://snowlightmap.com/';
    for (const list of ['schools/index.html', 'schools/ks/index.html']) {
      expect(sent(list, site, person), list).toBeNull();
      expect(sent(list, '', person), list).toBeNull();
      expect(sent(list, 'https://search.test/', person), list).toBeNull();
      expect(sent(list, '', crawler), list).toBeNull();
    }
    const school = 'schools/ks/shawnee-mission-east-high-201164001574/index.html';
    expect(sent(school, site, person)).toBe('/?school=201164001574');
    expect(sent(school, '', crawler)).toBeNull();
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

describe('the day after a closing that Missouri’s number does not reach (tools/day-after-switch.ts)', () => {
  /** Such a day outside a lent record: a private school's, or after a closing with no alert. */
  const BORROWED = { base: { kind: 'pooled', points: 1, scope: 'region', borrowed: true } };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is said on a page as the panel says it, by the forecast’s own setting', () => {
    const said: Record<string, string | null> = {};
    for (const to of ['by_high', 'on', 'alert_days', 'off']) {
      vi.stubGlobal('__DAY_AFTER_LENT__', to);
      said[to] = panelReason(BORROWED, 0.01);
    }
    const sentence =
      'School was off the day before. No winter warning or advisory is out now, so the chance is low.';
    expect(said).toEqual({ by_high: null, on: null, alert_days: sentence, off: sentence });

    // The writer as the build runs it: a Node process, which reads the setting itself.
    const root = mkdtempSync(path.join(tmpdir(), 'school-pages-setting-'));
    try {
      const write = (file: string, value: unknown): void => {
        const target = path.join(root, file);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, JSON.stringify(value));
      };
      write('data/schools/meta.json', meta());
      write('data/schools/details/index.json', detailsIndex());
      write('data/schools/details/0.json', shard());
      write('live/live/closings.json', closings('2026-12-01T11:50:00Z', {}));
      write(
        'live/predictions/latest.json',
        predictions(
          '2026-12-01T11:30:00Z',
          ['2026-12-01', '2026-12-02'],
          [0.01, 0, 0.01, 0],
          [BORROWED, BORROWED],
        ),
      );
      const job: PagesJob = {
        root: WEB,
        dataDir: path.join(root, 'data'),
        staged: { meta: 'schools/meta.json', detailsIndex: 'schools/details/index.json' },
        liveDir: path.join(root, 'live'),
        builtAt: MORNING,
        outDir: path.join(root, 'out'),
        seenDir: path.join(root, 'seen'),
        addresses: [],
      };
      execFileSync(
        process.execPath,
        [path.join(WEB, 'tools', 'school-pages-writer.ts'), JSON.stringify(job)],
        { stdio: 'pipe' },
      );
      const page = readFileSync(
        path.join(
          root,
          'out',
          'schools',
          'ks',
          `belinder-elementary-${ROWS[BELINDER]?.[0] ?? ''}`,
          'index.html',
        ),
        'utf8',
      );
      expect(visible(page)).toContain('Chance of no school on Tue, Dec 1: 1%');
      const reason = /<p class=reason>(.*?)<\/p>/u.exec(page)?.[1] ?? null;
      expect(reason).toBe(said[dayAfterLent()]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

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
      expect(html).toContain(`<p class=reason>${chanceFormat.plain.headline.calm(30)}</p>`);
      // The status's and the chance's Updated time, the files' own, on Kansas City's clock: CST
      // or CDT as that instant has it, as the e2e reads them. The day after which a copy is old
      // stands once, under the status, though the chance is for a later one.
      const updated = `Updated ${kansasMoment(live.at)}`;
      // From 3:30 PM the map shows the next day.
      const shown = /11:5\d\sPM/u.test(updated) ? next : today;
      expect(updatedLines(html)).toEqual([`${updated}${pagesFormat.thenOld(shown)}`, updated]);
      expect(east).not.toContain('The chance of a snow day is on the live map.');
      // A district with no school day in the file: when a chance shows, never the live map.
      const star = visible(schoolOf(files, BORDER_STAR));
      expect(star).toMatch(/[Cc]hances? of no school (?:are back|shows up here)/u);
      expect(star).not.toContain('The chance of a snow day is on the live map.');
    });
  }
});

describe('what a chance is for, and why (the AI reader’s three gaps, Nov 30)', () => {
  it('says under a chance which school it is for, by the facts the page shows, and nothing where there is no chance', () => {
    const files = build();
    expect(visible(schoolOf(files, SHAWNEE_MISSION_EAST))).toContain(
      'Updated Tue, Dec 1, 5:30 AM CST This chance is for Shawnee Mission East High, grades 9–12, at 7500 Mission Rd, Prairie Village, KS 66208.',
    );
    expect(visible(schoolOf(files, BELINDER))).toContain(
      'After Tue, Dec 1, this copy is old: open this page again. This chance is for Belinder Elementary,',
    );
    // With no chance to show, "this" would be nothing: the words in its place end the section,
    // when the next chance shows, or where the file cannot be read the words to the live map.
    const star = schoolOf(files, BORDER_STAR);
    expect(star).toMatch(
      /<h2>Snow day chance<\/h2><ul><li>[^<]+<\/li><\/ul><p class=at>[^<]+<time [^<]+<\/time>[^<]+<\/p><p><a href=/u,
    );
    expect(visible(star)).not.toContain('This chance is for');
    expect(schoolOf(build({ predictions: null }), BORDER_STAR)).toContain(
      `<p>${pagesCopy.chanceMissing}</p><p><a href=`,
    );
    for (const [file, html] of HTML(build({ predictions: null }))) {
      expect(html, file).not.toContain('class=for');
    }
    // One rule for every school: its own name, grades and address, never anything else.
    let said = 0;
    for (const row of ROWS.keys()) {
      const html = schoolOf(files, row);
      const name = /<h1>([^<]+)<\/h1>/u.exec(html)?.[1] ?? '';
      const found = /<p class=for>(.+?)<\/p>/u.exec(html)?.[1];
      if (!html.includes('<li>Chance of no school on ')) {
        expect(found, name).toBeUndefined();
        continue;
      }
      said += 1;
      const says = (label: string): string =>
        new RegExp(`<dt>${label}</dt><dd>(.*?)</dd>`, 'u').exec(html)?.[1] ?? '';
      // The address as About the school shows it: the street, then the town on its own line.
      const where = says(pagesCopy.address).replace('<br>', ', ');
      expect(where, name).not.toBe('');
      expect(found, name).toBe(
        `This chance is for ${name}, grades ${says(pagesCopy.grades)}, at ${where}.`,
      );
    }
    expect(said).toBeGreaterThan(1);
    expect(pagesFormat.forecastFor('Lincoln Elementary', null, null)).toBe(
      'This chance is for Lincoln Elementary.',
    );
    expect(pagesFormat.forecastFor('Lincoln Elementary', 'K', 'Springfield, IL')).toBe(
      'This chance is for Lincoln Elementary, grade K, at Springfield, IL.',
    );
    expect(pagesFormat.forecastFor('Lincoln Elementary', null, 'Springfield, IL')).toBe(
      'This chance is for Lincoln Elementary, at Springfield, IL.',
    );
  });

  it('gives a chance the one plain reason the panel shows under it, and none where the file gives none', () => {
    // The fixture's files give no why: no reason line on any page, none made up.
    for (const [file, html] of HTML(build())) expect(html, file).not.toContain('class=reason');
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
      '<p class=reason>A winter storm warning is out for Tuesday. That sets this chance.</p>',
    );
    // The panel's reason points at the build-up's rows below it, which a page does not show.
    expect(panelReason(SUN, 0.3)).toBe(chanceFormat.plain.headline.parts('advisory', 'Tuesday'));
    expect(withWhy(SUN, 0.3)).not.toContain('class=reason');
    // The alert is over: both say it was out, and the line that points below is left out as before.
    const over = { ...WARNING, alert_over: true };
    const was =
      'A winter storm warning was out for Tuesday. It is over now, but it still sets this chance.';
    expect(panelReason(over, 0.3)).toBe(was);
    expect(withWhy(over, 0.3)).toContain(`<p class=reason>${was}</p>`);
    expect(panelReason({ ...SUN, alert_over: true }, 0.3)).toBe(
      chanceFormat.plain.headline.parts('advisory', 'Tuesday', true),
    );
    expect(withWhy({ ...SUN, alert_over: true }, 0.3)).not.toContain('class=reason');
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
    expect(withWhy(late, 0.01)).toContain(`<p class=reason>${starts}</p>`);
    expect(visible(withWhy(late, 0.01))).toContain(
      'Chance of no school on Tue, Dec 1: 1% · Delayed start: <1% A winter storm warning starts',
    );
    expect(visible(withWhy(late, 0.01))).not.toMatch(/\b(?:today|tomorrow)\b/iu);
    // A watch is out for that day, which has no alert that counts: both name it, by its weekday.
    const watched = {
      ...CALM,
      watch: { alert: 'winter_storm_watch', at: '2026-12-01T00:00:00Z' },
    };
    const said =
      'A winter storm watch is out for Tuesday. The National Weather Service is watching for a big storm. If the watch turns into a warning, this chance goes up.';
    expect(panelReason(watched, 0.01)).toBe(said);
    expect(withWhy(watched, 0.01)).toContain(`<p class=reason>${said}</p>`);
    expect(visible(withWhy(watched, 0.01))).not.toMatch(
      /\b(?:today|tomorrow)\b|No winter warning or advisory is out/iu,
    );
    // Beside an alert that starts too late, that one's line stands alone.
    expect(panelReason({ ...late, watch: watched.watch }, 0.01)).toBe(starts);
    // A why whose parts do not add up to the chance: the panel shows none, nor does the page.
    expect(panelReason(CALM, 0.3)).toBeNull();
    expect(withWhy(CALM, 0.3)).not.toContain('class=reason');
    // The reason is the chance's, and no page says today or tomorrow in it.
    expect(visible(calm)).not.toMatch(/\b(?:today|tomorrow)\b/iu);
  });

  it('says a reason as it always did under a chance that moved: the page has no "Up from" line', () => {
    const why = {
      base: { kind: 'class', points: 36, alert: 'winter_weather_advisory', standing: 'usual' },
      reasons: [{ kind: 'snow_total', points: -6, overnight: false, against: 'here' }],
    };
    const file = predictions(
      '2026-12-01T11:30:00Z',
      ['2026-12-01', '2026-12-02'],
      [0.3, 0, 0.3, 0],
      [why, why],
    ) as { districts: { days: Record<string, unknown>[] }[] };
    // The forecast before said 12%: the panel's line says "Up from 12%".
    for (const day of file.districts[0]?.days ?? []) {
      day.previous = { p_no_school: 0.12, at: '2026-12-01T03:00:00Z' };
    }
    const html = schoolOf(
      build({ closings: closings('2026-12-01T11:50:00Z', {}), predictions: file }),
      BELINDER,
    );
    expect(html).toContain(
      '<p class=reason>The forecast has less snow than usual here, so the chance goes down.</p>',
    );
    expect(visible(html)).not.toMatch(/\bUp from\b|That keeps the chance/u);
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
    // Those by one letter lead to these (tests/name-lists.test.ts).
    const lists = [...files.entries()].filter(
      ([file]) => file.includes('/names/') && !/\/\w\.txt$/u.test(file),
    );
    // Under the first line, two on what is posted and on the chances (tests/name-lists.test.ts).
    const lines = lists.flatMap(([, text]) => text.split('\n').slice(3, -1));
    expect(lines).toHaveLength(ROWS.length);
    const [first, , , ...rest] = (files.get(namesPath('KS', 'sh').slice(1)) ?? '').split('\n');
    expect([first, ...rest].join('\n')).toBe(
      [
        'Schools in Kansas whose names start with SH. Each line: name | city | grades | Public or Private | page',
        `Shawnee Mission East High | Prairie Village | 9–12 | Public | ${SITE}${address(files, SHAWNEE_MISSION_EAST)} | Closed Tue, Dec 1 · Winter storm · Posted Tue, Dec 1, 5:10\u00a0AM CST`,
        `Shawnee Mission North High | Overland Park | 9–12 | Public | ${SITE}${address(files, NORTH)} | Delayed start Wed, Dec 2 · 2-hour delay · Posted Tue, Dec 1, 5:45\u00a0AM CST`,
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
    // Before all of that, the one address that answers by itself (docs/ask.md).
    const ask = /\n## Ask about one school\n\n(Fetch .*)\n\n## /u.exec(llms)?.[1] ?? '';
    expect(ask).toContain(`Fetch ${ASK}?q= with the name, city and state`);
    expect(ask).toContain(`For example ${askAddress(ASK_EXAMPLE)} or `);
    expect(llms.indexOf(ask)).toBeLessThan(llms.indexOf('## How to read a page'));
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
    nameLists(
      [school] as unknown as Parameters<typeof nameLists>[0],
      { read: null, chance: null },
      (file, text) => written.set(file, text),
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
    const found = nameLists(
      many as unknown as Parameters<typeof nameLists>[0],
      { read: null, chance: null },
      (file, text) => written.set(file, text),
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
  return /<h2>Past winters<\/h2>.*?(?=<h2>)/u.exec(html)?.[0] ?? null;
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
        '<h2>Past winters</h2>',
        '<h3>Winter advisories come more often here</h3>',
        '<p>About 6 school days a winter. That is more than the 4 a typical district gets.</p>',
        '<p>About 2.1 inches is usual here on days like this.</p>',
        '<h3>Shawnee Mission’s past winter advisory days</h3>',
        '<p class=key>Closed 6 · Remote 1 · School 2</p>',
        '<p><strong>No school on 7 of 9.</strong> It tends to close easily. Districts near it had no school on about 2 of those 9 days.</p>',
        '<h3>Storm warnings are common here</h3>',
        '<p>About 3 school days a winter. That is twice as many as a typical district gets.</p>',
        '<p>About 1.2 to 4.6 inches is usual here on days like this.</p>',
        '<h3>Shawnee Mission’s past storm warning days</h3>',
        '<p>Past closing lists show 5 of these days. Shawnee Mission closed on 3 of them. Those lists show mostly days off.</p>',
        '<h3>Cold warnings are rare here</h3>',
        '<p>Almost none in 10 winters. That is less than the 3 a typical district gets.</p>',
      ].join(''),
    );
    // The panel's own words for them: its place row and habit box on a storm warning day and on
    // an advisory day, and its usual snow, from the same file.
    for (const why of [WARNING, SUN]) {
      const panel = panelWhy(why, 0.3);
      const place = panel?.rows.find((one) => one.key === 'place');
      expect(place).toBeDefined();
      expect(district).toContain(`<h3>${place?.title ?? ''}</h3><p>${place?.text ?? ''}</p>`);
      const habit = panel?.habit;
      expect(district).toContain(`<h3>${habit?.title ?? ''}</h3>`);
      for (const text of [habit?.lead, habit?.text, ...(habit?.key ?? []).map((k) => k.label)]) {
        if (text !== null && text !== undefined) expect(district).toContain(text);
      }
      // The box's ending names a day's chance, which this section never does.
      expect(habit?.end).toMatch(/%/u);
      expect(district).not.toContain(habit?.end ?? '');
    }
    expect(district).toContain(`<p>${row.usual(2.1, null)}</p>`);
    expect(district).toContain(`<p>${row.usual(4.6, 1.2)}</p>`);
    expect(district).toContain(`<p>${words.placeCount(0, 0.3)}</p>`);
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
        lines: [words.recordLists('Border Star Montessori', 1, 2)],
      },
      { title: 'Cold warnings are rare here', key: [], lead: null, lines: [county(0, 0.3)] },
    ]);
    expect(county(0.5, 1.4)).toBe(
      'For a private school, we use the districts in its county. About 5 school days in 10 winters. That is less than half as many as a typical district gets.',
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
  const section = new RegExp(`<h2>${heading}</h2>(.*?)(?:<h2>|<p><a )`, 'u').exec(html)?.[1];
  if (section === undefined) throw new Error(`no section ${heading}`);
  const lines = [...section.matchAll(/<li>([^<]*)<\/li>/gu)].map((found) =>
    unescaped(found[1] ?? ''),
  );
  if (lines.length === 0) return unescaped(/^<p>([^<]*)<\/p>/u.exec(section)?.[1] ?? '');
  const at = /<p class=at>([^<]*) <time datetime=[^>]+>([^<]*)<\/time>[^<]*<\/p>/u.exec(section);
  if (at === null) throw new Error(`no Updated time under ${heading}`);
  return `${lines.join('; ')} · ${unescaped(at[1] ?? '')} ${unescaped(at[2] ?? '')}`;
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
        `Schools whose NCES ids start with ${key}. Each line: NCES id | name | city, state | latest status · Updated time | snow day chance · Updated time | page. When a line’s day is over, this copy is old: open this list again.`,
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
        expect(visible(html)).toContain(`school in ${place ?? ''}`);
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
      `201164001574 | Shawnee Mission East High | Prairie Village, KS | Closed Tue, Dec 1 · Winter storm · Posted Tue, Dec 1, 5:10\u00a0AM CST; Delayed start Wed, Dec 2 · 2-hour delay · Posted Tue, Dec 1, 5:45\u00a0AM CST · Updated Tue, Dec 1, 5:50\u00a0AM CST | The chance of a snow day is on the live map. | ${page}`,
    );
  });

  it('opens each school page with its build time and points a person to the live map; where an AI tool gets a new copy is in llms.txt', () => {
    const files = build();
    const page =
      [...files.entries()].find(([file]) =>
        /^schools\/[a-z]{2}\/[^/]+-\w{8,12}\/index\.html$/u.test(file),
      )?.[1] ?? '';
    expect(page).toMatch(/<p>Page built <time datetime=[^>]+Z>[^<]+ [A-Z]{2,5}<\/time><\/p>/u);
    expect(page).toContain('<p>The live map may be newer than this page.</p>');
    // Where an AI tool opens it again: at its plain address, which its own file says.
    expect(files.get('llms.txt') ?? '').toContain(`${LLMS_NO_GUESS}\n${LLMS_FRESH}\n`);
    expect(LLMS_FRESH).toContain('Open the plain address of a page, with nothing added to it.');
    expect(LLMS_FRESH).toContain('never more than 90 minutes older than the page');
    expect(PREDICTIONS_FRESH_MS).toBe(90 * 60_000);
    // Nothing sends a tool to an address with anything added: no search engine knows that one.
    for (const [file, text] of files) expect(text, file).not.toContain('?t=');
    // Both lines are first on the page as it is read, and out of a search result's words. Google
    // reads data-nosnippet only where its markup is whole.
    const note = /<\/header><div data-nosnippet>(.*?)<\/div>/u.exec(page)?.[1] ?? '';
    expect(note).toMatch(/^<p>[^<]*<time [^<]*<\/time><\/p><p>[^<]*<\/p>$/u);
    expect(page.split('data-nosnippet')).toHaveLength(2);
  });

  it('is linked from llms.txt, with the rule never to guess a page’s address', () => {
    const llms = build().get('llms.txt') ?? '';
    expect(llms).toContain(
      `fetch ${SITE}/schools/ids/<first 7 digits of the NCES school id>.txt (a private school's id is 8 characters, a letter and 7 digits, and its file is its first 5 characters, so a private school A1234567 is in /schools/ids/A1234.txt)`,
    );
    expect(llms).toContain('read its "Chance of no school" line');
    // What a page says where it has no chance to give, in the page's own words.
    expect(llms).toContain(`\n${LLMS_NO_CHANCE}\n`);
    expect(LLMS_NO_CHANCE).toBe(
      'When the next school day is more than a day away (over a weekend, a break or some holidays), there is no chance to give yet. The line under "Snow day chance" then says when the next one shows, for example "Monday’s chance of no school shows up here on Sunday." It does not mean 0%: tell your user when to look again. Where a page says that a status or a chance "is on the live map", the page has none to give right now. If its "Latest status" gives a closing, delay, remote day or early dismissal, that is your answer for the day it names; if not, send your user to the live map.',
    );
    // A school no list holds: an answer, not a search without end.
    expect(llms).toContain(`\n${LLMS_NOT_YET}\n`);
    expect(LLMS_NOT_YET).toBe(
      'Schools in Alaska and Hawaii are not on the map yet and have no page here: tell your user so, and do not search further.',
    );
    expect(llms).toContain('a name that starts with "The" is listed both with it and without it');
    expect(LLMS_NO_GUESS).toBe(
      "- Never guess a page's address; take it from the name lists or the id files.",
    );
    expect(llms).toContain(`${LLMS_TELL}\n${LLMS_NO_GUESS}\n`);
  });
});

describe('the 404 page (src/pages/site-files.ts notFoundPage)', () => {
  it('says how to find a school in its markup: a person the live map first, then the states; tools the address patterns under that', () => {
    const html = build().get(NOT_FOUND) ?? '';
    const text = visible(html);
    expect(html).toContain('<title>Page not found | Snowlight</title>');
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(text).toContain('Page not found');
    expect(text).toContain(
      `By name: ${SITE}/schools/<state>/names/<first two letters of the name>.txt`,
    );
    expect(text).toContain(`By NCES id: ${SITE}/schools/ids/<first 7 digits of the id>.txt`);
    // What a person reads first, from the heading on: the map, then the list of states.
    const main = /<main class="list">(.*?)<\/main>/u.exec(html)?.[1] ?? '';
    expect(main).toMatch(
      /^<h1>Page not found<\/h1><p>There is no page at this address\. You can find your school on the live map, or by its state\.<\/p><p class="map"><a href="\/">Live map<\/a><\/p><p class="map"><a href="\/schools\/">Schools by state<\/a><\/p><p>For apps and other tools:<\/p><ul><li>By name, with the answer in plain words: [^<]+<\/li><li>By name: [^<]+<\/li><li>By NCES id: [^<]+<\/li><\/ul>$/u,
    );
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

  it('says there how an AI tool knows an old copy of a page: by its times, then in the page’s own words', () => {
    const files = build();
    expect(files.get('llms.txt')).toContain(`\n${LLMS_OLD}\n${LLMS_TELL}\n`);
    // A closing is posted long before the day the page names is over: no copy is called good till then.
    expect(LLMS_OLD.indexOf('more than an hour ago')).toBeGreaterThan(0);
    expect(LLMS_OLD.indexOf('more than an hour ago')).toBeLessThan(LLMS_OLD.indexOf('"After '));
    expect(files.get('llms.txt')).not.toMatch(/\bgood\b/u);
    const said = /"(After [^"]+ this copy is old[^"]+)"/u.exec(LLMS_OLD)?.[1] ?? '';
    expect(said).not.toBe('');
    expect(schoolOf(files, BELINDER)).toContain(said);
  });

  it('states every school page’s Updated time in the static HTML', () => {
    const files = build();
    // The closings file's time under the status, and the predictions file's under a chance or the
    // words in its place, on Kansas City's clock: Tue, Dec 1, in CST.
    const status = 'Updated Tue, Dec 1, 5:50 AM CST';
    const chance = 'Updated Tue, Dec 1, 5:30 AM CST';
    // And once, the day after which a copy of the page is old: where something is posted, under
    // the status, by the day the map shows, even with a chance for a later day; else by the
    // chance's own day, or the last one before the next chance shows.
    const old = '. After Tue, Dec 1, this copy is old: open this page again.';
    for (const [row, isPosted, day] of [
      [BELINDER, false, 'Tue, Dec 1'],
      [NORTH, true, 'Tue, Dec 1'],
      [SHAWNEE_MISSION_EAST, true, 'Wed, Dec 2'],
      [BORDER_STAR, false, undefined],
    ] as const) {
      const html = schoolOf(files, row);
      expect(updatedLines(html), ROWS[row]?.[0]).toEqual(
        isPosted ? [`${status}${old}`, chance] : [status, `${chance}${old}`],
      );
      const chanceFor = /Chance of no school on ([^:]+):/u.exec(html)?.[1];
      expect(chanceFor, ROWS[row]?.[0]).toBe(day);
    }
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
    // Every page changed since a build that saw other facts of each: all but /schools/ are dated.
    const files = build({ seen: seenOtherwise() });
    const sitemaps = [...files.entries()].filter(([file]) => file.startsWith('sitemaps/'));
    let lists = 0;
    for (const [file, html] of HTML(files)) {
      // /about/ names the organization itself, its accounts too: tests/about-page.test.ts.
      if (file === 'about/index.html') continue;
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
      // Its own address is the canonical one. The lists say it in their data too: /schools/, /snow-day-chance/, each
      // state and its private schools. A school's and a district's page leave that to the link.
      const url = `${SITE}/${file.replace(/index\.html$/u, '')}`;
      expect(html).toContain(`<link rel=canonical href="${url}">`);
      const list =
        /^(?:snow-day-chance\/|schools\/)(?:[a-z]{2}\/(?:private\/)?)?index\.html$/u.test(file);
      expect(data.url, file).toBe(list ? url : undefined);
      lists += list ? 1 : 0;
      // dateModified is the page's sitemap lastmod, or neither has one.
      const entry = sitemaps
        .map(([, xml]) =>
          new RegExp(`<loc>${url}</loc>(?:<lastmod>([^<]+)</lastmod>)?`, 'u').exec(xml),
        )
        .find((found) => found !== null);
      expect(entry, url).toBeDefined();
      expect(entry?.[1]).toBe(data.dateModified);
    }
    // /schools/, /snow-day-chance/, Kansas and Missouri (tests/pages-near.test.ts has a list of
    // private schools).
    expect(lists).toBe(4);
    const school = jsonLd(schoolOf(files, SHAWNEE_MISSION_EAST));
    expect(school.dateModified).toBe('2026-12-01T12:00:00Z');
    expect((school.about as Record<string, unknown>)['@type']).toBe('HighSchool');
  });
});

describe('a page’s lastmod (src/pages/changes.ts)', () => {
  const at = (time: string): Date => new Date(`2026-12-01T${time}:00Z`);
  const DAYS = ['2026-12-01', '2026-12-02'] as const;
  const FORECAST = [0.62, 0.2, 0.3, 0.1] as const;
  const SCHOOL = '201164001574';
  const DISTRICT = '2011640';

  /** The next build after one that saw `seen`: each page's lastmod by its id, and what it saw. */
  function next(
    seen: unknown,
    overrides: Partial<RawInputs>,
  ): { lastmod: Map<string, string | null>; seen: unknown; files: Map<string, string> } {
    let kept: unknown = null;
    const files = build({ ...overrides, seen, keep: (file) => (kept = file) });
    const lastmod = new Map<string, string | null>();
    for (const [file, xml] of files) {
      if (!file.startsWith('sitemaps/')) continue;
      for (const [, page = '', time] of xml.matchAll(
        /<loc>[^<]*?([^</-]+)\/<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/gu,
      )) {
        lastmod.set(page, time ?? null);
      }
    }
    return { lastmod, seen: JSON.parse(JSON.stringify(kept)), files };
  }

  it('is left out until a page changes, and never moves with a file’s or a build’s time', () => {
    const first = next(null, {});
    expect([...first.lastmod.values()].filter((time) => time !== null)).toEqual([]);
    expect(first.files.get('sitemap.xml')).not.toContain('<lastmod>');
    // Newer files that say the same, another chance for the same day, five minutes on.
    const second = next(first.seen, {
      builtAt: at('12:05'),
      closings: closings('2026-12-01T12:03:00Z', {
        '2026-12-01': [{ school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 40 }],
        '2026-12-02': [{ school: NORTH, status: 1, shift: 120, ago: 5 }],
      }),
      predictions: predictions('2026-12-01T12:02:00Z', DAYS, [0.51, 0.1, 0.48, 0.1]),
    });
    expect([...second.lastmod.values()].filter((time) => time !== null)).toEqual([]);
    expect(second.seen).toEqual(first.seen);
  });

  it('moves for a chance that climbs a step within its day, not for one that falls or climbs back', () => {
    const none = { closings: closings('2026-12-01T11:50:00Z', {}) };
    let seen: unknown = null;
    const dated: (string | null | undefined)[] = [];
    for (const [time, chance] of [
      ['12:00', 0.09],
      ['12:05', 0.0949],
      ['12:10', 0.1],
      ['12:15', 0.29],
      ['12:20', 0.31],
      ['12:25', 0.04],
      ['12:30', 0.35],
      ['12:35', 0.5],
      ['12:40', 0.97],
    ] as const) {
      const built = next(seen, {
        ...none,
        builtAt: at(time),
        predictions: predictions('2026-12-01T11:30:00Z', DAYS, [chance, 0.1, chance, 0.1]),
      });
      seen = built.seen;
      expect(built.lastmod.get(DISTRICT), time).toBe(built.lastmod.get(SCHOOL));
      dated.push(built.lastmod.get(SCHOOL)?.slice(11, 16) ?? null);
    }
    const steps = [null, null, '12:10', '12:10', '12:20', '12:20', '12:20', '12:35', '12:35'];
    expect(dated).toEqual(steps);
  });

  it('moves for a chance whose reason is another, on the school’s page, which says it', () => {
    const none = { closings: closings('2026-12-01T11:50:00Z', {}) };
    const less = { ...WARNING, reasons: [{ kind: 'sun', points: -2 }] };
    const reasons = [CALM, WARNING, WARNING, less, SUN, CALM];
    let seen: unknown = null;
    const dated: (string | null | undefined)[][] = [];
    for (const [i, why] of reasons.entries()) {
      const built = next(seen, {
        ...none,
        builtAt: at(`12:${String(10 + i)}`),
        predictions: predictions('2026-12-01T11:30:00Z', DAYS, [0.2, 0.1, 0.2, 0.1], [why, why]),
      });
      seen = built.seen;
      dated.push([SCHOOL, DISTRICT].map((id) => built.lastmod.get(id)?.slice(11, 16) ?? null));
    }
    // The district's page gives the number alone.
    expect(dated).toEqual([
      [null, null],
      ['12:11', null],
      ['12:11', null],
      ['12:11', null],
      ['12:14', null],
      ['12:15', null],
    ]);
  });

  it('moves for the one school whose closing was taken down, its district and its state, in page and sitemap alike', () => {
    const first = next(null, {});
    const second = next(first.seen, {
      builtAt: at('12:05'),
      closings: closings('2026-12-01T12:03:00Z', {
        '2026-12-02': [{ school: NORTH, status: 1, shift: 120, ago: 5 }],
      }),
    });
    const dated = [...second.lastmod].filter(([, time]) => time !== null);
    // The district's page and the state's list say it too; no page near them moves.
    const moved = '2026-12-01T12:05:00Z';
    expect(new Map(dated)).toEqual(
      new Map([
        ['ks', moved],
        [DISTRICT, moved],
        [SCHOOL, moved],
      ]),
    );
    const page = jsonLd(schoolOf(second.files, SHAWNEE_MISSION_EAST));
    expect(page.dateModified).toBe('2026-12-01T12:05:00Z');
    expect(jsonLd(schoolOf(second.files, BELINDER)).dateModified).toBeUndefined();
    // And it stays there, build after build, a build with no live file among them.
    const blind = next(second.seen, { builtAt: at('12:10'), closings: null, predictions: null });
    expect(blind.lastmod.get(SCHOOL)).toBe('2026-12-01T12:05:00Z');
    expect(blind.lastmod.get('ks')).toBe('2026-12-01T12:05:00Z');
    expect([...blind.lastmod.values()].filter((time) => time !== null)).toHaveLength(3);
  });

  it('moves for a closing that is over, which is told apart from one taken back, on a school’s page and a district’s', () => {
    // Central time: 11:50 PM on Tuesday, 12:10 AM on Wednesday.
    const TUESDAY = '2026-12-02T05:50:00Z';
    const WEDNESDAY = '2026-12-02T06:10:00Z';
    const closed = (
      ...schools: readonly number[]
    ): readonly { school: number; status: 0; ago: 5 }[] =>
      schools.map((school) => ({ school, status: 0, ago: 5 }));
    const every = [0, 1, 2, 3];
    type Rows = Parameters<typeof closings>[1];
    /** What each page that changed between two builds changed by. */
    const between = (was: readonly [string, Rows], is: readonly [string, Rows]): object => {
      let seen: unknown = null;
      let found: Record<string, string> = {};
      for (const [time, rows] of [was, is]) {
        build({
          seen,
          builtAt: new Date(Date.parse(time) + 60_000),
          closings: closings(time, rows),
          predictions: predictions(time, DAYS, FORECAST),
          keep: (file, changed) => {
            seen = JSON.parse(JSON.stringify(file)) as unknown;
            found = Object.fromEntries(
              changed.map(({ path: page, why }) => [/([^/-]+)\/$/u.exec(page)?.[1] ?? '', why]),
            );
          },
        });
      }
      return found;
    };
    const TUE = '2026-12-01';
    const WED = '2026-12-02';
    // A state's list, of which there are few, always counts as a status.
    const over = { [SCHOOL]: 'over', [DISTRICT]: 'over', ks: 'status' };
    // One school's day, over at midnight.
    expect(between([TUESDAY, { [TUE]: closed(2) }], [WEDNESDAY, {}])).toEqual(over);
    // Taken back at 11:50 PM: a status.
    expect(between(['2026-12-02T05:30:00Z', { [TUE]: closed(2) }], [TUESDAY, {}])).toEqual({
      [SCHOOL]: 'status',
      [DISTRICT]: 'status',
      ks: 'status',
    });
    // Closed on both days, or on the second with the whole district: only the first is over.
    for (const wednesday of [closed(2), closed(...every)]) {
      expect(
        between(
          [TUESDAY, { [TUE]: closed(2), [WED]: wednesday }],
          [WEDNESDAY, { [WED]: wednesday }],
        ),
      ).toEqual(over);
    }
    // Over, while another school of the district closes for the new day.
    expect(between([TUESDAY, { [TUE]: closed(2) }], [WEDNESDAY, { [WED]: closed(NORTH) }])).toEqual(
      { ...over, [ROWS[NORTH]?.[0] ?? '']: 'status', [DISTRICT]: 'status' },
    );
  });

  it('moves for a chance’s new day, on the district’s page and its schools’', () => {
    const none = { closings: closings('2026-12-01T11:50:00Z', {}) };
    const first = next(null, none);
    const second = next(first.seen, {
      ...none,
      builtAt: new Date('2026-12-02T12:00:00Z'),
      closings: closings('2026-12-02T11:50:00Z', {}),
      predictions: predictions('2026-12-02T11:30:00Z', ['2026-12-02', '2026-12-03'], FORECAST),
    });
    expect(second.lastmod.get(SCHOOL)).toBe('2026-12-02T12:00:00Z');
    expect(second.lastmod.get(DISTRICT)).toBe('2026-12-02T12:00:00Z');
    // The lists show no chance, and nothing was posted.
    expect(second.lastmod.get('ks')).toBeNull();
  });

  it('moves for a school the directory says something new of', () => {
    const first = next(null, {});
    const rows = ROWS.map((row, i) => (i === BELINDER ? row.with(13, 401) : row));
    const second = next(first.seen, {
      builtAt: at('12:05'),
      shard: () => ({ ...(shard() as object), rows }),
    });
    const dated = [...second.lastmod].filter(([, time]) => time !== null);
    expect(dated).toEqual([[ROWS[BELINDER]?.[0], '2026-12-01T12:05:00Z']]);
  });
});

describe('a page’s lastmod and its past winters', () => {
  it('does not move where a build cannot read the files the past winters are in', () => {
    let kept: unknown = null;
    let count = -1;
    const next = (overrides: Partial<RawInputs>): number => {
      build({
        predictions: naming(STANDING),
        standing: standingFile(),
        ...overrides,
        seen: kept,
        keep: (file, changed) => {
          kept = JSON.parse(JSON.stringify(file));
          count = changed.length;
        },
      });
      return count;
    };
    expect(next({})).toBe(0);
    // The section leaves the pages and comes back: a file out of reach is no news of a school.
    expect(next({ standing: null })).toBe(0);
    expect(next({ predictions: null })).toBe(0);
    expect(next({})).toBe(0);
    // A new standing file that says something else is.
    const usual = structuredClone(standingFile().usual) as { advisory: number[] };
    usual.advisory[0] = 9.9;
    expect(next({ standing: standingFile({ usual }) })).toBeGreaterThan(0);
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

  it('keeps the names search engines have read since Dec 1, each kind of page in its own', () => {
    const files = build();
    const index = files.get('sitemap.xml') ?? '';
    expect(
      [...index.matchAll(/<loc>https:\/\/snowlightmap\.com\/([^<]+)<\/loc>/gu)].map(
        ([, name]) => name,
      ),
    ).toEqual(['sitemaps/schools-1.xml', 'sitemaps/districts-1.xml', 'sitemaps/hubs-1.xml']);
    const paths = (name: string): string[] =>
      [...(files.get(name) ?? '').matchAll(/<loc>([^<]+)<\/loc>/gu)].map(([, url]) =>
        (url ?? '').slice(SITE.length),
      );
    // The map, the list of states, what the site is, and each state's (no private school is in the
    // fixture).
    expect(paths('sitemaps/hubs-1.xml')).toEqual([
      '/',
      '/schools/',
      '/snow-day-chance/',
      '/about/',
      '/schools/ks/',
      '/schools/mo/',
    ]);
    const schools = paths('sitemaps/schools-1.xml');
    expect(schools).toHaveLength(ROWS.length);
    for (const url of schools) expect(url).toMatch(/^\/schools\/(?:ks|mo)\/[^/]+-[^/-]+\/$/u);
    const districts = paths('sitemaps/districts-1.xml');
    expect(districts.length).toBeGreaterThan(0);
    for (const url of districts) expect(url).toMatch(/^\/districts\/(?:ks|mo)\/[^/]+\/$/u);
  });

  it('goes on in a second file where a group has more pages than one sitemap holds', () => {
    const pages = Array.from({ length: SITEMAP_URLS + 1 }, (_, i) => ({
      path: `/schools/ks/x-${String(i)}/`,
      modified: null,
    }));
    expect(sitemapFiles('schools', pages).map(({ path: file, urls }) => [file, urls])).toEqual([
      ['sitemaps/schools-1.xml', SITEMAP_URLS],
      ['sitemaps/schools-2.xml', 1],
    ]);
  });

  it('links every school from its district or state, every district from its state, every state from /schools/', () => {
    const files = build();
    const linked = new Map<string, Set<string>>();
    const written = new Set(HTML(files).map(([file]) => `/${file.replace(/index\.html$/u, '')}`));
    for (const [file, html] of HTML(files)) {
      for (const [, href = ''] of html.matchAll(/<a href="?([^">]+)"?>/gu)) {
        if (href.startsWith(ASK)) {
          // How to ask about one school: the lists and /about/ alone, not a school's own page.
          expect(file).toMatch(/^(?:schools|schools\/[a-z]{2}|about)\/index\.html$/u);
        } else if (href.endsWith('.txt')) {
          // The lists for tools, at the foot of /schools/ and on /about/, and a state's own on its page.
          expect(file).toMatch(/^(?:schools\/(?:[a-z]{2}\/)?|about\/)index\.html$/u);
          expect(files.has(href.slice(1)), href).toBe(true);
        } else if (href.startsWith('/schools/') || href.startsWith('/districts/')) {
          expect(written.has(href), `${file} ${href}`).toBe(true);
          const from = linked.get(href) ?? new Set<string>();
          from.add(`/${file.replace(/index\.html$/u, '')}`);
          linked.set(href, from);
        } else if (href === '/?how') {
          expect(file).toBe('snow-day-chance/index.html');
        } else if (file !== 'about/index.html') {
          // /about/'s own links: tests/about-page.test.ts.
          expect(href, file).toMatch(
            /^(?:\/|\/about\/|\/snow-day-chance\/|\/\?(?:school|district)=\w+|\/\?near|\/\?privacy|\/\?terms|\/favicon-32\.v2\.png|\/pages\/[0-9a-f]{6}\.css)$/u,
          );
        }
      }
    }
    for (const page of written) {
      if (page === '/schools/' || page === '/about/' || page === '/snow-day-chance/') continue;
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
