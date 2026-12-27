/**
 * "In this town, one sink can cancel school": the sink that ran over in a science lab, with the server
 * room right below it, on the song's beat. Its words are the story's `inThisTown` block.
 *
 * The water is pale and never blue: only the shot in which the district closes has blue schools.
 * Nobody is in the lab and no hand is ever on the tap. The goose lives in another town.
 */
import { curtain, drawDrop, drawSink, every, onSink, pool, poolLine, ripple, waters, SPOUT, WATER } from './basin.ts'; // prettier-ignore
import type { Sink } from './basin.ts';
import { mix, rgb } from './blob.ts';
import type { V2 } from './blob.ts';
import { blinks, drawBlock, pose, someone, strideOf } from './block.ts';
import type { Block } from './block.ts';
import { drawBus } from './bus.ts';
import { GOOSE_STRIDE, drawDuck, drawGoose } from './goose.ts';
import { H, LAMP, W, arrive, chance, draft, gleam, glide, shape, sheet, stageAt } from './light.ts';
import type { Stage as Place } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Point, Seat } from './play.ts';
import { drawFlag, drawSchoolLight } from './school-yard.ts';
import { drawBank, drawBench, drawCloud, drawDepth, drawElements, drawFlooded, drawFront, drawGlass, drawHome, drawHours, drawIcon, drawLamp, drawRack, drawToySchool } from './sink-rooms.ts'; // prettier-ignore
import { spot } from './stand.ts';
import { sightOf } from './town-ground.ts';
import { COUNTRY, NORTH } from './town-play.ts';
import type { Stage, TownPlay, TownSet } from './town-play.ts';
import { mercator } from '../camera.ts';
import { wall } from './town-school.ts';
import { drawSign, postOf } from './town-type.ts';
import type { Post } from './town-type.ts';

const UP = Math.PI / 2;
const deg = Math.PI / 180;

/** The clock of the lab: it was about 1:30 p.m., and nobody noticed for nearly an hour. */
export const HALF_PAST_ONE = 90;
export const NEARLY = 55;
/** The day it ran over. */
export const DAY = 'May 29, 2025';

/**
 * The school's roof as we see it from the street behind it: meters to our right and towards us from
 * the middle of the building, first its front edge from left to right, then the rest of the way round.
 */
const EDGE: readonly V2[] = [[-101.6, 63], [-35, 64.8], [-35, 63], [56, 66.1], [56, 69.2], [87.1, 70], [87.5, 59.5], [96.3, 60]]; // prettier-ignore
const REST: readonly V2[] = [[98, 3.5], [88.8, 3.1], [88.8, -3.9], [49.9, -5.2], [51.6, -65.6], [-3.1, -67], [-4.4, -31.1], [-82.3, -33.3], [-83.2, -7], [-67.4, -6.6], [-67.4, 2.2], [-59.1, 2.2], [-59.5, 17.5], [-100.2, 16.2]]; // prettier-ignore
const ROOF = 10.8;

type Who = Omit<Block, 'x' | 'y' | 'size'> & { readonly tall?: number };
/** People on a stage, the farthest first; `turn` 0 faces right, a quarter turn us. */
function people(
  { g, room }: Frame,
  on: Place,
  all: readonly { readonly at: Point; readonly who: Who }[],
): void {
  [...all]
    .sort((a, b) => on.deep(...b.at) - on.deep(...a.at))
    .forEach(({ at, who: { tall = 1.2, ...who } }) => {
      drawBlock(g, room, {
        ...who,
        ...on.at(...at),
        turn: on.turn(who.turn),
        size: tall * on.scale,
      });
    });
}

/**
 * The order in which the schools of a district close: the one that lies farthest east first, where the
 * children stand, then always the nearest one that is still open.
 */
export function roundOf(places: readonly Point[]): Point[] {
  const left = [...places].sort((a, b) => b[0] - a[0]);
  const out: Point[] = [];
  let last = left.shift();
  while (last !== undefined) {
    out.push(last);
    const [x, y] = last;
    left.sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y));
    last = left.shift();
  }
  return out;
}

/**
 * How far the small schools stand from their places (pixels), so that none hides another: they are
 * pushed apart, the first one, which is large, not at all.
 */
export function apart(places: readonly V2[]): V2[] {
  const at = places.map(([x, y]): [number, number] => [x, y - 34]);
  for (let round = 0; round < 240; round++) {
    for (let i = 1; i < at.length; i++) {
      for (let k = 0; k < i; k++) {
        const [a, b] = [at[i], at[k]];
        if (a === undefined || b === undefined) continue;
        // The first is large, and it holds its place.
        const [wide, high] = k === 0 ? [215, 150] : [124, 92];
        const [dx, dy] = [a[0] - b[0] || 0.1 * i, a[1] - b[1] || 0.1 * k];
        const near = Math.hypot(dx / wide, dy / high);
        if (near >= 1) continue;
        const by = (0.5 * (1 - near)) / Math.max(0.05, near);
        a[0] += dx * by * 0.4;
        a[1] += dy * by * 0.4;
        if (k === 0) continue;
        b[0] -= dx * by * 0.4;
        b[1] -= dy * by * 0.4;
      }
      const one = at[i];
      if (one !== undefined) one[0] = Math.min(880, Math.max(74, one[0]));
    }
  }
  return at.map(([x, y], i): V2 => (i === 0 ? [0, 0] : [x - (places[i]?.[0] ?? 0), y - (places[i]?.[1] ?? 0)])); // prettier-ignore
}

export const sink = ({ hub, heart, axis, places, meter, clock, name }: TownSet): TownPlay => {
  const { said } = clock;
  const [main, wet] = [sheet(), sheet()];
  const { ink } = main;
  const cutOf = (line: number): number =>
    clock.shots.find(({ lines }) => lines[0] === line)?.from ?? 0;
  /** When she says a word, and when she is done with a line, in seconds after the shot's cut. */
  const after = (word: string, line: number, shot = line): number => said(word, line) - cutOf(shot);
  const done = (line: number): number => (clock.lines[line]?.to ?? 0) - cutOf(line);
  const stage = (more: Partial<Stage>): Stage => ({
    on: [0, 0], x: 180, y: 500, scale: 110, pitch: 78, bearing: 0, town: 0, ...more,
  }); // prettier-ignore
  const place = (frame: Frame): Place => stageAt(frame, [0, 0], 0, 1);
  /** A soft push towards what the shot is about. */
  const near = (since: number, by = 1): number => 1 + 0.018 * by * since;

  // ---- 0: a sink as large as the school stands on its roof, runs over, and the bus floats away.
  const above = (since: number): Seat => ({
    on: hub,
    x: 180,
    y: 394,
    zoom: 16.12 + 0.03 * since,
    pitch: 58,
    bearing: 180 + axis + 24 - 2.4 * since,
  });
  const from = (since: number): ReturnType<typeof sightOf> => {
    const seat = above(since);
    const size = 512 * 2 ** seat.zoom;
    return sightOf({ ...seat, size, scale: meter * size });
  };
  let post: Post | null = null;
  /** The water in the street: long, and its edge goes up and down in small waves that move on. */
  const stream = (on: Place, x: number, y: number, a: number, b: number, t: number): V2[] =>
    Array.from({ length: 128 }, (_, i): V2 => {
      const w = (i / 128) * Math.PI * 2;
      const along = x + a * Math.cos(w);
      const wave = 2.6 * Math.sin(along / 11 - t * 1.6) + 1.7 * Math.sin(along / 5.2 + t * 2.1);
      return on.p(along, y + b * Math.sin(w) + wave * Math.min(1, b / 14));
    });
  const flood = ({ g }: Frame, on: Place, t: number): void => {
    const grows = smooth((t - 1.25) / 0.95);
    if (grows <= 0) return;
    const runs = smooth((t - 2.02) / 1.2);
    // It reaches as far along the street as the stream does, or a dry notch stands between them.
    const wide = 60 * runs;
    const lines = [poolLine(on, 4 + wide, 70, mix(66, 128, grows) + wide, mix(4, 66, grows), t, 1.3)]; // prettier-ignore
    // It starts well inside the round one: no thin tip of it comes out of the side.
    if (runs > 0) lines.push(stream(on, 14 + 30 * runs, mix(126, 124, runs), mix(20, 260, runs), mix(4, 30, runs), t)); // prettier-ignore
    g.save();
    g.beginPath();
    for (const [x, y] of [[-600, 63], ...EDGE, [600, 60], [600, 300], [-600, 300]] as const)
      g.lineTo(...on.p(x, y));
    g.closePath();
    g.clip();
    waters(wet, lines, 3.2, t);
    wet.shine(g, 0.5);
    g.restore();
  };

  /** A drop at the tap that swells, lets go and falls into the basin: `age` from 0 to 1. */
  const drip = (on: Place, sink_: Sink, age: number, u: number): void => {
    const at = onSink(on, sink_);
    const r = on.wide * sink_.size * 0.07;
    const lip = at(SPOUT.r, SPOUT.d, SPOUT.u);
    const low = at(SPOUT.r, SPOUT.d, u);
    const grown = smooth(age / 0.55);
    const fall = clamp((age - 0.55) / 0.27);
    if (fall < 1) drawDrop(ink, [lip[0], mix(lip[1] + r * 1.1 * grown, low[1], fall * fall)], r * grown, 0.4 + 0.8 * fall); // prettier-ignore
    const rings = (age + 1 - 0.82) % 1;
    for (const k of [0, 0.16]) ripple(ink, low, on.wide * sink_.size * 0.62, 0.42, (rings - k) / 0.6, 5); // prettier-ignore
  };

  // ---- 8 and 7: the racks, in the room below.
  const RACKS = [-1.16, -0.58, 0, 0.58, 1.16];
  const TALL = 1.78;
  /** Nearer: four of them, and the water that comes up. */
  const NEAR = [-0.87, -0.29, 0.29, 0.87];

  // ---- 9: the round the schools close in.
  const round = roundOf(places);
  const [first] = round;
  let moved: V2[] | null = null;
  if (first === undefined) throw new Error('the story has no school');

  return {
    0: {
      seat: ({ since }) => above(since),
      captions: 0.24,
      sign: null,
      draw: (frame, { t }) => {
        const { g, room, ground, scale } = frame;
        const on = stageAt(frame, hub, 180 * deg, meter);
        flood(frame, on, t);
        // The sign stands nearer to us than the water.
        post ??= postOf(from(1.6), 480, 1545);
        drawSign(g, from(t), post, { town: 'Mukwonago', state: 'Wisconsin', light: 1 });
        main.clear();
        // Over the roof, and down its front.
        const roof = smooth((t - 0.75) / 0.6);
        if (roof > 0) {
          ink.save();
          ink.beginPath();
          for (const [x, y] of [...EDGE, ...REST]) ink.lineTo(...on.p(x, y, ROOF));
          ink.closePath();
          ink.clip();
          pool(ink, poolLine(on, 0, 8, mix(60, 150, roof), mix(40, 110, roof), t), 3, t, 0.62);
          ink.restore();
        }
        const edge = every(EDGE, 7);
        curtain(ink, edge.map(([x, y]) => on.p(x, y, ROOF)), edge.map(([x, y]) => on.p(x, y + 1.5)), { fell: smooth((t - 1.05) / 0.45), t, fat: 3 }); // prettier-ignore
        drawSink(ink, on, {
          x: -2,
          y: 0,
          up: ROOF,
          size: 74,
          turn: 12 * deg,
          t: t + 3,
          level: mix(0.9, 1.12, smooth((t + 0.1) / 0.55)),
          run: 1,
          over: arrive((t - 0.32) / 0.6),
        });
        main.shine(g, 0.5);
        drawFlag(frame, [hub[0] - 74 * meter, hub[1] - 84 * meter], { t, tall: 40 });
        // The empty bus lifts, and sets off without anybody.
        const floats = smooth((t - 2) / 0.5);
        const away = arrive((t - 2.1) / 1.3);
        const [bx, by] = ground([hub[0] - (6 + 23 * away) * meter, hub[1] - (107 + 8 * away) * meter]); // prettier-ignore
        main.clear();
        drawBus(ink, spot(room, bx, by, 58 * scale, UP + 0.28 - 0.62 * away + 0.07 * floats * Math.sin(t * 5), 0.03 * floats * (1 + Math.sin(t * 6)))); // prettier-ignore
        main.shine(g, 0.5);
      },
    },

    // Another town, and a cloud that does what it can.
    1: {
      stage: ({ since }) => stage({ y: 488, scale: 128 * near(since), pitch: 76, bearing: 0 }),
      captions: 0.24,
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        const heave = after('blizzard', 1);
        // It pushes on every second beat, and once with all it has.
        const push = Math.max(...[0.12, 0.86, heave - 0.12].map((at, i) => pose(since, at, 0.14, i === 2 ? 0.34 : 0.16) * (i === 2 ? 1 : 0.72))); // prettier-ignore
        const snow = 0.12 + 0.2 * smooth(since / 1.8) + 0.3 * smooth((since - heave) / 0.4);
        gleam(g, [500, 1180], 900, LAMP, 0.12);
        main.clear();
        const rows = [
          { y: -1.9, homes: [[-1.35, 0.27, 0.36], [-0.5, 0.25, 0.34], [0.42, 0.28, 0.38], [1.3, 0.26, 0.34]], tone: 0.6 }, // prettier-ignore
          {
            y: -0.95,
            homes: [
              [-0.92, 0.31, 0.44],
              [0.92, 0.3, 0.42],
            ],
            tone: 0.8,
          },
          { y: 0.05, homes: [[-0.46, 0.36, 0.5]], tone: 1 },
        ] as const;
        rows.forEach(({ y, homes, tone }, r) => {
          homes.forEach(([x, w, h], i) => {
            drawHome(ink, on, { x, y: y - w, w, h, seed: r * 7 + i });
          });
          if (r === 2) {
            const { x, y: by } = on.at(0.42, -0.2);
            drawBus(ink, spot(frame.room, x, by, 0.95 * on.scale, UP + 0.12));
          }
          drawBank(ink, on, y + 0.12, snow * (0.72 + 0.14 * r), r * 2.1 + 0.6, tone);
        });
        // What it pours out: thick under it, thinner to the sides. On its word the wind comes, and
        // it is a blizzard: all of it flies across the picture, and stays so.
        const gale = smooth((since - heave + 0.12) / 0.4);
        ink.lineCap = 'round';
        for (let i = 0; i < 760; i++) {
          const [a, b, c] = [chance(i, 51), chance(i, 52), chance(i, 53)];
          const speed = 0.46 + 0.3 * c;
          const age = (since * speed + b + 0.05) % 1;
          const wide = 260 + 300 * age + 420 * gale;
          const drift = gale * (mix(-150, 560, age) - 160);
          const x = 500 + (a * 2 - 1) * wide + drift + 24 * Math.sin(since * 5 + i);
          // The far ones come down behind, the near ones before us.
          const y = mix(885, mix(1330, 1700, c), age ** 1.15);
          const much = smooth(age / 0.08) * smooth((1 - age) / 0.15) * (i < 170 ? 1 : Math.max(0.8 * push, gale)); // prettier-ignore
          if (much <= 0.02) continue;
          const r = (3.4 + 7.6 * c * c) * (0.8 + 0.4 * age);
          // Fast enough, a flake is a thin line the way it goes. The nearest stay round: they are snow.
          const line = gale * (i % 4 === 0 ? 0.18 : 1);
          const long = line * (30 + 62 * c);
          ink.beginPath();
          ink.moveTo(x - long, y - long * 0.62);
          ink.lineTo(x + 0.1, y);
          ink.lineWidth = r * (2 - 1.36 * line);
          ink.strokeStyle = rgb([252, 250, 246], 0.92 * much * (1 - 0.3 * line));
          ink.stroke();
        }
        const shake = push > 0.5 ? 5 * Math.sin(since * 42) * push : 0;
        drawCloud(ink, [500 + shake, 778 + 16 * push + 7 * Math.sin(since * 2.4)], 205, push, since, 0.4 * Math.sin(since * 1.3)); // prettier-ignore
        // Its own sweat: one drop flies off.
        const sweat = clamp((since - 1.12) / 0.5);
        if (sweat > 0 && sweat < 1) drawDrop(ink, [742 + 120 * sweat, 686 - 90 * Math.sin(Math.PI * sweat * 0.8) + 60 * sweat], 15, 0.8, smooth((1 - sweat) / 0.3)); // prettier-ignore
        main.shine(g, 0.45);
      },
    },

    // The goose has the door. The whole line takes one step back.
    2: {
      stage: ({ since }) => stage({ x: 176, y: 474, scale: 134 * near(since), pitch: 81, bearing: 0 }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        const back = -0.95;
        const word = after('goose', 2);
        main.clear();
        drawFront(ink, on, 0.55, back, 0.12);
        main.shine(g, 0.5);
        const over = done(2);
        // On its word it lowers its head, lifts its wings a little and comes one step nearer.
        const goes = clamp((since - word + 0.04) / 0.34);
        const minds = pose(since, word - 0.06, 0.2, 0.3);
        // The whole line steps back at once, and once more in the breath after it.
        const stride = strideOf({ age: 'child' });
        const kids = [
          { x: -0.3, seed: 1 },
          { x: -0.78, seed: 5 },
          { x: -1.25, seed: 8 },
        ];
        // The first one tries.
        const tries = smooth((since - 0.12) / 0.4) * (1 - smooth((since - word + 0.16) / 0.26));
        people(
          frame,
          on,
          kids.map(({ x, seed }, i) => {
            const [one, two] = [word + 0.1 + 0.05 * i, over + 0.02 + 0.04 * i].map((at) => clamp((since - at) / 0.32)) as [number, number]; // prettier-ignore
            const back_ = 0.21 * smooth(one) + 0.11 * smooth(two);
            const off = back_ - (i === 0 ? 0.1 * tries : 0);
            const moves = Math.sin(Math.PI * one) + Math.sin(Math.PI * two) + (i === 0 ? 0.6 * Math.sin(Math.PI * clamp((since - 0.12) / 0.4)) : 0); // prettier-ignore
            const high = 1.12 + 0.05 * (i % 2);
            return {
              at: [x - off, 0.05 + 0.03 * i] as const,
              who: {
                ...someone(seed, 'child'),
                bag: (['coral', 'yellow', 'sage'] as const)[i] ?? 'rose',
                hatWear: (['lilac', 'yellow', 'sage'] as const)[i] ?? 'rose',
                tall: high,
                turn: 0.62,
                walk: 0.5 * clamp(moves),
                step: Math.PI / 2 - (off / high) * ((2 * Math.PI) / stride),
                look: 0.12,
                nod: 0.1,
                mood: one > 0.25 ? ('oh' as const) : ('flat' as const),
                shrug: 0.4 * Math.sin(Math.PI * one),
                blink: blinks(seed + 2, since),
              },
            };
          }),
        );
        main.clear();
        const far = 0.13 * smooth(goes);
        const size = 1.16;
        drawGoose(ink, frame.room, {
          ...on.at(0.7 - far, -0.42),
          size: size * on.scale,
          up: 0.12 / size,
          turn: on.turn(Math.PI - 0.1),
          tall: (0.15 + 0.85 * arrive((since - 0.3) / 0.35)) * (1 - 0.6 * minds),
          // Then it stands tall again and looks at us: that was all.
          look: 1.42 * smooth((since - over - 0.06) / 0.2),
          dip: 0.27 * minds,
          nod: 0.2 * minds,
          wings: 0.75 * pose(since, word - 0.04, 0.18, 0.4),
          walk: Math.sin(Math.PI * goes),
          step: (far / size / GOOSE_STRIDE) * 2 * Math.PI - 1.2,
          blink: Math.max(0, 1 - Math.abs(since - over - 0.36) / 0.07),
        });
        main.shine(g, 0.6);
      },
    },

    // One drop on the one light in the state, down onto the town: where it lands the windows wake.
    3: {
      // The tool's own fall, but it ends nearer: the school is as wide as the picture.
      seat: ({ since }) => {
        const way = 1 - (1 - clamp(since / 1.3)) ** 3;
        const held = Math.max(0, since - 0.91);
        return {
          on: hub,
          x: 180,
          y: mix(404, 422, way),
          zoom: mix(5.2, 16.2, way) + 0.06 * held,
          pitch: 58 * smooth((way - 0.45) / 0.55),
          bearing: mix(0, axis + 28, smooth((way - 0.3) / 0.7)) + 2.6 * held,
        };
      },
      lights: [0.95, 0.2],
      // The sign says the town and its state, and the day hangs under it: none of it is written twice.
      written: ({ t }) => t < said('Mukwonago', 4) - 1e-6,
      plate: ({ since }) => {
        const f = clamp((since - after('2025', 4, 3)) / 0.34);
        const bounce = f <= 0 ? 0 : 1 - Math.cos(f * Math.PI * 2.5) * (1 - f) ** 1.6;
        return { text: DAY, down: Math.max(0, bounce) };
      },
      windows: ({ since }, at) => {
        const far = Math.hypot(at[0] - hub[0], at[1] - hub[1]) / meter;
        return 0.07 + 0.93 * smooth((since - LAND - far / 330) / 0.28);
      },
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = stageAt(frame, hub, (axis + 28) * deg, meter);
        const [x, y] = on.p(0, 0, since > 0.9 ? ROOF : 0);
        main.clear();
        // The bus comes to its door, as on any day.
        const comes = arrive((since - LAND - 0.12) / 1.5);
        if (since > LAND) {
          const { x: bx, y: by } = on.at(mix(-190, -46, comes), mix(112, 84, comes));
          drawBus(ink, spot(frame.room, bx, by, 50 * on.scale, UP + 0.2));
        }
        const ring = (age: number, reach: number): void => {
          if (age <= 0 || age >= 1) return;
          ink.beginPath();
          for (let i = 0; i <= 72; i++) {
            const a = (i / 72) * Math.PI * 2;
            ink.lineTo(...on.p(Math.cos(a) * reach * age, Math.sin(a) * reach * age));
          }
          ink.strokeStyle = rgb([252, 250, 238], (1 - age) ** 1.3);
          ink.lineWidth = 9 * (1 - age) + 2;
          ink.stroke();
        };
        const splash = (since_: number, high: number): void => {
          for (let k = 0; k < 9; k++) {
            const age = clamp(since_ / (0.34 + 0.16 * chance(k, 31)));
            if (age <= 0 || age >= 1) continue;
            const side = (k - 4) / 4;
            drawDrop(ink, [x + side * 150 * age, y - Math.sin(Math.PI * age) * high * (1 - 0.5 * Math.abs(side)) - 6], 11 * (1.15 - age), 0.5); // prettier-ignore
          }
        };
        // It hangs under the light, lets go, and we fall with it.
        const falls = clamp((since - 0.3) / (LAND - 0.3));
        if (since < LAND) {
          const grown = smooth((since + 0.12) / 0.3);
          drawDrop(ink, [x, y + mix(74, 0, smooth(falls * 4)) - 170 * Math.sin(Math.PI * clamp(falls) ** 1.4) * (falls > 0 ? 1 : 0)], mix(25, 34, falls) * grown, 0.8 + 0.5 * Math.sin(Math.PI * falls)); // prettier-ignore
        }
        splash(since - LAND, 170);
        ring((since - LAND) / 0.95, 460);
        ring((since - LAND - 0.14) / 0.95, 460);
        // One more, in the breath after the year.
        const second = done(4) - cutOf(3) + cutOf(4) + 0.18;
        const next = clamp((since - second + 0.24) / 0.24);
        if (next > 0 && next < 1) drawDrop(ink, [x, mix(985, y, next * next)], 30, 1.1, smooth(next / 0.25)); // prettier-ignore
        splash(since - second, 150);
        ring((since - second) / 0.7, 420);
        main.shine(g, 0.6);
      },
    },

    // The lab: nobody there, and a sink that is full.
    5: {
      stage: ({ since }) => stage({ x: 180, y: 486, scale: 160 * near(since, 0.7), pitch: 68, bearing: 3 - 2 * since }), // prettier-ignore
      captions: 0.24,
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        const [back, up] = [-1.6, 0.9];
        const bursts = after('overflowed', 5);
        main.clear();
        wall(ink, on, back, on.p(0, back, 1.2), 0.42);
        drawElements(ink, on, 0.25, back, 0.94, 0.09, since);
        const [cx, cy] = on.p(-0.86, back, 1.18);
        drawHours(ink, [cx, cy], on.wide * 0.19, HALF_PAST_ONE, 0);
        drawBench(ink, on, -2.4, 2.4, -0.6, 0.72, up);
        drawGlass(ink, on, 'flask', [-0.92, -0.32, up], 0.24, [255, 150, 90], since);
        drawGlass(ink, on, 'beaker', [-1.25, -0.2, up], 0.22, [150, 206, 128], since + 0.4);
        drawGlass(ink, on, 'tubes', [0.86, -0.3, up], 0.2, [255, 138, 160], since);
        const level = mix(0.12, 1, clamp((since + 0.1) / bursts)) + 0.13 * smooth((since - bursts + 0.16) / 0.34); // prettier-ignore
        const falls = arrive((since - bursts - 0.14) / 0.5);
        const size = 0.56;
        const down = up - 0.66 * size;
        const spread = arrive((since - bursts - 0.42) / 0.7);
        if (spread > 0) {
          wet.clear();
          waters(wet, [poolLine(on, 0, 0.3, 0.55 + 0.75 * spread, 0.1 + 0.36 * spread, since)], 4, since); // prettier-ignore
          ink.drawImage(wet.ink.canvas, 0, 0);
        }
        drawLamp(ink, on, [0.02, -0.3, 1.585], 0.13);
        drawSink(ink, on, { x: -0.02, y: -0.16, up: down, size, t: since, level, run: 1, over: falls, under: down / size - 0.02 }); // prettier-ignore
        main.shine(g, 0.5);
      },
    },

    // Nearly once round. The only one who is there is made of rubber.
    6: {
      stage: () => stage({ y: 428, scale: 120, pitch: 80 }),
      captions: 0.24,
      draw: (frame, { since, share }) => {
        const { g } = frame;
        const on = place(frame);
        g.fillStyle = 'rgb(20 16 14)';
        g.fillRect(0, 0, W, 1140);
        gleam(g, [420, 740], 820, LAMP, 0.3);
        main.clear();
        const lasts = done(6) - 0.12;
        const past = NEARLY * glide((since - 0.02) / lasts) * 0.35 + NEARLY * 0.65 * clamp((since - 0.05) / lasts); // prettier-ignore
        drawHours(ink, [370, 752], 208, HALF_PAST_ONE, past);
        // The bench along the wall, and it still runs.
        drawBench(ink, on, -2.4, 2.4, -1.15, 0.5, 0.62);
        drawGlass(ink, on, 'flask', [-1.22, -0.9, 0.62], 0.17, [255, 150, 90], since);
        drawGlass(ink, on, 'beaker', [0.12, -0.9, 0.62], 0.15, [150, 206, 128], since);
        // The water stands higher the later it is.
        const rise = mix(0.02, 0.2, share);
        const line = on.p(0, -0.62, rise)[1];
        drawSink(ink, on, { x: 0.74, y: -0.9, up: 0.36, size: 0.4, t: since, level: 1.13, run: 1, over: 1, under: 0.8, low: true }); // prettier-ignore
        drawFlooded(ink, line, since, 1);
        for (let k = 0; k < 3; k++) ripple(ink, [805, line + 30], 520, 0.2, (since * 0.6 + k / 3) % 1, 6, 0.8); // prettier-ignore
        // From left to right, in no hurry at all.
        const x = mix(-110, 800, clamp((since + 0.15) / 2.5) ** 0.92);
        const y = 1400 + 9 * Math.sin(since * 4.2);
        for (const k of [0, 1, 2]) {
          const age = (since * 0.9 + k / 3) % 1;
          ripple(ink, [x - 70 * age, 1405], 300, 0.24, 0.45 + 0.55 * age, 6, 0.9);
        }
        ink.save();
        ink.translate(x, y + 26);
        ink.scale(1, 0.34);
        gleam(ink, [0, 0], 210, [10, 14, 11], 0.75);
        ink.restore();
        const size = 390;
        ink.save();
        ink.beginPath();
        ink.rect(0, 0, W, y + 8);
        ink.clip();
        drawDuck(ink, { cast: (a, b, h) => [x + a, y + b * 0.2 - h + 44, 6000 - b], eye: [0, 6000, 1200] }, { x: 0, y: 0, size, turn: 0.32, rock: 0.09 * Math.sin(since * 3.4) }); // prettier-ignore
        ink.restore();
        ink.strokeStyle = rgb([252, 255, 252]);
        ink.lineWidth = 6;
        ink.beginPath();
        ink.ellipse(x - 6, y - 2, 172, 24, 0, 0.12, Math.PI - 0.12);
        ink.stroke();
        main.shine(g, 0.45);
      },
    },

    // Cut through the floor: above it is wet, below it is important.
    7: {
      stage: ({ since }) => stage({ y: 578, scale: 118 * near(since, 0.4), pitch: 86 }),
      captions: 0.442,
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        g.fillStyle = 'rgb(7 8 8)';
        g.fillRect(0, 0, W, H);
        const [low, high] = [2.17, 2.76];
        const [ceiling, floor] = [on.p(0, 0, low)[1], on.p(0, 0, high)[1]];
        g.fillStyle = 'rgb(28 22 18)';
        g.fillRect(0, 0, W, floor);
        gleam(g, [540, 520], 760, LAMP, 0.34);
        main.clear();
        // Above: the lab.
        // It lies over our eyes, but we look down into its sink all the same: its own slanted view.
        const upper: Place = {
          ...on,
          p: (r, d, u = 0) => {
            const [x, y] = on.p(r, 0, u + high);
            return [x, y + (d + 0.3) * 0.22 * on.wide];
          },
          deep: (_, d) => 6000 - d,
        };
        drawBench(ink, upper, -2.4, 2.4, -0.7, 0.4, 0.52);
        drawGlass(ink, upper, 'flask', [-1.1, -0.5, 0.52], 0.19, [255, 150, 90], since);
        drawGlass(ink, upper, 'tubes', [-0.68, -0.5, 0.52], 0.17, [255, 138, 160], since);
        drawSink(ink, upper, { x: 0, y: -0.48, up: 0.27, size: 0.37, t: since, level: 1.13, run: 1, over: 1, under: 0.6 }); // prettier-ignore
        const deep = on.p(0, 0, high + 0.15)[1];
        const dx = 838 + 26 * Math.sin(since * 1.4);
        drawDuck(ink, { cast: (a, b, h) => [dx + a, deep + 16 + 4 * Math.sin(since * 4) + b * 0.1 - h, 6000 - b], eye: [0, 6000, 600] }, { x: 0, y: 0, size: 140, turn: 0.35, rock: 0.07 * Math.sin(since * 3.4) }); // prettier-ignore
        drawDepth(ink, deep, floor, since);
        // The floor itself, cut open.
        const slab = ink.createLinearGradient(0, floor, 0, ceiling);
        slab.addColorStop(0, 'rgb(46 39 34)');
        slab.addColorStop(1, 'rgb(24 21 19)');
        ink.fillStyle = slab;
        ink.fillRect(0, floor, W, ceiling - floor);
        ink.strokeStyle = 'rgb(255 226 186)';
        draft(ink, [[-10, floor], [1090, floor]], 6); // prettier-ignore
        draft(ink, [[-10, ceiling], [1090, ceiling]], 6); // prettier-ignore
        // Below: tall racks, small green lights, all is well.
        const lit = 0.74 + 0.26 * smooth((since - after('server', 7) + 0.1) / 0.3);
        RACKS.forEach((x, i) => {
          drawRack(ink, on, { x, y: 0, w: 0.25, h: TALL, rows: 13, seed: i, well: 1, t: since });
        });
        if (lit < 1) {
          ink.fillStyle = `rgb(7 8 8 / ${((1 - lit) * 1.1).toFixed(3)})`;
          ink.fillRect(0, ceiling + 4, W, H - ceiling);
        }
        // A wet spot on the ceiling, and drop after drop out of it, the last one the largest.
        const soak = smooth((since - 0.02) / 1.1);
        const [sx] = on.p(0, 0);
        ink.save();
        ink.beginPath();
        ink.rect(0, ceiling - 34, W, 100);
        ink.clip();
        ink.translate(sx, ceiling);
        ink.scale(1, 0.13);
        gleam(ink, [0, 0], 60 + 330 * soak, WATER, 0.95 * soak);
        ink.restore();
        ink.strokeStyle = rgb([252, 255, 252], soak);
        draft(ink, Array.from({ length: 21 }, (_, i): V2 => { const u = i / 10 - 1; return [sx + u * (30 + 250 * soak), ceiling + (5 + 11 * soak) * (1 - u * u)]; }), 6); // prettier-ignore
        const roof = on.p(0, 0, TALL)[1];
        const drops = [
          [0.04, 0.42, 21, 0],
          [0.6, 1.12, 24, -70],
          [1.0, 1.66, 26, 64],
          [1.5, done(7) - 0.16, 32, 0],
        ] as const;
        for (const [from, lets, wide, aside] of drops) {
          const r = wide * smooth((since - from) / (lets - from));
          const fell = clamp((since - lets) / 0.24);
          const x = sx + aside;
          const hang = ceiling + 12 + r * (1.5 + 0.12 * Math.sin(since * 9));
          if (fell < 1) drawDrop(ink, [x, mix(hang, roof - 8, fell * fell)], r, 0.9 + 0.5 * fell);
          const lies = since - lets - 0.24;
          ripple(ink, [x, roof], 150, 0.2, lies / 0.4, 8);
          for (let k = 0; k < 5; k++) {
            const age = clamp(lies / (0.26 + 0.1 * chance(k, wide)));
            if (age <= 0 || age >= 1) continue;
            drawDrop(ink, [x + (k - 2) * 34 * age, roof - 8 - 62 * Math.sin(Math.PI * age)], 8 * (1.1 - age), 0.4); // prettier-ignore
          }
        }
        main.shine(g, 0.5);
      },
    },

    // Three signs go out, each on its own word; then the racks, one after another.
    8: {
      stage: ({ since }) => stage({ y: 588, scale: 144 * near(since, 0.4), pitch: 86 }),
      draw: (frame, { since, left }) => {
        const { g } = frame;
        const on = place(frame);
        g.fillStyle = 'rgb(7 8 8)';
        g.fillRect(0, 0, W, H);
        main.clear();
        const signs = [
          ['mail', 212, after('Email', 8)],
          ['phone', 540, after('phones', 8)],
          ['heat', 868, after('heating', 8)],
        ] as const;
        signs.forEach(([kind, x, at], i) => {
          const off = since - at - 0.2;
          // One strap gives a little: it hangs crooked, swings, and is out.
          const lit = 1 - smooth(off / 0.14);
          const gives = off > 0 ? 1 - Math.cos(off * 10) * Math.exp(-off * 3) : 0;
          drawIcon(ink, kind, [x, 612 + 9 * gives], 112, lit, 0.075 * gives + 0.012 * Math.sin(since * 2 + i), 352); // prettier-ignore
          // One last spark falls out of it.
          for (let k = 0; k < 5; k++) {
            const age = clamp(off / (0.36 + 0.1 * chance(k, 13)));
            if (age <= 0 || age >= 1) continue;
            const [px, py] = [x + (chance(k, i + 14) - 0.5) * 230 * (0.5 + age), 752 + 90 * age * age - 24 * age]; // prettier-ignore
            ink.beginPath();
            ink.arc(px, py, 6 * (1 - age) + 1, 0, 7);
            ink.fillStyle = 'rgb(255 236 190)';
            ink.fill();
          }
        });
        // The rail they hang from.
        ink.strokeStyle = 'rgb(236 240 243 / 0.75)';
        draft(ink, [[-10, 352], [1090, 352]], 5); // prettier-ignore
        const gone = after('all gone', 8);
        const ends = since + left - 0.42;
        // The water comes up from below, over one row of lights after another.
        const lasts = (since + left) / 2.56;
        const deep = mix(-0.55, 0.52, 0.62 * clamp((since - 0.05) / (1.5 * lasts)) + 0.38 * smooth((since - 0.9 * lasts) / (1.6 * lasts))); // prettier-ignore
        const high = 1.62;
        NEAR.forEach((x, i) => {
          const at = mix(gone + 0.08, ends, i / (NEAR.length - 1));
          drawRack(ink, on, { x, y: 0, w: 0.25, h: high, rows: 12, seed: i, well: 1 - clamp((since - at) / 0.3), t: since + 2.57, wet: deep }); // prettier-ignore
          // What came through the ceiling runs down each of them.
          const runs = clamp((since - at + 0.5) / 0.55);
          for (const k of [0, 1, 2]) {
            const side = x + (k - 1) * 0.13 + 0.03 * chance(i, k);
            const far = Math.min(1, runs * (0.45 + 0.3 * chance(i, k + 5)) + 0.25 * Math.max(0, since - at)); // prettier-ignore
            if (far <= 0.01) continue;
            const [a, b] = [on.p(side, 0, high), on.p(side, 0, Math.max(deep, high * (1 - far)))];
            const thread = ink.createLinearGradient(0, a[1], 0, b[1] + 1);
            thread.addColorStop(0, rgb(WATER, 0.12));
            thread.addColorStop(1, rgb(WATER, 0.75));
            ink.strokeStyle = thread;
            draft(ink, [a, b], 3.5);
            drawDrop(ink, b, 6.5, 0.9);
          }
        });
        drawDepth(ink, on.p(0, 0, deep)[1], H + 20, since, 0.6, 0.72);
        main.shine(g, 0.55);
      },
    },

    // The whole district from above, in the first light: one after another they turn blue.
    9: {
      seat: ({ since }) => ({ on: first, x: 258, y: 296, zoom: 9.42 + 0.02 * since, pitch: 32, bearing: 0 }), // prettier-ignore
      captions: 0.24,
      sign: null,
      draw: (frame, { since }) => {
        const { g, room, ground } = frame;
        // Morning comes from the upper right.
        const dawn = g.createRadialGradient(1080, 420, 0, 1080, 420, 1500);
        dawn.addColorStop(0, `rgb(255 170 96 / ${(0.2 + 0.14 * smooth(since / 2.5)).toFixed(3)})`);
        dawn.addColorStop(0.45, 'rgb(255 140 84 / 0.09)');
        dawn.addColorStop(1, 'rgb(255 140 84 / 0)');
        g.fillStyle = dawn;
        g.fillRect(0, 0, W, H);
        const starts = after('whole', 9) - 0.34;
        const ends = after('closed', 9) + 0.1;
        const shut = (i: number): number =>
          smooth((since - mix(starts, ends, i / Math.max(1, round.length - 1))) / 0.26);
        // Each stands on its own place, the light under it; where several lie side by side they stand apart.
        const seen = round.map((at): V2 => {
          const [x, y] = room.cast(...ground(at), 0);
          return [x, y];
        });
        moved ??= apart(seen);
        const shifts = moved;
        const school = (i: number, s: number): void => {
          const [x, y] = seen[i] ?? [0, 0];
          const [dx, dy] = shifts[i] ?? [0, 0];
          const flare = Math.sin(Math.PI * shut(i));
          const eye = sightOf({ on: [0, 0], x: (x + dx) / 3, y: (y + dy) / 3, size: 1, scale: 1, pitch: 72, bearing: 0 }); // prettier-ignore
          drawToySchool(ink, stageAt({ ...frame, ...eye }, [0, 0], 0, 1), s * (1 + 0.28 * flare), shut(i)); // prettier-ignore
        };
        round.forEach((at, i) => {
          drawSchoolLight(frame, at, { r: i === 0 ? 60 : 13, closed: shut(i) });
        });
        main.clear();
        const order = round.map((_, i) => i).slice(1).sort((a, b) => (seen[a]?.[1] ?? 0) + (shifts[a]?.[1] ?? 0) - (seen[b]?.[1] ?? 0) - (shifts[b]?.[1] ?? 0)); // prettier-ignore
        for (const i of order) {
          const [x, y] = seen[i] ?? [0, 0];
          const [dx, dy] = shifts[i] ?? [0, 0];
          ink.strokeStyle = rgb([mix(255, 127, shut(i)), mix(224, 212, shut(i)), mix(172, 255, shut(i))], 0.7); // prettier-ignore
          if (Math.hypot(dx, dy) > 4) draft(ink, [[x, y], [x + dx, y + dy]], 3); // prettier-ignore
        }
        for (const i of order) school(i, 17);
        school(0, 52);
        main.shine(g, 0.45);
        // Before it those whose school it is, near to us.
        const eye = sightOf({ on: [0, 0], x: 166, y: 494, size: 1, scale: 1, pitch: 78, bearing: 0 }); // prettier-ignore
        const on = stageAt({ ...frame, ...eye }, [0, 0], 0, 1);
        const glad = smooth((since - starts - 0.1) / 0.2);
        // The middle one jumps as she says it, and again in the breath after it.
        const jumps = after('closed', 9) + 0.1;
        const hop = Math.max(0, Math.sin(Math.PI * clamp((since - jumps) / 0.44)), 0.8 * Math.sin(Math.PI * clamp((since - jumps - 0.54) / 0.42))); // prettier-ignore
        const kid = (seed: number, late: number): Who => ({
          ...someone(seed, 'child'),
          turn: UP,
          tall: 114,
          mood: glad > 0.5 ? 'smile' : 'flat',
          nod: 0.03 * Math.sin(since * 3 + seed),
          blink: blinks(seed, since),
          cheer: pose(since, jumps + late, 0.16),
          hop: 0.035 * Math.max(0, Math.sin((since - jumps - late) * 9)) * smooth((since - jumps - late - 0.1) / 0.1), // prettier-ignore
        });
        people({ ...frame, room: eye.room }, on, [
          { at: [-93, -8], who: { ...kid(4, 0.16), hatWear: 'coral', turn: UP - 0.12, look: -0.4 * (1 - glad) } }, // prettier-ignore
          { at: [0, 0], who: { ...kid(9, -0.06), shirt: 'yellow', hatWear: 'lilac', look: 0.4 * (1 - glad), hop: 0.2 * hop } }, // prettier-ignore
          { at: [93, -8], who: { ...kid(13, 0.26), hat: 'none', hair: 'long', turn: UP + 0.12, look: 0.5 * (1 - glad) } }, // prettier-ignore
        ]);
      },
    },

    // It was not the goose. It looks at the sink, at us, and leaves.
    10: {
      stage: ({ since }) => stage({ x: 180, y: 462, scale: 152 * near(since), pitch: 76, bearing: 0 }), // prettier-ignore
      captions: 0.24,
      draw: (frame, { since, left }) => {
        const { g } = frame;
        const on = place(frame);
        main.clear();
        wall(ink, on, -1.2, on.p(0.1, -1.2, 0.9), 0.42);
        drawBench(ink, on, -3, 3, -0.55, 1.2, 0);
        const counter = [on.p(-3, -0.55), on.p(3, -0.55), on.p(3, 0.65), on.p(-3, 0.65)];
        const lit = ink.createLinearGradient(0, on.p(0, -0.55)[1], 0, on.p(0, 0.65)[1]);
        lit.addColorStop(0, 'rgb(58 45 36)');
        lit.addColorStop(1, 'rgb(110 84 62)');
        shape(ink, counter, lit);
        ink.strokeStyle = 'rgb(255 226 186)';
        draft(ink, counter, 6, { closed: true });
        const front = [on.p(-3, 0.65), on.p(3, 0.65), on.p(3, 0.65, -2), on.p(-3, 0.65, -2)];
        shape(ink, front, 'rgb(30 23 19)');
        ink.strokeStyle = 'rgb(255 206 150 / 0.45)';
        for (let k = -3; k < 3; k++) {
          const [a, b] = [k * 0.62 + 0.04, k * 0.62 + 0.58];
          draft(ink, [on.p(a, 0.65, -0.08), on.p(b, 0.65, -0.08), on.p(b, 0.65, -0.9), on.p(a, 0.65, -0.9)], 4, { closed: true }); // prettier-ignore
          draft(ink, [on.p(a + 0.2, 0.65, -0.17), on.p(b - 0.2, 0.65, -0.17)], 7);
        }
        const basin: Sink = { x: 0.55, y: 0, size: 0.44, turn: -6 * deg, t: since, level: 0.86, run: 0 }; // prettier-ignore
        drawSink(ink, on, basin);
        drip(on, basin, (since / 0.62 + 0.42) % 1, 0.59);
        // It has looked at us for long enough. It turns, and goes at its own pace: the cut comes first.
        const leaves = Math.max(0, 1.06 - left);
        const turns = smooth(leaves / 0.4);
        const far = 1.42 * Math.max(0, leaves - 0.22) ** 1.2;
        const size = 1.2;
        const us = after('goose', 10);
        const walk = smooth((leaves - 0.14) / 0.16);
        drawGoose(ink, frame.room, {
          ...on.at(-0.42 - far, 0.12),
          size: size * on.scale,
          turn: on.turn(mix(0.12, Math.PI + 0.06, turns)),
          dip: 0.36 * (1 - smooth((since - us + 0.06) / 0.24)),
          nod: 0.34 * (1 - smooth((since - us + 0.06) / 0.24)),
          tall: smooth((since - us) / 0.24) * (1 - 0.6 * walk),
          look: -1.41 * smooth((since - us - 0.02) / 0.2) * (1 - turns),
          blink: Math.max(0, 1 - Math.abs(since - us - 0.55) / 0.08),
          walk,
          step: (far / size / GOOSE_STRIDE) * 2 * Math.PI,
        });
        main.shine(g, 0.55);
      },
    },

    // One drop from the last letter of our name, back to the tap.
    11: {
      seat: ({ since, left }) => {
        const falls = clamp((0.46 - left) / 0.46) ** 2;
        const slow = 0.03 * since;
        const zoom = COUNTRY.zoom + slow;
        const size = 512 * 2 ** zoom;
        const [cx, cy] = mercator(COUNTRY);
        const y = COUNTRY.y + NORTH * (2 ** slow - 1);
        return {
          on: hub,
          x: mix(COUNTRY.x + (hub[0] - cx) * size, 180, smooth(falls)),
          y: mix(y + (hub[1] - cy) * size, 394, smooth(falls)),
          zoom: zoom + 3 * falls,
          pitch: 0,
          bearing: 0,
        };
      },
      // Right under the name, for it is the first word of her line.
      captions: 0.42,
      // The name stands there large and blue: it is not written twice. Last the drop has the picture alone.
      written: ({ t, left }) => t >= said("can't", 11) - 1e-6 && left > LAST,
      // All that is ours here lies over the name and its lines.
      draw: () => undefined,
      over: ({ g, room, ground }, { since, left, aside, small }) => {
        const letter: V2 = [name.right * 3 - 14, name.line * 3 + 4];
        const [x, y] = letter;
        // What the name is stands under it only when her sentence is over, so that the eye goes
        // straight on from the name to "can't predict sinks". Last all the words go, and the drop has the picture.
        const lets = LAST;
        const falls = clamp((lets - left) / lets);
        const veil = (y0: number, y1: number, much: number): void => {
          if (much <= 0) return;
          // Soft at both its ends, so that no edge lies on the map.
          const soft_ = g.createLinearGradient(0, y0 - 16, 0, y1 + 16);
          const inside = 16 / (y1 - y0 + 32);
          for (const [at, k] of [[0, 0], [inside, much], [1 - inside, much], [1, 0]] as const) soft_.addColorStop(at, rgb([0, 0, 0], k)); // prettier-ignore
          g.fillStyle = soft_;
          g.fillRect(0, y0 - 16, W, y1 - y0 + 32);
        };
        const ends = smooth(falls / 0.45);
        veil(
          618,
          676,
          small * Math.max(1 - smooth((since - after('only', 11) - 0.12) / 0.2), ends),
        );
        veil(380, 606, ends);
        veil(990, 1062, small * ends);
        // The one light it falls towards.
        const [lx, ly] = room.cast(...ground(heart), 0);
        gleam(g, [lx, ly], 60 + 190 * falls * falls, LAMP, 0.95 * smooth(falls / 0.5));
        gleam(g, [lx, ly], 250 + 700 * falls ** 2, LAMP, 0.85 * falls ** 2.2);
        // One drop at once, down onto the coast. Then the next gathers under the t while she
        // speaks, and lets go in the last half second. While the picture all the videos share stands
        // there it is gone, and gathers again for its fall.
        const here = Math.max(1 - aside, smooth((LAST + 0.08 - left) / 0.1));
        main.clear();
        const early = clamp((since - 0.42) / 0.34);
        if (early < 1) drawDrop(ink, [x, mix(y + 24, 1130, early * early)], 17 * smooth(since / 0.3), 0.9 + 0.5 * early); // prettier-ignore
        for (const k of [0, 0.12]) ripple(ink, [x, 1130], 130, 0.42, (since - 0.76 - k) / 0.55, 7);
        const swell = smooth((since - 1.2) / 1.9);
        const r = (7 + 15 * swell) * here + 10 * falls;
        const [tx, ty] = TAP;
        const hang = y + r * 1.5;
        // Right of her last word, which stands a moment longer.
        if (swell > 0 && here > 0) drawDrop(ink, [mix(x, tx, falls ** 2.2), mix(hang, ty, falls ** 1.7)], r, 0.8 + 0.6 * Math.sin(Math.PI * falls)); // prettier-ignore
        main.shine(g, 0.5);
      },
    },
  };
};

/** When the drop lands on the town, in seconds after its cut. */
const LAND = 1.22;
/** Where the water of the first picture leaves the tap: the last drop of the video falls there. */
export const TAP: V2 = [562, 900];
/** How long before the end she is done, the words are gone and the drop falls. */
export const LAST = 0.42;
