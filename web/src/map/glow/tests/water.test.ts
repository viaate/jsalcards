/**
 * The white map's water (water.ts): what the layer and the shader are handed.
 * The picture itself is e2e/themes.spec.ts's.
 */
import { describe, expect, it } from 'vitest';

import { KEY_COLORS, themeRules } from '../../../theme/css';
import { THEMES } from '../../../theme/themes';
import { hexToSrgb } from '../color';
import { FLAT_FIELD_TONES, GLYPH_RADIUS_STOPS, interpolateStops } from '../curves';
import {
  DROP_TEXELS,
  HALF_STOPS,
  LEVEL_STOPS,
  STATUS_POOL,
  WATER_RESOLUTION,
  WIDE_STOPS,
  beadRadius,
  dropSigma,
  gatheredDrop,
  poolUniform,
  waterPxPerCss,
  waterResolution,
  waterSpread,
  waterStyle,
} from '../water';

const DAY = THEMES.daylight.tokens;
const LOOK = { land: DAY.land, sea: DAY.bg, lake: DAY.water };
const ZOOMS = Array.from({ length: 88 }, (_, i) => 2.3 + i / 10);

describe('a drop of the white map’s water', () => {
  it('passes the shore’s level a half width from its middle, at every zoom', () => {
    for (const zoom of ZOOMS) {
      const half = interpolateStops(HALF_STOPS, zoom);
      const there = Math.exp(-(half * half) / (2 * dropSigma(zoom) ** 2));
      expect(there).toBeCloseTo(interpolateStops(LEVEL_STOPS, zoom), 10);
      expect(beadRadius(zoom)).toBe(half);
    }
  });

  it('is as big as its round mark where that takes over', () => {
    expect(beadRadius(11)).toBe(interpolateStops(GLYPH_RADIUS_STOPS, 11));
  });

  it('is gathered as many texels wide at every zoom, and smoothed to its own width', () => {
    for (const zoom of ZOOMS) {
      const sigma = dropSigma(zoom) * waterPxPerCss(zoom);
      expect(sigma).toBeCloseTo(DROP_TEXELS, 10);
      const drop = gatheredDrop(sigma);
      // The cubic read adds a third of a squared texel, and keeps all of the light.
      expect(Math.hypot(drop.sigma, Math.sqrt(1 / 3))).toBeCloseTo(sigma, 10);
      expect(drop.gain * drop.sigma ** 2).toBeCloseTo(sigma ** 2, 10);
    }
  });

  it('spreads in the wide sum as far as the app’s, by all its steps together', () => {
    for (const zoom of ZOOMS) {
      for (const px of [waterPxPerCss(zoom), 1]) {
        const { sigma, radius, weight } = waterSpread(zoom, px);
        const texel = 2 / px;
        const gathered = gatheredDrop(dropSigma(zoom) * px).sigma / px;
        const all = gathered ** 2 + (0.3125 + 1 / 3 + sigma ** 2) * texel ** 2;
        const wide = interpolateStops(WIDE_STOPS, zoom);
        expect(Math.sqrt(all)).toBeCloseTo(wide, 9);
        expect(radius).toBeGreaterThanOrEqual(4 * sigma);
        // One alone is 1 in the middle of both sums.
        expect(weight).toBeCloseTo((wide / dropSigma(zoom)) ** 2, 10);
      }
    }
  });

  it('is read from pictures that hold it, and none finer than it needs', () => {
    for (const zoom of ZOOMS) {
      const [near, wide] = waterResolution(zoom);
      expect(Math.max(near, wide)).toBeLessThanOrEqual(WATER_RESOLUTION);
      expect(near * dropSigma(zoom)).toBeGreaterThan(1.7);
      expect(wide * interpolateStops(WIDE_STOPS, zoom)).toBeGreaterThan(3.5);
    }
  });
});

describe('where the water ends', () => {
  const near = (a: readonly number[], b: readonly number[]): number =>
    Math.max(...a.slice(0, 3).map((value, i) => Math.abs(value - (b[i] ?? 0)))) * 255;

  it('is the sea far out, and no shore is looked for from zoom 9', () => {
    const far = waterStyle(4, LOOK);
    expect(near(far.sea, [...hexToSrgb(LOOK.sea)])).toBeLessThan(0.01);
    expect(far.sea[3]).toBe(1);
    // The map has no lakes of its own there: the Great Lakes are the ground beyond the US.
    expect(far.lake[3]).toBe(0);
    for (const zoom of [9, 9.7, 11, 14]) {
      expect([waterStyle(zoom, LOOK).sea[3], waterStyle(zoom, LOOK).lake[3]]).toEqual([0, 0]);
    }
  });

  it('is never the land: the sea stops being a shore while it can still be told from it', () => {
    const land = [...hexToSrgb(LOOK.land)];
    for (let zoom = 2; zoom < 9; zoom += 0.01) {
      const { sea, lake } = waterStyle(zoom, LOOK);
      if (sea[3] > 0) expect(near(sea, land)).toBeGreaterThan(1.5);
      if (lake[3] > 0) expect(near(lake, land)).toBeGreaterThan(1.5);
    }
  });
});

// Machado, Oliveira and Fernandes (2009), at full severity, on linear light.
const SEEN = {
  protan: [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
  ],
  deutan: [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
  ],
  tritan: [
    1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
  ],
  all: [1, 0, 0, 0, 1, 0, 0, 0, 1],
} as const;

type Color = readonly number[];

/** CIELAB of a display color as someone with `by` sees it. */
function lab(color: Color, by: readonly number[]): Color {
  const line = color.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const times = (m: readonly number[], v: Color): number[] =>
    [0, 1, 2].map((row) => [0, 1, 2].reduce((s, i) => s + (m[3 * row + i] ?? 0) * (v[i] ?? 0), 0));
  const seen = times(by, line).map((c) => Math.min(Math.max(c, 0), 1));
  const xyz = times([0.4124, 0.3576, 0.1805, 0.2126, 0.7152, 0.0722, 0.0193, 0.1192, 0.9505], seen);
  const [x = 0, y = 0, z = 0] = [0.95047, 1, 1.08883].map((white, i) => {
    const t = (xyz[i] ?? 0) / white;
    return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  });
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** How far the two nearest of some colors are apart. */
function nearest(colors: readonly Color[], by: readonly number[]): number {
  const seen = colors.map((color) => lab(color, by));
  return Math.min(
    ...seen.flatMap((a, i) =>
      seen.slice(i + 1).map((b) => Math.hypot(...a.map((v, k) => v - (b[k] ?? 0)))),
    ),
  );
}

describe('the four kinds of water', () => {
  it.each(Object.entries(SEEN))(
    'are told apart no worse than the flat steps were (%s)',
    (_, by) => {
      const over = (tone: number): Color[] =>
        [DAY.closed, DAY.delayed, DAY.remote, DAY.early].map((hex) => {
          const land = hexToSrgb(DAY.land);
          return [...hexToSrgb(hex)].map((c, i) => (land[i] ?? 0) + (c - (land[i] ?? 0)) * tone);
        });
      const of = (row: readonly string[]): Color[] => row.map((hex) => [...hexToSrgb(hex)]);
      // The first two steps drew nearly all of the old map; the third only a storm's very heart.
      expect(nearest(of(STATUS_POOL.middle), by)).toBeGreaterThan(
        nearest(over(FLAT_FIELD_TONES[1]), by),
      );
      expect(nearest(of(STATUS_POOL.deep), by)).toBeGreaterThan(10);
    },
  );

  it('are handed over kind by kind: pale, middle, deep', () => {
    const uniform = poolUniform(STATUS_POOL);
    expect(uniform).toHaveLength(36);
    expect([...uniform.slice(12 + 3, 12 + 6)].map((c) => Math.round(c * 255))).toEqual([
      236, 150, 26,
    ]);
  });
});

describe('the white map’s key', () => {
  it('has the water’s middle colors, which its page knows before the water loads', () => {
    expect(KEY_COLORS.map(([, color]) => color)).toEqual([...STATUS_POOL.middle]);
  });

  it('has them over the schools’ map alone, as the soft light over it', () => {
    const own = themeRules(THEMES.daylight).filter((rule) => rule.includes(':not([data-mode])'));
    expect(own).toHaveLength(2);
    expect(own.join()).toContain('.map::after{mix-blend-mode:soft-light}');
    expect(own.join()).toContain('.legend{--status-closed:#2a8dd6');
    for (const id of ['aurora', 'snowball', 'midnight'] as const) {
      expect(themeRules(THEMES[id]).join()).not.toContain(':not([data-mode])');
    }
  });
});
