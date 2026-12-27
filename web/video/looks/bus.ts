/** A school bus of blocks, drawn in the light everything else here is drawn in: it says school at a glance. */
import { blend, ink, onFace, shape } from './stand.ts';
import type { G, RGB, Spot, V2 } from './stand.ts';

const YELLOW: RGB = [255, 190, 44];
const DARK: RGB = [34, 20, 12];
const EDGE: RGB = [255, 232, 178];

/** In its own lengths: from tail (-) to nose (+), up from the road, and how wide. */
const BODY = { from: -0.5, to: 0.34, low: 0.055, high: 0.4, wide: 0.29 };
const NOSE = { from: 0.34, to: 0.5, low: 0.055, high: 0.235, wide: 0.26 };

/** `spot.at(1, 0, 0)` is one bus length towards its nose; its side with the words looks at us. */
export function drawBus(g: G, spot: Spot, light = 1): void {
  if (light <= 0) return;
  const w = Math.max(1.6, spot.unit * 0.011);
  g.save();
  g.globalAlpha *= light;
  g.lineJoin = 'round';
  // It stands on something.
  shape(g, [
    spot.at(-0.53, 0.19, 0),
    spot.at(0.53, 0.19, 0),
    spot.at(0.53, -0.19, 0),
    spot.at(-0.53, -0.19, 0),
  ]);
  g.fillStyle = 'rgb(0 0 0 / 0.5)';
  g.fill();
  for (const { from, to, low, high, wide } of [NOSE, BODY]) {
    const half = wide / 2;
    const face = (points: readonly V2[], tone: number): void => {
      const [a = [0, 0], b = [0, 0], c = [0, 0]] = points;
      // Seen from behind it is not there.
      if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) >= 0) return;
      shape(g, points);
      g.fillStyle = ink(blend(DARK, YELLOW, tone));
      g.fill();
      g.strokeStyle = ink(EDGE);
      g.lineWidth = w;
      g.stroke();
    };
    const [p, q, r, s] = [
      spot.at(from, half, high),
      spot.at(to, half, high),
      spot.at(to, -half, high),
      spot.at(from, -half, high),
    ];
    const [pl, ql, rl, sl] = [
      spot.at(from, half, low),
      spot.at(to, half, low),
      spot.at(to, -half, low),
      spot.at(from, -half, low),
    ];
    face([ql, rl, r, q], 0.56);
    face([sl, pl, p, s], 0.56);
    face([p, q, r, s], 0.82);
    face([pl, ql, q, p], 0.98);
  }
  // Its side, a thousand long, from the top of its body down.
  const half = BODY.wide / 2;
  const on = (x: number, down: number): V2 => spot.at(BODY.from + x, half, BODY.high - down);
  g.save();
  onFace(g, on(0, 0), on(0.001, 0), on(0, 0.001));
  g.fillStyle = ink([255, 246, 214]);
  for (let i = 0; i < 6; i++) g.fillRect(34 + i * 131, 38, 104, 104);
  g.fillStyle = ink(DARK);
  g.fillRect(0, 168, 840, 13);
  g.fillRect(0, 292, 840, 13);
  g.font = "800 104px 'Geist Variable'";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('SCHOOL BUS', 420, 240, 780);
  g.restore();
  for (const x of [-0.27, 0.31]) {
    const mid = spot.at(x, half, 0.062);
    const [side, up] = [spot.at(x + 0.066, half, 0.062), spot.at(x, half, 0.128)];
    g.save();
    onFace(g, mid, side, up);
    g.beginPath();
    g.arc(0, 0, 1, 0, 7);
    g.fillStyle = ink([20, 14, 14]);
    g.fill();
    g.restore();
    g.strokeStyle = ink(EDGE);
    g.lineWidth = w;
    g.stroke();
  }
  g.restore();
}
