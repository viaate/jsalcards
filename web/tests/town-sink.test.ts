/**
 * The play of the sink that closed a district (video/looks/town-sink.ts), drawn on a canvas that only
 * writes down what it is asked for: what each shot shows and when, that nothing in it is blue before
 * the district closes, and that no time, date or word stands in it that the story does not tell.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { mercator } from '../video/camera.ts';
import type { Frame } from '../video/looks/play.ts';
import {
  DAY,
  HALF_PAST_ONE,
  LAST,
  NEARLY,
  TAP,
  apart,
  roundOf,
  sink,
} from '../video/looks/town-sink.ts';
import { frontOf } from '../video/looks/basin.ts';
import { sightOf } from '../video/looks/town-ground.ts';
import type { TownPlay, TownSet } from '../video/looks/town-play.ts';
import { phrases } from '../video/phrases.ts';
import { rehearsal } from '../video/spoken-voice.ts';
import { longDate, readTales } from '../video/stories.ts';
import { FPS } from '../video/story.ts';
import { layNight } from '../video/town-night.ts';
import { clockOf, lengthOf } from '../video/town-time.ts';
import type { TownClock } from '../video/town-time.ts';
import { paced } from '../video/town-voice.ts';
import { readTown } from '../video/town-words.ts';

/** What was asked of the canvas: its colors and its words. The looks make their sheets when they are read, so it stands before them. */
const { asked, paper } = vi.hoisted(() => {
  const asked: { colors: string[]; texts: string[] } = { colors: [], texts: [] };
  const gradient = {
    addColorStop: (_: number, color: string) => {
      asked.colors.push(color);
    },
  };
  /** A canvas that draws nothing and remembers the colors and the words. */
  function paper(): CanvasRenderingContext2D {
    const held: Record<string, unknown> = { canvas: { width: 1080, height: 1920 }, globalAlpha: 1 };
    return new Proxy(held, {
      get: (all, key: string) => {
        if (key in all) return all[key];
        if (key.startsWith('create')) return () => gradient;
        if (key === 'measureText') return (text: string) => ({ width: text.length * 50 });
        if (key === 'fillText') return (text: string) => asked.texts.push(text);
        return () => undefined;
      },
      set: (all, key: string, value: unknown) => {
        if (/^(fill|stroke)Style$/.test(key) && typeof value === 'string') asked.colors.push(value);
        all[key] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
  }
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = paper;
    },
  );
  return { asked, paper };
});

const tale = readTales().find(({ key }) => key === 'sink-left-running-mukwonago-wi-2025');
if (tale?.inThisTown === undefined) throw new Error('the story is gone');
const { inThisTown: town, facts } = tale;
const told = readTown(town);
const facts_ = facts.map(({ fact }) => fact).join('\n');

/**
 * Her take as she said it: the second at which each word starts and ends in it, and its silences of
 * 0.2 s and more. The bars are set to this one, so the play is looked at with it and not at a
 * guessed pace.
 */
const STARTS = [0, 0.28, 0.6, 1.12, 1.52, 1.92, 2.16, 2.56, 3.52, 3.72, 4.24, 4.48, 4.88, 5, 5.12, 6, 6.16, 6.36, 6.56, 6.72, 7.84, 8.16, 8.48, 8.8, 9.6, 10.24, 11.24, 12.6, 12.8, 13.08, 13.2, 13.36, 13.76, 14.08, 15.2, 15.8, 16.08, 16.52, 16.84, 17.04, 18.12, 18.36, 18.56, 18.8, 19.04, 19.28, 19.52, 20.4, 21.08, 21.52, 22.36, 22.56, 23.4, 23.52, 23.96, 24.24, 24.56, 24.92, 25.2, 26.16, 26.32, 26.56, 26.76, 27.68, 28.24, 28.48, 28.88, 29.68, 30.04, 30.24]; // prettier-ignore
const ENDS = [0.16, 0.4, 1.04, 1.36, 1.84, 2.08, 2.48, 3.04, 3.6, 4.16, 4.4, 4.8, 4.96, 5.04, 5.92, 6.08, 6.24, 6.48, 6.64, 7.52, 8.08, 8.4, 8.72, 9.2, 10.2, 11.12, 12.56, 12.64, 13.04, 13.12, 13.28, 13.68, 14, 15.12, 15.6, 16, 16.32, 16.72, 16.96, 18, 18.24, 18.48, 18.72, 18.96, 19.12, 19.44, 20.16, 20.8, 21.44, 22.24, 22.48, 23.36, 23.44, 23.76, 24.2, 24.4, 24.72, 25.12, 26.08, 26.24, 26.48, 26.64, 27.6, 28.16, 28.4, 28.8, 29.6, 29.92, 30.16, 30.88]; // prettier-ignore
const SILENCES = [[7.24, 7.85], [22.94, 23.44], [27.2, 27.67], [3.07, 3.52], [9.21, 9.66], [12.15, 12.6], [17.55, 18], [25.68, 26.11], [14.8, 15.17], [19.86, 20.18], [5.66, 5.94], [22.01, 22.28], [3.98, 4.23]].map(([from = 0, to = 0]) => ({ from, to })); // prettier-ignore

const clock = ((): TownClock => {
  const { words } = rehearsal(told.script.text);
  if (words.length !== STARTS.length) throw new Error('these are not the words she said');
  const said = words.map((word, i) => ({ ...word, start: STARTS[i] ?? 0, end: ENDS[i] ?? 0 }));
  const heard = { from: 0.07, to: 30.69, silences: SILENCES };
  const laid = paced(said, heard, told.ends, told.lines, lengthOf(town.bars), town.pace);
  expect(laid.wrong).toEqual([]);
  return clockOf(told.lines, town.bars, phrases(told.script, laid.words));
})();

/** The middle of the building, and eight schools around it, no two in one place. */
const hub = mercator({ lon: -88.34, lat: 42.87 });
const PLACES = [
  [-88.2, 42.88],
  [-88.32, 42.869],
  [-88.34, 42.87],
  [-88.328, 42.8685],
  [-88.4, 42.92],
  [-88.38, 42.874],
  [-88.375, 42.89],
  [-88.426, 42.856],
].map(([lon = 0, lat = 0]) => mercator({ lon, lat }));
const meter = 1 / (40_075_016.7 * Math.cos((42.87 * Math.PI) / 180));
const name = { left: 40, right: 333, top: 140, low: 150, line: 186.7 };

let play: TownPlay = {};
/** Draws the second `t` as the tool does, and gives back what was drawn. */
function drawn(t: number): { colors: string[]; texts: string[] } {
  asked.colors = [];
  asked.texts = [];
  const now = clock.now(t);
  const shot = play[now.line];
  if (shot === undefined) throw new Error(`no shot at ${String(t)}`);
  const stage = shot.stage?.(now);
  const seat = shot.seat?.(now) ?? { on: hub, x: 180, y: 404, zoom: 16.4, pitch: 58, bearing: 31 };
  const size = 512 * 2 ** seat.zoom;
  const sight =
    stage === undefined
      ? sightOf({ ...seat, size, scale: meter * size })
      : sightOf({ ...stage, size: stage.scale });
  const frame: Frame = { ...sight, t, g: paper(), floor: () => ({}) as Path2D };
  shot.draw(frame, now);
  shot.over?.(frame, now);
  return { ...asked };
}
/** A color that could be taken for the blue of a closed school. */
const blue = (color: string): boolean => {
  const [r = 0, g = 0, b = 0] = (/rgb\(([^/)]*)/.exec(color)?.[1] ?? '').trim().split(/\s+/).map(Number); // prettier-ignore
  return b > 130 && b - r > 45 && g - r > 15;
};
const blues = (t: number): number => drawn(t).colors.filter(blue).length;
const cut = (line: number): number =>
  clock.shots.find(({ lines }) => lines[0] === line)?.from ?? NaN;
const CLOSES = 9;

beforeAll(() => {
  const set: TownSet = { heart: hub, hub, axis: 3, places: PLACES, meter, clock, name };
  play = sink(set);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe('the play of the sink', () => {
  it('has a shot of its own for every cut, on the map or on a stage', () => {
    expect(
      Object.keys(play)
        .map(Number)
        .sort((a, b) => a - b),
    ).toEqual(clock.shots.map(({ lines }) => lines[0]));
    for (const { lines, scene } of clock.shots) {
      const shot = play[lines[0] ?? -1];
      if (scene === 'play') expect((shot?.seat === undefined) !== (shot?.stage === undefined)).toBe(true); // prettier-ignore
    }
  });

  it('draws the same second always the same', () => {
    for (const { from, to } of clock.shots) {
      const t = (from + to) / 2;
      const first = drawn(t);
      drawn(1);
      expect(drawn(t)).toEqual(first);
    }
  });

  it('shows nothing blue before the shot in which the district closes', () => {
    for (let t = 0; t < cut(CLOSES); t += 5 / FPS) expect([t, blues(t)]).toEqual([t, 0]);
    // The goose that comes after it stands in no blue either.
    for (let t = cut(CLOSES + 1); t < cut(CLOSES + 2); t += 5 / FPS) expect(blues(t)).toBe(0);
  });

  it('gives the goose one face at a time as it turns its head, never two over each other', () => {
    for (let t = cut(CLOSES + 1); t < cut(CLOSES + 2); t += 1 / FPS) {
      const white = drawn(t).colors.filter((color) => color.startsWith('rgb(255 248 234 / '));
      expect(white.length, t.toFixed(2)).toBeGreaterThan(0);
      for (const color of white) expect(color, t.toFixed(2)).toMatch(/ [01]\.000\)$/);
    }
  });

  it('turns the schools blue while she says that the whole district closed, not before', () => {
    expect(blues(clock.said('The next day', CLOSES))).toBe(0);
    const half = blues(clock.said('district', CLOSES));
    const all = blues((clock.lines[CLOSES]?.to ?? 0) + 0.1);
    expect(half).toBeGreaterThan(0);
    expect(all).toBeGreaterThan(half);
    // Then it is over: none is left that could still turn.
    expect(blues(cut(CLOSES + 1) - 1 / FPS)).toBe(all);
  });

  it('says no word and no number that the story does not', () => {
    const seen = new Set<string>();
    for (let t = 0; t < clock.seconds; t += 10 / FPS) for (const text of drawn(t).texts) seen.add(text); // prettier-ignore
    expect([...seen].sort()).toEqual(['Mukwonago', 'SCHOOL', 'SCHOOL BUS', 'Wisconsin']);
    expect(seen.has(tale.school)).toBe(false);
  });
});

describe('its facts', () => {
  it('hang the day the sink ran over under the sign, on the word of the year', () => {
    const [month, date, year] = DAY.replace(',', '').split(' ');
    expect(facts_).toContain(`Thursday, ${String(month)} ${String(date)}, ${String(year)}`);
    // The schools closed on the day after.
    const next = new Date(Date.parse(`${DAY} UTC`) + 86_400_000).toISOString().slice(0, 10);
    expect(next).toBe(tale.date);
    expect(facts_).toContain(longDate(tale.date));
    const said = clock.said('2025', 4);
    const plate = (t: number) => play[3]?.plate?.(clock.now(t));
    expect(plate(said - 1 / FPS)?.down).toBe(0);
    expect(plate(said + 0.5)).toEqual({ text: DAY, down: 1 });
    // What the sign says is not written a second time, and what she says before it is.
    const written = (t: number) => play[3]?.written?.(clock.now(t));
    expect(written(clock.said('real', 3))).toBe(true);
    expect(written(clock.said('Mukwonago', 4))).toBe(false);
    expect(written(said)).toBe(false);
  });

  it('start the clock at half past one and take it nearly once round', () => {
    expect(facts_).toContain('at about 1:30 p.m.');
    expect(HALF_PAST_ONE).toBe(60 + 30);
    expect(facts_).toContain('nearly an hour');
    expect(NEARLY).toBeLessThan(60);
    expect(NEARLY).toBeGreaterThanOrEqual(50);
  });
});

describe('the round of the schools', () => {
  it('has each of them once, from the one farthest east always to the nearest', () => {
    const round = roundOf(PLACES);
    expect(round).toHaveLength(PLACES.length);
    expect(new Set(round).size).toBe(PLACES.length);
    expect(round[0]?.[0]).toBe(Math.max(...PLACES.map(([x]) => x)));
    round.slice(1).forEach((at, i) => {
      const [x, y] = round[i] ?? [0, 0];
      const far = ([a, b]: readonly [number, number] | (typeof at)): number => Math.hypot(a - x, b - y); // prettier-ignore
      for (const later of round.slice(i + 2)) expect(far(at)).toBeLessThanOrEqual(far(later));
    });
    expect(roundOf([])).toEqual([]);
  });
});

describe('the small schools of the district', () => {
  it('stand apart where their places lie side by side, and stay in the picture', () => {
    const places = [[780, 890], [70, 990], [440, 940], [452, 942], [398, 938], [271, 870]] as const; // prettier-ignore
    const moved = apart(places);
    expect(moved[0]).toEqual([0, 0]);
    const at = places.map(([x, y], i): readonly [number, number] => [
      x + (moved[i]?.[0] ?? 0),
      y + (moved[i]?.[1] ?? 0),
    ]);
    at.slice(1).forEach(([x, y], i) => {
      expect(x).toBeGreaterThanOrEqual(70);
      expect(x).toBeLessThan(930);
      // A small school is about 105 pixels wide and 55 high.
      for (const [a, b] of at.slice(i + 2)) expect(Math.abs(a - x) > 100 || Math.abs(b - y) > 50).toBe(true); // prettier-ignore
    });
    expect(apart([])).toEqual([]);
  });
});

describe('the end', () => {
  const end = clock.shots.at(-1);
  const line = end?.lines[0] ?? -1;
  // As the video has it: the line all of them share follows, and the ending goes on behind it.
  const last = clock.lines[line] ?? { from: NaN, to: NaN };
  const film = layNight({ bars: town.bars, last, sound: null }, null, '');
  const written = (t: number): boolean | undefined =>
    play[line]?.written?.({
      ...clock.now(Math.min(t, clock.seconds - 1e-6)),
      t,
      left: film.seconds - t,
    });

  it('writes our name once, and is still when the drop falls', () => {
    expect(written(clock.said('Snowlight', line))).toBe(false);
    expect(film.wrong).toEqual([]);
    // No word of hers is without its caption, up to the last one of the video.
    for (let t = clock.said("can't", line); t < film.said.to; t += 1 / FPS) {
      expect([t, written(t)]).toEqual([t, true]);
    }
    expect(film.seconds - LAST).toBeGreaterThan(film.said.to);
    expect(written(film.seconds - LAST + 1 / FPS)).toBe(false);
  });

  it('leads back to the tap and to the town of the first picture', () => {
    const last = play[line]?.seat?.(clock.now(clock.seconds - 1e-6));
    const first = play[0]?.seat?.(clock.now(0));
    expect(last?.on).toEqual(first?.on);
    expect(last?.x).toBeCloseTo(first?.x ?? 0, 0);
    expect(last?.y).toBeCloseTo(first?.y ?? 0, 0);
    // Under the mouth of the tap, over the water in the basin.
    expect(TAP[0] / 1080).toBeCloseTo(0.52, 1);
    expect(TAP[1]).toBeGreaterThan(800);
    expect(TAP[1]).toBeLessThan((first?.y ?? 0) * 3);
  });
});

describe('the edge the water runs over', () => {
  it('is the lower side of the basin, from its left end to its right', () => {
    const square = [[0, 0], [10, 1], [11, 8], [5, 9], [-1, 8]] as const; // prettier-ignore
    expect(frontOf(square)).toEqual([4, 3, 2]);
    expect(frontOf([...square].reverse())).toEqual([0, 1, 2]);
  });
});
