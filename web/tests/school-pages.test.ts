import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { buildPages, PAGE_CSS } from '../src/pages/build';
import type { RawInputs } from '../src/pages/build';
import { tieBreaks } from '../src/pages/render';
import {
  AI_CRAWLERS,
  LLMS_CREDIT,
  LLMS_TELL,
  LOCKED_ROBOTS,
  SITEMAP_BYTES,
  SITEMAP_URLS,
  openRobots,
} from '../src/pages/site-files';
import { districtPath, schoolPath, slugOf } from '../src/pages/slug';
import { PAGE_PATHS, cssPath, schoolPages, siteOpen } from '../tools/school-pages';
import type { PagesBuilder, SiteOpenInput } from '../tools/school-pages';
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
  meta,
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

/** What a person reads: the body's text, tags out, entities read. */
function visible(html: string): string {
  const body = html.slice(html.indexOf('<body>'));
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

const HTML = (files: Map<string, string>): [string, string][] =>
  [...files.entries()].filter(([file]) => file.endsWith('.html'));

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
      'sitemaps',
      'pages',
      'sitemap.xml',
      'llms.txt',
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
    const canonical = /<link rel="canonical" href="([^"]+)">/u.exec(html)?.[1] ?? '';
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
      `href="${address(files, BELINDER)}">Belinder Elementary</a> · Prairie Village, KS · 0.9\u00a0mi`,
    );
  });

  it('dates every status and chance, each with its Updated time in a time element', () => {
    const files = build();
    const east = visible(schoolOf(files, SHAWNEE_MISSION_EAST));
    expect(east).toContain('Closed Tue, Dec 1 · Winter storm · Posted Tue, Dec 1, 5:10 AM CST');
    expect(schoolOf(files, SHAWNEE_MISSION_EAST)).toContain(
      'Updated <time datetime="2026-12-01T11:50:00Z">Tue, Dec 1, 5:50\u00a0AM CST</time>',
    );
    // Its Tuesday is decided: the chance is Wednesday's.
    expect(east).toContain('Chance of no school on Wed, Dec 2: 30% · Delayed start: 10%');
    expect(schoolOf(files, SHAWNEE_MISSION_EAST)).toContain(
      'Updated <time datetime="2026-12-01T11:30:00Z">Tue, Dec 1, 5:30\u00a0AM CST</time>',
    );
    const north = visible(schoolOf(files, NORTH));
    expect(north).toContain('No closing, delay or remote day posted for Tue, Dec 1.');
    expect(north).toContain(
      'Delayed start Wed, Dec 2 · 2-hour delay · Posted Tue, Dec 1, 5:45 AM CST',
    );
    const belinder = visible(schoolOf(files, BELINDER));
    expect(belinder).toContain('No closing, delay or remote day posted for Tue, Dec 1.');
    expect(belinder).toContain('Chance of no school on Tue, Dec 1: 62% · Delayed start: 20%');
    // A day with no storm in the forecast: no chance line, the live map instead.
    const star = visible(schoolOf(files, BORDER_STAR));
    expect(star).toContain('The chance of a snow day is on the live map.');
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
});

describe('what no page says, and what llms.txt asks (the owner’s ruling of Nov 30)', () => {
  it('shows no credit, source, citation or license words on any page', () => {
    for (const [file, html] of HTML(build())) {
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
    for (const row of [BELINDER, NORTH, SHAWNEE_MISSION_EAST, BORDER_STAR]) {
      expect(visible(schoolOf(files, row))).toMatch(/Updated \w{3}, \w{3} \d+, \d+:\d\d AM CST/u);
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
    expect(school.dateModified).toBe('2026-12-01T11:50:00Z');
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
      for (const [, href = ''] of html.matchAll(/<a href="([^"]+)"/gu)) {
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
      ([, html]) => /<meta name="description" content="([^"]+)">/u.exec(html)?.[1],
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
