/** The lines everything that is drawn in light is made of: a pen's stroke, a smooth line, a joined shape. */

export type V2 = readonly [number, number];
type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A smooth line through `points`: closed, or from the first to the last. */
export function through(points: readonly V2[], closed: boolean, steps = 6): V2[] {
  const n = points.length;
  const at = (i: number): V2 =>
    (closed ? points[(i + n) % n] : points[Math.min(n - 1, Math.max(0, i))]) ?? [0, 0];
  const out: V2[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < steps; k++) {
      const f = k / steps;
      const one = (j: 0 | 1): number =>
        b[j] +
        0.5 *
          f *
          (c[j] -
            a[j] +
            f * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + f * (3 * (b[j] - c[j]) + d[j] - a[j])));
      out.push([one(0), one(1)]);
    }
  }
  if (!closed) out.push(at(n - 1));
  return out;
}

/**
 * Lays a line as a pen of light would: thick where it runs one way, fine where it runs across,
 * and thin at its ends. `from` and `to` are the part of it that is drawn.
 */
export function pen(
  g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  points: readonly V2[],
  width: number,
  { from = 0, to = 1, ends = 0.16, even = false } = {},
): void {
  if (to <= from || points.length < 2) return;
  const far = [0];
  points.forEach(([x, y], i) => {
    const last = points[i - 1];
    if (last !== undefined) far.push((far.at(-1) ?? 0) + Math.hypot(x - last[0], y - last[1]));
  });
  const all = far.at(-1) ?? 0;
  if (all < 0.5) return;
  const [a, b] = [from * all, to * all];
  const left: V2[] = [];
  const right: V2[] = [];
  const fade = Math.min(all * ends, width * 9);
  const put = (x: number, y: number, dx: number, dy: number, s: number): void => {
    const long = Math.hypot(dx, dy) || 1;
    // The pen is held at a slant.
    const slant = even ? 1 : 0.7 + 0.42 * Math.abs((dx * 0.86 + dy * 0.5) / long);
    const end = fade > 0 ? Math.min(1, 0.24 + (0.76 * Math.min(s - a, b - s)) / fade) : 1;
    const w = (width * slant * Math.max(0.2, end)) / 2;
    left.push([x - (dy / long) * w, y + (dx / long) * w]);
    right.push([x + (dy / long) * w, y - (dx / long) * w]);
  };
  for (let i = 0; i < points.length; i++) {
    const s = far[i] ?? 0;
    const [x, y] = points[i] ?? [0, 0];
    const [px, py] = points[Math.max(0, i - 1)] ?? [x, y];
    const [nx, ny] = points[Math.min(points.length - 1, i + 1)] ?? [x, y];
    const next = far[i + 1] ?? s;
    if (s >= a && s <= b) put(x, y, nx - px, ny - py, s);
    for (const cut of [a, b]) {
      if (cut > s && cut < next) {
        const f = (cut - s) / (next - s);
        put(mix(x, nx, f), mix(y, ny, f), nx - x, ny - y, cut);
      }
    }
  }
  const tip = left[0];
  if (tip === undefined) return;
  g.beginPath();
  g.moveTo(tip[0], tip[1]);
  for (const [x, y] of left) g.lineTo(x, y);
  for (const [x, y] of right.reverse()) g.lineTo(x, y);
  g.closePath();
  g.fill();
}

/** The line around `points`: a rubber band. */
export function band(points: readonly V2[]): V2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (all: readonly V2[]): V2[] => {
    const out: V2[] = [];
    for (const p of all) {
      for (;;) {
        const [a, b] = [out.at(-2), out.at(-1)];
        if (a === undefined || b === undefined) break;
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/**
 * Things grown together, each the band around its points: dark inside, with one line around all of
 * them. `line`, `dark` and `tint` are what a canvas may be filled with.
 */
export function joined(
  g: G,
  parts: readonly (readonly V2[])[],
  {
    line,
    width,
    dark,
    tint,
  }: {
    line: string | CanvasGradient;
    width: number;
    dark: string;
    tint?: string | CanvasGradient;
  },
): void {
  g.beginPath();
  for (const part of parts) {
    band(part).forEach(([x, y], k) => {
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
  }
  g.lineJoin = 'round';
  g.strokeStyle = line;
  g.lineWidth = width;
  g.stroke();
  g.fillStyle = dark;
  g.fill();
  if (tint === undefined) return;
  g.fillStyle = tint;
  g.fill();
}
