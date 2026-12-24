/**
 * The sun, drawn in light: a disc that glows from its middle, a rim, a few strokes that follow
 * its roundness, and a crown of rays laid with a pen, which turns slowly.
 */
import { pen, through } from './hen.ts';
import { ink } from './stand.ts';
import type { G, V2 } from './stand.ts';

export interface Sun {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly t: number;
  /** How far its rays are out, 0 to 1 and a little over. */
  readonly rays?: number;
  readonly light?: number;
  /** 0 high in the day, 1 low over the land: redder. */
  readonly low?: number;
  /** Fewer and thicker rays, for a small one. */
  readonly plain?: boolean;
}

const beam = ((): OffscreenCanvasRenderingContext2D => {
  const g = new OffscreenCanvas(512, 512).getContext('2d');
  if (g === null) throw new Error('no 2d canvas');
  return g;
})();

/** The light in the air around it, to be laid over what is there already. */
export function sunAir(g: G, { x, y, r, t, light = 1, low = 0 }: Sun, reach = 7): void {
  if (light <= 0.002) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  const wide = r * reach;
  const air = g.createRadialGradient(x, y, r * 0.7, x, y, wide);
  air.addColorStop(0, ink([255, 168 - 34 * low, 62 - 26 * low], 0.62 * light));
  air.addColorStop(0.1, ink([255, 138 - 34 * low, 40 - 14 * low], 0.36 * light));
  air.addColorStop(0.3, ink([226, 92 - 16 * low, 26], 0.15 * light));
  air.addColorStop(0.6, ink([150, 52, 20], 0.05 * light));
  air.addColorStop(1, ink([120, 40, 20], 0));
  g.fillStyle = air;
  g.fillRect(x - wide, y - wide, wide * 2, wide * 2);
  g.restore();
  // Long soft beams, that turn the other way; each goes out with the distance.
  const size = 256;
  beam.globalCompositeOperation = 'source-over';
  beam.clearRect(0, 0, size * 2, size * 2);
  const beams = beam.createConicGradient(-t * 0.06, size, size);
  const many = 11;
  for (let i = 0; i < many; i++) {
    const at = (k: number): number => (i + k) / many;
    const much = 0.34 + 0.2 * Math.sin(i * 2.4) + 0.08 * Math.sin(t * 0.9 + i * 1.9);
    beams.addColorStop(at(0), 'rgb(255 160 70 / 0)');
    beams.addColorStop(at(0.4 + 0.12 * Math.sin(i * 5.1)), ink([255, 168, 76], much));
    beams.addColorStop(at(0.86 + 0.1 * Math.sin(i * 3.3)), 'rgb(255 160 70 / 0)');
  }
  beams.addColorStop(1, 'rgb(255 160 70 / 0)');
  beam.fillStyle = beams;
  beam.fillRect(0, 0, size * 2, size * 2);
  beam.globalCompositeOperation = 'destination-in';
  const fall = beam.createRadialGradient(size, size, (size / reach) * 0.9, size, size, size);
  fall.addColorStop(0, 'rgb(0 0 0 / 0.9)');
  fall.addColorStop(0.3, 'rgb(0 0 0 / 0.42)');
  fall.addColorStop(1, 'rgb(0 0 0 / 0)');
  beam.fillStyle = fall;
  beam.fillRect(0, 0, size * 2, size * 2);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = light;
  g.drawImage(beam.canvas, x - wide, y - wide, wide * 2, wide * 2);
  g.restore();
}

export function drawSun(
  g: G,
  { x, y, r, t, rays = 1, light = 1, low = 0, plain = false }: Sun,
): void {
  if (light <= 0.002 || r <= 0) return;
  g.save();
  g.globalAlpha *= light;
  const on = (a: number, k: number): V2 => [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k];
  // The rays: fine ones, long and short in turn, each breathing on its own.
  const many = plain ? 12 : 64;
  for (let i = 0; i < many; i++) {
    const a = (i / many) * Math.PI * 2 + t * 0.11;
    const kind = plain ? i % 2 : i % 4 === 0 ? 0 : i % 4 === 2 ? 1 : 2;
    const breath = 1 + 0.14 * Math.sin(t * 1.5 + i * 2.3) + 0.12 * Math.sin(i * 7.7);
    const from = plain ? 1.24 : 1.13;
    const out = (plain ? [0.62, 0.36] : [0.46, 0.3, 0.16])[kind] ?? 0;
    const long = out * breath * rays;
    if (long < 0.02) continue;
    const tone = [
      [255, 206 - 40 * low, 116 - 50 * low],
      [255, 160 - 30 * low, 60],
      [246, 118 - 20 * low, 34],
    ] as const;
    g.fillStyle = ink(tone[kind] ?? tone[0]);
    // The least bend, so they are strokes and not spokes.
    const bow = 0.012 * Math.sin(i * 1.7);
    pen(
      g,
      through([on(a, from), on(a + bow, from + long * 0.5), on(a, from + long)], false, 4),
      r * (plain ? 0.17 : ([0.05, 0.042, 0.034][kind] ?? 0)),
      { ends: 0.5 },
    );
  }
  const disc = g.createRadialGradient(x - r * 0.12, y - r * 0.18, 0, x, y, r);
  disc.addColorStop(0, ink([255, 244 - 24 * low, 206 - 70 * low]));
  disc.addColorStop(0.3, ink([255, 222 - 44 * low, 138 - 60 * low]));
  disc.addColorStop(0.66, ink([255, 172 - 48 * low, 58 - 14 * low]));
  disc.addColorStop(0.9, ink([250, 122 - 34 * low, 26]));
  disc.addColorStop(1, ink([236, 92 - 24 * low, 20]));
  g.fillStyle = disc;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  if (!plain) {
    // Strokes round its shaded side, as a pen would lay them on a ball.
    for (const [k, from, to, much] of [
      [0.86, 0.12, 1.72, 0.55],
      [0.72, 0.36, 1.42, 0.42],
      [0.58, 0.58, 1.14, 0.3],
      [0.86, 3.5, 4.3, 0.3],
    ] as const) {
      const points = Array.from({ length: 15 }, (_, i) => on(from + ((to - from) * i) / 14, k));
      g.fillStyle = ink([214, 62, 10], much);
      pen(g, points, r * 0.034, { ends: 0.45 });
    }
  }
  g.strokeStyle = ink([255, 230 - 30 * low, 164 - 60 * low]);
  g.lineWidth = Math.max(1.5, r * (plain ? 0.07 : 0.032));
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.stroke();
  g.restore();
}
