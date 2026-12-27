/**
 * The "In this town" video of the quake that stayed away (video/looks/town-quake.ts): every line has a
 * shot, what happens in it follows her words, only the schools that closed are blue, nothing breaks or
 * shakes fast, and the last picture is the first one again.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { mercator } from '../video/camera.ts';
import { WORD_LONG, writes } from '../video/looks/quake-recorder.ts';
import { LOOP, RIVER } from '../video/looks/quake-river.ts';
import { hopAt, pressAt } from '../video/looks/quake-things.ts';
import { sightOf } from '../video/looks/town-ground.ts';
import type { TownPlay } from '../video/looks/town-play.ts';
import { DAY, closes, coinAt, leapAt, momentsOf, quake } from '../video/looks/town-quake.ts';
import { phrases } from '../video/phrases.ts';
import { rehearsal } from '../video/spoken-voice.ts';
import { readTales } from '../video/stories.ts';
import { FPS } from '../video/story.ts';
import { BEAT, clockOf, lengthOf } from '../video/town-time.ts';
import { paced } from '../video/town-voice.ts';
import { readTown } from '../video/town-words.ts';

/** A canvas that is none, there before the pictures are loaded: it keeps its colors, words and corners. */
const { drawn, pen } = vi.hoisted(() => {
  const drawn = { colors: new Set<string>(), texts: [] as string[], spots: [] as string[] };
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
        if (name === 'fillText') return (text: string) => drawn.texts.push(text);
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

const tale = readTales().find(({ key }) => key === 'earthquake-prediction-new-madrid-mo-1990');
const block = tale?.inThisTown;
if (tale === undefined || block === undefined) throw new Error('the story is gone');
const facts = tale.facts.map(({ fact }) => fact).join(' ');

const told = readTown(block);
const seconds = lengthOf(block.bars);
const { words, cut: pause } = rehearsal(told.script.text);
const heard = { from: 0, to: pause.over, silences: [] };
const laid = paced(words, heard, told.ends, told.lines, seconds, block.pace);
const clock = clockOf(told.lines, block.bars, phrases(told.script, laid.words));
const at = momentsOf(clock);
const END = block.lines.length - 1;

const middle = { lat: 36.6051, lon: -89.5361 };
const hub = mercator(middle);
const meter = 1 / (40_075_017 * Math.cos((middle.lat * Math.PI) / 180));
const places = [[0, 0], [-4000, 300], [-3900, 380], [-3850, 420], [-3000, 900], [-2500, -14_000]]
  .map(([x = 0, y = 0]) => [hub[0] + x * meter, hub[1] + y * meter] as const); // prettier-ignore
const name = { left: 30, right: 330, top: 132, low: 152, line: 187 };

let play: TownPlay = {};
beforeAll(() => {
  play = quake({ heart: hub, hub, axis: 20, places, meter, clock, name });
});

/** Everything the play itself draws at `t`. */
function paint(t: number): { colors: string[]; texts: string[]; spots: string[] } {
  drawn.colors.clear();
  drawn.texts.length = 0;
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

describe('the shots of the quake', () => {
  it('are there for every line with a shot of its own, on the map or on a stage', () => {
    for (const { lines } of clock.shots) {
      const shot = play[lines[0] ?? -1];
      expect(shot, String(lines[0])).toBeDefined();
      expect((shot?.seat === undefined) !== (shot?.stage === undefined)).toBe(true);
    }
  });

  it('draw the same picture for the same second, whatever was drawn before', () => {
    for (const t of [0, 3.9, 5.4, 7.2, 9, 12, 14.8, 16.8, 18.5, 20.4, 23, seconds - 0.2]) {
      const first = paint(t);
      paint(12);
      expect(paint(t)).toEqual(first);
    }
  });

  it('show blue only on the schools that closed, and on the snow day at the end', () => {
    for (let t = 0; t < seconds; t += 0.1) {
      const blue = paint(t).colors.some(isBlue);
      const { line } = clock.now(t);
      if (line !== 6 && t < at.snow - 0.1) expect(blue, t.toFixed(1)).toBe(false);
    }
    expect(paint(at.snow + 0.3).colors.some(isBlue)).toBe(true);
    // The schools begin warm, and end blue.
    const blues = (t: number): number => paint(t).colors.filter(isBlue).length;
    expect(blues(cutOf(6))).toBeLessThan(blues(at.days));
  });
});

describe('what happens in them', () => {
  it('follows her words', () => {
    const order = [
      at.monday, at.tuesday, at.wednesday, at.pizza, at.town, at.state, at.year, at.big, at.said,
      at.even, at.closed, at.both, at.days, at.quake, at.noQuake, at.absent, at.sold, at.burgers,
      at.enough, at.slice, at.nobody, at.quakes, at.sticks, at.snow,
    ]; // prettier-ignore
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('gives the school one soft hop on each beat, from the beat on, and lands before the next', () => {
    expect(hopAt(-0.1)).toBe(0);
    for (const beat of [0, 1, 4]) {
      expect(hopAt(beat)).toBeCloseTo(0, 9);
      expect(hopAt(beat + 0.31)).toBeCloseTo(1, 2);
      expect(hopAt(beat + 0.9)).toBe(0);
      expect(pressAt(beat + 0.31)).toBe(0);
    }
    // Slow enough to be no flicker: never more than a third of its way from one picture to the next.
    const way = Array.from({ length: 200 }, (_, i) => hopAt(i / FPS / BEAT));
    way.slice(1).forEach((up, i) => {
      expect(Math.abs(up - (way[i] ?? 0))).toBeLessThan(0.34);
    });
  });

  it('leaves the houses next door where they are', () => {
    // On the beat and between two: what is drawn the same is the neighbors, the lawn and the board.
    const [low, high] = [paint(0.07), paint(0.07 + 0.31 * BEAT)];
    expect(low.texts).toEqual(high.texts);
    expect(low.spots).not.toEqual(high.spots);
  });

  it('lets the coin come down on its edge, turned the same way ever after', () => {
    expect(coinAt(0).up).toBe(1);
    expect(coinAt(1).up).toBeCloseTo(0, 9);
    expect(coinAt(2)).toEqual(coinAt(1));
    const ups = Array.from({ length: 50 }, (_, i) => coinAt(i / 49).up);
    expect(ups).toEqual([...ups].sort((a, b) => b - a));
    // Neither face looks at us: the rim does.
    expect(Math.abs(Math.cos(coinAt(1).turn))).toBeLessThan(0.45);
  });

  it('closes one school after another, the last as she says "both"', () => {
    const all = Array.from({ length: 6 }, (_, i) => closes(at.closed, cutOf(6), at.both, i, 6));
    expect(all).toEqual([...all].sort((a, b) => b - a));
    expect(closes(cutOf(6), cutOf(6), at.both, 0, 6)).toBe(0);
    expect(closes(at.both, cutOf(6), at.both, 5, 6)).toBeCloseTo(1, 9);
  });

  it('writes one word with the needle, crosses its t, and is back on the line', () => {
    expect(writes(0.9, 1, 2)).toEqual({ word: 0, cross: 0, air: 0 });
    expect(writes(2.1, 1, 2)).toEqual({ word: 1, cross: 1, air: 0 });
    const halves = writes(1.83, 1, 2);
    expect(halves.word).toBe(1);
    expect(halves.cross).toBe(0);
    expect(halves.air).toBeGreaterThan(0);
    expect(WORD_LONG).toBeGreaterThan(5);
  });
});

describe('what stands in the picture to be read', () => {
  it('is the date of the facts, with its weekday', () => {
    const date = new Date(`${DAY.slice(5)} 12:00 UTC`);
    const part = (options: Intl.DateTimeFormatOptions): string =>
      date.toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
    expect(part({ weekday: 'short' })).toBe(DAY.slice(0, 3));
    expect(facts).toContain(
      `on ${part({ weekday: 'long' })}, ${part({ month: 'long', day: 'numeric', year: 'numeric' })}`,
    );
    const real = play[3];
    expect(real?.plate?.(clock.now(at.year))).toMatchObject({ text: DAY });
    expect(real?.plate?.(clock.now(at.year + 0.6)).down).toBeCloseTo(1, 1);
    // What the sign says is not written a second time; the town's name, before it, is.
    expect(real?.written?.(clock.now(at.town))).toBe(true);
    expect(real?.written?.(clock.now(at.state))).toBe(false);
  });

  it('is nothing but the board, the coin, two days and the map: no name of a school or a person', () => {
    const texts = new Set<string>();
    for (let t = 0; t < seconds; t += 0.1) for (const text of paint(t).texts) texts.add(text);
    const letters = [...texts].filter((text) => text.length === 1).sort();
    expect(letters).toEqual([...new Set('MONDAY:EARTHQUAKESNOW')].sort());
    const [credit, ...rest] = [...texts].filter((text) => text.length > 1).sort((a, b) => b.length - a.length); // prettier-ignore
    expect(credit).toContain('OpenStreetMap');
    expect(rest.sort()).toEqual(['50', 'Mon', 'SCHOOL', 'Tue']);
  });

  it('leaves out of the captions what the coin and the needle say', () => {
    const written = (line: number, t: number): boolean | undefined =>
      play[line]?.written?.(clock.now(t));
    expect(written(5, at.big)).toBe(true);
    expect(written(5, at.even)).toBe(false);
    expect(written(7, at.quake)).toBe(true);
    expect(written(7, at.absent)).toBe(false);
  });

  it('has the whole board from the first picture on', () => {
    expect(paint(0).texts.join('')).toBe('SCHOOLMONDAY:EARTHQUAKE');
    expect(paint(3).texts.join('')).toBe('SCHOOLMONDAY:EARTHQUAKE');
  });

  it('takes the quake off the board letter by letter, and hangs the snow day there', () => {
    const board = (t: number): string => paint(t).texts.join('');
    expect(board(at.nobody)).toBe('MONDAY:EARTHQUAKE');
    const left = [0.1, 0.3, 0.5, 0.7, 1].map((later) => board(at.quakes + later).length);
    expect(left).toEqual([...left].sort((a, b) => b - a));
    expect(board(at.sticks + 0.3)).toBe('MONDAY:');
    // Before the last half second, which is the first picture's again.
    expect(board(Math.min(at.snow + 0.5, seconds - 0.51))).toBe('MONDAY:SNOWDAY');
  });

  it('lets no letter fall over her words or the count under them', () => {
    // Her words and the line of the count reach 370 from the middle of the picture at their widest.
    for (const [way, froms] of [
      [-1, [-216, -121, -24]],
      [1, [24, 121, 216]],
    ] as const) {
      for (const from of froms) {
        for (let age = 0.02; age < 0.82; age += 0.02) {
          const { x = 0, y = 0 } = leapAt(age, from, way, 3);
          // From the board's lower row down to where the words begin there is room for all of it.
          if (y > 60) expect(Math.abs(from + x), `${String(from)} at ${age.toFixed(2)} s`).toBeGreaterThan(430); // prettier-ignore
          expect(Math.abs(from + x)).toBeLessThan(500);
        }
      }
    }
  });
});

describe('the river', () => {
  it('is the real one: from the north down past the town, and around it', () => {
    expect(RIVER.length).toBeGreaterThan(50);
    expect(RIVER[0]?.[1]).toBeGreaterThan(RIVER.at(-1)?.[1] ?? 90);
    const nearest = (line: readonly (readonly [number, number])[]): number =>
      Math.min(...line.map(([lon, lat]) => Math.hypot((lon - middle.lon) * 89, (lat - middle.lat) * 111))); // prettier-ignore
    // Kilometers from the school at the town to the middle of the water.
    expect(nearest(LOOP)).toBeLessThan(4);
  });
});

describe('the end', () => {
  it('is the first picture again, where that stands', () => {
    const first = play[0]?.seat?.(clock.now(0));
    const end = play[END]?.seat?.(clock.now(seconds - 1 / FPS));
    if (first === undefined || end === undefined) throw new Error('no seat');
    expect(Math.abs(end.x - first.x)).toBeLessThan(12);
    expect(Math.abs(end.y - first.y)).toBeLessThan(12);
    const [last, start] = [paint(seconds - 1e-6), paint(0)];
    expect(last.texts).toEqual(start.texts);
    // Nearly every corner that the last picture draws is one of the first.
    const there = new Set(start.spots);
    expect(last.spots.length).toBeGreaterThan(300);
    expect(last.spots.filter((one) => there.has(one)).length / last.spots.length).toBeGreaterThan(0.9); // prettier-ignore
    expect(play[END]?.written?.(clock.now(seconds - 0.1))).toBe(false);
  });
});
