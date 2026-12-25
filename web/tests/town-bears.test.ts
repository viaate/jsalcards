/**
 * The town video of the three bears (video/looks/town-bears.ts): every line has its shot, what happens
 * in a shot follows her words, the times and the count are the story's own, nothing is blue before the
 * day is canceled, and the last picture leads back into the first. The whole play is drawn here on a
 * canvas that only writes down what it is told; the voice's times are made up, as in a silent film.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { flatRoom } from '../video/looks/light.ts';
import type { Frame, Point } from '../video/looks/play.ts';
import { AGAIN, DUSK, FAMILY, TIMES, bears, slideAt } from '../video/looks/town-bears.ts';
import type { TownPlay, TownSet, TownShot } from '../video/looks/town-play.ts';
import { phrases } from '../video/phrases.ts';
import { rehearsal } from '../video/spoken-voice.ts';
import { readTales } from '../video/stories.ts';
import { clockOf, lengthOf } from '../video/town-time.ts';
import { paced } from '../video/town-voice.ts';
import { readTown } from '../video/town-words.ts';

const tale = readTales().find(({ key }) => key === 'bears-bridger-mt-2026');
if (tale?.inThisTown === undefined) throw new Error('the story is gone');
const block = tale.inThisTown;
const facts = tale.facts.map(({ fact }) => fact).join(' ');

const told = readTown(block);
const seconds = lengthOf(block.bars);
const { words, cut } = rehearsal(told.script.text);
const laid = paced(words, { from: 0, to: cut.over, silences: [] }, told.ends, told.lines, seconds);
const heard = phrases(told.script, laid.words);
const clock = clockOf(told.lines, block.bars, heard);

/** What a drawing wrote and which colors it took. */
interface Log {
  readonly texts: string[];
  readonly colors: Set<string>;
  readonly calls: string[];
}
const log: Log = { texts: [], colors: new Set(), calls: [] };

/** A canvas that draws nothing and remembers everything. */
const paper = (): CanvasRenderingContext2D => {
  const kept: Record<string, unknown> = { globalAlpha: 1, canvas: { width: 1080, height: 1920 } };
  const run = { addColorStop: (_: number, color: string) => log.colors.add(color) };
  return new Proxy(kept, {
    get: (own, name: string) => {
      if (name in own) return own[name];
      return (...all: unknown[]): unknown => {
        if (name === 'measureText') return { width: 60 * String(all[0]).length };
        if (name.startsWith('create')) return run;
        if (name === 'fillText') log.texts.push(String(all[0]));
        log.calls.push(
          `${name} ${all.map((v) => (typeof v === 'number' ? v.toFixed(3) : typeof v)).join(' ')}`,
        );
        return undefined;
      };
    },
    set: (own, name: string, value: unknown) => {
      own[name] = value;
      if (typeof value === 'string') log.colors.add(value);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
};

const HUB: Point = [0.2, 0.36];
const METER = 1e-7;
let play: TownPlay = {};

beforeAll(() => {
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      readonly width = 1080;
      readonly height = 1920;
      getContext(): CanvasRenderingContext2D {
        return paper();
      }
    },
  );
  vi.stubGlobal(
    'Path2D',
    class {
      readonly kind = 'path';
    },
  );
  const set: TownSet = {
    heart: HUB,
    hub: HUB,
    axis: 0,
    places: [HUB],
    meter: METER,
    clock,
    name: { left: 40, right: 320, top: 150, low: 165, line: 205 },
  };
  play = bears(set);
  for (const t of moments) film.set(t, drawn(t));
}, 120_000);
afterAll(() => {
  vi.unstubAllGlobals();
});

const shotOf = (line: number): TownShot => {
  const shot = play[line];
  if (shot === undefined) throw new Error(`no shot for line ${String(line)}`);
  return shot;
};
/** Draws the picture of a moment and gives back what was written and which colors were taken. */
const drawn = (t: number): Log => {
  log.texts.length = 0;
  log.calls.length = 0;
  log.colors.clear();
  const now = clock.now(t);
  const shot = shotOf(now.shot.lines[0] ?? 0);
  const frame: Frame = {
    t,
    g: paper(),
    room: { ...flatRoom(0.7) },
    ground: ([x, y]) => [540 + ((x - HUB[0]) / METER) * 5, 1200 + ((y - HUB[1]) / METER) * 5],
    scale: 5,
    floor: () => new Path2D(),
    bearing: 0,
  };
  shot.draw(frame, now);
  shot.over?.(frame, now);
  return { texts: [...log.texts], colors: new Set(log.colors), calls: [...log.calls] };
};
const LINES = { late: 6, canceled: 8, night: 9, end: 11 } as const;
/** The film, looked at four times a second. */
const moments = Array.from({ length: Math.floor(seconds * 4) }, (_, i) => i / 4);
const film = new Map<number, Log>();
const lineAt = (t: number): number => clock.now(t).shot.lines[0] ?? 0;
const isBlue = (color: string): boolean =>
  /#7fd4ff/i.test(color) || /rgba?\(127[ ,]+212[ ,]+255/.test(color);

describe('the shots', () => {
  it('has one of its own for every line that is cut to, seen from one camera', () => {
    for (const { lines } of clock.shots) {
      const shot = shotOf(lines[0] ?? 0);
      expect([shot.seat, shot.stage].filter((one) => one !== undefined)).toHaveLength(1);
    }
  });

  it('draws something at every moment, and the same thing whenever it is asked', () => {
    expect(film.size).toBeGreaterThan(100);
    for (const { calls } of film.values()) expect(calls.length).toBeGreaterThan(3);
    for (const t of [0, 5, 9, 12.4, 18.3, 24]) expect(drawn(t).calls).toEqual(drawn(t).calls);
  });
});

describe('what the picture claims', () => {
  it('has three bears: one mother, and two clearly smaller', () => {
    expect(facts).toMatch(/a mother black bear and her two yearlings/);
    const [large = 0, ...small] = FAMILY.map(({ size }) => size).sort((a, b) => b - a);
    expect(small).toHaveLength(2);
    for (const size of small) expect(size).toBeLessThan(large * 0.75);
  });

  it('shows the two times of the story and no other', () => {
    expect(facts).toMatch(/delayed start until 10 a\.m\./);
    expect(facts).toMatch(/at about 8:30 that night/);
    expect(TIMES).toEqual({ late: 600, night: 510 });
    const seen = [...film].flatMap(([t, { texts }]) =>
      texts.filter((text) => text.includes(':')).map((text) => ({ text, line: lineAt(t) })),
    );
    expect(new Set(seen.map(({ text, line }) => `${text} ${String(line)}`))).toEqual(
      new Set([`10:00 ${String(LINES.late)}`, `8:30 ${String(LINES.night)}`]),
    );
  });

  it('gives the day only once she says the year', () => {
    const { plate } = shotOf(4);
    const down = (t: number): number => plate?.(clock.now(t)).down ?? 0;
    expect(plate?.(clock.now(13)).text).toBe('May 20, 2026');
    expect(facts).toContain('May 20, 2026');
    expect(down(clock.said('2026', 5) - 0.1)).toBe(0);
    expect(down(clock.said('2026', 5) + 0.6)).toBeGreaterThan(0.9);
  });
});

describe('her words and the picture', () => {
  it('brings out 10:00 after the late start, not before', () => {
    const late = clock.said('late', LINES.late);
    expect(drawn(late - 0.1).texts).not.toContain('10:00');
    expect(drawn(late + 0.6).texts).toContain('10:00');
  });

  it('closes the school on "canceled", in that shot alone', () => {
    const off = clock.said('canceled', LINES.canceled);
    const closed = (t: number): number => shotOf(LINES.canceled).closed?.(clock.now(t)) ?? 0;
    expect(closed(off - 0.1)).toBe(0);
    expect(closed(off + 0.3)).toBe(1);
    expect(drawn(off - 0.05).texts).not.toContain('Closed');
    expect(drawn(off + 0.4).texts).toContain('Closed');
    for (const { lines } of clock.shots)
      if (lines[0] !== LINES.canceled) expect(shotOf(lines[0] ?? 0).closed).toBeUndefined();
  });

  it('goes home in the last light: at 8:30 on that day the sun is just over the edge there', () => {
    // How high the sun stands, by the usual formulas: May 20 is day 140, the clock is six hours behind.
    const [year, lat] = [((2 * Math.PI) / 365) * (140 - 1 + 8.5 / 24), (45.29 * Math.PI) / 180];
    const ahead = 229.18 * (0.000075 + 0.001868 * Math.cos(year) - 0.032077 * Math.sin(year) - 0.014615 * Math.cos(2 * year) - 0.040849 * Math.sin(2 * year)); // prettier-ignore
    const tilt = 0.006918 - 0.399912 * Math.cos(year) + 0.070257 * Math.sin(year) - 0.006758 * Math.cos(2 * year) + 0.000907 * Math.sin(2 * year); // prettier-ignore
    const noon = 12 * 60 + 4 * 108.91 - 6 * 60 - ahead;
    const turn = ((12 * 60 + TIMES.night - noon) / 4) * (Math.PI / 180);
    const high = Math.asin(Math.sin(lat) * Math.sin(tilt) + Math.cos(lat) * Math.cos(tilt) * Math.cos(turn)); // prettier-ignore
    expect((high * 180) / Math.PI).toBeGreaterThan(0);
    expect((high * 180) / Math.PI).toBeLessThan(4);
    for (const [t, { colors }] of film)
      expect(colors.has(DUSK), String(t)).toBe(lineAt(t) === LINES.night);
  });

  it('draws nothing blue before the day is canceled, and nothing blue in the evening after', () => {
    const off = clock.said('canceled', LINES.canceled);
    for (const [t, { colors }] of film) {
      if (lineAt(t) === LINES.canceled && t >= off - 0.05) continue;
      expect([...colors].filter(isBlue)).toEqual([]);
    }
  });
});

describe('the words that stand there already', () => {
  const written = (line: number, t: number): boolean =>
    shotOf(line).written?.(clock.now(t)) !== false;

  it('leaves the town, the state and the day to the sign, and "detention" to the board', () => {
    const sign = clock.said('Bridger', 5);
    expect(written(4, sign - 0.1)).toBe(true);
    expect(written(4, sign + 0.1)).toBe(false);
    const board = clock.said('detention', 10);
    expect(written(10, board - 0.1)).toBe(true);
    expect(written(10, board + 0.1)).toBe(false);
    expect(drawn(board + 0.1).texts).toContain('DETENTION');
  });

  it('keeps no caption over a cut into the office', () => {
    const { from } = clock.shots.find(({ lines }) => lines.includes(2)) ?? { from: 0 };
    expect(written(2, from)).toBe(false);
    expect(written(2, clock.said("You can't call", 2) + 0.02)).toBe(true);
  });
});

describe('the ending', () => {
  const { from, to } = clock.shots.at(-1) ?? { from: 0, to: 0 };

  it('writes our name once: her words begin after it', () => {
    const written = shotOf(LINES.end).written;
    const can = clock.said("can't", LINES.end);
    expect(written?.(clock.now(can - 0.1))).toBe(false);
    expect(written?.(clock.now(can + 0.05))).toBe(true);
  });

  it('lets the small bear slide down the letter and climb up again', () => {
    const at = (t: number): number => slideAt(t - from, to - t, to - from);
    expect(at(from)).toBe(0);
    expect(at(to - AGAIN - 0.1)).toBe(1);
    expect(at(to - 0.03)).toBeCloseTo(0, 1);
  });

  it('falls towards the place at which the film begins', () => {
    const last = shotOf(LINES.end).seat?.(clock.now(to - 1e-4));
    const first = shotOf(0).seat?.(clock.now(0));
    const before = shotOf(LINES.end).seat?.(clock.now(to - 0.5));
    if (last === undefined || first === undefined || before === undefined) throw new Error('?');
    expect(last.on).toEqual(first.on);
    expect(last.x).toBeCloseTo(first.x, 0);
    expect(last.y).toBeCloseTo(first.y, 0);
    expect(last.zoom).toBeGreaterThan(before.zoom + 2.5);
  });
});
