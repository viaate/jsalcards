// The live text card as it lies in a chat: a piece of the night map with one big ring. The ring begins at my school, a white
// light at its top, and goes round with the chance; the number stands in it. When the school closes the ring runs full, turns
// ice blue and grows, the card says Closed in it, and the lights of the schools around come on.
//
//   import { liveCardData, makeLiveCard } from './phone/livecard.js';
//   data: { ...liveCardData },  setup: (stage) => ({ card: makeLiveCard(stage) }),
//   draw(f, { card }) { const { ring } = card(f.g, { x: 540, y: 960, wide: 720, state: { chance: 0.41 } }); }
//
// Every part of the state is a number from 0 to 1 and nothing is kept from picture to picture. The unit is a pixel of the
// phone's picture: 720 x 786, three to a point, the last 20 of the height are the bubble's tail.
import { makeWords } from '../words.js';
import { clamp, mix, smooth } from '../ease.js';
import { capsule, digits, icon as appIcon } from './draw.js';

export const LIVE = { w: 720, h: 786, body: 766 };
const FINE = 96; // points in a corner
const FACES = { t4: 'Inter-Regular', t5: 'Inter-Medium', t6: 'Inter-SemiBold', t7: 'Inter-Bold', d6: 'InterDisplay-SemiBold', d7: 'InterDisplay-Bold' };
export const liveCardData = { ...Object.fromEntries(Object.entries(FACES).map(([k, n]) => [`live-${k}`, `src/fonts/${n}.otf`])), 'live-land': 'data/design/night.json' };

// The widget's own colors (NightMap.swift), as red, green, blue
const ICE = [127, 212, 255], DEEP_ICE = [52, 160, 238], TEAL = [95, 227, 204], DEEP_TEAL = [24, 178, 156], AMBER = [246, 184, 74], DEEP_AMBER = [222, 122, 22];
const WHITE = [255, 255, 255], DOT = [222, 226, 234], GONE = [168, 171, 181], LAND = [[0, '#000000'], [0.6, '#020203'], [1, '#090a0c']], WATER = '#0b0d11', SHORE = '#2c3038';
const ROADS = { third: ['#2f3238', 1.7], second: ['#474a52', 2.6], main: ['#5c5f68', 3.8] };
const rgba = (c, a = 1) => `rgba(${c.map((v) => v.toFixed(1)).join(',')},${a.toFixed(4)})`;
const tint = (a, b, k) => a.map((v, i) => mix(v, b[i], k));

export const LIVE_WORDS = {
  app: 'Snowlight', school: 'Maple Street School', line: 'Chance of no school', day: 'Tuesday', live: 'Live · 5:02 PM', since: 'Since 6:12 PM',
  closed: 'Closed', date: 'Tuesday, December 15', posted: 'Posted 5:42 AM', delayed: 'Delayed', late: '2-hour delay', starts: 'Starts at 10:00 AM',
  none: 'No closing\nor delay\non file', tap: 'Tap to\nsee this.',
};
/** All that can move. chance: the number and the ring. closing: the ring runs full and turns blue. closed: the words, the bigger ring
 *  and, by `lights`, the schools around. delayed, none, untold, old: the other faces. pulse: the live dot, once round; sweep: the light that
 *  goes round the ring of a card not opened yet. from, to: where a running number starts and stops, so that its digits do not tremble.
 *  tail: 1 to 0 as the next message takes it over, -1 for a card that somebody else sent. */
export const LIVE_STILL = { chance: 0.41, closing: 0, closed: 0, delayed: 0, none: 0, untold: 0, old: 0, lights: null, pulse: 0, sweep: 0, icon: 0, tail: 1 };

/** The most of the ring a chance is drawn as: only a posted closing fills it (CardRing.swift). */
export const MOST = 0.95;
const RING = { x: 360, y: 364, r: 206, line: 31 }, CLOSED = { r: 214, line: 33 };

/** Where the ring is now, in the card's own pixels. Its middle never moves; Closed makes it a little larger. */
export const liveRing = (state = {}) => { const k = smooth(clamp(state.closed ?? 0)); return { ...RING, r: mix(RING.r, CLOSED.r, k), line: mix(RING.line, CLOSED.line, k) }; };

/** The inside of the ring in points from the card's corner on, as a chat's thread wants it: { id: 'card', card: true, parts: LIVE_PARTS }. */
export const LIVE_PARTS = (() => { const inside = RING.r - RING.line / 2, at = (v) => (v - inside) / 3; return { ring: { x: at(RING.x), y: at(RING.y), w: (2 * inside) / 3, h: (2 * inside) / 3, round: true } }; })();

/** How much of the ring a state fills: a chance never more than MOST, a closing all of it, any other word nothing. */
export function liveShare(state = {}) {
  const s = { ...LIVE_STILL, ...state }, rest = (1 - clamp(s.delayed)) * (1 - clamp(s.none)) * (1 - clamp(s.untold));
  return mix(Math.min(clamp(s.chance), MOST) * rest, 1, Math.max(clamp(s.closing), clamp(s.closed)));
}

/** The bubble: round corners as Messages has them, and the tail at the lower right (left with a negative number), 0 to 1 of it. bare: the
 *  edge alone, an open line that leaves the tail out. */
export function bubble(pen, tail = 1, bare = false) {
  const { w, body } = LIVE, X = (x) => (tail < 0 ? w - x : x), k = clamp(Math.abs(tail)), N = FINE, long = 1.28 * 55.5;
  const bend = Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * (Math.PI / 2); return [long * (1 - Math.sin(a) ** (2 / 2.6)), long * (1 - Math.cos(a) ** (2 / 2.6))]; });
  const corner = bend.toReversed().map(([u, v]) => [w - u, body - v]); // from the side down to the foot, and beside it the same way with the tail
  if (bare && k > 0) pen.moveTo(X(652), body); else pen.moveTo(X(w - long), body);
  for (const [u, v] of bend) pen.lineTo(X(u), body - v);
  for (const [u, v] of bend.toReversed()) pen.lineTo(X(u), v);
  for (const [u, v] of bend) pen.lineTo(X(w - u), v);
  if (bare && k > 0) { pen.lineTo(X(w), 690); return; }
  corner.forEach(([a, b], i) => { const [c, d] = TAIL[i]; pen.lineTo(X(mix(a, c, k)), mix(b, d, k)); });
  pen.closePath();
}
/** The tail's own line in as many points as a corner has, evenly spaced: five bends from the side to the foot, and the way home. */
export const TAIL = (() => {
  const all = [[720, 690]];
  for (const [a, b, c, d, e, f] of [[720, 722, 714, 738, 697, 751], [690, 757, 688, 761, 688, 767], [688, 773, 691, 776, 694, 780], [696, 784, 693, 786.5, 688, 784.5], [677, 780, 668, 774, 660, 768], [658, 766.7, 655, 766, 652, 766]]) {
    const [x, y] = all.at(-1); for (let i = 1; i <= 24; i++) { const t = i / 24, u = 1 - t, w = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3]; all.push([w[0] * x + w[1] * a + w[2] * c + w[3] * e, w[0] * y + w[1] * b + w[2] * d + w[3] * f]); }
  }
  const at = all.map((p, i) => (i ? Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0)); for (let i = 1; i < at.length; i++) at[i] += at[i - 1];
  return Array.from({ length: FINE + 1 }, (_, i) => { const want = (at.at(-1) * i) / FINE, k = Math.max(1, at.findIndex((v) => v >= want - 1e-9)), q = (want - at[k - 1]) / (at[k] - at[k - 1]); return all[k].map((v, n) => mix(all[k - 1][n], v, q)); });
})();

const paths = (lines, close) => { const p = new Path2D(); for (const l of lines) { p.moveTo(l[0], l[1]); for (let i = 2; i < l.length; i += 2) p.lineTo(l[i], l[i + 1]); if (close) p.closePath(); } return p; };

/** Light that falls off as on the map: bright in the middle, nothing at the rim (NightMap.swift's own curve). */
function fall(gradient, color, strength, k) {
  for (let i = 0; i <= 20; i++) { const t = i / 20, d = t * t; gradient.addColorStop(t, rgba(color, strength * Math.exp(-k * d) * (1 - d) ** 2)); }
  return gradient;
}

export function makeLiveCard({ words: notes, data }) {
  const words = makeWords(Object.fromEntries(Object.keys(FACES).map((k) => [k, data[`live-${k}`]])), notes?.notes), json = data['live-land'];
  const land = { main: paths(json.main), second: paths(json.second), third: paths(json.third), water: paths(json.water, true), lights: json.lights };

  /** Draws the card with its middle at x, y, `wide` pixels wide. Gives back its box and its ring in the same pixels. */
  return function drawLiveCard(g, { x, y, wide = LIVE.w, alpha = 1, state = {} }) {
    const s = { ...LIVE_STILL, ...state }, say = { ...LIVE_WORDS, ...state.words }, k = wide / LIVE.w;
    const left = x - (LIVE.w * k) / 2, top = y - (LIVE.h * k) / 2, { x: X, y: Y, r: R, line } = liveRing(s);
    const spot = { box: { x: left, y: top, w: LIVE.w * k, h: LIVE.h * k }, ring: { x: left + X * k, y: top + Y * k, r: R * k } };
    if (alpha <= 0) return spot;
    const closed = clamp(s.closed), closing = Math.max(clamp(s.closing), closed), delayed = clamp(s.delayed), none = clamp(s.none), untold = clamp(s.untold), old = clamp(s.old), awake = 1 - old;
    const chance = clamp(s.chance) * (1 - delayed) * (1 - none) * (1 - untold), blue = smooth(clamp(closing / 0.45)), share = liveShare(s), posted = Math.max(closing, delayed);
    const lights = clamp(s.lights ?? Math.max(closed, delayed));
    const core = tint(tint(TEAL, ICE, blue), AMBER, delayed), deep = tint(tint(DEEP_TEAL, DEEP_ICE, blue), DEEP_AMBER, delayed);
    const home = { x: X, y: Y - R };

    g.save(); g.globalAlpha *= alpha; g.translate(left, top); g.scale(k, k);
    g.beginPath(); bubble(g, s.tail); g.clip();
    const screen = (run) => { g.save(); g.globalCompositeOperation = 'screen'; run(); g.restore(); };
    const shine = (px, py, r, color, strength, f) => { if (strength <= 0.003) return; g.fillStyle = fall(g.createRadialGradient(px, py, 0, px, py, r), color, strength, f); g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); };
    const disc = (px, py, r, color, a = 1) => { g.fillStyle = rgba(color, a); g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); };
    const round = (from, to, wide_, style) => { g.beginPath(); g.arc(X, Y, R, from, to); g.lineWidth = wide_; g.strokeStyle = style; g.stroke(); };
    const T0 = -Math.PI / 2, turn = 2 * Math.PI;
    /** The glow of the ring from its top to `to` (null: all of it), by the distance to the line: over the arc a ring of light, past its two ends
     *  a round one, each up to the middle of the gap. Added up, so that nothing shows where they meet. */
    const halo = (to, color, strength, far) => {
      const inner = Math.max(0, R - line / 2 - far), outer = R + line / 2 + far, soft = (d) => { const q = clamp((d - line / 2) / far) ** 2; return strength * Math.exp(-3 * q) * (1 - q) ** 2; };
      const part = (a, b, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(X, Y); g.arc(X, Y, outer + 2, a, b); g.closePath(); g.fill(); };
      const ringLight = g.createRadialGradient(X, Y, inner, X, Y, outer); for (let i = 0; i <= 48; i++) ringLight.addColorStop(i / 48, rgba(color, soft(Math.abs(inner + ((outer - inner) * i) / 48 - R))));
      const cap = (a) => { const f = g.createRadialGradient(X + R * Math.cos(a), Y + R * Math.sin(a), 0, X + R * Math.cos(a), Y + R * Math.sin(a), line / 2 + far); for (let i = 0; i <= 32; i++) f.addColorStop(i / 32, rgba(color, soft((i / 32) * (line / 2 + far)))); return f; };
      g.save(); g.globalCompositeOperation = 'lighter';
      if (to === null) part(0, turn, ringLight); else { const half = (T0 + turn + to) / 2; part(T0, to, ringLight); part(to, half, cap(to)); part(half, T0 + turn, cap(T0)); }
      g.restore();
    };

    // 1. The land, whole to every edge
    { // a shade lighter towards the edge, so that the card keeps its shape in a dark chat
      const f = g.createRadialGradient(360, 383, 0, 360, 383, 500); for (const [t, c] of LAND) f.addColorStop(t, c); g.fillStyle = f; g.fillRect(0, 0, LIVE.w, LIVE.h);
    }
    const onLand = (run) => { g.save(); g.translate(RING.x, RING.y); g.lineJoin = 'round'; g.lineCap = 'round'; run(); g.restore(); };
    onLand(() => {
      g.fillStyle = WATER; g.fill(land.water); g.lineWidth = 1.8; g.strokeStyle = SHORE; g.stroke(land.water);
      for (const kind of ['third', 'second', 'main']) { [g.strokeStyle, g.lineWidth] = ROADS[kind]; g.stroke(land[kind]); }
    });
    // 2. My school's light and the ring's, falling on the roads
    const power = posted > 0 ? mix(0.35 + 0.65 * chance, 1, posted) : chance > 0 ? 0.35 + 0.65 * chance : none * 0.2 + untold * 0.75;
    onLand(() => screen(() => {
      const road = (px, py, r, a) => { const lit = fall(g.createRadialGradient(px, py, 0, px, py, r), core, a, 2.2); g.strokeStyle = lit; for (const kind of ['third', 'second', 'main']) { g.lineWidth = ROADS[kind][1]; g.stroke(land[kind]); } };
      if (awake > 0) road(home.x - RING.x, home.y - RING.y, 330, 0.75 * power * awake);
    }));
    // 3. Quiet ground under the words
    const shade = (cx, cy, rx, ry, a) => { g.save(); g.translate(cx, cy); g.scale(rx, ry); const f = g.createRadialGradient(0, 0, 0, 0, 0, 1); for (let i = 0; i <= 12; i++) { const t = i / 12, q = 1 - t * t; f.addColorStop(t, `rgba(3,3,4,${(a * q * q * (3 - 2 * q)).toFixed(4)})`); } g.fillStyle = f; g.fillRect(-1, -1, 2, 2); g.restore(); };
    shade(290, 74, 340, 92, 0.94); shade(X, Y, R * 1.02, R * 1.02, 0.95);
    { const f = g.createLinearGradient(0, 548, 0, 640); for (let i = 0; i <= 8; i++) f.addColorStop(i / 8, `rgba(2,2,3,${(0.9 * smooth(i / 8)).toFixed(4)})`); g.fillStyle = f; g.fillRect(0, 548, LIVE.w, LIVE.h - 548); }
    for (const [more, a] of [[42, 0.35], [30, 0.4], [18, 0.5]]) round(0, turn, line + more, `rgba(0,0,0,${a})`); // the roads go out before the ring, or a bend beside it looks like a part of it
    // 4. The light itself
    screen(() => {
      if (awake <= 0) return;
      shine(home.x, home.y, mix(360, 560, posted), deep, mix(0.2 + 0.26 * chance, 0.36, posted) * awake * Math.max(chance > 0 ? 1 : 0, posted, untold), 3.2);
      shine(home.x, home.y, 120, WHITE, 0.3 * none * awake, 3);
    });
    shade(300, 66, 310, 78, 0.74); // the name stays clear of it
    const full = share >= 0.9995, end = T0 + turn * share;
    if (share > 0.001 && awake > 0) halo(full ? null : end, deep, mix(0.62, 0.52, posted) * awake * (0.55 + 0.45 * power), mix(108, 130, posted));
    if (delayed > 0) halo(null, deep, 0.24 * delayed, 110);
    // 5. The other schools
    const n = land.lights.length, warm = delayed > closing ? [255, 246, 226] : [242, 250, 255];
    screen(() => land.lights.forEach(([lx, ly], i) => {
      const px = RING.x + lx, py = RING.y + ly, mine = (i * 37) % 10 < 7 ? smooth(clamp(lights * 1.7 - (i / n) * 0.7)) : 0;
      if (mine > 0) { shine(px, py, 110, deep, 0.14 * mine, 3); shine(px, py, 42, core, 0.92 * mine, 2.8); }
      if (chance > 0 && mine < 1) shine(px, py, 50, DEEP_TEAL, 0.34 * chance ** 1.7 * (0.72 + 0.28 * (((i * 37) % 10) / 9)) * awake * (1 - blue), 2.6);
      disc(px, py, mix(4.6, 6.8, mine), tint(DOT, warm, mine), mix(0.86 * mix(1, 0.4, old), 1, mine));
    }));
    // 6. The ring
    const bright = tint(core, GONE, old);
    g.lineCap = 'butt'; round(0, turn, line, rgba(tint(WHITE, core, Math.max(posted, untold)), mix(0.18, 0.34, delayed)));
    const drawn = (width, style) => { g.lineCap = full ? 'butt' : 'round'; round(full ? 0 : T0, full ? turn : end, width, style); };
    if (share > 0.001) drawn(line, rgba(bright));
    if (untold > 0) { // not opened yet: my school's own mark from the widget, as large as a button, with a light going round it
      const a0 = T0 + turn * s.sweep, sweep = g.createConicGradient(a0, X, Y), hx = X + R * Math.cos(a0), hy = Y + R * Math.sin(a0);
      for (let i = 0; i <= 24; i++) sweep.addColorStop(i / 24, rgba(TEAL, untold * (0.1 + 0.9 * (i / 24) ** 1.4)));
      halo(null, DEEP_TEAL, 0.5 * untold, 120); screen(() => shine(hx, hy, 210, DEEP_TEAL, 0.7 * untold, 3));
      g.lineCap = 'butt'; round(0, turn, line, sweep); disc(hx, hy, line / 2, TEAL, untold);
      screen(() => shine(X, Y, R + 20, WHITE, 0.5 * untold, 2.2)); disc(X, Y, R - 43, WHITE, untold);
    }
    // 7. My school, where the ring begins
    const mark = mix(21, 27, posted), there = 1 - smooth(clamp((closing - 0.7) / 0.3)); // on a closing it melts into the whole ring
    if (awake > 0) screen(() => shine(home.x, home.y, 92, WHITE, 0.5 * awake * there, 3.4));
    if (there > 0) disc(home.x, home.y, mark, tint(WHITE, [205, 207, 214], old), there);
    if (delayed > 0) disc(home.x, home.y, (mark - 7) * smooth(delayed), core);

    // 8. The words
    const put = (text, face, size, track, px, py, color, a = 1, o = {}) => { if (a > 0.003) words.draw(g, text, { x: px, y: py, size, weight: face, track, color: rgba(color), alpha: a, ...o }); };
    /** A long name gets smaller down to 10 points, then it ends in three dots. */
    const shorter = (text) => { const o = { weight: 't5', track: 0 }, size = Math.max(30, words.fit(text, { ...o, max: 36, width: 540 })); let t = text; while (words.measure(t, { ...o, size }) > 540) t = `${t.replace(/…$/, '').slice(0, -1).trimEnd()}…`; return [t, size]; };
    const fit = (text, face, track, most, width) => words.fit(text, { weight: face, track, max: most, width });
    put(say.app, 't6', 39, -0.004, 132, untold < 1 ? mix(55, 55, untold) : 55, WHITE, 0.96, { align: 'left' });
    const [name, letters] = shorter(say.school); put(name, 't5', letters, 0, 132, 100, WHITE, 0.7 * (1 - untold), { align: 'left' });
    const plain = (1 - clamp(closing / 0.12)) * (1 - delayed) * (1 - none) * (1 - untold), ink = tint(WHITE, [190, 193, 202], old);
    if (plain > 0.003) {
      const now = s.chance * 100, ends = now < 1 ? '<1' : now > 99 ? '>99' : null, size = ends ? 146 : 194, sign = size * 0.46, track = -0.045;
      const how = { from: s.from ?? Math.round(now), to: s.to ?? Math.round(now), size, weight: 'd7', track, color: rgba(ink) };
      const a = ends ? words.measure(ends, { size, weight: 'd7', track }) : digits(words, null, now, how), gap = size * 0.035, whole = a + gap + words.measure('%', { size: sign, weight: 'd7' }), l = X - whole / 2;
      g.save(); g.globalAlpha *= plain;
      if (ends) put(ends, 'd7', size, track, l, Y, ink, 1, { align: 'left' }); else digits(words, g, now, { ...how, x: l, y: Y });
      put('%', 'd7', sign, 0, l + a + gap, Y - ((size - sign) * 0.727) / 2, ink, 1, { align: 'left' });
      g.restore();
      put(say.line, 't6', 46, -0.012, 360, 628, WHITE, 0.96 * plain * mix(1, 0.75, old));
    }
    const big = (text, color, a) => put(text, 'd7', fit(text, 'd7', -0.034, 126, 2 * R - line - 44), -0.034, X, Y, color, a);
    const two = (one, other, a) => { put(one, 't6', 45, -0.012, 360, 632, WHITE, 0.96 * a); put(other, 't5', 38, -0.006, 360, 688, WHITE, 0.74 * a); };
    big(say.closed, ICE, closed); two(say.date, say.posted, closed);
    big(say.delayed, AMBER, delayed); two(say.late, say.starts, delayed);
    put(say.none, 'd7', 58, -0.024, X, Y, WHITE, none, { row: 1.12 }); put(say.date, 't6', 45, -0.012, 360, 628, WHITE, 0.96 * none);
    put(say.tap, 'd7', 70, -0.03, X, Y, [5, 8, 12], untold, { row: 1.1 });
    // The foot: the day, a live dot and how fresh it is. With nothing on file the day stands above it already
    const foot = Math.max(plain, none);
    if (foot > 0) {
      const o = { size: 36, weight: 't5', track: 0 }, text = old > 0.5 ? say.since : say.live, day = (words.measure(say.day, o) + 32) * (1 - none), y0 = 684;
      const l = 360 - (day + 26 + words.measure(text, o)) / 2, d = l + day + 7, beat = Math.sin(Math.PI * clamp(s.pulse)) ** 2, a = 0.72 * foot * mix(1, 0.8, old);
      put(say.day, 't5', 36, 0, l, y0, WHITE, a * (1 - none), { align: 'left' });
      if (awake > 0) screen(() => shine(d, y0, 26 + 10 * beat, TEAL, (0.55 + 0.4 * beat) * foot * awake, 2.6));
      if (old < 1) disc(d, y0, 7.5, TEAL, foot * awake);
      if (old > 0) { g.lineWidth = 2.6; g.strokeStyle = rgba(GONE, 0.8 * old); g.beginPath(); g.arc(d, y0, 6.8, 0, 7); g.stroke(); }
      put(text, 't5', 36, 0, d + 19, y0, WHITE, a, { align: 'left' });
    }
    // 9. The widget's thin rim, so that the card keeps its shape in a black chat
    const rim = (f, box) => { g.save(); g.beginPath(); box(); g.clip(); g.beginPath(); bubble(g, s.tail, true); g.lineWidth = 3; g.strokeStyle = f; g.stroke(); g.restore(); };
    const edge = g.createLinearGradient(0, 0, 0, LIVE.body), side = s.tail < 0 ? 30 : 690, soft = g.createRadialGradient(side, 766, 70, side, 766, 150), nook = [s.tail < 0 ? 0 : 540, 610, 180, 176]; // towards the tail it goes out
    for (const [t, a] of [[0, 0.26], [0.5, 0.12], [1, 0.12]]) edge.addColorStop(t, rgba(WHITE, a)); soft.addColorStop(0, rgba(WHITE, 0.12 * (1 - clamp(Math.abs(s.tail))))); soft.addColorStop(1, rgba(WHITE, 0.12));
    rim(edge, () => { g.rect(0, 0, LIVE.w, 610); g.rect(s.tail < 0 ? 180 : 0, 610, 540, 176); }); rim(soft, () => g.rect(...nook));
    if (s.icon > 0) drawIcon(g, s.icon);
    g.restore();
    return spot;
  };
}

/** The app's small round icon as Messages itself lays it on the corner of every such bubble. */
function drawIcon(g, a) {
  g.save(); g.globalAlpha *= a; g.beginPath(); capsule(g, 19, 18, 94, 72); g.save(); g.clip(); appIcon(g, 17, 5, 98); g.restore();
  capsule(g, 19.7, 18.7, 92.6, 70.6); g.lineWidth = 1.4; g.strokeStyle = 'rgba(255,255,255,.3)'; g.stroke(); g.restore();
}
