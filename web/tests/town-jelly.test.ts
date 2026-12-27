/**
 * The play of the school bus that runs on jelly (video/looks/town-jelly.ts): every line has its own
 * shot, the pictures follow her words, nothing in it is blue but the schools that closed, and only once
 * they have, fuel is never near the toast, and the last picture's jar and bus stand where the first
 * ones do. The page has a canvas; here one stands in that writes down what color it is given.
 */
import { describe, expect, it, vi } from 'vitest';

import { mercator } from '../video/camera.ts';
import type * as BusLook from '../video/looks/jelly-bus.ts';
import { DROPS, FAN, GAP, STOPS, fanAt, lumpAt } from '../video/looks/jelly-engine.ts';
import { drawPlume } from '../video/looks/jelly-things.ts';
import type * as Things from '../video/looks/jelly-things.ts';
import { stageAt } from '../video/looks/light.ts';
import type * as Snowfall from '../video/looks/snowfall.ts';
import { DAY, closes, jelly, momentsOf, onRoad } from '../video/looks/town-jelly.ts';
import { sightOf } from '../video/looks/town-ground.ts';
import type { TownPlay, TownSet } from '../video/looks/town-play.ts';
import { phrases } from '../video/phrases.ts';
import { rehearsal } from '../video/spoken-voice.ts';
import { readTales } from '../video/stories.ts';
import { FPS } from '../video/story.ts';
import { clockOf, lengthOf } from '../video/town-time.ts';
import type { TownClock } from '../video/town-time.ts';
import { paced } from '../video/town-voice.ts';
import { captionsOf, readTown } from '../video/town-words.ts';
import type { Town } from '../video/town-words.ts';

type Spot = readonly [number, number];
const seen = vi.hoisted(() => ({
  jars: [] as { at: readonly [number, number]; high: number; tips: number }[],
  buses: [] as { at: (readonly [number, number])[]; full: number }[],
  slices: [] as (readonly [number, number])[],
  packs: 0,
  snows: 0,
}));
vi.mock('../video/looks/snowfall.ts', async (original) => {
  const all = await original<typeof Snowfall>();
  return {
    ...all,
    drawSnowfall: (...args: Parameters<typeof all.drawSnowfall>): void => {
      seen.snows += 1;
      all.drawSnowfall(...args);
    },
  };
});
vi.mock('../video/looks/jelly-things.ts', async (original) => {
  const all = await original<typeof Things>();
  return {
    ...all,
    drawJar: (...[g, jar]: Parameters<typeof all.drawJar>): void => {
      seen.jars.push({ at: jar.at, high: jar.high, tips: jar.tips });
      all.drawJar(g, jar);
    },
    drawToaster: (...[g, put, how]: Parameters<typeof all.drawToaster>): void => {
      seen.slices.push(how.out);
      all.drawToaster(g, put, how);
    },
    drawPack: (...args: Parameters<typeof all.drawPack>): void => {
      seen.packs += 1;
      all.drawPack(...args);
    },
  };
});
vi.mock('../video/looks/jelly-bus.ts', async (original) => {
  const all = await original<typeof BusLook>();
  return {
    ...all,
    drawSoftBus: (...[g, put, bus]: Parameters<typeof all.drawSoftBus>): void => {
      seen.buses.push({
        at: [put(0, 0, 0), put(bus.long, 0, 0), put(0, 0, 3)],
        full: bus.jelly?.full ?? 0,
      });
      all.drawSoftBus(g, put, bus);
    },
  };
});

/** The page's canvas, before the looks are read: a pen that draws nothing, and writes down the colors and the words. */
const { colors, texts, pen } = vi.hoisted(() => {
  const colors = new Set<string>();
  const texts = new Set<string>();
  const pen = (): CanvasRenderingContext2D => {
    const kept: Record<string | symbol, unknown> = {};
    const sky = { addColorStop: (_: number, color: string) => void colors.add(color) };
    return new Proxy(kept, {
      get: (_, key) => {
        if (key in kept) return kept[key];
        if (key === 'canvas') return { width: 1080, height: 1920 };
        if (key === 'measureText') return (text: string) => ({ width: text.length * 40 });
        if (key === 'fillText' || key === 'strokeText')
          return (text: string) => void texts.add(text);
        if (key === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
        if (String(key).endsWith('Gradient')) return () => sky;
        return () => undefined;
      },
      set: (_, key, value) => {
        if (typeof value === 'string' && /Style$|shadowColor/.test(String(key))) colors.add(value);
        kept[key] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
  };

  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      private readonly own = pen();
      getContext(): CanvasRenderingContext2D {
        return this.own;
      }
    },
  );
  vi.stubGlobal('Path2D', function path() {
    return pen();
  });
  return { colors, texts, pen };
});

const tale = readTales().find(({ key }) => key === 'bus-fuel-turned-to-gel-trumbull-ct-2026');
if (tale?.inThisTown === undefined) throw new Error('the story is gone');
const TOWN: Town = tale.inThisTown;
const told = readTown(TOWN);
const seconds = lengthOf(TOWN.bars);
const shown = ((): ReturnType<typeof phrases> => {
  const { words, cut } = rehearsal(told.script.text);
  const laid = paced(words, { from: 0, to: cut.over, silences: [] }, told.ends, told.lines, seconds); // prettier-ignore
  return phrases(told.script, laid.words);
})();
const clock: TownClock = clockOf(told.lines, TOWN.bars, shown);
const HUB = mercator({ lon: -73.2111, lat: 41.2494 });
const METER = 1 / (40_075_017 * Math.cos((41.2494 * Math.PI) / 180));
/** Nine places in a town: how many there are is the story's, where they are does not matter here. */
const places = tale.schools.map((_, i): Spot => [
  HUB[0] + (i - 4) * 700 * METER,
  HUB[1] + (((i * 5) % 9) - 4) * 500 * METER,
]);
const set: TownSet = {
  heart: HUB,
  hub: HUB,
  axis: 40,
  places,
  meter: METER,
  clock,
  name: { left: 27, right: 333, top: 138, low: 148, line: 185 },
};

const play: TownPlay = jelly(set);
const says = momentsOf(clock);

const at = (t: number): NonNullable<TownPlay[number]> => {
  const shot = play[clock.now(t).line];
  if (shot === undefined) throw new Error(`nothing at ${String(t)}`);
  return shot;
};
/** Draws the shot at this second, and says what was drawn. */
const draw = (t: number): { colors: string[]; texts: string[]; buses: number; packs: number } => {
  colors.clear();
  texts.clear();
  seen.jars.length = 0;
  seen.buses.length = 0;
  seen.slices.length = 0;
  seen.packs = 0;
  const now = clock.now(t);
  const shot = at(t);
  const seat = shot.seat?.(now) ?? null;
  const stage = shot.stage?.(now);
  const eye =
    seat === null
      ? stage && { ...stage, size: stage.scale }
      : { ...seat, size: 512 * 2 ** seat.zoom, scale: set.meter * 512 * 2 ** seat.zoom };
  const sight = sightOf(eye ?? { on: HUB, x: 180, y: 400, size: 512 * 2 ** 15, scale: 0.5, pitch: 57, bearing: 0 }); // prettier-ignore
  const frame = { ...sight, t, g: pen(), floor: () => pen() as unknown as Path2D };
  shot.draw(frame, now);
  shot.over?.(frame, now);
  return {
    colors: [...colors],
    texts: [...texts],
    buses: seen.buses.length,
    packs: seen.packs,
  };
};
const parts = (color: string): number[] => {
  const hex = /^#([0-9a-f]{6})/i.exec(color)?.[1];
  if (hex !== undefined) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
};
const isBlue = (color: string): boolean => {
  const [r = 0, green = 0, b = 0] = parts(color);
  // Grape jelly is purple, and no blue. The flag at the school has the flag's own dark field.
  if (r === 58 && green === 62 && b === 92) return false;
  return b > 90 && b > r + 30 && green > r;
};
const cut = (line: number): number =>
  clock.shots.find(({ lines }) => lines.includes(line))?.from ?? 0;
const lineOf = (words: string): number => TOWN.lines.findIndex(({ say }) => say.includes(words));

describe('the school bus that runs on jelly', () => {
  it('has a shot of its own for every line that is played', () => {
    TOWN.lines.forEach((_, i) => {
      const line = told.lines[i];
      if (line?.scene !== 'play' || line.stay) return;
      expect(play[i]?.seat ?? play[i]?.stage, `line ${String(i)}`).toBeDefined();
    });
  });

  it('can be drawn at any second, and twice alike', () => {
    for (let frame = 0; frame < seconds * FPS; frame += 31) {
      const once = draw(frame / FPS);
      expect(draw(frame / FPS)).toEqual(once);
    }
  });

  it('is blue in one shot alone: where the schools closed, and once she says so', () => {
    const line = lineOf('closed');
    for (let frame = 0; frame < seconds * FPS; frame += 7) {
      const t = frame / FPS;
      if (clock.now(t).line === line && t >= says.so - 0.05) continue;
      expect(draw(t).colors.filter(isBlue), `frame ${String(frame)}`).toEqual([]);
    }
    expect(draw(says.closed + 0.3).colors.some(isBlue)).toBe(true);
  });

  it('turns all nine public schools blue, one by one, before the cut', () => {
    expect(places).toHaveLength(9);
    const [from, to] = [2, 3];
    const starts = places.map((_, i) => {
      for (let t = from; t < to; t += 0.01)
        if (closes(t, from, to, i, places.length) > 0.5) return t;
      return Infinity;
    });
    starts.slice(1).forEach((t, i) => {
      expect(t).toBeGreaterThan(starts[i] ?? Infinity);
    });
    places.forEach((_, i) => {
      expect(closes(to, from, to, i, places.length)).toBe(1);
    });
    const line = lineOf('closed');
    expect(says.closed + 0.36).toBeLessThan(cut(line + 1));
  });

  it('writes nothing in the picture that the story does not say', () => {
    const all = new Set<string>();
    for (let frame = 0; frame < seconds * FPS; frame += 13)
      for (const text of draw(frame / FPS).texts) all.add(text);
    const words = JSON.stringify([TOWN, tale]).toLowerCase();
    expect([...all]).toEqual(expect.arrayContaining(['GRAPE', 'CHERRY']));
    for (const text of all) expect(words, text).toContain(text.toLowerCase());
    expect(DAY).toBe('Mon, Feb 9, 2026');
    expect(new Date(`${tale.date}T12:00:00Z`).getUTCDay()).toBe(1);
    expect(JSON.stringify(TOWN)).toContain(DAY);
  });

  it('leaves the caption out while the pump says the same word', () => {
    for (const [word, line] of [
      ['grape', lineOf('grape')],
      ['cherry', lineOf('cherry')],
    ] as const) {
      const said = clock.said(word, line);
      expect(at(said).written?.(clock.now(said)), word).toBe(false);
      expect(at(cut(line)).written?.(clock.now(cut(line) + 0.12)), word).toBe(true);
      expect(draw(said).texts, word).toContain(word.toUpperCase());
    }
    // The first picture's words do not hang over into the next one.
    const grape = cut(lineOf('grape'));
    expect(at(grape).written?.(clock.now(grape))).toBe(false);
  });

  it('shows no caption for a blink: once there, it stays six frames or more', () => {
    const cuts = clock.shots.map(({ from }) => from);
    const captions = captionsOf(shown, told.hot, cuts, seconds);
    const runs = new Map<number, number[]>();
    let before = -1;
    for (let frame = 0; frame < seconds * FPS; frame++) {
      const t = frame / FPS;
      const now = clock.now(t);
      const one = captions.findLastIndex(({ from }) => t >= from - 1e-6);
      const there = t < (captions[one]?.to ?? 0) - 1e-6 && at(t).written?.(now) !== false;
      const seen = there ? one : -1;
      if (seen >= 0) {
        const all = runs.get(seen) ?? [];
        if (seen === before) all.push((all.pop() ?? 0) + 1);
        else all.push(1);
        runs.set(seen, all);
      }
      before = seen;
    }
    for (const [one, all] of runs)
      for (const frames of all)
        expect(frames, JSON.stringify(captions[one]?.words)).toBeGreaterThan(5);
  });

  it('fills the long bus slowly and the short one in one gulp', () => {
    const full = (t: number): number => {
      draw(t);
      return seen.buses[0]?.full ?? 0;
    };
    const lasts = (from: number, to: number): number => {
      let long = 0;
      for (let t = from; t < to; t += 0.01) if (full(t) > 0.02 && full(t) < 0.98) long += 0.01;
      return long;
    };
    const [big, small] = [lineOf('Big'), lineOf('Small')];
    expect(full(cut(big))).toBe(0);
    expect(full(says.grapes)).toBeGreaterThan(0.97);
    expect(full(cut(small))).toBe(0);
    expect(full(says.cherry + 0.3)).toBe(1);
    expect(lasts(cut(big), cut(small))).toBeGreaterThan(3 * lasts(cut(small), cut(small + 1)));
  });

  it('shows the short bus from the same side all the while, also as it jumps over the eye', () => {
    const line = lineOf('Small');
    for (let frame = Math.ceil(cut(line) * FPS); frame < cut(line + 1) * FPS; frame += 1)
      expect(draw(frame / FPS).colors, `frame ${String(frame)}`).toContain(
        'rgb(255 250 226 / 1.000)',
      );
  });

  it('lets the fuel thicken in its pipe and stop short of the engine', () => {
    const chill = { cold: 1, turned: 1.4, gel: 2 };
    let before = 0;
    for (let t = 0; t < 4; t += 0.05) {
      const far = lumpAt(t, chill);
      expect(far).toBeGreaterThanOrEqual(before - 1e-9);
      expect(far).toBeLessThanOrEqual(STOPS);
      before = far;
    }
    expect(before).toBeGreaterThan(STOPS - 0.02);
    expect(STOPS).toBeLessThan(1);
    // The fan stands once the fuel does.
    expect(Math.abs(fanAt(4, 0, chill) - fanAt(3.9, 0, chill))).toBeLessThan(0.01);
    expect(Math.abs(fanAt(0.2, 0, chill) - fanAt(0.1, 0, chill))).toBeGreaterThan(0.3);
  });

  it('moves the drops and the fan by a small part of their own gap in a frame, so none seems to jump', () => {
    expect(DROPS / FPS / GAP).toBeLessThan(0.25);
    expect(FAN / FPS / (Math.PI / 2)).toBeLessThan(0.25);
  });

  it('keeps the buses on the real road, one after the other down it', () => {
    const [a, b] = [onRoad(286).at, onRoad(446).at];
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(150);
    const line = lineOf('stuck');
    draw(cut(line) + 0.1);
    const early = seen.buses.map(({ at: spots }) => spots[0]);
    draw(clock.lines[line]?.to ?? 0);
    const late = seen.buses.map(({ at: spots }) => spots[0]);
    expect(late).toHaveLength(4);
    // The first of them has stood there all the while, the last one still came up.
    const moved = (i: number): number =>
      Math.hypot(
        (late[i]?.[0] ?? 0) - (early[i]?.[0] ?? 0),
        (late[i]?.[1] ?? 0) - (early[i]?.[1] ?? 0),
      );
    expect(moved(1)).toBeLessThan(25);
    expect(moved(3)).toBeGreaterThan(60);
  });

  it('lets the cloud behind a bus end with its engine', () => {
    const until = 3;
    const clouds = (t: number): number => {
      colors.clear();
      const sight = sightOf({ on: HUB, x: 180, y: 400, size: 40, scale: 40, pitch: 57, bearing: 0 }); // prettier-ignore
      const frame = { ...sight, t, g: pen(), floor: () => pen() as unknown as Path2D };
      drawPlume(pen(), stageAt(frame, HUB, 0, 1), [0, 0, 0.3], { t, until, i: 0 });
      return colors.size;
    };
    expect(clouds(until - 0.5)).toBeGreaterThan(0);
    expect(clouds(until + 1.5)).toBe(0);
  });

  it('snows in the joke and at the end, and not over the real day', () => {
    // It was the cold that day, not snow.
    for (let t = cut(lineOf('is *real*')); t < cut(lineOf('The *toast*')); t += 0.2) {
      seen.snows = 0;
      draw(t);
      expect(seen.snows, t.toFixed(2)).toBe(0);
    }
    seen.snows = 0;
    draw(0);
    expect(seen.snows).toBeGreaterThan(0);
  });

  it('throws the backpacks up as she says everybody cheered, and not before', () => {
    expect(draw(cut(lineOf('cheered')) + 0.1).packs).toBe(0);
    expect(draw(says.cheered + 0.1).packs).toBeGreaterThan(8);
  });

  it('lets one slice sink on "did not", and the other stay', () => {
    const line = lineOf('did not');
    draw(says.did - 0.05);
    const [up] = seen.slices;
    draw((clock.lines[line]?.to ?? 0) + 0.05);
    const [down] = seen.slices;
    expect(up?.[1]).toBeGreaterThan(0.6);
    expect(down?.[1]).toBeLessThan(0.2);
    expect(down?.[0]).toBe(up?.[0]);
  });

  it('never draws fuel or jelly in a picture with the toaster', () => {
    for (const line of [lineOf('driver'), lineOf('did not')])
      for (let t = cut(line); t < cut(line + 1); t += 0.2) {
        draw(t);
        expect(seen.slices, t.toFixed(2)).toHaveLength(1);
        expect(seen.jars, t.toFixed(2)).toHaveLength(0);
        expect(seen.buses, t.toFixed(2)).toHaveLength(0);
      }
  });

  it('ends with the jar and the bus of its first picture, where those stand', () => {
    const first = draw(0);
    const [jar, bus] = [seen.jars[0], seen.buses[0]];
    const last = draw(seconds - 1e-6);
    const [jarLast, busLast] = [seen.jars[0], seen.buses[0]];
    expect(jar).toBeDefined();
    const near = (a: Spot | undefined, b: Spot | undefined): void => {
      expect(Math.abs((a?.[0] ?? 0) - (b?.[0] ?? 99))).toBeLessThan(2);
      expect(Math.abs((a?.[1] ?? 0) - (b?.[1] ?? 99))).toBeLessThan(2);
    };
    near(jarLast?.at, jar?.at);
    expect(jarLast?.tips).toBeCloseTo(jar?.tips ?? 0, 3);
    bus?.at.forEach((spot, i) => {
      near(busLast?.at[i], spot);
    });
    expect(last.texts).toEqual(first.texts);
    expect(at(seconds - 0.1).written?.(clock.now(seconds - 0.1))).toBe(false);
  });

  it('shows nothing of the story in the shared last shot until its last half second', () => {
    const shared = clock.shots.at(-1)?.from ?? 0;
    for (let t = shared; t < seconds - 0.52; t += 0.1) {
      draw(t);
      expect([seen.jars.length, seen.buses.length], t.toFixed(2)).toEqual([0, 0]);
    }
    draw(seconds - 0.2);
    expect([seen.jars.length, seen.buses.length]).toEqual([1, 1]);
  });
});
