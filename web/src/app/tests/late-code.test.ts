import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { codeInTime, downloads, lateCode } from '../late-code';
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

describe('downloads', () => {
  /** A response whose body comes a piece at a time, as `push` hands them, until `end`. */
  function coming(): {
    response: Response;
    push: () => void;
    end: () => void;
    fail: (reason: unknown) => void;
  } {
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(each) {
        controller = each;
      },
    });
    return {
      response: new Response(body),
      push: () => controller?.enqueue(new Uint8Array([1])),
      end: () => controller?.close(),
      fail: (reason) => controller?.error(reason),
    };
  }

  it('joins a download still coming rather than ask again, and asks again, past the cache, for one that has stalled', async () => {
    let now = 0;
    const answers = [coming(), coming()];
    const fetches: [string, RequestInit][] = [];
    const fetchImpl = vi.fn((url: string, init: RequestInit) => {
      fetches.push([url, init]);
      return Promise.resolve(answers[fetches.length - 1]?.response ?? new Response('x'));
    });
    const get = downloads(fetchImpl, () => now, 2_000);
    const first = get(A, 0);
    await vi.advanceTimersByTimeAsync(0);
    // Still coming, a piece a second: a later try joins it.
    now = 1_500;
    answers[0]?.push();
    await vi.advanceTimersByTimeAsync(0);
    now = 3_000;
    expect(get(A, 1)).toBe(first);
    expect(fetches).toHaveLength(1);
    // Nothing more of it for two seconds: stalled, so the next try asks again, past the cache.
    now = 3_600;
    const second = get(A, 2);
    expect(second).not.toBe(first);
    expect(fetches).toEqual([
      [A, { signal: expect.any(AbortSignal) as AbortSignal }],
      [A, { cache: 'reload', signal: expect.any(AbortSignal) as AbortSignal }],
    ]);
    answers[1]?.end();
    await expect(second).resolves.toBeUndefined();
  });

  it('calls off a download that has stalled before it asks for it again, and keeps one still coming', async () => {
    let now = 0;
    const answers = [coming(), coming(), coming()];
    const signals: AbortSignal[] = [];
    const get = downloads(
      (_url, init) => {
        const answer = answers[signals.length];
        // Called off, its body stops with an error, as the browser's does.
        const { signal } = init;
        if (signal) {
          signals.push(signal);
          signal.addEventListener('abort', () => answer?.fail(signal.reason));
        }
        return Promise.resolve(answer?.response ?? new Response('x'));
      },
      () => now,
      2_000,
    );
    const first = get(A, 0);
    first.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    // Still coming: joined, and left going.
    now = 1_500;
    answers[0]?.push();
    await vi.advanceTimersByTimeAsync(0);
    now = 3_000;
    expect(get(A, 1)).toBe(first);
    expect(signals.map((signal) => signal.aborted)).toEqual([false]);
    // Stalled: called off as it is asked for again, so it holds no connection.
    now = 3_600;
    const second = get(A, 2);
    second.catch(() => undefined);
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
    await expect(first).rejects.toThrow();
    // And the same again for the next that stalls: never more than one request going.
    now = 6_000;
    const third = get(A, 3);
    expect(signals.map((signal) => signal.aborted)).toEqual([true, true, false]);
    answers[2]?.end();
    await expect(third).resolves.toBeUndefined();
  });

  describe('with patient', () => {
    /** The requests made, by hand: each answered, or failed, as the test says. */
    function requests() {
      const made: {
        init: RequestInit;
        answer: (response?: Response) => void;
        fail: () => void;
      }[] = [];
      let now = 0;
      const get = downloads(
        (_url, init) =>
          new Promise<Response>((resolve, reject) => {
            const fail = (): void => {
              reject(new TypeError('Failed to fetch'));
            };
            init.signal?.addEventListener('abort', fail);
            made.push({
              init,
              fail,
              answer: (response = new Response('x')) => {
                resolve(response);
              },
            });
          }),
        () => now,
        2_000,
        true,
      );
      return {
        made,
        /** The try numbered `attempt`, 3 s after the one before it, or `at` ms from the start. */
        next: (attempt: number, at = attempt * 3_000) => {
          now = at;
          return get(A, attempt);
        },
        /** The clock, `at` ms from the start. */
        pass: (at: number) => {
          now = at;
        },
        caches: () => made.map(({ init }) => init.cache),
        off: () => made.map(({ init }) => init.signal?.aborted),
      };
    }

    it('leaves the first request that has stalled going beside the newest, which leaves the browser’s cache alone, and an answer to it still counts', async () => {
      const { made, next, caches, off } = requests();
      const tries = [next(0), next(1), next(2), next(3)];
      const settledAs = Promise.allSettled(tries);
      // Never more than two going: the first, whose answer the browser keeps, and the newest.
      expect(caches()).toEqual([undefined, 'no-store', 'no-store', 'no-store']);
      expect(off()).toEqual([false, true, true, false]);
      made[0]?.answer();
      expect(await settledAs).toEqual(tries.map(() => ({ status: 'fulfilled', value: undefined })));
      // It is in the cache: no more is asked for, and the one beside it is called off.
      expect(off()).toEqual([false, true, true, true]);
      expect(made).toHaveLength(4);
    });

    it.each(['going', 'failed'] as const)(
      'joins the first request once it starts to come, with the one beside it %s',
      async (beside) => {
        const { made, next, pass, off } = requests();
        const tries = [next(0), next(1)];
        const settledAs = Promise.allSettled(tries);
        if (beside === 'failed') made[1]?.fail();
        await vi.advanceTimersByTimeAsync(0);
        pass(5_500);
        let body: ReadableStreamDefaultController<Uint8Array> | undefined;
        made[0]?.answer(
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                body = controller;
              },
            }),
          ),
        );
        await vi.advanceTimersByTimeAsync(0);
        const third = next(2, 7_000);
        expect(made).toHaveLength(2);
        expect(off()[0]).toBe(false);
        body?.close();
        await expect(third).resolves.toBeUndefined();
        expect(await settledAs).toHaveLength(2);
      },
    );

    it('asks once more, into the browser’s cache, when the one beside the first is answered', async () => {
      const { made, next, caches, off } = requests();
      const first = next(0);
      first.catch(() => undefined);
      const second = next(1);
      made[1]?.answer();
      await vi.advanceTimersByTimeAsync(0);
      expect(caches()).toEqual([undefined, 'no-store', 'reload']);
      expect(off()).toEqual([true, false, false]);
      expect(await settled(second)).toBe(false);
      made[2]?.answer();
      await expect(second).resolves.toBeUndefined();
      expect(made).toHaveLength(3);
    });

    it('asks once more, not once for each try, when several wait for the one that is answered', async () => {
      const { made, next, caches, off } = requests();
      const first = next(0);
      first.catch(() => undefined);
      // Three tries on the second request, still coming.
      const joined = [next(1), next(2, 4_000), next(3, 4_900)];
      expect(made).toHaveLength(2);
      made[1]?.answer();
      await vi.advanceTimersByTimeAsync(0);
      expect(caches()).toEqual([undefined, 'no-store', 'reload']);
      expect(off()).toEqual([true, false, false]);
      made[2]?.answer();
      await expect(Promise.all(joined)).resolves.toEqual([undefined, undefined, undefined]);
      expect(made).toHaveLength(3);
    });

    it('fails no try for a request called off for one that came: a later try has the file', async () => {
      const { made, next, off } = requests();
      const failed = vi.fn();
      next(0).catch(failed);
      next(1).catch(failed);
      made[1]?.answer();
      await vi.advanceTimersByTimeAsync(0);
      // The one asked into the cache stalls as well, and the one asked beside it is answered.
      const third = next(2, 6_000);
      third.catch(failed);
      expect(made).toHaveLength(4);
      made[3]?.answer();
      await vi.advanceTimersByTimeAsync(0);
      expect(off()).toEqual([true, false, true, false, false]);
      made[4]?.answer();
      await expect(third).resolves.toBeUndefined();
      expect(failed).not.toHaveBeenCalled();
    });

    it('fails a try only once neither request going can bring the file', async () => {
      const { made, next } = requests();
      const first = next(0);
      first.catch(() => undefined);
      const second = next(1);
      made[1]?.fail();
      await vi.advanceTimersByTimeAsync(0);
      expect(await settled(second)).toBe(false);
      made[0]?.fail();
      await expect(second).rejects.toThrow();
    });

    it.each([0, 1])(
      'fails a try at once when the server says to one of the two that it no longer has the file, the other silent (%i)',
      async (which) => {
        const answers: (() => void)[] = [];
        const get = downloads(
          () =>
            new Promise<Response>((resolve) => {
              answers.push(() => {
                resolve(new Response('', { status: 404 }));
              });
            }),
          undefined,
          undefined,
          true,
        );
        const first = get(A, 0);
        first.catch(() => undefined);
        await vi.advanceTimersByTimeAsync(3_000);
        const second = get(A, 1);
        second.catch(() => undefined);
        expect(await settled(second)).toBe(false);
        answers[which]?.();
        expect(await settled(second)).toBe(true);
        await expect(second).rejects.toThrow(A);
      },
    );
  });

  it('fails a try the server answers with an error or a wait it asks for, or with a 404', async () => {
    const statuses = [503, 429, 404];
    const get = downloads(() =>
      Promise.resolve(new Response('', { status: statuses.shift() ?? 200 })),
    );
    await expect(get(A, 0)).rejects.toThrow('HTTP 503');
    await expect(get(A, 1)).rejects.toThrow('HTTP 429');
    await expect(get(A, 2)).rejects.toThrow(A);
  });
});

describe('lateCode', () => {
  it.each([true, false])(
    'is lost at once when a newer build has taken a file away, for an open panel alone (%s)',
    async (open) => {
      vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 404 })));
      const lost = vi.fn();
      const load = vi.fn(() => Promise.resolve(null));
      const stop = new AbortController();
      void lateCode([A], load, { lost, wanted: () => open, signal: stop.signal })();
      await vi.advanceTimersByTimeAsync(0);
      expect(lost).toHaveBeenCalledTimes(open ? 1 : 0);
      expect(load).not.toHaveBeenCalled();
      stop.abort();
    },
  );

  it('is lost as soon as the server says so, though the first request for the file is still silent', async () => {
    let requests = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        requests++ === 0
          ? new Promise<Response>(() => undefined)
          : Promise.resolve(new Response('', { status: 404 })),
      ),
    );
    const lost = vi.fn();
    const stop = new AbortController();
    const load = vi.fn(() => Promise.resolve(null));
    void lateCode([A], load, { lost, patient: true, signal: stop.signal })();
    await vi.advanceTimersByTimeAsync(2_900);
    expect(lost).not.toHaveBeenCalled();
    // Asked for again after 3 s.
    await vi.advanceTimersByTimeAsync(100);
    expect(requests).toBe(2);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(load).not.toHaveBeenCalled();
    stop.abort();
  });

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
    // A new element in the failed one's place, under an address of its own, so it is fetched
    // afresh; the import waits for it.
    const again = document.head.querySelector('link');
    expect(again).not.toBe(links[0]);
    expect(again?.href).toBe('https://snow.test/assets/panel-1234567.css?retry=1');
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

  /** A module whose import adds a style sheet first, as Vite's helper does, and waits for it. */
  function styled(options: { readonly patient?: boolean } = {}): {
    load: () => Promise<string>;
    links: HTMLLinkElement[];
    imports: () => number;
  } {
    const links: HTMLLinkElement[] = [];
    let imports = 0;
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
        return new Promise<string>((resolve, reject) => {
          link.addEventListener('load', () => {
            resolve('panel');
          });
          link.addEventListener('error', () => {
            reject(new Error('Unable to preload CSS'));
          });
        });
      },
      { fetchFiles: () => Promise.resolve(), lost: vi.fn(), ...options },
    );
    return { load, links, imports: () => imports };
  }

  it('adds a style sheet that never answers again, under an address of its own, once a try has gone past its deadline', async () => {
    const { load, links, imports } = styled();
    const loading = load();
    await vi.advanceTimersByTimeAsync(0);
    expect(imports()).toBe(1);
    // The sheet's request has stalled: nothing for two seconds (TRY_TIMES.deadline), and the
    // next try a second after that.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(document.head.querySelectorAll('link')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    const sheets = [...document.head.querySelectorAll('link')];
    expect(sheets.map((link) => link.href)).toEqual([
      'https://snow.test/assets/panel-1234567.css',
      'https://snow.test/assets/panel-1234567.css?retry=1',
    ]);
    expect(await settled(loading)).toBe(false);
    sheets[1]?.dispatchEvent(new Event('load'));
    expect(await loading).toBe('panel');
    // The stalled one goes once the other is in: every sheet the page holds has loaded.
    expect(links[0]?.isConnected).toBe(false);
    expect([...document.head.querySelectorAll('link')]).toEqual([sheets[1]]);
    expect(imports()).toBe(2);
  });

  it('keeps at most one link loading beside the newest for a sheet that never answers, the oldest going', async () => {
    const { load, links } = styled();
    const loading = load();
    // Tries at 3 s, 7 s and 13 s (each wait doubling), every one past its deadline.
    const hrefs = () => [...document.head.querySelectorAll('link')].map((link) => link.href);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(hrefs()).toEqual([
      'https://snow.test/assets/panel-1234567.css',
      'https://snow.test/assets/panel-1234567.css?retry=1',
    ]);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(hrefs()).toEqual([
      'https://snow.test/assets/panel-1234567.css?retry=1',
      'https://snow.test/assets/panel-1234567.css?retry=2',
    ]);
    expect(links[0]?.isConnected).toBe(false);
    await vi.advanceTimersByTimeAsync(6_000);
    const sheets = [...document.head.querySelectorAll('link')];
    expect(sheets.map((link) => link.href)).toEqual([
      'https://snow.test/assets/panel-1234567.css?retry=2',
      'https://snow.test/assets/panel-1234567.css?retry=3',
    ]);
    // The one before the newest may still win.
    sheets[0]?.dispatchEvent(new Event('load'));
    expect(await loading).toBe('panel');
    expect([...document.head.querySelectorAll('link')]).toEqual([sheets[0]]);
  });

  it('keeps a slow sheet that loads first, and drops the one added beside it', async () => {
    const { load, links } = styled();
    const loading = load();
    await vi.advanceTimersByTimeAsync(3_000);
    const added = document.head.querySelectorAll('link')[1];
    expect(added?.href).toBe('https://snow.test/assets/panel-1234567.css?retry=1');
    links[0]?.dispatchEvent(new Event('load'));
    expect(await loading).toBe('panel');
    expect(added?.isConnected).toBe(false);
    expect([...document.head.querySelectorAll('link')]).toEqual([links[0]]);
  });

  it('with patient, keeps a slow sheet’s first link beside the newest, not the one before it', async () => {
    const { load } = styled({ patient: true });
    const loading = load();
    const hrefs = () => [...document.head.querySelectorAll('link')].map((link) => link.href);
    await vi.advanceTimersByTimeAsync(7_000);
    expect(hrefs()).toEqual([
      'https://snow.test/assets/panel-1234567.css',
      'https://snow.test/assets/panel-1234567.css?retry=2',
    ]);
    // The first may still win, however late.
    document.head.querySelector('link')?.dispatchEvent(new Event('load'));
    expect(await loading).toBe('panel');
    expect(hrefs()).toEqual(['https://snow.test/assets/panel-1234567.css']);
  });

  it.each([
    ['its file', () => Promise.reject(new TypeError('Failed to fetch')), 0],
    ['its style sheet', () => Promise.resolve(new Response('x')), 4],
  ] as const)(
    'is lost at the try `most` counts to when %s keeps failing, for one waiting alone',
    async (_, answer, imports) => {
      vi.stubGlobal('fetch', vi.fn(answer));
      let waiting = true;
      const lost = vi.fn();
      const stop = new AbortController();
      const load = vi.fn(() => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://snow.test/assets/day-1234567.css';
        document.head.append(link);
        return new Promise<never>((_resolve, reject) => {
          link.addEventListener('error', () => {
            reject(new Error('Unable to preload CSS'));
          });
        });
      });
      /** Each link added fails at once. */
      const failing = new MutationObserver((changes) => {
        for (const { addedNodes } of changes)
          for (const node of addedNodes) node.dispatchEvent(new Event('error'));
      });
      failing.observe(document.head, { childList: true });
      const asked = lateCode([A], load, {
        lost,
        most: 4,
        wanted: () => waiting,
        signal: stop.signal,
      });
      void asked();
      // Tries at 0, 1, 3 and 7 s.
      await vi.advanceTimersByTimeAsync(6_900);
      expect(lost).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(lost).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledTimes(imports === 0 ? 0 : 1);
      // None waits any more: nothing is told, and nothing asked.
      waiting = false;
      await vi.advanceTimersByTimeAsync(120_000);
      expect(lost).toHaveBeenCalledTimes(1);
      failing.disconnect();
      stop.abort();
    },
  );

  it('is lost at the second try of an import that fails with every file in, whatever `most` says', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('x'))),
    );
    const lost = vi.fn();
    const stop = new AbortController();
    const importing = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    void lateCode([A], importing, { lost, most: 4, signal: stop.signal })();
    await vi.advanceTimersByTimeAsync(900);
    expect(importing).toHaveBeenCalledTimes(1);
    expect(lost).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(importing).toHaveBeenCalledTimes(2);
    expect(lost).toHaveBeenCalledTimes(1);
    stop.abort();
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

  it('stops trying once no open panel waits on the module, never then telling the page it is lost, and tries again at the next call', async () => {
    let open = true;
    let imports = 0;
    const lost = vi.fn();
    const load = lateCode(
      [],
      () => {
        imports += 1;
        return Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
      },
      { fetchFiles: () => Promise.resolve(), lost, wanted: () => open },
    );
    const loading = load();
    await vi.advanceTimersByTimeAsync(1_000);
    // Lost while its panel is open: the page is told.
    expect(imports).toBe(2);
    expect(lost).toHaveBeenCalledTimes(1);
    // The panel closes before the next try: no more tries, however long the page stays open.
    open = false;
    await vi.advanceTimersByTimeAsync(2_000);
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    expect(imports).toBe(2);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(await settled(loading)).toBe(false);
    // A panel opens again and asks: the tries start again at once, the same promise.
    open = true;
    expect(load()).toBe(loading);
    await vi.advanceTimersByTimeAsync(0);
    expect(imports).toBe(3);
    expect(lost).toHaveBeenCalledTimes(2);
    // And go on while it stays open.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(imports).toBe(4);
  });

  it('asked for with no panel open, once its tries have stopped, tries once at most and leaves nothing going', async () => {
    let open = true;
    let imports = 0;
    const lost = vi.fn();
    const load = lateCode(
      [],
      () => {
        imports += 1;
        return Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
      },
      { fetchFiles: () => Promise.resolve(), lost, wanted: () => open },
    );
    void load();
    await vi.advanceTimersByTimeAsync(1_000);
    open = false;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(imports).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
    // A call with no panel open, as a press on a school before it opens makes: the run that
    // starts finds none waiting at its first try, and stops, with no timer left behind.
    void load();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    expect(imports).toBe(2);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('tells the page nothing of a try that fails once its panel has closed', async () => {
    let open = true;
    const imports: ((error: Error) => void)[] = [];
    const lost = vi.fn();
    const load = lateCode(
      [],
      () =>
        new Promise<never>((_, reject) => {
          imports.push(reject);
        }),
      { fetchFiles: () => Promise.resolve(), lost, wanted: () => open },
    );
    void load();
    await vi.advanceTimersByTimeAsync(0);
    imports[0]?.(new TypeError('Failed to fetch dynamically imported module'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(imports).toHaveLength(2);
    // It fails only after the panel has closed: no panel waits on it now.
    open = false;
    imports[1]?.(new TypeError('Failed to fetch dynamically imported module'));
    await vi.advanceTimersByTimeAsync(0);
    expect(lost).not.toHaveBeenCalled();
  });

  it('stops fetching its files once no open panel waits on the module, and fetches them again at the next call', async () => {
    let open = true;
    const fetches = vi.fn((): Promise<Response> =>
      Promise.reject(new TypeError('Failed to fetch')),
    );
    vi.stubGlobal('fetch', fetches);
    const imports = vi.fn(() => Promise.resolve('code'));
    const load = lateCode([A], imports, { wanted: () => open });
    const loading = load();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetches).toHaveBeenCalledTimes(2);
    open = false;
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    expect(fetches).toHaveBeenCalledTimes(2);
    // Asked for again with a panel open: fetched again, and imported once it has come.
    open = true;
    fetches.mockImplementation(() => Promise.resolve(new Response('x')));
    expect(load()).toBe(loading);
    expect(await loading).toBe('code');
    expect(fetches).toHaveBeenCalledTimes(3);
    expect(imports).toHaveBeenCalledTimes(1);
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

describe('codeInTime', () => {
  /** A module whose file is answered when the test says, or refused. */
  function late(answers: () => Promise<Response>) {
    const fetches = vi.fn(answers);
    vi.stubGlobal('fetch', fetches);
    const load = vi.fn(() => Promise.resolve('code'));
    const stop = new AbortController();
    const code = codeInTime([A], load, { signal: stop.signal, ms: 30_000, most: 4 });
    return { code, fetches, load, stop };
  }
  const silent = (): Promise<Response> => new Promise(() => undefined);
  /** What a wait has come to, or `waiting`. */
  function outcome(wait: Promise<string | null>) {
    let state: string | null = 'waiting';
    void wait.then((module) => {
      state = module;
    });
    return () => state;
  }

  it('ends a wait after its time, tries no more for it, and has the module for the next once it comes', async () => {
    let answer: (response: Response) => void = () => undefined;
    let first = true;
    // Once the first is answered the browser has the file, and answers every later request itself.
    let cached = false;
    const { code, fetches, stop } = late(() => {
      if (cached) return Promise.resolve(new Response('x'));
      if (!first) return silent();
      first = false;
      return new Promise((resolve) => {
        answer = (response) => {
          cached = true;
          resolve(response);
        };
      });
    });
    const came = outcome(code.wait());
    await vi.advanceTimersByTimeAsync(20_000);
    // A second wait has its own time.
    const second = outcome(code.wait());
    await vi.advanceTimersByTimeAsync(9_999);
    expect(came()).toBe('waiting');
    await vi.advanceTimersByTimeAsync(1);
    expect(came()).toBeNull();
    expect(second()).toBe('waiting');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(second()).toBeNull();
    // None waits: the next try finds that, and there are no more.
    await vi.advanceTimersByTimeAsync(60_000);
    const asked = fetches.mock.calls.length;
    await vi.advanceTimersByTimeAsync(600_000);
    expect(fetches).toHaveBeenCalledTimes(asked);
    // The first request is answered after all: nothing hears of it but the next wait.
    answer(new Response('x'));
    await vi.advanceTimersByTimeAsync(0);
    expect(came()).toBeNull();
    const third = outcome(code.wait());
    await vi.advanceTimersByTimeAsync(5_000);
    expect(third()).toBe('code');
    stop.abort();
  });

  it('goes on with a wait while more of a file comes, and ends it once nothing more has for its time', async () => {
    const answers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const { code, fetches, load, stop } = late(() =>
      fetches.mock.calls.length > 1
        ? silent()
        : Promise.resolve(
            new Response(
              new ReadableStream<Uint8Array>({
                start(each) {
                  answers.push(each);
                },
              }),
            ),
          ),
    );
    const piece = (): void => {
      answers[0]?.enqueue(new Uint8Array([1]));
    };
    const came = outcome(code.wait());
    // A minute and a half, never 30 s with nothing of it.
    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(15_000);
      piece();
    }
    await vi.advanceTimersByTimeAsync(29_900);
    expect(came()).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(came()).toBeNull();
    // The rest of it, for the next wait.
    const next = outcome(code.wait());
    piece();
    answers[0]?.close();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(next()).toBe('code');
    expect(load).toHaveBeenCalledTimes(1);
    stop.abort();
  });

  /**
   * An answer whose status comes after `at` ms and then `pieces` of its body, `every` ms apart: all
   * of it, unless it `stops` there.
   */
  function coming(
    at: number,
    every: number,
    pieces: number,
    stops: 'stops' | '' = '',
  ): Promise<Response> {
    return new Promise((resolve) => {
      setTimeout(() => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            for (let i = 1; i <= pieces; i++)
              setTimeout(() => {
                controller.enqueue(new Uint8Array([1]));
                if (i === pieces && stops === '') controller.close();
              }, i * every);
          },
        });
        resolve(new Response(body));
      }, at);
    });
  }

  it('ends a wait for files whose every answer stops where the one before it did', async () => {
    vi.stubGlobal(
      'fetch',
      // Asked for again every 32 s in the end: one or the other starts to answer every 28 s at most.
      vi.fn((url: string) => coming(url === A ? 0 : 4_000, 0, 0, 'stops')),
    );
    const stop = new AbortController();
    const code = codeInTime([A, B], () => Promise.resolve('code'), {
      signal: stop.signal,
      ms: 30_000,
      most: 4,
    });
    const came = outcome(code.wait());
    // The first asked beside the one that stopped (at 3 s, answered at 7 s) counts once more.
    await vi.advanceTimersByTimeAsync(36_900);
    expect(came()).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(came()).toBeNull();
    stop.abort();
  });

  it.each([
    [
      'that came past the browser’s cache comes into it slowly, from its start',
      71_000,
      [() => coming(0, 1, 20, 'stops'), () => coming(0, 1, 45), () => coming(0, 1_500, 45)],
    ],
    [
      'that came past the browser’s cache after one that stopped further on starts to come into it',
      47_000,
      [
        silent,
        () => coming(0, 1, 5, 'stops'),
        () => coming(5_000, 5_000, 1),
        () => coming(29_000, 1, 1),
      ],
    ],
    [
      'starts over slowly beside a request that stopped short of its end',
      87_000,
      [() => coming(0, 1_000, 37, 'stops'), () => coming(0, 1_000, 45), () => coming(0, 1, 1)],
    ],
  ] as const)('goes on with a wait while a file %s', async (_, whole, answers) => {
    const { code, fetches, stop } = late(
      () => answers[fetches.mock.calls.length - 1]?.() ?? silent(),
    );
    const came = outcome(code.wait());
    await vi.advanceTimersByTimeAsync(whole - 1_000);
    expect(came()).toBe('waiting');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(came()).toBe('code');
    stop.abort();
  });

  it('gives the style sheets their own time, once the files are in', async () => {
    let sheet = document.createElement('link');
    const load = vi.fn(() => {
      sheet = document.createElement('link');
      sheet.rel = 'stylesheet';
      sheet.href = 'https://snow.test/assets/day-1234567.css';
      document.head.append(sheet);
      return new Promise<string>((resolve) => {
        sheet.addEventListener('load', () => {
          resolve('code');
        });
      });
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            setTimeout(() => {
              resolve(new Response('x'));
            }, 25_000);
          }),
      ),
    );
    const stop = new AbortController();
    const slow = codeInTime([A], load, { signal: stop.signal, ms: 30_000, most: 4 });
    const came = outcome(slow.wait());
    await vi.advanceTimersByTimeAsync(25_000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(came()).toBe('waiting');
    sheet.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(0);
    expect(came()).toBe('code');
    stop.abort();
  });

  it('starts a wait’s time again as the style sheets are asked for, and as each is in', async () => {
    let body: ReadableStreamDefaultController<Uint8Array> | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            body ??= controller;
          },
        });
        return Promise.resolve(new Response(stream));
      }),
    );
    const sheet = document.createElement('link');
    let run: (module: string) => void = () => undefined;
    const load = (): Promise<string> => {
      sheet.rel = 'stylesheet';
      sheet.href = 'https://snow.test/assets/day-1234567.css';
      if (!sheet.isConnected) document.head.append(sheet);
      return new Promise((resolve) => {
        run = resolve;
      });
    };
    const stop = new AbortController();
    const code = codeInTime([A], load, { signal: stop.signal, ms: 30_000, most: 4 });
    const came = outcome(code.wait());
    // The end of the file 20 s after the last of it, the sheet 20 s later, and the module's own
    // code 20 s after that.
    await vi.advanceTimersByTimeAsync(20_000);
    body?.close();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(came()).toBe('waiting');
    sheet.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(came()).toBe('waiting');
    run('code');
    await vi.advanceTimersByTimeAsync(0);
    expect(came()).toBe('code');
    stop.abort();
  });

  it('gives a page that slept past the end of a wait’s time that time again, for what came meanwhile', async () => {
    const answers: ((response: Response) => void)[] = [];
    const { code, stop } = late(() => new Promise((resolve) => answers.push(resolve)));
    let slept = 0;
    const clock = performance.now.bind(performance);
    vi.stubGlobal('performance', { now: () => clock() + slept });
    const came = outcome(code.wait());
    await vi.advanceTimersByTimeAsync(1_000);
    // Its timers stop with it: each one due meanwhile runs as it wakes, before an answer is heard.
    slept += 40_000;
    await vi.advanceTimersByTimeAsync(29_000);
    expect(came()).toBe('waiting');
    // And again, as often as it sleeps.
    slept += 600_000;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(came()).toBe('waiting');
    answers[0]?.(new Response('x'));
    await vi.advanceTimersByTimeAsync(0);
    expect(came()).toBe('code');
    stop.abort();
  });

  it('ends a wait in its time once the page is awake, with nothing come while it slept', async () => {
    const { code, stop } = late(silent);
    let slept = 0;
    const clock = performance.now.bind(performance);
    vi.stubGlobal('performance', { now: () => clock() + slept });
    const came = outcome(code.wait());
    slept += 40_000;
    await vi.advanceTimersByTimeAsync(59_900);
    expect(came()).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(came()).toBeNull();
    stop.abort();
  });

  it('takes an error for no answer: with the first request silent, a wait ends in its time', async () => {
    const { code, fetches, stop } = late(() =>
      fetches.mock.calls.length === 1
        ? silent()
        : Promise.resolve(new Response('', { status: 503 })),
    );
    const came = outcome(code.wait());
    await vi.advanceTimersByTimeAsync(29_900);
    expect(came()).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(came()).toBeNull();
    stop.abort();
  });

  it('ends every wait once its tries have failed, and starts them again for the next', async () => {
    let up = false;
    const lost = vi.fn();
    vi.stubGlobal('snowlightLost', lost);
    const { code, fetches, stop } = late(() =>
      up ? Promise.resolve(new Response('x')) : Promise.reject(new TypeError('Failed to fetch')),
    );
    const both = [outcome(code.wait()), outcome(code.wait())];
    await vi.advanceTimersByTimeAsync(6_999);
    expect(both.map((each) => each())).toEqual(['waiting', 'waiting']);
    await vi.advanceTimersByTimeAsync(1);
    expect(both.map((each) => each())).toEqual([null, null]);
    expect(fetches).toHaveBeenCalledTimes(4);
    // The page never loads again for it.
    expect(lost).not.toHaveBeenCalled();
    up = true;
    const next = outcome(code.wait());
    await vi.advanceTimersByTimeAsync(20_000);
    expect(next()).toBe('code');
    stop.abort();
  });

  it('ends its waits when told to, and is tried for once with none', async () => {
    const { code, fetches, stop } = late(silent);
    const came = outcome(code.wait());
    code.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(came()).toBeNull();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetches).toHaveBeenCalledTimes(1);
    stop.abort();

    const other = late(silent);
    void other.code.warm();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(other.fetches).toHaveBeenCalledTimes(1);
    other.stop.abort();
  });
});
