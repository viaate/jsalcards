import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MAPLIBRE_URL from 'virtual:snowlight/maplibre-url';

import { askAgain } from '../ask-again';
import { preloadModule } from '../load';

afterEach(() => {
  for (const link of document.head.querySelectorAll('link[rel="modulepreload"]')) link.remove();
});

describe('asking for a module ahead of running it', () => {
  it('adds one module preload for it, however often it is asked for', () => {
    preloadModule('https://snow.test/assets/maplibre-AbCd1234.js');
    preloadModule('https://snow.test/assets/maplibre-AbCd1234.js');
    const links = [...document.head.querySelectorAll('link[rel="modulepreload"]')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://snow.test/assets/maplibre-AbCd1234.js',
    ]);
  });

  it('knows where MapLibre’s page module is served', () => {
    expect(new URL(MAPLIBRE_URL).pathname).toMatch(/\/src\/map\/basemap\/maplibre\.ts$/);
  });
});

describe('asking again for a part of the map that did not come', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** When each ask came, in milliseconds from the first; the first `failing` fail. */
  function part(failing: number): { ask: () => Promise<string>; at: number[] } {
    const start = Date.now();
    const at: number[] = [];
    return {
      at,
      ask: () => {
        at.push(Date.now() - start);
        return at.length > failing
          ? Promise.resolve('the map')
          : Promise.reject(new TypeError(`lost ${String(at.length)}`));
      },
    };
  }

  it('asks once, waiting for nothing, when it comes the first time', async () => {
    const { ask, at } = part(0);
    expect(await askAgain(ask)).toBe('the map');
    expect(at).toEqual([0]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('asks again a second after a lost request, and brings what comes then', async () => {
    const { ask, at } = part(1);
    const coming = askAgain(ask);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await coming).toBe('the map');
    expect(at).toEqual([0, 1_000]);
  });

  it('waits longer each time, and gives up with the last error', async () => {
    const { ask, at } = part(Number.POSITIVE_INFINITY);
    const given = expect(askAgain(ask)).rejects.toThrow('lost 6');
    await vi.advanceTimersByTimeAsync(120_000);
    await given;
    expect(at).toEqual([0, 1_000, 3_000, 7_000, 15_000, 31_000]);
  });

  it('asks again only as often as it is told to', async () => {
    const { ask, at } = part(Number.POSITIVE_INFINITY);
    const given = expect(askAgain(ask, 2)).rejects.toThrow('lost 3');
    await vi.advanceTimersByTimeAsync(120_000);
    await given;
    expect(at).toEqual([0, 1_000, 3_000]);
  });

  it('tells the page’s head at the first failure, so another mode’s mark comes off then', async () => {
    const told = vi.fn();
    window.addEventListener('vite:preloadError', told);
    const { ask } = part(1);
    const coming = askAgain(ask);
    await vi.advanceTimersByTimeAsync(0);
    expect(told).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    await coming;
    expect(told).toHaveBeenCalledTimes(1);
    window.removeEventListener('vite:preloadError', told);
  });
});
