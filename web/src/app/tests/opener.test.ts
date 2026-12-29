/** What the page's head asks for first for a link to one school or district (app/opener.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { linkOf, start } from '../opener';
import { PIN_KEY, encodePin } from '../../state/pin';

const none = (): null => null;
/** The one file every link asks for that the page's code reads, in a build with no data. */
const TILE_JSON = 'https://tiles.openfreemap.org/planet';
const STYLES = [['/assets/school.css'], ['/assets/district.css']] as const;

vi.mock('virtual:snowlight/files/open-map', () => ({
  default: ['/assets/map.js', '/assets/last.js'],
}));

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
    expect(linkOf('?admin', pinned)).toBeNull();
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
    start(...STYLES);
    if (!window.snowlightOpen) throw new Error('nothing opened');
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
    start(...STYLES);
    expect(window.snowlightOpen).toBeUndefined();
    expect(asked).toEqual([]);
    localStorage.setItem(PIN_KEY, encodePin('ZZ000001'));
    start(...STYLES);
    expect(window.snowlightOpen).toMatchObject({ kind: 'school', id: 'ZZ000001' });
  });

  it('opens on a school’s and a district’s own page as a link by its id does', () => {
    expect(open('/schools/ks/wrenwood-hill-201164001574/')).toMatchObject({
      kind: 'school',
      id: '201164001574',
    });
    expect(open('/districts/ks/wrenwood-2011640/?x=1')).toMatchObject({
      kind: 'district',
      id: '2011640',
    });
  });

  it('gives each answer once, whole, to the read that would ask for it', async () => {
    const opening = open('/?school=201164001574');
    expect(asked).toEqual([new URL('/assets/school.css', document.baseURI).href]);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toContain(TILE_JSON);
    const taken = await opening.take(TILE_JSON);
    expect(taken?.headers.get('X-Test')).toBe('1');
    expect(await taken?.text()).toBe('body');
    expect(opening.take(TILE_JSON)).toBeUndefined();
    expect(opening.take('https://elsewhere.test/')).toBeUndefined();
  });

  it('lets a read give up on an answer that does not come, as on its own request', async () => {
    vi.stubGlobal('fetch', (url: string) =>
      url === TILE_JSON ? new Promise(() => undefined) : Promise.resolve(new Response('')),
    );
    const opening = open('/?district=2011640');
    await vi.advanceTimersByTimeAsync(0);
    const controller = new AbortController();
    const read = opening.take(TILE_JSON, { signal: controller.signal });
    controller.abort(new Error('too long'));
    await expect(read).rejects.toThrow('too long');
  });

  it('gives no answer asked for more than 15 s ago, by either clock', async () => {
    const opening = open('/?school=201164001574');
    await vi.advanceTimersByTimeAsync(15_001);
    expect(opening.take(TILE_JSON)).toBeUndefined();

    delete window.snowlightOpen;
    const slept = open('/?school=201164001574');
    await vi.advanceTimersByTimeAsync(0);
    // The device slept: its wall clock went on, the page's timers and the other clock did not.
    vi.setSystemTime(Date.now() + 9 * 3_600_000);
    expect(slept.take(TILE_JSON)).toBeUndefined();
  });

  it('asks for nothing once the page has started without it', () => {
    document.body.innerHTML = '<main class="stage"></main>';
    history.replaceState(null, '', '/?school=201164001574');
    start(...STYLES);
    expect(window.snowlightOpen).toBeUndefined();
    expect(asked).toEqual([]);
    document.body.innerHTML = '';
  });

  it('opens nothing at a bare address the last visit left in another mode', () => {
    localStorage.setItem(PIN_KEY, encodePin('ZZ000001'));
    localStorage.setItem('snowlight:mode', 'flights');
    start(...STYLES);
    expect(window.snowlightOpen).toBeUndefined();
    // An address of its own says what to open whatever was kept (index.html).
    expect(open('/?school=201164001574').id).toBe('201164001574');
  });

  it('makes the map at the place only while the page has it open, with no view of its own', async () => {
    const at = { lat: 39, lon: -94, zoom: 12 };
    const page = (id: string | null, view: typeof at | null = null) => ({
      state: { view, selection: id === null ? null : { id } },
    });
    const opening = open('/?school=201164001574');
    opening.aimAt(() => at);
    expect(await opening.place(page('201164001574'))).toEqual(at);
    expect(await opening.place(page('201164001574', at))).toBeNull();
    expect(await opening.place(page('201164001575'))).toBeNull();
    expect(await opening.place(page(null))).toBeNull();

    // Left while the map was made: nothing waits any longer for the map around it.
    const near = settledOf(opening.near);
    expect(opening.left(page('201164001574'))).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(near.done).toBe(false);
    expect(opening.left(page(null))).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(near.done).toBe(true);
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

  it('counts the 12 s from the map’s code, so a very slow line brings that before the rest', async () => {
    const waiting: (() => void)[] = [];
    vi.stubGlobal('fetch', (url: string) =>
      url.includes('/assets/school.css')
        ? Promise.resolve(new Response(''))
        : new Promise<Response>((resolve) => {
            waiting.push(() => {
              resolve(new Response(''));
            });
          }),
    );
    const opening = open('/?school=201164001574');
    const near = settledOf(opening.near);
    await vi.advanceTimersByTimeAsync(0);
    opening.answer();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(near.done).toBe(false);
    for (const answer of waiting) answer();
    await vi.advanceTimersByTimeAsync(11_900);
    expect(near.done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(near.done).toBe(true);
  });

  it('brings the rest in the end where the map’s code never comes', async () => {
    vi.stubGlobal('fetch', () => new Promise<Response>(() => undefined));
    const near = settledOf(open('/?school=201164001574').near);
    await vi.advanceTimersByTimeAsync(54_100);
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
