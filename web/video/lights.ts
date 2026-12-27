/**
 * The lights, drawn as the approved storm cards draw them (drawMarks in
 * pipeline/snowlight/social/cards/c/card.html, copied number for number): a wide halo that adds
 * up where schools stand close, then a plain core with a white center over it. A test holds the
 * two to each other.
 *
 * A light that has just come on pulses in once, on the site's own curve (map/glow/curves.ts).
 */
import { pulseAt } from '../src/map/glow/curves';
import type { Shown } from './record.ts';

/** Closed, then late. */
export const COLORS: readonly [readonly number[], readonly number[]] = [
  [127, 212, 255],
  [255, 196, 107],
];

/** A lit school's size (its core's radius): fewer schools, bigger lights. */
export function coreOf(count: number): number {
  return Math.min(11, Math.max(4.5, 17 - 2 * Math.log2(count)));
}

export interface Light {
  readonly x: number;
  readonly y: number;
  readonly status: Shown;
  /** Seconds since it came on; Infinity for one that does not pulse. */
  readonly age: number;
}

const sprites = new Map<string, OffscreenCanvas>();

/** A light's halo or core at `radius`, drawn once and kept: a frame has thousands of them. */
function sprite(kind: 'halo' | 'core', status: Shown, radius: number): OffscreenCanvas {
  const key = `${kind} ${String(status)} ${radius.toFixed(2)}`;
  let canvas = sprites.get(key);
  if (canvas !== undefined) return canvas;
  const side = Math.ceil(radius) * 2 + 2;
  canvas = new OffscreenCanvas(side, side);
  const g = canvas.getContext('2d');
  if (g === null) throw new Error('no 2d canvas');
  const rgb = COLORS[status];
  const color = rgb.join(' ');
  const c = side / 2;
  const fill = g.createRadialGradient(c, c, 0, c, c, radius);
  if (kind === 'halo') {
    fill.addColorStop(0, `rgb(${color} / 0.5)`);
    fill.addColorStop(0.3, `rgb(${color} / 0.2)`);
    fill.addColorStop(1, `rgb(${color} / 0)`);
  } else {
    fill.addColorStop(0, '#fff');
    fill.addColorStop(0.35, `rgb(${rgb.map((v) => Math.round((v + 510) / 3)).join(' ')})`);
    fill.addColorStop(0.7, `rgb(${color})`);
    fill.addColorStop(1, `rgb(${color} / 0)`);
  }
  g.fillStyle = fill;
  g.fillRect(0, 0, side, side);
  sprites.set(key, canvas);
  return canvas;
}

/** Draws `lights` with cores of `core` pixels. */
export function drawLights(
  g: CanvasRenderingContext2D,
  lights: readonly Light[],
  core: number,
): void {
  const shown = lights.map((light) => ({ ...light, pulse: pulseAt(light.age) }));
  const put = (kind: 'halo' | 'core', light: (typeof shown)[number], radius: number): void => {
    // Quarter pixels, so a pulse is smooth and the sprites stay few.
    const image = sprite(kind, light.status, Math.round(radius * 4) / 4);
    g.drawImage(image, light.x - image.width / 2, light.y - image.height / 2);
  };
  // The halos add up, so a city with a hundred schools closed glows white.
  g.globalCompositeOperation = 'lighter';
  for (const light of shown) {
    const reach = core * 4.6 * light.pulse.radius;
    // A light brighter than whole is drawn whole and once more by what is over.
    for (let left = light.pulse.intensity; left > 0.01; left -= 1) {
      g.globalAlpha = Math.min(1, left);
      put('halo', light, reach);
    }
  }
  // The cores last and plain, so schools close together stay apart and keep their color.
  g.globalCompositeOperation = 'source-over';
  for (const light of shown) {
    g.globalAlpha = Math.min(1, light.pulse.intensity);
    put('core', light, core * light.pulse.radius);
  }
  g.globalAlpha = 1;
}
