/**
 * The white map's lights as water: a flat theme's look (GlowLook mode 'flat'),
 * the one the iPhone app draws by day, with the app's own numbers.
 *
 * Every lit school is a drop of one clear water. Drops that lie near each
 * other run together, and where many are lit the water is deep. Two sums tell
 * all of it, one status a channel:
 *
 * - near: each school is a small round spot, 1 in its middle, and the shore is
 *   where the spots together pass a level; one alone passes it `half` pixels
 *   from its middle, a round bead;
 * - wide: the same picture halved once and blurred, in which each spot is
 *   wide: how many are lit round a place, and so how deep the water is there.
 *
 * The layer (GlowLayer.ts) makes the two with the glow's own programs, no
 * finer than the drops are round, SMOOTH_FRAG brings them to the screen's
 * scale, and WATER_FRAG lays the water over the map. It ends at the coast and at a lake's
 * shore, told by the map's own colors under it: the layer copies the map drawn
 * so far into a texture on the GPU (nothing is read back), and from zoom 9,
 * where no shore is looked for, not even that.
 *
 * One source of the numbers: the app has them in GlowWater.swift and the
 * shader in glow.msl (ios/, `water`), this file has them again, and
 * tests/water-app.test.ts reads the app's and holds the two together, so
 * neither changes alone. No build of one needs the other.
 *
 * This module loads by itself, only for a theme that draws water
 * (glow-mount.ts): the black map downloads and compiles none of it. Where it
 * does not come, or the GPU cannot run it, the layer draws the flat steps it
 * drew before (FLAT_FIELD_STEPS), never nothing.
 */
import { hexToSrgb } from './color';
import { type ZoomStops, interpolateStops } from './curves';

const ZOOMS = [2.3, 3, 4, 5, 6, 7, 8.6, 11] as const;

function stops(...values: number[]): ZoomStops {
  return ZOOMS.map((zoom, i) => [zoom, values[i] ?? 0] as const);
}

/** A drop's half width, CSS px; at zoom 11 it is its round mark's (GLYPH_RADIUS_STOPS). */
export const HALF_STOPS = stops(1.9, 2.5, 3.3, 3.8, 4.1, 4.3, 4.5, 4.5);
/** The narrow sum at the shore: the higher, the farther two drops reach for each other. */
export const LEVEL_STOPS = stops(0.4, 0.5, 0.62, 0.62, 0.58, 0.5, 0.38, 0.3);
/** How much lower it is for one alone, whose bead would be lost from far out. */
export const ALONE_STOPS = stops(0.72, 0.5, 0.15, 0, 0, 0, 0, 0);
/** How wide a spot of the wide sum is: its standard deviation, CSS px. */
export const WIDE_STOPS = stops(4, 5, 6.2, 7, 7, 7, 7, 7);
/** The wide sum in a storm's heart, which has the deepest color. */
export const HEART_STOPS = stops(900, 620, 330, 170, 95, 60, 40, 40);
/** So much of the wide sum closes a small gap among many. */
export const FILLING_STOPS = stops(14, 8, 3.2, 2.2, 2, 2.4, 5, 20);
/** How deep a school alone is. */
export const DEPTH_STOPS = stops(0.58, 0.57, 0.55, 0.54, 0.54, 0.56, 0.6, 0.72);
/**
 * How soon one of another kind is found inside a storm: where so many of it,
 * times this, are more than one. Eased by its logarithm, so a spot comes in as
 * slowly from one number to a small one as from one to a big one.
 */
export const FOUND_STOPS = stops(0.05, 0.075, 0.18, 0.62, 1.6, 2.3, 2.8, 2.8);
/** How narrow the edge between two kinds gets inside a storm: sharp far out, wide closer in, so a spot comes in slowly. */
export const EDGE_STOPS: ZoomStops = [
  [2.5, 0.45],
  [3.5, 0.6],
  [4.2, 1.1],
];
/** Over the roads the water is a little clearer. */
export const CLEAR_STOPS: ZoomStops = [
  [7, 1],
  [8, 0.9],
];
/** How far a spot of the narrow sum is drawn, in its own standard deviation. */
export const DROP_REACH = 4.3;
/**
 * Where a pool ends though its schools' ground goes on: at the sea, which has
 * the color of the ground beyond the US, and at a lake. From zoom 7 to 7.5 the
 * map turns the sea into the land's color and brings its own lakes in, so
 * there the sea stops being a shore while it can still be told from the land.
 * From zoom 9 every river has the lakes' color, and would cut the water.
 */
export const TURN = { from: 7, whole: 7.5 } as const;
export const SEA_STOPS: ZoomStops = [
  [7, 1],
  [7.25, 0],
];
export const LAKE_STOPS: ZoomStops = [
  [8.6, 1],
  [9, 0],
];

/** The water's colors at the shore, in the middle and where it is deepest, each for a kind of light. */
export interface WaterPool {
  readonly pale: readonly string[];
  readonly middle: readonly string[];
  readonly deep: readonly string[];
}

/** Closed, delayed, remote, early dismissal. The key's marks have the middle ones (theme/css.ts KEY_COLORS). */
export const STATUS_POOL: WaterPool = {
  pale: ['#a4d8f5', '#fad489', '#d0c0fa', '#a0e0bf'],
  middle: ['#2a8dd6', '#ec961a', '#8a69ea', '#20a36d'],
  deep: ['#053c74', '#ab5e00', '#3b1f98', '#044c2e'],
};

/**
 * Tomorrow's chances, one water in teal, deeper where the chance is higher and
 * never for more schools: its channels are the low, the middle and the high
 * step. No page of the site draws them on the map yet; the app does.
 */
export const CHANCE_POOL: WaterPool = {
  pale: ['#b0e9de'],
  middle: ['#1fae9b'],
  deep: ['#045a50'],
};

/** What the water is laid on, and what it shows. */
export interface WaterLook {
  /** The map's land, its sea (the ground beyond the US) and its lakes, #rrggbb. */
  readonly land: string;
  readonly sea: string;
  readonly lake: string;
  /** Tomorrow's chances for the four statuses ({@link CHANCE_POOL}). */
  readonly chances?: boolean;
}

/** Everything WATER_FRAG reads at a zoom, but where the picture lies. */
export interface WaterStyle {
  /** A spot's standard deviation in the narrow sum, a drop's half width and a spot's in the wide sum, CSS px. */
  readonly shape: readonly [sigma: number, half: number, wide: number];
  /** The shore's level, how much lower for one alone, what closes a gap, and how soon another kind is found. */
  readonly shore: readonly [level: number, alone: number, filling: number, found: number];
  /** A storm's heart, how deep one alone is, how clear, and the edge between two kinds. */
  readonly depth: readonly [heart: number, alone: number, clear: number, edge: number];
  /** The sea's and a lake's color on the map (display space), and how much of a shore each is. */
  readonly sea: readonly [number, number, number, number];
  readonly lake: readonly [number, number, number, number];
}

const NO_SHORE = [-1, -1, -1, 0] as const;

/** The standard deviation of a school's narrow spot, CSS px: 1 in its middle, and at the shore's level a half width off it. */
export function dropSigma(zoom: number): number {
  return (
    interpolateStops(HALF_STOPS, zoom) /
    Math.sqrt(-2 * Math.log(interpolateStops(LEVEL_STOPS, zoom)))
  );
}

/** How many texels a spot's standard deviation has where the spots are gathered. */
export const DROP_TEXELS = 1.5;

/**
 * Those texels a CSS px at `zoom`. A drop has as many at every zoom, so it
 * costs the same up close, where one is big, as from far out: at the screen's
 * own pixels a big one cost ten times that.
 */
export function waterPxPerCss(zoom: number): number {
  return DROP_TEXELS / dropSigma(zoom);
}

/** The most pixels a CSS px of the two pictures once they are smoothed (SMOOTH_FRAG), on a screen with as many. */
export const WATER_RESOLUTION = 1.25;

/** The near one's and the wide one's at `zoom`: where their spots are big, fewer hold them as well. */
export function waterResolution(zoom: number): readonly [near: number, wide: number] {
  return [
    Math.min(WATER_RESOLUTION, 3.2 / dropSigma(zoom)),
    Math.min(WATER_RESOLUTION, 3.6 / interpolateStops(WIDE_STOPS, zoom)),
  ];
}

/** A cubic read spreads what it reads by this variance, in squared texels, and nothing else. */
const CUBIC = 1 / 3;

/**
 * A spot as it is gathered: a little narrower than its own `sigma`, by what
 * the smoothing spreads it again, and so much stronger. In texels.
 */
export function gatheredDrop(sigma: number): { readonly sigma: number; readonly gain: number } {
  const own = Math.max(sigma * sigma - CUBIC, 0.25);
  return { sigma: Math.sqrt(own), gain: (sigma * sigma) / own };
}

/** How far a school alone reaches from its place, CSS px: its bead, for a tap on it (glow-mount.ts litRadius). */
export function beadRadius(zoom: number): number {
  return interpolateStops(HALF_STOPS, zoom);
}

const FOUND_LOG: ZoomStops = FOUND_STOPS.map(([zoom, value]) => [zoom, Math.log(value)] as const);

/** The water at `zoom` on a map of these colors. */
export function waterStyle(zoom: number, look: WaterLook): WaterStyle {
  const at = (curve: ZoomStops): number => interpolateStops(curve, zoom);
  const toward = (from: number[], to: number[], share: number): [number, number, number] =>
    [0, 1, 2].map((i) => (from[i] ?? 0) + ((to[i] ?? 0) - (from[i] ?? 0)) * share) as [
      number,
      number,
      number,
    ];
  const land = [...hexToSrgb(look.land)];
  const come = Math.min(Math.max((zoom - TURN.from) / (TURN.whole - TURN.from), 0), 1);
  // Along the coast the sea turns later than farther out: its color is taken between the two,
  // which are never a step of the screen apart.
  const bed = toward([...hexToSrgb(look.sea)], land, (come + come * come) / 2);
  const [sea, lake] = [at(SEA_STOPS), at(LAKE_STOPS)];
  return {
    shape: [dropSigma(zoom), at(HALF_STOPS), at(WIDE_STOPS)],
    shore: [at(LEVEL_STOPS), at(ALONE_STOPS), at(FILLING_STOPS), Math.exp(at(FOUND_LOG))],
    depth: [at(HEART_STOPS), at(DEPTH_STOPS), at(CLEAR_STOPS), at(EDGE_STOPS)],
    sea: sea > 0 ? [...bed, sea] : NO_SHORE,
    lake:
      zoom >= TURN.from && lake > 0
        ? [...toward(bed, [...hexToSrgb(look.lake)], come), lake]
        : NO_SHORE,
  };
}

/** How the wide sum is made of the narrow one's half: a blur in its own texels, and how much stronger it is then. */
export function waterSpread(
  zoom: number,
  targetPxPerCss: number,
): { readonly sigma: number; readonly radius: number; readonly weight: number } {
  const texel = 2 / targetPxPerCss;
  const own = dropSigma(zoom);
  const wide = interpolateStops(WIDE_STOPS, zoom);
  // The spots as gathered; the halving spreads them a little by itself, each of its pixels a mean
  // of four by four; and so does the smoothing.
  const gathered = gatheredDrop(own * targetPxPerCss).sigma / targetPxPerCss;
  const spread = gathered * gathered + (0.3125 + CUBIC) * texel * texel;
  const sigma = Math.sqrt(Math.max(wide * wide - spread, 0)) / texel;
  // As far as four of it: at three a thousand schools of one city still tell, and the edge of
  // that would run through a drop beside them as fine lines.
  return { sigma, radius: Math.ceil(4 * sigma), weight: (wide * wide) / (own * own) };
}

/** A pool's colors as WATER_FRAG takes them: four kinds pale, then four middle, then four deep. */
export function poolUniform(pool: WaterPool): Float32Array {
  const out = new Float32Array(36);
  [pool.pale, pool.middle, pool.deep].forEach((colors, tone) => {
    for (let kind = 0; kind < 4; kind++) {
      out.set(
        hexToSrgb(colors[Math.min(kind, colors.length - 1)] ?? '#000000'),
        tone * 12 + kind * 3,
      );
    }
  });
  return out;
}

/** What the shader reads. Every length is in CSS px, and up is up: the pictures' first row is their lowest. */
const INPUTS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D u_near;
uniform highp sampler2D u_wide;
uniform highp sampler2D u_under;
uniform bool u_shores;
uniform vec4 u_atNear;
uniform vec4 u_atWide;
uniform vec2 u_halfNear;
uniform vec2 u_halfWide;
uniform float u_slope;
uniform float u_pixels;
uniform float u_shown;
uniform bool u_chances;
uniform vec3 u_shape;
uniform vec4 u_shore;
uniform vec4 u_depth;
uniform float u_heart;
uniform vec4 u_sea;
uniform vec4 u_lake;
uniform vec3 u_colors[12];
in vec2 v_uv;
out vec4 fragColor;
const vec3 SHADE = vec3(0.06, 0.17, 0.30);
const float ALL = 9.0;
const vec2 SUN = vec2(0.55, -0.835);
const vec4 RARE = vec4(0.0, 0.16, 0.24, 0.32);
float sum(vec4 a) { return a.x + a.y + a.z + a.w; }
float most(vec4 a) { return max(max(a.x, a.y), max(a.z, a.w)); }
vec4 near(vec2 uv) { return textureLod(u_near, uv, 0.0); }
vec4 wide(vec2 uv) { return textureLod(u_wide, uv, 0.0); }
`;

/**
 * - many: how many are lit round a place, from 0 for one alone to 1 for a
 *   storm's heart (u_heart: 1 / log((1 + heart) / 2)).
 * - leads: how far each kind leads the best of the others. A small spot of
 *   another kind inside a storm is found the sooner the closer the map is, and
 *   where few are lit the other kinds win a little sooner than closed (RARE),
 *   or one of them between two closed schools would be hidden.
 * - fromShore: px from the shore, more than 0 in the water, exact for one
 *   drop; `height` is 0 at the shore, `slope` how it rises a px.
 */
const SUMS = /* glsl */ `
vec4 many(vec4 a) { return clamp((log(1.0 + a) - 0.6931472) * u_heart, 0.0, 1.0); }
vec4 leads(vec4 n, vec4 w, float found, vec4 rare) {
  float v = sum(w) + 1e-9;
  vec4 rest = 1.0 - w / v;
  vec4 q = log(w + n * v * found * rest * rest + 1e-7) + rare;
  return q - vec4(max(max(q.y, q.z), q.w), max(max(q.x, q.z), q.w), max(max(q.x, q.y), q.w), max(max(q.x, q.y), q.z));
}
float fromShore(float height, float slope, float s2) {
  float a = slope * s2;
  return height > 0.0 ? sqrt(a * a + 2.0 * s2 * height) - a : height / slope;
}
vec3 deeper(vec3 pale, vec3 middle, vec3 deep, float t) {
  return t < 0.5 ? mix(pale, middle, clamp(2.0 * t, 0.0, 1.0)) : mix(middle, deep, clamp(2.0 * t - 1.0, 0.0, 1.0));
}
`;

/**
 * 1 on the country's ground and 0 on the sea and on a lake, told by the map's
 * own color: what has any other, a dot or a road, lies on land. onLand is the
 * same for a pixel and the three of its square of four together: the map's
 * coast has no soft edge, and deep water shows every step of it.
 */
const LAND = /* glsl */ `
float landAt(ivec2 at) {
  vec3 under = texelFetch(u_under, at, 0).rgb;
  if (all(lessThan(abs(under - u_sea.rgb), vec3(0.75 / 255.0)))) return 1.0 - u_sea.w;
  return all(lessThan(abs(under - u_lake.rgb), vec3(1.5 / 255.0))) ? 1.0 - u_lake.w : 1.0;
}
float onLand(ivec2 at) {
  ivec2 a = at & ~1;
  ivec2 b = min(a + 1, textureSize(u_under, 0) - 1);
  return (landAt(a) + landAt(ivec2(b.x, a.y)) + landAt(ivec2(a.x, b.y)) + landAt(b)) * 0.25;
}
`;

/**
 * The water at a pixel, in the app's order (glow.msl `water`):
 *
 * - Nothing where not even a hundred and fiftieth of what makes a shore is
 *   lit: the shade is gone long before.
 * - `inner` is 1 inside a crowd and 0 at its outer shore, `heart` 1 in the
 *   heart of a storm, and `off` how far the spot is, were all that is lit here
 *   lit at one spot.
 * - The shore's level. How alone a drop is, is asked in its middle, or one
 *   beside a big town would be a small drop on one side and a big one on the
 *   other. Small gaps inside a crowd close (`closes`), and a dense group
 *   swells less at its outer side, the more the farther off it is (`swells`):
 *   held as much everywhere, a school a little off a dense town was dry.
 * - `turn` is 0 in the middle of a gap. A small gap in a crowd does not open
 *   at once: it is thin water first (`fills`, `film`), the thinner the bigger
 *   the gap gets.
 * - Beyond the coast no pool goes on: there is a school's own bead, and only
 *   where one stands at the very shore; a drop on its own stays whole there,
 *   be it one school's or that of three in one yard.
 * - How deep, and of which kind. Where two kinds meet there is a paler line
 *   (`seam`), never a mixture of the two, and a spot of another kind has a
 *   size before it has its whole color and a clear edge (`sure`). Where one
 *   kind leads by ALL no line is near, and none is looked for.
 * - Pale at the shore and deep in the middle, with a fine clear edge (`rim`),
 *   a light along the upper left shore (`ray`) and a thin shade under the
 *   lower right one, gone before a school's spot in the picture ends; ground
 *   beyond the shore has only that.
 */
const WATER = /* glsl */ `
void main() {
  fragColor = vec4(0.0);
  vec2 uv = u_atNear.zw + v_uv * u_atNear.xy, uw = u_atWide.zw + v_uv * u_atWide.xy;
  vec2 dx = vec2(u_halfWide.x, 0.0), dy = vec2(0.0, u_halfWide.y);
  float s = u_shape.x, s2 = s * s, halfWidth = u_shape.y, w = u_shape.z;
  vec4 N = near(uv), W = wide(uw);
  float n = sum(N) + 1e-9, v = sum(W) + 1e-9;
  if (n * (1.0 + v / u_shore.z) < 0.0067 * u_shore.x * (1.0 - u_shore.y)) return;
  vec4 Wr = wide(uw + dx), Wl = wide(uw - dx), Wu = wide(uw + dy), Wd = wide(uw - dy);
  vec2 dv = vec2(sum(Wr - Wl), sum(Wu - Wd)) * u_slope;
  float inner = 1.0 - smoothstep(0.25, 1.3, length(dv) / v * w);
  float crowd = many(vec4(v)).x;
  float big = smoothstep(0.2, 0.5, crowd);
  float heart = inner * big;
  vec2 inward = vec2(dFdx(inner), dFdy(inner)) * u_pixels;

  float land = 1.0, share = 1.0;
  if (u_shores) {
    ivec2 at = ivec2(gl_FragCoord.xy);
    land = landAt(at);
    share = land < 1.0 ? onLand(at) : 1.0;
  }

  dx.x = u_halfNear.x;
  dy.y = u_halfNear.y;
  vec4 Nr = near(uv + dx), Nl = near(uv - dx), Nu = near(uv + dy), Nd = near(uv - dy);
  vec2 rises = vec2(sum(Nr - Nl), sum(Nu - Nd)) * (u_slope / n);
  float steep = length(rises) + 1e-6, off = steep * s2;
  vec2 middleAt = rises * s2 * min(2.0 * halfWidth / off, 1.0);
  float low = u_shore.x;
  if (u_shore.y > 0.0) low *= 1.0 - u_shore.y * (1.0 - smoothstep(1.05, 2.1, sum(wide(uw + middleAt * 2.0 * u_slope * u_halfWide))));
  float x = v / u_shore.z, eased = 1.0 + x / 16.0, town = 1.0 + v / 14.0;
  float closes = 1.0 + inner * x / eased;
  float held = 0.12 * smoothstep(0.0, 3.4, off / halfWidth);
  float swells = 1.0 + held * max(v - 1.0, 0.0) / town * (1.0 - inner);
  float L = log(n * closes / (low * swells));
  float k = inner * x / v / (eased * eased) / closes;
  if (v > 1.0) k -= held * (15.0 / 14.0) / (town * town) * (1.0 - inner) / swells;
  vec2 slope = rises + dv * k;
  float g = length(slope) + 1e-6;
  float D = fromShore(L, g, s2);
  vec2 toward = slope / g;
  float turn = length(slope + inward * (x / eased / closes + held * max(v - 1.0, 0.0) / town / swells)) * s;
  float inside = clamp(D * u_pixels + 0.5, 0.0, 1.0);

  float gap = smoothstep(0.0, 0.1, inner) * smoothstep(log(2.0), log(6.0), log(v)) * land;
  float fills = gap * clamp(1.0 + (L - turn * turn / 4.8) / 1.5, 0.0, 1.0);
  float even = gap * (1.0 - smoothstep(0.5, 1.5, turn));
  float film = mix(mix(1.0, mix(smoothstep(0.0, 0.45, L), 1.0, smoothstep(0.3, 0.95, turn)), land), 1.0, gap);
  inside = max(fills, inside);

  if (land < 1.0) {
    float more = v / (n * exp(0.5 * off * off * (1.0 / s2 - 1.0 / (w * w))));
    float alone = 1.0 - smoothstep(1.3, 2.1, more);
    float own = min(fromShore(log(n / (low * 1.1)), steep, s2), halfWidth * (mix(0.5, 1.1, alone) - smoothstep(2.1, 3.0, more)) - off);
    own = max(own, D - 4.0 * halfWidth * (1.0 - alone));
    inside = max(clamp(own * u_pixels + 0.5, 0.0, 1.0), inside * share);
    float bead = own * mix(3.0, 1.0, alone);
    if (bead < D) {
      D = mix(max(bead, 0.0), D, share);
      if (share < 0.5) toward = rises / steep;
    }
  }
  float shade = 0.13 * exp(-max(-D, 0.0) / 0.9) * smoothstep(-0.2, 1.0, -dot(toward, SUN)) * (1.0 - inside) * mix(1.0, 0.5 * (1.0 - inner), big) * land * smoothstep(-9.0, -5.5, log(n));
  if (inside <= 0.0) {
    fragColor = vec4(SHADE * shade, shade) * u_shown;
    return;
  }
  float dome = clamp((1.0 - exp(-2.6 * max(D, 0.0) / halfWidth)) / (1.0 - exp(-2.6)), 0.0, 1.0);
  dome = mix(mix(dome, smoothstep(0.0, 1.0, L), even), 1.0, 0.7 * heart);

  float depth, seam = 0.0;
  vec3 pale = u_colors[0], middle = u_colors[4], deep = u_colors[8];
  if (u_chances) {
    float chance = (0.1 * N.x + 0.3 * N.y + 0.6 * (N.z + N.w)) / n;
    depth = chance < 0.3 ? mix(0.2, 0.52, clamp((chance - 0.1) / 0.2, 0.0, 1.0)) : mix(0.52, 0.88, clamp((chance - 0.3) / 0.3, 0.0, 1.0));
  } else {
    float found = mix(1.15 / u_shore.x, u_shore.w, smoothstep(0.3, 0.5, crowd));
    vec4 rare = RARE * (1.0 - big);
    vec4 lead = leads(N, W, found, rare);
    vec4 kind = step(0.0, lead);
    if (most(lead) < ALL) {
      vec4 right = leads(Nr, Wr, found, rare), left = leads(Nl, Wl, found, rare), up = leads(Nu, Wu, found, rare), down = leads(Nd, Wd, found, rare);
      float least = mix(0.8, u_depth.w, big) / s;
      vec4 along = (right - left) * u_slope, across = (up - down) * u_slope;
      vec4 width = max(sqrt(along * along + across * across), vec4(least));
      float bend = length(vec2(most(right) - most(left), most(up) - most(down))) * u_slope;
      float sure = smoothstep(0.4, 1.3, bend * s);
      kind = clamp(0.5 + lead / (1.6 * width), 0.0, 1.0);
      kind = mix(kind, kind * kind * (3.0 - 2.0 * kind), sure);
      kind /= max(sum(kind), 1e-6);
      float t = most(lead) / (mix(0.6, 1.0, sure) * max(bend, least));
      seam = exp(-t * t) * mix(0.35, mix(0.35, 0.12, sure), big);
    }
    vec4 each = max(W, N);
    depth = u_depth.y + (1.0 - u_depth.y) * dot(kind, many(each));
    pale = mat4x3(u_colors[0], u_colors[1], u_colors[2], u_colors[3]) * kind;
    middle = mat4x3(u_colors[4], u_colors[5], u_colors[6], u_colors[7]) * kind;
    deep = mat4x3(u_colors[8], u_colors[9], u_colors[10], u_colors[11]) * kind;
  }

  float body = depth * mix(0.42, 1.0, dome) * (1.0 - seam);
  vec3 c = deeper(pale, middle, deep, body);
  float rim = max(D, 0.0) / 0.55;
  c = mix(c, deeper(pale, middle, deep, clamp(body + 0.22, 0.0, 1.0)), exp(-rim * rim) * 0.45 * (1.0 - 0.6 * heart) * (1.0 - fills));
  float sun = dot(toward, SUN);
  float calm = mix(1.0, 0.5 * (1.0 - inner), big);
  float ray = (D - 0.42 * halfWidth) / (0.24 * halfWidth);
  c = mix(c, vec3(1.0), exp(-ray * ray) * smoothstep(0.25, 1.0, sun) * 0.42 * calm * (1.0 - even) * (1.0 - fills));
  float cover = mix(0.66, 0.95, smoothstep(0.1, 0.6, body)) * u_depth.z * inside * film;
  fragColor = vec4(c * cover + SHADE * shade, cover + shade) * u_shown;
}
`;

/**
 * A picture read smoothly, with the cubic weights of the four by four texels
 * round a place, in four bilinear reads. The spots are gathered coarse
 * (DROP_TEXELS), and read in straight lines between the texels the shores had
 * steps. u_part: how much of the source the drawn picture is, about its middle.
 */
export const SMOOTH_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform highp sampler2D u_source;
uniform vec2 u_part;
in vec2 v_uv;
out vec4 fragColor;
void main() {
  vec2 size = vec2(textureSize(u_source, 0));
  vec2 at = (0.5 + (v_uv - 0.5) * u_part) * size - 0.5;
  vec2 i = floor(at), f = at - i, g = 1.0 - f;
  vec2 a = g * g * g / 6.0, d = f * f * f / 6.0;
  vec2 b = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), c = 1.0 - a - b - d;
  vec2 low = a + b, high = c + d;
  vec2 p = (i - 0.5 + b / low) / size, q = (i + 1.5 + d / high) / size;
  fragColor = low.y * (low.x * textureLod(u_source, p, 0.0) + high.x * textureLod(u_source, vec2(q.x, p.y), 0.0))
    + high.y * (low.x * textureLod(u_source, vec2(p.x, q.y), 0.0) + high.x * textureLod(u_source, q, 0.0));
}
`;

export const WATER_FRAG = INPUTS + SUMS + LAND + WATER;
