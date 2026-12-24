/** What the page's head asks for first for a link to one school or district (app/opener.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { linkOf, start } from '../opener';
import { PIN_KEY, encodePin } from '../../state/pin';

const none = (): null => null;
const STYLES = { school: ['/assets/school.css'], district: ['/assets/district.css'] };

describe('the link an address holds', () => {
  it('is its school, else its district, else the school pinned on the device', () => {
    const pinned = (): string => 'ZZ000001';
    expect(linkOf('?school=201164001574', none)).toEqual({ kind: 'school', id: '201164001574' });
    expect(linkOf('?school=a1b2c3d4&x=1', none)).toEqual({ kind: 'school', id: 'A1B2C3D4' });
    expect(linkOf('?school=201164001574&at=39,-94,12', pinned)?.id).toBe('201164001574');
    expect(linkOf('?district=2011640', pinned)).toEqual({ kind: 'district', id: '2011640' });
    expect(linkOf('', pinned)).toEqual({ kind: 'school', id: 'ZZ000001' });
  });

  it('is none for a ZIP code, a place, a past day, another mode, or an id that is not one', () => {
    const pinned = (): string => 'ZZ000001';
    for (const address of ['?zip=66206', '?at=39,-94,12', '?replay=2026-01-06&school=ZZ000001']) {
      expect(linkOf(address, pinned)).toBeNull();
    }
    expect(linkOf('?mode=flights&school=ZZ000001', pinned)).toBeNull();
    for (const address of ['', '?school=1', '?district=20116400', '?school=20116400157x']) {
      expect(linkOf(address, none)).toBeNull();
    }
  });
});

describe('the opening', () => {
  const asked: string[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    asked.length = 0;
    vi.stubGlobal('fetch', (url: string) => {
      asked.push(url);
      return Promise.resolve(new Response('body', { headers: { 'X-Test': '1' } }));
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    history.replaceState(null, '', '/');
    localStorage.clear();
    delete window.snowlightOpen;
  });
  const open = (address: string): NonNullable<typeof window.snowlightOpen> => {
    history.replaceState(null, '', address);
    start(STYLES);
    if (window.snowlightOpen === undefined) throw new Error('nothing opened');
    return window.snowlightOpen;
  };
  const settledOf = (promise: Promise<unknown>): { done: boolean } => {
    const state = { done: false };
    void promise.then(() => {
      state.done = true;
    });
    return state;
  };

  it('asks for nothing at the bare address, and for the pinned school’s where there is one', () => {
    start(STYLES);
    expect(window.snowlightOpen).toBeUndefined();
    expect(asked).toEqual([]);
    localStorage.setItem(PIN_KEY, encodePin('ZZ000001'));
    start(STYLES);
    expect(window.snowlightOpen).toMatchObject({ kind: 'school', id: 'ZZ000001' });
  });

  it('gives each answer once, whole, to the read that would ask for it', async () => {
    const opening = open('/?school=201164001574');
    const url = new URL('/assets/school.css', document.baseURI).href;
    expect(asked).toContain(url);
    const taken = await opening.take(url);
    expect(taken?.headers.get('X-Test')).toBe('1');
    expect(await taken?.text()).toBe('body');
    expect(opening.take(url)).toBeUndefined();
    expect(opening.take('https://elsewhere.test/')).toBeUndefined();
  });

  it('lets a read give up on an answer that does not come, as on its own request', async () => {
    vi.stubGlobal('fetch', () => new Promise<Response>(() => undefined));
    const opening = open('/?district=2011640');
    const controller = new AbortController();
    const url = new URL('/assets/district.css', document.baseURI).href;
    const read = opening.take(url, { signal: controller.signal });
    controller.abort(new Error('too long'));
    await expect(read).rejects.toThrow('too long');
  });

  it('gives no answer asked for more than 15 s ago', async () => {
    const opening = open('/?school=201164001574');
    await vi.advanceTimersByTimeAsync(15_001);
    expect(opening.take(new URL('/assets/school.css', document.baseURI).href)).toBeUndefined();
  });

  it('holds the map back for the answer, and the rest for the near map', async () => {
    const opening = open('/?school=201164001574');
    const answered = settledOf(opening.answered);
    const near = settledOf(opening.near);
    await vi.advanceTimersByTimeAsync(1000);
    expect([answered.done, near.done]).toEqual([false, false]);
    opening.answer();
    await vi.advanceTimersByTimeAsync(0);
    expect([answered.done, near.done]).toEqual([true, false]);
    opening.arrive();
    await vi.advanceTimersByTimeAsync(0);
    expect(near.done).toBe(true);
  });

  it('never holds anything back for good: 3 s for an answer, 12 s more for the map', async () => {
    const opening = open('/?school=201164001574');
    const answered = settledOf(opening.answered);
    const near = settledOf(opening.near);
    await vi.advanceTimersByTimeAsync(3100);
    expect([answered.done, near.done]).toEqual([true, false]);
    // And the map is made over the country where the place is not known by then.
    await expect(opening.aim).resolves.toBeNull();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(near.done).toBe(true);
  });

  it('starts the map in time where the panel’s code never comes', async () => {
    vi.stubGlobal('fetch', () => new Promise<Response>(() => undefined));
    const opening = open('/?school=201164001574');
    const answered = settledOf(opening.answered);
    await vi.advanceTimersByTimeAsync(11_900);
    expect(answered.done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(answered.done).toBe(true);
  });
});
