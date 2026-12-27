/**
 * The "In this town" video of the snowman (video/looks/town-snowman.ts): every line that needs a
 * shot has one, what happens in them follows her words, the day and the letter are the facts' own,
 * nothing is blue before the schools are closed, and the last picture leads into the first.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { mercator } from '../video/camera.ts';
import { COUNTY } from '../video/looks/jefferson.ts';
import { MARKS } from '../video/looks/snow-rooms.ts';
import { bodyOf } from '../video/looks/snowman.ts';
import { flatPut } from '../video/looks/sweets.ts';
import { sightOf } from '../video/looks/town-ground.ts';
import type { TownPlay } from '../video/looks/town-play.ts';
import { DAY, closes, dotsOf, lateBalls, momentsOf, snowman } from '../video/looks/town-snowman.ts';
import { phrases } from '../video/phrases.ts';
import { rehearsal } from '../video/spoken-voice.ts';
import { readTales } from '../video/stories.ts';
import { FPS } from '../video/story.ts';
import { clockOf, lengthOf } from '../video/town-time.ts';
import { paced } from '../video/town-voice.ts';
import { readTown } from '../video/town-words.ts';

/** A canvas that is none, there before the pictures are loaded: it keeps its colors and its words. */
const { drawn, pen } = vi.hoisted(() => {
  const drawn = { colors: new Set<string>(), texts: new Set<string>(), spots: [] as string[] };
  const canvas = { width: 1080, height: 1920 };
  function pen(): CanvasRenderingContext2D {
    const kept: Record<string, unknown> = { canvas, globalAlpha: 1 };
    const gradient = {
      addColorStop: (_: number, color: string) => {
        drawn.colors.add(color);
      },
    };
    return new Proxy(kept, {
      get: (own, name: string) => {
        if (name in own) return own[name];
        if (name.startsWith('create')) return () => gradient;
        if (name === 'measureText') return (text: string) => ({ width: text.length * 30 });
        if (name === 'lineTo')
          return (x: number, y: number) => drawn.spots.push(`${x.toFixed(0)} ${y.toFixed(0)}`);
        if (name === 'fillText') return (text: string) => drawn.texts.add(text);
        return () => undefined;
      },
      set: (own, name: string, value: unknown) => {
        if ((name === 'fillStyle' || name === 'strokeStyle') && typeof value === 'string')
          drawn.colors.add(value);
        own[name] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
  }
  globalThis.OffscreenCanvas = class {
    getContext = pen;
  } as unknown as typeof OffscreenCanvas;
  return { drawn, pen };
});

const tale = readTales().find(({ key }) => key === 'build-a-snowman-jefferson-county-wv-2020');
const block = tale?.inThisTown;
if (tale === undefined || block === undefined) throw new Error('the story is gone');
const facts = tale.facts.map(({ fact }) => fact).join(' ');

const told = readTown(block);
const seconds = lengthOf(block.bars);
const { words, cut } = rehearsal(told.script.text);
const laid = paced(words, { from: 0, to: cut.over, silences: [] }, told.ends, told.lines, seconds);
const clock = clockOf(told.lines, block.bars, phrases(told.script, laid.words));
const at = momentsOf(clock);

const middle = { lat: 39.32, lon: -77.85 };
const hub = mercator(middle);
const meter = 1 / (40_075_017 * Math.cos((middle.lat * Math.PI) / 180));
const places = [
  [0, 0],
  [-6000, 4000],
  [5000, -3000],
].map(([x = 0, y = 0]) => [hub[0] + x * meter, hub[1] + y * meter] as const);
const name = { left: 30, right: 330, top: 132, low: 152, line: 187 };

let play: TownPlay = {};
beforeAll(() => {
  play = snowman({ heart: hub, hub, axis: 20, places, meter, clock, name });
});

/** Everything the play itself draws at `t`. */
function paint(t: number): { colors: string[]; texts: string[]; spots: string[] } {
  drawn.colors.clear();
  drawn.texts.clear();
  drawn.spots.length = 0;
  const now = clock.now(t);
  const shot = play[now.line];
  if (shot === undefined) throw new Error(`nothing is drawn for line ${String(now.line)}`);
  const seat = shot.seat?.(now);
  const stage = shot.stage?.(now);
  const size = seat === undefined ? 0 : 512 * 2 ** seat.zoom;
  const eye =
    seat !== undefined
      ? { ...seat, size, scale: meter * size }
      : stage !== undefined
        ? { ...stage, size: stage.scale }
        : null;
  if (eye === null) throw new Error('a shot stands on nothing');
  const { room, ground, scale, bearing } = sightOf(eye);
  const frame = { t, g: pen(), room, ground, scale, bearing, floor: () => ({}) as Path2D };
  shot.draw(frame, now);
  shot.over?.(frame, now);
  return { colors: [...drawn.colors], texts: [...drawn.texts], spots: [...drawn.spots] };
}
/** Whether a color is of the blue that says closed, or near it. */
const isBlue = (color: string): boolean => {
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  const [r = 0, , b = 0] =
    hex === null
      ? [...color.matchAll(/[\d.]+/g)].map(([part]) => Number(part))
      : hex.slice(1).map((part) => parseInt(part, 16));
  return b > r + 45;
};
const cutOf = (line: number): number =>
  clock.shots.find(({ lines }) => lines[0] === line)?.from ?? -1;

describe('the shots of the snowman', () => {
  it('are there for every line with a shot of its own, on the map or on a stage', () => {
    for (const { lines, scene } of clock.shots) {
      const shot = play[lines[0] ?? -1];
      expect(shot, String(lines[0])).toBeDefined();
      if (scene !== 'play') continue;
      expect((shot?.seat === undefined) !== (shot?.stage === undefined)).toBe(true);
    }
  });

  it('draw the same picture for the same second, whatever was drawn before', () => {
    for (const t of [0, 3.2, 5, 7, 9, 11.5, 14, 17, 18.8, 21, 24, seconds - 0.1]) {
      const first = paint(t);
      paint(16.2);
      expect(paint(t)).toEqual(first);
    }
  });

  it('draw every frame with numbers that are numbers', () => {
    for (let i = 0; i < seconds * FPS; i += 3) {
      const { colors, spots } = paint(i / FPS);
      expect([...colors, ...spots].filter((one) => /NaN|Infinity|undefined/.test(one))).toEqual([]);
    }
  });

  it('show blue on the schools of the window once they close, and nowhere else', () => {
    for (let t = 0; t < seconds; t += 0.1) {
      if (t >= at.online && t < cutOf(7)) continue;
      expect(paint(t).colors.filter(isBlue), t.toFixed(1)).toEqual([]);
    }
    expect(paint(cutOf(6) + 0.02).colors.filter(isBlue)).toEqual([]);
    expect(paint(at.snow).colors.some(isBlue)).toBe(true);
  });
});

describe('what happens in them', () => {
  it('follows her words', () => {
    const order = [
      at.homework, at.snowman, at.carrot, at.extra, at.credit, at.late, at.work, at.melts, at.turned,
      at.puddle, at.county, at.state, at.year, at.online, at.school, at.got, at.snow, at.free,
      at.letter, at.go, at.build, at.stands, at.growing, at.can, at.wait, at.again, at.grade,
      at.cannot, at.puddles, at.only, at.days,
    ]; // prettier-ignore
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('makes the late one a head shorter on "work", and leaves only the hat on "melts"', () => {
    expect(lateBalls(cutOf(2), at)).toBe(3);
    expect(lateBalls(at.melts - 0.05, at)).toBeCloseTo(2, 1);
    expect(lateBalls(at.melts + 0.2, at)).toBeCloseTo(0, 6);
    const put = flatPut(540, 900, 600, 80, 0);
    const high = (balls: number): number => 900 - bodyOf(put, { t: 0, balls }).crown[1];
    expect(high(2)).toBeLessThan(high(3) * 0.85);
    expect(high(0)).toBeLessThan(high(2) * 0.4);
  });

  it('closes one school after another', () => {
    const all = Array.from({ length: 16 }, (_, i) => closes(at.got, at.online, at.snow, i, 16));
    expect(all).toEqual([...all].sort((a, b) => b - a));
    expect(closes(at.online, at.online, at.snow, 0, 16)).toBe(0);
    expect(closes(at.snow, at.online, at.snow, 15, 16)).toBeCloseTo(1, 9);
  });

  it('stacks the three dots from the ground up, the last as she says what they are', () => {
    const dots = dotsOf(at);
    expect(dots.map(({ up }) => up)).toEqual([0, 1, 2]);
    for (const { goes, lands } of dots) expect(lands).toBeGreaterThan(goes + 0.3);
    expect(dots.map(({ lands }) => lands)).toEqual([...dots].map(({ lands }) => lands).sort((a, b) => a - b)); // prettier-ignore
    expect(Math.abs((dots.at(-1)?.lands ?? 0) - at.stands)).toBeLessThan(0.2);
  });
});

describe('what stands in the picture to be read', () => {
  it('is the day of the facts, with its weekday', () => {
    const date = new Date(`${DAY.slice(5)} 12:00 UTC`);
    const part = (options: Intl.DateTimeFormatOptions): string =>
      date.toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
    expect(part({ weekday: 'short' })).toBe(DAY.slice(0, 3));
    expect(facts).toContain(
      `on ${part({ weekday: 'long' })}, ${part({ month: 'long', day: 'numeric' })}, 2020`,
    );
    expect(date.toISOString().slice(0, 10)).toBe(tale.date);
  });

  it('is the letter in its own last words', () => {
    expect(facts).toContain('but for tomorrow\u2026go build a snowman.');
    const { texts } = paint(at.letter);
    expect(texts).toEqual(expect.arrayContaining(['for tomorrow', 'go build a snowman.']));
  });

  it('is nothing else but the homework, its grades and the years at the door', () => {
    const texts = new Set<string>();
    for (let t = 0; t < seconds; t += 0.1) for (const text of paint(t).texts) texts.add(text);
    expect([...texts].sort()).toEqual(
      [
        'HOMEWORK',
        '+5',
        '+10',
        'A',
        'for tomorrow',
        'go build a snowman.',
        ...MARKS.map(({ year }) => year),
        '2020',
      ].sort(),
    );
    const real = play[4];
    expect(real?.plate?.(clock.now(at.year + 0.4))).toMatchObject({ text: DAY });
    expect(real?.plate?.(clock.now(at.county)).down).toBe(0);
    // What the sign and its plate say is not written a second time.
    expect(real?.written?.(clock.now(cutOf(4)))).toBe(true);
    expect(real?.written?.(clock.now(at.county))).toBe(false);
  });

  it('is the county as large as it is, with its middle inside', () => {
    const wide = 111.2 * Math.cos((middle.lat * Math.PI) / 180);
    const ring = COUNTY.map(([lon, lat]) => [lon * wide, lat * 111.2] as const);
    const twice = ring.reduce((sum, [x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length] ?? [0, 0];
      return sum + x * ny - nx * y;
    }, 0);
    // 212 square miles, water and all.
    expect(Math.abs(twice) / 2).toBeGreaterThan(535);
    expect(Math.abs(twice) / 2).toBeLessThan(560);
    const inside = COUNTY.filter(([ax, ay], i) => {
      const [bx, by] = COUNTY[(i + 1) % COUNTY.length] ?? [0, 0];
      return ay > middle.lat !== by > middle.lat && middle.lon < ax + ((middle.lat - ay) / (by - ay)) * (bx - ax); // prettier-ignore
    });
    expect(inside.length % 2).toBe(1);
  });
});

describe('the end', () => {
  it('puts the snowman where the first picture has it', () => {
    const first = play[0]?.seat?.(clock.now(0));
    const end = play[10]?.seat?.(clock.now(seconds - 1 / 30));
    if (first === undefined || end === undefined) throw new Error('no seat');
    expect(Math.abs(end.x - first.x)).toBeLessThan(12);
    expect(Math.abs(end.y - first.y)).toBeLessThan(12);
    const [last, start] = [paint(seconds - 1e-4).spots, new Set(paint(0).spots)];
    expect(last.length).toBeGreaterThan(400);
    expect(last.filter((one) => start.has(one)).length / last.length).toBeGreaterThan(0.9);
  });

  it('leaves the last words of the opening behind with it', () => {
    expect(play[1]?.written?.(clock.now(cutOf(1)))).toBe(false);
    expect(play[1]?.written?.(clock.now(at.carrot))).toBe(true);
  });

  it('writes our name once', () => {
    expect(play[10]?.written?.(clock.now(cutOf(10)))).toBe(false);
    expect(play[10]?.written?.(clock.now(at.cannot))).toBe(true);
    expect(play[10]?.written?.(clock.now(at.days))).toBe(true);
  });
});
