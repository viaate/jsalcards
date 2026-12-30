/**
 * The page's own newer copy (src/pages/renew.ts), in jsdom with made-up pages of the kinds
 * src/pages/render.ts writes: what it takes, and what it leaves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { REFRESH_MS } from '../src/pages/live';
import { builtAt, renew, startRenew } from '../src/pages/renew';

const DISTRICT = 'https://snowlightmap.com/districts/ks/alder-valley-schools-2099990/';

/** A page built at `built` ("11:40"), its day's lines from a file of `said`, or with none to say. */
function page(
  built: string,
  said: string | null,
  status: string,
  more: { readonly address?: string; readonly live?: boolean; readonly list?: string } = {},
): string {
  const at = (time: string): string => `<time datetime="2026-12-01T${time}:00Z">${time}</time>`;
  const day =
    said === null
      ? '<h2>Latest status</h2><p>On the live map</p><h2>Snow day chance</h2><p>On the live map</p>'
      : `<p>Alder Valley: ${status}.</p><h2>Latest status</h2><ul><li>${status}</li></ul><p class=at>Updated ${at(said)}</p><h2>Snow day chance</h2><ul><li>60% for Wed, Dec 2</li></ul><p class=at>Updated ${at('11:00')}</p>`;
  return `<!doctype html><html><head><title>${status}</title><link rel=canonical href="${more.address ?? DISTRICT}"></head><body><header><a href=/>Snowlight</a></header><div data-nosnippet><p>Page built ${at(built)}</p></div><main${more.live === true ? ' data-live="3,1"' : ''}><h1>Alder Valley</h1><p>School district</p>${day}<h2>Schools</h2><ul>${more.list ?? `<li><a href=/a/>Alder Hill</a> · ${status}</li>`}</ul></main><footer>Live map</footer></body></html>`;
}

const parsed = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
/** The page renewed by `html`, built when it says. */
const renewed = (html: string): boolean => {
  const next = parsed(html);
  return renew(document, next, builtAt(next, null) ?? 0);
};
const show = (html: string): void => {
  const next = parsed(html);
  document.head.innerHTML = next.head.innerHTML;
  document.body.innerHTML = next.body.innerHTML;
};
const text = (): string => document.querySelector('body > main')?.textContent ?? '';

describe('a page kept up from its own address', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T11:41:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  it('says what the newer build of a district’s page says, its lists and its time built too', () => {
    show(page('11:40', '11:35', 'Nothing posted'));
    const main = document.querySelector('body > main');
    const name = document.querySelector('h1');
    expect(renewed(page('11:50', '11:45', 'Closed Tue, Dec 1'))).toBe(true);
    expect(text()).toContain('Alder Valley: Closed Tue, Dec 1.');
    expect(text()).toContain('Alder Hill · Closed Tue, Dec 1');
    expect(text()).not.toContain('Nothing posted');
    expect(document.querySelector('[data-nosnippet]')?.textContent).toBe('Page built 11:50');
    // The same elements where nothing changed: a reader's place, and what the takeover holds.
    expect(document.querySelector('body > main')).toBe(main);
    expect(document.querySelector('h1')).toBe(name);
    // A build with nothing to say of the day any more takes the lines of an older one with it.
    expect(renewed(page('14:00', null, 'Closed Tue, Dec 1'))).toBe(true);
    expect(document.querySelectorAll('main p.at')).toHaveLength(0);
    expect(document.querySelectorAll('main h2')).toHaveLength(3);
  });

  it('leaves a school’s day where the live files said it later than that build, and takes the rest', () => {
    show(page('11:40', '11:49', 'Closed Tue, Dec 1', { live: true }));
    expect(renewed(page('11:50', '11:45', 'Nothing posted', { live: true }))).toBe(true);
    expect(document.querySelector('main h1 + p + p')?.textContent).toContain('Closed Tue, Dec 1');
    expect(document.querySelector('main ul:last-child')?.textContent).toContain('Nothing posted');
    // Nor does a build that could not read a live file take away what one says that is not old.
    expect(renewed(page('11:55', null, 'Nothing posted', { live: true }))).toBe(true);
    expect(document.querySelector('main h1 + p + p')?.textContent).toContain('Closed Tue, Dec 1');
  });

  it('takes nothing from another page or from no page', () => {
    show(page('11:40', '11:35', 'Nothing posted'));
    const before = document.body.innerHTML;
    for (const html of [
      page('11:50', '11:45', 'Closed Tue, Dec 1', { address: 'https://snowlightmap.com/' }),
      '<h1>Not found</h1>',
      '',
    ])
      expect(renewed(html)).toBe(false);
    expect(document.body.innerHTML).toBe(before);
  });

  it('keeps the keyboard on the link it was on', () => {
    show(page('11:40', '11:35', 'Nothing posted'));
    document.querySelector<HTMLElement>('main a')?.focus();
    const list = '<li><a href=/b/>Birch Hill</a></li><li><a href=/a/>Alder Hill</a> · Closed</li>';
    renewed(page('11:50', '11:45', 'Closed Tue, Dec 1', { list }));
    expect(document.activeElement?.textContent).toBe('Alder Hill');
  });

  it('asks its own address once it is five minutes old, while it is seen, and lives with no answer', async () => {
    show(page('11:40', '11:35', 'Nothing posted'));
    let answer = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));
    const fetcher = vi.fn<typeof fetch>(() => answer());
    startRenew(document, fetcher);
    // One minute old: not yet.
    expect(fetcher).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(fetcher.mock.calls).toEqual([[location.pathname, { cache: 'no-cache' }]]);
    expect(text()).toContain('Nothing posted');
    answer = () => Promise.resolve(new Response('gone', { status: 404 }));
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(text()).toContain('Nothing posted');
    // An older copy than the one shown, from some store on the way.
    answer = () => Promise.resolve(new Response(page('11:30', '11:25', 'Closed Tue, Dec 1')));
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(text()).toContain('Nothing posted');
    answer = () => Promise.resolve(new Response(page('11:50', '11:45', 'Closed Tue, Dec 1')));
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(text()).toContain('Closed Tue, Dec 1');
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const asked = fetcher.mock.calls.length;
    await vi.advanceTimersByTimeAsync(4 * REFRESH_MS);
    expect(fetcher).toHaveBeenCalledTimes(asked);
    hidden.mockRestore();
    // Once the map's page has taken the text's place there is nothing left to keep up.
    document.querySelector('main')?.remove();
    await vi.advanceTimersByTimeAsync(4 * REFRESH_MS);
    expect(fetcher).toHaveBeenCalledTimes(asked);
  });

  it('goes by the time of the file, as the server gives it, where the page does not say when it was built', async () => {
    const plain = (html: string): string => html.replace(/<div data-nosnippet>.*?<\/div>/u, '');
    show(plain(page('11:40', '11:35', 'Nothing posted')));
    vi.spyOn(document, 'lastModified', 'get').mockReturnValue('2026-12-01T11:40:00Z');
    let modified = 'Tue, 01 Dec 2026 11:40:00 GMT';
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(plain(page('11:50', '11:45', 'Closed Tue, Dec 1')), {
          headers: { 'last-modified': modified },
        }),
      ),
    );
    startRenew(document, fetcher);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Nothing posted');
    modified = 'Tue, 01 Dec 2026 11:47:00 GMT';
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(text()).toContain('Closed Tue, Dec 1');
  });
});
