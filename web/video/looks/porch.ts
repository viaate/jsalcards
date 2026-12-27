/**
 * A small house with a porch whose lamp has been left on: its gable, a window, steps, the walk to
 * the street, and a door that opens and lets the light out.
 */
import { mix, rgb } from './blob.ts';
import type { Ink, Pen, V2 } from './blob.ts';
import { LAMP, draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';
import { clamp } from './look.ts';

const WOOD: Ink = [255, 196, 132];

/** Where things are on its stage, in meters: the door's sill and how high the porch is. */
export const PORCH = { deep: 11, up: 2.4, door: 4.4, high: 12.5, walk: 5 } as const;

export function drawPorch(
  g: Pen,
  /** Under the ink: where light falls on the ground. */
  under: Pen,
  stage: Stage,
  { drawn, open, light }: { readonly drawn: number; readonly open: number; readonly light: number },
  within: () => void,
): void {
  if (light <= 0) return;
  const { p } = stage;
  const { deep, up, door, high, walk } = PORCH;
  const w = Math.max(2, stage.wide * 0.3);
  const to = (from: number): number => clamp((drawn - from) / 0.45);
  const wood = (a: number): string => rgb(WOOD, a * light);
  const dark = (a = 1): string => `rgb(9 8 9 / ${(a * light).toFixed(3)})`;
  // The walk from the street to the steps, and the light that falls on it.
  under.save();
  under.globalCompositeOperation = 'lighter';
  const [lx, ly] = p(9, deep * 0.6, 0);
  under.translate(lx, ly);
  under.scale(1, 0.6);
  gleam(under, [0, 0], 46 * stage.wide, LAMP, 0.3 * light);
  under.restore();
  const spill = under.createLinearGradient(...p(0, 6), ...p(0, 52));
  spill.addColorStop(0, rgb(LAMP, 0.62 * open * light));
  spill.addColorStop(0.45, rgb(LAMP, 0.2 * open * light));
  spill.addColorStop(1, rgb(LAMP, 0));
  shape(under, [p(-door, 6), p(door, 6), p(door + 11, 52), p(-door - 11, 52)], spill);
  g.strokeStyle = wood(0.5);
  for (const s of [-walk, walk]) draft(g, [p(s, deep + 6), p(s, 40)], w * 0.6, { to: to(0.1) });
  for (const s of [40, 50]) draft(g, [p(-90, s), p(90, s)], w * 0.6, { to: to(0) });
  g.strokeStyle = wood(0.28);
  for (let k = -84; k <= 84; k += 12) draft(g, [p(k, 40), p(k, 50)], w * 0.4, { to: to(0.1) });
  // Front, side and roof: the house stands turned, so it has a side.
  const [half, wall, peak, back] = [21, 20, 33, -34];
  const side = p(half, back)[0] > p(half, 0)[0] ? half : -half;
  shape(g, [p(side, 0), p(side, back), p(side, back, wall), p(side, 0, wall)], dark());
  shape(g, [p(side, 0, wall), p(side, back, wall), p(0, back, peak), p(0, 0, peak)], dark());
  g.strokeStyle = wood(0.55);
  draft(g, [p(side, 0), p(side, back), p(side, back, wall)], w * 0.7, { to: to(0.35) });
  draft(
    g,
    [
      p(0, 0, peak),
      p(0, back, peak),
      p(side * 1.12, back, wall - 1.5),
      p(side * 1.12, 2, wall - 1.5),
    ],
    w * 0.8,
    {
      to: to(0.3),
    },
  );
  g.strokeStyle = wood(0.22);
  for (const k of [0.25, 0.5, 0.75])
    draft(
      g,
      [
        p(side * 1.12 * k, 0, mix(peak, wall - 1.5, k)),
        p(side * 1.12 * k, back, mix(peak, wall - 1.5, k)),
      ],
      w * 0.5,
      { to: to(0.5) },
    );
  const front = [p(-half, 0), p(half, 0), p(half, 0, wall), p(0, 0, peak), p(-half, 0, wall)];
  shape(g, front, dark());
  const glow = g.createLinearGradient(...p(0, 0, peak), ...p(0, 0, 0));
  glow.addColorStop(0, rgb(WOOD, 0.05 * light));
  glow.addColorStop(1, rgb(WOOD, 0.16 * light));
  shape(g, front, glow);
  // Boards, faint.
  g.strokeStyle = wood(0.12);
  for (let h = 3; h < wall; h += 3)
    draft(g, [p(-half, 0, h), p(half, 0, h)], w * 0.4, { to: to(0.4) });
  g.strokeStyle = wood(1);
  draft(g, [p(-half, 0, 0), p(-half, 0, wall)], w, { to: to(0.05) });
  draft(g, [p(half, 0, 0), p(half, 0, wall)], w, { to: to(0.05) });
  draft(
    g,
    [p(-half * 1.12, 1, wall - 1.5), p(0, 1, peak + 0.4), p(half * 1.12, 1, wall - 1.5)],
    w * 1.25,
    {
      to: to(0.1),
    },
  );
  // The window: somebody is up.
  for (const x of [-13]) {
    const pane = [p(x - 4, 0, 7), p(x + 4, 0, 7), p(x + 4, 0, 15), p(x - 4, 0, 15)];
    shape(g, pane, rgb(LAMP, 0.5 * light * to(0.4)));
    g.strokeStyle = wood(1);
    draft(g, pane, w * 0.8, { closed: true, to: to(0.3) });
    draft(g, [p(x, 0, 7), p(x, 0, 15)], w * 0.5, { to: to(0.4) });
    draft(g, [p(x - 4, 0, 11), p(x + 4, 0, 11)], w * 0.5, { to: to(0.4) });
  }
  // A round window in the gable.
  const [gx, gy] = p(0, 0, 25.5);
  g.beginPath();
  g.ellipse(gx, gy, 2.4 * stage.wide, 2.2 * stage.wide, 0, 0, 7);
  g.lineWidth = w * 0.7;
  g.strokeStyle = wood(0.8 * to(0.5));
  g.stroke();
  // The doorway, full of light, and who stands in it.
  const hole = [p(-door, 0, up), p(door, 0, up), p(door, 0, up + high), p(-door, 0, up + high)];
  const inner = g.createLinearGradient(...p(0, 0, up + high), ...p(0, 0, up));
  inner.addColorStop(0, `rgb(255 214 150 / ${(open * light).toFixed(3)})`);
  inner.addColorStop(1, `rgb(255 240 212 / ${(open * light).toFixed(3)})`);
  shape(g, hole, inner);
  // The door swings in, on its left side.
  const a = open * 1.45;
  const [ex, ey] = [-door + 2 * door * Math.cos(a), -2 * door * Math.sin(a)];
  const leaf = [p(-door, 0, up), p(ex, ey, up), p(ex, ey, up + high), p(-door, 0, up + high)];
  g.save();
  g.beginPath();
  for (const [x, y] of hole) g.lineTo(x, y);
  g.closePath();
  g.clip();
  shape(g, leaf, `rgb(44 26 14 / ${light.toFixed(3)})`);
  g.strokeStyle = wood(0.9);
  draft(g, leaf, w * 0.7, { closed: true });
  const panel = (u: number, v: number): V2 => p(mix(-door, ex, u), mix(0, ey, u), up + high * v);
  for (const [v0, v1] of [
    [0.1, 0.45],
    [0.55, 0.9],
  ] as const)
    draft(g, [panel(0.2, v0), panel(0.8, v0), panel(0.8, v1), panel(0.2, v1)], w * 0.45, {
      closed: true,
    });
  g.restore();
  g.strokeStyle = rgb([255, 236, 208], light * to(0.2));
  draft(
    g,
    [
      p(-door - 0.7, 0, up),
      p(-door - 0.7, 0, up + high + 0.7),
      p(door + 0.7, 0, up + high + 0.7),
      p(door + 0.7, 0, up),
    ],
    w * 1.1,
  );
  // The porch: its boards, its steps, two posts and a small roof over the door.
  const [pw, step] = [11, 2.4];
  const floor = [p(-pw, 0, up), p(pw, 0, up), p(pw, deep, up), p(-pw, deep, up)];
  shape(g, floor, dark());
  shape(g, floor, rgb(LAMP, (0.16 + 0.3 * open) * light));
  shape(g, [p(-pw, deep, up), p(pw, deep, up), p(pw, deep), p(-pw, deep)], dark());
  g.strokeStyle = wood(0.95);
  draft(g, floor, w * 0.8, { closed: true, to: to(0.2) });
  draft(g, [p(-pw, deep, up), p(-pw, deep), p(pw, deep), p(pw, deep, up)], w * 0.7, {
    to: to(0.25),
  });
  for (const [k, h] of [
    [1, up * 0.66],
    [2, up * 0.33],
  ] as const) {
    const y = deep + step * k;
    const tread = [p(-walk, y - step, h), p(walk, y - step, h), p(walk, y, h), p(-walk, y, h)];
    shape(g, [...tread.slice(0, 2), p(walk, y, 0), p(-walk, y, 0)], dark());
    shape(g, tread, rgb(LAMP, (0.14 + 0.32 * open) * light));
    g.strokeStyle = wood(0.9);
    draft(g, tread, w * 0.7, { closed: true, to: to(0.3) });
    draft(g, [p(-walk, y, h), p(-walk, y, 0), p(walk, y, 0), p(walk, y, h)], w * 0.6, {
      to: to(0.35),
    });
  }
  within();
  // The lamp beside the door.
  const lamp = p(8.4, 1.2, up + 9.6);
  g.fillStyle = rgb([255, 250, 236], light);
  g.beginPath();
  g.ellipse(lamp[0], lamp[1], 0.95 * stage.wide, 1.25 * stage.wide, 0, 0, 7);
  g.fill();
  g.strokeStyle = wood(1);
  draft(g, [p(7.2, 1.2, up + 11.4), p(8.4, 1.2, up + 12.6), p(9.6, 1.2, up + 11.4)], w * 0.9);
  draft(g, [p(7.6, 1.2, up + 7.9), p(9.2, 1.2, up + 7.9)], w * 0.9);
  gleam(g, lamp, 9 * stage.wide, LAMP, 0.85 * light);
}
