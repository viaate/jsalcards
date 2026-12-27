/**
 * The address /?near (near-link.ts): allowed, refused, slow, off the map, and someone already on
 * to something else.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { copy } from '../../copy';
import { nearCopy } from '../../copy-pages';
import type { Place } from '../../map/basemap/limits';
import { NEAR_WAIT_MS, startNear, withoutNear } from '../near-link';

const KANSAS_CITY: Place = { lat: 39.0997, lon: -94.5786 };
const LONDON: Place = { lat: 51.5, lon: -0.12 };

let field: HTMLInputElement;
let stop: AbortController;

beforeEach(() => {
  vi.useFakeTimers();
  field = document.createElement('input');
  field.className = 'search-input';
  field.placeholder = copy.search.placeholder;
  document.body.append(field);
  stop = new AbortController();
  history.replaceState(null, '', '/?near');
});

afterEach(() => {
  stop.abort();
  field.remove();
  history.replaceState(null, '', '/');
  vi.useRealTimers();
});

/** Opens /?near; `answer` is the browser's answer, when it comes. */
function open(opened = false): {
  answer: (place: Place | null) => Promise<void>;
  shown: Place[];
} {
  const shown: Place[] = [];
  let done: (place: Place | null) => void = () => undefined;
  startNear({
    locate: (found) => {
      done = found;
    },
    // The map's own judgment: off the US it stays (map/basemap/index.ts showNear).
    showNear: (place) => {
      shown.push(place);
      return Promise.resolve(place !== LONDON);
    },
    opened: () => opened,
    signal: stop.signal,
  });
  return {
    shown,
    answer: async (place) => {
      done(place);
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

const offered = (): boolean =>
  document.activeElement === field && field.placeholder === nearCopy.typeTown;

describe('withoutNear', () => {
  it.each([
    ['?near', ''],
    ['?near=', ''],
    ['?near&diag=1', '?diag=1'],
    ['?a=1&near=1&b=%20', '?a=1&b=%20'],
    ['?nearby=1', '?nearby=1'],
    ['', ''],
  ])('reads %j as %j', (search, kept) => {
    expect(withoutNear(search)).toBe(kept);
  });
});

describe('/?near', () => {
  it('shows the area where they say yes, and leaves the search field alone', async () => {
    const { answer, shown } = open();
    expect(location.search).toBe('');
    await answer(KANSAS_CITY);
    expect(shown).toEqual([KANSAS_CITY]);
    await vi.advanceTimersByTimeAsync(NEAR_WAIT_MS * 2);
    expect(document.activeElement).not.toBe(field);
    expect(field.placeholder).toBe(copy.search.placeholder);
    // The place is in no address and nothing keeps it.
    expect(location.href).not.toMatch(/39|94/u);
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('offers the search field with a hint where they say no, or are off the map', async () => {
    for (const place of [null, LONDON]) {
      field.blur();
      field.placeholder = copy.search.placeholder;
      const { answer } = open();
      expect(offered()).toBe(false);
      await answer(place);
      expect(offered()).toBe(true);
    }
  });

  it('offers it after a while without an answer, and still takes one that comes later', async () => {
    const { answer, shown } = open();
    await vi.advanceTimersByTimeAsync(NEAR_WAIT_MS - 1);
    expect(offered()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(offered()).toBe(true);
    await answer(KANSAS_CITY);
    expect(shown).toEqual([KANSAS_CITY]);
    expect(field.placeholder).toBe(copy.search.placeholder);
    expect(document.activeElement).not.toBe(field);
  });

  it('leaves someone alone who is typing, has opened a school, or has left', async () => {
    const typing = open();
    field.value = 'spring';
    await typing.answer(KANSAS_CITY);
    expect(typing.shown).toEqual([]);
    field.value = '';
    const reading = open(true);
    await reading.answer(KANSAS_CITY);
    await vi.advanceTimersByTimeAsync(NEAR_WAIT_MS);
    expect(reading.shown).toEqual([]);
    const gone = open();
    stop.abort();
    await gone.answer(null);
    expect(offered()).toBe(false);
  });
});
