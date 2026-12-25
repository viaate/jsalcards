/**
 * "In this town, the school bus runs on jelly": the morning the cold turned the fuel of a town's
 * school buses to gel, on the song's beat. First the joke, a jar, two pumps and a driver with toast;
 * then the real town, the fuel in its pipe, the buses on its real road, its nine public schools, and
 * what one kid said he heard. Its words are the story's `inThisTown` block.
 *
 * Nothing is blue but the schools, and only once they are closed. Fuel is amber and never near toast.
 */
import { mercator } from '../camera.ts';
import { BEAT } from '../town-time.ts';
import type { TownClock } from '../town-time.ts';
import { drawBlock } from './block.ts';
import type { Pen, V2 } from './blob.ts';
import { BUS, GRAPE, drawSoftBus, wobbled } from './jelly-bus.ts';
import type { Put } from './jelly-bus.ts';
import { cutaway } from './jelly-engine.ts';
import { cheering, driver, forecourt } from './jelly-rooms.ts';
import {
  drawFrost,
  drawJar,
  drawPack,
  drawPlume,
  drawToaster,
  gel,
  glint,
  heap,
  pour,
} from './jelly-things.ts';
import { LAMP, W, arrive, chance, draft, gleam, glide, shape, sheet, stageAt } from './light.ts';
import type { Stage as Place } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Point, Seat } from './play.ts';
import { drawFlag, drawSchoolLight } from './school-yard.ts';
import { drawSnowfall } from './snowfall.ts';
import { spring } from './stand.ts';
import { sightOf } from './town-ground.ts';
import { COUNTRY, NORTH } from './town-play.ts';
import type { Stage, TownPlay, TownSet } from './town-play.ts';

const deg = Math.PI / 180;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The day the schools closed, as the story's facts have it. */
export const DAY = 'Mon, Feb 9, 2026';

/** When what she says happens, in seconds of the video. */
export function momentsOf({ said, lines }: Pick<TownClock, 'said' | 'lines'>) {
  const done = (line: number): number => lines[line]?.to ?? 0;
  return {
    big: said('Big', 1),
    take: said('take', 1),
    grape: said('grape', 1),
    grapes: done(1),
    small: said('Small', 2),
    gulp: said('take', 2),
    cherry: said('cherry', 2),
    driver: said('driver', 3),
    toast: said('toast', 3),
    trumbull: said('Trumbull', 5),
    state: said('Connecticut', 5),
    year: said('2026', 5),
    cold: said('cold', 6),
    turned: said('turned', 6),
    gel: said('gel', 6),
    buses: said('Buses', 7),
    stuck: said('stuck', 7),
    so: said('So', 8),
    closed: said('closed', 8),
    kid: said('One kid', 9),
    everybody: said('everybody', 9),
    cheered: said('cheered', 9),
    slice: said('toast', 10),
    did: said('did', 10),
    not: said('not', 10),
    still: done(10),
    snow: said('Snowlight', 11),
    cant: said("can't", 11),
    jelly: said('jelly', 11),
    days: said('snow days', 11),
  };
}
export type Moments = ReturnType<typeof momentsOf>;

/** How far the school that closes as the `i`th of `count` has turned blue at `t`, 0 to 1. */
export const closes = (t: number, from: number, to: number, i: number, count: number): number => {
  const long = 0.26;
  return smooth((t - from - ((to - from - long) * i) / Math.max(1, count - 1)) / long);
};

/** A round of the wobble for each beat of the song. */
const roundAt = (beats: number): number => beats * Math.PI * 2;
/** Harder on the beat, softer after it, and never quite still. */
export const shiver = (beats: number): number =>
  0.62 + 0.5 * Math.exp(-(((beats % 1) + 1) % 1) * 3.2);

/**
 * The town's road that runs past the school, from its northwest end to its southeast one: meters east
 * and north of the school's point. OpenStreetMap's own line, as the map under it draws it.
 */
const ROAD: readonly V2[] = [
  [-127, 322],
  [-89, 282],
  [-61, 258],
  [12, 203],
  [210, 59],
  [278, 12],
  [526, -135],
  [652, -210],
  [735, -256],
];
/** The place so many meters down that road, and which way it runs there (radians, clockwise from east). */
export function onRoad(far: number): { at: V2; way: number } {
  let left = far;
  for (let i = 1; i < ROAD.length; i++) {
    const [a = [0, 0], b = [0, 0]] = [ROAD[i - 1], ROAD[i]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= long || i === ROAD.length - 1) {
      const f = left / long;
      return {
        at: [mix(a[0], b[0], f), mix(a[1], b[1], f)],
        way: Math.atan2(-(b[1] - a[1]), b[0] - a[0]),
      };
    }
    left -= long;
  }
  return { at: [0, 0], way: 0 };
}

export const jelly = ({ hub, heart, axis, places, meter, clock, name }: TownSet): TownPlay => {
  const at = momentsOf(clock);
  const main = sheet();
  const { ink } = main;
  const stage = (more: Partial<Stage>): Stage => ({
    on: [0, 0],
    x: 180,
    y: 500,
    scale: 110,
    pitch: 78,
    bearing: 0,
    town: 0,
    ...more,
  });
  const place = (frame: Frame, way = 0): Place => stageAt(frame, [0, 0], way * deg, 1);
  const near = (since: number, by = 1): number => 1 + 0.018 * by * since;
  /** Draws on the sheet of light, and lays it on the picture. */
  const lit = (g: CanvasRenderingContext2D, much: number, draw: () => void): void => {
    main.clear();
    draw();
    main.shine(g, much);
  };

  // ---- 0: the bus and the jar over the town.
  const LOOKS = axis - 24;
  const SCHOOL = { x: 236, y: 330 };
  const above = (since: number): Seat => ({
    on: hub,
    x: SCHOOL.x - 3 * since,
    y: SCHOOL.y,
    zoom: 15.86 + 0.03 * since,
    pitch: 57,
    bearing: LOOKS + 0.6 * since,
  });
  /** That camera's ground as a stage: the school's place is its zero. */
  const opening = (frame: Frame): Place => stageAt(frame, hub, (LOOKS + 1) * deg, meter);
  /** The same as it stands in the very first picture, wherever the camera is now. */
  const atStart = (frame: Frame): Place => {
    const seat = above(0);
    const size = 512 * 2 ** seat.zoom;
    return opening({ ...frame, ...sightOf({ ...seat, size, scale: meter * size }) });
  };
  /** The bus that runs on it: its tail's place on that stage, how long it is, and how much larger than life. */
  const LONG = 8.6;
  const FIRST = { right: -178, down: 128, grown: 31.5 };
  const busPut =
    (on: Place, slide = 0): Put =>
    (x, y, z) =>
      on.p(FIRST.right + (x + slide) * FIRST.grown, FIRST.down + y * FIRST.grown, z * FIRST.grown);
  /** Where its tank is, along it and up. */
  const TANK = { x: 2.55, z: 1.28 };
  const jarAt = (on: Place, tips: number, off: V2 = [0, 0]) => {
    const [x, y] = on.p(-26, 0, 112);
    return { at: [x + off[0], y + off[1]] as V2, high: on.wide * 146, tips };
  };
  const TIPPED = 116 * deg;
  /** The whole joke: the bus, the funnel in its tank, the jar, and what falls between them. */
  const jellyBus = (
    g: CanvasRenderingContext2D,
    on: Place,
    {
      t,
      beats,
      tips = TIPPED,
      off,
      far = 1,
      slide = 0,
    }: { t: number; beats: number; tips?: number; off?: V2; far?: number; slide?: number },
  ): void => {
    const m = on.wide * FIRST.grown;
    const line = Math.max(2.4, m * 0.045);
    const put = busPut(on, slide);
    const bus = {
      long: LONG,
      windows: 5,
      t,
      round: roundAt(beats),
      wobble: shiver(beats),
      line,
      words: 3.3,
      swell: (s: number) => 0.05 * Math.sin(s * 9 - roundAt(beats)) + 0.04,
    };
    const p = wobbled(put, bus)();
    const jar = jarAt(on, tips, off);
    const [cx, cy] = put(LONG / 2, BUS.half, 0.4);
    gleam(g, [cx, cy], m * 6.4, [255, 206, 120], 0.3);
    lit(g, 0.3, () => {
      drawSoftBus(ink, put, bus);
      // A funnel in its tank, and jelly that heaps up in it.
      const [fx, fy] = p(TANK.x, BUS.half + 0.62, TANK.z + 0.62);
      const [tx, ty] = p(TANK.x, BUS.half, TANK.z - 0.28);
      const r = m * 0.92;
      const rim = (a: number): V2 => [fx + Math.cos(a) * r, fy + Math.sin(a) * r * 0.36];
      const back = Array.from({ length: 13 }, (_, i) => rim(Math.PI + (i / 12) * Math.PI));
      const front = Array.from({ length: 13 }, (_, i) => rim((i / 12) * Math.PI));
      shape(ink, [...back, ...front], 'rgb(44 34 40)');
      ink.strokeStyle = 'rgb(214 210 204)';
      draft(ink, back, line);
      if (far >= 1) heap(ink, [fx, fy + r * 0.05], r * 0.8, r * 0.62, GRAPE, t, line);
      const cone: V2[] = [
        ...front,
        [tx - m * 0.16, ty],
        [tx - m * 0.16, ty + m * 0.24],
        [tx + m * 0.16, ty + m * 0.24],
        [tx + m * 0.16, ty],
      ];
      const steel = ink.createLinearGradient(fx - r, 0, fx + r, 0);
      steel.addColorStop(0, 'rgb(86 84 84)');
      steel.addColorStop(0.3, 'rgb(226 224 216)');
      steel.addColorStop(0.55, 'rgb(128 124 122)');
      steel.addColorStop(1, 'rgb(62 58 58)');
      shape(ink, cone, steel);
      ink.strokeStyle = 'rgb(255 236 200)';
      draft(ink, cone, line, { closed: true });
      pour(ink, jar, [fx, fy - r * 0.4 * (far >= 1 ? 1 : 0)], { ink: GRAPE, t, line, far });
      drawJar(ink, { ...jar, ink: GRAPE, t, level: 0.62, line: line * 1.15, word: 'JELLY' });
      // One lump hangs over the rim and shivers.
      const hang = 0.5 + 0.12 * Math.sin(roundAt(beats) + 1);
      gel(
        ink,
        [
          [fx + r * 0.36, fy + r * 0.24],
          [fx + r * 0.66, fy + r * 0.2],
          [fx + r * 0.67, fy + r * (0.42 + hang * 0.5)],
          [fx + r * 0.54, fy + r * (0.6 + hang * 0.6)],
          [fx + r * 0.4, fy + r * (0.4 + hang * 0.5)],
        ].map((c): V2 => [c[0] ?? 0, c[1] ?? 0]),
        GRAPE,
        line,
        far >= 1 ? 1 : 0,
      );
    });
  };

  // ---- 7: buses on the town's real road.
  const roadStage = (frame: Frame, far: number, aside: number, grown: number): Place => {
    const { at: here, way } = onRoad(far);
    const [e, s] = [here[0] - Math.sin(way) * aside, -here[1] + Math.cos(way) * aside];
    return stageAt(frame, [heart[0] + e * meter, heart[1] + s * meter], way, meter, grown);
  };

  // ---- 8: every public school of the town.
  const middle: Point = [
    (Math.min(...places.map(([x]) => x)) + Math.max(...places.map(([x]) => x))) / 2,
    (Math.min(...places.map(([, y]) => y)) + Math.max(...places.map(([, y]) => y))) / 2,
  ];
  /** From the west to the east, as a morning's news goes from phone to phone. */
  const order = [...places].sort((a, b) => a[0] - b[0]);

  /** How far the name has gone at the very end, for the town that comes back. */
  const goneAt = (left: number): number => smooth((0.48 - left) / 0.18);
  const blob = { x: name.right * 3 - 36, top: name.top * 3 + 6, foot: name.line * 3 + 16 };

  return {
    0: {
      seat: ({ since }) => above(since),
      captions: 0.235,
      sign: { x: 180, y: 520 },
      draw: (frame, { t, beats }) => {
        const { g } = frame;
        const on = opening(frame);
        drawFlag(
          frame,
          [
            hub[0] + 62 * Math.cos(LOOKS * deg) * meter,
            hub[1] + 62 * Math.sin(LOOKS * deg) * meter,
          ],
          { tall: 62, t },
        );
        jellyBus(g, on, { t, beats });
        drawSnowfall(g, t + 4, { count: 210, boards: [[258, 1330, 824, 1590]] });
      },
    },

    // The filling station: a big bus takes grape.
    1: {
      stage: ({ since }) =>
        stage({
          x: 176,
          y: 462,
          scale: 38.5 * near(since, 1.4),
          pitch: 71,
          bearing: 47 + 2.4 * since,
        }),
      captions: 0.235,
      // Her last word before the cut stays with its own picture.
      written: ({ t, since }) => since > 0.08 && t < at.take - 0.02,
      draw: (frame, { t, beats }) => {
        forecourt(frame, place(frame), lit, ink, {
          kind: 'grape',
          t,
          beats,
          from: at.take - 0.1,
          full: at.grapes - 0.12,
          says: at.grape,
        });
      },
    },
    // The next pump: a small one takes cherry, in one gulp.
    2: {
      stage: ({ since }) =>
        stage({
          // Far enough off that the whole word stands in the picture.
          x: 160,
          y: 488,
          scale: 43 * near(since, 1.4),
          pitch: 74,
          bearing: 40 - 2.4 * since,
        }),
      captions: 0.235,
      written: ({ t }) => t < at.gulp - 0.02,
      draw: (frame, { t, beats }) => {
        forecourt(frame, place(frame), lit, ink, {
          kind: 'cherry',
          t,
          beats,
          from: at.gulp - 0.05,
          full: at.cherry + 0.16,
          says: at.cherry,
        });
      },
    },

    // The door folds open: the driver has the toast.
    3: {
      stage: ({ since }) =>
        stage({ y: 594, scale: 146 * near(since, 1.3), pitch: 82, bearing: -3 + 1.6 * since }),
      captions: 0.235,
      draw: (frame, { t, since }) => {
        driver(frame, place(frame), lit, ink, { t, since, toast: at.toast });
      },
    },

    // The real town. Frost comes in from the edges, and the day hangs under its sign.
    4: {
      lights: [Math.max(0.9, at.trumbull - (clock.shots[4]?.from ?? 0) - 0.06), 0.16],
      // The sign says the town and the state, and the plate under it the day with its year.
      written: ({ t }) => t < at.trumbull - 0.08,
      plate: ({ t }) => ({
        text: DAY,
        down: spring((t - at.year + 0.1) / 0.34, 1.6) * smooth((t - at.year + 0.1) / 0.02),
      }),
      // No snow falls from here until the country at the end: that day it was only cold.
      draw: (frame, { since }) => {
        const landed = clamp((since - 1.15) / 2.4);
        drawFrost(frame.g, landed);
      },
    },

    // The fuel in its pipe: drops, then slower, then one lump that does not get there.
    6: {
      stage: ({ since }) => stage({ y: 520, scale: 104 * near(since), pitch: 86, bearing: 0 }),
      captions: 0.235,
      draw: (frame, { t, since, beats }) => {
        cutaway(frame.g, lit, ink, {
          t,
          since,
          beats,
          cold: at.cold,
          turned: at.turned,
          gel: at.gel,
        });
      },
    },

    // From above, on the real road: one after the other they stand still.
    7: {
      seat: ({ since }) => {
        const { at: here } = onRoad(392);
        return {
          on: [heart[0] + here[0] * meter, heart[1] - here[1] * meter],
          x: 190,
          y: 336,
          zoom: 16.8 + 0.05 * since,
          pitch: 50,
          bearing: 88 + 1.6 * since,
        };
      },
      sign: null,
      captions: 0.235,
      draw: (frame, { t, since, shot }) => {
        const { g } = frame;
        const grown = 6.5;
        const long = 8.6;
        // Where each of them comes to stand, and when: the first has stood there for a while.
        const stands = [
          { far: 446, halt: shot.from - 1 },
          { far: 366, halt: at.buses + 0.34 },
          { far: 286, halt: at.stuck + 0.16 },
        ];
        const ahead = (halt: number): number => {
          const left = Math.max(0, halt - t);
          // It rolls out: slower and slower, with a last small jolt.
          const jolt = t > halt ? 0.9 * Math.exp(-(t - halt) * 9) * Math.sin((t - halt) * 26) : 0;
          return -58 * left ** 1.5 + jolt;
        };
        const buses = [
          {
            on: roadStage(frame, 446 + 62, 3 + 26 * (1 - arrive((since + 0.55) / 0.8)) ** 2, grown),
            rolls: 0,
            lamps: 0.25,
            helps: true,
            i: 3,
          },
          ...stands.map(({ far, halt }, i) => ({
            on: roadStage(frame, far + ahead(halt), 0, grown),
            rolls: t < halt ? 1 : 0,
            lamps: 0.55 + 0.45 * smooth((t - halt + 0.1) / 0.12),
            helps: false,
            i,
          })),
        ];
        const line = Math.max(2, (buses[1]?.on.wide ?? 40) * 0.06);
        lit(g, 0.36, () => {
          for (const { on, lamps, i, rolls } of buses) {
            const put: Put = (x, y, z) => on.p(x - long / 2, y, z);
            const [lx, ly] = put(long * 0.5, 0, 1);
            gleam(ink, [lx, ly], on.wide * 6, [255, 206, 120], 0.12);
            drawSoftBus(ink, put, {
              long,
              windows: 5,
              t,
              round: t * 30,
              wobble: 0.05 * rolls,
              line,
              lamps,
              late: 0,
              mood: 'oh',
              empty: i === 0,
            });
          }
          // The kids of the first one step across to the one that runs.
          const from = buses[1]?.on;
          if (from !== undefined) {
            for (let k = 0; k < 5; k++) {
              const walked = since * 1.9 + k * 1.75 - 1.4;
              const x = long / 2 - 1 + walked;
              if (x < long / 2 - 0.8 || x > long / 2 + 7.4) continue;
              const wear = (['coral', 'sage', 'yellow', 'lilac', 'rose'] as const)[k] ?? 'coral';
              drawBlock(ink, frame.room, {
                ...from.at(x, 2.5),
                size: 1.9 * from.scale,
                turn: from.turn(0),
                age: 'child',
                kind: k,
                walk: 1,
                step: walked * 5.4,
                shirt: wear,
                bag: (['yellow', 'rose', 'sage', 'coral', 'cream'] as const)[k] ?? 'sage',
                hat: k % 2 === 0 ? 'beanie' : 'none',
                hatWear: 'cream',
                hair: k % 3 === 0 ? 'long' : 'short',
                mood: 'smile',
              });
            }
          }
        });
        // In that cold a running engine has a white cloud behind it, and one that stands still has none.
        for (const { on, i, helps } of buses) {
          if (i === 0) continue;
          const halt = helps ? Infinity : (stands[i]?.halt ?? 0);
          drawPlume(g, on, [-long / 2 - 0.2, helps ? -1.3 : 0.7, 0.7], { t, until: halt, i });
        }
        // One puff behind the last of them.
        const last = buses[3]?.on;
        const age = (t - at.stuck - 0.16) / 0.55;
        if (last !== undefined && age > 0 && age < 1.4) {
          for (let k = 0; k < 7; k++) {
            const a = chance(k, 5) * 6.3;
            const out = 1.2 * arrive(age) * (0.4 + chance(k, 6));
            const [x, y] = last.p(
              -long / 2 - 0.7 - out * 0.9,
              0.5 + Math.sin(a) * out * 0.6,
              0.7 + 1.5 * arrive(age) + Math.cos(a) * out * 0.5,
            );
            const r = last.wide * mix(0.35, 1.15, arrive(age)) * (0.7 + 0.5 * chance(k, 7));
            g.beginPath();
            g.arc(x, y, r, 0, 7);
            g.fillStyle = `rgb(206 200 192 / ${(0.34 * (1 - smooth(age / 1.4))).toFixed(3)})`;
            g.fill();
          }
        }
      },
    },

    // All nine public schools of the town, each at its real place.
    8: {
      seat: ({ since }) => ({
        on: middle,
        x: 180,
        y: 334,
        zoom: 11.9 + 0.05 * since,
        pitch: 42,
        bearing: 108 + 2 * since,
      }),
      sign: null,
      captions: 0.235,
      draw: (frame, { t, beats }) => {
        const { g, room, ground } = frame;
        order
          .map((one, i) => ({ one, i, y: room.cast(...ground(one), 0)[1] }))
          .sort((a, b) => a.y - b.y)
          .forEach(({ one, i }) => {
            const share = closes(t, at.so - 0.02, at.closed + 0.36, i, order.length);
            const [x, y] = room.cast(...ground(one), 0);
            // A ring runs out from each as it closes.
            const age = clamp(
              (t -
                at.so +
                0.02 -
                ((at.closed + 0.36 - at.so + 0.02 - 0.26) * i) / (order.length - 1)) /
                0.8,
            );
            if (age > 0 && age < 1) {
              g.beginPath();
              g.ellipse(x, y, 30 + 130 * arrive(age), (30 + 130 * arrive(age)) * 0.82, 0, 0, 7);
              g.strokeStyle = `rgb(127 212 255 / ${(0.8 * (1 - age)).toFixed(3)})`;
              g.lineWidth = 7 * (1 - age) + 1;
              g.stroke();
            }
            drawSchoolLight(frame, one, {
              r: 42 * (1 + 0.05 * Math.sin(roundAt(beats) + i)),
              closed: share,
            });
          });
      },
    },

    // The school with its roof off: the news comes out of a speaker, and everybody cheers but one.
    9: {
      stage: ({ since }) =>
        stage({ y: 456, scale: 45 * near(since, 1.6), pitch: 47, bearing: -9 + 2.6 * since }),
      captions: 0.235,
      draw: (frame, { t, since }) => {
        cheering(frame, place(frame), lit, ink, {
          t,
          since,
          news: at.kid - 0.1,
          cheer: at.everybody - 0.06,
        });
      },
    },

    // All still again: the toaster on the step of the parked bus.
    10: {
      stage: ({ since }) =>
        stage({ y: 474, scale: 128 * near(since, 1.5), pitch: 76, bearing: 7 - 1.6 * since }),
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const on = place(frame);
        const line = on.wide * 0.011;
        gleam(g, [540, 1180], 900, LAMP, 0.2);
        lit(g, 0.3, () => {
          doorstep(ink, on, line);
          // The last of them flies by behind.
          const fly = since / 0.95;
          if (fly < 1) {
            const [x, y] = [
              mix(-120, 1220, fly),
              // Under her words, and behind the toast.
              905 - 150 * Math.sin(Math.PI * mix(0.2, 0.95, fly)),
            ];
            drawPack(ink, [x, y], 84, -0.6 + 5.2 * fly, [255, 138, 160], line);
          }
          snowOn(ink, on, line);
          const sinks = glide((t - at.did + 0.02) / Math.max(0.5, at.still - at.did + 0.05));
          drawToaster(ink, (x, y, z) => on.p(x * 1.02, 0.05 + y, 0.4 + z), {
            out: [0.62, mix(0.7, 0.13, sinks)],
            lever: sinks * 0.9,
            line,
            frost: 1,
          });
        });
      },
    },

    // It cannot predict jelly. A lump of it comes down over the name.
    11: {
      // Last the camera falls towards the town, and the jar tips over it.
      seat: ({ since, left }) => {
        const falls = clamp((0.5 - left) / 0.5) ** 2;
        const slow = 0.03 * since;
        const zoom = COUNTRY.zoom + slow;
        const size = 512 * 2 ** zoom;
        const [cx, cy] = mercator(COUNTRY);
        const y = COUNTRY.y + NORTH * (2 ** slow - 1);
        return {
          on: hub,
          x: mix(COUNTRY.x + (hub[0] - cx) * size, SCHOOL.x, smooth(falls)),
          y: mix(y + (hub[1] - cy) * size, SCHOOL.y, smooth(falls)),
          zoom: zoom + 3 * falls,
          pitch: 0,
          bearing: 0,
        };
      },
      written: ({ t, left }) => t >= at.cant - 1e-6 && left > 0.2,
      draw: () => undefined,
      over: (frame, { t, left, shot, small, aside }) => {
        const { g } = frame;
        // Slowly down the last letter: it is thick. At its foot it stays, and wobbles.
        const slides = clamp((t - shot.from + 0.2) / (at.jelly + 0.1 - shot.from));
        const down = glide(slides) * 0.8 + 0.2 * slides;
        const y = mix(blob.top, blob.foot - 6, down);
        const rests = Math.max(0, t - at.jelly - 0.1);
        const shake =
          slides >= 1 ? Math.exp(-rests * 1.5) * Math.sin(rests * 15) : 0.12 * Math.sin(t * 9);
        const stands = left < 1 ? 0 : 1 - aside;
        if (stands > 0.01) {
          lit(g, 0.3 * stands, () => {
            jellyOnName(ink, blob.x, blob.top, y, { shake, stands, long: down, t });
          });
        }
        const veil = (y0: number, y1: number, much: number): void => {
          if (much <= 0) return;
          const dark = g.createLinearGradient(0, y0, 0, y1);
          for (const [where, share] of [
            [0, 0],
            [0.16, 1],
            [0.84, 1],
            [1, 0],
          ] as const) {
            dark.addColorStop(where, `rgb(0 0 0 / ${(much * share).toFixed(3)})`);
          }
          g.fillStyle = dark;
          g.fillRect(0, y0, W, y1 - y0);
        };
        veil(994, 1062, small * smooth((0.5 - left) / 0.2));
        veil(340, 730, goneAt(left));
        // The town's own light, where the camera falls to.
        const falls = clamp((0.5 - left) / 0.5);
        const [tx, ty] = frame.room.cast(...frame.ground(heart), 0);
        gleam(g, [tx, ty], 60 + 150 * falls * falls, LAMP, 0.9 * smooth(falls / 0.5));
        // The jar comes back over the town and tips: at the end all stands to the pixel as at the start.
        const home = clamp((0.5 - left) / 0.48);
        if (home <= 0) return;
        // The bus comes first. The jar waits at the side until her last word is off the picture.
        const away = clamp((left - 0.02) / 0.213) ** 1.3;
        const town = atStart(frame);
        jellyBus(g, town, {
          t: -left,
          beats: -left / BEAT,
          tips: TIPPED * (1 - 0.3 * away),
          off: [900 * away, -90 * away],
          far: smooth((0.13 - left) / 0.1),
          slide: -14 * (1 - arrive(home)),
        });
        drawSnowfall(g, 4 - left, { count: 210, much: smooth((0.4 - left) / 0.36) });
      },
    },
  };
};

/** The side of a parked bus with its door open, and its step before us. */
function doorstep(g: Pen, on: Place, line: number): void {
  const { p } = on;
  const back = -0.62;
  const wallAt = (x0: number, x1: number, z0: number, z1: number): V2[] => [
    p(x0, back, z0),
    p(x1, back, z0),
    p(x1, back, z1),
    p(x0, back, z1),
  ];
  const yellow = g.createLinearGradient(0, p(0, back, 3.4)[1], 0, p(0, back, 0)[1]);
  yellow.addColorStop(0, 'rgb(150 104 24)');
  yellow.addColorStop(1, 'rgb(236 172 44)');
  shape(g, wallAt(-3, 3, 0.16, 4), yellow);
  g.strokeStyle = 'rgb(34 20 12)';
  for (const z of [0.62, 1.4]) draft(g, [p(-3, back, z), p(3, back, z)], line * 3);
  // The way in: dark, with a warm lamp far inside, and the two folded wings of its door.
  const inside = g.createLinearGradient(0, p(0, back, 3)[1], 0, p(0, back, 0.3)[1]);
  inside.addColorStop(0, 'rgb(58 36 20)');
  inside.addColorStop(1, 'rgb(20 13 12)');
  shape(g, wallAt(-0.95, 0.95, 0.2, 4), inside);
  gleam(g, p(-0.2, back, 2.5), on.wide * 1.3, LAMP, 0.4);
  g.strokeStyle = 'rgb(120 84 40)';
  for (const [z, y] of [
    [0.95, back - 0.25],
    [1.5, back - 0.6],
  ] as const) {
    shape(
      g,
      [
        p(-0.93, y, z),
        p(0.93, y, z),
        p(0.93, back - 0.02, z - 0.04),
        p(-0.93, back - 0.02, z - 0.04),
      ],
      'rgb(86 62 38)',
    );
    draft(g, [p(-0.93, back - 0.02, z - 0.04), p(0.93, back - 0.02, z - 0.04)], line * 1.4);
  }
  g.strokeStyle = 'rgb(255 232 178)';
  draft(g, wallAt(-0.95, 0.95, 0.2, 4), line, { closed: true });
  for (const side of [-1, 1]) {
    const wing = [
      p(side * 0.95, back, 0.32),
      p(side * 1.16, back + 0.42, 0.32),
      p(side * 1.16, back + 0.42, 4),
      p(side * 0.95, back, 4),
    ];
    shape(g, wing, 'rgb(178 126 34)');
    const glass = [
      p(side * 0.99, back + 0.08, 1.0),
      p(side * 1.12, back + 0.34, 1.0),
      p(side * 1.12, back + 0.34, 4),
      p(side * 0.99, back + 0.08, 4),
    ];
    shape(g, glass, 'rgb(255 240 200 / 0.8)');
    draft(g, wing, line, { closed: true });
  }
  // The step.
  const step = [p(-1.12, back, 0.4), p(1.12, back, 0.4), p(1.12, 0.62, 0.4), p(-1.12, 0.62, 0.4)];
  shape(g, step, 'rgb(96 88 82)');
  shape(
    g,
    [p(-1.12, 0.62, 0.4), p(1.12, 0.62, 0.4), p(1.12, 0.62, 0.22), p(-1.12, 0.62, 0.22)],
    'rgb(52 44 40)',
  );
  g.strokeStyle = 'rgb(255 232 178)';
  draft(g, step, line, { closed: true });
  draft(
    g,
    [p(-1.12, 0.62, 0.4), p(-1.12, 0.62, 0.22), p(1.12, 0.62, 0.22), p(1.12, 0.62, 0.4)],
    line,
  );
}

/** Snow on the step and on the ground before it. */
function snowOn(g: Pen, { p }: Place, line: number): void {
  const mound = (x0: number, x1: number, y: number, z: number, high: number, seed: number): V2[] =>
    Array.from({ length: 29 }, (_, i) => {
      const f = i / 28;
      const up =
        high *
        Math.sin(Math.PI * f) ** 0.5 *
        (0.7 + 0.3 * Math.sin(f * 11 + seed) * Math.cos(f * 5 + seed));
      return p(mix(x0, x1, f), y, z + Math.max(0, up));
    });
  const drift = (top: V2[], foot: V2[], y0: number, y1: number, end: string): void => {
    const pale = g.createLinearGradient(0, y0, 0, y1);
    pale.addColorStop(0, 'rgb(246 242 234)');
    pale.addColorStop(1, end);
    shape(g, [...top, ...foot.reverse()], pale);
    g.strokeStyle = 'rgb(255 252 244)';
    draft(g, top, line * 1.2);
  };
  const lies = mound(-1.14, 1.14, 0.3, 0.4, 0.075, 1);
  drift(
    lies,
    [p(-1.14, 0.63, 0.36), p(1.14, 0.63, 0.36)],
    p(0, 0.3, 0.48)[1],
    p(0, 0.63, 0.3)[1],
    'rgb(168 162 154)',
  );
  const field = mound(-3.2, 3.2, 0.78, 0.0, 0.2, 4);
  const { [1]: foot } = p(0, 2.2, 0);
  drift(
    field,
    [
      [-40, 1960],
      [1120, 1960],
    ],
    p(0, 0.78, 0.2)[1],
    Math.max(foot, 1990),
    'rgb(58 56 56)',
  );
}

/** Jelly on our name: a lump that sits on the letter, slides down it, and leaves a thin tail behind. */
function jellyOnName(
  g: Pen,
  x: number,
  top: number,
  y: number,
  { shake, stands, long, t }: { shake: number; stands: number; long: number; t: number },
): void {
  const k = stands;
  const r = mix(44, 41, long) * (0.4 + 0.6 * k);
  const [wide, high] = [r * (1 + 0.16 * shake), r * (1 - 0.18 * shake)];
  // The tail hangs on the top of the letter, and gets thin as it is drawn out.
  const start = Math.min(top - 12, y - high * 1.04);
  const neck = mix(27, 9, long) * k;
  const shoulder = y - high * 0.62;
  const lean = 5 * shake;
  const side = (s: -1 | 1): V2[] => [
    [x + s * neck * 0.8, start + 5],
    [x + s * neck * mix(1.2, 1, long), mix(start, shoulder, 0.42)],
    [x + s * mix(neck * 1.3, neck * 1.25, long) + lean * 0.4, mix(start, shoulder, 0.74)],
    [x + s * wide * 0.7 + lean, shoulder],
    [x + s * wide + lean, y + high * 0.08],
    [x + s * wide * 0.7 + lean, y + high * 0.76],
  ];
  const line = soften([
    [x, start - 2 * k],
    ...side(1),
    [x + lean, y + high * 1.02],
    ...side(-1).reverse(),
  ]);
  gel(g, line, GRAPE, 4, clamp(k * 1.4));
  glint(
    g,
    [
      [x - wide * 0.56 + lean, y - high * 0.2],
      [x - wide * 0.54 + lean, y + high * 0.14],
      [x - wide * 0.3 + lean, y + high * 0.46],
    ],
    8 * k,
    0.85,
  );
  g.strokeStyle = 'rgb(255 230 255 / 0.7)';
  g.lineWidth = 2.4;
  for (const [a, b, size] of [
    [0.36, -0.1, 5],
    [0.1, 0.36, 3.4],
  ] as const) {
    g.beginPath();
    g.arc(x + lean + wide * a, y + high * b + 3 * Math.sin(t * 3 + a * 9), size * k, 0, 7);
    g.stroke();
  }
}

const soften = (points: readonly V2[]): V2[] => {
  const n = points.length;
  const at = (i: number): V2 => points[(i + n) % n] ?? [0, 0];
  return points.flatMap((_, i) => {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return Array.from({ length: 7 }, (_1, s): V2 => {
      const f = s / 7;
      const one = (j: 0 | 1): number =>
        b[j] +
        0.5 *
          f *
          (c[j] -
            a[j] +
            f * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + f * (3 * (b[j] - c[j]) + d[j] - a[j])));
      return [one(0), one(1)];
    });
  });
};
