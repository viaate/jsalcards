import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readUntil, tries } from '../tries';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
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

describe('tries', () => {
  it('brings what the first try brings, and tries no more', async () => {
    const counts: number[] = [];
    const attempts = tries((count) => {
      counts.push(count);
      return Promise.resolve('code');
    });
    await expect(attempts.won).resolves.toBe('code');
    await expect(attempts.first).resolves.toBeUndefined();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(counts).toEqual([0]);
  });

  it('after a failure, tries again a second later, then less and less often, up to every 30 seconds', async () => {
    const counts: number[] = [];
    const attempts = tries((count) => {
      counts.push(count);
      return Promise.reject(new TypeError('Failed to fetch'));
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(await settled(attempts.first)).toBe(true);
    await vi.advanceTimersByTimeAsync(999);
    expect(counts).toEqual([0]);
    await vi.advanceTimersByTimeAsync(1);
    expect(counts).toEqual([0, 1]);
    await vi.advanceTimersByTimeAsync(2_000 + 4_000 + 8_000 + 16_000);
    expect(counts).toEqual([0, 1, 2, 3, 4, 5]);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(counts).toHaveLength(6);
    await vi.advanceTimersByTimeAsync(1);
    expect(counts).toHaveLength(7);
    attempts.stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(counts).toHaveLength(7);
    expect(await settled(attempts.won)).toBe(false);
  });

  it('when a try hangs, gives up waiting on it at its deadline and sets the next going, and a slow one still counts', async () => {
    const answers: ((value: string) => void)[] = [];
    const attempts = tries(
      () =>
        new Promise<string>((resolve) => {
          answers.push(resolve);
        }),
    );
    await vi.advanceTimersByTimeAsync(1_999);
    expect(await settled(attempts.first)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await settled(attempts.first)).toBe(true);
    expect(answers).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(answers).toHaveLength(2);
    // The first, late, before the second.
    answers[0]?.('slow');
    await expect(attempts.won).resolves.toBe('slow');
    answers[1]?.('second');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(answers).toHaveLength(2);
  });

  it('starts the waits again, once, when the first try fails only after later ones have joined it', async () => {
    const counts: number[] = [];
    // One read that stalls, which every try joins, as the school panel's tries join the
    // directory's read (data/directory.ts): it fails at 20 s, given up.
    let fail: (error: Error) => void = () => undefined;
    const stalled = new Promise<never>((_, reject) => {
      fail = reject;
    });
    let next: Promise<string> = stalled;
    const attempts = tries((count) => {
      counts.push(count);
      return next;
    });
    // Tries at 0, 3, 7 and 13 s, each past its deadline; the next would come at 23 s.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(counts).toEqual([0, 1, 2, 3]);
    // Given up at 20 s: the next try comes a second later, not at 23 s, and asks afresh.
    next = Promise.reject(new TypeError('Failed to fetch'));
    next.catch(() => undefined);
    fail(new Error('nothing for 20000 ms'));
    await vi.advanceTimersByTimeAsync(999);
    expect(counts).toEqual([0, 1, 2, 3]);
    await vi.advanceTimersByTimeAsync(1);
    expect(counts).toEqual([0, 1, 2, 3, 4]);
    // That one failed at once: two seconds, then four, as from the start.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(counts).toEqual([0, 1, 2, 3, 4, 5]);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(counts).toEqual([0, 1, 2, 3, 4, 5, 6]);
    attempts.stop();
  });

  it('starts the waits again no more than once, so a host that keeps failing slowly is asked less and less often', async () => {
    const starts: number[] = [];
    let now = 0;
    // Every try fails 10 s after it starts, past its deadline; the first while a later one waits.
    const attempts = tries(() => {
      starts.push(now);
      return new Promise<never>((_, reject) => {
        setTimeout(() => {
          reject(new Error('HTTP 504'));
        }, 10_000);
      });
    });
    for (let step = 0; step < 120; step++) {
      now += 1_000;
      await vi.advanceTimersByTimeAsync(1_000);
    }
    // At 0, 3 and 7 s; the first failing at 10 s, the waits start again: 11 s, then 2, 4, 8, 16
    // and 30 s after each deadline. The later ones failing as slowly start them again no more.
    expect(starts).toEqual([
      0, 3_000, 7_000, 11_000, 15_000, 21_000, 31_000, 49_000, 81_000, 113_000,
    ]);
    attempts.stop();
  });

  it('settles the first try only after what waits on the win has heard it', async () => {
    const heard: string[] = [];
    const attempts = tries(() => Promise.resolve('code'));
    void attempts.won.then(() => heard.push('won'));
    void attempts.first.then(() => heard.push('first'));
    await vi.advanceTimersByTimeAsync(0);
    expect(heard).toEqual(['won', 'first']);
  });
});

describe('readUntil', () => {
  /** Each read's answer in turn, the last one for good, and what was taken. */
  const reading = (answers: (string | null)[]) => {
    const took: (string | null)[] = [];
    let reads = 0;
    const stop = readUntil(
      () => {
        reads += 1;
        return Promise.resolve(
          answers.length > 1 ? (answers.shift() ?? null) : (answers[0] ?? null),
        );
      },
      (value) => took.push(value),
    );
    return { took, reads: () => reads, stop };
  };

  it('reads a file that failed again soon after, and no more once it is in', async () => {
    const file = reading([null, null, 'in']);
    await vi.advanceTimersByTimeAsync(0);
    expect(file.took).toEqual([null]);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(file.took).toEqual([null, null, 'in']);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(file.reads()).toBe(3);
  });

  it('rests while every read fails, and asks again as the network comes back', async () => {
    const file = reading([null]);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(file.reads()).toBe(6);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(file.reads()).toBe(7);
    file.stop();
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(file.reads()).toBe(7);
  });

  it('gives nothing of a read that ends after it was stopped', async () => {
    const file = reading(['late']);
    file.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(file.took).toEqual([]);
  });
});
