/**
 * A file read while the page waits on it, so that one lost request does not
 * hold back what waits for as long as the page is open: the live map, dark
 * while a link's past day is on its way (app/replay.ts).
 */

import { fetchFile, noAnswer } from '../data/files';
import type { Fetch } from '../data/files';
import { TRY_TIMES, tries } from './tries';

/**
 * `fetchImpl`, for a file the page holds something back for: a request that stalls is asked again
 * (app/tries.ts) beside the first, which may still answer, never more than two at a time, and the
 * first to come whole calls the other off. One still coming is waited for, not asked again, so a
 * slow link downloads the file once. A request that fails with no other going ends it, as do
 * `wait` ms with nothing more of it and the page awake: the fetch fails. More of it is its status,
 * and each piece past the most of it any request before brought, the first and those asked beside
 * it counted apart: answers that keep stopping are not waited for for good.
 */
export function askedAgain(
  wait: number,
  fetchImpl: Fetch = fetchFile,
  clock: () => number = () => performance.now(),
): Fetch {
  return async (input, init) => {
    const going = new Set<{ readonly stop: AbortController; heard: number }>();
    let heard = clock();
    /** The most of it the first request, and one asked beside it, has brought. */
    const furthest = [-1, -1];
    const attempts = tries(async (count) => {
      // One is still coming: its own try brings it.
      if ([...going].some((request) => clock() - request.heard < TRY_TIMES.deadline))
        return new Promise<never>(() => undefined);
      for (const other of [...going].slice(1)) {
        other.stop.abort();
        going.delete(other);
      }
      const request = { stop: new AbortController(), heard: clock() };
      going.add(request);
      const { signal } = request.stop;
      try {
        // Past the browser's cache beside another, where it would wait behind the one that stalled.
        const response = await fetchImpl(input, {
          ...init,
          ...(count > 0 ? { cache: 'no-store' } : {}),
          signal,
        });
        if (noAnswer(response.status)) {
          await response.body?.cancel();
          throw new Error(`HTTP ${String(response.status)}`);
        }
        const pieces: Uint8Array[] = [];
        let size = 0;
        const reader = response.body?.getReader();
        const kind = Math.min(count, 1);
        for (;;) {
          request.heard = clock();
          if (size > (furthest[kind] ?? -1)) {
            furthest[kind] = size;
            heard = request.heard;
          }
          const piece = await reader?.read();
          if (piece === undefined || piece.done) break;
          pieces.push(piece.value);
          size += piece.value.length;
        }
        const body = new Uint8Array(size);
        size = 0;
        for (const piece of pieces) {
          body.set(piece, size);
          size += piece.length;
        }
        const { status, statusText, headers } = response;
        return new Response(body, { status, statusText, headers });
      } catch (error) {
        going.delete(request);
        // Another still going may bring it; called off for a newer one, it says nothing.
        if (going.size > 0 || signal.aborted) throw error;
        return null;
      }
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const silent = new Promise<null>((resolve) => {
      const check = (): void => {
        // Long past its time: the page slept (a locked phone, a closed lid), and this runs before
        // what came meanwhile is heard. The time starts again.
        if (clock() - heard - wait > TRY_TIMES.deadline) heard = clock();
        const left = heard + wait - clock();
        if (left <= 0) resolve(null);
        else timer = setTimeout(check, left);
      };
      check();
    });
    const response = await Promise.race([attempts.won, silent]);
    clearTimeout(timer);
    attempts.stop();
    for (const { stop } of going) stop.abort();
    if (response === null) throw new Error(`Snowlight: no answer for ${input}`);
    return response;
  };
}

/**
 * `fetchImpl`, keeping what it brings, for files read more than once: only one that got no answer
 * is asked for again.
 */
export function keepingAnswers(fetchImpl: Fetch): Fetch {
  const kept = new Map<string, Response>();
  return async (input, init) => {
    const response = kept.get(input) ?? (await fetchImpl(input, init));
    if (!noAnswer(response.status)) kept.set(input, response);
    return response.clone();
  };
}
