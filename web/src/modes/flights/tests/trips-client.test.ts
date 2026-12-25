/** The trips client over a made-up API: a removal of what is gone already, and no answer at all. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, type Api } from '../../../account/api';
import type { AccountStore } from '../../../account/session';
import { TRIPS_LIMIT_MS, createTripsClient } from '../trips';

const client = (call: (signal: AbortSignal | undefined) => Promise<unknown>) =>
  createTripsClient({
    api: {
      root: 'https://api.test',
      call: (
        _method: string,
        _path: string,
        _body: unknown,
        _token: unknown,
        signal?: AbortSignal,
      ) => call(signal),
    } as Api,
    token: () => 'a'.repeat(43),
    signedOut: () => undefined,
  } as unknown as AccountStore);

afterEach(() => {
  vi.useRealTimers();
});

describe('the trips client', () => {
  it('takes a trip that is gone already as removed, and no other failure', async () => {
    const failing = (status: number) =>
      client(() => Promise.reject(new ApiError('not_found', status))).remove('1');
    await expect(failing(404)).resolves.toBeUndefined();
    await expect(failing(503)).rejects.toThrow();
  });

  it('gives a save that gets no answer up after a while', async () => {
    vi.useFakeTimers();
    const saving = client(
      (signal) =>
        new Promise((_, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new ApiError('network', 0));
          });
        }),
    ).add({
      carrier: 'WN',
      number: 1,
      from: 'MCI',
      to: 'LAX',
      day: '2026-01-05',
      leaves: 1,
      lands: 2,
    });
    const refused = expect(saving).rejects.toThrow('network');
    await vi.advanceTimersByTimeAsync(TRIPS_LIMIT_MS);
    await refused;
  });
});
