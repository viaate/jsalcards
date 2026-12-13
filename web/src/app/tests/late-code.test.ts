import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lateCode } from '../late-code';
import { lateFiles } from '../late-formats';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.head.replaceChildren();
});

/** Whether a promise has settled, without waiting for it. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false;
  void promise.then(
    () => (done = true),
    () => (done = true),
  );
  await vi.advanceTimersByTimeAsync(0);
  return done;
}

const A = 'https://snow.test/assets/a-1234567.js';
const B = 'https://snow.test/assets/b-1234567.js';

describe('lateFiles', () => {
  it('fetches every file once, and again only those a try did not bring, from the server', async () => {
    const fetches: [string, RequestInit | undefined][] = [];
    let failB = 2;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        fetches.push([url, init]);
        if (url === B && failB-- > 0) return Promise.reject(new TypeError('Failed to fetch'));
        return Promise.resolve(new Response('x'));
      }),
    );
    const missed = vi.fn();
    const come = lateFiles([A, B], missed);
    await vi.advanceTimersByTimeAsync(0);
    // The first try failed, and says so, once.
    expect(missed).toHaveBeenCalledTimes(1);
    expect(await settled(come)).toBe(false);
    // A second try a second later, a third two seconds after that: B alone, past the cache.
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await settled(come)).toBe(true);
    expect(fetches).toEqual([
      [A, {}],
      [B, {}],
      [B, { cache: 'reload' }],
      [B, { cache: 'reload' }],
    ]);
    expect(missed).toHaveBeenCalledTimes(1);
  });

  it('counts a server’s answer of any kind as come, and tells of no miss when the first try works', async () => {
    const fetches = vi.fn(() => Promise.resolve(new Response('gone', { status: 404 })));
    vi.stubGlobal('fetch', fetches);
    const missed = vi.fn();
    await lateFiles([A], missed);
    expect(fetches).toHaveBeenCalledTimes(1);
    expect(missed).not.toHaveBeenCalled();
  });
});

describe('lateCode', () => {
  it('imports the module only once its files have come, and once for every call', async () => {
    const steps: string[] = [];
    let fail = 1;
    const load = lateCode(
      [A, B],
      () => {
        steps.push('import');
        return Promise.resolve({ module: true });
      },
      {
        fetchFiles: (files) =>
          lateFiles(files, undefined, undefined, (url, attempt) => {
            steps.push(`fetch ${url === A ? 'a' : 'b'} ${String(attempt)}`);
            return url === B && fail-- > 0
              ? Promise.reject(new TypeError('Failed to fetch'))
              : Promise.resolve();
          }),
      },
    );
    const first = load();
    const second = load();
    expect(second).toBe(first);
    await vi.advanceTimersByTimeAsync(0);
    expect(steps).toEqual(['fetch a 0', 'fetch b 0']);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await first).toEqual({ module: true });
    expect(steps).toEqual(['fetch a 0', 'fetch b 0', 'fetch b 1', 'import']);
    expect(await load()).toEqual({ module: true });
    expect(steps.filter((step) => step === 'import')).toHaveLength(1);
  });

  it('adds a style sheet that failed again, and waits for it, before it imports the module again', async () => {
    const links: HTMLLinkElement[] = [];
    let imports = 0;
    const lost = vi.fn();
    // As Vite's preload helper does: the sheet goes in as the import is called, and a sheet that
    // fails fails the import; a later call adds none (it is in the head already).
    const load = lateCode(
      [],
      () => {
        imports += 1;
        if (imports > 1) return Promise.resolve('panel');
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://snow.test/assets/panel-1234567.css';
        document.head.append(link);
        links.push(link);
        return new Promise((resolve, reject) => {
          link.addEventListener('load', () => {
            resolve('panel');
          });
          link.addEventListener('error', () => {
            reject(new Error('Unable to preload CSS'));
          });
        });
      },
      { fetchFiles: () => Promise.resolve(), lost },
    );
    const loading = load();
    await vi.advanceTimersByTimeAsync(0);
    expect(imports).toBe(1);
    links[0]?.dispatchEvent(new Event('error'));
    await vi.advanceTimersByTimeAsync(1_000);
    // A new element in the failed one's place, fetched afresh; the import waits for it.
    const again = document.head.querySelector('link');
    expect(again).not.toBe(links[0]);
    expect(again?.href).toBe('https://snow.test/assets/panel-1234567.css');
    expect(links[0]?.isConnected).toBe(false);
    expect(imports).toBe(1);
    expect(await settled(loading)).toBe(false);
    again?.dispatchEvent(new Event('load'));
    expect(await loading).toBe('panel');
    expect(imports).toBe(2);
    expect(document.head.querySelectorAll('link')).toHaveLength(1);
    // A sheet that failed loses nothing: the page is not loaded again.
    expect(lost).not.toHaveBeenCalled();
  });

  it('keeps no failure: a call after one that could not bring the module starts again', async () => {
    let files = 0;
    const load = lateCode([A], () => Promise.resolve('code'), {
      fetchFiles: () => (++files === 1 ? Promise.reject(new Error('gone')) : Promise.resolve()),
    });
    await expect(load()).rejects.toThrow('gone');
    expect(await load()).toBe('code');
    expect(files).toBe(2);
  });

  it('tries again, a while apart, an import that fails, and stops once the page goes', async () => {
    const controller = new AbortController();
    let imports = 0;
    const lost = vi.fn();
    const load = lateCode(
      [],
      () => {
        imports += 1;
        return Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
      },
      { signal: controller.signal, fetchFiles: () => Promise.resolve(), lost },
    );
    const loading = load();
    await vi.advanceTimersByTimeAsync(0);
    expect(imports).toBe(1);
    // The first failure may be a style sheet's: nothing is lost yet.
    expect(lost).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    // A later try fails with every sheet in: the module's own request failed after its files
    // had come, and the browser keeps it failed, so the page is told it is lost.
    expect(imports).toBe(2);
    expect(lost).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(imports).toBe(3);
    controller.abort();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(imports).toBe(3);
    expect(await settled(loading)).toBe(false);
  });

  it('tells the page, by default, through the function its head sets (index.html)', async () => {
    const snowlightLost = vi.fn();
    vi.stubGlobal('snowlightLost', snowlightLost);
    let imports = 0;
    const load = lateCode(
      [],
      () => {
        imports += 1;
        return Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
      },
      { fetchFiles: () => Promise.resolve() },
    );
    void load().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(snowlightLost).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(imports).toBe(2);
    expect(snowlightLost).toHaveBeenCalledTimes(1);
  });
});
