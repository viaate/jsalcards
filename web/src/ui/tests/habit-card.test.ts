import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { habitCopy, ladder } from '../../copy-habit';
import type { Tier, Whose } from '../../copy-habit';
import type { Habit } from '../../data/habit';
import { LOOKS, TIERS } from '../habit-art';
import { PLANS, createHabitSharer, drawHabit } from '../habit-card';
import type { HabitKind, HabitPicture } from '../habit-card';
import { LEFT, RIGHT } from '../share-card';
import type { Face } from '../share-card';

/** Every place here is made up: no district is 99xxxxx, no school A99xxxxx. */
const NAMES = [
  'Maple Street School',
  'Oak',
  'Maple Street-Pine Hollow Regional High School of Science and Technology',
  'The Maple Street Consolidated Independent School District of Upper Pine Hollow and Lower Oak Township',
  'Maplestreetpinehollowconsolidatedschool',
];
const KINDS: readonly HabitKind[] = ['story', 'chat'];

/** The phrase `n` of a tier: file number n picks ladder n (0 to 4). */
const habitOf = (tier: Tier, n: number, over: Partial<Habit> = {}): Habit => {
  const row = { 1: [3, 9], 2: [4, 8], 3: [6, 6], 4: [8, 4], 5: [10, 5] } as const;
  const [none, near] = row[tier];
  return { part: n, tier, days: 12, none, home: 0, near, storms: 8, winters: 5, ...over };
};
const picture = (habit: Habit, name = NAMES[0] ?? '', whose: Whose = 'public'): HabitPicture => ({
  id: '9900048',
  name,
  whose,
  habit,
  host: 'snowlightmap.com',
});

/** Made-up faces, near Geist's own widths and wider: the same on any machine. */
const faceOf =
  (times: number): Face =>
  (text, weight) => {
    const advance = text.length * (weight >= 650 ? 57 : 53) * times;
    return { advance, left: 0, right: advance };
  };

interface Line {
  text: string;
  size: number;
  left: number;
  right: number;
  y: number;
  color: string;
}
interface Dot {
  x: number;
  y: number;
  r: number;
  color: string;
}

/** What a picture draws: its lines of words, its round dots, and the snowflake's own corners. */
function drawn(
  habit: HabitPicture,
  kind: HabitKind,
  times = 1,
): { lines: Line[]; dots: Dot[]; flake: { left: number; right: number; top: number } } {
  const letters: { text: string; size: number; x: number; y: number; color: string }[] = [];
  const dots: Dot[] = [];
  const corners: [number, number][] = [];
  const shade = { addColorStop: () => undefined };
  let clipped = false;
  const ctx = {
    font: '',
    fillStyle: '' as unknown,
    fillText(text: string, x: number, y: number) {
      const size = Number(/([\d.]+)px/u.exec(this.font)?.[1]);
      letters.push({ text, size, x, y, color: String(this.fillStyle) });
    },
    arc(x: number, y: number, r: number) {
      dots.push({ x, y, r, color: String(this.fillStyle) });
    },
    createLinearGradient: () => shade,
    createRadialGradient: () => shade,
    fillRect: () => undefined,
    beginPath: () => undefined,
    closePath: () => undefined,
    quadraticCurveTo: () => undefined,
    fill: () => undefined,
    save: () => undefined,
    clip: () => {
      clipped = true;
    },
    restore: () => {
      clipped = false;
    },
    moveTo(x: number, y: number) {
      if (clipped) corners.push([x, y]);
    },
    lineTo(x: number, y: number) {
      if (clipped) corners.push([x, y]);
    },
  };
  drawHabit(ctx as unknown as CanvasRenderingContext2D, habit, kind, faceOf(times));
  const lines: Line[] = [];
  for (const { text, size, x, y, color } of letters) {
    const right = x + (57 * times * size) / 100;
    const last = lines.at(-1);
    // A letter starting before the one before it, or on another height, starts a line.
    if (last?.y !== y || last.size !== size || x < last.left || x > last.right + size) {
      lines.push({ text, size, left: x, right, y, color });
    } else {
      last.text += text;
      last.right = right;
    }
  }
  return {
    lines,
    dots,
    flake: {
      left: Math.min(...corners.map(([x]) => x)),
      right: Math.max(...corners.map(([x]) => x)),
      top: Math.min(...corners.map(([, y]) => y)),
    },
  };
}

const plain = (text: string): string => text.replaceAll('\u00a0', ' ');
/** The words of the lines, in the order drawn. */
const said = (lines: readonly Line[]): string => plain(lines.map(({ text }) => text).join(' '));

describe('the picture for a friend', () => {
  it('has every phrase and every length of name whole, in its bounds, on lines that do not touch', () => {
    for (const kind of KINDS) {
      const { height, top, bottom } = PLANS[kind];
      for (const name of NAMES) {
        for (const times of [0.92, 1, 1.12]) {
          for (const tier of TIERS) {
            for (let n = 0; n < 5; n += 1) {
              const at = `${kind} ${String(tier)}/${String(n)} x${String(times)} ${name}`;
              const { lines, flake } = drawn(picture(habitOf(tier, n), name), kind, times);
              const phrase = habitCopy.phrases[tier][ladder(n)] ?? '';
              expect(said(lines), at).toContain(phrase);
              expect(said(lines).replaceAll(' ', ''), at).toContain(name.replaceAll(' ', ''));
              for (const line of lines) {
                expect(line.left, `${at}: ${line.text}`).toBeGreaterThanOrEqual(LEFT - 1);
                // The last letter's own spacing is air.
                expect(line.right, `${at}: ${line.text}`).toBeLessThanOrEqual(RIGHT + 8);
                expect(line.size, `${at}: ${line.text}`).toBeGreaterThanOrEqual(42);
                expect(line.y - 0.72 * line.size, `${at}: ${line.text}`).toBeGreaterThanOrEqual(
                  top - 3,
                );
                expect(line.y, `${at}: ${line.text}`).toBeLessThanOrEqual(bottom);
              }
              expect(bottom).toBeLessThan(height);
              // No line of words on another, and none on the snowflake.
              for (const [i, one] of lines.entries()) {
                for (const other of lines.slice(i + 1)) {
                  const beside = one.right <= other.left || other.right <= one.left;
                  const [high, low] = one.y < other.y ? [one, other] : [other, one];
                  expect(
                    beside || low.y - 0.72 * low.size > high.y,
                    `${at}: "${one.text}" on "${other.text}"`,
                  ).toBe(true);
                }
                const over = one.y > flake.top && one.left < flake.right && one.right > flake.left;
                if (over) {
                  // Only the words in the snow stand lower than it.
                  expect(one.color, `${at}: "${one.text}" on the snowflake`).toMatch(
                    /^#(?:0b1b2a|3d566b|0b84cc)$/u,
                  );
                }
              }
            }
          }
        }
      }
    }
  });

  it('says whose days, the two counts with their names, the question and the site', () => {
    const { lines } = drawn(picture(habitOf(1, 0), 'Maple Street School'), 'chat');
    const words = lines.map(({ text }) => plain(text));
    for (const each of [
      'Storm days with no school,',
      'Actually cooked',
      '3 of 12',
      'about 9',
      'Its district',
      'Districts nearby',
      'Closes less',
      'Closes more',
      'How cooked are you?',
      'snowlightmap.com',
    ]) {
      expect(said(lines)).toContain(each);
    }
    expect(said(lines)).toContain('from 5 winters');
    expect(words.join(' ')).not.toContain('rank');
    const district = said(drawn(picture(habitOf(4, 0), 'Oak', 'district'), 'story').lines);
    expect(district).toContain('This district');
    const own = said(drawn(picture(habitOf(4, 0, { home: 2 }), 'Oak', 'private'), 'story').lines);
    expect(own).toContain('This school');
    expect(own).toContain('no school in the building');
  });

  it('keeps every count whole at its longest', () => {
    for (const kind of KINDS) {
      for (const over of [
        { days: 128, none: 127, near: 128, winters: 12 },
        { days: 128, none: 118, near: 106, winters: 12, home: 60 },
        { days: 6, none: 6, near: 0, winters: 1 },
      ]) {
        const { lines } = drawn(picture(habitOf(5, 2, over)), kind, 1.12);
        const counts = lines.filter(({ size, y }) => size >= 60 && y > PLANS[kind].height / 2);
        expect(counts).toHaveLength(2);
        const [one, other] = counts;
        expect(plain(one?.text ?? '')).toBe(`${String(over.none)} of ${String(over.days)}`);
        expect(one?.right ?? 0).toBeLessThan(other?.left ?? 0);
        expect(other?.right ?? 0).toBeLessThanOrEqual(RIGHT + 8);
      }
    }
  });

  it('marks the place’s own of the five along the hill, further right the more easily it gives a day', () => {
    let before = 0;
    for (const tier of TIERS) {
      const { dots, flake } = drawn(picture(habitOf(tier, 0)), 'chat');
      const marks = dots.filter(({ color }) => color === '#0b84cc' || color === '#a9c4d8');
      expect(marks).toHaveLength(5);
      const own = marks.filter(({ color }) => color === '#0b84cc');
      expect(own).toHaveLength(1);
      expect(own[0]?.x).toBeCloseTo(1080 * LOOKS[tier].at);
      expect((flake.left + flake.right) / 2).toBeCloseTo(own[0]?.x ?? 0, 0);
      expect(own[0]?.x ?? 0).toBeGreaterThan(before);
      before = own[0]?.x ?? 0;
    }
  });
});

describe('sending it', () => {
  const share = vi.fn<(data: ShareData) => Promise<void>>();
  const writeText = vi.fn<(text: string) => Promise<void>>();
  const saved: string[] = [];
  const toBlob = vi.fn<(done: BlobCallback) => void>();
  let png: Blob | null = new Blob(['x'], { type: 'image/png' });

  beforeEach(() => {
    png = new Blob(['x'], { type: 'image/png' });
    share.mockReset().mockResolvedValue();
    writeText.mockReset().mockResolvedValue();
    saved.length = 0;
    Object.assign(navigator, { canShare: () => true, share });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined });
    const shade = { addColorStop: () => undefined };
    const ctx = new Proxy(
      {},
      {
        get: (_, name) => {
          if (name === 'measureText')
            return (text: string) => ({
              width: text.length * 50,
              actualBoundingBoxLeft: 0,
              actualBoundingBoxRight: text.length * 50,
            });
          return String(name).startsWith('create') ? () => shade : () => undefined;
        },
        set: () => true,
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    toBlob.mockReset().mockImplementation((done) => {
      done(png);
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(toBlob);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const name of ['canShare', 'share', 'clipboard']) Reflect.deleteProperty(navigator, name);
  });

  const LINK = 'https://snowlightmap.com/?district=9900048';
  const sharer = (url: string | null = LINK, over: Partial<HabitPicture> = {}) =>
    createHabitSharer({ ...picture(habitOf(1, 0)), ...over, url: () => url });

  it('shares the file, the words and the place’s own link where the device can', async () => {
    const district = { name: 'Maple Street Schools', whose: 'district' } as const;
    expect(await sharer(LINK, district).share('story')).toBe('shared');
    const [sent] = share.mock.calls[0] ?? [];
    expect(sent?.files?.map(({ name, type }) => [name, type])).toEqual([
      ['snowlight-9900048-story.png', 'image/png'],
    ]);
    expect(sent?.url).toBe(LINK);
    expect(sent?.text).toBe(
      'Look how cooked I am at Maple Street Schools. My district is super strict about snow days. How cooked are you?',
    );
    expect(saved).toEqual([]);
  });

  it('says nothing went wrong where the person closed the sheet, and saves nothing', async () => {
    share.mockRejectedValue(new DOMException('closed', 'AbortError'));
    expect(await sharer().share('chat')).toBe('cancelled');
    expect(saved).toEqual([]);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('saves the picture and copies the link where the device cannot share files, or would not', async () => {
    share.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    expect(await sharer().share('chat')).toBe('saved');
    Object.assign(navigator, { canShare: () => false });
    expect(await sharer().share('story')).toBe('saved');
    expect(saved).toEqual(['snowlight-9900048-chat.png', 'snowlight-9900048-story.png']);
    expect(writeText.mock.calls).toEqual([[LINK], [LINK]]);
  });

  it('says only the picture is saved where the link is not copied', async () => {
    Object.assign(navigator, { canShare: () => false });
    writeText.mockRejectedValue(new Error('no'));
    expect(await sharer().share('chat')).toBe('imageSaved');
    expect(await sharer(null).share('chat')).toBe('imageSaved');
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it('says it failed where there is no picture, and makes it again at the next tap', async () => {
    const one = sharer();
    png = null;
    expect(await one.share('chat')).toBe('failed');
    expect(share).not.toHaveBeenCalled();
    png = new Blob(['x'], { type: 'image/png' });
    expect(await one.share('chat')).toBe('shared');
  });

  it('makes each picture once, ahead of the tap', async () => {
    const one = sharer();
    one.prepare();
    await one.share('story');
    await one.share('chat');
    await one.share('chat');
    expect(toBlob).toHaveBeenCalledTimes(2);
  });
});
