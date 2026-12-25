// @vitest-environment node
/**
 * The later-day rings on a live map (map/later-rings.ts startLaterRings): when
 * the rings change, as today's lights are lit again, they are hidden in the
 * same turn and shown again only once the map holds the new rings, so no ring
 * shows for a moment where a new light now is.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { BASEMAP_IDS, SCHOOL_LATER_STATE } from '../basemap/ids';
import { LATER_RING_LAYERS, LATER_SOURCE, startLaterRings } from '../later-rings';
import type { LaterMark } from '../../data/later-days';

/** A map with only what the rings use: its layers' visibility, its sources, its events. */
function fakeMap() {
  const layers = new Map<string, { visibility: string }>([
    [BASEMAP_IDS.glowSlotFlat, { visibility: 'visible' }],
  ]);
  const sources = new Map<string, { data: unknown; setData: (data: unknown) => Promise<void> }>();
  /** The state on the style now, by school. */
  const states = new Map<number, unknown>();
  const listeners = new Map<string, Set<() => void>>();
  const pending: (() => void)[] = [];
  let loaded = true;
  const map = {
    getLayer: (id: string) => layers.get(id),
    addLayer: (layer: { id: string; layout?: { visibility?: string } }) => {
      layers.set(layer.id, { visibility: layer.layout?.visibility ?? 'visible' });
    },
    removeLayer: (id: string) => layers.delete(id),
    setLayoutProperty: (id: string, name: string, value: string) => {
      const layer = layers.get(id);
      if (layer !== undefined && name === 'visibility') layer.visibility = value;
    },
    getSource: (id: string) => sources.get(id),
    addSource: (id: string, source?: { data: unknown }) => {
      sources.set(id, {
        data: source?.data,
        // The worker takes the data in, and its tiles are made again after.
        setData(data) {
          this.data = data;
          return new Promise<void>((resolve) => {
            pending.push(() => {
              loaded = false;
              resolve();
            });
          });
        },
      });
    },
    removeSource: (id: string) => sources.delete(id),
    isSourceLoaded: () => loaded,
    on: (type: string, listener: () => void) => {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    off: (type: string, listener: () => void) => listeners.get(type)?.delete(listener),
    hasImage: () => false,
    addImage: () => undefined,
    updateImage: () => undefined,
    setFeatureState: ({ id }: { id: number }, state: Record<string, unknown>) =>
      states.set(id, state[SCHOOL_LATER_STATE]),
    removeFeatureState: ({ id }: { id: number }) => {
      // MapLibre throws at every frame from then on for a school with no state on the style.
      if (!states.delete(id)) throw new Error(`no state to take off ${String(id)}`);
    },
  };
  const fire = (type: string): void => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener();
  };
  return {
    map,
    states,
    /** The map with its school tiles. */
    withSchools(): void {
      map.addSource(BASEMAP_IDS.schoolsSource);
    },
    /** The ids of the schools in the rings' source. */
    rings: () =>
      (
        sources.get(LATER_SOURCE)?.data as { features: { properties: { id: string } }[] }
      ).features.map((feature) => feature.properties.id),
    /**
     * The browser takes the WebGL context, `meanwhile`, and gives it back: MapLibre puts the
     * style on as it was at the loss, with no state on it, and what the old one's worker had
     * under way never ends.
     */
    contextLost(meanwhile: () => void = () => undefined): void {
      const kept = [new Map(layers), new Map(sources)] as const;
      layers.clear();
      sources.clear();
      states.clear();
      pending.length = 0;
      fire('webglcontextlost');
      meanwhile();
      for (const [id, layer] of kept[0]) layers.set(id, layer);
      for (const [id, source] of kept[1]) sources.set(id, source);
      loaded = false;
      fire('styledata');
    },
    /** Each ring layer's visibility. */
    visibility: () => LATER_RING_LAYERS.map((id) => layers.get(id)?.visibility),
    /** The worker done with the data handed it, and a turn for what waits on it. */
    async workerDone(): Promise<void> {
      for (const done of pending.splice(0)) done();
      await Promise.resolve();
      await Promise.resolve();
    },
    /** A frame drawn that finds every tile of the source made, with no source event. */
    drawn(): void {
      loaded = true;
      for (const listener of [...(listeners.get('render') ?? [])]) listener();
    },
    /** Every tile of the source made again. */
    tilesIn(): void {
      loaded = true;
      for (const listener of [...(listeners.get('sourcedata') ?? [])]) listener();
    },
  };
}

beforeAll(() => {
  // Only what the rings read of a page: its theme's colors and a canvas, none here, so each
  // ring's image is left out.
  vi.stubGlobal('document', {
    documentElement: {},
    createElement: () => ({ getContext: () => null }),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
});

const DIRECTORY = {
  lngLat: Float64Array.from([-83.7, 38.1, -83.6, 38.2]),
  meta: { ids: ['a', 'b'] },
} as unknown as Parameters<ReturnType<typeof startLaterRings>['show']>[1];
const ONE: LaterMark[] = [{ school: 0, day: '2026-11-13', status: 0, near: Infinity }];
const TWO: LaterMark[] = [...ONE, { school: 1, day: '2026-11-13', status: 1, near: Infinity }];

describe('the later-day rings, as the lights are lit again', () => {
  it('hide in the same turn the rings change, and show again once every tile holds the new ones', async () => {
    const fake = fakeMap();
    const rings = startLaterRings(fake.map as never);
    expect(fake.map.getSource(LATER_SOURCE)).toBeDefined();
    expect(fake.visibility()).toEqual(['visible', 'visible', 'visible']);
    rings.show(ONE, DIRECTORY);
    // Hidden at once, before the map draws again.
    expect(fake.visibility()).toEqual(['none', 'none', 'none']);
    // The worker has the data, but the tiles are still being made: still hidden.
    await fake.workerDone();
    expect(fake.visibility()).toEqual(['none', 'none', 'none']);
    fake.tilesIn();
    expect(fake.visibility()).toEqual(['visible', 'visible', 'visible']);
    // The same rings again: nothing to hide.
    rings.show(ONE, DIRECTORY);
    expect(fake.visibility()).toEqual(['visible', 'visible', 'visible']);
  });

  it('show again only for the last of two changes made close together', async () => {
    const fake = fakeMap();
    const rings = startLaterRings(fake.map as never);
    rings.show(ONE, DIRECTORY);
    rings.show(TWO, DIRECTORY);
    expect(fake.visibility()).toEqual(['none', 'none', 'none']);
    await fake.workerDone();
    fake.tilesIn();
    expect(fake.visibility()).toEqual(['visible', 'visible', 'visible']);
    // Rings gone, as no school has a later day now: hidden until the map has none.
    rings.show([], DIRECTORY);
    expect(fake.visibility()).toEqual(['none', 'none', 'none']);
    await fake.workerDone();
    fake.tilesIn();
    expect(fake.visibility()).toEqual(['visible', 'visible', 'visible']);
  });

  it('show again at the frame that finds the new rings in, when no source event follows', async () => {
    const fake = fakeMap();
    const rings = startLaterRings(fake.map as never);
    rings.show(ONE, DIRECTORY);
    await fake.workerDone();
    expect(fake.visibility()).toEqual(['none', 'none', 'none']);
    // The map draws a frame, finds the hidden source loaded, and sends no source event.
    fake.drawn();
    expect(fake.visibility()).toEqual(['visible', 'visible', 'visible']);
  });

  it('mark their schools again, and show a later file’s, when the browser gives back a WebGL context it took', async () => {
    const fake = fakeMap();
    fake.withSchools();
    const rings = startLaterRings(fake.map as never);
    rings.show(TWO, DIRECTORY);
    await fake.workerDone();
    fake.tilesIn();
    const marked = new Map(fake.states);
    expect([...marked.keys()]).toEqual([0, 1]);

    fake.contextLost();
    expect(fake.states).toEqual(marked);
    await fake.workerDone();
    fake.tilesIn();
    expect(fake.rings()).toEqual(['a', 'b']);
    expect(fake.visibility()).toEqual(['visible', 'visible', 'visible']);
    // The next file takes off only what is on.
    rings.show(ONE, DIRECTORY);
    expect([...fake.states.keys()]).toEqual([0]);

    // Lost with that file's rings still on their way, hidden, and another file in meanwhile.
    fake.contextLost(() => {
      rings.show(TWO, DIRECTORY);
    });
    expect([...fake.states.keys()]).toEqual([0, 1]);
    expect(fake.rings()).toEqual(['a', 'b']);
    await fake.workerDone();
    fake.tilesIn();
    expect(fake.visibility()).toEqual(['visible', 'visible', 'visible']);
  });
});
