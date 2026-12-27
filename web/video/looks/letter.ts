/**
 * A sheet of paper with a message on it, and round stamps that come down on it: the stamp itself,
 * a wooden one with a knob, and the mark it leaves.
 */
import { mix, rgb } from './blob.ts';
import type { Pen, V2, V3 } from './blob.ts';
import { PLAIN, RED, arrive, chance, solid } from './light.ts';
import type { Stage } from './light.ts';
import { clamp, smooth } from './look.ts';

/** The mark: two rings and one word across them, a little worn. `r` in the pen's own pixels. */
export function mark(g: Pen, word: string, r: number, light = 1, paper = 'rgb(18 21 24)'): void {
  if (light <= 0) return;
  g.save();
  g.strokeStyle = rgb(RED, light);
  g.fillStyle = rgb(RED, 0.12 * light);
  g.lineWidth = r * 0.075;
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fill();
  g.stroke();
  g.lineWidth = r * 0.03;
  g.beginPath();
  g.arc(0, 0, r * 0.86, 0, 7);
  g.stroke();
  // Small stars above and below the word.
  g.fillStyle = rgb(RED, light);
  for (const side of [-1, 1]) {
    for (const k of [-1, 0, 1]) {
      const a = (side * Math.PI) / 2 + k * 0.5;
      const [x, y] = [Math.cos(a) * r * 0.63, Math.sin(a) * r * 0.63];
      const s = r * (k === 0 ? 0.1 : 0.07);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const b = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const q = i % 2 === 0 ? s : s * 0.42;
        g.lineTo(x + Math.cos(b) * q, y + Math.sin(b) * q);
      }
      g.closePath();
      g.fill();
    }
  }
  // The band the word stands on runs over both rings.
  const [bw, bh] = [r * 1.24, r * 0.3];
  g.fillStyle = paper;
  g.fillRect(-bw, -bh, bw * 2, bh * 2);
  g.fillStyle = rgb(RED, 0.16 * light);
  g.fillRect(-bw, -bh, bw * 2, bh * 2);
  g.lineWidth = r * 0.055;
  g.strokeRect(-bw, -bh, bw * 2, bh * 2);
  g.fillStyle = rgb(RED, light);
  g.font = `800 ${(r * 0.5).toFixed(2)}px 'Geist Variable'`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(word, 0, r * 0.025, bw * 1.84);
  // Where the ink did not take.
  g.fillStyle = paper;
  g.globalAlpha = 0.7;
  for (let i = 0; i < 46; i++) {
    const [a, d] = [chance(i, 3) * 6.3, r * (0.2 + 0.85 * chance(i, 4))];
    g.beginPath();
    g.arc(Math.cos(a) * d * 1.05, Math.sin(a) * d, r * (0.006 + 0.016 * chance(i, 5)), 0, 7);
    g.fill();
  }
  g.restore();
}

export interface Stamped {
  /** Where on the paper, 0 to 1 across and down. */
  readonly x: number;
  readonly y: number;
  /** When it touches the paper. */
  readonly at: number;
  readonly tilt: number;
  readonly word: string;
  readonly by: string;
  /** Seconds from its blow till the stamp itself is out of the way. */
  readonly away?: number;
}

/** The paper's own size, in its own units: every length on it is told in them. */
const WIDE = 1000;
const HIGH = 1240;

/** The paper on its stage, `high` meters tall, standing up as `up` goes to 1. */
export function drawLetter(
  g: Pen,
  stage: Stage,
  t: number,
  {
    high,
    up,
    from,
    title,
    stamps,
    light = 1,
  }: {
    readonly high: number;
    readonly up: number;
    /** When it begins to be written. */
    readonly from: number;
    readonly title: string;
    readonly stamps: readonly Stamped[];
    readonly light?: number;
  },
): void {
  if (up <= 0.01 || light <= 0) return;
  const wide = (high * WIDE) / HIGH;
  // Each blow makes it shake, less and less.
  const shake = stamps.reduce((sum, { at }) => {
    const age = t - at;
    return age < 0 ? sum : sum + Math.exp(-age * 9) * Math.sin(age * 46);
  }, 0);
  const lean = mix(0.02, Math.PI / 2, up) + 0.035 * shake;
  const twist = 0.012 * shake;
  const place = (x: number, y: number, out = 0): V3 => {
    const [r, h] = [(x / WIDE - 0.5) * wide, (1 - y / HIGH) * high];
    return stage.spot(
      r * Math.cos(twist),
      -h * Math.cos(lean) + out * Math.sin(lean) + r * twist,
      h * Math.sin(lean) + out * Math.cos(lean) + 1.2,
    );
  };
  const p = (x: number, y: number): V2 => {
    const [a, b] = stage.room.cast(...place(x, y));
    return [a, b];
  };
  const [a, b, c] = [p(0, HIGH / 2), p(WIDE, HIGH / 2), p(WIDE / 2, 0)];
  const d = p(WIDE / 2, HIGH);
  const px = Math.hypot(b[0] - a[0], b[1] - a[1]) / WIDE;
  // The sheet: dark, with light behind it, one corner folded.
  const [mx, my] = p(WIDE / 2, HIGH / 2);
  g.save();
  g.transform(
    (b[0] - a[0]) / WIDE,
    (b[1] - a[1]) / WIDE,
    (d[0] - c[0]) / HIGH,
    (d[1] - c[1]) / HIGH,
    mx,
    my,
  );
  g.translate(-WIDE / 2, -HIGH / 2);
  const fold = 120;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(WIDE - fold, 0);
  g.lineTo(WIDE, fold);
  g.lineTo(WIDE, HIGH);
  g.lineTo(0, HIGH);
  g.closePath();
  g.fillStyle = `rgb(18 21 24 / ${(0.97 * light).toFixed(3)})`;
  g.fill();
  const lit = g.createLinearGradient(0, 0, WIDE * 0.5, HIGH);
  lit.addColorStop(0, rgb(PLAIN, 0.17 * light));
  lit.addColorStop(1, rgb(PLAIN, 0.05 * light));
  g.fillStyle = lit;
  g.fill();
  g.strokeStyle = rgb(PLAIN, light);
  g.lineJoin = 'round';
  g.lineWidth = Math.max(4 / Math.max(px, 0.05), 6) * 0.9;
  g.stroke();
  g.beginPath();
  g.moveTo(WIDE - fold, 0);
  g.lineTo(WIDE - fold, fold);
  g.lineTo(WIDE, fold);
  g.lineWidth *= 0.7;
  g.stroke();
  // What it says: whose it is, then line after line.
  const written = t - from;
  g.fillStyle = rgb(PLAIN, light * smooth(written / 0.25));
  g.font = "700 84px 'Geist Variable'";
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillText(title, 92, 190, WIDE - 240);
  g.lineCap = 'round';
  g.lineWidth = 26;
  [0.94, 0.86, 0.97, 0.9, 0.55].forEach((long, i) => {
    const to = arrive((written - 0.18 - i * 0.29) / 0.42);
    if (to <= 0) return;
    const y = 300 + i * 82;
    g.strokeStyle = rgb(PLAIN, 0.42 * light);
    g.beginPath();
    g.moveTo(104, y);
    g.lineTo(104 + (WIDE - 208) * long * to, y);
    g.stroke();
  });
  for (const { x, y, at, tilt, word, by } of stamps) {
    const age = t - at;
    if (age < 0) continue;
    g.save();
    g.translate(x * WIDE, y * HIGH);
    // Wet ink is brightest at first; a ring of light runs out of the blow.
    const ring = clamp(age / 0.4);
    if (ring < 1) {
      g.strokeStyle = rgb(RED, 0.7 * (1 - ring) * light);
      g.lineWidth = 16 * (1 - ring) + 2;
      g.beginPath();
      g.arc(0, 0, 190 * mix(1, 1.75, arrive(ring)), 0, 7);
      g.stroke();
    }
    g.save();
    g.rotate(tilt);
    mark(g, word, 166, light, 'rgb(27 30 33)');
    g.restore();
    g.fillStyle = rgb(PLAIN, 0.92 * light * smooth((age - 0.14) / 0.2));
    g.font = "600 52px 'Geist Variable'";
    g.textAlign = 'center';
    g.fillText(by, 0, 274, 440);
    g.restore();
  }
  g.restore();
  // The stamp in the air: down fast, a breath on the paper, and away, each to its own side.
  for (const { x, y, at, away = 0.36 } of stamps) {
    const age = t - at;
    if (age < -0.24 || age > away) continue;
    const off = age < 0 ? (-age / 0.24) ** 1.7 : smooth((age - 0.05) / (away - 0.05)) ** 1.2;
    const far = off * high * 0.9;
    const [cx, cy] = [x * WIDE + off * (x < 0.5 ? -520 : 420), y * HIGH + off * 260];
    const seen = light * (1 - smooth((off - 0.72) / 0.28));
    // Held a little aslant, so that one sees its knob and its neck.
    const lean_ = (out: number): readonly [number, number] => [cx + out * 9, cy + out * 15];
    const at_ = (out: number): V3 => place(...lean_(out / m), far + out);
    const m = high / 78;
    const r = (184 / WIDE) * wide * stage.scale;
    const across = (k: number, out: number, thick: number) => {
      const o = at_(out);
      const [e, f, h] = [
        place(lean_(out / m)[0] + 100, lean_(out / m)[1], far + out),
        place(lean_(out / m)[0], lean_(out / m)[1] - 100, far + out),
        place(...lean_(out / m), far + out + 1),
      ];
      const to = (v: V3, long: number): V3 => {
        const q: V3 = [v[0] - o[0], v[1] - o[1], v[2] - o[2]];
        const s = long / (Math.hypot(...q) || 1);
        return [q[0] * s, q[1] * s, q[2] * s];
      };
      return {
        at: o,
        axes: [to(e, r * k), to(f, r * k), to(h, thick * stage.scale)] as [V3, V3, V3],
      };
    };
    const look = {
      color: [255, 206, 150] as const,
      grow: 6,
      line: Math.max(3, stage.wide * 0.5),
      light: seen,
    };
    solid(g, stage.room, [across(1.06, 1.6 * m, 2 * m)], { ...look, holds: 0.1 });
    solid(
      g,
      stage.room,
      [across(0.62, 5 * m, 3 * m), across(0.34, 9 * m, 4 * m), across(0.3, 13 * m, 4 * m)],
      { ...look, grow: stage.wide * 3 * m, holds: 0.14 },
    );
    solid(g, stage.room, [across(0.5, 19 * m, 5.5 * m)], { ...look, holds: 0.2 });
  }
}
