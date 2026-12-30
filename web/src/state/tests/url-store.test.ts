import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CENTER_BOUNDS } from '../../map/basemap/bounds';
import { PANEL_PAGE } from '../../app/page-link';
import { VIEW_STATE, createUrlStore } from '../url-store';
import type { PagedUrlStore, StateOrigin, UrlStore, UrlStoreHost } from '../url-store';
import { formatView, roundView } from '../url';
import type { UrlState } from '../url';

const SCHOOL = '010000500870';
const OTHER = '010000500871';
const DISTRICT = '0100005';

class FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible';
}

/**
 * A browser tab's session history: entries, the current index, pushState and
 * replaceState with their real effect on later entries, and Back and Forward
 * that fire popstate. Timers are Vitest's fake ones.
 */
class FakeTab extends EventTarget implements UrlStoreHost {
  entries: { url: string; state: unknown }[];
  index = 0;
  pushes = 0;
  replaces = 0;
  /** Throw from replaceState this many more times, as Safari does when called too often. */
  refuseReplaces = 0;
  readonly document = new FakeDocument();

  constructor(url: string) {
    super();
    this.entries = [{ url, state: null }];
  }

  get location(): { href: string } {
    return { href: this.entries[this.index]?.url ?? '' };
  }

  readonly history: UrlStoreHost['history'] = ((tab: FakeTab) => ({
    get state(): unknown {
      return tab.entries[tab.index]?.state ?? null;
    },
    pushState(state: unknown, _unused: string, url?: string | URL | null): void {
      tab.pushes += 1;
      tab.entries.splice(tab.index + 1, Infinity, {
        url: new URL(String(url), tab.location.href).href,
        state,
      });
      tab.index += 1;
    },
    replaceState(state: unknown, _unused: string, url?: string | URL | null): void {
      if (tab.refuseReplaces > 0) {
        tab.refuseReplaces -= 1;
        throw new DOMException('Too many calls to replaceState', 'SecurityError');
      }
      tab.replaces += 1;
      tab.entries[tab.index] = { url: new URL(String(url), tab.location.href).href, state };
    },
  }))(this);

  setTimeout(handler: () => void, timeout: number): number {
    return setTimeout(handler, timeout) as unknown as number;
  }

  clearTimeout(id: number | undefined): void {
    clearTimeout(id);
  }

  back(): void {
    this.go(-1);
  }

  forward(): void {
    this.go(1);
  }

  go(delta: number): void {
    const next = this.index + delta;
    if (next < 0 || next >= this.entries.length) return;
    this.index = next;
    this.dispatchEvent(new Event('popstate'));
  }

  hide(): void {
    this.document.visibilityState = 'hidden';
    this.document.dispatchEvent(new Event('visibilitychange'));
  }

  get search(): string {
    return new URL(this.location.href).search;
  }

  urls(): string[] {
    return this.entries.map((entry) => new URL(entry.url).search);
  }
}

function open(url: string): { tab: FakeTab; store: UrlStore; seen: [UrlState, StateOrigin][] } {
  const tab = new FakeTab(url);
  const store = createUrlStore({ host: tab, debounceMs: 300 });
  const seen: [UrlState, StateOrigin][] = [];
  store.subscribe((state, origin) => seen.push([state, origin]));
  return { tab, store, seen };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('opening a link', () => {
  it('reads the state and tells a new subscriber at once', () => {
    const { store, seen } = open(`https://snow.test/?school=${SCHOOL}&at=40,-90,6`);
    expect(store.state).toEqual({
      selection: { kind: 'school', id: SCHOOL },
      view: { lat: 40, lon: -90, zoom: 6 },
    });
    expect(seen).toEqual([[store.state, 'initial']]);
  });

  it('drops junk values from the address without adding history', () => {
    const { tab: t } = open('https://snow.test/?school=abc&at=nope&utm_source=x#top');
    expect(t.location.href).toBe('https://snow.test/?utm_source=x#top');
    expect(t.entries).toHaveLength(1);
    expect(t.pushes).toBe(0);
  });

  it('leaves a clean address untouched', () => {
    const { tab: t } = open(`https://snow.test/?school=${SCHOOL}`);
    expect(t.replaces).toBe(0);
  });
});

describe('map moves', () => {
  it('are written once the map has been still, with replaceState only', () => {
    const { tab: t, store } = open('https://snow.test/');
    for (let i = 0; i < 20; i++) {
      store.setView({ lat: 40 + i / 10, lon: -90, zoom: 6 });
      vi.advanceTimersByTime(50);
    }
    expect(t.replaces).toBe(0);
    vi.advanceTimersByTime(300);
    expect(t.replaces).toBe(1);
    expect(t.pushes).toBe(0);
    expect(t.search).toBe('?at=41.9,-90,6');
    expect(t.entries).toHaveLength(1);
  });

  it('skip views that round to the same link', () => {
    const { tab: t, store, seen } = open('https://snow.test/?at=40,-90,6');
    store.setView({ lat: 40.0001, lon: -90.0001, zoom: 6.001 });
    vi.runAllTimers();
    expect(t.replaces).toBe(0);
    expect(seen).toHaveLength(1);
  });

  it('are written when the page is hidden or closed', () => {
    const { tab: t, store } = open('https://snow.test/');
    store.setView({ lat: 40, lon: -90, zoom: 6 });
    t.hide();
    expect(t.search).toBe('?at=40,-90,6');
    store.setView({ lat: 41, lon: -90, zoom: 6 });
    t.dispatchEvent(new Event('pagehide'));
    expect(t.search).toBe('?at=41,-90,6');
  });

  it('survive Safari refusing a write', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { tab: t, store } = open('https://snow.test/');
    t.refuseReplaces = 2;
    store.setView({ lat: 40, lon: -90, zoom: 6 });
    vi.advanceTimersByTime(300);
    expect(t.search).toBe('');
    vi.runAllTimers();
    expect(t.search).toBe('?at=40,-90,6');
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});

describe('map views no link can open', () => {
  it('are written as no view, so a reload opens the country rather than the nearest coast', () => {
    // Over Honolulu, as Flights can show: a link would open on the California coast.
    const { tab: t, store, seen } = open('https://snow.test/?airport=HNL&at=40,-90,6');
    store.setView({ lat: 21.3, lon: -157.9, zoom: 6 });
    vi.runAllTimers();
    expect(t.search).toBe('?airport=HNL');
    expect(store.state.view).toBeNull();
    expect(seen.at(-1)?.[0].view).toBeNull();
    // Over Guam, west of the antimeridian or in the copy east of it: none either.
    store.setView({ lat: 40, lon: -90, zoom: 6 });
    vi.runAllTimers();
    expect(t.search).toBe('?at=40,-90,6&airport=HNL');
    store.setView({ lat: 13.5, lon: 144.8, zoom: 6 });
    vi.runAllTimers();
    expect(t.search).toBe('?airport=HNL');
    store.setView({ lat: 40, lon: -90, zoom: 6 });
    store.setView({ lat: 13.5, lon: -215.2, zoom: 6 });
    vi.runAllTimers();
    expect(t.search).toBe('?airport=HNL');
    // South of the bounds (Pago Pago) and north of them (the Arctic coast): none.
    store.setView({ lat: -14.3, lon: -100, zoom: 3 });
    vi.runAllTimers();
    expect(t.search).toBe('?airport=HNL');
    store.setView({ lat: 70, lon: -100, zoom: 3 });
    vi.runAllTimers();
    expect(t.search).toBe('?airport=HNL');
    expect(t.pushes).toBe(0);
  });

  it('are the only ones dropped: every view inside the bounds is written as before', () => {
    const [west, south, east, north] = CENTER_BOUNDS;
    const { tab: t, store } = open('https://snow.test/');
    const views = [
      // The bounds' own corners and edges, exactly.
      { lat: south, lon: west, zoom: 4 },
      { lat: north, lon: east, zoom: 4 },
      { lat: south, lon: east, zoom: 9 },
      { lat: north, lon: west, zoom: 9 },
      { lat: (south + north) / 2, lon: west, zoom: 12 },
      // A view MapLibre hands over in the world copy east of the antimeridian.
      { lat: 40, lon: -90 + 360, zoom: 6 },
    ];
    for (let lat = south; lat <= north; lat += 2.75)
      for (let lon = west; lon <= east; lon += 3.25) views.push({ lat, lon, zoom: 5 + (lat % 7) });
    for (const view of views) {
      store.setView(view);
      vi.runAllTimers();
      const rounded = roundView(view);
      expect(rounded).not.toBeNull();
      if (rounded === null) continue;
      expect(t.search, JSON.stringify(view)).toBe(`?at=${formatView(rounded)}`);
    }
  });
});

describe('selection and history', () => {
  it('opening pushes one entry that keeps the view; Back returns to the entry before', () => {
    const { tab: t, store, seen } = open('https://snow.test/?at=40,-90,6');
    store.setView({ lat: 41, lon: -91, zoom: 7 });
    store.select({ kind: 'school', id: SCHOOL });
    // The pending view went to the entry being left, then the school got its own entry.
    expect(t.urls()).toEqual(['?at=41,-91,7', `?school=${SCHOOL}&at=41,-91,7`]);
    expect(t.pushes).toBe(1);

    t.back();
    expect(store.state).toEqual({ selection: null, view: { lat: 41, lon: -91, zoom: 7 } });
    expect(seen.at(-1)?.[1]).toBe('history');

    t.forward();
    expect(store.state.selection).toEqual({ kind: 'school', id: SCHOOL });
    expect(seen.at(-1)?.[1]).toBe('history');
  });

  it('switching between schools pushes, so Back goes to the previous school', () => {
    const { tab: t, store } = open('https://snow.test/');
    store.select({ kind: 'school', id: SCHOOL });
    store.select({ kind: 'district', id: DISTRICT });
    store.select({ kind: 'school', id: OTHER });
    expect(t.urls()).toEqual([
      '',
      `?school=${SCHOOL}`,
      `?district=${DISTRICT}`,
      `?school=${OTHER}`,
    ]);
    t.back();
    expect(store.state.selection).toEqual({ kind: 'district', id: DISTRICT });
  });

  it('closing replaces, so Forward never reopens what was closed', () => {
    const { tab: t, store } = open('https://snow.test/');
    store.select({ kind: 'school', id: SCHOOL });
    store.select(null);
    expect(t.urls()).toEqual(['', '']);
    expect(t.index).toBe(1);
    t.back();
    t.forward();
    expect(store.state.selection).toBeNull();
  });

  it('opening with replace keeps the current entry, so Back leaves the page as before', () => {
    const { tab: t, store, seen } = open('https://snow.test/');
    store.select({ kind: 'school', id: SCHOOL }, { replace: true });
    expect(t.urls()).toEqual([`?school=${SCHOOL}`]);
    expect(t.pushes).toBe(0);
    expect(seen.at(-1)).toEqual([{ selection: { kind: 'school', id: SCHOOL }, view: null }, 'app']);
    // A later pick is a step of its own again.
    store.select({ kind: 'school', id: OTHER });
    expect(t.urls()).toEqual([`?school=${SCHOOL}`, `?school=${OTHER}`]);
  });

  it('going somewhere new pushes one entry with its view, a place with nothing to open too', () => {
    const { tab: t, store, seen } = open('https://snow.test/');
    store.navigate({
      selection: { kind: 'zip', id: '64113' },
      view: { lat: 39.01414, lon: -94.595493, zoom: 12 },
    });
    store.navigate({ selection: null, view: { lat: 39.125155, lon: -94.550313, zoom: 11 } });
    expect(t.urls()).toEqual(['', '?zip=64113&at=39.0141,-94.5955,12', '?at=39.1252,-94.5503,11']);
    expect(t.pushes).toBe(2);
    expect(t.replaces).toBe(0);
    expect(seen.at(-1)).toEqual([
      { selection: null, view: { lat: 39.1252, lon: -94.5503, zoom: 11 } },
      'app',
    ]);

    t.back();
    expect(store.state).toEqual({
      selection: { kind: 'zip', id: '64113' },
      view: { lat: 39.0141, lon: -94.5955, zoom: 12 },
    });
    expect(seen.at(-1)?.[1]).toBe('history');
    t.back();
    expect(store.state).toEqual({ selection: null, view: null });
    expect(t.index).toBe(0);
    t.forward();
    t.forward();
    expect(store.state.view).toEqual({ lat: 39.1252, lon: -94.5503, zoom: 11 });
  });

  it('going somewhere new leaves the current entry with its latest view first', () => {
    const { tab: t, store } = open('https://snow.test/?at=40,-90,6');
    store.setView({ lat: 41, lon: -91, zoom: 7 });
    store.navigate({ selection: null, view: { lat: 39.1, lon: -94.5, zoom: 11 } });
    expect(t.urls()).toEqual(['?at=41,-91,7', '?at=39.1,-94.5,11']);
    vi.runAllTimers();
    expect(t.urls()).toEqual(['?at=41,-91,7', '?at=39.1,-94.5,11']);
  });

  it('going where the address already is adds nothing', () => {
    const {
      tab: t,
      store,
      seen,
    } = open(`https://snow.test/?school=${SCHOOL}&at=39.03393,-94.58031,15`);
    store.navigate({
      selection: { kind: 'school', id: SCHOOL },
      view: { lat: 39.033929, lon: -94.580311, zoom: 15 },
    });
    expect(t.pushes + t.replaces).toBe(0);
    expect(seen).toHaveLength(1);
    // The same school from elsewhere on the map is a step of its own.
    store.setView({ lat: 38, lon: -94, zoom: 9 });
    store.navigate({
      selection: { kind: 'school', id: SCHOOL },
      view: { lat: 39.033929, lon: -94.580311, zoom: 15 },
    });
    expect(t.pushes).toBe(1);
    expect(t.urls()).toEqual([
      `?school=${SCHOOL}&at=38,-94,9`,
      `?school=${SCHOOL}&at=39.03393,-94.58031,15`,
    ]);
  });

  it('going somewhere with a malformed id throws and writes nothing', () => {
    const { tab: t, store } = open('https://snow.test/');
    expect(() => {
      store.navigate({ selection: { kind: 'zip', id: '641' }, view: null });
    }).toThrow(RangeError);
    expect(t.pushes + t.replaces).toBe(0);
    expect(store.state).toEqual({ selection: null, view: null });
  });

  it('selecting what is already open does nothing', () => {
    const { tab: t, store, seen } = open(`https://snow.test/?school=${SCHOOL}`);
    store.select({ kind: 'school', id: SCHOOL });
    expect(t.pushes + t.replaces).toBe(0);
    expect(seen).toHaveLength(1);
  });

  it('a view still waiting when Back is pressed never lands on the other entry', () => {
    const { tab: t, store } = open('https://snow.test/?at=40,-90,6');
    store.select({ kind: 'school', id: SCHOOL });
    store.setView({ lat: 33, lon: -86, zoom: 9 });
    t.back();
    vi.runAllTimers();
    expect(t.urls()).toEqual(['?at=40,-90,6', `?school=${SCHOOL}&at=40,-90,6`]);
    expect(store.state.view).toEqual({ lat: 40, lon: -90, zoom: 6 });
  });

  it('stays quiet when Back only changes the hash', () => {
    const { tab: t, seen } = open(`https://snow.test/?school=${SCHOOL}`);
    t.entries.push({ url: `https://snow.test/?school=${SCHOOL}#legend`, state: null });
    t.forward();
    t.back();
    expect(seen).toHaveLength(1);
  });

  it('cleans junk out of an entry reached with Back', () => {
    const { tab: t, store } = open('https://snow.test/');
    t.entries.unshift({ url: 'https://snow.test/?zip=nope&keep=1', state: null });
    t.index = 1;
    t.back();
    expect(t.location.href).toBe('https://snow.test/?keep=1');
    expect(store.state.selection).toBeNull();
  });

  it('keeps foreign parameters and the hash through every write', () => {
    const { tab: t, store } = open('https://snow.test/?replay=2026-01-12#list');
    store.select({ kind: 'zip', id: '02139' });
    store.setView({ lat: 42.37, lon: -71.1, zoom: 12 });
    vi.runAllTimers();
    expect(t.location.href).toBe(
      'https://snow.test/?zip=02139&at=42.37,-71.1,12&replay=2026-01-12#list',
    );
  });

  it('throws on a malformed id, which only a bug could pass', () => {
    const { store } = open('https://snow.test/');
    expect(() => {
      store.select({ kind: 'school', id: '42' });
    }).toThrow(RangeError);
  });
});

describe('share links', () => {
  it('carry the selection alone, or the view when nothing is selected', () => {
    const { store } = open('https://snow.test/?utm_source=x&at=40,-90,6#legend');
    expect(store.shareUrl()).toBe('https://snow.test/?at=40,-90,6');
    store.select({ kind: 'school', id: SCHOOL });
    expect(store.shareUrl()).toBe(`https://snow.test/?school=${SCHOOL}`);
    expect(store.shareUrl({ view: true })).toBe(`https://snow.test/?school=${SCHOOL}&at=40,-90,6`);
  });
});

describe('destroy', () => {
  it('writes what is pending and stops listening', () => {
    const { tab: t, store, seen } = open('https://snow.test/');
    store.setView({ lat: 40, lon: -90, zoom: 6 });
    store.destroy();
    expect(t.search).toBe('?at=40,-90,6');
    const count = seen.length;
    t.entries.unshift({ url: 'https://snow.test/?zip=02139', state: null });
    t.index = 1;
    t.back();
    expect(seen).toHaveLength(count);
    store.setView({ lat: 1, lon: 1, zoom: 3 });
    vi.runAllTimers();
    expect(t.search).toBe('?zip=02139');
  });
});

describe('in a real document', () => {
  it('uses window by default', () => {
    window.history.replaceState(null, '', '/?keep=1&school=junk');
    const store = createUrlStore();
    expect(window.location.search).toBe('?keep=1');
    store.select({ kind: 'school', id: SCHOOL });
    expect(window.location.search).toBe(`?school=${SCHOOL}&keep=1`);
    store.setView({ lat: 40, lon: -90, zoom: 6 });
    store.flush();
    expect(window.location.search).toBe(`?school=${SCHOOL}&at=40,-90,6&keep=1`);
    store.destroy();
  });
});

describe('a site with a page for each school and district', () => {
  const PAGE = `/schools/al/wrenwood-hill-school-${SCHOOL}/`;
  const NEXT = '/schools/al/wrenwood-park-school-010000500871/';
  const AREA = '/districts/al/wrenwood-public-schools-0100005/';

  function onPages(url: string): { tab: FakeTab; store: PagedUrlStore; seen: StateOrigin[] } {
    const tab = new FakeTab(url);
    const store = createUrlStore({ host: tab, debounceMs: 300, pages: 'nc,al' });
    const seen: StateOrigin[] = [];
    store.subscribe((_state, origin) => seen.push(origin));
    return { tab, store, seen };
  }
  const paths = (tab: FakeTab): string[] =>
    tab.entries.map(({ url }) => url.replace('https://snow.test', ''));

  it('opens on the page’s own address and leaves it as it is, whatever moves', () => {
    const { tab, store } = onPages(`https://snow.test${PAGE}?utm_source=x`);
    expect(store.state).toEqual({ selection: { kind: 'school', id: SCHOOL }, view: null });
    store.setView({ lat: 40, lon: -90, zoom: 12 });
    vi.advanceTimersByTime(300);
    expect(paths(tab)).toEqual([`${PAGE}?utm_source=x`]);
    // The view is kept with the entry, so a reload finds it.
    expect(tab.entries[0]?.state).toEqual({ [VIEW_STATE]: '40,-90,12' });
    expect(createUrlStore({ host: tab, pages: 'nc,al' }).state.view).toEqual({
      lat: 40,
      lon: -90,
      zoom: 12,
    });
    expect(store.shareUrl()).toBe(`https://snow.test${PAGE}`);
    expect(store.shareUrl({ view: true })).toBe(`https://snow.test${PAGE}?at=40,-90,12`);
  });

  it('turns a link by id into the page’s address in place, once the page is known', () => {
    const { tab, store, seen } = onPages(`https://snow.test/?school=${SCHOOL}&at=40,-90,6`);
    expect(paths(tab)).toEqual([`/?school=${SCHOOL}&at=40,-90,6`]);
    store.named(PAGE);
    expect(paths(tab)).toEqual([PAGE]);
    expect(tab.pushes).toBe(0);
    expect(seen).toEqual(['initial']);
    expect(store.state.view).toEqual({ lat: 40, lon: -90, zoom: 6 });
    // Said again, it writes nothing.
    const { replaces } = tab;
    store.named(PAGE);
    expect(tab.replaces).toBe(replaces);
  });

  it('goes to each page’s address, and to the front page’s when what is open closes', () => {
    const { tab, store } = onPages('https://snow.test/');
    store.select({ kind: 'school', id: SCHOOL });
    store.named(PAGE);
    store.navigate({
      selection: { kind: 'school', id: '010000500871' },
      view: { lat: 41, lon: -91, zoom: 12 },
    });
    store.named(NEXT);
    store.select({ kind: 'district', id: '0100005' });
    store.named(AREA);
    expect(paths(tab)).toEqual(['/', PAGE, NEXT, AREA]);
    store.select(null);
    expect(paths(tab)).toEqual(['/', PAGE, NEXT, '/?at=41,-91,12']);
    expect(tab.entries[3]?.state).toBeNull();
    tab.back();
    expect(store.state).toEqual({
      selection: { kind: 'school', id: '010000500871' },
      view: { lat: 41, lon: -91, zoom: 12 },
    });
    // A page known once is its place's address from the start.
    store.select({ kind: 'school', id: SCHOOL });
    expect(paths(tab)).toEqual(['/', PAGE, NEXT, PAGE]);
    // A ZIP code has no page.
    store.select({ kind: 'zip', id: '66206' });
    expect(paths(tab).at(-1)).toBe('/?zip=66206&at=41,-91,12');
  });

  it('never names a page that is not what is open', () => {
    const { tab, store } = onPages(`https://snow.test/?school=${SCHOOL}`);
    store.named(NEXT);
    store.named('/schools/al/');
    expect(paths(tab)).toEqual([`/?school=${SCHOOL}`]);
  });

  it('keeps an address by id in a state that is not listed, and where the site has no pages', () => {
    for (const pages of ['nc,oh', '']) {
      const t = new FakeTab(`https://snow.test/?school=${SCHOOL}`);
      const store = createUrlStore({ host: t, pages });
      store.named(PAGE);
      expect(t.location.href).toBe(`https://snow.test/?school=${SCHOOL}`);
      expect(store.shareUrl()).toBe(`https://snow.test/?school=${SCHOOL}`);
      store.destroy();
    }
  });

  it('reads a page’s address in every state, as with no network, and gives it by id where it is not listed', () => {
    const t = new FakeTab(`https://snow.test${PAGE}`);
    const store = createUrlStore({ host: t, pages: 'nc' });
    expect(store.state.selection).toEqual({ kind: 'school', id: SCHOOL });
    expect(t.location.href).toBe(`https://snow.test/?school=${SCHOOL}`);
  });

  it('takes every state by “all”', () => {
    const t = new FakeTab(`https://snow.test/?school=${SCHOOL}`);
    createUrlStore({ host: t, pages: 'all' }).named(PAGE);
    expect(t.location.href).toBe(`https://snow.test${PAGE}`);
  });

  it('hears a panel name its page on the window, and one that named it before the store was there', () => {
    const t = Object.assign(new FakeTab(`https://snow.test/?school=${SCHOOL}`), {
      snowlightPanel: PAGE,
    });
    const early = createUrlStore({ host: t, pages: 'al' });
    expect(t.location.href).toBe(`https://snow.test${PAGE}`);
    early.select({ kind: 'district', id: '0100005' });
    t.snowlightPanel = AREA;
    t.dispatchEvent(new Event(PANEL_PAGE));
    expect(t.location.href).toBe(`https://snow.test${AREA}`);
  });

  it('writes the page’s address later where the browser refuses it now', () => {
    const { tab, store } = onPages(`https://snow.test/?school=${SCHOOL}`);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    tab.refuseReplaces = 1;
    store.named(PAGE);
    expect(paths(tab)).toEqual([`/?school=${SCHOOL}`]);
    vi.advanceTimersByTime(2_000);
    expect(paths(tab)).toEqual([PAGE]);
    warn.mockRestore();
  });
});
