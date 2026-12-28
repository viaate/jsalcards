/** A file the page waits on: asked for again beside a request that stalls, and given up in time. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { askedAgain, keepingAnswers } from '../asked-again';

describe('askedAgain', () => {
  const FILE = 'https://snow.test/data/replays/2026-01-05.0123456789.json';
  const WAIT = 30_000;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A fetch whose answers the test gives by hand, a piece of the body at a time. */
  function wire() {
    const made: {
      readonly init: RequestInit | undefined;
      readonly answer: (status?: number) => void;
      readonly push: (text: string) => void;
      readonly end: () => void;
      readonly fail: () => void;
    }[] = [];
    const read = askedAgain(WAIT, (_url, init) => {
      let body: ReadableStreamDefaultController<Uint8Array> | undefined;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          body = controller;
        },
      });
      return new Promise<Response>((resolve, reject) => {
        const fail = (): void => {
          reject(new TypeError('Failed to fetch'));
          body?.error(new TypeError('network error'));
        };
        init?.signal?.addEventListener('abort', fail);
        made.push({
          init,
          fail,
          answer: (status = 200) => {
            resolve(new Response(stream, { status }));
          },
          push: (text) => body?.enqueue(new TextEncoder().encode(text)),
          end: () => body?.close(),
        });
      });
    });
    /** What the read has come to, or `waiting`. */
    const outcome = (reading: Promise<Response>) => {
      let state: unknown = 'waiting';
      reading.then(
        async (response) => {
          state = [response.status, await response.text()];
        },
        () => {
          state = 'failed';
        },
      );
      return () => state;
    };
    return { made, read, outcome, off: () => made.map(({ init }) => init?.signal?.aborted) };
  }

  it('asks again beside a request that has stalled, never more than two at a time, and takes the first to come whole', async () => {
    const { made, read, outcome, off } = wire();
    const came = outcome(read(FILE));
    await vi.advanceTimersByTimeAsync(20_000);
    // At 0, 3, 7 and 13 s: the first and the newest are going.
    expect(made.map(({ init }) => init?.cache)).toEqual([
      undefined,
      'no-store',
      'no-store',
      'no-store',
    ]);
    expect(off()).toEqual([false, true, true, false]);
    expect(came()).toBe('waiting');
    made[0]?.answer();
    made[0]?.push('[1,');
    made[0]?.push('2]');
    made[0]?.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(came()).toEqual([200, '[1,2]']);
    expect(off()).toEqual([true, true, true, true]);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(made).toHaveLength(4);
  });

  it('waits for an answer still coming, however long it takes, and asks no other', async () => {
    const { made, read, outcome } = wire();
    const came = outcome(read(FILE));
    made[0]?.answer();
    for (let i = 0; i < 45; i++) {
      await vi.advanceTimersByTimeAsync(1_000);
      made[0]?.push('1');
    }
    expect(made).toHaveLength(1);
    expect(came()).toBe('waiting');
    made[0]?.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(came()).toEqual([200, '1'.repeat(45)]);
  });

  it('fails once nothing more has come of any for its wait, and calls them off', async () => {
    const { made, read, outcome, off } = wire();
    const came = outcome(read(FILE));
    made[0]?.answer();
    made[0]?.push('1');
    await vi.advanceTimersByTimeAsync(WAIT - 1);
    expect(came()).toBe('waiting');
    await vi.advanceTimersByTimeAsync(1);
    expect(came()).toBe('failed');
    expect(off().every((each) => each === true)).toBe(true);
    const asked = made.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(made).toHaveLength(asked);
  });

  it('fails once every answer stops where the ones before it did', async () => {
    const { made, read, outcome } = wire();
    const came = outcome(read(FILE));
    let answered = 0;
    for (let ms = 0; ms < 42_000; ms += 1_000) {
      // Each request's status as it asks, and a piece of its body 5 s later; then nothing. The
      // last are 32 s apart: a wait each of those pieces started again would never end.
      for (; answered < made.length; answered++) {
        const each = made[answered];
        each?.answer();
        setTimeout(() => {
          if (each?.init?.signal?.aborted === false) each.push('1');
        }, 5_000);
      }
      expect(came()).toBe('waiting');
      await vi.advanceTimersByTimeAsync(1_000);
    }
    // 30 s after a request beside the first (asked at 7 s) brought that piece too: no later one
    // brings more.
    expect(came()).toBe('failed');
  });

  it('waits for a request that starts the file over slowly, beside one that stopped short of its end', async () => {
    const { made, read, outcome } = wire();
    const came = outcome(read(FILE));
    /** One piece of the body a second. */
    const pieces = async (request: number, count: number): Promise<void> => {
      for (let i = 0; i < count; i++) {
        await vi.advanceTimersByTimeAsync(1_000);
        made[request]?.push('1');
      }
    };
    made[0]?.answer();
    await pieces(0, 36);
    // Asked for again at 41 s.
    await vi.advanceTimersByTimeAsync(5_000);
    expect(made).toHaveLength(2);
    made[1]?.answer();
    await pieces(1, 45);
    expect(came()).toBe('waiting');
    made[1]?.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(came()).toEqual([200, '1'.repeat(45)]);
  });

  it('gives a page that slept past the end of its wait that time again, for what came meanwhile', async () => {
    let slept = 0;
    const clock = performance.now.bind(performance);
    vi.stubGlobal('performance', { now: () => clock() + slept });
    const { made, read, outcome } = wire();
    const came = outcome(read(FILE));
    await vi.advanceTimersByTimeAsync(1_000);
    // Its timers stop with it: each one due meanwhile runs as it wakes, before the answer is heard.
    slept += 40_000;
    await vi.advanceTimersByTimeAsync(WAIT - 1_000);
    expect(came()).toBe('waiting');
    made[0]?.answer();
    made[0]?.push('1');
    made[0]?.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(came()).toEqual([200, '1']);

    // With nothing come meanwhile it ends in that time.
    const ended = outcome(read(FILE));
    slept += 40_000;
    await vi.advanceTimersByTimeAsync(WAIT * 2 - 100);
    expect(ended()).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(ended()).toBe('failed');
  });

  it.each(['fails', 'is answered with a server’s error'] as const)(
    'ends with a request that %s, but not while the first may still come',
    async (how) => {
      const go = (request: ReturnType<typeof wire>['made'][number] | undefined): void => {
        if (how === 'fails') request?.fail();
        else request?.answer(503);
      };
      const alone = wire();
      const cameAlone = alone.outcome(alone.read(FILE));
      go(alone.made[0]);
      await vi.advanceTimersByTimeAsync(0);
      expect(cameAlone()).toBe('failed');

      const { made, read, outcome } = wire();
      const came = outcome(read(FILE));
      await vi.advanceTimersByTimeAsync(3_000);
      expect(made).toHaveLength(2);
      go(made[1]);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(came()).toBe('waiting');
      made[0]?.answer();
      made[0]?.push('1');
      made[0]?.end();
      await vi.advanceTimersByTimeAsync(0);
      expect(came()).toEqual([200, '1']);
    },
  );

  it('hands on the server’s word that it has no such file', async () => {
    const { made, read, outcome } = wire();
    const came = outcome(read(FILE));
    made[0]?.answer(404);
    made[0]?.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(came()).toEqual([404, '']);
  });
});

describe('keepingAnswers', () => {
  it('keeps an answer for the next read, and asks again after a server’s error', async () => {
    const statuses = [503, 200];
    const wire = vi.fn(() =>
      Promise.resolve(new Response('1', { status: statuses.shift() ?? 500 })),
    );
    const read = keepingAnswers(wire);
    const answers = [];
    for (let i = 0; i < 3; i++) answers.push((await read('/data/replays/index.json')).status);
    expect(answers).toEqual([503, 200, 200]);
    expect(wire).toHaveBeenCalledTimes(2);
  });
});
