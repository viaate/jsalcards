/**
 * /about/ (src/pages/about.ts), the plain page that says what Snowlight is: its words read plainly,
 * each number on it is the code's own, its data for search engines names the site and its accounts,
 * people reach it from the front page's menu and the lists, and it is a change of the site only when
 * its words or its count of schools change.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { measure } from '../src/app/tests/plain-reading';
import { copy } from '../src/copy';
import { aboutCopy, aboutFormat } from '../src/copy-about';
import { developersCopy } from '../src/copy-developers';
import { developersKeysCopy } from '../src/copy-developers-keys';
import { frontLinksCopy } from '../src/copy-front-links';
import { buildPages } from '../src/pages/build';
import type { PagesSummary, RawInputs } from '../src/pages/build';
import { ACCOUNTS, LOGO_PATH } from '../src/pages/about';
import type { ChangesFile } from '../src/pages/changes';
import { LIST_GAP, PAGE_CSS } from '../src/pages/render';
import { PREDICTIONS_FRESH_MS } from '../src/data/school-day';
import { ASK, ASK_EXAMPLE, ASK_EXAMPLES, SITE, askAddress } from '../src/pages/slug';
import { NO_FIXES, detailsIndex, meta, shard } from './fixtures/school-pages';

const WEB = path.resolve(import.meta.dirname, '..');
const read = (file: string): string => readFileSync(path.join(WEB, '..', file), 'utf8');
const PAGE = 'about/index.html';
/** The National Weather Service is one name, read as one word (src/tests/copy-chance.test.ts). */
const READ_AS_ONE = ['National Weather Service', 'Washington, DC', 'Snowlight Map'] as const;

function build(over: Partial<RawInputs> = {}): {
  files: Map<string, string>;
  summary: PagesSummary;
} {
  const files = new Map<string, string>();
  const summary = buildPages(
    {
      meta: meta(),
      detailsIndex: detailsIndex(),
      shard: () => shard(),
      fixes: NO_FIXES,
      alike: [],
      css: '/pages/abc123.css',
      closings: null,
      predictions: null,
      standing: null,
      seen: null,
      builtAt: new Date('2026-12-28T12:00:00Z'),
      ...over,
    },
    (name, content) => files.set(name, content),
  );
  return { files, summary };
}

const html = (files: ReadonlyMap<string, string>): string => files.get(PAGE) ?? '';
const parse = (text: string): Document => new DOMParser().parseFromString(text, 'text/html');

/** Every line a visitor reads on the page: its paragraphs, a small build's count of schools too. */
const lines = [
  aboutCopy.what,
  aboutFormat.schools(118_364, 49),
  ...aboutCopy.closings.lines,
  ...aboutCopy.chance.lines,
  ...aboutCopy.find.lines,
  ...aboutCopy.tools.lines,
];

describe('the words of /about/', () => {
  it('reads at grade 8 or under a paragraph, 20 words a sentence', () => {
    for (const text of [...lines, aboutCopy.description]) {
      const { grade, longest } = measure(text, READ_AS_ONE);
      expect([text, grade === null || grade <= 8.5, longest <= 20]).toEqual([text, true, true]);
    }
  });

  it('says how often the lists are read as the reader does it (pipeline/snowlight/live/cadence.py)', () => {
    const cadence = read('pipeline/snowlight/live/cadence.py');
    expect(cadence).toContain('WINDOWS: Final = ((time(18), time(23)), (time(4), time(9)))');
    expect(cadence).toContain('BOOSTED: Final = timedelta(minutes=5)');
    expect(cadence).toContain('CALM_FLOOR: Final = timedelta(minutes=30)');
    const said = aboutCopy.closings.lines.join(' ');
    // Each source is read by the clock where it is (cadence.py in_window).
    expect(cadence).toContain('local = now.astimezone(ZoneInfo(zone)).time()');
    expect(said).toContain('every 5 minutes from 4 to 9 AM and from 6 to 11 PM local time.');
    expect(said).toContain('about every 30 minutes');
  });

  it('says only what is true of the whole site, its hand-set statuses and its Flights part included', () => {
    const said = lines.join(' ');
    // The admin sets a status by hand (docs/live.md, "Manual statuses"); a visitor cannot.
    expect(said).toContain('Visitors can’t send in closings, so Snowlight is not crowdsourced.');
    expect(said).not.toMatch(/nobody/iu);
    // The map's Flights shows airports in both states: it is their schools that are missing.
    const { airports } = JSON.parse(read('web/public/flights/airports.json')) as {
      airports: unknown;
    };
    const known = JSON.stringify(airports);
    for (const code of ['HNL', 'ANC']) expect(known).toContain(`"${code}"`);
    expect(said).toContain('Schools in Alaska and Hawaii are not on the map yet.');
    expect(said.match(/Alaska/gu)).toHaveLength(1);
  });

  it('names the accounts the posts go out from (docs/social.md, social/zernio/accounts.mjs)', () => {
    const accounts = read('social/zernio/accounts.mjs');
    for (const { service, name } of ACCOUNTS.filter(({ service }) => service !== 'X')) {
      expect(accounts, service).toContain(name.slice(1));
    }
    expect(read('docs/social.md')).toContain('@SnowlightMap');
  });
});

describe('the page /about/ (src/pages/about.ts)', () => {
  it('says what the site is, with the count of schools the directory has', () => {
    const { files, summary } = build();
    const doc = parse(html(files));
    expect(doc.title).toBe('What is Snowlight Map? | Snowlight');
    expect(doc.querySelector('meta[name=description]')?.getAttribute('content')).toBe(
      aboutCopy.description,
    );
    expect(doc.querySelector('h1')?.textContent).toBe(aboutCopy.heading);
    expect([...doc.querySelectorAll('h2')].map(({ textContent }) => textContent)).toEqual([
      aboutCopy.closings.heading,
      aboutCopy.chance.heading,
      aboutCopy.find.heading,
      aboutCopy.tools.heading,
      aboutCopy.accounts.heading,
    ]);
    const paragraphs = [...doc.querySelectorAll('main p')].map(({ textContent }) => textContent);
    expect(paragraphs).toContain(aboutFormat.schools(summary.schools, summary.states));
    for (const line of lines.filter((line) => !line.startsWith('The map has'))) {
      expect(paragraphs).toContain(line);
    }
    expect(aboutFormat.schools(118_364, 49)).toBe(
      'The map has 118,364 public and private schools in the 48 connected states and Washington, DC. Each school also gets a chance of a snow day.',
    );
    // No script, and no breadcrumb: it is under the front page alone.
    expect(doc.querySelectorAll('script:not([type="application/ld+json"])')).toHaveLength(0);
    expect(doc.querySelector('nav')).toBeNull();
  });

  it('names the site for a search engine: both its names, its mark and its own accounts', () => {
    const { files } = build();
    const doc = parse(html(files));
    const data = JSON.parse(
      doc.querySelector('script[type="application/ld+json"]')?.textContent ?? '',
    ) as unknown;
    const id = `${SITE}/#organization`;
    expect(data).toEqual({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'AboutPage',
          url: `${SITE}/about/`,
          publisher: { '@id': id },
          about: { '@id': id },
        },
        {
          '@type': 'Organization',
          '@id': id,
          name: copy.appName,
          alternateName: 'Snowlight Map',
          url: `${SITE}/`,
          logo: `${SITE}/icons/icon-512.v2.png`,
          sameAs: [
            'https://www.instagram.com/snowlightmap/',
            'https://www.tiktok.com/@snowlightmap',
            'https://x.com/SnowlightMap',
          ],
        },
      ],
    });
    const icon = readFileSync(path.join(WEB, 'public', LOGO_PATH));
    expect([icon.readUInt32BE(16), icon.readUInt32BE(20)]).toEqual([512, 512]);
  });

  it('links to the map, how it guesses, the schools by state and the accounts', () => {
    const { files } = build();
    const hrefs = [...parse(html(files)).querySelectorAll('main a')].map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toEqual([
      '/snow-day-chance/#how',
      '/snow-day-chance/',
      askAddress(ASK_EXAMPLE),
      '/',
      '/schools/',
      ASK,
      ...ASK_EXAMPLES.slice(1).map((question) => askAddress(question)),
      '/schools/ks/belinder-elementary-201164001521/',
      '/schools/ks/',
      '/schools/ks/names/be.txt',
      '/schools/ids/2011640.txt',
      '/sitemap.xml',
      '/llms.txt',
      ...ACCOUNTS.map(({ url }) => url),
    ]);
  });

  it('gives apps and other tools each plain page as a link that works, its whole address in words', () => {
    const { files } = build();
    const doc = parse(html(files));
    const rows = [...(doc.querySelector('#tools ~ ul')?.querySelectorAll('a') ?? [])];
    expect(rows).toHaveLength(9);
    for (const link of rows) {
      const href = link.getAttribute('href') ?? '';
      const address = href.startsWith('/') ? `${SITE}${href}` : href;
      expect(link.querySelector('small')?.textContent).toBe(address);
      // A link, never a pattern to fill in, and a file this very build wrote.
      expect(address).toMatch(/^https:\/\/[a-z./]+[\w./?=+-]*$/u);
      if (href.startsWith('/')) {
        expect(files.has(href.slice(1).replace(/\/$/u, '/index.html')), href).toBe(true);
      }
    }
    // How old what they say can be: what a build may say of a live file (lines.ts freshAt).
    expect(aboutCopy.tools.lines.join(' ')).toContain('at most 90 minutes older');
    expect(PREDICTIONS_FRESH_MS).toBe(90 * 60_000);
    // How the chance is made is told by a page that needs no script, at that place of it.
    expect(files.get('snow-day-chance/index.html')).toContain('<h2 id=how>');
  });

  it('is reached from the front page and the lists, never from a school’s or a district’s page', () => {
    const { files } = build();
    expect(read('web/index.html')).toContain('<a href="/about/">%copy.links.about%</a>');
    expect(frontLinksCopy.about).toBe('What is Snowlight Map?');
    const linking = [...files]
      .filter(([, text]) => text.includes('/about/'))
      .map(([name]) => name)
      .filter((name) => name.endsWith('.html') && name !== PAGE);
    expect(linking.sort()).toEqual([
      'schools/index.html',
      'schools/ks/index.html',
      'schools/mo/index.html',
      'snow-day-chance/index.html',
    ]);
    expect(files.get('llms.txt')).toContain(`](${SITE}/about/)`);
  });

  it('names the page for developers, and so does the sitemap, only once that page is built', () => {
    const off = build();
    const on = build({ developers: true });
    const other = [...on.files].filter(([name, text]) => off.files.get(name) !== text);
    expect(other.map(([name]) => name).sort()).toEqual([PAGE, 'sitemaps/hubs-1.xml']);
    expect([...off.files].filter(([, text]) => text.includes('/developers/'))).toEqual([]);
    const doc = parse(html(on.files));
    const link = doc.querySelector('main a[href="/developers/"]');
    expect(link?.textContent).toContain(developersKeysCopy.make);
    expect([...doc.querySelectorAll('h2')].at(-1)?.textContent).toBe(developersCopy.title);
    const { grade, longest } = measure(developersCopy.intro, READ_AS_ONE);
    expect([grade === null || grade <= 8.5, longest <= 20]).toEqual([true, true]);
    expect(on.files.get('sitemaps/hubs-1.xml')).toContain(
      `<url><loc>${SITE}/about/</loc></url>\n<url><loc>${SITE}/developers/</loc></url>`,
    );
    // A link that appears is a change of the page.
    let kept: ChangesFile | null = null;
    build({
      keep: (file) => {
        kept = file;
      },
    });
    const later = { seen: kept, builtAt: new Date('2026-12-29T12:00:00Z') };
    expect(html(build(later).files)).not.toContain('dateModified');
    expect(html(build({ ...later, developers: true }).files)).toContain('dateModified');
  });

  it('gives the lists’ fourth link its space on the lists, so no school’s page changes for it', () => {
    const { files } = build();
    const footers = new Map(
      [...files]
        .filter(([name]) => name.endsWith('/index.html'))
        .map(([name, text]) => [name, /<footer[^>]*>/u.exec(text)?.[0]]),
    );
    const lists = [
      PAGE,
      'snow-day-chance/index.html',
      'schools/index.html',
      'schools/ks/index.html',
      'schools/mo/index.html',
    ];
    for (const [name, footer] of footers) {
      expect(footer, name).toBe(
        lists.includes(name) ? `<footer style="gap:${LIST_GAP}">` : '<footer>',
      );
    }
    // The shared sheet, whose name is on every page, has no word of it.
    expect(PAGE_CSS).not.toContain(LIST_GAP);
  });

  it('is dated only when its words or its count of schools changed', () => {
    let kept: ChangesFile | null = null;
    const keep = (file: ChangesFile): void => {
      kept = file;
    };
    const lastmod = (files: ReadonlyMap<string, string>): string | undefined =>
      new RegExp(`<loc>${SITE}/about/</loc>(?:<lastmod>([^<]+)</lastmod>)?`, 'u').exec(
        files.get('sitemaps/hubs-1.xml') ?? '',
      )?.[1];
    // Seen first: no date. The same again a day later: none either.
    expect(lastmod(build({ keep }).files)).toBeUndefined();
    const later = new Date('2026-12-29T12:00:00Z');
    const same = build({ seen: kept, builtAt: later, keep });
    expect(lastmod(same.files)).toBeUndefined();
    expect(html(same.files)).not.toContain('dateModified');
    // Other words, or another count, than the last build saw: the day of this build, on the page too.
    const record = kept as ChangesFile | null;
    const [status, chance] = record?.pages.about ?? [null, null];
    const other = {
      schema_version: 1,
      pages: { ...record?.pages, about: [status, chance, 'other', 0] },
    };
    const changed = build({ seen: other, builtAt: later });
    expect(lastmod(changed.files)).toBe('2026-12-29T12:00:00Z');
    expect(html(changed.files)).toContain('"dateModified":"2026-12-29T12:00:00Z"');
  });
});
