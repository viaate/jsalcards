/**
 * The scripts of the school and district pages (tools/page-takeover.ts): what they take from the
 * built front page, and what the takeover does with it (src/pages/takeover.ts), here in jsdom with a
 * made-up page; e2e/school-pages.spec.ts opens the built pages in a browser.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { placeShown, servedPage, startPageLink } from '../src/app/page-link';
import { STATUS_KEYS } from '../src/copy';
import type { StatusKey } from '../src/copy';
import { postLine } from '../src/pages/posted';
import { lasting, ownDay, takeOver, textOnly } from '../src/pages/takeover';
import type { Front } from '../src/pages/takeover';
import { startPage } from '../src/pages/takeover-start';
import { ANSWER_MARK } from '../tools/front-answer';
import {
  frontParts,
  openerFunction,
  openerHere,
  scriptsHere,
  startFiles,
} from '../tools/page-takeover';

/** A front page as the build leaves it: a piece of each kind index.html has. */
const FRONT = [
  '<!doctype html>\n<html lang="en" data-accounts>\n<head>',
  '<meta charset="utf-8" /><script data-get-redirect>go()</script>',
  '<meta name="viewport" content="width=device-width, viewport-fit=cover" />',
  '<title>The map &amp; all</title><meta name="description" content="See &quot;it&quot;." />',
  '<script>if(!location.search)own.setAttribute("data-front","")</script>',
  '<meta property="og:title" content="A" /><meta name="twitter:card" content="b" />',
  '<script type="application/ld+json">{}</script>',
  '<link rel="icon" href="/i.png" /><link rel="manifest" href="/m.webmanifest" />',
  '<meta name="theme-color" content="#000000" /><style>#app { color: red }</style>',
  '<script type="application/json" id="sl-themes">{}</script>',
  '<script>theme()</script><script>window.snowlightLost=mode</script>',
  "<script>snowlightOpener=import('/assets/opener-1.js')</script>",
  '<script type="module" crossorigin src="/assets/index-1.js"></script>',
  '<link rel="stylesheet" crossorigin href="/assets/index-1.css">',
  '</head>\n<body>\n<div id="app"><main data-static-shell></main></div>',
  `<section id="words"><h2>In words</h2>${ANSWER_MARK}<div class="plain-words" data-nosnippet><p>By name</p></div><p>What it is.</p></section>`,
  "<script>words.querySelector('div').remove()</script>",
  '</body>\n</html>\n',
].join('\n');

describe('the front page, taken apart', () => {
  it('gives its head, its body, its names and its first script, and leaves what a page has of its own', () => {
    const parts = frontParts(FRONT);
    expect(parts).toMatchObject({
      attributes: [['data-accounts', '']],
      viewport: 'width=device-width, viewport-fit=cover',
      title: 'The map & all',
      description: 'See "it".',
      app: '/assets/index-1.js',
      opener: "snowlightOpener=import('/assets/opener-1.js')",
      scripts: ['theme()', 'window.snowlightLost=mode'],
      body: '<div id="app"><main data-static-shell></main></div>',
      // The map in words, for a page with scripts, its answer still to come.
      words:
        '<section id="words" class="sr-only"><h2>In words</h2><p data-at></p><p>What it is.</p></section>',
    });
    expect(parts.head).toBe(
      '<link rel="manifest" href="/m.webmanifest" /><meta name="theme-color" content="#000000" /><style>#app { color: red }</style><script type="application/json" id="sl-themes">{}</script><link rel="stylesheet" crossorigin href="/assets/index-1.css">',
    );
  });

  it('reads the page as the build makes it small: names bare, no quotes, no closing slash', () => {
    const small = FRONT.replace(/<!doctype html>\n/u, '<!doctype html>')
      .replace(/="([^"\s=<>]+)"/gu, '=$1')
      .replaceAll(' />', '>');
    expect(small).toContain('<section id=words>');
    const { app, viewport, words } = frontParts(small);
    expect([app, viewport]).toEqual([
      '/assets/index-1.js',
      'width=device-width, viewport-fit=cover',
    ]);
    expect(words).toContain('<p data-at></p>');
    expect(words).not.toContain('By name');
  });

  it('knows the words index.html has today, and leaves the ones for a reader with no script out', () => {
    const today = /<section id="words">[\s\S]*?<\/script>/u.exec(
      readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8'),
    )?.[0];
    const { words, body } = frontParts(
      FRONT.replace(/<section id="words">[\s\S]*?<\/script>/u, () => today ?? 'no words'),
    );
    expect(today).toContain('%copy.links.ask%');
    expect(words).not.toContain('%copy.links.ask%');
    expect(words).not.toContain('plain-words');
    for (const kept of ['answerHeading', 'what', 'chancePage', 'find'])
      expect(words).toContain(`%copy.links.${kept}%`);
    expect(body).not.toContain('%copy.links.');
  });

  it('stops the build at a piece it does not know, in place of leaving it out', () => {
    const add = (piece: string): string => FRONT.replace('</head>', `${piece}</head>`);
    expect(() => frontParts(add('<script src="/new.js"></script>'))).toThrow(/unknown script/u);
    expect(() => frontParts(add('<script>a()</script>'))).toThrow(/or a script/u);
    expect(() => frontParts(add('<base href="/">'))).toThrow(/index\.html’s head has/u);
    expect(() => frontParts(add('<link rel="canonical" href="/">'))).toThrow(/waitlist/u);
    expect(() => frontParts(FRONT.replace('</body>', '<script>a()</script></body>'))).toThrow(
      /body/u,
    );
    expect(() => frontParts(FRONT.replace(ANSWER_MARK, ''))).toThrow(/words/u);
    expect(() => frontParts(FRONT.replace('.remove()', '.hidden=true'))).toThrow(/words/u);
    expect(() => frontParts('<p>Hello</p>')).toThrow(/not the page/u);
  });

  it('adds a kept theme’s style sheet to a page long read, where the front page writes it', () => {
    const [first, second] = scriptsHere(["document.write('<link>')", 'other()']);
    expect(first).toBe("document.head.insertAdjacentHTML('beforeend','<link>')");
    expect(second).toBe('other()');
    expect(() => scriptsHere(['other()'])).toThrow(/writes/u);
    expect(() => scriptsHere(['document.write(1);document.write(2)'])).toThrow(/writes/u);
  });

  it('finds the files the app starts with by the opener’s list, each before what needs it', () => {
    const built: Record<string, string> = {
      '/assets/url-store-aaaaaaaa.js': 'import{a}from"./url-bbbbbbbb.js";',
      '/assets/url-bbbbbbbb.js': '',
      '/assets/boot-cccccccc.js': 'import"./files-dddddddd.js";import{b}from"./index-eeeeeeee.js";',
      '/assets/copy-format-hhhhhhhh.js': '',
      '/assets/files-dddddddd.js': 'import{a}from"./url-bbbbbbbb.js"',
    };
    const files = (list: string): readonly string[] =>
      startFiles(list, '/assets/opener-1.js', (address) => built[address] ?? '');
    const list =
      '`url-store-aaaaaaaa.js boot-cccccccc.js copy-format-hhhhhhhh.js DetailPanel-ffffffff.js`';
    expect(files(list).map((file) => file.slice(8, -12))).toEqual([
      'url',
      'url-store',
      'files',
      'boot',
      'copy-format',
    ]);
    expect(() => files('`boot-cccccccc.js`')).toThrow(/url-store/u);
    expect(() => files(`${list} boot-gggggggg.js`)).toThrow(/2 files of boot/u);
  });

  it('carries the opener’s code where the head’s line asked for its file', () => {
    expect(openerHere('snowlightOpener=import(`/assets/o.js`).then(a)')).toEqual({
      file: '/assets/o.js',
      line: 'snowlightOpener=Promise.resolve().then(snowlightOpenerHere).then(a)',
    });
    const made = openerFunction(
      'const a=1,b=import.meta.url;export{a as start,b};',
      '/assets/o.js',
    );
    const location = { href: 'https://snow.test/schools/ks/x/' };
    const given = runInNewContext(`(${made})()`, { URL, location }) as { start: number; b: URL };
    expect(given.start).toBe(1);
    expect(given.b.href).toBe('https://snow.test/assets/o.js');
    expect(() => openerFunction('import{a}from"./b.js";export{a};', '/o.js')).toThrow(/carry/u);
  });
});

describe('the map’s takeover of a page', () => {
  const PAGE = '/schools/ks/wrenwood-hill-school-201164001574/';
  const front: Front = {
    attributes: [['data-accounts', '']],
    viewport: 'width=device-width, viewport-fit=cover',
    head: '<style data-of="front">#app{color:red}</style><meta name="theme-color" content="#000">',
    body: '<div id="app"><main data-static-shell></main></div>',
    words: '<section id="words" class="sr-only"><p data-at></p></section>',
    title: 'The map',
    description: 'The country.',
    app: '/assets/index-1.js',
  };
  const BUSY =
    '<aside class="detail" aria-busy="true" tabindex="-1"><h2>Wrenwood Hill School</h2></aside>';
  let answer: () => void = () => undefined;
  const lost = vi.fn((error?: unknown): never => {
    throw error;
  });

  /** Opens the page, `dated` with the time its status is as of, as every page is that says its day. */
  function open(address = PAGE, dated = false): void {
    history.replaceState(null, '', address);
    document.head.innerHTML =
      '<meta name=viewport content="width=device-width"><title>Its page</title><meta name=description content="Its words"><link rel=canonical href="https://snowlightmap.com/schools/ks/wrenwood-hill-school-201164001574/"><link rel=stylesheet href=/pages/a.css>';
    document.body.innerHTML =
      '<header><a href=/>Snowlight</a></header><div data-nosnippet>Page built</div><main data-live="3,1"><h1>Wrenwood Hill School</h1><p>Public school</p><p>It is closed.</p><h2>Latest status</h2><ul><li>Closed</li></ul><h2>Snow day chance</h2><p>60%</p><h2>Past winters</h2><h3>Snow</h3><p>Rare here</p><h2>About the school</h2><dl><dt>County</dt><dd>Alder</dd></dl></main><footer><a href=/schools/>Schools by state</a> · <a href=/>Live map</a> · <a href=/?privacy>Privacy</a></footer>';
    if (dated) document.querySelector('main ul')?.insertAdjacentHTML('afterend', AT);
    window.snowlightLost = lost;
    window.snowlightOpen = {
      answered: new Promise<void>((resolve) => {
        answer = resolve;
      }),
    } as unknown as NonNullable<typeof window.snowlightOpen>;
    takeOver({ front, scripts: [], live: '/pages/live.js', renew: '/pages/renew.js' });
  }
  const AT = '<p class=at>Updated <time datetime=2026-12-01T11:42:00Z>5:42 AM</time></p>';
  const GL = { getExtension: () => null };
  const scripts = (): string[] =>
    [...document.head.querySelectorAll('script')].map((each) => each.getAttribute('src') ?? '');
  const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
  const mount = (panel: string): void => {
    const app = document.querySelector('#app');
    if (app !== null) app.innerHTML = `<main></main>${panel}`;
  };

  beforeEach(() => {
    vi.stubGlobal('scrollTo', vi.fn());
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('<p>the page now</p>'))),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    lost.mockClear();
    history.replaceState(null, '', '/');
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    delete window.snowlightPage;
    delete window.snowlightOpen;
  });

  it('keeps the text up, whole, until the panel says its answer, then changes places in one step', async () => {
    open();
    expect(scripts()).toEqual(['/assets/index-1.js']);
    const text = document.querySelector('body > main');
    const app = document.querySelector<HTMLElement>('#app');
    expect(text?.textContent).toContain('Wrenwood Hill SchoolPublic schoolIt is closed.');
    expect(app?.inert).toBe(true);
    mount(BUSY);
    await tick();
    // The panel is there, its answer not yet.
    expect(text?.isConnected).toBe(true);
    answer();
    await tick();
    await tick();
    expect(document.querySelector('body > main, body > header, body > footer')).toBeNull();
    expect(app?.inert).toBe(false);
    expect(location.pathname).toBe(PAGE);
    expect(document.querySelector('meta[name=viewport]')?.getAttribute('content')).toBe(
      front.viewport,
    );
    // What the page says for good and the panel does not is the panel's now, in its order: not its
    // name, its facts or the lines of a day, which are the panel's own, nor when the page was built,
    // nor the site's name.
    const served = servedPage(PAGE);
    expect(served?.title).toBe('Its page');
    expect(served?.text.textContent).toBe('Past wintersSnowRare hereSchools by state · Privacy');
    expect(served?.text.querySelector('main,details,[hidden]')).toBeNull();
    // This page has no time for its day's lines, so they are not kept for a day with no live files.
    expect(served?.day).toEqual({ status: null, chance: null });
    // The front page's own words wait outside the page.
    expect(served?.words.id).toBe('words');
    expect(document.getElementById('words')).toBeNull();
  });

  it('goes back to the page as it was when a script of the map is lost, and loads it again only for a newer build', async () => {
    open();
    const gone = new TypeError('Failed to fetch');
    expect(() => window.snowlightLost(gone)).toThrow(gone);
    expect(document.querySelector('#app')).toBeNull();
    expect(document.querySelector('[data-of=front]')).toBeNull();
    expect(document.querySelector('body > main h1')).not.toBeNull();
    expect(scripts().slice(-2)).toEqual(['/pages/live.js', '/pages/renew.js']);
    await tick();
    // jsdom names no current script, so there is no build to compare: nothing is loaded again.
    expect(lost).not.toHaveBeenCalled();
  });

  it('asks for the map’s files at once and for the rest beside them, and keeps the text’s status up without it', () => {
    history.replaceState(null, '', `${PAGE}?mode=flights`);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(GL as never);
    const ask = vi.fn(() => {
      // A page is Schools', whatever mode its address names.
      expect(`${location.pathname}${location.search}`).toBe(PAGE);
    });
    const parts = {
      app: ['/assets/index-1.js', '/assets/boot-1.js'],
      rest: '/assets/p/2.js',
      live: '/pages/live.js',
      renew: '/pages/renew.js',
    };
    startPage({ ask, ...parts });
    expect(ask).toHaveBeenCalledOnce();
    expect(
      [...document.head.children].map(
        (each) => each.getAttribute('href') ?? each.getAttribute('src'),
      ),
    ).toEqual(['/assets/index-1.js', parts.rest, '/assets/boot-1.js']);
    expect(scripts()).toEqual([parts.rest]);
    document.head.querySelector('script')?.dispatchEvent(new Event('error'));
    // A district's page has no live lines of its own (live.ts): its own newer copy says its day.
    expect(scripts()).toEqual([parts.rest, parts.renew]);
  });

  it('asks for nothing at all of the map where it cannot be drawn, and keeps the status up once somebody is there', () => {
    vi.useFakeTimers();
    try {
      const ask = vi.fn();
      document.body.innerHTML = '<main data-live="3,1"></main>';
      const keep = { live: '/pages/live.js', renew: '/pages/renew.js' };
      const parts = { ask, app: ['/assets/index-1.js'], rest: '/assets/p/2.js', ...keep };
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      startPage(parts);
      expect(document.head.children).toHaveLength(0);
      // A first sign of a person, and once.
      window.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(60_000);
      expect(scripts()).toEqual([keep.live, keep.renew]);
      // With nobody stirring, after a while: a reader that only looks has gone by then.
      document.head.innerHTML = '';
      startPage(parts);
      vi.advanceTimersByTime(5_000);
      expect(scripts()).toEqual([]);
      vi.advanceTimersByTime(5_000);
      expect(scripts()).toEqual([keep.live, keep.renew]);
      document.head.innerHTML = '';
      startPage({ ...parts, live: null, renew: null });
      vi.advanceTimersByTime(60_000);
      expect(scripts()).toEqual([]);
      expect(ask).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the text of a page that says its day until the panel says it too, however late the live files are', async () => {
    open(PAGE, true);
    const text = document.querySelector('body > main');
    mount(BUSY);
    // The map has waited long enough for the answer, and starts without it.
    answer();
    await tick();
    await tick();
    expect(text?.isConnected).toBe(true);
    expect(document.querySelector<HTMLElement>('#app')?.inert).toBe(true);
    // The panel has the page's own lines to say before it shows: it may have nothing else, with no
    // live file to be read.
    expect(servedPage(PAGE)?.day?.status?.textContent).toContain('Updated 5:42 AM');
    expect(text?.textContent).toContain('Updated 5:42 AM');
    document.querySelector('aside.detail')?.setAttribute('aria-busy', 'false');
    await tick();
    expect(document.querySelector('body > main')).toBeNull();
    expect(servedPage(PAGE)?.day?.status?.textContent).toContain('Updated 5:42 AM');
  });

  it('keeps the text up for whoever has the map’s files from before as well, a script of the map’s lost or not', async () => {
    vi.stubGlobal('navigator', { serviceWorker: { controller: {} } });
    open(PAGE, true);
    const text = document.querySelector('body > main');
    expect(text?.isConnected).toBe(true);
    // No map without its panel, not for a moment.
    expect(document.querySelector<HTMLElement>('#app')?.inert).toBe(true);
    mount(BUSY.replace('true', 'false'));
    await tick();
    expect(document.querySelector('body > main')).toBeNull();
    expect(document.querySelector('[data-app]')).toBeNull();
    // A worker of the build before has none of this build's files: one that does not come leaves
    // the page as it was.
    open(PAGE, true);
    expect(() => window.snowlightLost(new Error('gone'))).toThrow('gone');
    expect(lost).not.toHaveBeenCalled();
    expect(document.querySelector('body > main h1')?.textContent).toBe('Wrenwood Hill School');
    expect(document.querySelector('#app')).toBeNull();
  });

  it('asks for the files of whoever has them from before ahead of the test for the map, which is made all the same', () => {
    vi.stubGlobal('navigator', { serviceWorker: { controller: {} } });
    const draws = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const order: string[] = [];
    draws.mockImplementation(() => {
      order.push('test');
      return null;
    });
    history.replaceState(null, '', PAGE);
    startPage({
      ask: () => order.push('ask'),
      app: ['/assets/index-1.js'],
      rest: '/assets/p/2.js',
      live: null,
      renew: null,
    });
    expect(order).toEqual(['ask', 'test']);
    // Where the map cannot draw the page stays, for them too.
    expect(document.querySelector('script[src="/assets/p/2.js"]')).toBeNull();
  });

  it('hands the keyboard’s place in the text to the panel that takes it over', async () => {
    open();
    const link = document.querySelector<HTMLElement>('body > footer a');
    link?.focus();
    expect(document.activeElement).toBe(link);
    mount(BUSY.replace('true', 'false'));
    await tick();
    expect(document.activeElement).toBe(document.querySelector('aside.detail'));
    // Nobody in the text: the focus is left where it is.
    document.querySelector<HTMLElement>('aside.detail')?.blur();
    open();
    mount(BUSY.replace('true', 'false'));
    await tick();
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps no word of a day from the page beside the live panel: not a list’s, nor what stands under the districts near by', () => {
    const says = (status: StatusKey): string =>
      postLine({
        day: '2026-12-01',
        status,
        count: 12,
        of: 41,
        detail: status === 'delayed' ? '2-hour delay' : null,
        reason: 'Winter storm',
        delay: null,
        schools: [],
      });
    const main = document.createElement('main');
    main.innerHTML = [
      '<h1>Alder Valley Schools</h1><p>School district in Alder, KS</p><p>Closed Tue, Dec 1.</p>',
      '<h2>Latest status</h2><ul><li>Closed Tue, Dec 1</li></ul><p class=at>Updated 5 AM</p>',
      '<h2>Snow day chance</h2><p>On the live map</p>',
      `<h2>Near here</h2><ul><li><a href=/a/>Birch</a> · MO · 5.5 mi · ${says('closed')}; ${says('delayed')}</li><li><a href=/b/>Cedar</a> · 9 mi</li>${STATUS_KEYS.map((key) => `<li><a href=/${key}/>${key} Hill</a> · Alder · ${says(key)}</li>`).join('')}<li><a href=/n/>Ninth Hill</a> · ${says('closed')}</li></ul><p>Nothing else posted near here.</p><p class=at>Updated <time>5 AM</time></p>`,
      '<h2>Past winters</h2><h3>Snow</h3><p>Rare here</p><p>0.4 inches</p>',
    ].join('');
    expect(says('closed')).toMatch(/^Closed Tue, Dec 1/u);
    const kept = document.createElement('div');
    kept.append(...lasting(main));
    expect(kept.textContent).toBe(
      `Near hereBirch · MO · 5.5 miCedar · 9 mi${STATUS_KEYS.map((key) => `${key} Hill · Alder`).join('')}Ninth HillPast wintersSnowRare here0.4 inches`,
    );
    expect(kept.querySelectorAll('a')).toHaveLength(STATUS_KEYS.length + 3);
  });

  it('leaves out what the panel says itself: the name, the facts, the schools, and the way to the map', () => {
    const near =
      '<h2>Near here</h2><ul><li><a href=/districts/ks/birch-1/>Birch</a> · 5 mi</li></ul>';
    const past = '<h2>Past winters</h2><h3>Snow</h3><p>Rare here</p>';
    const page = (rest: string): HTMLElement => {
      const main = document.createElement('main');
      main.innerHTML = `<h1>Alder Hill</h1><p>Public school in Alder, KS</p><h2>Latest status</h2><p>-</p><h2>Snow day chance</h2><p>-</p>${near}${past}${rest}`;
      return main;
    };
    const kept = (main: HTMLElement, lists = false): string => {
      const held = document.createElement('div');
      held.append(...lasting(main, lists));
      return held.innerHTML;
    };
    const plain = page('').innerHTML;
    const still = plain.slice(plain.indexOf('<h2>Near here'));
    const about = '<h2>About the school</h2><dl><dt>County</dt><dd>Alder</dd></dl>';
    const list = (said = ''): string =>
      `<h2>Schools</h2><ul><li><a href="/schools/ks/open-hill-2/">Open Hill</a> · Alder</li><li><a href="/schools/ks/birch-hill-3/">Birch Hill</a> · Alder${said}</li></ul>`;
    const all = '<p><a href="/districts/ks/alder-1/">All 9 schools in Alder</a></p>';
    expect(kept(page(about + list() + all))).toBe(still + all);
    expect(kept(page(about))).toBe(still);
    expect(kept(page(list()))).toBe(still);
    // While no live file answers, a list that says what is posted says more than the panel's own.
    const posted = list(' · Closed Tue, Dec 1');
    expect(kept(page(about + list()), true)).toBe(still);
    expect(kept(page(about + posted), true)).toBe(still + posted);
    expect(kept(page(about + posted))).toBe(still);
  });

  it('sets apart what the page says of its own day, for a panel that cannot read the live files', () => {
    const at = AT;
    const lines = `<p>It is closed.</p><h2>Latest status</h2><ul><li>Closed Tue, Dec 1</li></ul>${at}<h2>Snow day chance</h2><ul><li>60%</li></ul>${at}<p class=for>For this school</p>`;
    const near =
      '<h2>Near here</h2><ul><li><a href=/a/>Birch</a> · 5.5 mi · Closed Tue, Dec 1</li></ul><p>Nothing else posted.</p>';
    const page = (day: string): Element => {
      const main = document.createElement('main');
      main.innerHTML = `<h1>Wrenwood Hill School</h1><p>Public school</p>${day}${near}`;
      return main;
    };
    const main = page(lines);
    const kept = document.createElement('div');
    kept.append(...lasting(main, true));
    expect(kept.innerHTML).toBe(near.replaceAll('=/a/', '="/a/"'));
    const day = ownDay(main);
    const says = (part: HTMLElement | null): string | null => part?.textContent ?? null;
    expect([says(day.status), says(day.chance)]).toEqual([
      'It is closed.Latest statusClosed Tue, Dec 1Updated 5:42 AM',
      'Snow day chance60%Updated 5:42 AMFor this school',
    ]);
    // The words that send a reader to the live map say nothing on it.
    const bare = page(
      `<h2>Latest status</h2><p>On the live map</p><h2>Snow day chance</h2><ul><li>60%</li></ul>${at}`,
    );
    document.createElement('div').append(...lasting(bare, true));
    const some = ownDay(bare);
    expect([says(some.status), says(some.chance)]).toEqual([
      null,
      'Snow day chance60%Updated 5:42 AM',
    ]);
  });

  it('is never the front page by name while its address is its own, though the map knows of nothing open', () => {
    open();
    // The address store's code is late, or lost: the map starts without it (late-url-store.ts).
    startPageLink();
    placeShown(false);
    const names = (): unknown => [
      [...document.querySelectorAll<HTMLLinkElement>('link[rel=canonical]')].map((one) => one.href),
      document.getElementById('words'),
    ];
    const own = [[`https://snowlightmap.com${PAGE}`], null];
    expect(names()).toEqual(own);
    // Its panel closed, the address is the front page's, and so are the names.
    history.replaceState(null, '', '/');
    placeShown(false);
    expect(names()).toEqual([
      ['https://snowlightmap.com/'],
      servedPage(PAGE)?.words ?? 'no words kept',
    ]);
  });

  it('keeps the page’s own names where the map is lost, whatever of it still runs', () => {
    open();
    startPageLink();
    placeShown(false);
    expect(() => window.snowlightLost(new Error('gone'))).toThrow('gone');
    const names = (): unknown => [
      [...document.querySelectorAll<HTMLLinkElement>('link[rel=canonical]')].map((one) => one.href),
      document.getElementById('words'),
    ];
    const own = [[`https://snowlightmap.com${PAGE}`], null];
    expect(names()).toEqual(own);
    // And whatever of the map still runs changes them no more.
    placeShown(true);
    placeShown(false);
    expect(names()).toEqual(own);
  });

  it('does nothing on an address that is no school’s or district’s page', () => {
    open('/schools/ks/');
    expect(scripts()).toEqual([]);
  });

  it('holds the pages’ own styles to the page’s text', () => {
    expect(textOnly('h1')).toBe(':root body>h1,body>:not([data-app]) h1');
    expect(textOnly('body')).toBe('body');
  });
});
