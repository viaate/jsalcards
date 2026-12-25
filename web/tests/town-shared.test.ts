/**
 * The last shot all "In this town" videos share (video/looks/town-night.ts), in each of them: nothing of
 * the story's own ending stands in it, and what leads back to the first frame is there in the last half
 * second. The canvas only writes down what is painted on it.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { mercator } from '../video/camera.ts';
import { openNight } from '../video/looks/town-night.ts';
import { sightOf } from '../video/looks/town-ground.ts';
import { TOWN_PLAYS } from '../video/looks/town-plays.ts';
import type { TownShot } from '../video/looks/town-play.ts';
import { phrases } from '../video/phrases.ts';
import { rehearsal } from '../video/spoken-voice.ts';
import { readTales } from '../video/stories.ts';
import { FPS } from '../video/story.ts';
import { layNight } from '../video/town-night.ts';
import { clockOf, lengthOf } from '../video/town-time.ts';
import type { Now } from '../video/town-time.ts';
import { paced } from '../video/town-voice.ts';
import { readTown } from '../video/town-words.ts';

interface Mark {
  readonly does: string;
  readonly args: readonly unknown[];
  readonly alpha: number;
}
const { marks, paper } = vi.hoisted(() => {
  const marks: Mark[] = [];
  const gradient = { addColorStop: () => undefined };
  const PAINTS = ['fill', 'stroke', 'fillRect', 'fillText', 'strokeText', 'arc', 'scale'];
  /** A canvas that draws nothing and remembers what was painted. A sheet laid on another adds nothing. */
  function paper(): CanvasRenderingContext2D {
    const held: Record<string, unknown> = { canvas: { width: 1080, height: 1920 }, globalAlpha: 1 };
    const kept: unknown[] = [];
    return new Proxy(held, {
      get: (all, key: string) => {
        if (key in all) return all[key];
        if (key.startsWith('create')) return () => gradient;
        if (key === 'measureText') return (text: string) => ({ width: text.length * 50 });
        if (key === 'save') return () => kept.push(all.globalAlpha);
        if (key === 'restore')
          return () => {
            all.globalAlpha = kept.pop() ?? 1;
          };
        if (PAINTS.includes(key))
          return (...args: unknown[]) =>
            marks.push({ does: key, args, alpha: Number(all.globalAlpha) });
        return () => undefined;
      },
      set: (all, key: string, value: unknown) => {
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
  vi.stubGlobal(
    'Path2D',
    class {
      readonly kind = 'path';
    },
  );
  return { marks, paper };
});
beforeEach(() => {
  marks.length = 0;
});
afterAll(() => {
  vi.unstubAllGlobals();
});
const painted = (): Mark[] => marks.filter(({ does }) => !['arc', 'scale'].includes(does));

/** The two that were finished first: their cat and their sun belong to the end the owner liked. */
const FIRST = ['bobcat-housecat-scranton-pa-2021', 'sunshine-bellingham-wa-2013'];
const tales = readTales().filter(({ inThisTown }) => inThisTown !== undefined);
const next = tales.map(({ key }) => key).filter((key) => !FIRST.includes(key));

/** A story's bars and the shared line after them, at her usual pace. */
function lay(key: string) {
  const tale = tales.find((one) => one.key === key);
  if (tale?.inThisTown === undefined) throw new Error(`no story ${key}`);
  const { bars, pace } = tale.inThisTown;
  const told = readTown(tale.inThisTown);
  const { words, cut } = rehearsal(told.script.text);
  const heard = { from: 0, to: cut.over, silences: [] };
  const laid = paced(words, heard, told.ends, told.lines, lengthOf(bars), pace);
  const clock = clockOf(told.lines, bars, phrases(told.script, laid.words));
  const last = laid.lines.at(-1) ?? { from: 0, to: 0 };
  const job = layNight({ bars, last, sound: null }, null, '');
  return { clock, job, night: openNight(job, key) };
}

/** A story's own ending in a video with that line: `at` draws the second `t` of it. */
function ending(key: string) {
  const { clock, job, night } = lay(key);
  const hub = mercator({ lon: -95, lat: 44 });
  const meter = 1 / (40_075_016.7 * Math.cos((44 * Math.PI) / 180));
  const play = TOWN_PLAYS[key]?.({
    heart: hub, hub, axis: 10, places: [hub], meter, clock,
    name: { left: 40, right: 333, top: 140, low: 150, line: 186.7 },
  }); // prettier-ignore
  const line = clock.shots.at(-1)?.lines[0] ?? -1;
  const shot: TownShot | undefined = play?.[line];
  if (shot?.seat === undefined) throw new Error(`${key} has no ending of its own`);
  const at = (t: number): void => {
    const left = job.seconds - t;
    const now: Now = {
      ...clock.now(t),
      left,
      aside: night.stands(t, left),
      small: night.small(t),
    };
    const seat = shot.seat?.(now) ?? { on: hub, x: 180, y: 448, zoom: 2, pitch: 0, bearing: 0 };
    const size = 512 * 2 ** seat.zoom;
    const frame = {
      ...sightOf({ ...seat, size, scale: meter * size }),
      t,
      g: paper(),
      floor: () => new Path2D(),
    };
    marks.length = 0;
    shot.over?.(frame, now);
  };
  return { at, job };
}

describe('the last shot all of them share', () => {
  it('is the end of all six stories', () => {
    expect(tales.map(({ inThisTown }) => inThisTown?.nightBefore)).toEqual(
      tales.map(() => undefined),
    );
    expect(next).toHaveLength(4);
  });

  it('has the place alone from its cut to the last half second, and not before or after', () => {
    const { night, job } = lay(next[0] ?? '');
    const { from, seconds } = job;
    const stands = (t: number): number => night.stands(t, seconds - t);
    expect(stands(from - 0.1)).toBe(0);
    expect(stands(from + 0.1)).toBe(1);
    expect(stands(seconds - 0.5)).toBe(1);
    expect(stands(seconds - 0.1)).toBe(0);
    expect(night.small(from - 0.1)).toBe(1);
    expect(night.small(seconds - 0.1)).toBe(0);
  });

  it.each(next)('has nothing of the story in it, and then its way back: %s', (key) => {
    const { at, job } = ending(key);
    const [first, last] = [
      Math.ceil((job.from + 0.1) * FPS),
      Math.floor((job.seconds - 0.5) * FPS),
    ];
    for (let frame = first; frame <= last; frame++) {
      at(frame / FPS);
      expect(painted(), `frame ${String(frame)}`).toEqual([]);
    }
    for (const left of [0.3, 1 / FPS]) {
      at(job.seconds - left);
      expect(painted().length, `${left.toFixed(2)} s before the end`).toBeGreaterThan(0);
    }
  });
});

describe('its sign and its snow', () => {
  /** What is painted three seconds in, when all of it stands. */
  const picture = (key: string): Mark[] => {
    const { job, night } = lay(key);
    marks.length = 0;
    night.draw(paper(), job.from + 3, job.seconds - job.from - 3);
    return [...marks];
  };
  const sign = (all: readonly Mark[]): number => all.findIndex(({ args }) => args[0] === 'Your school'); // prettier-ignore
  const large = (all: readonly Mark[]): unknown =>
    all.slice(0, sign(all)).findLast(({ does }) => does === 'scale')?.args[0];
  /** The flakes are the only small whole dots. */
  const flakes = (all: readonly Mark[]): { y: number; at: number; alpha: number }[] =>
    all.flatMap(({ does, args, alpha }, at) =>
      does === 'arc' && Number(args[2]) < 7 ? [{ y: Number(args[1]), at, alpha }] : [],
    );

  it.each(next)('stands before the snow, and none falls beside the number: %s', (key) => {
    const all = picture(key);
    expect(flakes(all).length).toBeGreaterThan(50);
    for (const { y, at, alpha } of flakes(all)) {
      expect(at).toBeLessThan(sign(all));
      if (y > 1320) expect(alpha).toBe(0);
    }
    expect(large(all)).toBeCloseTo(1.15, 6);
  });

  it.each(FIRST)('stays as it was in a video that was finished before: %s', (key) => {
    const all = picture(key);
    expect(large(all)).toBe(1);
    expect(flakes(all).every(({ at }) => at > sign(all))).toBe(true);
    expect(flakes(all).some(({ y, alpha }) => y > 1320 && alpha > 0)).toBe(true);
  });
});
