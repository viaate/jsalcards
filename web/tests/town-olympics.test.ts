/**
 * The "In this town" video of the Olympics (video/looks/town-olympics.ts): every line that needs a
 * shot has one, what happens in them follows her words, the page has the paper's own words, nothing
 * is blue but the school while it is closed, and the last picture leads into the first.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { mercator } from '../video/camera.ts';
import { SLIDE, slideAt } from '../video/looks/olympic-things.ts';
import { sightOf } from '../video/looks/town-ground.ts';
import { RUN, momentsOf, olympics, runAt } from '../video/looks/town-olympics.ts';
import type { TownPlay } from '../video/looks/town-play.ts';
import { JUMP, flightAt, floorAt, posed, waysOf } from '../video/looks/winter-games.ts';
import { phrases } from '../video/phrases.ts';
import { rehearsal } from '../video/spoken-voice.ts';
import { readTales } from '../video/stories.ts';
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

const tale = readTales().find(({ key }) => key === 'olympics-lake-placid-ny-1980');
const block = tale?.inThisTown;
if (tale === undefined || block === undefined) throw new Error('the story is gone');
const facts = tale.facts.map(({ fact }) => fact).join(' ');

const told = readTown(block);
const seconds = lengthOf(block.bars);
const { words, cut } = rehearsal(told.script.text);
const laid = paced(words, { from: 0, to: cut.over, silences: [] }, told.ends, told.lines, seconds);
const clock = clockOf(told.lines, block.bars, phrases(told.script, laid.words));
const at = momentsOf(clock);

const middle = { lat: 44.28, lon: -73.98 };
const hub = mercator(middle);
const meter = 1 / (40_075_017 * Math.cos((middle.lat * Math.PI) / 180));
const name = { left: 30, right: 330, top: 132, low: 152, line: 187 };

let play: TownPlay = {};
beforeAll(() => {
  play = olympics({ heart: hub, hub, axis: 20, places: [hub], meter, clock, name });
});

/** Everything the play itself draws at `t`. */
function paint(t: number): { colors: string[]; texts: string[]; spots: string[] } {
  drawn.colors.clear();
  drawn.texts.clear();
  drawn.spots.length = 0;
  const now = clock.now(t);
  const shot = play[now.line];
  if (shot === undefined) return { colors: [], texts: [], spots: [] };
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
  const [r = 0, , b = 0] = [...color.matchAll(/[\d.]+/g)].map(([part]) => Number(part));
  return b > r + 45;
};
const cutOf = (line: number): number =>
  clock.shots.find(({ lines }) => lines[0] === line)?.from ?? -1;

describe('the shots of the Olympics', () => {
  it('are there for every line with a shot of its own, on the map or on a stage', () => {
    for (const { lines, scene } of clock.shots) {
      if (scene !== 'play') continue;
      const shot = play[lines[0] ?? -1];
      expect(shot, String(lines[0])).toBeDefined();
      expect((shot?.seat === undefined) !== (shot?.stage === undefined)).toBe(true);
    }
  });

  it('draw the same picture for the same second, whatever was drawn before', () => {
    for (const t of [0, 1.7, 4, 5.8, 8, 14, 16.4, 18, 20, 21.7, 24]) {
      const first = paint(t);
      paint(21);
      expect(first.spots.length, String(t)).toBeGreaterThan(0);
      expect(paint(t)).toEqual(first);
    }
  });

  it('draw nothing blue, and turn only the closed school blue', () => {
    for (let t = 0; t < seconds; t += 0.1) {
      expect(paint(t).colors.filter(isBlue), t.toFixed(1)).toEqual([]);
    }
    const shut = Object.keys(play).filter((line) => play[Number(line)]?.closed !== undefined);
    expect(shut).toEqual(['7']);
    expect(play[7]?.closed?.(clock.now(cutOf(7)))).toBe(0);
    expect(play[7]?.closed?.(clock.now(at.five))).toBeGreaterThan(0);
    expect(play[7]?.closed?.(clock.now(cutOf(8) - 0.1))).toBe(1);
  });
});

describe('what happens in them', () => {
  it('follows her words', () => {
    const order = [at.torch, at.curls, at.classrooms, at.five, at.two, at.paper, at.gold];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('has somebody in the air in the first picture, and lets him down on the ground', () => {
    const first = runAt(RUN.slides + 0.46);
    expect(first).toBeGreaterThan(JUMP.table);
    expect(flightAt(first)).toBeGreaterThan(20);
    expect(flightAt(JUMP.land)).toBe(0);
    // He leaves the jump where it ends, and has no jerk there.
    expect(flightAt(JUMP.table)).toBeCloseTo(floorAt(JUMP.table), 6);
    expect(flightAt(JUMP.table + 1e-4)).toBeCloseTo(flightAt(JUMP.table), 2);
    const way = Array.from({ length: 80 }, (_, i) => runAt(i / 20));
    expect(way).toEqual([...way].sort((a, b) => a - b));
  });

  it('goes down on the slide, from its top to the snow', () => {
    expect(slideAt(0)[2]).toBeCloseTo(SLIDE.high + 0.1, 1);
    expect(slideAt(1.1)[2]).toBeCloseTo(0, 1);
  });

  it('keeps a room inside a room right: what is ahead, aside and up stand square on each other', () => {
    for (const ways of [waysOf(0.7), waysOf(-1.2, 0.8), waysOf(2.4, -0.3, 0.5)]) {
      const dot = (a: readonly number[], b: readonly number[]): number =>
        a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0);
      const [a, b, c] = ways;
      for (const [one, two] of [[a, b], [b, c], [c, a]] as const) expect(dot(one, two)).toBeCloseTo(0, 9); // prettier-ignore
      for (const one of ways) expect(dot(one, one)).toBeCloseTo(1, 9);
    }
    const room = {
      cast: (x: number, y: number, h: number) => [x, y, h] as const,
      eye: [3, 4, 5] as const,
    };
    const own = posed(room, [1, 1, 1], waysOf(0));
    expect(own.cast(1, 2, 3)).toEqual([2, 3, 4]);
    expect(own.eye).toEqual([2, 3, 4]);
  });

  it('turns the board over the classroom on that word', () => {
    expect(paint(at.classrooms - 0.1).texts).toContain('ENGLISH');
    expect(paint(at.classrooms - 0.1).texts).not.toContain('NEWS');
    expect(paint(at.classrooms + 0.45).texts).toContain('NEWS');
    expect(paint(at.classrooms + 0.45).texts).not.toContain('ENGLISH');
  });

  it('counts the weeks: one at the cut, and five before the next one', () => {
    const weeks = (t: number): number =>
      paint(t).texts.filter((text) => text.startsWith('WEEK')).length;
    expect(weeks(cutOf(7) + 0.02)).toBe(1);
    expect(weeks(cutOf(8) - 0.05)).toBe(5);
    const counted = Array.from({ length: 18 }, (_, i) => weeks(cutOf(7) + 0.02 + i * 0.1));
    expect(counted).toEqual([...counted].sort((a, b) => a - b));
  });
});

describe('what stands in the picture to be read', () => {
  it('is the page of that day with its own words, once she says who said it', () => {
    expect(paint(at.paper - 0.2).texts).not.toContain('Feb 16, 1980');
    const page = paint(at.paper + 0.5).texts;
    expect(page).toContain('Feb 16, 1980');
    const says = page.filter((text) => /[“”]/.test(text)).join(' ');
    expect(says).toBe('“only two days at Christmas”');
    expect(facts).toContain(says.slice(1, -1));
    expect(tale.sources.some((source) => JSON.stringify(source).includes('1980-02-16'))).toBe(true);
  });

  it('is nothing else but the pass, the way there, the room, the weeks and the places', () => {
    const texts = new Set<string>();
    for (let t = 0; t < seconds; t += 0.1) for (const text of paint(t).texts) texts.add(text);
    expect([...texts].sort()).toEqual(
      [
        '1',
        '2',
        '3',
        'ENGLISH',
        'Feb 16, 1980',
        'HALL PASS',
        'NEWS',
        'RESTROOM',
        'WEEK 1',
        'WEEK 2',
        'WEEK 3',
        'WEEK 4',
        'WEEK 5',
        'at Christmas”',
        '“only two days',
      ].sort(),
    );
  });
});

describe('the end', () => {
  it('leads back to where the first picture has the jump and the one who flies', () => {
    const first = play[0]?.seat?.(clock.now(0));
    const end = play[10]?.seat?.(clock.now(seconds - 1 / 30));
    if (first === undefined || end === undefined) throw new Error('no seat');
    expect(Math.abs(end.x - first.x)).toBeLessThan(12);
    expect(Math.abs(end.y - first.y)).toBeLessThan(12);
    const [last, start] = [paint(seconds - 1e-4).spots, new Set(paint(0).spots)];
    expect(last.length).toBeGreaterThan(1000);
    expect(last.filter((one) => start.has(one)).length / last.length).toBeGreaterThan(0.9);
  });

  it('lets nothing of the story cross our name, neither the medal nor the one who flies', () => {
    // The name's letters stand from 430 down to 560. The medal comes down from behind them in the first
    // third of a second, cut off at their feet; from then on it hangs.
    for (let t = cutOf(10) + 0.34; t < seconds - 0.5; t += 1 / 30) {
      const over = paint(t).spots.filter((spot) => {
        const [x = 0, y = 0] = spot.split(' ').map(Number);
        return x > 80 && x < 1000 && y > 430 && y < 540;
      });
      expect(over, t.toFixed(2)).toEqual([]);
    }
  });

  it('writes our name once', () => {
    expect(play[10]?.written?.(clock.now(cutOf(10)))).toBe(false);
    expect(play[10]?.written?.(clock.now(clock.said("can't", 10)))).toBe(true);
  });
});
