/**
 * The play of the lion that takes English (video/looks/town-lion.ts): every line has its own shot,
 * the pictures follow her words, nothing in it is blue, for nobody says the school was closed, and the last
 * picture's door is the door of the first. The page has a canvas; here one stands in that writes down
 * what color it is given.
 */
import { describe, expect, it, vi } from 'vitest';

import { mercator } from '../video/camera.ts';
import type * as BlockLook from '../video/looks/block.ts';
import { LION, LION_STRIDE, prowling } from '../video/looks/cougar.ts';
import type * as LionClass from '../video/looks/lion-class.ts';
import { CLOCK } from '../video/looks/lion-class.ts';
import { sightOf } from '../video/looks/town-ground.ts';
import { lion } from '../video/looks/town-lion.ts';
import type { TownPlay, TownSet } from '../video/looks/town-play.ts';
import { phrases } from '../video/phrases.ts';
import { rehearsal } from '../video/spoken-voice.ts';
import { readTales } from '../video/stories.ts';
import { FPS } from '../video/story.ts';
import { clockOf, lengthOf } from '../video/town-time.ts';
import type { TownClock } from '../video/town-time.ts';
import { paced } from '../video/town-voice.ts';
import { readTown } from '../video/town-words.ts';
import type { Town } from '../video/town-words.ts';

type Quad = readonly (readonly [number, number])[];
const seen = vi.hoisted(() => ({
  gates: [] as { at: Quad; open: number }[],
  papers: [] as (string | undefined)[],
  crowd: 0,
}));
vi.mock('../video/looks/lion-class.ts', async (original) => {
  const all = await original<typeof LionClass>();
  return {
    ...all,
    drawGate: (...[g, at, how]: Parameters<typeof all.drawGate>): void => {
      seen.gates.push({ at: [at(0, 0, 0), at(1, 0, 0), at(1, 1, 0), at(0, 1, 0)], open: how.open });
      all.drawGate(g, at, how);
    },
  };
});
vi.mock('../video/looks/block.ts', async (original) => {
  const all = await original<typeof BlockLook>();
  return {
    ...all,
    drawBlock: (...args: Parameters<typeof all.drawBlock>): void => {
      seen.crowd += 1;
      all.drawBlock(...args);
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

const tale = readTales().find(({ key }) => key === 'mountain-lion-pescadero-ca-2022');
if (tale?.inThisTown === undefined) throw new Error('the story is gone');
const TOWN: Town = tale.inThisTown;
const told = readTown(TOWN);
const seconds = lengthOf(TOWN.bars);
const clock: TownClock = ((): TownClock => {
  const { words, cut } = rehearsal(told.script.text);
  const laid = paced(words, { from: 0, to: cut.over, silences: [] }, told.ends, told.lines, seconds); // prettier-ignore
  return clockOf(told.lines, TOWN.bars, phrases(told.script, laid.words));
})();
const HUB = mercator({ lon: -122.38, lat: 37.25 });
const set: TownSet = {
  heart: HUB,
  hub: HUB,
  axis: 40,
  places: [HUB],
  meter: 1 / (40_075_017 * Math.cos((37.25 * Math.PI) / 180)),
  clock,
  name: { left: 27, right: 333, top: 138, low: 148, line: 185 },
};

const play: TownPlay = lion(set);

const at = (t: number): NonNullable<TownPlay[number]> => {
  const shot = play[clock.now(t).line];
  if (shot === undefined) throw new Error(`nothing at ${String(t)}`);
  return shot;
};
/** Draws the shot at this second, and says what was drawn. */
const draw = (t: number): { colors: string[]; texts: string[]; people: number } => {
  colors.clear();
  texts.clear();
  seen.gates.length = 0;
  seen.crowd = 0;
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
  return { colors: [...colors], texts: [...texts], people: seen.crowd };
};
const parts = (color: string): number[] => {
  const hex = /^#([0-9a-f]{6})/i.exec(color)?.[1];
  if (hex !== undefined) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
};
const isBlue = (color: string): boolean => {
  const [r = 0, green = 0, b = 0] = parts(color);
  // Lilac is a shirt, and no blue.
  return b > 90 && b > r + 30 && green > r;
};
const cut = (line: number): number =>
  clock.shots.find(({ lines }) => lines.includes(line))?.from ?? 0;

describe('the lion that takes English', () => {
  it('has a shot of its own for every line that is played', () => {
    TOWN.lines.forEach((_, i) => {
      const shot = play[clock.now(clock.lines[i]?.from ?? 0).line];
      const line = told.lines[i];
      if (line?.scene !== 'play' || line.stay) return;
      expect(play[i], `line ${String(i)}`).toBeDefined();
      expect(shot?.seat ?? shot?.stage, `line ${String(i)}`).toBeDefined();
    });
  });

  it('can be drawn at any second, and twice alike', () => {
    for (let frame = 0; frame < seconds * FPS; frame += 31) {
      const once = draw(frame / FPS);
      expect(draw(frame / FPS)).toEqual(once);
    }
  });

  it('is blue nowhere: they were sent home, and nobody says the school was closed', () => {
    expect(tale.how).toMatch(/^sent /);
    for (let frame = 0; frame < seconds * FPS; frame += 11)
      expect(draw(frame / FPS).colors.filter(isBlue), `frame ${String(frame)}`).toEqual([]);
    for (const [line, shot] of Object.entries(play)) expect(shot.closed, line).toBeUndefined();
  });

  it('puts the light of the school out as they are sent home', () => {
    const line = TOWN.lines.findIndex(({ say }) => say.includes('sent home'));
    const light = (t: number): number => at(t).school?.(clock.now(t)) ?? 0;
    expect(light(cut(line))).toBe(1);
    expect(light(clock.said('else', line))).toBe(1);
    expect(light((clock.lines[line]?.to ?? 0) - 0.1)).toBeLessThan(0.3);
  });

  it('opens the door of an empty room on a final exam, and nobody is in there', () => {
    const line = TOWN.lines.findIndex(({ say }) => say.includes('walked in'));
    const shut = draw(cut(line));
    expect(shut.texts).toEqual(expect.arrayContaining(['FINAL', 'EXAM']));
    expect(shut.people).toBe(0);
    expect(seen.gates[0]?.open).toBeLessThan(0.05);
    expect(draw(clock.said('walked', line) + 0.4).people).toBe(0);
    expect(seen.gates[0]?.open).toBeGreaterThan(0.4);
  });

  it('writes nothing in the picture that the story does not say', () => {
    const all = new Set<string>();
    for (let frame = 0; frame < seconds * FPS; frame += 13)
      for (const text of draw(frame / FPS).texts) all.add(text);
    const facts = JSON.stringify([TOWN, tale]).toLowerCase();
    expect(all.size).toBeGreaterThan(2);
    for (const text of all) expect(facts, text).toContain(text.toLowerCase());
    // The clocks on the walls show the time at which the sheriff's office was called.
    const [, hour, minute] = /called at about (\d+):(\d+) in the morning/.exec(facts) ?? [];
    expect(CLOCK).toBe(Number(hour) * 60 + Number(minute));
  });

  it('ends with the door of its first picture, where that stands', () => {
    draw(0);
    const first = seen.gates[0]?.at ?? [];
    draw(seconds - 1e-6);
    const last = seen.gates.at(-1)?.at ?? [];
    expect(first).toHaveLength(4);
    first.forEach(([x, y], i) => {
      expect(Math.abs((last[i]?.[0] ?? 0) - x)).toBeLessThan(2);
      expect(Math.abs((last[i]?.[1] ?? 0) - y)).toBeLessThan(2);
    });
    expect(seen.gates.at(-1)?.open).toBe(0);
  });

  it('never has two doors in one picture', () => {
    for (let t = cut(TOWN.lines.length - 1); t < seconds; t += 1 / FPS) {
      draw(t);
      expect(seen.gates.length, t.toFixed(2)).toBeLessThan(2);
    }
  });

  it('comes back into the room of its first picture, with nothing written over it', () => {
    const first = draw(0);
    const last = draw(seconds - 1e-6);
    expect(last.people).toBe(first.people);
    expect(last.people).toBeGreaterThan(0);
    expect(last.texts).toEqual(first.texts);
    expect(at(seconds - 0.1).written?.(clock.now(seconds - 0.1))).toBe(false);
  });

  it('leaves the name of the town to its sign, which lights up when she says it', () => {
    const line = TOWN.lines.findIndex(({ say }) => say.startsWith('Pescadero'));
    const says = clock.said('Pescadero', line);
    const shot = at(says);
    const written = (t: number): boolean | undefined => shot.written?.(clock.now(t));
    expect(written(says + 0.1)).toBe(false);
    expect(written(clock.said('2022', line) + 0.1)).toBe(true);
    const [from = 0, over = 0] = shot.lights ?? [];
    expect(Math.abs(cut(line) + from + over - says)).toBeLessThan(0.1);
  });

  it('writes no word of the line before over the desert', () => {
    const line = TOWN.lines.findIndex(({ say }) => say.includes('still owes'));
    const written = (t: number): boolean | undefined => at(t).written?.(clock.now(t));
    expect(written(cut(line))).toBe(false);
    expect(written(clock.said('still', line))).toBe(true);
  });

  it('opens that door on "who walks" and not before, and writes our name once', () => {
    draw(clock.said('who walks') - 0.05);
    expect(seen.gates.at(-1)?.open).toBe(0);
    draw(clock.said('into class'));
    expect(seen.gates.at(-1)?.open).toBeGreaterThan(0.5);
    const written = (t: number): boolean | undefined => at(t).written?.(clock.now(t));
    expect(written(clock.said('Snowlight') + 0.05)).toBe(false);
    expect(written(clock.said("can't") + 0.05)).toBe(true);
  });
});

describe('its walk', () => {
  it('puts the paw that stands down where it stood: it does not slide', () => {
    // A paw on the ground goes back under the body as far as the body goes on.
    const low = (round: number): number[] =>
      prowling(round).paws.flatMap(([, , z], i) => (z < 0.012 ? [i] : []));
    for (let k = 0; k < 40; k++) {
      const [a, b] = [k / 40, (k + 0.25) / 40];
      const [before, after] = [prowling(a).paws, prowling(b).paws];
      const both = low(a).filter((i) => low(b).includes(i));
      expect(both.length).toBeGreaterThanOrEqual(1);
      const slides = both.map((i) => Math.abs((after[i]?.[0] ?? 0) + (b - a) * LION_STRIDE - (before[i]?.[0] ?? 0))); // prettier-ignore
      expect(Math.min(...slides)).toBeLessThan(0.02);
    }
  });

  it('is that of an animal with a long tail: longer than half its back', () => {
    const { spine, tail } = LION.STAND;
    const long = (all: readonly (readonly [number, number, number])[]): number =>
      all.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, k) => v - (all[i]?.[k] ?? 0))), 0); // prettier-ignore
    expect(long(tail)).toBeGreaterThan(0.5 * long(spine));
  });
});
