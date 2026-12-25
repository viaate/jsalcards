/**
 * The rest of what the lion's story needs (town-lion.ts), in the picture's own pixels: the cloud with
 * two students in one lion suit, the desert with its rock and its palm, and the small things that stand
 * on a teacher's desk.
 */
import { mix, rgb } from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import { drawBlock, pose } from './block.ts';
import type { Block } from './block.ts';
import { upon, word } from './lion-class.ts';
import { H, LAMP, W, arrive, chance, draft, flick, gleam, glide, shape, solid } from './light.ts'; // prettier-ignore
import type { Room } from './hen.ts';
import type { Lump, Sheet, Stage } from './light.ts';
import { clamp, smooth } from './look.ts';
import { drawSun, sunAir } from './sun.ts';

const FELT: Ink = [246, 196, 122];
const DARK: Ink = [46, 28, 20];

/** The cloud's round parts, about its middle. */
const PUFFS: readonly (readonly [x: number, y: number, r: number])[] = [
  [0, 0, 262], [-230, 20, 208], [236, 14, 212], [-120, -110, 196], [120, -122, 204],
  [-346, 60, 124], [352, 62, 122], [-120, 116, 178], [130, 118, 176],
]; // prettier-ignore

const blobs = (g: Pen, all: readonly (readonly [number, number, number])[], grow: number): void => {
  g.beginPath();
  for (const [x, y, r] of all) {
    g.moveTo(x + r + grow, y);
    g.arc(x, y, Math.max(0, r + grow), 0, 7);
  }
};

/** Two students in one baggy suit, front and back out of step, in a cloud that pops at `pops`. */
export function drawPrank(
  g: Pen,
  own: Sheet,
  { since, pops, peeks, loses }: { since: number; pops: number; peeks: number; loses: number },
): void {
  const come = arrive((since + 0.16) / 0.42);
  const burst = clamp((since - pops) / 0.4);
  const [cx, cy] = [540, 904];
  const gone = smooth(burst / 0.35);
  // Three small ones lead up to it from the roof.
  for (const [i, [x, y, r]] of ([[430, 1366, 11], [406, 1308, 20], [386, 1232, 34]] as const).entries()) {
    const there = arrive((since + 0.2 - i * 0.05) / 0.2) * (1 - smooth((since - pops + 0.1 - i * 0.03) / 0.12));
    if (there <= 0) continue;
    g.beginPath();
    g.arc(x + 4 * Math.sin(since * 2 + i), y, r * there, 0, 7);
    g.fillStyle = 'rgb(66 52 40)';
    g.fill();
    g.strokeStyle = rgb([255, 240, 214]);
    g.lineWidth = 5;
    g.stroke();
  } // prettier-ignore
  if (burst < 1) {
    g.save();
    g.translate(cx, cy);
    const size = mix(0.72, 0.97, come) * (1 + 0.08 * Math.sin(Math.PI * clamp(burst * 2)));
    g.scale(size, size);
    // It breathes; and at the end every puff goes its own way.
    const puffs = PUFFS.map(([x, y, r], i): [number, number, number] => {
      const fly = 1 + 0.75 * arrive(burst);
      return [
        x * fly + 5 * Math.sin(since * 1.7 + i),
        y * fly + 5 * Math.cos(since * 1.4 + i * 2) - 60 * burst * burst,
        // The middle one goes last, so there is no hole while they part.
        i === 0
          ? (r + 90 * smooth(burst * 4)) * (1 - smooth((burst - 0.3) / 0.5))
          : r * (1 - 0.97 * smooth(burst * 1.25)),
      ];
    });
    blobs(g, puffs, 7);
    g.fillStyle = rgb([255, 240, 214], 1 - 0.5 * burst);
    g.fill();
    blobs(g, puffs, 0);
    const air = g.createLinearGradient(0, -300, 0, 300);
    air.addColorStop(0, 'rgb(92 74 58)');
    air.addColorStop(1, 'rgb(46 36 30)');
    g.fillStyle = air;
    g.fill();
    g.restore();
  }
  if (gone < 1) {
    // On a sheet of its own: it fades as one.
    own.clear();
    drawSuit(own.ink, { x: cx + 12, y: cy + 235, size: mix(0.72, 0.97, come) * (1 - 0.3 * gone) }, since, peeks, loses); // prettier-ignore
    g.save();
    g.globalAlpha = 1 - gone;
    g.drawImage(own.ink.canvas, 0, 0);
    g.restore();
  }
}

/** The suit and who is in it, its feet at `x`, `y`, walking to the right. */
function drawSuit(
  g: Pen,
  { x: ox, y: oy, size: k }: { x: number; y: number; size: number },
  now: number,
  peeks: number,
  loses: number,
): void {
  const room: Room = {
    cast: (x, y, h) => [ox + x * k, oy + (y * 0.1 - h) * k, 6000 - y],
    eye: [540, 6000, 900],
  };
  const TALL = 372;
  // As soon as the one behind is seen, both stand still, as one who is caught does.
  const caught = Math.max(0, now - peeks);
  const since = Math.min(now, peeks) + 0.07 * (1 - Math.exp(-caught / 0.07));
  const goes = mix(-26, 34, clamp(since / 3.4));
  const front = since * 6.4;
  // The one behind is late, and hurries after.
  const behind = since * 7.6 + 2.2;
  const up = pose(now, peeks, 0.26);
  // It looks at us, at the one in front, and at us; the one in front looks round.
  const round = pose(now, peeks + 0.62, 0.2, 0.42);
  const turns = pose(now, peeks + 0.8, 0.22, 0.5);
  const pulls = 14 * Math.sin(since * 6.4);
  const bob = 7 * Math.abs(Math.cos(front));
  const late = 9 * Math.abs(Math.cos(behind));
  const [fx, bx] = [goes + 128, goes - 178 + pulls];
  const lead: Block = {
    x: fx, y: 0, size: TALL, turn: 0.42, age: 'child', kind: 0, shirt: 'coral', pants: 'gray',
    hair: 'short', walk: 0.8, step: front, carry: 1, look: -0.72, nod: 0.02, mood: now > loses + 0.12 ? 'oh' : 'smile',
  }; // prettier-ignore
  const tail: Block = {
    x: bx, y: 40, size: TALL, turn: 0.3, age: 'child', kind: 2, shirt: 'lilac', pants: 'rust',
    hair: 'bun', walk: 0.9, step: behind, carry: 1, lean: 0.95 * (1 - up), look: -0.75 * up + 0.7 * round, tilt: 0.05 * Math.sin(now * 5) * up, blink: up * (now % 1.1 > 0.96 ? 1 : 0), mood: 'smile',
  }; // prettier-ignore
  const drawn = (all: readonly Lump[], color: Ink, holds: number, grow = 46): void => {
    solid(g, room, all, { color, grow, line: 5.5, holds, dark: [70, 44, 26] });
  };
  const ball = (x: number, h: number, rx: number, rh: number, y = 0): Lump => ({
    at: [x, y, h] as V3,
    axes: [[rx, 0, 0], [0, rx * 0.8, 0], [0, 0, rh]],
  }); // prettier-ignore
  // Its tail: a stuffed stocking that hangs from the back, and swings after it.
  const swing = 26 * Math.sin(since * 6.4 - 1.1);
  const hang: V3[] = [[bx - 70, 0, 232], [bx - 132, 0, 196], [bx - 172 + swing * 0.5, 0, 130], [bx - 214 + swing, 0, 84], [bx - 262 + swing * 1.3, 0, 96]]; // prettier-ignore
  const rope = hang.slice(1).map((b, i): Lump => ({ a: hang[i] ?? b, ra: 27, b, rb: 26 }));
  drawn(rope, FELT, 0.34, 6);
  drawn(rope.slice(-1), DARK, 1, 6);
  // While the one behind is up, its head is out at the top of the suit.
  // Its legs stay on the ground: only what is over the suit comes up.
  for (const [hop, top, low] of [
    [0, oy - 130 * k, H],
    [0.22 * up, 0, oy - 130 * k],
  ] as const) {
    g.save();
    g.beginPath();
    g.rect(0, top, W, low - top);
    g.clip();
    drawBlock(g, room, { ...tail, y: -40, hop });
    g.restore();
  }
  drawBlock(g, room, lead);
  const sag = 12 * Math.sin(since * 6.4 + 0.6);
  drawn(
    [
      ball(bx - 4, 190 + late, 104, 88),
      ball(bx + 70, 172 + sag, 84, 82),
      ball(goes - 26, 158 + sag, 90, 78),
      ball(goes + 54, 180 + bob, 84, 84),
      ball(fx + 4, 206 + bob, 92, 92),
      ball(bx - 6, 122 + late, 62, 44),
      ball(fx - 2, 128 + bob, 60, 48),
    ],
    FELT,
    0.34,
  );
  g.save();
  g.translate(ox, oy);
  g.scale(k, k);
  // A patch, sewn on with large stitches, and the seam between the two halves.
  g.strokeStyle = rgb(DARK, 0.9);
  const seam = [0, 1, 2, 3, 4].map((k): V2 => [goes - 20 + 10 * Math.sin(k), -232 + k * 32 - sag]);
  draft(g, seam, 5);
  for (const [x, y] of seam) draft(g, [[x - 15, y - 4], [x + 15, y + 4]], 5); // prettier-ignore
  const px = bx + 42;
  const patch: V2[] = [[px - 34, -190 - sag], [px + 30, -196 - sag], [px + 34, -138 - sag], [px - 30, -132 - sag]]; // prettier-ignore
  shape(g, patch, 'rgb(206 92 60)');
  g.setLineDash([12, 9]);
  g.strokeStyle = rgb([255, 236, 206]);
  draft(g, patch, 4, { closed: true });
  g.setLineDash([]);
  g.restore();

  // The head: far too large, round ears, two buttons for eyes, and in its mouth whose head it is.
  const nods = 0.05 * Math.sin(front * 2 + 0.4) - 0.09 * turns + 0.012 * Math.sin(now * 5);
  const [hx, hh] = [fx + 34, 318 + bob];
  drawn(
    [
      ball(hx - 104, hh + 112, 44, 46, 0),
      ball(hx + 104, hh + 112, 44, 46, 0),
      ball(hx, hh, 158, 146, 60),
      ball(hx, hh - 74, 146, 76, 60),
    ],
    FELT,
    0.42,
    10,
  );
  g.save();
  g.translate(ox, oy);
  g.scale(k, k);
  g.translate(hx, -hh);
  g.rotate(nods);
  for (const side of [-1, 1]) {
    g.beginPath();
    g.ellipse(side * 104, -118, 21, 22, 0, 0, 7);
    g.fillStyle = 'rgb(255 140 120)';
    g.fill();
    // One of the buttons hangs by a thread.
    const drops = side > 0 ? Math.max(0, now - loses) : 0;
    const loose = side > 0 ? 12 + 4 * Math.sin(since * 9) + 1500 * drops * drops : 0;
    if (loose > 900) continue;
    g.beginPath();
    g.arc(side * 62, -62 + loose, 27, 0, 7);
    g.fillStyle = 'rgb(34 22 18)';
    g.fill();
    g.strokeStyle = rgb([255, 240, 214]);
    g.lineWidth = 5;
    g.stroke();
    g.strokeStyle = rgb([255, 226, 170]);
    draft(g, [[side * 62 - 9, -71 + loose], [side * 62 + 9, -53 + loose]], 4.5); // prettier-ignore
    draft(g, [[side * 62 + 9, -71 + loose], [side * 62 - 9, -53 + loose]], 4.5); // prettier-ignore
  }
  const hole = (grow: number): void => {
    g.beginPath();
    g.ellipse(0, 54, 88 + grow, 80 + grow, 0, 0, 7);
  };
  hole(0);
  g.fillStyle = 'rgb(40 18 14)';
  g.fill();
  g.save();
  g.clip();
  g.rotate(-nods);
  g.translate(-hx, hh);
  g.scale(1 / k, 1 / k);
  g.translate(-ox, -oy);
  // The same student, seen through the mouth.
  drawBlock(g, room, { ...lead, x: hx - 6, y: 0, turn: 1.15, look: -0.02, hop: (hh - 322) / TALL, light: 1 }); // prettier-ignore
  g.restore();
  hole(4);
  g.strokeStyle = rgb([255, 244, 224]);
  g.lineWidth = 9;
  g.stroke();
  // Teeth of felt.
  for (const x of [-44, -15, 15, 44]) {
    const y = 54 - 80 * Math.sqrt(1 - (x / 88) ** 2);
    shape(g, [[x - 13, y - 2], [x + 13, y - 2], [x, y + 24]], 'rgb(255 250 238)'); // prettier-ignore
  }
  shape(g, [[-23, -50], [23, -50], [0, -27]], 'rgb(226 120 104)'); // prettier-ignore
  g.strokeStyle = rgb([255, 246, 230], 0.9);
  for (const side of [-1, 1])
    for (const k of [-1, 0, 1])
      flick(g, [[side * 104, 4 + k * 15], [side * 150, 2 + k * 27], [side * 192, 8 + k * 42]], 5); // prettier-ignore
  g.restore();
}

/** A desert in the evening: the sun low over flat hills, warm sand, and a palm. */
export function drawDesert(g: CanvasRenderingContext2D, since: number): void {
  const line = 1096;
  const sky = g.createLinearGradient(0, 0, 0, line);
  sky.addColorStop(0, 'rgb(10 6 6)');
  sky.addColorStop(0.45, 'rgb(44 20 12)');
  sky.addColorStop(0.8, 'rgb(128 56 22)');
  sky.addColorStop(1, 'rgb(212 110 40)');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const sun = { x: 246, y: 868 + 6 * since, r: 138, t: since + 3, light: 1, low: 0.35 };
  sunAir(g, { ...sun, light: 0.7 }, 5);
  drawSun(g, sun);
  const hills = (points: readonly V2[], fill: string, edge: string, wide: number): void => {
    shape(g, [[-20, H], ...points, [W + 20, H]], fill);
    g.strokeStyle = edge;
    draft(g, points, wide);
  };
  hills([[-20, 1010], [90, 1002], [130, 962], [330, 958], [372, 1010], [540, 1022], [610, 946], [650, 930], [846, 930], [884, 1000], [1100, 1016]], 'rgb(74 30 18)', 'rgb(255 176 104 / 0.8)', 3.5); // prettier-ignore
  hills([[-20, 1100], [180, 1080], [420, 1098], [700, 1072], [900, 1090], [1100, 1078]], 'rgb(98 46 22)', 'rgb(255 196 126 / 0.9)', 3.5); // prettier-ignore
  const sand = g.createLinearGradient(0, 1080, 0, H);
  sand.addColorStop(0, 'rgb(150 78 34 / 0.9)');
  sand.addColorStop(0.45, 'rgb(74 36 20 / 0.95)');
  sand.addColorStop(1, 'rgb(20 11 9)');
  g.fillStyle = sand;
  g.fillRect(0, 1100, W, H - 1100);
  g.strokeStyle = 'rgb(255 190 120 / 0.22)';
  for (let k = 0; k < 9; k++) {
    const y = 1150 + k * k * 9 + k * 24;
    const x = W * chance(k, 4);
    flick(g, [[x - 200, y], [x, y - 10], [x + 220, y + 2]], 5); // prettier-ignore
  }
  // Its foot is behind the rock.
  drawPalm(g, since, [900, 1306]);
}

/** A palm in a light wind. */
function drawPalm(g: Pen, since: number, [x, y]: V2): void {
  const sway = 7 * Math.sin(since * 1.9);
  const trunk: V2[] = [0, 1, 2, 3, 4, 5, 6].map((k) => [x - 52 * Math.sin(k * 0.34) + (sway * k) / 6, y - k * 90]); // prettier-ignore
  for (const [wide, color] of [
    [44, 'rgb(255 206 140)'],
    [34, 'rgb(96 50 26)'],
  ] as const) {
    g.strokeStyle = color;
    draft(g, trunk, wide);
  }
  g.strokeStyle = 'rgb(255 196 126 / 0.6)';
  for (const [tx, ty] of trunk.slice(0, -1)) draft(g, [[tx - 15, ty - 26], [tx, ty - 18], [tx + 13, ty - 28]], 4); // prettier-ignore
  const [cx, cy] = trunk.at(-1) ?? [x, y];
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI * (0.02 + (i / 8) * 0.96) + 0.05 * Math.sin(since * 2.3 + i);
    const long = 190 + 36 * chance(i, 2);
    const rib = (s: number): V2 => [
      cx + Math.cos(a) * long * s,
      cy + Math.sin(a) * long * 0.72 * s + 135 * s * s,
    ];
    const leaf: V2[] = [];
    const back: V2[] = [];
    for (let k = 0; k <= 8; k++) {
      const [px, py] = rib(k / 8);
      const w = 30 * Math.sin(Math.PI * (0.08 + 0.92 * (k / 8))) ** 0.8;
      leaf.push([px, py - w * 0.5]);
      back.unshift([px, py + w * (k % 2 === 0 ? 1.1 : 0.55)]);
    }
    shape(g, [...leaf, ...back], 'rgb(62 72 30)');
    g.strokeStyle = 'rgb(214 206 110)';
    draft(g, [...leaf, ...back], 3.4, { closed: true });
  }
}

/** The flat rock it lies on, warm from the day. */
export function drawRock(g: Pen): void {
  const top: V2[] = [[330, 1338], [372, 1296], [470, 1272], [660, 1262], [900, 1276], [1000, 1312], [1012, 1352], [880, 1386], [600, 1398], [392, 1384]]; // prettier-ignore
  const side: V2[] = [[330, 1338], [392, 1384], [600, 1398], [880, 1386], [1012, 1352], [992, 1452], [860, 1500], [590, 1518], [384, 1494], [336, 1420]]; // prettier-ignore
  const dark = g.createLinearGradient(0, 1340, 0, 1510);
  dark.addColorStop(0, 'rgb(126 62 34)');
  dark.addColorStop(1, 'rgb(42 20 14)');
  shape(g, side, dark);
  const lit = g.createLinearGradient(330, 0, 1012, 0);
  lit.addColorStop(0, 'rgb(236 146 78)');
  lit.addColorStop(1, 'rgb(170 88 46)');
  shape(g, top, lit);
  g.strokeStyle = rgb([255, 214, 154]);
  draft(g, side, 4.5, { closed: true });
  draft(g, top, 5, { closed: true });
  g.strokeStyle = rgb([255, 190, 126], 0.45);
  draft(g, [[520, 1400], [546, 1444], [534, 1504]], 4); // prettier-ignore
}

/** A small board on a stick: whose place this is, and under it what that is. */
export function drawTag(
  g: Pen,
  text: string,
  under: string,
  { x, y }: { x: number; y: number },
): void {
  g.strokeStyle = rgb([214, 150, 96]);
  draft(g, [[x, y + 50], [x, y + 128]], 13); // prettier-ignore
  const at = (u: number, v: number): V2 => [x + (u - 0.5) * 214 + v * 5, y + (v - 0.5) * 122 + u * 8]; // prettier-ignore
  const board = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
  shape(g, board, 'rgb(122 70 38)');
  g.strokeStyle = 'rgb(236 176 114)';
  draft(g, board, 5, { closed: true });
  upon(g, at, [214, 122], () => {
    word(g, text, { x: 107, y: 58, size: 58, wide: 180, color: 'rgb(255 226 178)' });
    word(g, under, { x: 107, y: 101, size: 42, wide: 186, color: 'rgb(255 214 160)', weight: 700 });
  });
}

/** A lamp on a desk, its shade over the edge. */
export function drawLamp(
  g: Pen,
  { p, wide }: Stage,
  { x, y, up, lit }: { x: number; y: number; up: number; lit: number },
): void {
  const color = rgb([255, 226, 180], mix(0.4, 1, lit));
  g.strokeStyle = color;
  draft(g, [p(x - 0.13, y, up), p(x + 0.13, y, up)], wide * 0.05);
  draft(g, [p(x, y, up), p(x - 0.05, y, up + 0.2), p(x + 0.14, y, up + 0.35)], wide * 0.022);
  const shade = [p(x + 0.06, y, up + 0.4), p(x + 0.2, y, up + 0.42), p(x + 0.4, y, up + 0.22), p(x + 0.1, y, up + 0.18)]; // prettier-ignore
  if (lit > 0) {
    gleam(g, p(x + 0.26, y, up + 0.14), wide * 0.55, LAMP, 0.85 * lit);
    shape(g, [p(x + 0.12, y, up + 0.19), p(x + 0.38, y, up + 0.22), p(x + 0.78, y, up), p(x - 0.02, y, up)], rgb([255, 232, 180], 0.4 * lit)); // prettier-ignore
  }
  shape(g, shade, rgb([200, 82, 46], mix(0.4, 1, lit)));
  draft(g, shade, wide * 0.012, { closed: true });
}

/** An apple for the teacher. */
export function drawApple(
  g: Pen,
  { p, wide }: Stage,
  { x, y, up, size, lit }: { x: number; y: number; up: number; size: number; lit: number },
): void {
  const [cx, cy] = p(x, y, up + size);
  const r = size * wide;
  const see = mix(0.35, 1, glide(lit));
  g.beginPath();
  g.ellipse(cx - r * 0.3, cy, r * 0.72, r * 0.95, 0.1, 0, 7);
  g.ellipse(cx + r * 0.3, cy, r * 0.72, r * 0.95, -0.1, 0, 7);
  g.fillStyle = rgb([255, 180, 150], see);
  g.fill();
  g.beginPath();
  g.ellipse(cx - r * 0.3, cy, r * 0.62, r * 0.85, 0.1, 0, 7);
  g.ellipse(cx + r * 0.3, cy, r * 0.62, r * 0.85, -0.1, 0, 7);
  g.fillStyle = `rgb(${String(Math.round(190 * see))} ${String(Math.round(48 * see))} ${String(Math.round(34 * see))})`;
  g.fill();
  g.strokeStyle = rgb([255, 226, 180], see);
  draft(g, [[cx, cy - r * 0.7], [cx + r * 0.12, cy - r * 1.35]], r * 0.16); // prettier-ignore
}
