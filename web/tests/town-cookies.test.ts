/**
 * The "In this town" video of the cookies (video/looks/town-cookies.ts): every line that needs a
 * shot has one, what happens in them follows her words, the days and the note are the facts' own,
 * nothing is blue before the schools are closed, and the last picture leads into the first.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { mercator } from '../video/camera.ts';
import { LETS_GO, shoved, speedOf } from '../video/looks/cookie-things.ts';
import { NOTE } from '../video/looks/parcel.ts';
import { besides } from '../video/looks/snowfall.ts';
import { TIERS, edgeOf } from '../video/looks/sweets.ts';
import {
  DAYS,
  LEFT,
  closes,
  cookies,
  keeps,
  lateBy,
  momentsOf,
  peeks,
  weighs,
} from '../video/looks/town-cookies.ts';
import { sightOf } from '../video/looks/town-ground.ts';
import type { TownPlay } from '../video/looks/town-play.ts';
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

const tale = readTales().find(({ key }) => key === 'cookie-bribe-duluth-mn-2024');
const block = tale?.inThisTown;
if (tale === undefined || block === undefined) throw new Error('the story is gone');
const facts = tale.facts.map(({ fact }) => fact).join(' ');

const told = readTown(block);
const seconds = lengthOf(block.bars);
const { words, cut } = rehearsal(told.script.text);
const laid = paced(words, { from: 0, to: cut.over, silences: [] }, told.ends, told.lines, seconds);
const clock = clockOf(told.lines, block.bars, phrases(told.script, laid.words));
const at = momentsOf(clock);

const middle = { lat: 46.8, lon: -92.12 };
const hub = mercator(middle);
const meter = 1 / (40_075_017 * Math.cos((middle.lat * Math.PI) / 180));
const places = [
  [0, 0],
  [-9000, 7000],
  [8000, -6000],
].map(([x = 0, y = 0]) => [hub[0] + x * meter, hub[1] + y * meter] as const);
const name = { left: 30, right: 330, top: 132, low: 152, line: 187 };

let play: TownPlay = {};
beforeAll(() => {
  play = cookies({ heart: hub, hub, axis: 20, places, meter, clock, name });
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

describe('the shots of the cookies', () => {
  it('are there for every line with a shot of its own, on the map or on a stage', () => {
    for (const { lines, scene } of clock.shots) {
      const shot = play[lines[0] ?? -1];
      expect(shot, String(lines[0])).toBeDefined();
      if (scene !== 'play') continue;
      expect((shot?.seat === undefined) !== (shot?.stage === undefined)).toBe(true);
    }
  });

  it('draw the same picture for the same second, whatever was drawn before', () => {
    for (const t of [0, 4, 7, 10.9, 14, 17, 19.6, 22, 25, 28]) {
      const first = paint(t);
      paint(29.9);
      expect(paint(t)).toEqual(first);
    }
  });

  it('show nothing blue before the real snow day, and then the blue of a closed school', () => {
    for (let t = 0; t < cutOf(3) + 0.7; t += 0.1) {
      expect(paint(t).colors.filter(isBlue), t.toFixed(1)).toEqual([]);
    }
    for (const line of [0, 1, 2]) expect(play[line]?.closed).toBeUndefined();
    expect(paint(at.year + 0.3).colors.some(isBlue)).toBe(true);
    // The next morning begins warm, and ends with every school blue.
    expect(paint(cutOf(7) + 0.1).colors.filter(isBlue)).toEqual([]);
    expect(paint(at.both + 0.1).colors.some(isBlue)).toBe(true);
    // The scale, the box and the note have none of it.
    for (const t of [16.5, 22, 25]) expect(paint(t).colors.filter(isBlue)).toEqual([]);
  });
});

describe('what happens in them', () => {
  it('follows her words', () => {
    const order = [
      at.price, at.one, at.two, at.summer, at.wedding, at.cake, at.duluth, at.state, at.year,
      at.sent, at.boss, at.cookies, at.note, at.could, at.bribe, at.none, at.again, at.notThem,
      at.them, at.but, at.not, at.either, at.doesnt, at.take, at.sweet, at.only, at.predicts, at.days,
    ]; // prettier-ignore
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('puts the clock two hours on for two cookies, one hour for each', () => {
    expect(lateBy(cutOf(1), at)).toBe(0);
    expect(lateBy(at.two, at)).toBeCloseTo(60, 6);
    expect(lateBy(cutOf(2) - 1 / 30, at)).toBeCloseTo(120, 0);
  });

  it('closes one school after another, the last as the line ends', () => {
    const all = Array.from({ length: 29 }, (_, i) => closes(at.again, at.none, at.both, i, 29));
    expect(all).toEqual([...all].sort((a, b) => b - a));
    expect(closes(at.none, at.none, at.both, 0, 29)).toBe(0);
    expect(closes(at.both, at.none, at.both, 28, 29)).toBeCloseTo(1, 9);
  });

  it('says "snow day" under the day on Tuesday as on Monday, once the first school is shut', () => {
    expect(paint(cutOf(7) + 0.5).texts).toContain(DAYS.again);
    expect(paint(at.none - 0.05).texts).not.toContain('snow day');
    expect(paint(at.none + 0.1).texts).toEqual(expect.arrayContaining([DAYS.again, 'snow day']));
  });

  it('shuts the box once, and keeps it shut long enough to be no flicker', () => {
    const from = cutOf(9);
    const opens = Array.from({ length: Math.floor((cutOf(10) - from) * FPS) }, (_, i) => peeks(from + i / FPS, from, at).open); // prettier-ignore
    const shut = opens.flatMap((open, i) => (open < 0.01 ? [i] : []));
    expect(shut.length).toBeGreaterThanOrEqual(8);
    expect((shut.at(-1) ?? 0) - (shut[0] ?? 0)).toBe(shut.length - 1);
  });

  it('has fewer cookies in the box at each look, and never changes them while it is open', () => {
    const from = cutOf(9);
    let last = peeks(from, from, at);
    expect(last).toMatchObject({ look: 0, open: 1 });
    for (let t = from; t < cutOf(10); t += 1 / 60) {
      const now = peeks(t, from, at);
      if (now.look !== last.look) expect(now.open).toBeLessThan(0.05);
      last = now;
    }
    expect(last).toMatchObject({ look: LEFT.length - 1, open: 1 });
    const count = (look: number): number =>
      Array.from({ length: 9 }, (_, i) => i).filter((i) => keeps(look, i)).length;
    expect(LEFT.map((_, look) => count(look))).toEqual([...LEFT]);
  });

  it('pushes the box before it slides, and lets the snow stop it', () => {
    const way = Array.from({ length: 101 }, (_, i) => shoved(i / 100));
    expect(way).toEqual([...way].sort((a, b) => a - b));
    expect([way[0], way[100]]).toEqual([0, 1]);
    expect(speedOf(LETS_GO)).toBeCloseTo(1, 9);
    // It is at its fastest where he lets go, and has no jump there.
    expect(shoved(LETS_GO + 1e-6) - shoved(LETS_GO - 1e-6)).toBeLessThan(1e-4);
    expect(speedOf(0.99)).toBeLessThan(0.05);
  });

  it('lets the cookies weigh more until the snow lands as she names them', () => {
    const [from, thud, last] = [cutOf(8), at.them + 0.02, at.weighed + 0.06];
    const tipsAt = (t: number): number => weighs(t, from, thud, last).tips;
    expect(tipsAt(from)).toBeLessThan(-0.9);
    expect(tipsAt(at.notThem)).toBeLessThan(-0.4);
    expect(tipsAt(thud)).toBeLessThan(-0.2);
    for (let t = thud + 0.2; t < cutOf(9); t += 0.05) expect(tipsAt(t)).toBeGreaterThan(0.75);
  });

  it('takes a bite out of an edge there and nowhere else', () => {
    const bites = [{ at: 1, size: 0.5 }];
    expect(edgeOf(1, bites)).toBeLessThan(0.75);
    expect(edgeOf(1 + Math.PI, bites)).toBeGreaterThan(0.95);
  });

  it('gives the cake five tiers, each narrower than the one below', () => {
    const wide = TIERS.map(({ r }) => r);
    expect(wide).toHaveLength(5);
    expect(wide).toEqual([...wide].sort((a, b) => b - a));
  });
});

describe('what stands in the picture to be read', () => {
  it('has no flake on it: the snow falls behind the signs', () => {
    const sign = [300, 400, 700, 600] as const;
    for (const [x, y] of [
      [300, 400],
      [500, 500],
      [700, 600],
    ] as const) {
      expect(besides(x, y, [sign])).toBe(0);
    }
    for (const [x, y] of [
      [280, 500],
      [500, 620],
      [900, 100],
    ] as const) {
      expect(besides(x, y, [sign])).toBe(1);
    }
    expect(besides(293, 500, [sign])).toBeCloseTo(0.5, 9);
    expect(besides(500, 500, [])).toBe(1);
  });

  it('is the two days of the facts, with their weekdays', () => {
    const day = (text: string): { week: string; month: string } => {
      const date = new Date(`${text.slice(5)} 12:00 UTC`);
      const part = (options: Intl.DateTimeFormatOptions): string =>
        date.toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
      expect(part({ weekday: 'short' })).toBe(text.slice(0, 3));
      return { week: part({ weekday: 'long' }), month: part({ month: 'long', day: 'numeric' }) };
    };
    const [first, again] = [day(DAYS.first), day(DAYS.again)];
    expect(facts).toContain(`${first.week}, ${first.month} was already a snow day`);
    expect(facts).toContain(
      `no school in Duluth, Minnesota on ${again.week}, ${again.month}, 2024`,
    );
  });

  it('is the note in its own words', () => {
    const [today, tomorrow] = NOTE.map((half) => half.join(' '));
    expect(facts).toContain(`are ${String(today)} ${String(tomorrow)}`);
  });

  it('is nothing else but a snow day, the boards of a school and its office, and the bus', () => {
    const texts = new Set<string>();
    for (let t = 0; t < seconds; t += 0.25) for (const text of paint(t).texts) texts.add(text);
    expect([...texts].sort()).toEqual(
      [
        ...NOTE.flat(),
        DAYS.again,
        'SCHOOL',
        'SCHOOL BUS',
        'SCHOOL DISTRICT',
        'Superintendent',
        'snow day',
      ].sort(),
    );
    const real = play[3];
    expect(real?.plate?.(clock.now(at.year + 0.2))).toMatchObject({ text: DAYS.first });
    expect(real?.plate?.(clock.now(at.year + 0.6)).down).toBeCloseTo(1, 2);
    // What the sign and its boards say is not written a second time; the town's name, before it, is.
    expect(real?.written?.(clock.now(at.duluth))).toBe(true);
    expect(real?.written?.(clock.now(at.state))).toBe(false);
    expect(real?.written?.(clock.now(at.year))).toBe(false);
  });
});

describe('the end', () => {
  it('hands the plate over to the first picture where it stands there', () => {
    const first = play[0]?.seat?.(clock.now(0));
    const end = play[10]?.seat?.(clock.now(seconds - 1 / 30));
    if (first === undefined || end === undefined) throw new Error('no seat');
    // The town is at the same place of the picture.
    expect(Math.abs(end.x - first.x)).toBeLessThan(12);
    expect(Math.abs(end.y - first.y)).toBeLessThan(12);
    // And the plate's lines are at the same pixels: nearly all that the last picture draws is in the first.
    const [last, start] = [paint(seconds - 1e-4).spots, new Set(paint(0).spots)];
    expect(last.length).toBeGreaterThan(2000);
    expect(last.filter((one) => start.has(one)).length / last.length).toBeGreaterThan(0.9);
  });

  it('writes our name once', () => {
    expect(play[10]?.written?.(clock.now(cutOf(10)))).toBe(false);
    expect(play[10]?.written?.(clock.now(at.doesnt))).toBe(true);
    expect(play[10]?.written?.(clock.now(at.days))).toBe(true);
  });
});
