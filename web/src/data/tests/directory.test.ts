import { describe, expect, it, vi } from 'vitest';

import {
  createDirectory,
  directorySource,
  districtBounds,
  loadDirectory,
  parseMeta,
  parsePoints,
  sameDirectory,
  schoolLocation,
} from '../directory';
import { createDataFiles } from '../files';
import { GENERATED_ON, brokenResponse, jsonResponse, testMeta, testPoints } from './builders';
import type { TestSchool } from './builders';

const ROOT = 'https://snow.test/data/';
const SCHOOLS: TestSchool[] = [
  { id: '010000500870', name: 'First', lon: -86.8, lat: 33.5, district: 0 },
  { id: '010000500871', name: 'Second', lon: -86.6, lat: 33.7, district: 0 },
  { id: '290000000001', name: 'Third', lon: -94.5, lat: 39.1, district: 1 },
  { id: 'A1900000', name: 'Fourth', lon: -94.580311, lat: 39.033929, district: -1, kind: 1 },
];
const DISTRICTS = ['0100005', '2900001'];

function directory() {
  const meta = testMeta(SCHOOLS, DISTRICTS);
  const points = parsePoints(testPoints(SCHOOLS, DISTRICTS.length), meta);
  if (points === null) throw new Error('points did not parse');
  return createDirectory(meta, points);
}

describe('meta.json', () => {
  it('reads a well-formed directory', () => {
    const meta = testMeta(SCHOOLS, DISTRICTS);
    expect(parseMeta(JSON.parse(JSON.stringify(meta)))).toEqual(meta);
  });

  it('refuses a file of another version, or whose columns disagree', () => {
    const meta = testMeta(SCHOOLS, DISTRICTS);
    expect(parseMeta({ ...meta, schema_version: 2 })).toBeNull();
    expect(parseMeta({ ...meta, count: 3 })).toBeNull();
    expect(parseMeta({ ...meta, names: meta.names.slice(1) })).toBeNull();
    expect(parseMeta({ ...meta, districts: { ids: DISTRICTS, names: [] } })).toBeNull();
    expect(parseMeta({ ...meta, generated_on: 'yesterday' })).toBeNull();
    expect(parseMeta(null)).toBeNull();
    expect(parseMeta('meta')).toBeNull();
  });
});

describe('points.bin', () => {
  it('places every school to the millionth of a degree, with its district', () => {
    const found = directory();
    expect(found.lngLat[6]).toBeCloseTo(-94.580311, 6);
    expect(found.lngLat[7]).toBeCloseTo(39.033929, 6);
    expect([...found.district]).toEqual([0, 0, 1, -1]);
  });

  it('keeps each place in millionths of a degree too, as the file has it, which the degrees are read from', () => {
    const found = directory();
    expect([...found.e6.slice(6)]).toEqual([-94580311, 39033929]);
    for (let i = 0; i < found.e6.length; i++)
      expect(found.lngLat[i]).toBe((found.e6[i] ?? 0) * 1e-6);
    // A directory made without points.bin (a test's own) works them out from its degrees.
    const points = { lngLat: found.lngLat, district: found.district, kind: found.kind };
    expect([...createDirectory(found.meta, points).e6]).toEqual([...found.e6]);
  });

  it("keeps each school's kind flags: the last one here is private", () => {
    expect([...directory().kind]).toEqual([0, 0, 0, 1]);
  });

  it('refuses bytes that are not the same directory', () => {
    const meta = testMeta(SCHOOLS, DISTRICTS);
    const bytes = testPoints(SCHOOLS, DISTRICTS.length);
    expect(parsePoints(bytes.slice(0, 20), meta)).toBeNull();
    expect(parsePoints(testPoints(SCHOOLS.slice(1), DISTRICTS.length), meta)).toBeNull();
    expect(parsePoints(testPoints(SCHOOLS, 5), meta)).toBeNull();
    const wrongMagic = bytes.slice(0);
    new DataView(wrongMagic).setUint8(0, 0);
    expect(parsePoints(wrongMagic, meta)).toBeNull();
    const badDistrict = bytes.slice(0);
    new DataView(badDistrict).setUint32(16 + 8, 9, true);
    expect(parsePoints(badDistrict, meta)).toBeNull();
  });
});

describe('lookups', () => {
  it('finds schools and districts by id, and says so when there is none', () => {
    const found = directory();
    expect(found.schoolIndex('A1900000')).toBe(3);
    expect(found.schoolIndex('999999999999')).toBe(-1);
    expect(found.districtIndex('2900001')).toBe(1);
    expect(schoolLocation(found, 'A1900000')).toEqual({ lon: -94.580311, lat: 39.033929 });
    expect(schoolLocation(found, 'Z9999999')).toBeNull();
  });

  it('bounds a district by its schools', () => {
    const found = directory();
    const bounds = districtBounds(found, '0100005');
    expect(bounds?.map((value) => Math.round(value * 10) / 10)).toEqual([-86.8, 33.5, -86.6, 33.7]);
    expect(districtBounds(found, '0999999')).toBeNull();
  });

  it('matches a file stamp to the loaded directory', () => {
    const found = directory();
    const stamp = { generated_on: GENERATED_ON, schools: 4, districts: 2 };
    expect(sameDirectory(found, stamp)).toBe(true);
    expect(sameDirectory(found, { ...stamp, generated_on: '2026-02-01' })).toBe(false);
    expect(sameDirectory(found, { ...stamp, schools: 5 })).toBe(false);
  });
});

function serve(meta: unknown, points: ArrayBuffer) {
  return vi.fn((input: string) =>
    Promise.resolve(
      input.endsWith('meta.json') ? jsonResponse(meta) : new Response(new Uint8Array(points)),
    ),
  );
}

/**
 * A response whose body is `bytes` in `pieces`, each `gap` ms after the one before, of which
 * only the first `upTo` ever come: one that stops. It errors once its request is called off, as
 * the browser's does.
 */
function trickle(
  bytes: Uint8Array,
  pieces: number,
  gap: number,
  signal: AbortSignal,
  upTo = pieces,
): Response {
  const size = Math.ceil(bytes.length / pieces);
  const timers: ReturnType<typeof setTimeout>[] = [];
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < upTo; i++) {
        timers.push(
          setTimeout(
            () => {
              controller.enqueue(bytes.slice(i * size, (i + 1) * size));
              if (i === pieces - 1) controller.close();
            },
            gap * (i + 1),
          ),
        );
      }
      signal.addEventListener('abort', () => {
        for (const timer of timers) clearTimeout(timer);
        controller.error(signal.reason);
      });
    },
  });
  return new Response(body);
}

describe('loading', () => {
  it('asks for nothing when the build ships no directory', async () => {
    const fetchImpl = vi.fn<(input: string) => Promise<Response>>();
    const files = createDataFiles(['schools/meta.json'], ROOT);
    expect(await loadDirectory(files, {}, fetchImpl)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('loads both files together', async () => {
    const meta = testMeta(SCHOOLS, DISTRICTS);
    const files = createDataFiles(['schools/meta.json', 'schools/points.bin'], ROOT);
    const loaded = await loadDirectory(files, {}, serve(meta, testPoints(SCHOOLS, 2)));
    expect(loaded?.count).toBe(4);
  });

  it('fails when a file gets no answer, and is null when the server answers with no directory', async () => {
    const meta = testMeta(SCHOOLS, DISTRICTS);
    const points = testPoints(SCHOOLS, 2);
    const files = createDataFiles(['schools/meta.json', 'schools/points.bin'], ROOT);
    const answering = (metaAnswer: () => Response, pointsAnswer: () => Response) =>
      vi.fn((input: string) =>
        Promise.resolve(input.endsWith('meta.json') ? metaAnswer() : pointsAnswer()),
      );
    const pointsOk = () => new Response(new Uint8Array(points));
    // No answer: a failed request, a server's error or a wait it asks for, a body that stops.
    await expect(
      loadDirectory(files, {}, (input: string) =>
        input.endsWith('meta.json')
          ? Promise.reject(new TypeError('Failed to fetch'))
          : Promise.resolve(pointsOk()),
      ),
    ).rejects.toThrow('Failed to fetch');
    await expect(
      loadDirectory(
        files,
        {},
        answering(
          () => jsonResponse(meta),
          () => new Response('', { status: 503 }),
        ),
      ),
    ).rejects.toThrow('HTTP 503');
    await expect(
      loadDirectory(
        files,
        {},
        answering(() => jsonResponse({}, 429), pointsOk),
      ),
    ).rejects.toThrow('HTTP 429');
    await expect(loadDirectory(files, {}, answering(brokenResponse, pointsOk))).rejects.toThrow(
      'network error',
    );
    // An answer with no directory: a file the server does not have, or one that is not JSON.
    expect(
      await loadDirectory(
        files,
        {},
        answering(() => jsonResponse({}, 404), pointsOk),
      ),
    ).toBeNull();
    expect(
      await loadDirectory(
        files,
        {},
        answering(() => new Response('<html>', { status: 200 }), pointsOk),
      ),
    ).toBeNull();
    expect(
      await loadDirectory(
        files,
        {},
        answering(
          () => jsonResponse(meta),
          () => new Response('', { status: 404 }),
        ),
      ),
    ).toBeNull();
  });

  it('reads it again after a read that got no answer, and keeps one the server answered with no directory', async () => {
    const files = createDataFiles(['schools/meta.json', 'schools/points.bin'], ROOT);
    const meta = testMeta(SCHOOLS, DISTRICTS);
    const answers: (() => Response)[] = [() => jsonResponse({}, 503), () => jsonResponse({}, 404)];
    const fetchImpl = vi.fn((input: string) =>
      Promise.resolve(
        input.endsWith('meta.json')
          ? (answers.shift()?.() ?? jsonResponse(meta))
          : new Response(new Uint8Array(testPoints(SCHOOLS, 2))),
      ),
    );
    const source = directorySource(files, { fetch: fetchImpl });
    // A server's error: no answer, so read fails where get gives null, and the next call reads.
    await expect(source.read()).rejects.toThrow('HTTP 503');
    // A 404: the server's word, kept, and nothing downloaded again however often it is asked.
    expect(await source.read()).toBeNull();
    expect(await source.get()).toBeNull();
    expect(await source.read()).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('drops a cached directory older than a file names, once, and loads it again', async () => {
    const files = createDataFiles(['schools/meta.json', 'schools/points.bin'], ROOT);
    const old = testMeta(SCHOOLS, DISTRICTS);
    const fresh = { ...old, generated_on: '2026-02-01' };
    let current: unknown = old;
    const fetchImpl = vi.fn((input: string) =>
      Promise.resolve(
        input.endsWith('meta.json')
          ? jsonResponse(current)
          : new Response(new Uint8Array(testPoints(SCHOOLS, 2))),
      ),
    );
    const evict = vi.fn<(urls: readonly string[]) => Promise<void>>(() => {
      current = fresh;
      return Promise.resolve();
    });
    const source = directorySource(files, { fetch: fetchImpl, evict });
    expect((await source.get())?.meta.generated_on).toBe(GENERATED_ON);
    const stamp = { generated_on: '2026-02-01', schools: 4, districts: 2 };
    expect((await source.get(stamp))?.meta.generated_on).toBe('2026-02-01');
    // Read with no stamp, as the glow's dust reads it (app/data.ts dustSource): the fresh copy.
    expect((await source.get())?.meta.generated_on).toBe('2026-02-01');
    expect(evict).toHaveBeenCalledWith([`${ROOT}schools/meta.json`, `${ROOT}schools/points.bin`]);
    // A stamp naming a directory that never arrives: no second eviction, nothing read with it.
    expect(await source.get({ ...stamp, generated_on: '2026-03-01' })).toBeNull();
    expect(evict).toHaveBeenCalledTimes(1);
  });

  it('gives up both requests once one has had no answer for a while, and reads the directory again at the next call', async () => {
    vi.useFakeTimers();
    try {
      const files = createDataFiles(['schools/meta.json', 'schools/points.bin'], ROOT);
      const meta = testMeta(SCHOOLS, DISTRICTS);
      const signals: AbortSignal[] = [];
      let stalls = 1;
      // The first request for meta.json never answers, as a stalled one, but goes when it is
      // called off, as the browser's does; every other one answers at once.
      const fetchImpl = vi.fn((input: string, init?: RequestInit) => {
        const signal = init?.signal ?? new AbortController().signal;
        signals.push(signal);
        if (input.endsWith('meta.json') && stalls-- > 0) {
          return new Promise<Response>((_, reject) => {
            signal.addEventListener('abort', () => {
              reject(signal.reason as Error);
            });
          });
        }
        return Promise.resolve(
          input.endsWith('meta.json')
            ? jsonResponse(meta)
            : new Response(new Uint8Array(testPoints(SCHOOLS, 2))),
        );
      });
      const source = directorySource(files, { fetch: fetchImpl });
      const first = source.read();
      let failed: unknown = null;
      first.catch((error: unknown) => (failed = error));
      // Nothing for just under the time a read has: it waits on.
      await vi.advanceTimersByTimeAsync(19_999);
      expect(failed).toBeNull();
      // Nothing for the whole of it: both requests are called off, and the read fails.
      await vi.advanceTimersByTimeAsync(1);
      expect(String(failed)).toContain('schools/meta.json: nothing for 20000 ms');
      expect(signals.map((signal) => signal.aborted)).toEqual([true, true]);
      // A school panel's next ask, or the dust's, reads it again, and has it.
      expect((await source.read())?.count).toBe(4);
      expect((await source.get())?.count).toBe(4);
      expect(fetchImpl).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never cuts a slow download that keeps coming, and gives up one whose body stops for a while', async () => {
    vi.useFakeTimers();
    try {
      const files = createDataFiles(['schools/meta.json', 'schools/points.bin'], ROOT);
      const meta = testMeta(SCHOOLS, DISTRICTS);
      const points = new Uint8Array(testPoints(SCHOOLS, 2));
      const signals: AbortSignal[] = [];
      /** meta.json at once, and points.bin in four pieces 15 s apart, the first `upTo` of them. */
      const trickling = (upTo: number) =>
        vi.fn((input: string, init?: RequestInit) => {
          if (input.endsWith('meta.json')) return Promise.resolve(jsonResponse(meta));
          const signal = init?.signal ?? new AbortController().signal;
          signals.push(signal);
          return Promise.resolve(trickle(points, 4, 15_000, signal, upTo));
        });
      const settledBy = (promise: Promise<unknown>) => {
        let done: unknown = 'pending';
        promise.then(
          () => (done = 'read'),
          (error: unknown) => (done = String(error)),
        );
        return () => done;
      };

      // A minute in all, well over the twenty seconds a read may go with nothing: it keeps
      // coming, so it is read whole.
      const slow = loadDirectory(files, {}, trickling(4));
      const slowState = settledBy(slow);
      await vi.advanceTimersByTimeAsync(59_999);
      expect(slowState()).toBe('pending');
      await vi.advanceTimersByTimeAsync(1);
      expect((await slow)?.count).toBe(4);
      expect(signals[0]?.aborted).toBe(false);

      // The first piece, then nothing: given up twenty seconds after that piece came.
      const stopped = loadDirectory(files, {}, trickling(1));
      const stoppedState = settledBy(stopped);
      await vi.advanceTimersByTimeAsync(15_000 + 19_999);
      expect(stoppedState()).toBe('pending');
      await vi.advanceTimersByTimeAsync(1);
      expect(stoppedState()).toContain('schools/points.bin: nothing for 20000 ms');
      expect(signals[1]?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts the server's answer as something heard, as it counts each piece of the body", async () => {
    vi.useFakeTimers();
    try {
      const files = createDataFiles(['schools/meta.json', 'schools/points.bin'], ROOT);
      const meta = testMeta(SCHOOLS, DISTRICTS);
      const points = new Uint8Array(testPoints(SCHOOLS, 2));
      const signals: AbortSignal[] = [];
      // meta.json at once. points.bin's answer comes at 19 s, the first half of its body 2 s
      // later, at 21 s, and then nothing more.
      const fetchImpl = vi.fn((input: string, init?: RequestInit) => {
        if (input.endsWith('meta.json')) return Promise.resolve(jsonResponse(meta));
        const signal = init?.signal ?? new AbortController().signal;
        signals.push(signal);
        return new Promise<Response>((resolve, reject) => {
          const timer = setTimeout(() => {
            resolve(trickle(points, 2, 2_000, signal, 1));
          }, 19_000);
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(signal.reason as Error);
          });
        });
      });
      const read = loadDirectory(files, {}, fetchImpl);
      let state: unknown = 'pending';
      read.then(
        () => (state = 'read'),
        (error: unknown) => (state = String(error)),
      );
      // The answer at 19 s and the piece at 21 s each came within 20 s of the last thing heard:
      // the read is not cut.
      await vi.advanceTimersByTimeAsync(21_000);
      expect(state).toBe('pending');
      expect(signals[0]?.aborted).toBe(false);
      // Then nothing: it is cut 20 s after the piece, at 41 s.
      await vi.advanceTimersByTimeAsync(19_999);
      expect(state).toBe('pending');
      expect(signals[0]?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(state).toContain('schools/points.bin: nothing for 20000 ms');
      expect(signals[0]?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads the directory again at the next call after a read that failed, and keeps it then', async () => {
    const files = createDataFiles(['schools/meta.json', 'schools/points.bin'], ROOT);
    const meta = testMeta(SCHOOLS, DISTRICTS);
    let drops = 1;
    const fetchImpl = vi.fn((input: string) =>
      input.endsWith('meta.json') && drops-- > 0
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve(
            input.endsWith('meta.json')
              ? jsonResponse(meta)
              : new Response(new Uint8Array(testPoints(SCHOOLS, 2))),
          ),
    );
    const source = directorySource(files, { fetch: fetchImpl });
    // A district panel, or the dust, asking for it after one lost request: it comes then.
    expect(await source.get()).toBeNull();
    expect((await source.get())?.count).toBe(4);
    expect((await source.get())?.count).toBe(4);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });
});
