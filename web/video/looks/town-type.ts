/** The words of an "In this town" video, drawn on the picture itself: captions, address, sign, name. */
import { ADDRESS } from '../words.ts';
import type { Caption } from '../town-words.ts';
import { clamp } from './look.ts';
import type { Sight } from './town-ground.ts';
import type { Point } from './play.ts';
import type { Name } from './town-play.ts';

type G = CanvasRenderingContext2D;
const W = 1080;
const H = 1920;
const TYPE = "'Geist Variable'";
/** A school that closed, and our name: nothing else is this color. */
export const BLUE = '#7fd4ff';
const YELLOW = '#ffd34d';
const CREAM = '#ffe9c8';

/** Sets the type for what follows. `spacing` is in shares of the size. */
export function type(g: G, size: number, weight = 800, spacing = -0.03): void {
  g.font = `${String(weight)} ${size.toFixed(2)}px ${TYPE}`;
  g.letterSpacing = `${(size * spacing).toFixed(2)}px`;
}

/** Words with a dark edge and a soft shadow, their left end at `x`, on the line `y`. */
export function edged(g: G, text: string, x: number, y: number, size: number, color: string): void {
  g.save();
  g.lineJoin = 'round';
  g.lineWidth = size * 0.17;
  g.strokeStyle = 'rgb(5 6 9 / 0.94)';
  g.shadowColor = 'rgb(0 0 0 / 0.75)';
  g.shadowBlur = size * 0.22;
  g.shadowOffsetY = size * 0.05;
  g.strokeText(text, x, y);
  g.restore();
  g.fillStyle = color;
  g.fillText(text, x, y);
}

const WIDE = 820;
const SIZE = { least: 105, most: 130 };

/**
 * The caption of `t`, its middle at `middle` pixels: whole at once, and there the frame she begins it.
 * At the `end` the snow days have the blue of the closed schools on the map below them.
 */
export function drawCaption(
  g: G,
  captions: readonly Caption[],
  t: number,
  middle: number,
  end = false,
): void {
  const one = captions.findLast(({ from }) => t >= from - 1e-6);
  if (one === undefined || t >= one.to - 1e-6) return;
  g.save();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  type(g, 100);
  const texts = one.words.map(({ text }) => text);
  const snow = end && /\bsnow days?$/i.test(texts.join(' '));
  const size = Math.min(
    SIZE.most,
    Math.max(SIZE.least, (WIDE * 100) / g.measureText(texts.join(' ')).width),
  );
  type(g, size);
  // Its first frame is a little smaller: it lands with her voice.
  const grown = t - one.from < 1 / 30 - 1e-6 ? 0.94 : 1;
  g.translate(W / 2, middle);
  g.scale(grown, grown);
  let x = -g.measureText(texts.join(' ')).width / 2;
  const places = one.words.map(({ text, hot }) => {
    const at = x;
    x += g.measureText(`${text} `).width;
    return { text, hot, at };
  });
  // Every edge first, so none lies on the word before.
  for (const color of ['edge', 'fill'] as const) {
    for (const { text, hot, at } of places) {
      if (color === 'edge') edged(g, text, at, size * 0.36, size, 'rgb(0 0 0 / 0)');
      else {
        g.fillStyle = hot ? (snow ? BLUE : YELLOW) : '#fff';
        g.fillText(text, at, size * 0.36);
      }
    }
  }
  g.restore();
}

/** Where to find it: small, in the one place it always has. At the very end it is larger (`grown`, 0 to 1). */
export function drawAddress(g: G, grown = 0): void {
  const size = 44 + 16 * grown;
  g.save();
  g.textAlign = 'center';
  type(g, size, 700, -0.01);
  edged(g, ADDRESS, W / 2, 312, size, '#fff');
  g.restore();
}

/** The street map's credit, for as long as any of the map is there. */
export function drawCredit(g: G, credit: string, much: number): void {
  if (much <= 0) return;
  g.save();
  g.globalAlpha = 0.85 * clamp(much);
  g.textAlign = 'left';
  g.font = `400 23px ${TYPE}`;
  g.shadowColor = '#000';
  g.shadowBlur = 8;
  g.fillStyle = '#c4c4c4';
  g.fillText(credit, 24, H - 20);
  g.fillText(credit, 24, H - 20);
  g.restore();
}

/** A sign's place: the ground its posts stand on, and the zoom at which it has its size. */
export interface Post {
  readonly foot: Point;
  readonly deep: number;
  readonly scale: number;
}

/** Posts for a sign whose panel is to stand with its middle at `x`, `y` (picture pixels). */
export function postOf(sight: Sight, x: number, y: number): Post {
  const foot = sight.under(x, y + FOOT);
  return { foot, deep: sight.see(foot)[2], scale: sight.scale };
}
/** From the middle of the panel to the ground, in picture pixels at its own size. */
const FOOT = 275;

/** The town's sign: a panel of light on two posts, with its name and its state. */
export function drawSign(
  g: G,
  sight: Sight,
  post: Post,
  {
    town,
    state,
    light,
    plate,
  }: {
    town: string;
    state: string;
    light: number;
    plate?: { readonly text: string; readonly down: number } | undefined;
  },
): void {
  const [x, y, deep] = sight.see(post.foot);
  const k = (post.deep / Math.max(60, deep)) * (sight.scale / post.scale);
  if (light <= 0 || deep < 60 || k < 0.05) return;
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.globalAlpha = clamp(light);
  g.textAlign = 'center';
  type(g, 100, 800, -0.035);
  const name = Math.min(112, (590 * 100) / g.measureText(town).width);
  type(g, name, 800, -0.035);
  const wide = Math.max(380, g.measureText(town).width + 92);
  const high = name * 0.74 + 142;
  const top = -FOOT - high / 2;
  // What it throws on the ground and into the air.
  g.globalCompositeOperation = 'lighter';
  for (const [cy, rx, ry, much] of [
    [-FOOT, wide * 0.95, high * 1.5, 0.2],
    [0, wide * 0.7, 70, 0.26],
  ] as const) {
    g.save();
    g.translate(0, cy);
    g.scale(1, ry / rx);
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    glow.addColorStop(0, `rgb(255 206 140 / ${String(much)})`);
    glow.addColorStop(0.5, `rgb(255 206 140 / ${String(much * 0.35)})`);
    glow.addColorStop(1, 'rgb(255 206 140 / 0)');
    g.fillStyle = glow;
    g.fillRect(-rx, -rx, rx * 2, rx * 2);
    g.restore();
  }
  g.globalCompositeOperation = 'source-over';
  g.lineJoin = 'round';
  for (const side of [-1, 1]) {
    g.beginPath();
    g.roundRect(side * wide * 0.33 - 11, top + high - 6, 22, -top - high + 10, 4);
    g.fillStyle = '#2b2118';
    g.fill();
    g.strokeStyle = 'rgb(255 214 160 / 0.8)';
    g.lineWidth = 4;
    g.stroke();
  }
  if (plate !== undefined && plate.down > 0) {
    // It hangs from the panel's lower edge and swings down to face us.
    g.save();
    g.translate(0, top + high - 4);
    g.scale(1, plate.down);
    type(g, 58, 800, -0.02);
    const board = g.measureText(plate.text).width + 56;
    g.beginPath();
    g.roundRect(-board / 2, 0, board, 92, 16);
    g.fillStyle = '#ffd88f';
    g.fill();
    g.strokeStyle = 'rgb(255 240 214)';
    g.lineWidth = 5;
    g.stroke();
    g.fillStyle = '#17110c';
    g.fillText(plate.text, 0, 68);
    g.restore();
  }
  g.beginPath();
  g.roundRect(-wide / 2, top, wide, high, 34);
  g.fillStyle = '#17110c';
  g.fill();
  for (const [line, much] of [
    [30, 0.1],
    [18, 0.16],
    [7, 1],
  ] as const) {
    g.strokeStyle = `rgb(255 214 160 / ${String(much)})`;
    g.lineWidth = line;
    g.stroke();
  }
  g.beginPath();
  g.roundRect(-wide / 2 + 16, top + 16, wide - 32, high - 32, 22);
  g.strokeStyle = 'rgb(255 214 160 / 0.35)';
  g.lineWidth = 2.5;
  g.stroke();
  g.fillStyle = CREAM;
  g.shadowColor = 'rgb(255 196 120 / 0.8)';
  g.shadowBlur = 22;
  g.fillText(town, 0, top + 46 + name * 0.74);
  type(g, 46, 600, 0.01);
  g.fillStyle = 'rgb(255 226 186)';
  g.shadowBlur = 10;
  g.fillText(state, 0, top + high - 42);
  g.restore();
}

const NAME = { text: 'Snowlight', size: 196, spacing: -0.045, line: 560 };

/** Where the letters of our name stand at the end, in CSS pixels. */
export function nameBox(g: G): Name {
  g.save();
  type(g, NAME.size, 800, NAME.spacing);
  // The spacing after the last letter is not a part of the name.
  const wide = g.measureText(NAME.text).width - NAME.size * NAME.spacing;
  const small = g.measureText('o').actualBoundingBoxAscent;
  const high = g.measureText('l').actualBoundingBoxAscent;
  g.restore();
  const left = (W - wide - NAME.size * NAME.spacing) / 2;
  return {
    left: left / 3,
    right: (left + wide) / 3,
    top: (NAME.line - high) / 3,
    low: (NAME.line - small) / 3,
    line: NAME.line / 3,
  };
}

/**
 * Our name, what it is, and what the blue lights are: `t` seconds after the ending's cut. `small` is
 * how much of the two lines under the name stands.
 */
export function drawName(g: G, t: number, closed: string, small = 1): void {
  g.save();
  g.textAlign = 'center';
  type(g, NAME.size, 800, NAME.spacing);
  const grown = t < 1 / 30 - 1e-6 ? 0.96 : 1;
  g.save();
  g.translate(W / 2, NAME.line);
  g.scale(grown, grown);
  edged(g, NAME.text, 0, 0, NAME.size, BLUE);
  g.restore();
  g.globalAlpha = clamp(small);
  type(g, 45, 700, -0.015);
  edged(g, 'The chance of a snow day at your school', W / 2, 652, 45, '#fff');
  type(g, 38, 600, 0);
  const wide = g.measureText(closed).width;
  g.beginPath();
  g.arc(W / 2 - wide / 2 - 14, 1027, 10, 0, 7);
  g.fillStyle = BLUE;
  g.fill();
  edged(g, closed, W / 2 + 14, 1040, 38, '#e6ebef');
  g.restore();
}

/** How far down the still of a thumbnail is moved, so its type has the top. */
export const THUMB_DOWN = 150;

/**
 * The type of a thumbnail over a still: rows cut at " / ", those between stars large and yellow, the
 * others small and white. None is blue: that would say that snow closed the school. All of it
 * stands in the middle 3:4 the profile shows.
 */
export function drawThumbnail(g: G, words: string): void {
  const rows = words.split('/').map((row) => {
    const text = row.trim();
    const big = /^\*.+\*$/.test(text);
    return { text: text.replaceAll('*', ''), big };
  });
  g.save();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const sized = rows.map(({ text, big }) => {
    const spacing = big ? -0.05 : -0.035;
    type(g, 100, 800, spacing);
    const { width } = g.measureText(text);
    // One short word may be huge; the second large row leaves the first its place.
    const size = Math.min(big ? 372 : 104, (948 * 100) / width);
    return { text, big, spacing, size };
  });
  const tall = (all: typeof sized): number =>
    all.reduce((sum, { size, big }) => sum + size * (big ? 0.74 : 0.74) + (big ? 46 : 34), 0);
  // Never lower than the middle of the picture: there the thing itself stands.
  const press = Math.min(1, 600 / tall(sized.filter(({ big }) => big)));
  const set = sized.map((row) => ({ ...row, size: row.big ? row.size * press : row.size }));
  const end = 290 + tall(set) + 30;
  const shade = g.createLinearGradient(0, 0, 0, end + 130);
  shade.addColorStop(0, '#000');
  shade.addColorStop(end / (end + 130), 'rgb(0 0 0 / 0.97)');
  shade.addColorStop(1, 'rgb(0 0 0 / 0)');
  g.fillStyle = shade;
  g.fillRect(0, 0, W, end + 130);
  const low = g.createLinearGradient(0, H - 200, 0, H);
  low.addColorStop(0, 'rgb(0 0 0 / 0)');
  low.addColorStop(1, '#000');
  g.fillStyle = low;
  g.fillRect(0, H - 200, W, 200);
  let y = 290;
  for (const { text, big, size, spacing } of set) {
    type(g, size, 800, spacing);
    y += size * 0.74;
    g.fillStyle = big ? YELLOW : '#fff';
    g.fillText(text, 66 - (big ? size * 0.03 : 0), y);
    y += big ? 46 : 34;
  }
  g.restore();
}
