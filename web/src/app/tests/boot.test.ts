import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDirectory, parsePoints } from '../../data/directory';
import type { DirectorySource } from '../../data/directory';
import { createDataFiles } from '../../data/files';
import { testMeta, testPoints } from '../../data/tests/builders';
import { DETAILS_INDEX_PATH } from '../../data/details-format';
import type { Basemap } from '../../map/basemap';
import type { DustSource, Glow } from '../../map/glow-mount';
import type { SchoolTapOptions } from '../../map/school-taps';
import type { SearchHit } from '../../search';
import { SHOW_ALL } from '../../state/filter';
import { PIN_KEY, encodePin } from '../../state/pin';
import { createUrlStore } from '../../state/url-store';
import type { UrlStoreHost } from '../../state/url-store';
import { boot } from '../boot';
// Loaded here as well as on demand, so a busy machine's first transform does not run out a wait.
import '../school';
import type { AreaView, BootOptions } from '../boot';
import type { AppData, Target } from '../data';
import type { Screen } from '../frame';
import { PANEL_EDGE, clearOfPanel, fitClearOfPanel, openArea, panelWidth } from '../frame';
import { ZOOM, viewForHit } from '../startup';

/**
 * The taps on the map, as boot wires them (map/school-taps.ts has its own
 * tests): what they are attached with, and the clicks handed to them.
 */
const taps = vi.hoisted(() => ({ attach: vi.fn(), click: vi.fn(), stop: vi.fn() }));
vi.mock('../../map/school-taps', () => ({
  attachSchoolTaps: (...args: unknown[]) => {
    taps.attach(...args);
    return { click: taps.click, stop: taps.stop };
  },
}));

/** How long a test waits for code loaded on demand, on a busy machine. */
const WAIT = { timeout: 4_000 };
const WRENWOOD_HILL = 'A1900000';
const ROOT = 'https://snow.test/data/';

/** A tab's session history: entries, pushState, replaceState, and Back and Forward that fire popstate. */
class FakeTab extends EventTarget implements UrlStoreHost {
  entries: string[];
  index = 0;
  pushes = 0;
  constructor(url: string) {
    super();
    this.entries = [url];
  }
  get url(): string {
    return this.entries[this.index] ?? '';
  }
  get location(): { href: string } {
    return { href: this.url };
  }
  readonly history: UrlStoreHost['history'] = ((tab: FakeTab) => ({
    state: null,
    pushState(_state: unknown, _unused: string, url?: string | URL | null): void {
      tab.pushes += 1;
      tab.entries.splice(tab.index + 1, Infinity, String(url));
      tab.index += 1;
    },
    replaceState(_state: unknown, _unused: string, url?: string | URL | null): void {
      tab.entries[tab.index] = String(url);
    },
  }))(this);
  setTimeout(handler: () => void, timeout: number): number {
    return setTimeout(handler, timeout) as unknown as number;
  }
  clearTimeout(id: number | undefined): void {
    clearTimeout(id);
  }
  /** Back; false when it would leave the page. */
  back(): boolean {
    if (this.index === 0) return false;
    this.index -= 1;
    this.dispatchEvent(new Event('popstate'));
    return true;
  }
  forward(): void {
    if (this.index + 1 >= this.entries.length) return;
    this.index += 1;
    this.dispatchEvent(new Event('popstate'));
  }
  urls(): string[] {
    return this.entries.map((entry) => new URL(entry).search);
  }
}

function withDirectory(): AppData {
  const schools = [
    { id: '010000500870', name: 'First', lon: -86.8, lat: 33.5, district: 0 },
    { id: WRENWOOD_HILL, name: 'Second', lon: -94.580311, lat: 39.033929, district: -1 },
  ];
  const meta = testMeta(schools, ['0100005']);
  const points = parsePoints(testPoints(schools, 1), meta);
  if (points === null) throw new Error('points did not parse');
  const directory = createDirectory(meta, points);
  const source: DirectorySource = {
    get: () => Promise.resolve(directory),
    read: () => Promise.resolve(directory),
  };
  return {
    files: createDataFiles(['schools/meta.json', 'schools/points.bin'], ROOT),
    directories: () => Promise.resolve(source),
  };
}

/** A glow layer that draws nothing, and hears what it is told. */
function fakeGlow() {
  return {
    light: vi.fn(),
    lit: null,
    dust: vi.fn<(source: DustSource) => void>(),
    showSchools: vi.fn<(shows: (flags: number) => boolean) => void>(),
    select: vi.fn<(id: string | null) => void>(),
    specks: null,
    remove: vi.fn(),
  };
}

const NO_DATA: AppData = {
  files: createDataFiles([], ROOT),
  directories: () => Promise.resolve(null),
};

function start(
  url: string,
  data: AppData,
  moved = false,
  glow: Glow | null = null,
  frame?: BootOptions['frame'],
  late: Pick<BootOptions, 'addressOpens' | 'formats' | 'opening' | 'locate'> & {
    national?: boolean;
  } = {},
) {
  const tab = new FakeTab(url);
  const links = createUrlStore({ host: tab });
  const controller = new AbortController();
  const shown: Target[] = [];
  const results: unknown[] = [];
  // A map that is up but never finishes its first frame, and no glow layer on it.
  const map = {
    moved,
    national: late.national ?? false,
    ready: new Promise<void>(() => undefined),
    showSchools: () => undefined,
    controlsChanged: () => undefined,
  } as unknown as Basemap;
  const options: BootOptions = {
    links,
    map: Promise.resolve(map),
    glow: Promise.resolve(glow),
    signal: controller.signal,
    show: (target) => shown.push(target),
    listId: 'list',
    onResults: (next) => results.push(next),
    data,
    ...(frame === undefined ? {} : { frame }),
    ...late,
  };
  const services = boot(options);
  return { tab, links, controller, shown, results, services };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

/** A link's opening (app/opening.ts) for school `id`, with files the page's head never asked for. */
function openingOn(id: string, known = false) {
  let arrive = (): void => undefined;
  const near = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  return {
    kind: 'school' as const,
    id,
    file: null,
    part: null,
    take: () => undefined,
    answered: Promise.resolve(),
    answer: vi.fn(),
    near,
    arrive: vi.fn(() => {
      arrive();
    }),
    aim: Promise.resolve(known ? () => null : null),
    aimAt: vi.fn(),
    place: () => Promise.resolve(null),
    left: () => false,
    coded: Promise.resolve(),
  };
}

describe('a link the page opened early', () => {
  const link = `https://snow.test/?school=${WRENWOOD_HILL}`;

  it('leaves the map where it was made, at the school, and else goes there from the country', async () => {
    for (const known of [true, false]) {
      const opening = openingOn(WRENWOOD_HILL, known);
      const late = { opening, national: !known };
      const { shown, controller } = start(link, withDirectory(), false, null, undefined, late);
      await settle();
      expect(shown).toHaveLength(known ? 0 : 1);
      // Its own file did not come: the map is told so, and is made over the country.
      expect(opening.aimAt).toHaveBeenCalledWith(null);
      controller.abort();
    }
  });

  it('goes to the place from a map made over the country before the address was read', async () => {
    const opening = openingOn(WRENWOOD_HILL, true);
    const late = { opening, national: true };
    const { shown, controller } = start(link, withDirectory(), false, null, undefined, late);
    await vi.waitFor(() => {
      expect(shown).toHaveLength(1);
    }, WAIT);
    controller.abort();
  });

  it('holds nothing back for a school that has no place on the map', async () => {
    const opening = openingOn('ZZ999999');
    const late = { opening, national: true };
    const at = 'https://snow.test/?school=ZZ999999';
    const { controller } = start(at, withDirectory(), false, null, undefined, late);
    await vi.waitFor(() => {
      expect(opening.arrive).toHaveBeenCalled();
    }, WAIT);
    controller.abort();
  });

  it('reads no school for the glow before the map around it is drawn', async () => {
    const glow = fakeGlow();
    const opening = openingOn(WRENWOOD_HILL);
    const { controller } = start(link, withDirectory(), false, glow, undefined, { opening });
    await settle();
    expect(glow.dust).not.toHaveBeenCalled();
    opening.arrive();
    await vi.waitFor(() => {
      expect(glow.dust).toHaveBeenCalled();
    }, WAIT);
    controller.abort();
  });

  it('waits for nothing more once someone closes it or picks another', async () => {
    const opening = openingOn(WRENWOOD_HILL, true);
    const { links, controller } = start(link, NO_DATA, false, null, undefined, {
      opening,
    });
    await settle();
    expect(opening.arrive).not.toHaveBeenCalled();
    links.select({ kind: 'school', id: '010000500870' });
    expect(opening.arrive).toHaveBeenCalled();
    controller.abort();
  });
});

describe('at startup', () => {
  it('a plain visit opens the pinned school without a history entry, and opens straight at it', async () => {
    localStorage.setItem(PIN_KEY, encodePin(WRENWOOD_HILL));
    const { tab, links, shown, controller } = start('https://snow.test/', withDirectory());
    expect(links.state.selection).toEqual({ kind: 'school', id: WRENWOOD_HILL });
    expect(tab.url).toBe(`https://snow.test/?school=${WRENWOOD_HILL}`);
    expect(tab.pushes).toBe(0);
    await settle();
    // Straight at its view, with no flight on the way (Basemap openAt).
    expect(shown).toEqual([
      { view: { lon: -94.580311, lat: 39.033929, zoom: ZOOM.school }, open: true },
    ]);
    controller.abort();
  });

  it('asks where they are for /?near alone, and leaves the pinned school closed', async () => {
    localStorage.setItem(PIN_KEY, encodePin(WRENWOOD_HILL));
    const asked = vi.fn();
    try {
      for (const [query, times] of [
        ['?near', 1],
        [`?school=${WRENWOOD_HILL}&near`, 0],
        ['?at=39.045,-94.595,13.2&near', 0],
        ['?nearby', 0],
        ['', 0],
      ] as const) {
        asked.mockClear();
        history.replaceState(null, '', `/${query}`);
        const { links, shown, controller } = start(
          `https://snow.test/${query}`,
          withDirectory(),
          false,
          null,
          undefined,
          { locate: asked },
        );
        if (times > 0) {
          await vi.waitFor(() => {
            expect(asked).toHaveBeenCalled();
          }, WAIT);
          expect(links.state.selection).toBeNull();
          expect(shown).toEqual([]);
        }
        await settle();
        expect(asked, query).toHaveBeenCalledTimes(times);
        controller.abort();
      }
    } finally {
      history.replaceState(null, '', '/');
    }
  });

  it('a link with a view opens as sent: no pin, no move', async () => {
    localStorage.setItem(PIN_KEY, encodePin(WRENWOOD_HILL));
    const { links, shown, controller } = start(
      'https://snow.test/?at=39.045,-94.595,13.2',
      withDirectory(),
    );
    await settle();
    expect(links.state.selection).toBeNull();
    expect(shown).toEqual([]);
    controller.abort();
  });

  it('a linked school the directory places moves the map, unless someone moved it first', async () => {
    const first = start(`https://snow.test/?school=${WRENWOOD_HILL}`, withDirectory());
    await settle();
    // Straight at it, as the pinned school opens.
    expect(first.shown).toEqual([
      { view: { lon: -94.580311, lat: 39.033929, zoom: ZOOM.school }, open: true },
    ]);
    first.controller.abort();

    const moved = start(`https://snow.test/?school=${WRENWOOD_HILL}`, withDirectory(), true);
    await settle();
    expect(moved.shown).toEqual([]);
    moved.controller.abort();
  });

  it('with the address read late, opens the pinned school once it opens, and nothing when it took the app’s', async () => {
    localStorage.setItem(PIN_KEY, encodePin(WRENWOOD_HILL));
    let read: (opens: boolean) => void = () => undefined;
    const reading = new Promise<boolean>((resolve) => {
      read = resolve;
    });
    const late = start('https://snow.test/', withDirectory(), false, null, undefined, {
      addressOpens: reading,
    });
    await settle();
    expect(late.links.state.selection).toBeNull();
    expect(late.shown).toEqual([]);
    read(true);
    await settle();
    expect(late.links.state.selection).toEqual({ kind: 'school', id: WRENWOOD_HILL });
    expect(late.tab.pushes).toBe(0);
    expect(late.shown).toEqual([
      { view: { lon: -94.580311, lat: 39.033929, zoom: ZOOM.school }, open: true },
    ]);
    late.controller.abort();

    const taken = start('https://snow.test/', withDirectory(), false, null, undefined, {
      addressOpens: Promise.resolve(false),
    });
    await settle();
    expect(taken.links.state.selection).toBeNull();
    expect(taken.shown).toEqual([]);
    taken.controller.abort();
  });

  it('with no data shipped, a linked school stays linked and the map stays put', async () => {
    const { links, shown, controller } = start(
      `https://snow.test/?school=${WRENWOOD_HILL}`,
      NO_DATA,
    );
    await settle();
    expect(links.state.selection).toEqual({ kind: 'school', id: WRENWOOD_HILL });
    expect(shown).toEqual([]);
    controller.abort();
  });
});

describe('search', () => {
  it('is off, and shows nothing, when no index is published', async () => {
    const { services, results, controller } = start('https://snow.test/', NO_DATA);
    expect(services.searchable).toBe(false);
    services.warmSearch();
    services.query('kansas city');
    await settle();
    expect(results.every((next) => next === null)).toBe(true);
    controller.abort();
  });

  const SCHOOL_HIT: SearchHit = {
    kind: 'school',
    id: WRENWOOD_HILL,
    name: 'THE WRENWOOD HILL SCHOOL - FOXMERE CAMPUS',
    sub: '',
    state: 'MO',
    lat: 39.033929,
    lon: -94.580311,
    match: 'prefix',
    highlight: [],
  };
  const ZIP_HIT: SearchHit = {
    ...SCHOOL_HIT,
    kind: 'zip',
    id: '64113',
    name: '64113',
    lat: 39.01414,
    lon: -94.595493,
  };
  const CITY_HIT: SearchHit = {
    ...SCHOOL_HIT,
    kind: 'city',
    id: '2938000',
    name: 'Kansas City',
    lat: 39.125155,
    lon: -94.550313,
  };

  it('a picked result opens what it names and moves the map there', () => {
    const { services, links, tab, shown, controller } = start('https://snow.test/', NO_DATA);
    services.pick(SCHOOL_HIT);
    expect(links.state).toEqual({
      selection: { kind: 'school', id: WRENWOOD_HILL },
      view: { lat: 39.03393, lon: -94.58031, zoom: ZOOM.school },
    });
    expect(tab.pushes).toBe(1);
    expect(shown).toEqual([{ view: { lat: 39.033929, lon: -94.580311, zoom: ZOOM.school } }]);
    controller.abort();
  });

  it('a picked school is framed clear of its panel, in the link and on the map alike', () => {
    const frame = vi.fn((view: { lat: number; lon: number; zoom: number }, opened: unknown) =>
      opened === null ? view : { ...view, lon: view.lon - 0.004 },
    );
    const { services, links, shown, controller } = start(
      'https://snow.test/',
      NO_DATA,
      false,
      null,
      frame,
    );
    services.pick(SCHOOL_HIT);
    expect(frame).toHaveBeenCalledWith(
      { lat: 39.033929, lon: -94.580311, zoom: ZOOM.school },
      { kind: 'school', id: WRENWOOD_HILL },
    );
    expect(links.state.view).toEqual({ lat: 39.03393, lon: -94.58431, zoom: ZOOM.school });
    expect(shown).toEqual([{ view: { lat: 39.033929, lon: -94.584311, zoom: ZOOM.school } }]);
    // A city opens no panel: its view is its own.
    services.pick(CITY_HIT);
    expect(shown[1]).toEqual({ view: { lat: 39.125155, lon: -94.550313, zoom: ZOOM.city } });
    controller.abort();
  });

  it('a linked school the map goes to by itself is framed clear of its panel too', async () => {
    const frame = (view: { lat: number; lon: number; zoom: number }) => ({ ...view, lat: 0 });
    const { shown, controller } = start(
      `https://snow.test/?school=${WRENWOOD_HILL}`,
      withDirectory(),
      false,
      null,
      frame,
    );
    await settle();
    expect(shown).toEqual([{ view: { lon: -94.580311, lat: 0, zoom: ZOOM.school }, open: true }]);
    controller.abort();
  });

  it('on a screen, frames a picked school clear of its panel, and a city as it is', () => {
    const tab = new FakeTab('https://snow.test/');
    const shown: Target[] = [];
    const screen = { width: 1440, height: 900, top: 64 };
    const controller = new AbortController();
    const services = boot({
      links: createUrlStore({ host: tab }),
      map: Promise.resolve(undefined),
      glow: Promise.resolve(null),
      signal: controller.signal,
      show: (target) => shown.push(target),
      screen: () => screen,
      listId: 'list',
      onResults: () => undefined,
      data: NO_DATA,
    });
    services.pick(SCHOOL_HIT);
    expect(shown[0]).toEqual({ view: clearOfPanel(viewForHit(SCHOOL_HIT), screen) });
    services.pick(CITY_HIT);
    expect(shown[1]).toEqual({ view: viewForHit(CITY_HIT) });
    controller.abort();
  });

  it('reads a school for its panel, and says there is none without its record', async () => {
    const { services, controller } = start('https://snow.test/', NO_DATA);
    const views: unknown[] = [];
    const hint = { id: WRENWOOD_HILL, name: 'The Wrenwood Hill School', sub: 'Kansas City, MO' };
    const stop = services.watchSchool(WRENWOOD_HILL, hint, (view) => views.push(view));
    await vi.waitFor(() => {
      expect(views).toHaveLength(2);
    }, WAIT);
    // What the pick knew, then that, for good: this build ships no records.
    expect(views[0]).toMatchObject({ name: 'The Wrenwood Hill School', loading: true });
    expect(views[1]).toMatchObject({ name: 'The Wrenwood Hill School', loading: false, facts: [] });
    stop();
    const none: unknown[] = [];
    services.watchSchool(WRENWOOD_HILL, null, (view) => none.push(view));
    await vi.waitFor(() => {
      expect(none).toEqual([null]);
    }, WAIT);
    expect(services.pins.school).toBeNull();
    controller.abort();
  });

  it('names the front page for a link to a school or a district there is none of, and no page before it knows', async () => {
    const canonical = (): string | null =>
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? null;
    const address = `https://snow.test/?school=${WRENWOOD_HILL}`;
    const { services, links, controller } = start(address, NO_DATA);
    expect(canonical()).toBeNull();
    const views: unknown[] = [];
    services.watchSchool(WRENWOOD_HILL, null, (view) => views.push(view));
    await vi.waitFor(() => {
      expect(views).toEqual([null]);
    }, WAIT);
    expect(canonical()).toBe('https://snowlightmap.com/');
    // The map moved under it changes nothing.
    links.setView({ lat: 39, lon: -95, zoom: 9 });
    expect(canonical()).toBe('https://snowlightmap.com/');
    // Another one, looked for next, names none again until it is known.
    links.select({ kind: 'school', id: '010000500870' });
    expect(canonical()).toBeNull();
    controller.abort();
    expect(canonical()).toBeNull();

    const none = start('https://snow.test/?district=2099990', withDirectory());
    expect(canonical()).toBeNull();
    await vi.waitFor(() => {
      expect(canonical()).toBe('https://snowlightmap.com/');
    }, WAIT);
    none.controller.abort();
  });

  it('asks for the panel’s and the menu’s code only once the formatters they import are in', async () => {
    let formatted: () => void = () => undefined;
    const formats = new Promise<void>((resolve) => {
      formatted = resolve;
    });
    const { services, controller } = start('https://snow.test/', NO_DATA, false, null, undefined, {
      formats,
    });
    const views: unknown[] = [];
    const hint = { id: WRENWOOD_HILL, name: 'The Wrenwood Hill School', sub: 'Kansas City, MO' };
    services.watchSchool(WRENWOOD_HILL, hint, (view) => views.push(view));
    let read = false;
    void services.menu().then(() => {
      read = true;
    });
    await settle();
    expect(views).toEqual([]);
    expect(read).toBe(false);
    formatted();
    await vi.waitFor(() => {
      expect(views).toHaveLength(2);
      expect(read).toBe(true);
    }, WAIT);
    controller.abort();
  });

  it('a picked city is a step of its own: Back returns to the ZIP code before it, then to the start', () => {
    const { services, links, tab, shown, controller } = start('https://snow.test/', NO_DATA);
    services.pick(ZIP_HIT);
    expect(tab.pushes).toBe(1);
    services.pick(CITY_HIT);
    // The city closes the ZIP code in a new entry, which holds where the map went.
    expect(tab.pushes).toBe(2);
    expect(links.state).toEqual({
      selection: null,
      view: { lat: 39.1252, lon: -94.5503, zoom: ZOOM.city },
    });
    expect(tab.urls()).toEqual([
      '',
      '?zip=64113&at=39.0141,-94.5955,12',
      '?at=39.1252,-94.5503,11',
    ]);
    expect(shown).toEqual([
      { view: { lat: 39.01414, lon: -94.595493, zoom: ZOOM.zip } },
      { view: { lat: 39.125155, lon: -94.550313, zoom: ZOOM.city } },
    ]);

    expect(tab.back()).toBe(true);
    expect(links.state).toEqual({
      selection: { kind: 'zip', id: '64113' },
      view: { lat: 39.0141, lon: -94.5955, zoom: ZOOM.zip },
    });
    expect(tab.back()).toBe(true);
    expect(links.state).toEqual({ selection: null, view: null });
    tab.forward();
    tab.forward();
    expect(links.state.view).toEqual({ lat: 39.1252, lon: -94.5503, zoom: ZOOM.city });
    controller.abort();
  });

  it('a city picked from a fresh visit leaves the start one Back away', () => {
    const { services, tab, controller } = start('https://snow.test/', NO_DATA);
    services.pick(CITY_HIT);
    expect(tab.pushes).toBe(1);
    expect(tab.back()).toBe(true);
    expect(tab.url).toBe('https://snow.test/');
    controller.abort();
  });

  it('picking the city the map is already on adds nothing', () => {
    const { services, tab, controller } = start('https://snow.test/', NO_DATA);
    services.pick(CITY_HIT);
    services.pick(CITY_HIT);
    expect(tab.pushes).toBe(1);
    controller.abort();
  });

  it('the wordmark goes back to the start as a step of its own: Back returns to the school', () => {
    const { services, links, tab, shown, controller } = start('https://snow.test/', NO_DATA);
    services.pick(SCHOOL_HIT);
    services.home();
    expect(links.state).toEqual({ selection: null, view: null });
    expect(tab.pushes).toBe(2);
    expect(tab.urls()).toEqual(['', `?school=${WRENWOOD_HILL}&at=39.03393,-94.58031,15`, '']);
    // The map is the page's to move: boot sends it nowhere.
    expect(shown).toHaveLength(1);
    expect(tab.back()).toBe(true);
    expect(links.state.selection).toEqual({ kind: 'school', id: WRENWOOD_HILL });
    controller.abort();
  });

  it('the wordmark at the start adds nothing, and keeps the pin', () => {
    localStorage.setItem(PIN_KEY, encodePin(WRENWOOD_HILL));
    const { services, links, tab, controller } = start(
      'https://snow.test/?at=39,-94.6,11',
      NO_DATA,
    );
    services.home();
    expect(tab.pushes).toBe(1);
    expect(tab.url).toBe('https://snow.test/');
    services.home();
    expect(tab.pushes).toBe(1);
    expect(links.state).toEqual({ selection: null, view: null });
    expect(services.pins.school).toBe(WRENWOOD_HILL);
    controller.abort();
  });

  it('the wordmark from a pinned school a plain visit opened leaves it one Back away, still pinned', () => {
    localStorage.setItem(PIN_KEY, encodePin(WRENWOOD_HILL));
    const { services, links, tab, controller } = start('https://snow.test/', NO_DATA);
    expect(links.state.selection).toEqual({ kind: 'school', id: WRENWOOD_HILL });
    services.home();
    expect(tab.urls()).toEqual([`?school=${WRENWOOD_HILL}`, '']);
    expect(services.pins.school).toBe(WRENWOOD_HILL);
    controller.abort();
  });

  it('a result whose id a link cannot carry still takes the map there, as a step of its own', () => {
    const { services, links, tab, shown, controller } = start(
      `https://snow.test/?zip=64113`,
      NO_DATA,
    );
    services.pick({ ...SCHOOL_HIT, id: 'not-an-id' });
    expect(tab.pushes).toBe(1);
    expect(links.state.selection).toBeNull();
    expect(shown).toHaveLength(1);
    expect(tab.back()).toBe(true);
    expect(links.state.selection).toEqual({ kind: 'zip', id: '64113' });
    controller.abort();
  });
});

describe('a ZIP code', () => {
  const ZIP_PICK = { kind: 'zip', id: '64112', lat: 39.036004, lon: -94.59525 } as const;
  /** The schools around 64112, made up for these tests in the area files' shape. */
  const AREA = [
    '64112',
    -94.59525,
    39.036004,
    ['MO'],
    [[1, 'A1900000', 194, -94.580311, 39.033929]],
    [[0, '290002502748', 1881, -94.58, 39.05]],
  ];
  /** Those two schools as the detail files have them, in the directory's order. */
  const ROWS = [
    [
      '290002502748',
      'ALLEN VILLAGE HIGH SCHOOL',
      2,
      0,
      '2900025',
      'ALLEN VILLAGE',
      null,
      'KANSAS CITY',
      'MO',
      '64111',
      null,
      '09',
      '12',
      130,
      null,
      [],
    ],
    [
      'A1900000',
      'THE WRENWOOD HILL SCHOOL - FOXMERE CAMPUS',
      1,
      null,
      null,
      null,
      null,
      'KANSAS CITY',
      'MO',
      '64112',
      null,
      'PK',
      '12',
      1180,
      null,
      [],
    ],
  ];
  const BOX = [-94.59525, 39.033929, -94.58, 39.05] as const;
  const STAMP = { generated_on: '2026-01-05', schools: 2, districts: 1 };
  const screen = { width: 1440, height: 900, top: 64 };

  function withAreas(): AppData {
    return {
      files: createDataFiles(['schools/areas/index.json', DETAILS_INDEX_PATH], ROOT),
      directories: () => Promise.resolve(null),
    };
  }

  /** Answers the area files' index and shard, each at once or when `hold` lets it. */
  function serveAreas(hold: Promise<void> = Promise.resolve()) {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      await hold;
      const url = input instanceof Request ? input.url : input.toString();
      const index = url.endsWith('index.json');
      const shard = { schema_version: 1, directory: STAMP, shards: 1, files: ['0.json'] };
      const body = url.includes('/schools/details/')
        ? index
          ? { ...shard, first_ids: ['290002502748'] }
          : { schema_version: 1, directory: STAMP, first: 0, rows: ROWS }
        : index
          ? { ...shard, first_zips: ['64112'] }
          : { schema_version: 1, directory: STAMP, first: '64112', areas: [AREA] };
      return new Response(JSON.stringify(body));
    });
  }

  function startOnScreen(url: string, data: AppData, map?: Basemap) {
    const tab = new FakeTab(url);
    const shown: Target[] = [];
    const controller = new AbortController();
    const links = createUrlStore({ host: tab });
    const services = boot({
      links,
      map: Promise.resolve(map),
      glow: Promise.resolve(null),
      signal: controller.signal,
      show: (target) => shown.push(target),
      screen: () => screen,
      listId: 'list',
      onResults: () => undefined,
      data,
    });
    return { services, shown, controller, links, tab };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a pick flies to it clear of its panel, then takes in every school of its area beside it', async () => {
    serveAreas();
    const { services, shown, controller, links } = startOnScreen('https://snow.test/', withAreas());
    services.pick(ZIP_PICK);
    expect(links.state.selection).toEqual({ kind: 'zip', id: '64112' });
    expect(shown[0]).toEqual({ view: clearOfPanel(viewForHit(ZIP_PICK), screen) });
    await vi.waitFor(() => {
      expect(shown).toHaveLength(2);
    }, WAIT);
    expect(shown[1]).toEqual({ view: fitClearOfPanel(BOX, screen, ZOOM.areaMax) });
    controller.abort();
  });

  it('keeps the map where someone moved it, or where a later pick sent it, before its area is read', async () => {
    let release: () => void = () => undefined;
    serveAreas(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const handlers = new Map<string, (event: { originalEvent?: unknown }) => void>();
    const map = {
      moved: false,
      ready: new Promise<void>(() => undefined),
      showSchools: () => undefined,
      prepareStreets: () => undefined,
      map: {
        on: (type: string, handler: (event: { originalEvent?: unknown }) => void) =>
          handlers.set(type, handler),
        off: (type: string) => handlers.delete(type),
      },
    } as unknown as Basemap;
    const { services, shown, controller } = startOnScreen('https://snow.test/', withAreas(), map);
    await settle();
    services.pick(ZIP_PICK);
    // A drag, not a flight: the map is theirs.
    handlers.get('movestart')?.({ originalEvent: new Event('mousedown') });
    release();
    await settle();
    expect(shown).toHaveLength(1);
    // And once read, it listens no longer.
    expect(handlers.size).toBe(0);
    controller.abort();
  });

  it('the wordmark before its area is read: the map is not taken back to it', async () => {
    let release: () => void = () => undefined;
    serveAreas(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const map = {
      moved: false,
      ready: new Promise<void>(() => undefined),
      showSchools: () => undefined,
      prepareStreets: () => undefined,
      map: { on: () => undefined, off: () => undefined },
    } as unknown as Basemap;
    const { services, shown, controller, tab } = startOnScreen(
      'https://snow.test/',
      withAreas(),
      map,
    );
    await settle();
    services.pick(ZIP_PICK);
    services.home();
    release();
    await settle();
    expect(shown).toHaveLength(1);
    expect(tab.url).toBe('https://snow.test/');
    controller.abort();
  });

  it('a link without a view takes in its area once read; a link with one opens as sent', async () => {
    serveAreas();
    const linked = startOnScreen('https://snow.test/?zip=64112', withAreas(), {
      moved: false,
    } as unknown as Basemap);
    await vi.waitFor(() => {
      // Opened straight there, with no flight, as a linked school is.
      expect(linked.shown).toEqual([
        { view: fitClearOfPanel(BOX, screen, ZOOM.areaMax), open: true },
      ]);
    }, WAIT);
    linked.controller.abort();
    const sent = startOnScreen('https://snow.test/?zip=64112&at=39,-94.6,11', withAreas(), {
      moved: false,
    } as unknown as Basemap);
    await settle();
    expect(sent.shown).toEqual([]);
    sent.controller.abort();
  });

  it('without area files a ZIP code opens no panel: the map goes to it as it is', async () => {
    const { services, shown, controller } = startOnScreen('https://snow.test/', NO_DATA);
    services.pick(ZIP_PICK);
    expect(shown).toEqual([{ view: viewForHit(ZIP_PICK) }]);
    const views: unknown[] = [];
    services.watchArea('64112', null, (view) => views.push(view));
    await vi.waitFor(() => {
      expect(views).toEqual([null]);
    }, WAIT);
    controller.abort();
  });

  it('reads its area for the panel, and says there is none for a ZIP code it does not have', async () => {
    serveAreas();
    const { services, controller } = startOnScreen('https://snow.test/', withAreas());
    const views: (AreaView | null)[] = [];
    const stop = services.watchArea('64112', { zip: '64112', sub: 'Missouri' }, (view) =>
      views.push(view),
    );
    await vi.waitFor(() => {
      expect(views.at(-1)?.loading).toBe(false);
    }, WAIT);
    expect(views[0]).toMatchObject({ zip: '64112', place: 'Missouri', loading: true });
    expect(views.at(-1)).toMatchObject({
      place: 'Kansas City, MO',
      heading: '1 school',
      nearHeading: '1 more within 2 miles',
      chance: null,
    });
    stop();
    const none: (AreaView | null)[] = [];
    services.watchArea('99999', null, (view) => none.push(view));
    await vi.waitFor(() => {
      expect(none.at(-1)).toBeNull();
    }, WAIT);
    controller.abort();
  });
});

describe('the glow', () => {
  it('stays dark, and nothing is fetched, when no live file is shipped', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const glow = fakeGlow();
    const { controller } = start('https://snow.test/', withDirectory(), false, glow);
    await settle();
    expect(glow.light).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    controller.abort();
    await settle();
    expect(glow.remove).toHaveBeenCalledOnce();
    fetchSpy.mockRestore();
  });

  it('is given every school for its dust, read from the directory only when it asks', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const glow = fakeGlow();
    const { controller } = start('https://snow.test/', withDirectory(), false, glow);
    await settle();
    expect(glow.dust).toHaveBeenCalledOnce();
    const [source] = glow.dust.mock.calls[0] as [DustSource];
    const schools = await source();
    expect(Array.from(schools?.lngLat ?? [])).toEqual([-86.8, 33.5, -94.580311, 39.033929]);
    expect(schools?.kind).toHaveLength(2);
    // And who each school is, for a tap on its speck, from the same directory.
    expect(schools?.ids).toEqual(['010000500870', WRENWOOD_HILL]);
    expect(schools?.names).toEqual(['First', 'Second']);
    expect(fetchSpy).not.toHaveBeenCalled();
    controller.abort();
    fetchSpy.mockRestore();
  });

  it('has no dust where the build ships no directory', async () => {
    const glow = fakeGlow();
    const { controller } = start('https://snow.test/', NO_DATA, false, glow);
    await settle();
    const [source] = glow.dust.mock.calls[0] as [DustSource];
    expect(await source()).toBeNull();
    controller.abort();
  });

  it('shows the dust of the kinds the menu shows, as it opens and as it changes', async () => {
    const glow = fakeGlow();
    const { controller, services } = start('https://snow.test/', withDirectory(), false, glow);
    /** Whether the dust shows a public school and a private one (kind flag 0x01), as told last. */
    const shown = (): boolean[] => {
      const [shows] = glow.showSchools.mock.lastCall as [(flags: number) => boolean];
      return [shows(0), shows(1)];
    };
    await settle();
    expect(shown()).toEqual([true, true]);
    services.filter({ ...SHOW_ALL, public: false });
    await settle();
    expect(shown()).toEqual([false, true]);
    services.filter({ ...SHOW_ALL, private: false });
    await settle();
    expect(shown()).toEqual([true, false]);
    controller.abort();
  });

  it('shows the open school in the dust whatever its kind, as the address changes', async () => {
    const glow = fakeGlow();
    const { controller, links } = start(
      `https://snow.test/?school=${WRENWOOD_HILL}`,
      withDirectory(),
      false,
      glow,
    );
    await settle();
    expect(glow.select).toHaveBeenLastCalledWith(WRENWOOD_HILL);
    links.select(null);
    expect(glow.select).toHaveBeenLastCalledWith(null);
    links.select({ kind: 'school', id: '010000500870' });
    expect(glow.select).toHaveBeenLastCalledWith('010000500870');
    controller.abort();
    const calls = glow.select.mock.calls.length;
    links.select(null);
    expect(glow.select).toHaveBeenCalledTimes(calls);
  });
});

describe('a school clicked on the map', () => {
  /**
   * A map that keeps its listeners by type and flies where it is told: taking
   * input when told (created), and on screen when told (up). Its view is a
   * center, one degree to 100 pixels.
   */
  function withTaps(onSchool?: BootOptions['onSchool'], extra: Partial<BootOptions> = {}) {
    const listeners = new Map<string, (event: object) => void>();
    const flights: unknown[] = [];
    const ahead: unknown[] = [];
    const shown: Target[] = [];
    const inner = {
      center: { lng: -94.6, lat: 39 },
      on: (type: string, listener: (event: object) => void) => listeners.set(type, listener),
      off: (type: string) => listeners.delete(type),
      getCenter: () => inner.center,
      getZoom: () => 14,
      project: ([lng, lat]: [number, number]) => ({
        x: 400 + (lng - inner.center.lng) * 100,
        y: 300 - (lat - inner.center.lat) * 100,
      }),
    };
    const rings: (string | null)[] = [];
    const map = {
      moved: false,
      ready: new Promise<void>(() => undefined),
      map: inner,
      flyTo: (view: unknown) => flights.push(view),
      streetsAhead: (view: unknown) => ahead.push(view),
      selectSchool: (id: string | null) => rings.push(id),
    } as unknown as Basemap;
    let created: (map: Basemap) => void = () => undefined;
    let up: (map: Basemap) => void = () => undefined;
    const controller = new AbortController();
    const services = boot({
      links: createUrlStore({ host: new FakeTab('https://snow.test/') }),
      map: new Promise((resolve) => {
        up = resolve;
      }),
      mapCreated: new Promise((resolve) => {
        created = resolve;
      }),
      glow: Promise.resolve(fakeGlow()),
      signal: controller.signal,
      show: (target) => shown.push(target),
      listId: 'list',
      onResults: () => undefined,
      data: NO_DATA,
      ...(onSchool === undefined ? {} : { onSchool }),
      ...extra,
    });
    /** A click on the map at a point on the screen, as MapLibre fires it. */
    const click = (x: number, y: number) => {
      const originalEvent = { type: 'click', x, y };
      listeners.get('click')?.({
        point: { x, y },
        lngLat: {
          lng: inner.center.lng + (x - 400) / 100,
          lat: inner.center.lat - (y - 300) / 100,
        },
        originalEvent,
      });
      return originalEvent;
    };
    return {
      listeners,
      flights,
      ahead,
      rings,
      shown,
      inner,
      services,
      controller,
      click,
      created: () => {
        created(map);
      },
      up: () => {
        up(map);
      },
    };
  }

  /** The options the taps were attached with. */
  async function attached(): Promise<SchoolTapOptions> {
    await vi.waitFor(() => {
      expect(taps.attach).toHaveBeenCalledOnce();
    }, WAIT);
    return taps.attach.mock.calls[0]?.[1] as SchoolTapOptions;
  }

  beforeEach(() => {
    taps.attach.mockClear();
    taps.click.mockClear();
    taps.stop.mockClear();
  });

  it('loads its code once the map is on screen, and stops listening once the page goes', async () => {
    const onSchool = vi.fn();
    const { inner, controller, created, up } = withTaps(onSchool);
    created();
    await settle();
    expect(taps.attach).not.toHaveBeenCalled();
    up();
    const options = await attached();
    expect(taps.attach.mock.calls[0]?.[0]).toBe(inner);
    expect(options).toMatchObject({ onSchool });
    expect(taps.stop).not.toHaveBeenCalled();
    controller.abort();
    expect(taps.stop).toHaveBeenCalledOnce();
  });

  it('keeps clicks from the moment the map takes input, loads its code on the first, and hands it on', async () => {
    const { listeners, controller, created, click } = withTaps(vi.fn());
    created();
    await settle();
    // The map is not on screen yet: a click on it loads the code all the same.
    const original = click(450, 250);
    await attached();
    await vi.waitFor(() => {
      expect(taps.click).toHaveBeenCalledOnce();
    }, WAIT);
    expect(taps.click).toHaveBeenCalledWith({ point: { x: 450, y: 250 }, originalEvent: original });
    // Kept no longer: the taps listen for themselves.
    expect(listeners.has('click')).toBe(false);
    controller.abort();
  });

  it('drops a kept click once the map has moved since: its point is another place now', async () => {
    const { inner, controller, created, click } = withTaps(vi.fn());
    created();
    await settle();
    click(450, 250);
    // A hand drags the map before the code is in.
    inner.center = { lng: inner.center.lng + 0.5, lat: inner.center.lat };
    await attached();
    await settle();
    expect(taps.click).not.toHaveBeenCalled();
    controller.abort();
  });

  it('zooms the map in as its own flights go, and has a flight stopped short fly on', async () => {
    const { flights, services, shown, controller, created, up } = withTaps(vi.fn());
    created();
    up();
    const options = await attached();
    const view = { lat: 39.03, lon: -94.59, zoom: 11 };
    options.onZoom(view);
    expect(flights).toEqual([view]);
    options.onResume?.();
    expect(flights).toEqual([view, view]);
    // A pick's flight, too: the one it set off, framed as it was.
    services.pick({ kind: 'school', id: WRENWOOD_HILL, lat: 39.033929, lon: -94.580311 });
    const picked = shown.at(-1);
    options.onResume?.();
    expect(picked).toBeDefined();
    expect(flights.at(-1)).toEqual((picked as { view: unknown }).view);
    controller.abort();
  });

  it('fits a zoom toward several schools into the map in view: clear of a panel only while one shows', async () => {
    let screen: Screen = { width: 1440, height: 900, top: 64 };
    const { controller, created, up } = withTaps(vi.fn(), { screen: () => screen });
    created();
    up();
    const { area } = await attached();
    expect(area?.()).toEqual({ left: 0, top: 64, right: 1440, bottom: 900 });
    // Read as each tap comes: a school's panel beside the map, as a pick frames its school, then
    // a phone's sheet down to its name.
    screen = {
      ...screen,
      panel: { left: PANEL_EDGE, top: 84, right: PANEL_EDGE + panelWidth(1440), bottom: 880 },
    };
    expect(area?.()).toEqual(openArea(screen));
    screen = {
      width: 390,
      height: 844,
      top: 104,
      panel: { left: 0, top: 744, right: 390, bottom: 1500 },
    };
    expect(area?.()).toEqual({ left: 0, top: 104, right: 390, bottom: 744 });
    controller.abort();
  });

  it('shows a finger’s tap waiting to open a school picked, and reads its record meanwhile', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 404 }));
    const { rings, controller, created, up } = withTaps(vi.fn(), {
      data: {
        files: createDataFiles([DETAILS_INDEX_PATH], ROOT),
        directories: () => Promise.resolve(null),
      },
    });
    created();
    up();
    const options = await attached();
    const school = { id: WRENWOOD_HILL, name: 'Wrenwood Hill', lon: -94.580311, lat: 39.033929 };
    // Its ring at once; no school is open, so none once the tap turns out to be a double tap.
    options.onPending?.(school);
    options.onPending?.(null);
    expect(rings).toEqual([WRENWOOD_HILL, null]);
    // Its record's shard index, on its way before the tap opens anything.
    await vi.waitFor(() => {
      expect(
        fetchSpy.mock.calls.map(([url]) => (url instanceof Request ? url.url : String(url))),
      ).toContain(`${ROOT}${DETAILS_INDEX_PATH}`);
    }, WAIT);
    fetchSpy.mockRestore();
    controller.abort();
  });

  it('has what a pressed school’s streets need come before its click, as a pick flies there', async () => {
    const { ahead, controller, created, up } = withTaps(vi.fn());
    created();
    up();
    const options = await attached();
    const school = { id: WRENWOOD_HILL, name: 'Wrenwood Hill', lon: -94.580311, lat: 39.033929 };
    options.onPress?.(school);
    expect(ahead).toEqual([{ lat: 39.033929, lon: -94.580311, zoom: ZOOM.school }]);
    controller.abort();
  });

  it('puts the ring back on the school open when a waiting tap turns out to be a double tap', async () => {
    const { rings, controller, created, up } = withTaps(vi.fn(), {
      links: createUrlStore({ host: new FakeTab(`https://snow.test/?school=${WRENWOOD_HILL}`) }),
    });
    created();
    up();
    const options = await attached();
    const other = { id: '290000000001', name: 'Next Door', lon: -94.59, lat: 39.03 };
    options.onPending?.(other);
    options.onPending?.(null);
    expect(rings).toEqual([other.id, WRENWOOD_HILL]);
    controller.abort();
  });

  it('is not listened for by a page that opens nothing from the map', async () => {
    const { listeners, controller, created, up } = withTaps();
    created();
    up();
    await settle();
    expect(listeners.size).toBe(0);
    expect(taps.attach).not.toHaveBeenCalled();
    controller.abort();
  });
});

describe('the pinned school', () => {
  it('is read once, at startup', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem');
    const { controller } = start('https://snow.test/', NO_DATA);
    expect(spy).toHaveBeenCalledWith(PIN_KEY);
    spy.mockRestore();
    controller.abort();
  });
});
