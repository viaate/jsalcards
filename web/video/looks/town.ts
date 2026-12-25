/**
 * The streets around one school with the sun on them: every road, house and tree of the map
 * (bellingham.json), drawn from the camera's own sums, each lit from where the sun stands and
 * each with the shadow it throws. Before the sun comes, they lie in a cool gray light.
 */
import TOWN from './bellingham.json';
import { clamp, smooth } from './look.ts';
import type { Frame, Point } from './play.ts';
import { between, blend, chance, ink, inked, mix, shape, trace, pen } from './stand.ts';
import type { G, RGB, V2 } from './stand.ts';

const W = 1080;
const H = 1920;

/** The light of one moment. Places are meters east and south of the school's point. */
export interface Light {
  /** How much of the sun there is. */
  readonly sun: number;
  /** Where the sun stands over the ground, and how long a shadow is for each meter of height. */
  readonly at: V2;
  readonly long: number;
  /** How far from the school its gold has run, over the ground and ahead of that on the streets. */
  readonly front: number;
  /** How brightly its edge burns while it runs. */
  readonly hot: number;
  /** The gray light of a day with no sun. */
  readonly gray: number;
  /** How far the school is lit blue: closed. */
  readonly closed: number;
  /** How far the school stands in a warm light of its own, so the eye finds it. */
  readonly own?: number;
  /** How many of the houses' windows are lit, as in the evening. */
  readonly windows?: number;
  /** How far the school's door is open. */
  readonly door: number;
  /** How much of the town is there at all. */
  readonly there: number;
}

type Ring = readonly V2[];
interface House {
  readonly rings: readonly Ring[];
  readonly high: number;
  readonly mid: V2;
  readonly ours: boolean;
}

const pairs = (flat: readonly number[]): V2[] =>
  Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2] ?? 0, flat[i * 2 + 1] ?? 0]);
const mean = (ring: Ring): V2 => [
  ring.reduce((sum, [x]) => sum + x, 0) / ring.length,
  ring.reduce((sum, [, y]) => sum + y, 0) / ring.length,
];
function insideOf([x, y]: V2, ring: Ring): boolean {
  let odd = false;
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length] ?? [0, 0];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  });
  return odd;
}

const HOUSES: readonly House[] = TOWN.blocks.map((block) => {
  const [height, ...rings] = block;
  const drawn = rings.map((ring) => pairs(ring as number[]));
  const mid = mean(drawn[0] ?? []);
  const ours = insideOf([-1, -1], drawn[0] ?? []);
  // A house of the map has no roof: a little more of a wall stands for it.
  return { rings: drawn, high: ours ? 11 : Number(height) * 1.15 + 1.5, mid, ours };
});
const ROADS = (TOWN.roads as [number, number[]][]).map(([wide, flat]) => {
  const line = pairs(flat);
  // In pieces, so the light can run along them.
  const step = wide > 5 ? 7 : 12;
  const points: V2[] = [];
  line.forEach((b, i) => {
    const a = line[i - 1];
    if (a === undefined) points.push(b);
    else {
      const many = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let k = 1; k <= many; k++) {
        points.push([mix(a[0], b[0], k / many), mix(a[1], b[1], k / many)]);
      }
    }
  });
  // Its two sides, mitered, so a bend has no gap.
  const sides = points.map((p, i): readonly [V2, V2] => {
    const [a, b] = [points[Math.max(0, i - 1)] ?? p, points[Math.min(points.length - 1, i + 1)] ?? p];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, ny] = [((a[1] - b[1]) / long) * wide * 0.5, ((b[0] - a[0]) / long) * wide * 0.5];
    return [
      [p[0] + nx, p[1] + ny],
      [p[0] - nx, p[1] - ny],
    ];
  }); // prettier-ignore
  return { wide, points, sides };
});

interface Tree {
  readonly at: V2;
  readonly high: number;
  readonly seed: number;
}
/** Firs, where the map has woods: near the wood's edge first, for the rest is behind them. */
const TREES: readonly Tree[] = ((): Tree[] => {
  const found: Tree[] = [];
  const woods = TOWN.woods.map(pairs);
  for (let i = 0; i < 9000 && found.length < 420; i++) {
    const at: V2 = [between(i, 1, -260, 330), between(i, 2, -330, 260)];
    if (Math.hypot(at[0], at[1]) > 330) continue;
    if (!woods.some((wood) => insideOf(at, wood))) continue;
    const near = found.some((one) => Math.hypot(one.at[0] - at[0], one.at[1] - at[1]) < 8.5);
    if (near) continue;
    if (HOUSES.some(({ mid }) => Math.hypot(mid[0] - at[0], mid[1] - at[1]) < 16)) continue;
    found.push({ at, high: between(i, 3, 13, 25), seed: i });
  }
  return found;
})();

const CLEAR = 'rgb(0 0 0 / 0)';
const NIGHT: RGB = [5, 7, 10];
const SUNLIT: RGB = [226, 138, 48];

export interface Town {
  /** The ground, the streets, and all light and shadow on them. */
  readonly ground: (frame: Frame, light: Light) => void;
  /** Houses and trees that stand from `from` to `to` pixels of the room towards us. */
  readonly standing: (frame: Frame, light: Light, from: number, to: number) => void;
}

/** From meters east and south of the school's point to the room and the picture. */
export function lay({ room, ground, scale }: Frame, heart: Point, meter: number) {
  const [ox, oy] = ground(heart);
  const [ex, ey] = ground([heart[0] + meter, heart[1]]);
  // One step east and one step south, as the camera is turned.
  const [ax, ay] = [ex - ox, ey - oy];
  const inRoom = (e: number, s: number): V2 => [ox + e * ax - s * ay, oy + e * ay + s * ax];
  const cast = (e: number, s: number, up = 0): readonly [number, number, number] => {
    const [x, y] = inRoom(e, s);
    return room.cast(x, y, up * scale);
  };
  return { inRoom, cast };
}

export function town(heart: Point, meter: number): Town {
  const lit = inked(W, H).g;
  const mask = inked(W / 2, H / 2).g;
  const soft = inked(W / 2, H / 2).g;

  const polygon = (
    cast: (e: number, s: number, up?: number) => readonly [number, number, number],
    ring: Ring,
    up = 0,
  ): V2[] | null => {
    const points: V2[] = [];
    let seen = false;
    for (const [e, s] of ring) {
      const [x, y, deep] = cast(e, s, up);
      if (deep < 90) return null;
      if (x > -300 && x < W + 300 && y > -200 && y < H + 500) seen = true;
      points.push([x, y]);
    }
    return seen ? points : null;
  };

  const ground = (frame: Frame, light: Light): void => {
    const { g } = frame;
    const { cast } = lay(frame, heart, meter);
    const { sun, at, long, front, hot, gray, there } = light;
    g.save();
    g.globalAlpha = there;
    g.fillStyle = ink(NIGHT);
    g.fillRect(0, 0, W, H);
    const [hx, hy, deep] = cast(6, 0);
    const [hx2] = cast(7, 0);
    const [, hy2] = cast(6, 1);
    const unit = Math.max(Math.hypot(hx2 - hx, (hy2 - hy) * 0.2), 960 * 3 * (frame.scale / deep));
    /** A round pool of light on the ground around a place, `reach` meters wide. */
    const pool = (
      to: G,
      [e, s]: V2,
      reach: number,
      stops: readonly (readonly [number, string])[],
    ): void => {
      const [x, y] = cast(e, s);
      const r = Math.max(1, reach * unit);
      to.save();
      to.translate(x, y);
      to.scale(1, 0.55);
      const fill = to.createRadialGradient(0, 0, 0, 0, 0, r);
      for (const [k, color] of stops) fill.addColorStop(k, color);
      to.fillStyle = fill;
      to.fillRect(-x - 10, (-y - 10) / 0.55, W + 20, (H + 20) / 0.55);
      to.restore();
    };
    if (gray > 0) {
      pool(g, [-40, 18], 190, [
        [0, ink([62, 84, 112], 0.62 * gray)],
        [0.35, ink([36, 50, 70], 0.42 * gray)],
        [1, ink([14, 20, 30], 0)],
      ]);
    }
    // The streets, gray as the map has them.
    const drawRoads = (
      to: G,
      color: (d: number, wide: number) => string | null,
      full = Infinity,
    ): void => {
      for (const { wide, points, sides } of ROADS) {
        for (let i = 1; i < points.length; i++) {
          const [p, q] = [points[i - 1], points[i]];
          const [a, b] = [sides[i - 1], sides[i]];
          if (!p || !q || !a || !b) continue;
          const [near, far] = [
            color(Math.hypot(p[0], p[1]), wide),
            color(Math.hypot(q[0], q[1]), wide),
          ];
          if (near === null && far === null) continue;
          const face = polygon(cast, [a[0], b[0], b[1], a[1]]);
          if (face === null) continue;
          // Its light changes along it with no steps: straight away from the cut between two pieces.
          const [m, n] = [face[1] ?? [0, 0], face[2] ?? [0, 0]];
          const [px, py] = cast(p[0], p[1]);
          const [qx, qy] = cast(q[0], q[1]);
          const cut = Math.hypot(n[0] - m[0], n[1] - m[1]) || 1;
          const [ux, uy] = [(n[0] - m[0]) / cut, (n[1] - m[1]) / cut];
          const slip = (qx - px) * ux + (qy - py) * uy;
          const tone = to.createLinearGradient(px, py, qx - ux * slip, qy - uy * slip);
          tone.addColorStop(0, near ?? CLEAR);
          tone.addColorStop(1, far ?? CLEAR);
          to.fillStyle = tone;
          shape(to, face);
          to.fill();
          // The seam between two pieces, thinner where they are not all there yet: it would show.
          to.strokeStyle = tone;
          to.lineWidth = Math.hypot(q[0], q[1]) < full ? 0.8 : 0.22;
          to.beginPath();
          to.moveTo(m[0], m[1]);
          to.lineTo(n[0], n[1]);
          to.stroke();
        }
      }
    };
    drawRoads(g, (d, wide) => {
      const away = 1 - 0.86 * smooth((d - 60) / 420);
      const much =
        (wide > 5 ? 1 : wide > 3 ? 0.62 : 0.45) *
        away *
        mix(0.8, 0.9, gray) *
        (1 - 0.7 * clamp(sun) * smooth((front * 1.5 + 12 - d) / 44));
      return ink(blend(NIGHT, [92, 100, 112], clamp(much)));
    });

    if (sun > 0) {
      // The gold: first all of it, then what stands in its way is taken out.
      lit.globalCompositeOperation = 'source-over';
      lit.globalAlpha = 1;
      lit.fillStyle = '#000';
      lit.fillRect(0, 0, W, H);
      pool(lit, at, 430, [
        [0, ink([228, 132, 44], 0.95)],
        [0.12, ink([190, 98, 32], 0.8)],
        [0.3, ink([128, 58, 22], 0.6)],
        [0.55, ink([66, 28, 14], 0.5)],
        [1, ink([22, 10, 8], 0)],
      ]);
      // It has come this far.
      const [cx, cy] = cast(0, 0);
      const r = Math.max(1, front * unit);
      lit.save();
      lit.globalCompositeOperation = 'multiply';
      lit.translate(cx, cy);
      lit.scale(1, 0.55);
      const edge = lit.createRadialGradient(0, 0, r * 0.55, 0, 0, r);
      edge.addColorStop(0, '#fff');
      edge.addColorStop(1, '#000');
      lit.fillStyle = edge;
      lit.fillRect(-cx - 10, (-cy - 10) / 0.55, W + 20, (H + 20) / 0.55);
      lit.restore();
      const ahead = front * 1.5 + 12;
      drawRoads(
        lit,
        (d, wide) => {
          if (d > ahead + 16) return null;
          const here = smooth((ahead - d) / 44);
          const away = 1 - 0.8 * smooth((d - 90) / 330);
          // Where it has just come it is brightest.
          const fresh = hot * Math.exp(-Math.max(0, ahead - d) / 38);
          const much = (wide > 5 ? 1 : wide > 3 ? 0.62 : 0.4) * away;
          const tone = blend(SUNLIT, [255, 214, 130], fresh);
          return ink([tone[0] * much, tone[1] * much, tone[2] * much], here);
        },
        ahead - 44,
      );

      // It is strongest near the sun.
      lit.globalCompositeOperation = 'multiply';
      pool(lit, at, 420, [
        [0, '#fff'],
        [0.22, '#fff'],
        [0.5, ink([200, 176, 160])],
        [1, ink([120, 84, 66])],
      ]);
      lit.globalCompositeOperation = 'source-over';

      // What is in the shade.
      mask.globalCompositeOperation = 'source-over';
      mask.fillStyle = '#fff';
      mask.fillRect(0, 0, W / 2, H / 2);
      mask.fillStyle = '#000';
      mask.save();
      mask.scale(0.5, 0.5);
      /** Where the shadow of a point `up` meters high lies. */
      const thrown = ([e, s]: V2, up: number): V2 => {
        // The sun is far: its shadows open only a little.
        const [fe, fs] = [at[0] * 1.9, at[1] * 1.9];
        const [de, ds] = [e - fe, s - fs];
        const far = Math.hypot(de, ds) || 1;
        return [e + (de / far) * up * long, s + (ds / far) * up * long];
      };
      const dark = (ring: Ring): void => {
        const face = polygon(cast, ring);
        if (face === null) return;
        shape(mask, face);
        mask.fill();
      };
      for (const { rings, high } of HOUSES) {
        const ring = rings[0] ?? [];
        dark(ring);
        dark(ring.map((p) => thrown(p, high)));
        ring.forEach((a, i) => {
          const b = ring[(i + 1) % ring.length] ?? a;
          dark([a, b, thrown(b, high), thrown(a, high)]);
        });
      }
      for (const { at: [e, s], high } of TREES) {
        const tip = thrown([e, s], high * 0.9);
        const [de, ds] = [tip[0] - e, tip[1] - s];
        const far = Math.hypot(de, ds) || 1;
        const [ne, ns] = [(-ds / far) * high * 0.16, (de / far) * high * 0.16];
        dark([[e + ne, s + ns], tip, [e - ne, s - ns]]);
      } // prettier-ignore
      mask.restore();
      soft.globalCompositeOperation = 'source-over';
      soft.filter = 'blur(1.6px)';
      soft.drawImage(mask.canvas, 0, 0);
      soft.filter = 'none';
      lit.globalCompositeOperation = 'multiply';
      lit.globalAlpha = 0.93;
      lit.drawImage(soft.canvas, 0, 0, W, H);
      lit.globalAlpha = 1;
      lit.globalCompositeOperation = 'source-over';

      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = there * clamp(sun);
      g.drawImage(lit.canvas, 0, 0);
    }
    g.restore();
  };

  const standing = (frame: Frame, light: Light, from: number, to: number): void => {
    const { g } = frame;
    const { inRoom, cast } = lay(frame, heart, meter);
    const { sun, at, front, gray, closed, own = 0, windows = 0, there } = light;
    if (there <= 0) return;
    const things: { y: number; draw: () => void }[] = [];
    /** What is near the school, or near the sun, has its light first. */
    const litHere = ([e, s]: V2): number => {
      const d = Math.min(Math.hypot(e, s), Math.hypot(e - at[0], s - at[1]) * 0.8);
      return clamp(sun) * smooth((front * 1.2 + 10 - d) / 40);
    };
    for (const { rings, high, mid, ours } of HOUSES) {
      const [, y] = inRoom(mid[0], mid[1]);
      if (y < from || y >= to) continue;
      const base = polygon(cast, rings[0] ?? []);
      const roof = polygon(cast, rings[0] ?? [], high);
      if (base === null || roof === null) continue;
      const d = Math.hypot(mid[0], mid[1]);
      const away = 1 - 0.8 * smooth((d - 110) / 300);
      const gold = litHere(mid);
      things.push({
        y,
        draw: () => {
          const walls = rings.flatMap((ring) =>
            ring.map((a, i) => {
              const b = ring[(i + 1) % ring.length] ?? a;
              const m: V2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
              return { a, b, m, deep: cast(m[0], m[1])[2] };
            }),
          );
          walls.sort((p, q) => q.deep - p.deep);
          const facing = ({ a, b, m }: (typeof walls)[number]): number => {
            const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            // Rings of the map run so that out is to this side.
            const [ne, ns] = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
            const [se, ss] = [at[0] - m[0], at[1] - m[1]];
            return (ne * se + ns * ss) / (Math.hypot(se, ss) || 1);
          };
          for (const wall of walls) {
            const { a, b } = wall;
            const [ax, ay] = cast(a[0], a[1]);
            const [bx, by] = cast(b[0], b[1]);
            const [cx, cy] = cast(b[0], b[1], high);
            const [ex, ey] = cast(a[0], a[1], high);
            const face = facing(wall);
            const cross = 0.72 + 0.28 * Math.abs(Math.cos(Math.atan2(by - ay, bx - ax)));
            let [top, low]: [RGB, RGB] = [
              blend(NIGHT, [74, 84, 98], (0.42 + (ours ? 0.4 : 0.05) * gray) * cross * away),
              blend(NIGHT, [44, 50, 60], (0.36 + (ours ? 0.3 : 0) * gray) * cross * away),
            ];
            if (gold > 0) {
              const warm = Math.max(0, face);
              // The side away from it is dark, with the light of the ground on its foot.
              top = blend(top, blend([30, 17, 14], [255, 176, 84], warm), gold * away);
              low = blend(low, blend([62, 30, 16], [214, 112, 40], warm), gold * away);
            }
            if (ours && own > 0) {
              top = blend(top, [206 * cross, 104 * cross, 58 * cross], own);
              low = blend(low, [255 * cross, 206 * cross, 134 * cross], own);
            }
            if (ours && closed > 0) {
              top = blend(top, [40 * cross, 112 * cross, 156 * cross], closed);
              low = blend(low, [118 * cross, 204 * cross, 250 * cross], closed);
            }
            const down = g.createLinearGradient((ax + bx) / 2, (ay + by) / 2, (cx + ex) / 2, (cy + ey) / 2);
            down.addColorStop(0, ink(low));
            down.addColorStop(1, ink(top));
            g.fillStyle = down;
            shape(g, [[ax, ay], [bx, by], [cx, cy], [ex, ey]]);
            g.fill();
            g.strokeStyle = down;
            g.lineWidth = 1;
            g.stroke();
          } // prettier-ignore
          if (ours) openings(light);
          else if (windows > 0 && d < 330) {
            // A few warm panes on each wall we see.
            walls.forEach(({ a, b }, k) => {
              const [ax, , da] = cast(a[0], a[1]);
              const [bx, , db] = cast(b[0], b[1]);
              const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
              const [ne, ns] = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
              const [, , out] = cast((a[0] + b[0]) / 2 + ne, (a[1] + b[1]) / 2 + ns);
              if (length < 5 || out > (da + db) / 2 || Math.abs(bx - ax) < 14) return;
              const many = Math.min(6, Math.max(1, Math.floor(length / 5)));
              for (let i = 0; i < many; i++) {
                const dice = chance(Math.round(mid[0] * 7 + mid[1] * 3) + k * 11 + i, 21);
                if (dice > 0.42) continue;
                const [u, half] = [(i + 0.5) / many, Math.min(1.1 / length, 0.3)];
                const at_ = (v: number, up: number): V2 => {
                  const [x, y] = cast(mix(a[0], b[0], v), mix(a[1], b[1], v), up);
                  return [x, y];
                };
                const low = Math.max(1.4, high * 0.3);
                shape(g, [at_(u - half, low), at_(u + half, low), at_(u + half, low + 2.4), at_(u - half, low + 2.4)]);
                g.fillStyle = ink(dice > 0.2 ? [255, 214, 140] : [255, 236, 196], 0.95 * windows * away);
                g.fill();
              }
            }); // prettier-ignore
          }
          // The roof, and its edge: bright where it meets the sun.
          g.beginPath();
          for (const ring of rings) {
            const face = polygon(cast, ring, high);
            if (face !== null) trace(g, face);
          }
          const plain = blend(NIGHT, [50, 60, 74], (0.5 + (ours ? 0.35 : 0.06) * gray) * away);
          const flat = ours ? blend(plain, [118, 70, 44], own * away) : plain;
          const tops = blend(flat, ours ? [206, 112, 40] : [150, 78, 32], gold * away * 0.9);
          if (gold > 0) {
            // The light lies on it from the sun's side.
            const [sx, sy] = cast(
              mid[0] + (at[0] - mid[0]) * 0.22,
              mid[1] + (at[1] - mid[1]) * 0.22,
              high,
            );
            const [mx, my] = cast(mid[0], mid[1], high);
            const over = g.createLinearGradient(sx, sy, 2 * mx - sx, 2 * my - sy);
            over.addColorStop(0, ink(blend(tops, [255, 190, 98], gold * away * 0.75)));
            over.addColorStop(1, ink(blend(tops, [92, 42, 22], gold * away * 0.6)));
            g.fillStyle = over;
          } else g.fillStyle = ink(tops);
          g.fill('evenodd');
          g.lineCap = 'round';
          for (const wall of walls) {
            const { a, b } = wall;
            const [ax, ay] = cast(a[0], a[1], high);
            const [bx, by] = cast(b[0], b[1], high);
            const warm = clamp(0.3 + 0.9 * facing(wall));
            let tone = blend(flat, [142, 168, 192], (ours ? 0.6 + 0.4 * gray : 0.45) * away);
            tone = blend(tone, blend([190, 98, 44], [255, 226, 158], warm), gold * away);
            if (ours) tone = blend(tone, [255, 238, 200], own);
            if (ours) tone = blend(tone, [190, 234, 255], closed * mix(1, 0.35, gold * warm));
            g.strokeStyle = ink(tone);
            g.lineWidth = (ours ? 3 : 2) * mix(1, 0.7 + 0.8 * warm, gold);
            g.beginPath();
            g.moveTo(ax, ay);
            g.lineTo(bx, by);
            g.stroke();
          }
        },
      });
    }
    /** The school's windows and its door: on the side towards the street, and to the south. */
    const openings = (l: Light): void => {
      const line = blend(blend([120, 134, 150], [255, 214, 140], clamp(l.sun)), [206, 240, 255], l.closed);
      const pane = blend(blend([34, 42, 54], [255, 170, 80], clamp(l.sun) * 0.5), [150, 220, 255], l.closed * 0.6);
      const face = (a: V2, b: V2, low: number, top: number): V2[] | null => {
        const [p, q, r, s] = [cast(a[0], a[1], low), cast(b[0], b[1], low), cast(b[0], b[1], top), cast(a[0], a[1], top)];
        return [[p[0], p[1]], [q[0], q[1]], [r[0], r[1]], [s[0], s[1]]];
      };
      const ring = HOUSES.find(({ ours }) => ours)?.rings[0] ?? [];
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length] ?? a;
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length < 14) return;
        const [ax, ay] = cast(a[0], a[1]);
        const [bx, by] = cast(b[0], b[1]);
        const [, , deepA] = cast((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        const [ne, ns] = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
        const [, , deepB] = cast((a[0] + b[0]) / 2 + ne, (a[1] + b[1]) / 2 + ns);
        if (deepB > deepA) return;
        const many = Math.floor(length / 4.6);
        const west = Math.abs(ne) > 0.9 && ne < 0;
        for (let k = 0; k < many; k++) {
          const u = (k + 0.5) / many;
          const isDoor = west && Math.abs(u - DOOR.along) < 0.5 / many + 0.001;
          if (isDoor) continue;
          const half = 1.45 / length;
          const at_ = (v: number): V2 => [mix(a[0], b[0], v), mix(a[1], b[1], v)];
          const hole = face(at_(u - half), at_(u + half), 4.2, 8);
          if (hole === null) continue;
          shape(g, hole);
          g.fillStyle = ink(pane, 0.75);
          g.fill();
          g.strokeStyle = ink(line, 0.8);
          g.lineWidth = Math.max(1, Math.hypot(bx - ax, by - ay) / 260);
          g.stroke();
        }
      });
      const [d0, d1] = DOOR.sill;
      const hole = face(d0, d1, 0, 7.6);
      if (hole !== null) {
        shape(g, hole);
        g.fillStyle = ink(blend([18, 20, 26], [255, 226, 164], l.door));
        g.fill();
        g.strokeStyle = ink(blend(line, [255, 244, 214], l.door));
        g.lineWidth = 3;
        g.stroke();
      }
    }; // prettier-ignore
    for (const { at: [e, s], high, seed } of TREES) {
      const [, y] = inRoom(e, s);
      if (y < from || y >= to) continue;
      const foot = cast(e, s);
      if (foot[2] < 200 || foot[0] < -120 || foot[0] > W + 120 || foot[1] < 0) continue;
      if (foot[1] > H + 200) continue;
      const d = Math.hypot(e, s);
      const gold = litHere([e, s]);
      const away = 1 - 0.75 * smooth((d - 130) / 230);
      things.push({ y, draw: () => { fir(g, cast, [e, s], high, seed, gold * away, gray * away, frame.t); } });
    } // prettier-ignore
    things.sort((a, b) => a.y - b.y);
    g.save();
    g.globalAlpha = there;
    g.lineJoin = 'round';
    for (const { draw } of things) draw();
    g.restore();
  };

  return { ground, standing };
}

/** The school's door: on its wall to the street in the west. */
export const DOOR = {
  /** Where along that wall, as the map's line runs. */
  along: 0.5,
  sill: [
    [-18.85, 11.5],
    [-18.85, 5.5],
  ] as const,
};

/** A fir: a dark spire of a few boughs, with the light on its edge. */
function fir(
  g: G,
  cast: (e: number, s: number, up?: number) => readonly [number, number, number],
  [e, s]: V2,
  high: number,
  seed: number,
  gold: number,
  gray: number,
  t: number,
): void {
  const [bx, by] = cast(e, s);
  const [tx, ty] = cast(e, s, high);
  const tall = Math.hypot(tx - bx, ty - by);
  if (tall < 6) return;
  const sway = Math.sin(t * 1.1 + seed) * tall * 0.006;
  const boughs = 5;
  const wide = tall * between(seed, 4, 0.2, 0.27);
  const side = (dir: number): V2[] => {
    const points: V2[] = [];
    for (let k = 0; k <= boughs; k++) {
      const u = k / boughs;
      const reach = wide * (0.16 + 0.84 * u) * (0.9 + 0.2 * chance(seed * 7 + k, dir > 0 ? 5 : 6));
      const y = mix(ty, by - tall * 0.08, u ** 0.92);
      if (k > 0) points.push([mix(tx, bx, u) + dir * reach + sway * (1 - u), y]);
      if (k < boughs && k > 0)
        points.push([mix(tx, bx, u) + dir * reach * 0.5 + sway * (1 - u), y - tall * 0.012]);
    }
    return points;
  };
  const [left, right] = [side(-1), side(1)];
  const tip: V2 = [tx + sway, ty];
  shape(g, [tip, ...right, ...[...left].reverse()]);
  g.fillStyle = ink(blend(blend([5, 9, 10], [16, 24, 28], gray), [26, 15, 8], gold));
  g.fill();
  const tone = blend(blend([34, 46, 50], [92, 112, 122], gray), [255, 170, 74], gold);
  g.fillStyle = ink(tone, 0.55 + 0.45 * gold);
  const w = Math.max(1.3, tall * 0.02);
  pen(g, [tip, ...right], w, { ends: 0.06, even: true });
  pen(g, [tip, ...left], w * 0.8, { ends: 0.06, even: true });
}

/** The street the school stands on, where its name can lie: from its near end to its far one. */
export const STREET = {
  name: 'East Sunset Drive',
  from: [-66, -19.5],
  to: [98, -113.5],
} as const;
