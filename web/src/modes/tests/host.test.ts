/**
 * The mode switch on a page (flights spec D2): a mode this build does not have (Boats) runs from
 * one more entry in the list and a module of its own, with no change to Schools or Flights, and
 * every round trip leaves Schools' strip and stage as they were.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Basemap } from '../../map/basemap';
import { startModes } from '../host';
import { MODES } from '../registry';
import type { ModeEntry, ModeModule } from '../registry';
import { MODE_EVENT } from '../schools-layers';

/** A throwaway mode: one marker on the stage while it shows, and an address parameter of its own. */
const boatsModule: ModeModule = {
  start({ stage, header, signal }) {
    const marker = document.createElement('p');
    marker.className = 'boats-marker';
    stage.append(marker);
    const field = document.createElement('div');
    field.className = 'boats-search mode-own';
    header.append(field);
    signal.addEventListener('abort', () => {
      marker.remove();
      field.remove();
    });
  },
};
const boats: ModeEntry = {
  key: 'boats',
  label: 'Boats',
  glyph: 'M2 11h12l-2 3H4zM8 2v8M8 3l4 6H8',
  params: ['harbor'],
  load: () => Promise.resolve(boatsModule),
};

const canvas = document.createElement('canvas');
const canvasContainer = document.createElement('div');

function stubMap(): Basemap {
  const map = {
    on: vi.fn(),
    off: vi.fn(),
    getLayersOrder: () => [],
    getLayer: () => undefined,
    getCanvas: () => canvas,
    getCanvasContainer: () => canvasContainer,
    getLayoutProperty: () => 'visible',
    setLayoutProperty: vi.fn(),
  };
  // Flights widens the map to its reach once it needs it, while it shows (modes/flights/reach.ts).
  return { map, controlsChanged: vi.fn(), setReach: vi.fn() } as unknown as Basemap;
}

const SCHOOLS_STRIP = ['H1.wordmark', 'FORM.search', 'BUTTON.menu-button', 'DIV.mode-switch'];
const SCHOOLS_STAGE = ['UL.legend', 'DIV.map'];

function names(parent: Element | null): string[] {
  return [...(parent?.children ?? [])].map((node) => `${node.tagName}.${node.classList[0] ?? ''}`);
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function radio(key: string): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>(`[data-mode-key="${key}"]`);
  if (button === null) throw new Error(`no ${key} button`);
  return button;
}

describe('the switch with a mode this build does not have', () => {
  let stop: AbortController;
  const closeSchools = vi.fn();

  beforeEach(() => {
    history.replaceState(null, '', '/');
    document.body.innerHTML = `
      <header class="bar"><h1 class="wordmark"></h1><form class="search"></form><button class="menu-button"></button></header>
      <main class="stage"><ul class="legend"></ul><div class="map"></div></main>`;
    stop = new AbortController();
    closeSchools.mockClear();
    // Flights reads no files here: every read fails, and it says so.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
  });

  afterEach(() => {
    stop.abort();
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.mode;
  });

  it('lists it, shows it, takes it away and leaves Schools as it was', async () => {
    startModes({ map: stubMap(), signal: stop.signal, closeSchools, modes: [...MODES, boats] });
    expect(names(document.querySelector('header.bar'))).toEqual(SCHOOLS_STRIP);
    expect(radio('boats').textContent.trim()).toBe('Boats');

    radio('boats').click();
    await settle();
    expect(new URL(location.href).searchParams.get('mode')).toBe('boats');
    expect(document.documentElement.dataset.mode).toBe('boats');
    expect(document.querySelector('.boats-marker')).not.toBeNull();
    expect(closeSchools).toHaveBeenCalledTimes(1);
    expect(radio('boats').getAttribute('aria-checked')).toBe('true');

    // Its own parameter goes as another mode shows.
    history.replaceState(null, '', '/?mode=boats&harbor=SEA');
    radio('flights').click();
    // Flights' chunk compiles on its first load here: on a busy machine that takes a while.
    await vi.waitFor(
      () => {
        expect(document.querySelector('header.bar .fl-head')).not.toBeNull();
      },
      { timeout: 10_000 },
    );
    const there = new URL(location.href).searchParams;
    expect(there.get('mode')).toBe('flights');
    expect(there.get('harbor')).toBeNull();
    expect(document.querySelector('.boats-marker')).toBeNull();
    expect(document.querySelector('header.bar .fl-head .search-input')).not.toBeNull();
    expect(document.querySelector('.stage > .mode-ui')).not.toBeNull();

    radio('schools').click();
    await settle();
    expect(location.search).toBe('');
    expect(document.documentElement.dataset.mode).toBeUndefined();
    expect(names(document.querySelector('header.bar'))).toEqual(SCHOOLS_STRIP);
    expect(names(document.querySelector('main.stage'))).toEqual(SCHOOLS_STAGE);
  });

  it('leaves Schools whole after Flights, by the switch and by Back', async () => {
    const map = stubMap();
    const reaches = (map as unknown as { setReach: ReturnType<typeof vi.fn> }).setReach;
    const listeners = (map.map.on as unknown as ReturnType<typeof vi.fn>).mock.calls as [
      string,
      () => void,
    ][];
    const reached = (): number => reaches.mock.calls.filter(([reach]) => reach !== null).length;
    startModes({ map, signal: stop.signal, closeSchools, modes: [...MODES, boats] });
    for (const [round, way] of (['switch', 'back'] as const).entries()) {
      radio('flights').click();
      await vi.waitFor(
        () => {
          expect(document.querySelector('header.bar .fl-head')).not.toBeNull();
        },
        { timeout: 10_000 },
      );
      // Not at the mode's first view: once a hand is on the map (a press, then the wheel), once.
      expect(reached()).toBe(round);
      const hand = listeners.filter(([type]) => type === (round === 0 ? 'mousedown' : 'wheel'));
      hand.at(-1)?.[1]();
      hand.at(-1)?.[1]();
      expect(reached()).toBe(round + 1);
      expect(reaches.mock.calls.at(-1)?.[0]).toMatchObject({ maxZoom: 6.75 });
      if (way === 'switch') radio('schools').click();
      else {
        history.replaceState(null, '', '/');
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
      await settle();
      expect(names(document.querySelector('header.bar'))).toEqual(SCHOOLS_STRIP);
      expect(names(document.querySelector('main.stage'))).toEqual(SCHOOLS_STAGE);
      expect(radio('schools').getAttribute('aria-checked')).toBe('true');
      // The map took Flights' reach as a hand came on it, and gave it back as Flights went.
      expect(reaches.mock.calls.at(-2)?.[0]).toMatchObject({ maxZoom: 6.75 });
      expect(reaches.mock.calls.at(-1)).toEqual([null]);
    }
    expect(reaches).toHaveBeenCalledTimes(4);
  });

  it('writes the other mode before closing Schools’ school, so Back opens it again', () => {
    history.replaceState(null, '', '/?school=0100001');
    const seen: string[] = [];
    startModes({
      map: stubMap(),
      signal: stop.signal,
      closeSchools: () => seen.push(location.search),
      modes: [...MODES, boats],
    });
    const pushes = vi.spyOn(history, 'pushState');
    radio('boats').click();
    expect(seen).toEqual(['?mode=boats']);
    expect(pushes).toHaveBeenCalledTimes(1);
    pushes.mockRestore();
  });

  it('opens on the address the page opened on, never one Schools has cleared since', async () => {
    const opened = window as { snowlightOpening?: string };
    localStorage.setItem('snowlight:mode', 'boats');
    try {
      // A link to a school Schools does not know: Schools took it off the address already.
      opened.snowlightOpening = '?school=0100001';
      history.replaceState(null, '', '/');
      const first = new AbortController();
      startModes({ map: stubMap(), signal: first.signal, closeSchools, modes: [...MODES, boats] });
      await settle();
      expect(radio('schools').getAttribute('aria-checked')).toBe('true');
      expect(location.search).toBe('');
      expect(document.querySelector('.boats-marker')).toBeNull();
      first.abort();
      await settle();
      // The bare address as it opened: the mode kept on this device.
      opened.snowlightOpening = '';
      startModes({ map: stubMap(), signal: stop.signal, closeSchools, modes: [...MODES, boats] });
      await settle();
      expect(radio('boats').getAttribute('aria-checked')).toBe('true');
      expect(location.search).toBe('?mode=boats');
    } finally {
      delete opened.snowlightOpening;
      localStorage.removeItem('snowlight:mode');
    }
  });

  it('opens on Schools at a school’s own page, whatever mode is kept on the device', async () => {
    const opened = window as { snowlightOpening?: string };
    localStorage.setItem('snowlight:mode', 'boats');
    opened.snowlightOpening = '';
    history.replaceState(null, '', '/schools/ks/wrenwood-hill-school-201164001574/');
    try {
      startModes({ map: stubMap(), signal: stop.signal, closeSchools, modes: [...MODES, boats] });
      await settle();
      expect(radio('schools').getAttribute('aria-checked')).toBe('true');
      expect(location.pathname).toBe('/schools/ks/wrenwood-hill-school-201164001574/');
    } finally {
      delete opened.snowlightOpening;
      localStorage.removeItem('snowlight:mode');
      history.replaceState(null, '', '/');
    }
  });

  describe('once a file of the map was lost a while, and the head showed Schools meanwhile', () => {
    // The head's mark is off by then (index.html snowlightUnmark), and the address without the mode.
    const opened = window as { snowlightOpening?: string };
    const start = (): void => {
      startModes({ map: stubMap(), signal: stop.signal, closeSchools, modes: [...MODES, boats] });
    };
    const activation = (hasBeenActive: boolean): void => {
      Object.defineProperty(navigator, 'userActivation', {
        configurable: true,
        value: { hasBeenActive },
      });
    };

    beforeEach(() => {
      const field = document.createElement('input');
      field.className = 'search-input';
      document.querySelector('form.search')?.append(field);
      opened.snowlightOpening = '?mode=boats&harbor=SEA';
      history.replaceState(null, '', '/?harbor=SEA');
      activation(true);
    });

    afterEach(() => {
      delete opened.snowlightOpening;
      delete (navigator as { userActivation?: unknown }).userActivation;
      localStorage.removeItem('snowlight:mode');
    });

    it.each([
      [
        'a school opened',
        () => {
          history.replaceState(null, '', '/?harbor=SEA&school=0100001');
        },
      ],
      [
        'a ZIP code opened',
        () => {
          history.replaceState(null, '', '/?harbor=SEA&zip=01001');
        },
      ],
      [
        'a past day playing',
        () => {
          history.replaceState(null, '', '/?harbor=SEA&replay=2026-12-01');
        },
      ],
      [
        'a name typed, the field left',
        () => document.querySelector('form.search')?.classList.add('has-query'),
      ],
      [
        'the search field in use, nothing typed yet',
        () => document.querySelector<HTMLInputElement>('.search-input')?.focus(),
      ],
      [
        'the menu open',
        () => {
          const menu = document.createElement('aside');
          menu.className = 'menu';
          document.querySelector('.stage')?.append(menu);
        },
      ],
    ])('stays on Schools with %s, and closes nothing', async (_what, use) => {
      use();
      const { search } = location;
      start();
      await settle();
      expect(closeSchools).not.toHaveBeenCalled();
      expect(document.documentElement.dataset.mode).toBeUndefined();
      expect(radio('schools').getAttribute('aria-checked')).toBe('true');
      expect(document.querySelector('.boats-marker')).toBeNull();
      // The address is Schools' own: what named a place of the other mode is off it.
      const left = new URLSearchParams(search);
      left.delete('harbor');
      expect(new URLSearchParams(location.search).toString()).toBe(left.toString());
      // The other mode is one press away, as ever.
      radio('boats').click();
      await settle();
      expect(document.querySelector('.boats-marker')).not.toBeNull();
    });

    it('stays on Schools for a device that keeps the other mode, too', async () => {
      localStorage.setItem('snowlight:mode', 'boats');
      opened.snowlightOpening = '';
      history.replaceState(null, '', '/?school=0100001');
      start();
      await settle();
      expect(closeSchools).not.toHaveBeenCalled();
      expect(location.search).toBe('?school=0100001');
      expect(radio('schools').getAttribute('aria-checked')).toBe('true');
    });

    it('opens the mode asked for with nothing of Schools in use', async () => {
      // The map writes its own view to the address as it comes.
      history.replaceState(null, '', '/?harbor=SEA&at=39.03,-94.58,5');
      start();
      await settle();
      expect(document.querySelector('.boats-marker')).not.toBeNull();
      expect(new URLSearchParams(location.search).get('mode')).toBe('boats');
    });

    it('opens the mode asked for over a school the page opened by itself (a pinned one)', async () => {
      activation(false);
      localStorage.setItem('snowlight:mode', 'boats');
      opened.snowlightOpening = '';
      history.replaceState(null, '', '/?school=0100001');
      start();
      await settle();
      expect(document.querySelector('.boats-marker')).not.toBeNull();
      expect(closeSchools).toHaveBeenCalledTimes(1);
    });
  });

  it('shows no switch in a build with Schools alone (Flights off), and opens Schools on a Flights link', async () => {
    // tools/flights-switch.ts off: the registry lists Schools alone.
    const schoolsOnly = MODES.filter((mode) => mode.key === 'schools');
    history.replaceState(null, '', '/?mode=flights');
    localStorage.setItem('snowlight:mode', 'flights');
    document.documentElement.dataset.mode = 'flights';
    startModes({ map: stubMap(), signal: stop.signal, closeSchools, modes: schoolsOnly });
    expect(document.documentElement.dataset.mode).toBeUndefined();
    await settle();
    expect(document.querySelector('.mode-switch')).toBeNull();
    expect(names(document.querySelector('header.bar'))).toEqual(SCHOOLS_STRIP.slice(0, 3));
    expect(closeSchools).not.toHaveBeenCalled();
    localStorage.removeItem('snowlight:mode');
  });

  it('shows the school layers when Schools was picked while the browser held back the WebGL context', () => {
    // MapLibre (made up): no layers while the context is lost, then the style as it was then.
    const listeners = new Map<string, (() => void)[]>();
    const layers = new Map<string, string>([['school-dots', 'visible']]);
    let lost = false;
    const map = {
      on: (type: string, listener: () => void) => {
        listeners.set(type, [...(listeners.get(type) ?? []), listener]);
      },
      once: (type: string, listener: () => void) => {
        map.on(type, listener);
      },
      off: vi.fn(),
      getLayersOrder: () => (lost ? [] : [...layers.keys()]),
      getLayer: () => ({ source: 'schools' }),
      getLayoutProperty: (id: string) => layers.get(id),
      setLayoutProperty: (id: string, _name: string, value: string) => layers.set(id, value),
    };
    const send = (type: string): void => {
      for (const listener of listeners.get(type) ?? []) listener();
    };
    const still = { ...boats, load: () => new Promise<never>(() => undefined) };
    startModes({
      map: { map, controlsChanged: vi.fn() } as unknown as Basemap,
      signal: stop.signal,
      closeSchools,
      modes: [...MODES.filter((mode) => mode.key === 'schools'), still],
    });
    const told = vi.fn();
    window.addEventListener(MODE_EVENT, told);
    radio('boats').click();
    expect(layers.get('school-dots')).toBe('none');
    lost = true;
    send('webglcontextlost');
    radio('schools').click();
    lost = false;
    told.mockClear();
    send('style.load');
    expect(layers.get('school-dots')).toBe('visible');
    // The later rings look again too.
    expect(told).toHaveBeenCalledTimes(1);
    window.removeEventListener(MODE_EVENT, told);
  });

  it('takes off a mode the page’s head marked that this build does not have', async () => {
    history.replaceState(null, '', '/?mode=gliders');
    document.documentElement.dataset.mode = 'gliders';
    startModes({ map: stubMap(), signal: stop.signal, closeSchools, modes: [...MODES, boats] });
    expect(document.documentElement.dataset.mode).toBeUndefined();
    await settle();
    expect(radio('schools').getAttribute('aria-checked')).toBe('true');
  });
});
