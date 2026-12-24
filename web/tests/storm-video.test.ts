/**
 * The storm videos (video/): the day's record read into lights in their true order, the counts
 * that are the lights, the clock's pace, the beats, the camera, and lights drawn as the approved
 * storm card draws them. Every day, school and place here is made up.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { CLOSEST, RUNG, SCREEN, between, fit, onScreen, rungs } from '../video/camera.ts';
import { count } from '../video/count.ts';
import { coreOf, drawLights } from '../video/lights.ts';
import { litOn } from '../video/lit.ts';
import { REGIONS, placeOf, stateOf } from '../video/place.ts';
import {
  BLANK_MINUTES,
  CLOSED,
  LATE,
  isDay,
  offsetOf,
  onOneClock,
  readDay,
  settle,
} from '../video/record.ts';
import type { Change } from '../video/record.ts';
import { readPoints } from '../video/site.ts';
import { FPS, beatFrames, burstsOf, pace, tell } from '../video/story.ts';
import { timing } from '../video/timing.ts';
import { clockText, dateText, dayWords, numberText, weekdayText } from '../video/words.ts';

const DAY = '2027-02-03';
const stamp = { generated_on: '2026-10-14', schools: 100, districts: 9 };

/** A day's file: each school with its [minute, status] changes. */
function dayOf(schools: Record<number, [number, number | null][]>): Record<string, unknown> {
  const entries = Object.entries(schools).map(([school, changes]) => ({
    school: Number(school),
    changes,
  }));
  let previous = -1;
  return {
    schema_version: 1,
    day: DAY,
    generated_at: `${DAY}T23:00:00Z`,
    directory: stamp,
    final: true,
    gaps: entries.map(({ school }) => {
      const gap = school - previous - 1;
      previous = school;
      return gap;
    }),
    counts: entries.map(({ changes }) => changes.length),
    minutes: entries.flatMap(({ changes }) => changes.map(([minute]) => minute)),
    statuses: entries.flatMap(({ changes }) => changes.map(([, status]) => status)),
  };
}

const change = (school: number, minute: number, status: Change['status']): Change => ({
  school,
  minute,
  status,
});
const spot = (school: number): { lon: number; lat: number } => ({
  lon: -90 + school / 10,
  lat: 40 + school / 20,
});

/** Thirty made-up schools: a few the evening before, then two waves in the morning. */
const waves: Change[] = [
  ...[0, 1, 2].map((s) => change(s, -300 + s * 40, CLOSED)),
  ...Array.from({ length: 15 }, (_, i) => change(3 + i, 310, CLOSED)),
  ...Array.from({ length: 12 }, (_, i) => change(18 + i, 340, LATE)),
];

describe('the day the video reads', () => {
  it('reads each school and its changes', () => {
    const record = readDay(dayOf({ 4: [[-120, 1]], 9: [[300, 1], [330, 0]] })); // prettier-ignore
    expect(record.day).toBe(DAY);
    expect(record.runs).toEqual([
      { school: 4, changes: [{ minute: -120, status: LATE }] },
      {
        school: 9,
        changes: [
          { minute: 300, status: LATE },
          { minute: 330, status: CLOSED },
        ],
      },
    ]);
  });

  it('refuses a file that does not hold together', () => {
    const good = dayOf({ 4: [[-120, 1]] });
    expect(() => readDay(null)).toThrow(/does not read/);
    expect(() => readDay({ ...good, schema_version: 2 })).toThrow(/schema_version/);
    expect(() => readDay({ ...good, day: '2027-02-30' })).toThrow(/day/);
    expect(() => readDay({ ...good, counts: [2] })).toThrow(/fewer changes/);
    expect(() => readDay({ ...good, minutes: [1, 2], statuses: [0, 1] })).toThrow(/more changes/);
    expect(() => readDay({ ...good, statuses: ['closed'] })).toThrow(/status/);
    expect(() => readDay(dayOf({ 100: [[0, 0]] }))).toThrow(/not in the directory/);
    expect(() => readDay(dayOf({ 1: [[9, 0], [3, 1]] }))).toThrow(/out of order/); // prettier-ignore
  });

  it('keeps a light on through a short gap in the reading, and no longer one', () => {
    const over = (dark: number): (number | null)[] =>
      settle([
        { minute: 0, status: 0 },
        { minute: 10, status: null },
        { minute: 10 + dark, status: 1 },
      ]).map(({ status }) => status);
    expect(over(BLANK_MINUTES)).toEqual([CLOSED, LATE]);
    expect(over(BLANK_MINUTES + 1)).toEqual([CLOSED, null, LATE]);
  });

  it('keeps a light on that was lost after midnight and comes back the same', () => {
    const same = [
      { minute: -200, status: 0 },
      { minute: 26, status: null },
      { minute: 700, status: 0 },
    ];
    expect(settle(same)).toEqual([{ minute: -200, status: CLOSED }]);
    // Dark from the morning on, it was taken back, whatever came later.
    const morning = same.map((raw) => (raw.minute === 26 ? { ...raw, minute: 370 } : raw));
    expect(settle(morning)).toHaveLength(3);
  });

  it('keeps a status that changed over a gap, and a light taken back for good', () => {
    expect(
      settle([
        { minute: 0, status: 1 },
        { minute: 10, status: null },
        { minute: 15, status: 0 },
        { minute: 90, status: null },
      ]),
    ).toEqual([
      { minute: 0, status: LATE },
      { minute: 15, status: CLOSED },
      { minute: 90, status: null },
    ]);
  });

  it('lights no remote or early dismissal day', () => {
    const record = readDay(dayOf({ 1: [[0, 2]], 2: [[0, 3]], 3: [[0, 0], [5, 2]] })); // prettier-ignore
    expect(record.runs).toEqual([
      {
        school: 3,
        changes: [
          { minute: 0, status: CLOSED },
          { minute: 5, status: null },
        ],
      },
    ]);
  });

  it('puts two time zones in their true order', () => {
    const { runs } = readDay(dayOf({ 1: [[360, 0]], 2: [[330, 0]] }));
    const zone = (school: number): string =>
      school === 1 ? 'America/New_York' : 'America/Chicago';
    expect(onOneClock({ day: DAY, runs }, zone, 'America/New_York')).toEqual([
      change(1, 360, CLOSED),
      change(2, 390, CLOSED),
    ]);
    expect(offsetOf('America/New_York', DAY)).toBe(-300);
    expect(offsetOf('America/New_York', '2027-05-03')).toBe(-240);
  });

  it('knows a day from a string', () => {
    expect(isDay('2026-12-15')).toBe(true);
    expect(isDay('2026-13-15')).toBe(false);
    expect(isDay('Dec 15')).toBe(false);
  });
});

describe('the directory the video reads', () => {
  it('reads each school’s place and district', () => {
    const bytes = Buffer.alloc(16 + 13 * 2);
    bytes.write('SLPT', 0, 'latin1');
    bytes.writeUInt16LE(1, 4);
    bytes.writeUInt16LE(13, 6);
    bytes.writeUInt32LE(2, 8);
    bytes.writeInt32LE(-90_500_000, 16);
    bytes.writeInt32LE(41_250_000, 20);
    bytes.writeUInt32LE(7, 24);
    bytes.writeUInt32LE(0xffffffff, 29 + 8);
    const read = readPoints(bytes, { ...stamp, schools: 2 });
    expect([...read.lngLat.slice(0, 2)]).toEqual([-90.5, 41.25]);
    expect([...read.district]).toEqual([7, -1]);
    expect(() => readPoints(bytes, stamp)).toThrow(/do not read/);
  });
});

describe('the place', () => {
  it('knows the country, a state by name or code, and a region', () => {
    expect(placeOf('us').name).toBe('United States');
    expect(placeOf('MI')).toEqual(placeOf('Michigan'));
    expect([...placeOf('west virginia').states]).toEqual(['WV']);
    expect(placeOf('Great Lakes').name).toBe('The Great Lakes');
    expect(() => placeOf('Atlantis')).toThrow(/no place named/);
    expect(() => placeOf('Hawaii')).toThrow(/no place named/);
  });

  it('names only states of the map in its regions', () => {
    const all = placeOf('us').states;
    expect(all.size).toBe(49);
    for (const { states } of Object.values(REGIONS)) {
      expect(states.filter((state) => !all.has(state))).toEqual([]);
    }
  });

  it('finds a school’s state by its id, or by where it stands', () => {
    const shape = { name: 'Ohio', rings: [[-10, 0, 0, 0, 0, 10, -10, 10]] };
    expect(stateOf('260000100001', 0, 0, [])).toBe('MI');
    expect(stateOf('Z1234567', -5, 5, [shape])).toBe('OH');
    expect(stateOf('Z1234567', 5, 5, [shape])).toBeNull();
    // A Bureau of Indian Education school's id names no state, and a coast is drawn roughly.
    expect(stateOf('590000100001', -5, 5, [shape])).toBe('OH');
    expect(stateOf('Z1234567', 0.1, 10.1, [shape])).toBe('OH');
  });
});

describe('the story', () => {
  it('ends at the first minute the most schools were closed, whatever the late ones do', () => {
    const turned = [change(20, 400, CLOSED), change(21, 400, null), change(22, 500, null)];
    expect(tell([...waves, ...turned], spot)).toMatchObject({ end: 400, closed: 19, late: 10 });
  });

  it('is about the late schools on a day that is mostly late', () => {
    const late = waves.map(({ school, minute }) =>
      change(school, minute, school < 5 ? CLOSED : LATE),
    );
    expect(tell([...late, change(40, 500, CLOSED), change(6, 500, null)], spot)).toMatchObject({
      lead: LATE,
      end: 340,
      closed: 5,
      late: 25,
    });
  });

  it('counts what is lit at its end, and nothing after it', () => {
    const story = tell([...waves, change(0, 600, null), change(99, 700, CLOSED)], spot);
    expect(story).toMatchObject({ start: -300, end: 340, closed: 18, late: 12 });
    expect(story.schools).toHaveLength(30);
    expect(story.schools[3]).toEqual(spot(3));
  });

  it('keeps the schools around it apart, up to its end', () => {
    const story = tell(waves, spot, [change(50, 0, CLOSED), change(51, 900, CLOSED)]);
    expect(story.around.schools).toEqual([spot(50)]);
    expect(story.closed + story.late).toBe(30);
  });

  it('is told by noon, or whole on a day with nothing before', () => {
    const late = [change(40, 1200, CLOSED), change(41, 1210, CLOSED)];
    const told = tell([...waves, ...late], spot);
    expect(told.end).toBeLessThanOrEqual(720);
    expect(told.closed + told.late).toBe(30);
    expect(tell(late, spot).closed).toBe(2);
  });

  it('refuses a day with nothing to tell', () => {
    expect(() => tell([], spot)).toThrow(/no school/);
  });

  it('counts a burst by the lights that come on or change color', () => {
    const story = tell([change(1, 0, LATE), change(1, 5, CLOSED), change(2, 5, CLOSED)], spot);
    expect(burstsOf(story)).toEqual([
      { minute: 0, lit: 1 },
      { minute: 5, lit: 2 },
    ]);
  });

  it('runs its clock forward from start to end, slower where many light', () => {
    const story = tell(waves, spot);
    const at = pace(story);
    const minutes = Array.from({ length: 101 }, (_, i) => at(i / 100));
    expect(minutes[0]).toBe(story.start);
    expect(minutes[100]).toBe(story.end);
    for (let i = 1; i < minutes.length; i++) {
      expect(minutes[i]).toBeGreaterThan(minutes[i - 1] ?? Infinity);
    }
    // The last half hour, with nearly every light, gets more than its share of the time.
    const share = minutes.filter((minute) => minute >= 310).length / minutes.length;
    expect(share).toBeGreaterThan(0.2);
  });

  it('holds for a story that is one single minute', () => {
    const at = pace(tell([change(1, 60, CLOSED)], spot));
    expect([at(0), at(0.5), at(1)]).toEqual([60, 60, 60]);
  });
});

describe('the timing', () => {
  const story = tell(waves, spot);
  const parts = { seconds: 10, open: 0.8, back: 0.6, hold: 1, bpm: null };

  it('opens and ends on every light, and never goes back while it builds', () => {
    const { beats, from, to } = timing(story, parts);
    expect(beats).toHaveLength(300);
    const last = beats.length - 1;
    for (const frame of [0, last]) {
      const lit = [...litOn({ beats }, story.changes, frame).values()];
      expect(lit).toHaveLength(30);
      expect(lit.filter(({ status }) => status === CLOSED)).toHaveLength(story.closed);
    }
    // Back at its start, the first light is on and counted.
    for (const frame of [from - 1, from]) {
      expect(litOn({ beats }, story.changes, frame).size).toBe(1);
    }
    for (let frame = from + 1; frame <= to; frame++) {
      expect(beats[frame]?.minute).toBeGreaterThanOrEqual(beats[frame - 1]?.minute ?? Infinity);
    }
  });

  it('changes the lights and the clock only on a beat', () => {
    const { beats, from, to } = timing(story, { ...parts, bpm: 120 });
    const ticks = new Set(beatFrames(120, 0, 300));
    expect(ticks).toContain(from);
    expect(ticks).toContain(to);
    for (let frame = from + 1; frame <= to; frame++) {
      if (beats[frame]?.minute !== beats[frame - 1]?.minute) expect(ticks).toContain(frame);
    }
    expect(beats.at(-1)?.minute).toBe(story.end);
  });

  it('puts beats where the music has them', () => {
    expect(beatFrames(120, 0, 60)).toEqual([0, 15, 30, 45, 60]);
    // 128 beats a minute fall between frames: each on the nearest, with no drift.
    const frames = beatFrames(128, 0, 60 * FPS);
    expect(frames).toHaveLength(129);
    expect(frames.at(-1)).toBe(60 * FPS);
  });

  it('refuses parts that leave no time to build', () => {
    expect(() => timing(story, { ...parts, seconds: 3, hold: 2 })).toThrow(/too short/);
  });

  it('says when each light came on, whichever frames were asked before', () => {
    const { beats, from, to } = timing(story, parts);
    const lit = litOn({ beats }, story.changes, to);
    const since = lit.get(5)?.since ?? -1;
    expect(since).toBeGreaterThan(from);
    expect(litOn({ beats }, story.changes, since - 1).has(5)).toBe(false);
    expect(litOn({ beats }, story.changes, since).has(5)).toBe(true);
    // On the opening every light stands, with no pulse.
    expect(litOn({ beats }, story.changes, 0).get(5)?.since).toBe(-1);
  });
});

describe('the camera', () => {
  const box = { x0: 40, y0: 200, x1: 320, y1: 500 };

  it('puts what it frames in the box', () => {
    const places = [0, 10, 40].map(spot);
    const view = fit(places, box, 0);
    for (const place of places) {
      const [x, y] = onScreen(view, place);
      expect(x).toBeGreaterThanOrEqual(box.x0 - 1e-6);
      expect(x).toBeLessThanOrEqual(box.x1 + 1e-6);
      expect(y).toBeGreaterThanOrEqual(box.y0 - 1e-6);
      expect(y).toBeLessThanOrEqual(box.y1 + 1e-6);
    }
    expect(view.zoom).toBeLessThanOrEqual(CLOSEST);
  });

  it('leaves a few far schools out, and comes no closer than the site’s own lines', () => {
    const near = Array.from({ length: 40 }, (_, i) => spot(i / 10));
    const far = { lon: -120, lat: 40 };
    expect(fit([...near, far], box).zoom).toBeGreaterThan(fit([...near, far], box, 0).zoom + 1);
    expect(fit([spot(1)], box).zoom).toBe(CLOSEST);
  });

  it('moves evenly from one view to another', () => {
    const a = { lon: -95, lat: 38, zoom: 3 };
    const b = { lon: -85, lat: 42, zoom: 6 };
    expect(between(a, b, 0)).toBe(a);
    expect(between(a, b, 1)).toBe(b);
    // Zooming in on one place, that place stays put on its way to the middle.
    const [x0] = onScreen(a, b);
    const [x1] = onScreen(between(a, b, 0.5), b);
    expect(Math.abs(x1 - SCREEN.width / 2)).toBeLessThanOrEqual(Math.abs(x0 - SCREEN.width / 2));
  });

  it('draws ground for everything it will see', () => {
    const way = Array.from({ length: 11 }, (_, i) =>
      between({ lon: -95, lat: 38, zoom: 4 }, { lon: -85, lat: 42, zoom: 5.5 }, i / 10),
    );
    const grounds = rungs(way);
    expect(grounds.length).toBeGreaterThan(1);
    for (const view of way) {
      const under = grounds.find(
        ({ view: { zoom } }) => zoom >= view.zoom - 1e-9 && zoom - view.zoom <= RUNG + 1e-9,
      );
      expect(under).toBeDefined();
      if (under === undefined) continue;
      const scale = 2 ** (view.zoom - under.view.zoom);
      const [x, y] = onScreen(view, under.view);
      expect(x - (under.width * scale) / 2).toBeLessThanOrEqual(0);
      expect(x + (under.width * scale) / 2).toBeGreaterThanOrEqual(SCREEN.width);
      expect(y - (under.height * scale) / 2).toBeLessThanOrEqual(0);
      expect(y + (under.height * scale) / 2).toBeGreaterThanOrEqual(SCREEN.height);
    }
  });
});

describe('the camera’s way', () => {
  const story = tell(waves, spot);
  const wide = [
    { lon: -124.8, lat: 49.4 },
    { lon: -66.9, lat: 24.5 },
  ];
  const job = {
    story,
    place: 'Here',
    day: '2026-12-15',
    why: 'weather',
    zone: 'ET',
    seconds: 10,
    aim: story.schools,
    dots: [],
  };

  it.each([
    { from: 'near', wide: null, bpm: null },
    { from: 'the whole country', wide, bpm: null },
    { from: 'near, on a beat', wide: null, bpm: 97 },
  ])('never stands still or jumps, over the loop too, from $from', (given) => {
    const design = count({ ...job, ...given });
    const { beats } = design;
    const total = beats.length;
    /** How far a lit school and a corner of the screen move from one frame to the next. */
    const moves = beats.map((_, frame) => {
      const [a, b] = [design.camera(frame), design.camera((frame + 1) % total)];
      return Math.max(
        ...[story.schools[0] ?? spot(0), { lon: a.lon + 100 / 2 ** a.zoom, lat: a.lat }].map(
          (p) => {
            const [ax, ay] = onScreen(a, p);
            const [bx, by] = onScreen(b, p);
            return Math.hypot(ax - bx, ay - by);
          },
        ),
      );
    });
    for (const move of moves) {
      expect(move).toBeGreaterThan(0.02);
      expect(move).toBeLessThan(40);
    }
    // The loop's seam is as smooth as the frames beside it.
    expect(moves[total - 1]).toBeLessThan(2 * (moves[total - 2] ?? 0) + 0.1);
  });
});

describe('the words', () => {
  it('writes the clock, the count and the day', () => {
    expect(clockText(0)).toBe('12:00 AM');
    expect(clockText(326.9)).toBe('5:26 AM');
    expect(clockText(-255)).toBe('7:45 PM');
    expect(clockText(725)).toBe('12:05 PM');
    expect([7, 673, 1550, 12_000].map(numberText)).toEqual(['7', '673', '1,550', '12,000']);
    expect(dateText('2026-12-05')).toBe('Dec 5');
    expect(weekdayText('2026-12-15')).toBe('Tuesday');
    expect(dayWords('2026-12-15', 326)).toBe('Tue, Dec 15');
    expect(dayWords('2027-01-01', -1)).toBe('Thu, Dec 31');
  });
});

/** A canvas that writes down each gradient and the area it fills. */
function recorder(): { g: Record<string, unknown>; fills: unknown[] } {
  const fills: unknown[] = [];
  const g: Record<string, unknown> = {
    fillStyle: null,
    createRadialGradient(...circle: number[]) {
      const stops: [number, string][] = [];
      return {
        radius: circle[5],
        stops,
        addColorStop: (at: number, c: string) => stops.push([at, c]),
      };
    },
    fillRect() {
      const { radius, stops } = g.fillStyle as { radius: number; stops: unknown };
      fills.push({ radius, stops });
    },
  };
  return { g, fills };
}

describe('the lights', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('are the approved storm card’s own: sizes, colors and falloff', () => {
    const card = readFileSync(
      resolve(import.meta.dirname, '../../pipeline/snowlight/social/cards/c/card.html'),
      'utf8',
    );
    const part = (from: string, to: string): string => {
      const start = card.indexOf(from);
      const end = card.indexOf(to, start);
      expect(start).toBeGreaterThan(0);
      expect(end).toBeGreaterThan(start);
      return card.slice(start, end);
    };
    const code = [
      "const STATUSES = ['closed', 'delayed', 'remote', 'early_dismissal'];",
      part('const COLOR = {', '\n'),
      part('const coreOf =', '// A storm card'),
      'return { coreOf, drawHalos, drawCores };',
    ].join('\n');
    const theirs = runInNewContext(`(() => {${code}})()`) as {
      coreOf: (count: number) => number;
      drawHalos: (g: unknown, marks: number[][], core: number) => void;
      drawCores: (g: unknown, marks: number[][], core: number) => void;
    };
    for (const count of [1, 9, 40, 300, 5000]) expect(coreOf(count)).toBe(theirs.coreOf(count));

    const core = coreOf(300);
    const wanted = recorder();
    const marks = [[50, 50, 0], [90, 50, 1]]; // prettier-ignore
    theirs.drawHalos(wanted.g, marks, core);
    theirs.drawCores(wanted.g, marks, core);

    const drawn = recorder();
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = (): unknown => drawn.g;
      },
    );
    const drawImage = vi.fn();
    const onto = { drawImage } as unknown as CanvasRenderingContext2D;
    drawLights(
      onto,
      marks.map(([x = 0, y = 0, status]) => ({
        x,
        y,
        status: status === 1 ? LATE : CLOSED,
        age: Infinity,
      })),
      core,
    );
    // Drawn to a quarter of a pixel of the card's size, and in every other way the same.
    const close = (fills: unknown[]): unknown[] =>
      (fills as { radius: number; stops: unknown }[]).map(({ radius, stops }) => ({
        radius: Math.round(radius * 4) / 4,
        stops,
      }));
    expect(close(drawn.fills)).toEqual(close(wanted.fills));
    expect(drawImage).toHaveBeenCalledTimes(4);
  });
});
