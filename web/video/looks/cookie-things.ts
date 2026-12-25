/**
 * Small things of the cookies' story: the board before the school, a hand, the sled of a snow day, the
 * sign of the district's office, what a pushed box leaves in the snow, and snow that falls in lumps.
 */
import { drawBox } from './block.ts';
import { rgb } from './blob.ts';
import type { Pen, V2, V3 } from './blob.ts';
import { chance, draft, shape } from './light.ts';
import type { Stage as Place } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Frame } from './play.ts';

const TYPE = "'Geist Variable'";
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A board on two posts at `at` of the map that says what the house behind it is, and no name. */
export function drawSchoolBoard(g: Pen, { p }: Place, [right, down]: V2): void {
  const [x, foot] = p(right, down);
  const [wide, high, size] = [312, 92, 64];
  const top = foot - 176;
  g.save();
  g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.strokeStyle = 'rgb(255 214 160)';
  for (const side of [-1, 1]) draft(g, [[x + side * wide * 0.34, top + high], [x + side * wide * 0.34, foot]], 9); // prettier-ignore
  g.beginPath();
  g.roundRect(x - wide / 2, top, wide, high, 16);
  g.fillStyle = 'rgb(44 26 16)';
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = 'rgb(255 226 180)';
  g.stroke();
  g.font = `800 ${String(size)}px ${TYPE}`;
  g.fillStyle = 'rgb(255 238 208)';
  g.fillText('SCHOOL', x, top + high / 2 + size * 0.36);
  g.restore();
}

/** A hand of blocks around the edge of what it holds, `size` pixels wide. */
export function drawHand(g: Pen, [x, y]: V2, size: number): void {
  if (size < 2) return;
  g.beginPath();
  g.roundRect(x - size / 2, y - size / 2, size, size * 1.1, size * 0.22);
  g.fillStyle = 'rgb(206 142 96)';
  g.fill();
  g.strokeStyle = 'rgb(255 232 200)';
  g.lineWidth = Math.max(2.5, size * 0.09);
  g.stroke();
}

/** A sled with two runners that curl up in front, and its rope: `at` is its middle, `up` how far it hops. */
export function sledge(g: Pen, { room }: Frame, on: Place, [x, y]: V2, up: number): void {
  const at = (ahead: number, aside: number, high: number): V2 => on.p(x + ahead, y + aside, up + high); // prettier-ignore
  const runner = (aside: number): void => {
    const line: V2[] = [at(-17, aside, 1), at(14, aside, 1)];
    // The curl goes up in front and comes back over itself.
    for (let i = 1; i <= 14; i++) {
      const a = -Math.PI / 2 + (i / 14) * Math.PI * 1.35;
      line.push(at(14 + 7.5 * Math.cos(a), aside, 8.5 + 7.5 * Math.sin(a)));
    }
    g.strokeStyle = 'rgb(255 232 196)';
    draft(g, line, 13);
    g.strokeStyle = 'rgb(196 92 48)';
    draft(g, line, 7);
  };
  runner(-7);
  const { x: rx, y: ry } = on.at(x - 2, y);
  drawBox(g, room, { x: rx, y: ry, up: (up + 3.2) * on.scale, size: [30 * on.scale, 16 * on.scale, 1.8 * on.scale], turn: on.turn(0), wear: 'coral', bright: true }, 40 * on.scale); // prettier-ignore
  runner(7);
  g.strokeStyle = 'rgb(255 236 204)';
  draft(g, [at(15, -7, 15), at(9, 0, 11), at(15, 7, 15)], 4);
}

/** The sign on the wall of the house the box goes to: whose door that is. */
export function officeSign(g: Pen, { p, wide }: Place, [x, wall, up]: V3): void {
  const [cx, cy] = p(x, wall, up);
  const size = wide * 0.139;
  g.save();
  g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `800 ${size.toFixed(2)}px ${TYPE}`;
  const half = g.measureText('SCHOOL DISTRICT').width / 2 + size * 0.42;
  g.beginPath();
  g.roundRect(cx - half, cy - size * 1.36, half * 2, size * 2.72, size * 0.24);
  g.fillStyle = 'rgb(30 20 14)';
  g.fill();
  g.strokeStyle = 'rgb(255 226 180)';
  g.lineWidth = Math.max(3, wide * 0.014);
  g.stroke();
  g.fillStyle = 'rgb(255 238 208)';
  g.fillText('SCHOOL DISTRICT', cx, cy - size * 0.24);
  g.font = `700 ${(size * 0.9).toFixed(2)}px ${TYPE}`;
  g.fillStyle = 'rgb(255 206 140)';
  g.fillText('Superintendent', cx, cy + size * 0.86);
  g.restore();
}

/**
 * How far a box is on its way at `u` of its time, 0 to 1: pushed faster and faster until `LETS_GO`, and from
 * there the snow slows it down evenly until it stands.
 */
export const LETS_GO = 0.42;
export const shoved = (u: number): number => {
  const c = clamp(u);
  return c < LETS_GO ? (c * c) / LETS_GO : 1 - (1 - c) ** 2 / (1 - LETS_GO);
};
/** Its speed there, 1 at its fastest. */
export const speedOf = (u: number): number =>
  u <= 0 || u >= 1 ? 0 : u < LETS_GO ? u / LETS_GO : (1 - u) / (1 - LETS_GO);

/** The trail of a box in the snow, from `from` to `to`, and the steps beside it up to `steps`. */
export function snowTrack(
  g: Pen,
  { p, wide }: Place,
  { from, to, steps, down, half }: { from: number; to: number; steps: number; down: number; half: number }, // prettier-ignore
): void {
  if (to - from < 0.02) return;
  const row = (d: number): V2[] => {
    const n = Math.max(2, Math.ceil((to - from) / 0.1));
    return Array.from({ length: n + 1 }, (_, i) => {
      const x = mix(from, to, i / n);
      return p(x, d + 0.012 * Math.sin(x * 9 + d * 5));
    });
  };
  const [far, near] = [row(down - half), row(down + half)];
  shape(g, [...far, ...[...near].reverse()], 'rgb(74 68 63)');
  g.strokeStyle = 'rgb(236 229 217)';
  for (const edge of [far, near]) draft(g, edge, wide * 0.018);
  for (let i = 0; from + i * 0.34 < steps; i++) {
    const [x, y] = p(from + i * 0.34, down + (i % 2 === 0 ? -0.09 : 0.09));
    g.beginPath();
    g.ellipse(x, y, wide * 0.055, wide * 0.02, 0, 0, 7);
    g.fillStyle = 'rgb(46 42 40)';
    g.fill();
  }
}

/** What flies up behind it: `much` 0 to 1 is its speed. */
export function snowSpray(g: Pen, { p }: Place, [x, down]: V2, t: number, much: number): void {
  if (much <= 0) return;
  for (let i = 0; i < 34; i++) {
    const age = (t * 2.3 + chance(i, 61)) % 1;
    const [ax, ay] = p(
      x - 0.26 - age * (0.5 + 0.6 * much),
      down + 0.5 * (chance(i, 62) - 0.4),
      (0.2 + 0.4 * much) * Math.sin(age * Math.PI) * (0.3 + 0.7 * chance(i, 63)),
    );
    g.beginPath();
    g.arc(ax, ay, (5 + 13 * chance(i, 64)) * (1 - 0.7 * age), 0, 7);
    g.fillStyle = rgb([255, 250, 240], smooth(much * 1.6) * (1 - age) * 0.92);
    g.fill();
  }
}

/** Loose snow that keeps falling on a place from `top` meters up: soft lumps, one after another. */
export function snowPour(
  g: Pen,
  { p, wide }: Place,
  { x, top, to, t, much }: { x: number; top: number; to: number; t: number; much: number },
): void {
  if (much <= 0) return;
  for (let i = 0; i < 26; i++) {
    const age = (t * 1.5 + chance(i, 91)) % 1;
    const high = mix(top, to, age ** 1.6);
    const [ax, ay] = p(x + 0.72 * (chance(i, 92) - 0.5) * (1 - 0.35 * age), 0.1, high);
    g.beginPath();
    g.arc(ax, ay, wide * mix(0.014, 0.036, chance(i, 93)), 0, 7);
    g.fillStyle = rgb([250, 246, 238], much * smooth(age / 0.18) * (1 - smooth((age - 0.9) / 0.1)));
    g.fill();
  }
}

/** One big lump: it gathers `top` meters up and comes down on `to` at `age` 0. */
export function snowLump(
  g: Pen,
  { p, wide }: Place,
  { x, top, to, r, age }: { x: number; top: number; to: number; r: number; age: number },
): void {
  const [gathers, falls] = [clamp((age + 0.42) / 0.2), clamp((age + 0.24) / 0.24)];
  if (gathers <= 0 || age >= 0.03) return;
  const [cx, cy] = p(x, 0.1, mix(top, to, falls ** 2));
  const size = r * wide * smooth(gathers);
  const line = Array.from({ length: 40 }, (_, i): V2 => {
    const a = (i / 40) * Math.PI * 2;
    const far = size * (1 + 0.07 * Math.sin(a * 5 + 1) + 0.04 * Math.sin(a * 9));
    return [cx + Math.cos(a) * far, cy + Math.sin(a) * far * (1 + 0.16 * falls)];
  });
  g.strokeStyle = 'rgb(255 252 244)';
  draft(g, line, 7, { closed: true });
  const lit = g.createLinearGradient(cx - size, cy - size, cx + size, cy + size);
  lit.addColorStop(0, 'rgb(238 234 226)');
  lit.addColorStop(1, 'rgb(140 133 126)');
  shape(g, line, lit);
}
