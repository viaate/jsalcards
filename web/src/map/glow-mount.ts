/**
 * Puts the glow layer on the map, right over the style's slot for it
 * (BASEMAP_IDS.glowSlot): over the ground, the lines and the national view's
 * city names, so a city's lights shine over its name; under every label from
 * zoom 7, so street and place names stay crisp above the light up close. A
 * flat theme's marks are opaque, and it goes lower, right over its own slot
 * (BASEMAP_IDS.glowSlotFlat), under the national names, which read over them.
 *
 * This module loads with the map's own code, after the first paint, and the
 * layer goes on the map with its style, before the map's first frame: adding
 * it later would make the map draw every frame again. Until schools are lit
 * it holds no points, draws nothing and compiles nothing on the GPU.
 *
 * A flat theme's schools are drawn as water (glow/water.ts), whose code loads
 * here for such a theme alone. The layer draws no light while it is on its way
 * (it is asked for with the look, before the map's first frame, and the live
 * file comes later), for WATER_WAIT_MS at most: then, and where it cannot be
 * had, the light is laid on in flat steps.
 *
 * Each school it lights loses its quiet white dot (basemap/schools.ts), so
 * its light shows in its status's color alone. So does each school at the
 * place of one it lights (under 2 m apart, as the panel's "Same place";
 * same-places.ts), which would show white through the lit school's light, the
 * hole of its ring or the open half of its dot: what that school is doing is
 * in its own panel, which the lit school's lists as at the same place, and a
 * tap there opens the lit school (school-taps.ts).
 *
 * Further out than the school tiles reach, the layer draws every school as
 * dust, the same dot dimmed and shrunk (basemap/dots.ts), from the directory:
 * read the first time the map is at a zoom that shows dust, so the national
 * view reads nothing for it, and followed to the copy the live file's places
 * point into whenever schools light. The dust shows the kinds of school the
 * menu shows, and the open school whatever its kind, as the dots do
 * (basemap/schools.ts schoolKindFilter), and a tap on a speck finds its
 * school as a tap on a dot does (school-taps.ts): where each school is and
 * who it is come from the one directory, so no speck shows that a tap could
 * not open, or that would open another school.
 */
import { hideWhileMarked } from './other-mode';
import type { Map as MapLibreMap } from 'maplibre-gl';

import type { LitSchools } from '../data/closings';
import type { SchoolId } from '../types/generated';
import {
  SCHOOL_DOT_OPACITY,
  SCHOOL_DOT_RADIUS,
  SCHOOL_DOT_SOFTNESS,
  SCHOOL_DUST_FROM,
  SCHOOL_DUST_UNTIL,
} from './basemap/dots';
import {
  BASEMAP_IDS,
  SCHOOLS_TILE_LAYER,
  SCHOOL_COVERED_STATE,
  SCHOOL_LIT_STATE,
} from './basemap/ids';
import { GlowLayer } from './glow';
import { SamePlaceCovers } from './same-places';
import type { Builders, CoverMarks } from './same-places';
import { GLOW_LOOK } from './glow/GlowLayer';
import type { GlowLook } from './glow/GlowLayer';
import { STATUS_HEX } from './glow/color';
import { BURST_HALF_WIDTH, BURST_RADIUS, glowStyleAtZoom } from './glow/curves';
import type { DustStyle } from './glow/dust';
import type * as WaterCode from './glow/water';
import { THEME_EVENT } from '../theme/event';

export const GLOW_LAYER_ID = BASEMAP_IDS.glow;

/**
 * How far a lit school's light reaches as a mark at a zoom, in CSS pixels,
 * for a click on it (school-taps.ts): its glyph once glyphs are drawn, else
 * two standard deviations of its bright core or, far out, of the blend that
 * carries its light. The blend's reach falls with the square of its share, as
 * its faint wash stops reading as the school's own once its core shows.
 */
export function litRadius(zoom: number, look: GlowLook = shownLook): number {
  const style = glowStyleAtZoom(zoom);
  if (style.glyphOpacity >= 0.5) {
    // The glyph, its theme's ring and a flat theme's closed school's ring with it.
    const reach = look.mode === 'flat' && look.burst ? BURST_RADIUS + BURST_HALF_WIDTH : 1;
    return style.glyphRadiusPx * reach + look.outlineWidth;
  }
  const blend = 1 - style.coreShare;
  // A flat theme's lone school is a bead of water, wider than that at most zooms.
  const bead = look.mode === 'flat' ? (waterCode?.beadRadius(zoom) ?? 0) : 0;
  return Math.max(2 * style.coreSigmaPx, 2 * style.blendSigmaPx * blend * blend, bead);
}

/** A flat theme's water (glow/water.ts), once a page has loaded it. */
let waterCode: typeof WaterCode | null = null;

/** How long the layer waits for that code, drawing no light, in milliseconds. */
export const WATER_WAIT_MS = 2000;

/** The map's grounds the water is laid on and keeps off, from the page's theme; null where one is not told. */
export function waterLook(token: (name: string) => string = pageToken): WaterCode.WaterLook | null {
  const [land = '', sea = '', lake = ''] = ['--land', '--bg', '--map-water'].map(token);
  return [land, sea, lake].every((color) => HEX.test(color)) ? { land, sea, lake } : null;
}

/** The look the glow draws in now: the page's theme's (glowLook), for a tap's reach. */
let shownLook: GlowLook = GLOW_LOOK;

/** A design token's value on the page, or '' where it has none. */
function pageToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * The glow's look from the page's theme (theme/css.ts): its status colors, its
 * mode and the dust's color; Midnight's own (GLOW_LOOK) for what it leaves out.
 */
export function glowLook(token: (name: string) => string = pageToken): GlowLook {
  const hex = (name: string, fallback: string): string => {
    const value = token(name);
    return HEX.test(value) ? value : fallback;
  };
  const status = [
    hex('--status-closed', STATUS_HEX[0]),
    hex('--status-delayed', STATUS_HEX[1]),
    hex('--status-remote', STATUS_HEX[2]),
    hex('--status-early-dismissal', STATUS_HEX[3]),
    hex('--status-open', STATUS_HEX[4]),
  ] as const;
  const width = Number.parseFloat(token('--glow-outline-width'));
  const dust = token('--map-dust');
  const dustColor = HEX.test(dust) ? srgbChannels(dust) : null;
  const mode = token('--glow-mode') === 'flat' ? 'flat' : 'glow';
  // A flat light keeps off the map's grounds beyond the US (the sea, and a toon map's band of
  // shallow water along the coasts), where the land is another color.
  const land = token('--land').toLowerCase();
  const beyond =
    mode === 'flat' && HEX.test(land)
      ? [token('--bg'), token('--map-coast-band')]
          .map((color) => color.toLowerCase())
          .filter((color) => HEX.test(color) && color !== land)
      : [];
  return {
    status,
    mode,
    outline: hex('--glow-outline', GLOW_LOOK.outline),
    outlineWidth: Number.isFinite(width) && width > 0 ? width : 0,
    burst: token('--glow-burst') === 'on',
    ...(dustColor === null
      ? {}
      : { dust: { color: dustColor, blend: token('--map-dust-blend') === 'min' ? 'min' : 'max' } }),
    ...(beyond.length > 0 ? { beyond } : {}),
  };
}

/**
 * The dots' white: the page's --text-1 (src/styles/global.css), which the
 * basemap draws the school dots in. A constant, so putting the glow on the
 * map reads no style from the page.
 */
export const DOT_COLOR = '#f5f5f5';

/** Every school as the dust draws it, in directory order: where each is, its kind and who it is. */
export interface DustSchools {
  /** Longitude and latitude in degrees, interleaved. */
  readonly lngLat: Float64Array;
  readonly kind: Uint8Array;
  readonly ids: readonly SchoolId[];
  /** Each one's name as the directory writes it. */
  readonly names: readonly string[];
}

/**
 * Where the dust comes from: every school, from the directory the page reads
 * now, the one a lit school's place points into. Null when there is none.
 */
export type DustSource = () => Promise<DustSchools | null>;

/** The schools drawn as dust, for a tap on a speck (school-taps.ts). */
export interface DustSpots extends Omit<DustSchools, 'kind'> {
  /**
   * The schools whose specks are drawn within `reach` Web Mercator units of
   * (x, y) each way, by their places in the directory.
   */
  near(x: number, y: number, reach: number): readonly number[];
}

export interface Glow {
  /** Shows these schools, replacing the ones shown before. */
  light(lit: LitSchools): void;
  /** The schools shown now, or null before any are: what a tap on a light finds (school-taps.ts). */
  readonly lit: LitSchools | null;
  /**
   * Shows every school as dust further out than the school tiles reach, from
   * `source`: read the first time the map is at a zoom that shows dust, then
   * again each time schools light, and drawn again only if it gives another
   * directory, so a lit school's place always means the same school in both.
   */
  dust(source: DustSource): void;
  /**
   * Shows as dust only the schools whose kind flags `shows` keeps: the kinds
   * the menu's filter shows (state/filter.ts showsSchool), as the dots show.
   */
  showSchools(shows: (flags: number) => boolean): void;
  /** Shows this school as dust whatever its kind, as the dots show the open one; null, none. */
  select(id: SchoolId | null): void;
  /** The dust, for a tap on a speck; null until it is drawn. */
  readonly specks: DustSpots | null;
  remove(): void;
}

/**
 * The dots of the lit schools, and of the schools at their very places, marked
 * by their feature ids: each school's place in the directory.
 */
export interface LitDots {
  /** Marks these schools lit, and no others. */
  mark(lit: ReadonlySet<number>): void;
  /** Marks this school's dot covered, or takes the mark off. */
  cover(school: number, on: boolean): void;
  /** Whether the map has its school tiles to mark, so a cover is put on at once. */
  ready(): boolean;
  /** Marks the lit ones once the style is in, where it was not before. */
  update(): void;
  /** Holds none marked: every mark went with the style it was on. */
  forget(): void;
}

/** The lit and covered schools' dots on `map`'s school tiles (exported for the bench). */
export function markLitDots(map: MapLibreMap): LitDots {
  let marked: ReadonlySet<number> = new Set();
  let wanted: ReadonlySet<number> = marked;
  const source = BASEMAP_IDS.schoolsSource;
  const sourceLayer = SCHOOLS_TILE_LAYER;
  // A build without the school tiles draws no dots, and a map with no style yet none so far.
  const ready = (): boolean => map.getSource(source) !== undefined;
  // One state object for every school: MapLibre copies it (source_state.ts updateState).
  const lit = { [SCHOOL_LIT_STATE]: true };
  const covered = { [SCHOOL_COVERED_STATE]: true };
  const update = (): void => {
    if (wanted === marked || !ready()) return;
    for (const id of marked) {
      if (!wanted.has(id)) map.removeFeatureState({ source, sourceLayer, id }, SCHOOL_LIT_STATE);
    }
    for (const id of wanted)
      if (!marked.has(id)) map.setFeatureState({ source, sourceLayer, id }, lit);
    marked = wanted;
  };
  // One target for every cover, its id set each time: MapLibre reads it and keeps none of it
  // (style.ts setFeatureState), so a light's many covers make no garbage of their own.
  const target: { source: string; sourceLayer: string; id: number } = {
    source,
    sourceLayer,
    id: 0,
  };
  return {
    mark(schools) {
      wanted = schools;
      update();
    },
    cover(id, on) {
      if (!ready()) return;
      target.id = id;
      if (on) map.setFeatureState(target, covered);
      else map.removeFeatureState(target, SCHOOL_COVERED_STATE);
    },
    ready,
    update,
    forget() {
      marked = new Set();
    },
  };
}

/**
 * What a light's covered schools are marked on (same-places.ts
 * SamePlaceCovers): their dots, once the map has its school tiles, and their
 * dust, drawn again once a light's are all marked rather than each frame
 * while they are (GlowLayer showCoveredDust).
 */
export function coverMarks(
  dots: LitDots,
  layer: Pick<GlowLayer, 'coverDust' | 'showCoveredDust'>,
): CoverMarks {
  return {
    ready: () => dots.ready(),
    cover(school, on) {
      dots.cover(school, on);
      layer.coverDust(school, on);
    },
    settled() {
      layer.showCoveredDust();
    },
  };
}

/** A #rrggbb color as sRGB channels 0..1, or null for anything else. */
export function srgbChannels(hex: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (match === null) return null;
  const channel = (i: number): number => Number.parseInt(match[i] ?? '0', 16) / 255;
  return [channel(1), channel(2), channel(3)];
}

/** The dust: the dots' curves (basemap/dots.ts) in the dots' white. */
export function dustStyle(): DustStyle {
  return {
    from: SCHOOL_DUST_FROM,
    until: SCHOOL_DUST_UNTIL,
    radius: SCHOOL_DOT_RADIUS,
    opacity: SCHOOL_DOT_OPACITY,
    softness: SCHOOL_DOT_SOFTNESS,
    color: srgbChannels(DOT_COLOR) ?? [1, 1, 1],
  };
}

/** Whether the map is at a zoom that shows dust. */
export function showsDust(zoom: number): boolean {
  return zoom > SCHOOL_DUST_FROM && zoom < SCHOOL_DUST_UNTIL;
}

/** The gray (sRGB, 0..1) of the state lines as the map draws them, or null until it has them. */
export function stateLineGray(map: MapLibreMap): number | null {
  if (map.getLayer(BASEMAP_IDS.usStates) === undefined) return null;
  const color: unknown = map.getPaintProperty(BASEMAP_IDS.usStates, 'line-color');
  const channels = typeof color === 'string' ? srgbChannels(color) : null;
  return channels === null ? null : Math.max(...channels);
}

/** How the glow covers the schools at a lit one's place (same-places.ts; tests give their own). */
export interface GlowOptions {
  readonly covers?: Builders;
}

export function mountGlow(map: MapLibreMap, options: GlowOptions = {}): Glow {
  const layer = new GlowLayer({
    id: GLOW_LAYER_ID,
    dust: dustStyle(),
    lineGray: () => stateLineGray(map),
  });
  const dots = markLitDots(map);
  // No worker made, nor anything built, until a light has schools lit (same-places.ts).
  const covers = new SamePlaceCovers(coverMarks(dots, layer), options.covers);
  let waterAsked = false;
  /** A flat theme's water from the page's theme, its code asked for the first time. */
  const takeWater = (): void => {
    const look = shownLook.mode === 'flat' ? waterLook() : null;
    if (look === null || waterCode !== null) {
      layer.setWater(look === null || waterCode === null ? null : { code: waterCode, look });
      return;
    }
    if (waterAsked) return;
    waterAsked = true;
    layer.setWater('coming');
    const late = setTimeout(() => {
      layer.setWater(null);
    }, WATER_WAIT_MS);
    void import('./glow/water')
      .then(
        (code) => {
          waterCode = code;
        },
        () => null,
      )
      .then(() => {
        clearTimeout(late);
        // Asked for again with the next look where it did not come.
        waterAsked = false;
        if (removed) return;
        if (waterCode === null) layer.setWater(null);
        else takeWater();
      });
  };
  /** The page's theme, now and each time the theme engine puts another on (theme/engine.ts). */
  const takeLook = (): void => {
    shownLook = glowLook();
    layer.setLook(shownLook);
    takeWater();
    if (map.getLayer(GLOW_LAYER_ID) !== undefined) place();
  };
  /** Puts the layer right over its slot for the look, or moves it there. */
  const place = (): void => {
    const order = map.getLayersOrder();
    const slot = order.indexOf(
      shownLook.mode === 'flat' ? BASEMAP_IDS.glowSlotFlat : BASEMAP_IDS.glowSlot,
    );
    const before = slot < 0 ? undefined : order[slot + 1];
    if (map.getLayer(GLOW_LAYER_ID) === undefined) {
      map.addLayer(layer, before);
      // Another mode than Schools shows (the root's data-mode, from the page's head for a link to
      // one): the glow goes on hidden, as the school layers do, until the mark comes off.
      hideWhileMarked(map, GLOW_LAYER_ID);
    } else if (before !== GLOW_LAYER_ID) map.moveLayer(GLOW_LAYER_ID, before);
  };
  let removed = false;
  // Midnight is the layer's own look: a page with no theme on reads no style for it.
  const page = typeof document === 'undefined' ? null : document;
  if (page?.documentElement.hasAttribute('data-theme') === true) takeLook();
  page?.addEventListener(THEME_EVENT, takeLook);
  // A function, so each check reads it afresh after an await.
  const gone = (): boolean => removed;
  let dustAsked = false;
  /** Where to read the dust from, until the map first shows it. */
  let pending: DustSource | null = null;
  /** And from then on, with the reads made so far, the last of which the dust follows. */
  let followed: DustSource | null = null;
  let reads = 0;
  let specks: DustSpots | null = null;
  let selected: SchoolId | null = null;
  /** The open school's speck kept, once the dust knows who each school is. */
  const keepSelected = (): void => {
    const school = selected === null ? -1 : (specks?.ids.indexOf(selected) ?? -1);
    layer.keepDust(school < 0 ? null : school);
  };
  /** Reads the dust, and draws it unless a later read is on its way or it is the one drawn. */
  const readDust = (from: DustSource): void => {
    const read = ++reads;
    void (async () => {
      const schools = await from().catch(() => null);
      if (gone() || read !== reads || schools === null) return;
      if (schools.lngLat === specks?.lngLat) return;
      layer.setDust(schools.lngLat, schools.kind);
      specks = {
        lngLat: schools.lngLat,
        ids: schools.ids,
        names: schools.names,
        near: (x, y, reach) => layer.dustNear(x, y, reach),
      };
      keepSelected();
    })();
  };
  const watchZoom = (): void => {
    if (pending === null || !showsDust(map.getZoom())) return;
    followed = pending;
    pending = null;
    map.off('zoom', watchZoom);
    readDust(followed);
  };
  const add = (): void => {
    dots.update();
    // Covered on a style before this one (onLost); their dust, the layer's own, still is.
    for (const school of covers.covered) dots.cover(school, true);
    covers.resume();
    if (map.getLayer(GLOW_LAYER_ID) !== undefined) return;
    // Right over its slot, whichever layers the map has on so far (index.ts adds them in turn).
    place();
  };
  if (map.isStyleLoaded() === true) add();
  else map.once('style.load', add);
  /**
   * The browser took the WebGL context: MapLibre drops its style, and puts it on anew once it has
   * the context back, with none of the marks. Taking a mark off a school that has none makes it
   * throw at every frame from then on.
   */
  const onLost = (): void => {
    dots.forget();
    map.once('style.load', add);
  };
  map.on('webglcontextlost', onLost);
  let shown: LitSchools | null = null;
  return {
    light(lit) {
      shown = lit;
      // The schools at a lit school's place give way to its light, as it does: dots and dust,
      // in tasks after this one. Their index is the directory's, built once, in its worker
      // after the first light: until it is in, a few tens of milliseconds on, none is. Asked
      // first, so that worker starts on its own thread while this lights the glow and the dots.
      covers.light(lit.places, lit.schools);
      layer.setData(
        lit.bornAt === undefined
          ? { lngLat: lit.lngLat, status: lit.status }
          : { lngLat: lit.lngLat, status: lit.status, bornAt: lit.bornAt },
      );
      dots.mark(lit.schools);
      layer.hideDust(lit.schools);
      // Its places are in the directory read against the live file's stamp, which can replace
      // an older copy the dust was read from: the dust follows it there.
      if (followed !== null) readDust(followed);
    },
    dust(source) {
      if (removed || dustAsked) return;
      dustAsked = true;
      pending = source;
      map.on('zoom', watchZoom);
      watchZoom();
    },
    showSchools(shows) {
      layer.filterDust(shows);
    },
    select(id) {
      if (id === selected) return;
      selected = id;
      keepSelected();
    },
    get lit() {
      return shown;
    },
    get specks() {
      return specks;
    },
    remove() {
      removed = true;
      pending = null;
      covers.close();
      page?.removeEventListener(THEME_EVENT, takeLook);
      map.off('style.load', add);
      map.off('webglcontextlost', onLost);
      map.off('zoom', watchZoom);
      try {
        if (map.getLayer(GLOW_LAYER_ID) !== undefined) map.removeLayer(GLOW_LAYER_ID);
      } catch {
        // The map is gone already, and the layer with it.
      }
    },
  };
}
