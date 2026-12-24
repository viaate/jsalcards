/**
 * Tries a download that can fail, or hang without failing, until one try
 * works. The next try starts a while after one fails, or after one has gone
 * `deadline` without an answer; a slow try still counts if it comes first.
 * Each wait doubles, up to `longest`. When the first try fails only once a
 * later one is waiting to start (a read that stalled, which the tries since
 * only joined, given up at last), the waits start again from the first: once,
 * so a host that keeps failing slowly is still asked less and less often.
 */

export interface TryTimes {
  /** How long a try has before the next one is set going beside it. */
  readonly deadline: number;
  /** The wait before the second try; each later one doubles. */
  readonly wait: number;
  readonly longest: number;
}

export const TRY_TIMES: TryTimes = { deadline: 2_000, wait: 1_000, longest: 30_000 };

export interface Tries<T> {
  /** What the first try to work brings. */
  readonly won: Promise<T>;
  /** Settles once the first try has worked, failed or gone past its deadline. */
  readonly first: Promise<void>;
  /** No more tries, and none heard from. */
  readonly stop: () => void;
}

export function tries<T>(attempt: (count: number) => Promise<T>, times = TRY_TIMES): Tries<T> {
  let over = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (ms: number, run: () => void): ReturnType<typeof setTimeout> => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!over) run();
    }, ms);
    timers.add(timer);
    return timer;
  };
  const stop = (): void => {
    over = true;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  };
  let win: (value: T) => void = () => undefined;
  const won = new Promise<T>((resolve) => {
    win = resolve;
  });
  let firstOver: () => void = () => undefined;
  const first = new Promise<void>((resolve) => {
    firstOver = resolve;
  });

  let tried = 0;
  /** The next try, while it waits to start. */
  let upcoming: ReturnType<typeof setTimeout> | undefined;
  const after = (wait: number): void => {
    upcoming = later(wait, () => {
      run(Math.min(wait * 2, times.longest));
    });
  };
  const run = (wait: number): void => {
    const count = tried++;
    upcoming = undefined;
    let moved = false;
    const next = (): void => {
      if (moved) return;
      moved = true;
      if (count === 0) firstOver();
      after(wait);
    };
    later(times.deadline, next);
    attempt(count).then(
      (value) => {
        if (over) return;
        stop();
        // Before `first`: what waits on the first try finds what it brought.
        win(value);
        firstOver();
      },
      () => {
        if (over) return;
        if (count === 0 && upcoming !== undefined) {
          clearTimeout(upcoming);
          after(times.wait);
        } else next();
      },
    );
  };
  run(times.wait);
  return { won, first, stop };
}

/**
 * The reads of live files soon after a first read that could not bring them (a panel's, school.ts
 * missingLive; Flights' own): `read` runs TRY_TIMES.wait later, and again each time the wait has
 * doubled, while it resolves false and the next wait is no longer than TRY_TIMES.longest: 1, 2, 4,
 * 8 and 16 s, five reads in all, once a panel or Flights opens. The reads every poll go on beside
 * them as before, so a file that keeps failing is read no more often than that once these are
 * done. Returns the function that stops it.
 */
export function readAgain(read: () => Promise<boolean>, times: TryTimes = TRY_TIMES): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const wait = (ms: number): void => {
    timer = setTimeout(() => {
      void read().then(
        (done) => {
          if (!done && !stopped && ms * 2 <= times.longest) wait(ms * 2);
        },
        () => undefined,
      );
    }, ms);
  };
  wait(times.wait);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/**
 * Reads a file for as long as it is wanted and gives `take` what came, null when a read failed.
 * A read that failed is made again soon after (readAgain), and each time the network comes back.
 * Returns the function that stops it.
 */
export function readUntil<T>(
  read: () => Promise<T | null>,
  take: (value: T | null) => void,
): () => void {
  let over = false;
  const ended = (): boolean => over;
  let stopAgain = (): void => undefined;
  const once = async (): Promise<boolean> => {
    if (ended()) return true;
    const value = await read();
    if (ended()) return true;
    take(value);
    if (value === null) return false;
    stop();
    return true;
  };
  const again = (): void => {
    stopAgain();
    stopAgain = readAgain(once);
  };
  const stop = (): void => {
    over = true;
    stopAgain();
    window.removeEventListener('online', again);
  };
  window.addEventListener('online', again);
  void once().then((done) => {
    if (!done) again();
  });
  return stop;
}
