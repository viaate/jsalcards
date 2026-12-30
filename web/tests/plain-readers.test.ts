/**
 * What the site gives a reader that runs no script and keeps a page's words alone, as the fetch
 * tools of AI assistants do: every kind of page has words of its own in its markup, the front page
 * names the ways to find a school, and the page for a wrong address finds the school that was
 * meant. The school pages are built over a made-up directory (fixtures/made-up.ts).
 */
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import indexHtml from '../index.html?raw';
import { copy } from '../src/copy';
import { aboutCopy } from '../src/copy-about';
import { findCopy, findFormat } from '../src/copy-pages';
import { ANSWER_FRESH_MS } from '../src/data/answer';
import { frontLinksCopy } from '../src/copy-front-links';
import { waitlistCopy } from '../src/copy-waitlist';
import { buildPages } from '../src/pages/build';
import type { PagesSummary } from '../src/pages/build';
import { NOT_FOUND_FINDER, NOT_FOUND_SCRIPT } from '../src/pages/site-files';
import { ASK_EXAMPLE, askAddress } from '../src/pages/slug';
import { pageCopy, renderHtmlCopy } from '../tools/html-copy';
import { idsOf, madeInputs } from './fixtures/made-up';
import type { World } from './fixtures/made-up';

/** Made-up districts and schools of Kansas (ids 20…) and Missouri (29…), and private schools. */
const WORLD: World = {
  districts: [
    { id: '2000001', name: 'Alder Valley' },
    { id: '2000002', name: 'Birch Creek Unified' },
    { id: '2900003', name: 'Cedar Falls' },
  ],
  schools: [
    { name: 'Alder Valley High', district: 0 },
    { name: 'Alder Valley Elementary', district: 0 },
    { name: 'Maple Elementary', district: 0, city: 'Easton' },
    { name: 'Maple Elementary', district: 1, city: 'Weston' },
    { name: 'The Quill School', district: 1 },
    { name: 'Quarry Hill Middle', district: 1 },
    { name: 'Quarry Lake Middle', district: 1 },
    { name: 'Quarry Road Middle', district: 1 },
    { name: 'Quarry Bridge Middle', district: 1 },
    { name: 'Quarry Park Middle', district: 1 },
    { name: 'Quarry Point Middle', district: 1 },
    { name: 'Cedar Falls High', district: 2 },
    { name: 'Fern Hollow Academy', district: null },
  ],
};
const MORNING = '2026-12-01T12:10:00Z';
const TODAY = '2026-12-01';

const files = new Map<string, string>();
const summary: PagesSummary = buildPages(
  madeInputs(WORLD, MORNING, { [TODAY]: [{ school: 0, status: 0 }] }),
  (file, text) => files.set(file, text),
);
const fileOf = (path: string): string => files.get(path.slice(1)) ?? '';
const pathOf = (name: string): string => {
  const page = new RegExp(`/${name.toLowerCase().replaceAll(' ', '-')}-[^/-]+/index\\.html$`, 'u');
  const file = [...files.keys()].find((each) => page.test(each));
  if (file === undefined) throw new Error(`no page of ${name}`);
  return `/${file.replace(/index\.html$/u, '')}`;
};

/** The front page as the open site serves it: its words in, the waitlist's part left out. */
const front = renderHtmlCopy(
  indexHtml,
  pageCopy(copy, waitlistCopy, undefined, frontLinksCopy),
).replace(/<!-- waitlist:on:start -->[\s\S]*?<!-- waitlist:on:end -->/gu, '');

/** What takes no part in a page's own words. */
const LEFT_OUT = 'script, style, noscript, template, svg, header, footer, nav';

/** The small reader: a page's own markup, no script run, without what is around the words. */
function read(html: string): HTMLElement {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  for (const element of body.querySelectorAll(LEFT_OUT)) element.remove();
  return body;
}

const count = (text: string): number =>
  (text.match(/[\p{L}\p{N}][\p{L}\p{N}’'.,:/-]*/gu) ?? []).length;

/** The words of a page, and those of its sentences: its paragraphs' alone, no list of links. */
function wordsOf(html: string): { all: number; said: number } {
  const body = read(html);
  const said = [...body.querySelectorAll('p')].map((p) => p.textContent).join('\n');
  return { all: count(body.textContent), said: count(said) };
}

describe('the words a plain reader gets', () => {
  // Words in all, and in sentences; the front page and /schools/ had some twenty and none.
  const KINDS: readonly (readonly [kind: string, html: () => string, all: number, said: number])[] =
    [
      ['the front page', () => front, 120, 110],
      ['/about/', () => fileOf('/about/index.html'), 200, 150],
      ['/ai-search/', () => fileOf('/ai-search/index.html'), 1000, 700],
      ['/snow-day-chance/', () => fileOf('/snow-day-chance/index.html'), 250, 200],
      ['/schools/', () => fileOf('/schools/index.html'), 90, 80],
      ['a state', () => fileOf('/schools/ks/index.html'), 30, 10],
      ['a state’s private schools', () => fileOf('/schools/ks/private/index.html'), 12, 5],
      ['a district', () => fileOf(`${pathOf('Alder Valley')}index.html`), 60, 20],
      ['a school', () => fileOf(`${pathOf('Alder Valley High')}index.html`), 60, 20],
      ['the page for a wrong address', () => fileOf('/404.html'), 80, 20],
    ];
  it.each(KINDS)('%s has words of its own', (_kind, html, all, said) => {
    const words = wordsOf(html());
    expect(words.all).toBeGreaterThanOrEqual(all);
    expect(words.said).toBeGreaterThanOrEqual(said);
  });

  it('a list by name, a list by id and the guide say what they are in plain text', () => {
    expect(count(fileOf('/schools/ks/names/al.txt'))).toBeGreaterThan(30);
    expect(count(fileOf('/schools/ids/2000001.txt'))).toBeGreaterThan(50);
    expect(count(fileOf('/llms.txt'))).toBeGreaterThan(700);
  });
});

describe('the front page for a reader that runs no script (index.html .plain-words)', () => {
  /** The whole page, its scripts and its bar with it (`read` leaves them out). */
  const whole = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
  const page = whole(front);
  const all = page.querySelector('#words');
  const words = all?.querySelector('.plain-words');
  const said = (all?.textContent ?? '').replace(/\s+/gu, ' ');
  const links = [...(all?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href') ?? '');

  it('says what the site is, how often it looks, and what a chance is made from', () => {
    expect(said).toContain('free live map of school closings');
    expect(said).toContain('covers public and private schools');
    expect(said).toContain('every five minutes in the morning and the evening');
    expect(said).toContain('the websites of news stations, school systems and states');
    expect(said).toContain('weather alerts, the forecast and past');
    // The same facts as /about/, in fewer words.
    expect(aboutCopy.closings.lines.join(' ')).toMatch(
      /every 5 minutes .* about every 30 minutes/u,
    );
    expect(aboutCopy.closings.lines[0]).toMatch(/^News stations, school systems and states post/u);
    expect(aboutCopy.chance.lines[1]).toMatch(
      /alerts and the National Weather Service .* past win/u,
    );
  });

  it('says right after the answer how to ask about one school, with a link that works', () => {
    const [ask] = words?.querySelectorAll('p') ?? [];
    const text = (ask?.textContent ?? '').replace(/\s+/gu, ' ').trim();
    expect(text).toContain(
      'To check one school, district, town or ZIP code, open https://api.snowlightmap.com/ask?q= with its name and state at the end',
    );
    const example = 'https://api.snowlightmap.com/ask?q=Hollywood+Senior+High+Los+Angeles+CA';
    expect(text.endsWith(example)).toBe(true);
    expect(ask?.querySelector('a')?.getAttribute('href')).toBe(example);
    expect(words?.firstElementChild).toBe(ask);
  });

  it('leads on by links that are read without a script', () => {
    expect(said).toContain('pick its state, then its district');
    expect(links).toEqual([
      askAddress(ASK_EXAMPLE),
      '/about/#chance',
      '/snow-day-chance/',
      '/schools/',
    ]);
    // "How Snowlight guesses" in the menu is the front page again to such a reader.
    expect(fileOf('/about/index.html')).toMatch(
      new RegExp(`<h2 id="?chance"?>${aboutCopy.chance.heading}</h2><p>The chance is `, 'u'),
    );
    expect(links).not.toContain('/?how');
  });

  it('has a class no part of the app has, so its style touches nothing else', () => {
    const sources = import.meta.glob<string>('../src/**/*.{svelte,ts}', {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    for (const [file, source] of Object.entries(sources)) {
      if (/copy-front-links|pages\/build/u.test(file)) continue;
      expect(source.includes('plain-words'), file).toBe(false);
    }
  });

  it('is one part of the page for everyone, what is for other tools out of every snippet and gone where scripts run', () => {
    expect(page.querySelectorAll('h1')).toHaveLength(1);
    expect(page.querySelector('h1')?.textContent.replace(/\s+/gu, ' ').trim()).toBe(
      'Snowlight: School closings and snow day chances',
    );
    expect(all?.closest('[data-static-shell], #app')).toBeNull();
    expect(all?.querySelector('h2')?.textContent).toBe('Is your school closed today or tomorrow?');
    // The build's answer goes in the marker's place (tools/front-answer.ts), above all of that.
    expect(front).toMatch(
      /<section id="words">\s*<h2>[^<]*<\/h2>\s*<!-- answer -->\s*<div class="plain-words"/u,
    );
    // Alone out of a snippet: the answer is what a search shows best.
    expect(words?.hasAttribute('data-nosnippet')).toBe(true);
    expect(all?.closest('[data-nosnippet]')).toBeNull();
    expect(all?.querySelector('h2 + div')).toBe(words);
    expect(all?.querySelectorAll('div')).toHaveLength(1);
  });

  /** Runs the script after the words at `now`, over a page with `answer` in it. */
  function guarded(answer: string, now: string): Element | null {
    const served = whole(front.replace('<!-- answer -->', answer));
    const script = served.querySelector('#words + script')?.textContent ?? '';
    runInNewContext(script, {
      document: served,
      location: { hash: '' },
      Date: Object.assign((): string => '', { now: () => Date.parse(now), parse: Date.parse }),
    });
    return served.querySelector('#words');
  }

  it('is for a screen reader where scripts run, its answer gone once it is too old to be true', () => {
    const answer = '<p data-at=2026-12-08T11:40Z>Closed today: <a href="/x/">X</a>.</p>';
    const fresh = guarded(answer, '2026-12-08T13:10:00Z');
    expect(fresh?.className).toBe('sr-only');
    expect(fresh?.querySelector('.plain-words')).toBeNull();
    expect(fresh?.querySelector('[data-at]')?.textContent).toBe('Closed today: X.');
    // Later, or the next day from the service worker's copy: nothing of it is left but its place.
    for (const now of ['2026-12-08T13:10:01Z', '2026-12-09T11:40:00Z']) {
      const old = guarded(answer, now);
      expect(old?.querySelector('[data-at]')?.textContent, now).toBe('');
      expect(old?.textContent).toContain('To find a school');
    }
    // The site with no school pages has no answer, and the script nothing to do with one.
    expect(guarded('', '2026-12-08T11:41:00Z')?.className).toBe('sr-only');
    // The same limit as the counts' (src/data/answer.ts).
    expect(ANSWER_FRESH_MS).toBe(54e5);
  });
});

describe('how to find a school, at the foot of /schools/', () => {
  it('links one school’s page and the list its name is in, both there', () => {
    const page = read(fileOf('/schools/index.html'));
    expect([...page.querySelectorAll('h2')].at(-1)?.textContent).toBe(findCopy.heading);
    const links = [...page.querySelectorAll('h2 ~ ul')].at(-1)?.querySelectorAll('a') ?? [];
    // The example every page of the site uses is not in this directory, so its first school is it.
    expect([...links].map((a) => [a.getAttribute('href'), a.textContent])).toEqual([
      [pathOf('Alder Valley High'), 'Alder Valley High, Exampleton'],
      ['/schools/ks/names/al.txt', findFormat.listIn('Kansas', 'al')],
      ['/llms.txt', findCopy.guide],
    ]);
    expect(fileOf(`${pathOf('Alder Valley High')}index.html`)).not.toBe('');
    expect(fileOf('/schools/ks/names/al.txt')).toContain('Alder Valley High');
  });
});

describe('a private school’s id file (src/pages/site-files.ts idLists)', () => {
  it('is there with its letter small too, the same file; a public school’s once', () => {
    const id = idsOf(WORLD)[12] ?? '';
    expect(id).toBe('A9900012');
    const text = fileOf('/schools/ids/A9900.txt');
    expect(text).toContain(`${id} | Fern Hollow Academy | `);
    expect(fileOf('/schools/ids/a9900.txt')).toBe(text);
    expect(summary).toMatchObject({
      idFiles: 4,
      idCopies: 1,
      idCopyBytes: new TextEncoder().encode(text).length,
    });
  });
});

/** Runs the finder of the page for a wrong address at `pathname`, over the made-up site's files. */
async function finds(
  pathname: string,
): Promise<{ went: string | null; offered: string[]; heading: string }> {
  let went: string | null = null;
  const page = new DOMParser().parseFromString(fileOf('/404.html'), 'text/html');
  const ran: unknown = runInNewContext(fileOf(NOT_FOUND_FINDER), {
    document: page,
    DOMParser,
    URL,
    location: {
      pathname,
      href: `https://snowlightmap.com${pathname}`,
      replace: (to: string) => {
        went = to;
      },
    },
    fetch: (path: string) => {
      // Its own site's files alone, and nothing of the address but the folder and the list.
      expect(path).toMatch(
        /^\/schools\/(?:[a-z]{2}\/(?:names\/[a-z0-9]+\.txt)?|ids\/[A-Z0-9]+\.txt)$/u,
      );
      const text = files.get(path.endsWith('/') ? `${path.slice(1)}index.html` : path.slice(1));
      return Promise.resolve({ ok: text !== undefined, text: () => Promise.resolve(text ?? '') });
    },
  });
  await ran;
  return {
    went,
    offered: [...page.querySelectorAll('h1 + [role="status"] a')].map(
      (a) => a.getAttribute('href') ?? '',
    ),
    heading: page.querySelector('h1 + [role="status"] h2')?.textContent ?? '',
  };
}

describe('the page for a wrong address finds the page that was meant (notFoundFinder)', () => {
  it.each([
    ['a school’s name without its id', '/schools/ks/alder-valley-high/', 'Alder Valley High'],
    ['with no slash at its end', '/schools/ks/alder-valley-high', 'Alder Valley High'],
    ['with a wrong id', '/schools/ks/alder-valley-high-200000199999/', 'Alder Valley High'],
    ['in capitals', '/Schools/KS/Alder-Valley-High/', 'Alder Valley High'],
    ['under the state’s whole name', '/schools/kansas/alder-valley-high/', 'Alder Valley High'],
    ['a name that starts with "The"', '/schools/ks/the-quill-school/', 'The Quill School'],
    ['a private school’s', '/schools/ks/fern-hollow-academy/', 'Fern Hollow Academy'],
    ['a district’s name', '/districts/ks/birch-creek-unified/', 'Birch Creek Unified'],
    ['a district’s under its state’s name', '/districts/missouri/cedar-falls/', 'Cedar Falls'],
  ])('goes straight to the page of %s', async (_what, asked, name) => {
    expect(await finds(asked)).toEqual({ went: pathOf(name), offered: [], heading: '' });
  });

  it.each([
    ['/schools/missouri/', '/schools/mo/'],
    ['/schools/MO/', '/schools/mo/'],
    ['/schools/Kansas', '/schools/ks/'],
    ['/schools/KS/private/', '/schools/ks/private/'],
  ])('goes from %s to %s', async (asked, to) => {
    expect((await finds(asked)).went).toBe(to);
  });

  it('offers the likely ones where the name is not exact, or more than one has it', async () => {
    // Without its "The" it is not exactly the name, but it is found.
    expect(await finds('/schools/ks/quill-school/')).toEqual({
      went: null,
      offered: [pathOf('The Quill School')],
      heading: findCopy.meanOne,
    });
    expect((await finds('/schools/ks/alder-valley-senior-high-school/')).offered[0]).toBe(
      pathOf('Alder Valley High'),
    );
    const maples = await finds('/schools/ks/maple-elementary/');
    expect(maples.went).toBeNull();
    expect(maples.offered).toHaveLength(2);
    expect(maples.heading).toBe(findCopy.mean);
    // Never more than five: six here start alike.
    expect((await finds('/schools/ks/quarry-middle/')).offered).toHaveLength(5);
  });

  it('offers a school of that name, and does not go to it, where it may be another one', async () => {
    const alder = pathOf('Alder Valley High');
    // An id of another district: a school that is gone, or one of another town.
    for (const id of ['299999900001', '2999999']) {
      const { went, offered } = await finds(`/schools/ks/alder-valley-high-${id}/`);
      expect([went, offered[0]]).toEqual([null, alder]);
    }
    // "Alder Valley High" and "Alder Valley High School" in two towns.
    const list = 'schools/ks/names/al.txt';
    const own = files.get(list) ?? '';
    const twin = '/schools/ks/alder-valley-high-school-200000300099/';
    // With something posted, after its page.
    files.set(
      list,
      `${own}Alder Valley High School | Quenby | 9–12 | Public | ${twin} | Closed today\n`,
    );
    try {
      const { went, offered } = await finds('/schools/ks/alder-valley-high/');
      expect(went).toBeNull();
      expect(offered.slice(0, 2).sort()).toEqual([alder, twin].sort());
    } finally {
      files.set(list, own);
    }
  });

  it('goes by a right id where the state is named or the address ends in .html', async () => {
    const alder = pathOf('Alder Valley High');
    const id = /\d{12}/u.exec(alder)?.[0] ?? '';
    expect((await finds(`/schools/kansas/alder-valley-high-${id}/`)).went).toBe(alder);
    expect((await finds(`/schools/ks/alder-valley-high-${id}.html`)).went).toBe(alder);
  });

  it('stays, and offers nothing, where nothing is like it or the address is none of ours', async () => {
    for (const asked of [
      '/schools/ks/zzyzx-prep/',
      '/schools/atlantis/alder-valley-high/',
      '/schools/ks/names/al.txt',
      '/alder-valley-high/',
      '/schools/',
      '/%E0%A4%A',
    ]) {
      expect(await finds(asked), asked).toEqual({ went: null, offered: [], heading: '' });
    }
  });

  it('leaves a right id to the page’s first script, so only one of the two goes', async () => {
    const id = idsOf(WORLD)[0] ?? '';
    expect(fileOf('/404.html')).toContain(
      `<script>${NOT_FOUND_SCRIPT}</script><script src="${NOT_FOUND_FINDER}" defer></script>`,
    );
    expect((await finds(`/schools/ks/some-other-name-${id}/`)).went).toBeNull();
  });

  it('is small, and calls no other site', () => {
    const script = fileOf(NOT_FOUND_FINDER);
    expect(script.length).toBeLessThan(8_000);
    expect(script).not.toMatch(/https?:|sendBeacon|XMLHttpRequest|localStorage|cookie/u);
  });
});
