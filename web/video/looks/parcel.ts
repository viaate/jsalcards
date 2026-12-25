/**
 * The box of cookies, its ribbon, and the note that lies in it, in the light everything else here is
 * drawn in. The box stands on a `Put` (sweets.ts): its zero is the middle of its foot.
 */
import { rgb } from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import { draft, gleam, shape } from './light.ts';
import { clamp, smooth } from './look.ts';
import { drawCookie, onPut } from './sweets.ts';
import type { Cookie, Put } from './sweets.ts';

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const LINE: Ink = [255, 226, 186];
const RIBBON = { line: 'rgb(255 176 146)', fill: 'rgb(214 74 52)', dark: 'rgb(148 44 34)' };

export interface Parcel {
  /** Half its width and depth, and its height, in meters. */
  readonly half: readonly [wide: number, deep: number];
  readonly high: number;
  /** How far the lid is up: 0 shut, 1 straight up and a little back. */
  readonly open?: number;
  /** How far the bow is tied: 0 only a ribbon, 1 a bow. None when left out. */
  readonly bow?: number;
  /** A cookie on its front says what is in it. */
  readonly mark?: boolean;
  /** What lies in it, in its own meters from the middle of its floor. */
  readonly holds?: readonly Cookie[];
  /** Drawn in it, behind its front wall: crumbs, or the foot of a letter. */
  readonly inside?: (g: Pen, put: Put) => void;
}

/** A box of white card. The lid turns on its far edge. */
export function drawParcel(g: Pen, put: Put, parcel: Parcel): void {
  const { half: [w, d], high, open = 0, bow, mark = false, holds = [], inside } = parcel; // prettier-ignore
  const px = Math.abs(put(1, d, 0)[0] - put(0, d, 0)[0]);
  const fat = Math.max(1.8, Math.min(6, px * w * 0.02));
  const face = (points: readonly V3[], from: string, to: string, line = 1): void => {
    const flat = points.map((p) => put(...p));
    const [xs, ys] = [flat.map(([x]) => x), flat.map(([, y]) => y)];
    const lit = g.createLinearGradient(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)); // prettier-ignore
    lit.addColorStop(0, from);
    lit.addColorStop(1, to);
    shape(g, flat, lit);
    if (line <= 0) return;
    g.strokeStyle = rgb(LINE, line);
    draft(g, flat, fat, { closed: true });
  };
  const wall = (points: readonly V3[], from: string, to: string): void => {
    // Only the sides that look at us.
    const [a, b, c] = points.map((p) => put(...p));
    if (a === undefined || b === undefined || c === undefined) return;
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) >= 0) return;
    face(points, from, to);
  };
  const shut = open <= 0.004;
  if (!shut) {
    face([[-w, -d, 0], [w, -d, 0], [w, -d, high], [-w, -d, high]], 'rgb(166 134 104)', 'rgb(112 84 62)', 0.6); // prettier-ignore
    face([[-w, -d, 0], [-w, d, 0], [-w, d, high], [-w, -d, high]], 'rgb(134 104 78)', 'rgb(88 64 46)', 0.6); // prettier-ignore
    face([[w, -d, 0], [w, d, 0], [w, d, high], [w, -d, high]], 'rgb(134 104 78)', 'rgb(88 64 46)', 0.6); // prettier-ignore
    face(
      [
        [-w, -d, 0],
        [w, -d, 0],
        [w, d, 0],
        [-w, d, 0],
      ],
      'rgb(120 88 62)',
      'rgb(150 112 80)',
      0.4,
    );
    gleam(g, put(0, 0, high * 0.4), px * w * 1.2, [255, 214, 150], 0.3);
    inside?.(g, put);
    [...holds]
      .sort((a, b) => a.at[1] - b.at[1])
      .forEach((one) => {
        drawCookie(g, put, one);
      });
  }
  // Outside: the front, and whichever end is seen.
  wall([[w, d, 0], [w, -d, 0], [w, -d, high], [w, d, high]], 'rgb(178 160 140)', 'rgb(112 96 82)'); // prettier-ignore
  wall([[-w, -d, 0], [-w, d, 0], [-w, d, high], [-w, -d, high]], 'rgb(178 160 140)', 'rgb(112 96 82)'); // prettier-ignore
  face([[-w, d, 0], [w, d, 0], [w, d, high], [-w, d, high]], 'rgb(236 220 196)', 'rgb(168 148 126)'); // prettier-ignore
  const band = w * 0.13;
  const strip = (points: readonly V3[], color: string): void => {
    shape(g, points.map((p) => put(...p)), color); // prettier-ignore
  };
  strip(
    [
      [-band, d, 0],
      [band, d, 0],
      [band, d, high],
      [-band, d, high],
    ],
    RIBBON.fill,
  );
  if (mark) {
    drawCookie(g, put, {
      at: [0, d + 0.01, high * 0.46],
      r: high * 0.34,
      lean: Math.PI / 2,
      seed: 12,
      bites: [{ at: 0.6, size: 0.42 }],
    });
  }
  // The lid, on its hinge: a flat piece with a short edge all round.
  const a = open * 1.95;
  const lid = (right: number, out: number, lift: number): V3 => {
    const far = out * 2 * d;
    return [
      right,
      -d + far * Math.cos(a) - lift * Math.sin(a),
      high + far * Math.sin(a) + lift * Math.cos(a),
    ];
  };
  const rim = high * 0.17;
  const wider = w * 1.03;
  const under = [lid(-wider, 0, 0), lid(wider, 0, 0), lid(wider, 1.02, 0), lid(-wider, 1.02, 0)];
  const over = [lid(-wider, 0, rim), lid(wider, 0, rim), lid(wider, 1.02, rim), lid(-wider, 1.02, rim)]; // prettier-ignore
  const [u0, u1, u2, u3] = under as [V3, V3, V3, V3];
  const [o0, o1, o2, o3] = over as [V3, V3, V3, V3];
  const seesTop = ((): boolean => {
    const [p, q, r] = [put(...o0), put(...o1), put(...o2)];
    return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) > 0;
  })();
  if (seesTop) {
    face([u3, u2, o2, o3], 'rgb(240 224 200)', 'rgb(176 156 134)');
    face([o0, o1, o2, o3], 'rgb(240 226 202)', 'rgb(190 170 146)');
    strip([lid(-band, 0, rim), lid(band, 0, rim), lid(band, 1.02, rim), lid(-band, 1.02, rim)], RIBBON.fill); // prettier-ignore
    strip([lid(-band, 1.02, 0), lid(band, 1.02, 0), lid(band, 1.02, rim), lid(-band, 1.02, rim)], RIBBON.dark); // prettier-ignore
  } else {
    face([o3, o2, u2, u3], 'rgb(240 226 202)', 'rgb(190 170 146)');
    face([u0, u1, u2, u3], 'rgb(206 178 146)', 'rgb(134 106 82)');
  }
  if (bow === undefined || bow <= 0 || !seesTop) return;
  drawBow(g, onPut(put, lid(0, 0.52, rim)), w * 0.62, bow, fat);
}

/** Two loops and two ends on the lid: `tied` 0 to 1, a little over while it is pulled tight. */
function drawBow(g: Pen, put: Put, size: number, tied: number, fat: number): void {
  const k = Math.max(0, tied);
  for (const side of [-1, 1]) {
    const at = (r: number, d: number, u: number): V2 => put(side * r * size * k, d * size, u * size * k); // prettier-ignore
    const end = [at(0.05, 0, 0.04), at(0.5, 0.42, 0.02), at(0.92, 0.72, -0.02), at(0.74, 0.9, -0.02), at(0.36, 0.56, 0.02)]; // prettier-ignore
    shape(g, end, RIBBON.dark);
    g.strokeStyle = RIBBON.line;
    draft(g, end, fat * 0.7, { closed: true });
    const loop = Array.from({ length: 25 }, (_, i): V2 => {
      const a = (i / 24) * Math.PI * 2;
      return at(0.52 - 0.52 * Math.cos(a), 0.05, 0.3 + 0.34 * Math.sin(a) * Math.sin(a / 2) - 0.26 * (0.5 + 0.5 * Math.cos(a))); // prettier-ignore
    });
    shape(g, loop, RIBBON.fill);
    draft(g, loop, fat * 0.9, { closed: true });
    const hole = Array.from({ length: 17 }, (_, i): V2 => {
      const a = (i / 16) * Math.PI * 2;
      return at(0.62 + 0.24 * Math.cos(a), 0.05, 0.32 + 0.13 * Math.sin(a));
    });
    shape(g, hole, RIBBON.dark);
  }
  const [x, y] = put(0, 0.06 * size, 0.1 * size * k);
  const [ex] = put(0.17 * size, 0.06 * size, 0);
  g.beginPath();
  g.arc(x, y, Math.max(1, Math.abs(ex - x)) * Math.min(1, k * 1.4), 0, 7);
  g.fillStyle = RIBBON.fill;
  g.fill();
  g.strokeStyle = RIBBON.line;
  g.lineWidth = fat * 0.9;
  g.stroke();
}

/** The note's own words, in its two halves. */
export const NOTE = [
  ['a thank-you', 'for today'],
  ['or a bribe', 'for tomorrow'],
] as const;

/**
 * The note, `wide` picture pixels wide, its upper edge in the middle at `at`. Its lower half hangs
 * folded behind the upper one until `falls` is 1; `ring` draws a line around the word "bribe".
 */
export function drawNote(
  g: Pen,
  [x, y]: V2,
  wide: number,
  { falls, ring, tilt = 0 }: { falls: number; ring: number; tilt?: number },
): void {
  const k = wide / 800;
  const half = 300;
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.scale(k, k);
  g.lineJoin = 'round';
  const sheet = (row: 0 | 1): void => {
    const paper = g.createLinearGradient(0, 0, 0, half);
    paper.addColorStop(0, row === 0 ? 'rgb(246 236 216)' : 'rgb(206 190 168)');
    paper.addColorStop(row === 0 ? 1 : 0.16, 'rgb(238 224 200)');
    g.fillStyle = paper;
    g.fillRect(-400, 0, 800, half);
    g.strokeStyle = 'rgb(255 255 250)';
    g.lineWidth = 5;
    g.strokeRect(-400, 0, 800, half);
    // The lines of a page from a school's notebook.
    g.strokeStyle = 'rgb(190 160 130 / 0.55)';
    g.lineWidth = 3;
    for (const line of [138, 256]) {
      g.beginPath();
      g.moveTo(-372, line);
      g.lineTo(372, line);
      g.stroke();
    }
    g.fillStyle = 'rgb(58 34 26)';
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = "700 95px 'Geist Variable'";
    g.letterSpacing = '-3px';
    NOTE[row].forEach((text, i) => {
      g.save();
      g.translate(-352, 124 + i * 116);
      g.rotate(-0.012);
      g.transform(1, 0, -0.1, 1, 0, 0);
      g.fillText(text, 0, 0);
      g.restore();
    });
    g.letterSpacing = '0px';
  };
  // The half below comes down on the fold.
  if (falls > 0.01) {
    g.save();
    g.translate(0, half);
    g.scale(1, falls);
    sheet(1);
    const shade = 0.5 * (1 - clamp(falls));
    if (shade > 0) {
      g.fillStyle = `rgb(40 24 16 / ${shade.toFixed(3)})`;
      g.fillRect(-400, 0, 800, half);
    }
    if (ring > 0) {
      // Once around "bribe", as with a red pencil, and a little farther than once.
      const all = 46;
      const line = Array.from({ length: all + 1 }, (_, i): V2 => {
        const f = i / all;
        const a = -2.2 + f * Math.PI * 2.16;
        return [-46 + Math.cos(a) * (132 + 12 * f), 86 + Math.sin(a) * (56 + 8 * f)];
      });
      g.strokeStyle = 'rgb(222 70 46)';
      draft(g, line, 10, { to: smooth(ring) });
    }
    g.restore();
  }
  sheet(0);
  g.restore();
}

/** Where the note's halves end on the right, in its own 800 by 600: there a cookie has its place. */
export const NOTE_SPOTS = [
  [280, 158],
  [280, 384],
] as const satisfies readonly V2[];
export const along = (a: V2, b: V2, t: number): V2 => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
