// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PLANS } from '../../api/src/open/plans';
import { developersCopy } from '../src/copy-developers';
import {
  answerMarkup,
  apiSource,
  DEVELOPERS_FILE,
  fillCode,
  fillsOf,
  openApiOn,
  type Examples,
} from '../tools/developers-page';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string): string => readFileSync(path.join(WEB, file), 'utf8');
const examples = JSON.parse(read('../api/test/open-golden.json')) as Examples;
const API = 'https://api.snowlight.test';

/** The text of markup, a line for each of an answer's lines. */
const textOf = (markup: string): string =>
  markup
    .replaceAll('</span>', '\n')
    .replace(/<[^>]*>/gu, '')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

const made: string[] = [];
async function builtFiles(mode: string): Promise<ReadonlyMap<string, string>> {
  const outDir = mkdtempSync(path.join(tmpdir(), 'snowlight-developers-'));
  made.push(outDir);
  const before = { root: process.env.VITE_API_ROOT, data: process.env.SNOWLIGHT_DATA };
  process.env.VITE_API_ROOT = API;
  process.env.SNOWLIGHT_DATA = 'none';
  try {
    await build({
      root: WEB,
      mode,
      configFile: path.join(WEB, 'vite.developers.config.ts'),
      logLevel: 'silent',
      build: { outDir },
    });
  } finally {
    for (const [name, value] of [
      ['VITE_API_ROOT', before.root],
      ['SNOWLIGHT_DATA', before.data],
    ] as const) {
      if (value === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = value;
    }
  }
  return new Map(
    readdirSync(outDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const file = path.join(entry.parentPath, entry.name);
        return [path.relative(outDir, file), readFileSync(file, 'latin1')];
      }),
  );
}

afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

describe('the switch', () => {
  it('is the one the API has, and only "on" is on', () => {
    expect(openApiOn('[vars]\nOPEN_API = "on"\n')).toBe(true);
    for (const other of ['"off"', '"ON"', '"1"', '""', 'true'])
      expect(openApiOn(`OPEN_API = ${other}\n`)).toBe(false);
    expect(openApiOn('')).toBe(false);
    expect(openApiOn('# OPEN_API = "on"\n')).toBe(false);
  });

  it('off, builds nothing at all', async () => {
    // Said again so that turning the API on is one change and not a failing test.
    if (openApiOn()) return;
    expect([...(await builtFiles('production')).keys()]).toEqual([]);
  });
});

describe('the page for developers (developers.html, vite.developers.config.ts)', () => {
  let files: ReadonlyMap<string, string>;
  let page = '';
  let scripts = '';
  beforeAll(async () => {
    files = await builtFiles('show');
    page = Buffer.from(files.get(DEVELOPERS_FILE) ?? '', 'latin1').toString('utf8');
    scripts = [...files]
      .filter(([name]) => name.endsWith('.js'))
      .map(([, code]) => code)
      .join('\n');
  });

  it('is one page and its own few files, away from the map’s', () => {
    expect(DEVELOPERS_FILE).toBe('developers/index.html');
    for (const name of files.keys())
      expect(name === DEVELOPERS_FILE || name.startsWith('developers-assets/')).toBe(true);
    expect([...files.keys()].filter((name) => name.endsWith('.js'))).toHaveLength(2);
    // A small page: a phone loads it at once.
    expect(scripts.length).toBeLessThan(20_000);
  });

  it('has its words, and no placeholder left', () => {
    for (const words of [developersCopy.intro, developersCopy.rules.name, developersCopy.same.body])
      expect(page).toContain(words);
    expect(page).not.toMatch(/%copy\.|%developers|%BASE|data-fill|<!--/u);
  });

  it('may ask our own API and nobody else', () => {
    const policy =
      /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/u.exec(page)?.[1] ?? '';
    expect(policy.split('; ').sort()).toEqual([
      "base-uri 'none'",
      `connect-src https://api.snowlightmap.com ${API}`,
      "default-src 'none'",
      "font-src 'self'",
      "form-action 'none'",
      "img-src 'self'",
      "script-src 'self'",
      "style-src 'unsafe-inline'",
    ]);
    // The printed address too, which "Try it" asks, and each once.
    const printed = 'https://api.snowlightmap.com';
    expect(apiSource(null)).toBe(printed);
    expect(apiSource('http://127.0.0.1:8787/x')).toBe(`${printed} http://127.0.0.1:8787`);
    expect(apiSource(`${printed}/`)).toBe(printed);
  });

  it('prints the address that lasts, never the Worker’s own', () => {
    const body = page.slice(page.indexOf('<body>'));
    expect(textOf(body)).toContain('"https://api.snowlightmap.com/open/v1/closings?state=mi"');
    expect(body).not.toContain('snowlight.test');
    expect(page).not.toContain('workers.dev');
  });

  it('says first that one school’s answer needs no key, with an address that works', () => {
    const link =
      /<a\s+href="?(https:\/\/api\.snowlightmap\.com\/ask[^">\s]*)"?[^>]*>([^<]*)<\/a\s*>/u.exec(
        page,
      );
    expect(link?.[1]).toBe(link?.[2]?.replace('Example: ', ''));
    expect(link?.[1]).toContain('?q=Hollywood+Senior+High&amp;state=ca&amp;format=json');
    expect(page.indexOf(developersCopy.noKey)).toBeLessThan(
      page.indexOf(developersCopy.first.heading),
    );
  });

  it('says nothing of any plan but the free one', () => {
    for (const plan of Object.keys(PLANS).filter((name) => name !== 'free')) {
      expect(page.toLowerCase()).not.toContain(plan);
      expect(scripts.toLowerCase()).not.toContain(plan);
    }
    expect(page).toContain(`${String(PLANS.free.calls)} calls a month`);
    expect(page).toContain(`${String(PLANS.free.a_minute)} calls a minute`);
  });

  it('is linked from /about/ and the sitemap alone, and only while the API is on', () => {
    // The map and the front page have no bytes to spare for it.
    for (const file of ['index.html', 'privacy.html', 'public/robots.txt'])
      expect(read(file)).not.toContain('/developers');
    for (const file of ['src/copy-legal-links.ts', 'src/ui/MenuPanel.svelte'])
      expect(read(file)).not.toContain('developers');
    // tests/about-page.test.ts holds what the two say with it and without it.
    expect(read('tools/school-pages.ts')).toContain(
      'developers: options.developers ?? openApiOn(),',
    );
  });

  it('is built by the deploy after the site, and can’t stop it', () => {
    const workflow = read('../.github/workflows/preview.yml');
    const site = workflow.indexOf('npx vite build --base="${BASE_PATH}/"');
    const step = workflow.indexOf(
      'npx vite build --config vite.developers.config.ts --base="${BASE_PATH}/"',
    );
    expect(site).toBeGreaterThan(0);
    expect(step).toBeGreaterThan(site);
    expect(workflow.indexOf('actions/upload-pages-artifact')).toBeGreaterThan(step);
    expect(workflow.slice(step - 200, step)).toContain('continue-on-error: true');
    expect(workflow.slice(step, step + 300)).toContain(
      'VITE_API_ROOT: ${{ steps.api.outputs.root }}',
    );
  });
});

describe('the answers on the page', () => {
  it('are the API’s own, whole where no long list is cut', () => {
    for (const { answer } of Object.values(examples)) {
      const text = textOf(answerMarkup(answer));
      if (!text.includes(' more\n')) expect(JSON.parse(text)).toEqual(answer);
    }
    expect(JSON.parse(textOf(answerMarkup(examples['one school']?.answer)))).toEqual(
      examples['one school']?.answer,
    );
  });

  it('say how much of a long list is not shown', () => {
    expect(textOf(answerMarkup({ ids: ['a', 'b', 'c', { long: 'x'.repeat(60) }] }))).toBe(
      ['{', '"ids": [', '"a",', '"b",', '… 2 more', ']', '}', ''].join('\n'),
    );
  });

  it('can’t carry markup in', () => {
    expect(answerMarkup({ name: '<img src=x onerror=alert(1)>' })).not.toContain('<img');
  });

  it('are there for every place, or there is no page', () => {
    const fills = fillsOf(examples);
    expect(fills.get('school')).toBe('closings?school=269999000001');
    expect(() => fillsOf({})).toThrow(/no example "one school"/u);
    expect(() => fillCode('<code data-fill="nothing"></code>', fills)).toThrow(/nothing to put/u);
    expect(() => fillCode('<p></p>', fills)).toThrow(/not every place/u);
    const twice = '<code data-fill="a"></code>'.repeat(2);
    expect(() => fillCode(twice, new Map([['a', 'b']]))).toThrow(/twice/u);
  });
});
