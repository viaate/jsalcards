/**
 * An earthquake recorder with nothing to record: the paper rolls, and its needle draws a line. Once it
 * writes a word by hand, crosses its t, and goes on straight (town-quake.ts).
 */
import type { Pen, V2 } from './blob.ts';
import { LAMP, draft, gleam, shape } from './light.ts';
import { clamp } from './look.ts';

const W = 1080;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const EDGE = 'rgb(255 224 172)';

/** "absent" in one hand, from the line and back to it: to the right and up, a small letter is 1 high. */
const HAND: readonly V2[] = [
  // a
  [0, 0], [0.3, 0.12], [0.62, 0.62], [0.92, 0.93], [0.72, 1.02], [0.42, 0.9], [0.24, 0.5], [0.36, 0.08], [0.62, 0.04], [0.88, 0.4], [0.98, 0.92], [0.97, 0.4], [1.1, 0.05], [1.35, 0.12],
  // b
  [1.62, 0.75], [1.86, 1.6], [1.82, 2.08], [1.66, 1.95], [1.56, 1.2], [1.58, 0.3], [1.8, 0], [2.1, 0.14], [2.22, 0.55], [2.08, 0.86], [2.2, 0.74], [2.5, 0.8],
  // s
  [2.82, 1.12], [2.9, 0.86], [3.08, 0.42], [2.98, 0.06], [2.7, 0.02], [2.62, 0.12], [2.9, 0], [3.3, 0.12],
  // e
  [3.62, 0.5], [3.78, 0.86], [3.6, 1], [3.42, 0.78], [3.4, 0.36], [3.6, 0.02], [3.92, 0.08], [4.14, 0.42],
  // n
  [4.3, 0.9], [4.38, 0.86], [4.4, 0.4], [4.41, 0.02], [4.46, 0.42], [4.68, 0.92], [4.9, 0.92], [4.98, 0.5], [5.02, 0.1], [5.2, 0.02], [5.44, 0.3],
  // t
  [5.7, 1.05], [5.82, 1.78], [5.84, 1.78], [5.8, 1], [5.8, 0.3], [5.98, 0], [6.3, 0],
]; // prettier-ignore
/** The bar of the t: the needle lifts for it, and comes back to where it was. */
const BAR: readonly V2[] = [[5.44, 1.24], [5.8, 1.3], [6.2, 1.27]]; // prettier-ignore

/** A smooth line through `points`, ten pieces between two of them. */
function smoothed(points: readonly V2[]): V2[] {
  const at = (i: number): V2 => points[Math.max(0, Math.min(points.length - 1, i))] ?? [0, 0];
  const out: V2[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 10; k++) {
      const f = k / 10;
      const one = (j: 0 | 1): number =>
        b[j] + 0.5 * f * (c[j] - a[j] + f * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + f * (3 * (b[j] - c[j]) + d[j] - a[j]))); // prettier-ignore
      out.push([one(0), one(1)]);
    }
  }
  return [...out, at(points.length - 1)];
}
const WORD = smoothed(HAND);
const CROSS = smoothed(BAR);
/** How far along its line each point of a stroke is, 0 to 1. */
const farOf = (line: readonly V2[]): number[] => {
  const far = [0];
  line.forEach(([x, y], i) => {
    const last = line[i - 1];
    if (last !== undefined) far.push((far.at(-1) ?? 0) + Math.hypot(x - last[0], y - last[1]));
  });
  return far.map((one) => one / (far.at(-1) ?? 1));
};
const FAR = { word: farOf(WORD), cross: farOf(CROSS) } as const;
/** Where the word begins and ends on the line. */
export const WORD_LONG = 6.3;

/** The point of a stroke that is `f` of it along, and all before it. */
function upTo(line: readonly V2[], far: readonly number[], f: number): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < line.length; i++) {
    const [here, next] = [far[i] ?? 0, far[i + 1] ?? 1];
    const at = line[i] ?? [0, 0];
    out.push(at);
    if (here >= f) break;
    if (next > f) {
      const to = line[i + 1] ?? at;
      const share = (f - here) / (next - here || 1);
      out.push([mix(at[0], to[0], share), mix(at[1], to[1], share)]);
      break;
    }
  }
  return out;
}

/** How far it is with its word at `t`: the word itself, the lift, the bar of the t, and back. */
export function writes(
  t: number,
  from: number,
  to: number,
): { word: number; cross: number; air: number } {
  const f = clamp((t - from) / (to - from));
  const [done, over, back] = [0.8, 0.86, 0.95];
  return {
    // It starts and ends with the line's own calm.
    word: clamp(f / done),
    cross: clamp((f - over) / (back - over)),
    air: f <= done || f >= 1 ? 0 : f < over ? (f - done) / (over - done) : f < back ? 1 : (1 - f) / (1 - back), // prettier-ignore
  };
}

/** The recorder at `t`, close: the word is written from `from` to `to`; `since` is the shot's own time. */
export function drawRecorder(
  g: Pen,
  { t, since, from, to }: { t: number; since: number; from: number; to: number },
): void {
  const [top, low, base] = [812, 1410, 1206];
  /** The paper's pace, in pixels a second, and a small letter's height. */
  const [pace, size] = [210, 108];
  const { word, cross, air } = writes(t, from, to);
  // Where the word begins, on the picture: it goes with the paper.
  const START = 384;
  const begins = START - pace * (t - from);
  const on = ([x, y]: V2): V2 => [begins + x * size, base - y * size];
  g.save();
  g.lineJoin = 'round';
  // The machine behind the paper: a dark case with a lamp, a dial and a name plate that says nothing.
  g.beginPath();
  g.roundRect(-60, 640, W + 120, 260, 30);
  const metal = g.createLinearGradient(0, 640, 0, 900);
  metal.addColorStop(0, 'rgb(96 70 50)');
  metal.addColorStop(1, 'rgb(38 27 21)');
  g.fillStyle = metal;
  g.fill();
  g.strokeStyle = EDGE;
  g.lineWidth = 6;
  g.stroke();
  // Two rolls that carry it: the one it comes from and the one it goes to, both turning.
  const roll = (x: number, r: number): void => {
    const lit = g.createLinearGradient(x - r, 0, x + r, 0);
    lit.addColorStop(0, 'rgb(150 112 76)');
    lit.addColorStop(0.35, 'rgb(255 232 190)');
    lit.addColorStop(1, 'rgb(96 66 42)');
    g.beginPath();
    g.roundRect(x - r, top - 34, r * 2, low - top + 68, 16);
    g.fillStyle = lit;
    g.fill();
    g.strokeStyle = EDGE;
    g.lineWidth = 5;
    g.stroke();
    // Grips on it, which come around.
    for (let i = 0; i < 6; i++) {
      const a = ((i / 6 + (t * pace) / (r * 7.2)) % 1) * Math.PI;
      const gx = x + Math.cos(a) * r * 0.94;
      g.strokeStyle = `rgb(92 58 34 / ${(0.65 * Math.sin(a)).toFixed(3)})`;
      draft(g, [[gx, top - 26], [gx, low + 26]], 5); // prettier-ignore
    }
  };
  // The paper, warm in the lamp's light, and its lines, which show that it rolls.
  const paper = g.createLinearGradient(0, top, 0, low);
  paper.addColorStop(0, 'rgb(224 202 164)');
  paper.addColorStop(0.3, 'rgb(250 234 202)');
  paper.addColorStop(1, 'rgb(212 186 144)');
  g.fillStyle = paper;
  g.fillRect(0, top, W, low - top);
  g.save();
  g.beginPath();
  g.rect(0, top, W, low - top);
  g.clip();
  g.fillStyle = 'rgb(196 150 96 / 0.4)';
  for (let y = top + 46; y < low; y += 66) g.fillRect(0, y, W, 2.5);
  const step = 90;
  const slid = (((pace * t) % step) + step) % step;
  for (let i = 0; i <= Math.ceil(W / step) + 1; i++) {
    const n = i + Math.floor((pace * t) / step);
    g.fillStyle = n % 4 === 0 ? 'rgb(176 116 66 / 0.62)' : 'rgb(196 150 96 / 0.36)';
    g.fillRect(i * step - slid, top, n % 4 === 0 ? 4 : 2.5, low - top);
  }
  g.restore();
  g.strokeStyle = EDGE;
  draft(g, [[-10, top], [W + 10, top]], 6); // prettier-ignore
  draft(g, [[-10, low], [W + 10, low]], 6); // prettier-ignore
  roll(20, 46);
  roll(1060, 46);

  // What it has drawn.
  const red = 'rgb(150 34 20)';
  const wide = 13;
  let tip: V2;
  g.save();
  g.beginPath();
  g.rect(66, top, W - 132, low - top);
  g.clip();
  g.strokeStyle = red;
  if (t <= from) {
    tip = [START, base];
    draft(g, [[-20, base], tip], wide); // prettier-ignore
  } else {
    draft(g, [[-20, base], on([0, 0])], wide); // prettier-ignore
    const line = upTo(WORD, FAR.word, word).map(on);
    draft(g, line, wide);
    tip = line.at(-1) ?? on([0, 0]);
    if (cross > 0) {
      const bar = upTo(CROSS, FAR.cross, cross).map(on);
      draft(g, bar, wide);
      if (cross < 1) tip = bar.at(-1) ?? tip;
    }
    const ends = on([WORD_LONG, 0]);
    if (word >= 1 && cross <= 0) {
      const first = on(BAR[0] ?? [0, 0]);
      tip = [mix(ends[0], first[0], air), mix(ends[1], first[1], air)];
    } else if (cross >= 1 && air > 0) {
      const last = on(BAR.at(-1) ?? [0, 0]);
      tip = [mix(ends[0], last[0], air), mix(ends[1], last[1], air)];
    } else if (cross >= 1) {
      // It stays where the word left it, and the paper goes on under it.
      const stays = START - pace * (to - from) + WORD_LONG * size;
      tip = [stays, base];
      draft(g, [ends, tip], wide);
    }
  }
  g.restore();

  // The needle: from its pivot on the case down to the paper, lifted while it is in the air.
  const [tx, ty] = [tip[0], tip[1] - 16 * air];
  const pivot: V2 = [mix(620, tx, 0.42), 742];
  const elbow: V2 = [mix(pivot[0], tx, 0.72) + 20, mix(pivot[1], ty, 0.7)];
  g.strokeStyle = 'rgb(40 18 10 / 0.32)';
  draft(g, [[pivot[0] + 26, 850], [elbow[0] + 26, elbow[1] + 18], [tx + 8 + 14 * air, ty + 10 + 24 * air]], 14); // prettier-ignore
  g.strokeStyle = 'rgb(60 34 20)';
  draft(g, [pivot, elbow, [tx, ty]], 21);
  g.strokeStyle = 'rgb(255 214 140)';
  draft(g, [pivot, elbow, [tx, ty]], 11);
  shape(g, [[tx, ty + 3], [tx - 15, ty - 50], [tx + 23, ty - 46]], 'rgb(214 78 48)'); // prettier-ignore
  g.strokeStyle = EDGE;
  draft(g, [[tx, ty + 3], [tx - 15, ty - 50], [tx + 23, ty - 46]], 3.5, { closed: true }); // prettier-ignore
  g.beginPath();
  g.arc(pivot[0], pivot[1], 40, 0, 7);
  g.fillStyle = 'rgb(255 206 120)';
  g.fill();
  g.strokeStyle = 'rgb(255 244 214)';
  g.lineWidth = 6;
  g.stroke();
  g.beginPath();
  g.arc(pivot[0], pivot[1], 13, 0, 7);
  g.fillStyle = 'rgb(72 42 24)';
  g.fill();

  // A dial that has nothing to say, its hand at rest, and a lamp that breathes.
  const [dx, dy] = [188, 742];
  g.beginPath();
  g.arc(dx, dy, 62, 0, 7);
  g.fillStyle = 'rgb(255 240 208)';
  g.fill();
  g.strokeStyle = EDGE;
  g.lineWidth = 6;
  g.stroke();
  g.strokeStyle = 'rgb(96 58 34)';
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (1.12 - (i / 8) * 1.24);
    draft(g, [[dx + Math.cos(a) * 46, dy + 12 - Math.sin(a) * 46], [dx + Math.cos(a) * 54, dy + 12 - Math.sin(a) * 54]], 4); // prettier-ignore
  }
  const a = Math.PI * 1.1 - 0.02 * Math.sin(since * 6);
  g.strokeStyle = 'rgb(206 66 42)';
  draft(g, [[dx, dy + 12], [dx + Math.cos(a) * 44, dy + 12 - Math.sin(a) * 44]], 7); // prettier-ignore
  gleam(g, [918, 742], 120, LAMP, 0.34 + 0.12 * Math.sin(since * 4));
  g.beginPath();
  g.arc(918, 742, 20, 0, 7);
  g.fillStyle = 'rgb(255 222 150)';
  g.fill();
  // Its foot, before the paper.
  g.beginPath();
  g.roundRect(-60, low + 22, W + 120, 120, 22);
  const foot = g.createLinearGradient(0, low + 22, 0, low + 142);
  foot.addColorStop(0, 'rgb(104 76 54)');
  foot.addColorStop(1, 'rgb(26 19 16)');
  g.fillStyle = foot;
  g.fill();
  g.strokeStyle = EDGE;
  g.lineWidth = 5;
  g.stroke();
  g.restore();
}
