/**
 * "In this town, school waits for the bears": a mother black bear and her two yearlings up a tree at
 * the school, told on the song's beat. Bears get no detention, nobody can call their mom, for she is in the
 * tree too; then the real town, a late start, a day off, and in the evening they come down and go. Its
 * words are the story's `inThisTown` block.
 *
 * The map knows no building there: the plain block of town-ground.ts stands for the school. It turns blue
 * in the one shot in which the day is canceled, and nowhere else.
 */
import { mercator } from '../camera.ts';
import {
  drawCord,
  drawDeskFront,
  drawGrass,
  drawHandset,
  drawHangingLamp,
  drawLawnClock,
  drawClosed,
  drawNamePlate,
  drawPlate,
  drawPrints,
  drawSmallChair,
  drawTicker,
  drawWordBoard,
  seatOf,
} from './bear-things.ts';
import {
  BEAR,
  BEAR_STRIDE,
  YOUNG,
  bearClimb,
  bearToward,
  bearWalk,
  drawBear,
  onBearHead,
} from './bear.ts';
import type { Bear, BearPose } from './bear.ts';
import { blinks, drawBlock, drawBox, handsOf, pose, someone } from './block.ts';
import type { Block } from './block.ts';
import { add, mix, rgb } from './blob.ts';
import type { V2, V3 } from './blob.ts';
import { blink, during, walkOn } from './bobcat.ts';
import { drawBus } from './bus.ts';
import { LAMP, draft, flatRoom, gleam, glide, shape, sheet, stageAt } from './light.ts';
import type { Stage as Place } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Point, Seat } from './play.ts';
import { drawFlag } from './school-yard.ts';
import { spot, spring } from './stand.ts';
import { COUNTRY, NORTH } from './town-play.ts';
import type { Stage, TownPlay, TownSet } from './town-play.ts';
import { drawDesk, wall } from './town-school.ts';
import { drawSign } from './town-type.ts';
import {
  BOUGHS,
  FORK,
  drawBough,
  drawClump,
  drawLeaf,
  drawLeaves,
  drawTree,
  topOf,
} from './tree.ts';

const UP = Math.PI / 2;
const deg = Math.PI / 180;
/** The two times the story knows, in minutes since twelve. */
export const TIMES = { late: 10 * 60, night: 8 * 60 + 30 } as const;
/** The three of them, in the tree's own meters: how large, and where they sit. */
export const FAMILY = [
  { who: 'left', size: 1.5, right: -2.5, brain: YOUNG },
  { who: 'fork', size: 1.45, right: FORK.right, brain: YOUNG },
  { who: 'mother', size: 2.3, right: 2.3, brain: 1 },
] as const;
type Name = (typeof FAMILY)[number]['who'];

/** What one of them does while it sits there. */
interface Mind {
  /** Which way its head goes, against its body: left, up, tipped. */
  readonly yaw?: number;
  readonly nod?: number;
  readonly tip?: number;
  readonly turn?: number;
  readonly ears?: readonly [number, number];
  readonly eyes?: number;
  /** It does not stir: only its breath goes on. */
  readonly calm?: boolean;
  /** Not there: it is drawn somewhere else. */
  readonly gone?: boolean;
}

type Who = Omit<Block, 'x' | 'y' | 'size'> & { readonly tall?: number };
const child = (seed: number): ReturnType<typeof someone> => someone(seed, 'child');
/** The ones who wait: the same from the first shot to the last. */
export const LINE = [2, 13, 5, 8, 21] as const;

/** People on a stage, the farthest first; `turn` 0 faces right, a quarter turn us. */
function people(
  { g, room }: Frame,
  on: Place,
  all: readonly { readonly at: Point; readonly who: Who }[],
): void {
  [...all]
    .sort((a, b) => on.deep(...b.at) - on.deep(...a.at))
    .forEach(({ at, who: { tall = 1.2, ...who } }) => {
      drawBlock(g, room, { ...who, ...on.at(...at), turn: on.turn(who.turn), size: tall * on.scale }); // prettier-ignore
    });
}

/** It breathes, and its head is never quite still. */
const alive = (one: BearPose, t: number, seed: number): BearPose => {
  const breath = Math.sin(t * 2.3 + seed * 2);
  return {
    ...one,
    spine: one.spine.map((v, i): V3 => add(v, [0, 0, i > 2 ? 0.012 * breath : 0])),
    head: add(one.head, [0, 0, 0.016 * breath]),
    yaw: (one.yaw ?? 0) + 0.05 * Math.sin(t * 1.1 + seed * 3),
    nod: (one.nod ?? 0) + 0.02 * Math.sin(t * 1.7 + seed),
  };
};

/** The first light of a morning, far over the town: warm, for blue is a school that closed. */
function dawn(g: CanvasRenderingContext2D, much = 1): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  const sky = g.createLinearGradient(0, 0, 0, 1250);
  sky.addColorStop(0, rgb([255, 158, 92], 0.46 * much));
  sky.addColorStop(0.3, rgb([226, 122, 82], 0.24 * much));
  sky.addColorStop(1, rgb([92, 62, 52], 0.12 * much));
  g.fillStyle = sky;
  g.fillRect(0, 0, 1080, 1920);
  g.restore();
}
/** The sky low over the hills, in which the sun goes down. */
export const DUSK = 'rgb(255 178 92)';
/**
 * The evening over it. At 8:30 on May 20 the sun is just going down there, behind us on the right: a low
 * band of light over the hills, no stars and no moon. `turn` is how far the camera has turned, in degrees.
 */
function evening(g: CanvasRenderingContext2D, turn: number): void {
  const sky = g.createLinearGradient(0, 0, 0, 250);
  sky.addColorStop(0, 'rgb(150 72 58)');
  sky.addColorStop(0.45, 'rgb(226 112 58)');
  sky.addColorStop(1, DUSK);
  g.fillStyle = sky;
  // The hills far off: their backs against the light, and the town's own ground before them.
  const hills = (low: number, high: number, seed: number, color: string): void => {
    g.beginPath();
    g.moveTo(0, 330);
    for (let x = 0; x <= 1080; x += 12) {
      const k = (x + turn * 42) / 100 + seed;
      const up = 0.5 + 0.27 * Math.sin(k * 0.52) + 0.16 * Math.sin(k * 1.13 + 1.3) + 0.07 * Math.sin(k * 2.7); // prettier-ignore
      g.lineTo(x, mix(low, high, up));
    }
    g.lineTo(1080, 330);
    g.closePath();
    const down = g.createLinearGradient(0, high, 0, 330);
    down.addColorStop(0, color);
    down.addColorStop(0.5, color);
    down.addColorStop(1, color.replace(')', ' / 0)'));
    g.fillStyle = down;
    g.fill();
  };
  g.fillRect(0, 0, 1080, 230);
  // Long thin clouds, lit from below.
  for (const [x, y, wide, much] of [
    [760, 44, 520, 0.5],
    [300, 78, 380, 0.36],
    [930, 104, 300, 0.55],
  ] as const) {
    const streak = g.createLinearGradient(x - wide / 2, 0, x + wide / 2, 0);
    streak.addColorStop(0, 'rgb(255 214 150 / 0)');
    streak.addColorStop(0.5, rgb([255, 214, 150], much));
    streak.addColorStop(1, 'rgb(255 214 150 / 0)');
    g.fillStyle = streak;
    g.beginPath();
    g.ellipse(x - turn * 30, y, wide / 2, 9, 0, 0, 7);
    g.fill();
  }
  hills(196, 118, 0, 'rgb(104 50 40)');
  hills(236, 172, 4.4, 'rgb(46 24 22)');
  // What is left of the day lies on the ground, more of it where the sun is.
  g.save();
  g.globalCompositeOperation = 'lighter';
  const land = g.createLinearGradient(0, 200, 0, 1500);
  land.addColorStop(0, rgb([236, 124, 74], 0.3));
  land.addColorStop(0.4, rgb([150, 74, 58], 0.2));
  land.addColorStop(1, rgb([92, 48, 48], 0.07));
  g.fillStyle = land;
  g.fillRect(0, 0, 1080, 1920);
  gleam(g, [1180, 420], 900, [255, 150, 84], 0.2);
  g.restore();
}

/** The last moments of the ending, in seconds: the small bear climbs up again, and the camera falls. */
export const AGAIN = 0.5;
/** How far down the last letter the small bear is, 0 at the top and 1 on the line; it ends as it began. */
export function slideAt(since: number, left: number, seconds: number): number {
  const holds = 0.45;
  const down = glide((since - holds) / Math.max(0.6, seconds - AGAIN - 0.75 - holds));
  return down * (1 - smooth((AGAIN - left) / (AGAIN - 0.06)));
}

export const bears = ({ hub, meter, clock, heart, name }: TownSet): TownPlay => {
  const { said } = clock;
  const [main, front] = [sheet(), sheet()];
  const { ink } = main;
  const cutOf = (line: number): number =>
    clock.shots.find(({ lines }) => lines.includes(line))?.from ?? 0;
  /** When she says a word, and when she is done with a line, in seconds after the cut of its shot. */
  const after = (word: string, line: number): number => said(word, line) - cutOf(line);
  const done = (line: number): number => (clock.lines[line]?.to ?? 0) - cutOf(line);
  const stage = (more: Partial<Stage>): Stage => ({
    on: [0, 0], x: 180, y: 500, scale: 110, pitch: 80, bearing: 0, town: 0, ...more,
  }); // prettier-ignore

  /** Meters east and south of the school's point. */
  const at = (east: number, south: number): Point => [
    hub[0] + east * meter,
    hub[1] + south * meter,
  ];
  /** The tree stands at the school's northeastern corner, in every shot on the map. */
  const TREE = at(54, -26);
  /** The tree's own stage on the map: it shows us its front from wherever we look. */
  const treeOn = (frame: Frame, foot: Point, grown: number): Place =>
    stageAt(frame, foot, frame.bearing, meter, grown);

  /** The bears in the tree, and the tree around them. Whatever is before them comes with `more`. */
  const grove = (
    frame: Frame,
    on: Place,
    t: number,
    minds: Partial<Record<Name, Mind>>,
    more: { readonly between?: () => void; readonly before?: () => void; readonly light?: number } = {},
  ): Partial<Record<Name, Bear>> => {
    const seen: Partial<Record<Name, Bear>> = {};
    main.clear();
    drawTree(ink, on, t, { light: more.light ?? 1 });
    more.between?.();
    FAMILY.forEach(({ who, size, right, brain }, i) => {
      const { yaw = 0, nod = 0, tip = 0, turn = 0, ears, eyes, calm = false, gone = false } = minds[who] ?? {};
      if (gone) return;
      const up = who === 'fork' ? FORK.up : topOf(who === 'left' ? BOUGHS.left : BOUGHS.mother, right);
      const one: Bear = {
        ...on.at(right, 0.3),
        size: size * on.scale,
        up: (up - 0.12) / size,
        turn: on.turn(UP + turn),
        brain,
        pose: { ...alive({ ...BEAR.PERCH, yaw, nod, tip }, t, i), ...(calm ? { yaw, nod, tip } : {}) },
        ears: ears ?? [0, 0],
        eyes: eyes ?? 1 - blinks(i * 3 + 1, t),
      };
      drawBear(ink, frame.room, one);
      seen[who] = one;
    });
    drawLeaves(ink, on, t, { light: more.light ?? 1 });
    more.before?.();
    main.shine(frame.g);
    return seen;
  }; // prettier-ignore

  // ---- 0: the first picture. The ending falls towards the same seat.
  const FIRST = { x: 190, y: 442, zoom: 16.38 } as const;
  const opening = (since: number): Seat => ({
    on: at(38, -34),
    ...FIRST,
    zoom: FIRST.zoom + 0.035 * since,
    pitch: 58,
    bearing: 176 + 2.2 * since,
  });
  /** The street north of the school, where they wait. */
  const STREET = -86;

  /** In the morning most of the houses are dark again. */
  const morning = (_: unknown, [x, y]: Point): number =>
    (x * 7.3e6 + y * 3.1e6) % 1 < 0.3 ? 0.9 : 0.1;

  // ---- 1 and 10: the detention room, with the chair and without the bear.
  const ROOM = { back: -1.5, chair: [0.02, 0.25] as V2 };
  const roomStage = (since: number): Stage =>
    stage({ on: [0, 0], x: 180, y: 500, scale: 114 * (1 + 0.02 * since), pitch: 76, bearing: -2 + 1.6 * since }); // prettier-ignore
  const detention = (frame: Frame, on: Place, t: number, swings: number, lit = 0): void => {
    main.clear();
    wall(ink, on, ROOM.back, on.p(-0.1, ROOM.back, 1.2), 0.3);
    // It lights up from behind.
    if (lit > 0) gleam(ink, on.p(-0.22, ROOM.back, 2.24), 640, LAMP, 0.8 * lit);
    drawWordBoard(ink, on, { x: -0.22, y: ROOM.back, up: 2.02, long: 2.05, high: 0.44, word: 'DETENTION' }); // prettier-ignore
    drawTicker(ink, on, [-1.2, ROOM.back, 1.3], t * 2);
    drawHangingLamp(ink, [985, 0], 610, 52, swings);
    main.shine(frame.g, 0.8);
  };

  return {
    // The town, the tree, the three of them, and a line of children at the road.
    0: {
      seat: ({ since }) => opening(since),
      captions: 0.25,
      // Its sign is smaller here than the tool's own: the first thing seen is a school that waits.
      sign: null,
      windows: morning,
      draw: (frame, { t, since }) => {
        const { g, room } = frame;
        const yard = stageAt(frame, hub, 180 * deg, meter);
        dawn(g);
        drawFlag(frame, at(-31, -22), { tall: 36, t, side: 1 });
        const foot = yard.p(-114, 96);
        drawSign(
          g,
          { ...frame, see: () => [...foot, 1000], under: () => hub },
          { foot: hub, deep: 640, scale: frame.scale },
          { town: 'Bridger', state: 'Montana', light: 1 },
        );
        const waits = after('school waits', 0);
        const bears_ = after('bears', 0);
        // They look down at the line, then at us; last all three tip their heads the same way.
        const down = pose(since, waits - 0.1, 0.25, Math.max(0.2, bears_ - waits - 0.45));
        const tip = 0.36 * smooth((since - done(0) - 0.02) / 0.22);
        const mind = (yaw: number): Mind => ({
          yaw: yaw * down,
          nod: 0.3 - 0.62 * down,
          tip: tip * 1,
        });
        grove(frame, treeOn(frame, TREE, 15.6), t, {
          left: mind(0.35),
          fork: mind(0.15),
          mother: {
            ...mind(-0.25),
            ears: [
              0.8 * during(since, 0.25, 0.4, 0.08, 0.15),
              0.8 * during(since, 0.9, 1.05, 0.08, 0.15),
            ],
          },
        });
        const tall = 29;
        const bus = yard.at(-6 - 2 * since, -STREET - 14);
        drawBus(g, spot(room, bus.x, bus.y, 108 * yard.scale, yard.turn(UP)));
        // One of them points up there, and one turns round to us: do we see that too?
        const points = smooth((since - 0.3) / 0.2);
        const turns = pose(since, 0.55, 0.28, 0.75);
        people(
          frame,
          yard,
          LINE.map((seed, i) => ({
            at: [-52 + i * 21, -STREET + 45 + (i % 2) * 3],
            who: {
              ...child(seed),
              bag: child(seed).bag ?? 'coral',
              tall,
              turn: -UP + 0.09 * (i - 2) + (i === 1 ? Math.PI * turns : 0),
              mood: i === 1 ? 'oh' : 'flat',
              point: i === 3 ? points : 0,
              aim: 1.2,
              side: -0.8,
              nod: i === 1 ? 0 : -0.22,
              look: 0.12 * Math.sin(t * 1.3 + i * 2),
              tilt: -tip * 0.8,
              walk: 0.22,
              step: t * 2.4 + i * 1.7,
            },
          })),
        );
      },
    },

    // A bear in detention.
    1: {
      stage: ({ since }) => roomStage(since),
      captions: 0.25,
      draw: (frame, { t, since }) => {
        const on = stageAt(frame, [0, 0], 0, 1);
        detention(frame, on, t, 0.02 * Math.sin(t * 1.9));
        const starts = after('bears', 1);
        const gives = clamp((since - starts) / 0.85) ** 1.7;
        const size = 0.86;
        main.clear();
        drawSmallChair(ink, on, ROOM.chair, gives, 0, 'behind');
        drawSmallChair(ink, on, ROOM.chair, gives, 0, 'under');
        // It sits as on the ground, its soles to us, and all four legs of the chair are seen under it.
        // Its feet go up as the seat goes from under it, and come down after the rest of it.
        const kicks = Math.sin(Math.PI * clamp((gives - 0.15) / 0.85));
        const small: BearPose = {
          ...BEAR.SIT,
          paws: BEAR.SIT.paws.map(([x, y, z], i): V3 =>
            i > 1 ? [x, y * 0.8, z - 0.05] : [x, y, z],
          ),
        };
        const lifted: BearPose = {
          ...BEAR.SIT,
          paws: BEAR.SIT.paws.map(([x, y, z], i): V3 => (i > 1 ? [x, y * 1.12, z + 0.3] : [x - 0.1, y * 1.7, z + 0.5])), // prettier-ignore
        };
        const sits = bearToward(
          bearToward(small, BEAR.SIT, smooth((gives - 0.3) / 0.7)),
          lifted,
          kicks * 0.8,
        );
        const wobble = 0.05 * Math.sin(since * 7) * during(since, starts - 0.5, starts + 0.2, 0.3, 0.3); // prettier-ignore
        drawBear(ink, frame.room, {
          ...on.at(ROOM.chair[0] + wobble * 0.4, ROOM.chair[1] + 0.02),
          size: size * on.scale,
          up: (seatOf(gives) - 0.12 * (1 - gives) - 0.06 * gives) / size,
          turn: on.turn(UP - 0.16 + wobble),
          brain: YOUNG,
          pose: alive(
            { ...sits, yaw: 0.1 + 0.28 * pose(since, 0.5, 0.3, 0.6), nod: 0.04, tip: wobble },
            t,
            4,
          ),
          eyes: blink(since, [0.35, starts + 1.05]),
          ears: [0, 0.7 * during(since, starts - 0.3, starts - 0.2, 0.08, 0.15)],
        });
        main.shine(frame.g);
      },
    },

    // The office. It rings.
    2: {
      stage: ({ since }) => stage({ x: 180, y: 566, scale: 160 * (1 + 0.02 * since), pitch: 82, bearing: 3 - 2 * since }), // prettier-ignore
      captions: 0.25,
      // The last words of the shot before do not stay over this one.
      written: ({ t }) => t >= said("You can't call", 2) - 1e-6,
      draw: (frame, { t, since }) => {
        const { g, room } = frame;
        const on = stageAt(frame, [0, 0], 0, 1);
        const back = -1.2;
        main.clear();
        wall(ink, on, back, on.p(-0.4, back, 1.3), 0.4);
        // The window; and in it, once she says whom they call, somebody large looks in.
        const [x0, x1, y0, y1] = [0.3, 1.06, 0.96, 1.98];
        const hole = [on.p(x0, back, y0), on.p(x1, back, y0), on.p(x1, back, y1), on.p(x0, back, y1)]; // prettier-ignore
        const sky = ink.createLinearGradient(...on.p(0, back, y1), ...on.p(0, back, y0));
        sky.addColorStop(0, 'rgb(26 18 19)');
        sky.addColorStop(1, 'rgb(92 52 36)');
        shape(ink, hole, sky);
        ink.save();
        ink.beginPath();
        for (const [x, y] of hole) ink.lineTo(x, y);
        ink.closePath();
        ink.clip();
        // The morning out there, and the tree: its leaves move before anybody looks in.
        const rustle = 0.02 * Math.sin(since * 26) * during(since, 0.2, after('their mom', 2), 0.2, 0.2); // prettier-ignore
        const out = stageAt(frame, [0.68, back - 0.8], 0, 1, 0.3);
        drawBough(ink, out, { line: [[1.9, 2.6], [1.0, 3.4], [0.1, 4.5], [-0.9, 5.2]], thick: [0.5, 0.14] }, 1, 'rgb(150 88 50 / 0.5)'); // prettier-ignore
        for (const [k, [x, y, r]] of (
          [
            [1.4, 6.4, 1.15],
            [-1.1, 6.6, 1.0],
            [1.6, 4.2, 0.75],
          ] as const
        ).entries())
          drawClump(ink, out, { at: [x + rustle * 6, y], r }, 41 + k, t, 1);
        const mom = after('their mom', 2);
        const [peeks, size] = [spring((since - mom) / 0.42, 0.9), 1.12];
        drawBear(ink, room, {
          ...on.at(0.74, back - 0.6),
          size: size * on.scale,
          up: mix(-1.0, -0.02, peeks) / size,
          turn: on.turn(UP),
          pose: alive({ ...BEAR.SIT, yaw: -0.3 + 0.3 * smooth((since - mom - 0.75) / 0.25), nod: -0.05 }, t, 2), // prettier-ignore
          eyes: blink(since, [mom + 1.05]),
        });
        ink.restore();
        ink.strokeStyle = rgb(LAMP);
        draft(ink, hole, 9, { closed: true });
        main.shine(g, 0.8);

        // Whoever calls: one hand holds the phone, the head leans to it.
        const who: Block = {
          kind: 6, age: 'grown', shirt: 'rose', hair: 'bun', pants: 'dark',
          ...on.at(-0.13, -0.35),
          size: 1.62 * on.scale,
          turn: on.turn(UP + 0.12),
          point: 1, aim: 1.36, side: -0.35,
          tilt: 0.1 + 0.03 * Math.sin(since * 3),
          look: -0.25 + 0.5 * pose(since, mom - 0.15, 0.25),
          nod: 0.05,
          mood: since > mom + 0.35 ? 'oh' : 'flat',
          blink: blinks(5, since + 1),
        }; // prettier-ignore
        drawBlock(g, room, who);
        const { right, unit } = handsOf(room, who);
        main.clear();
        const up = 0.72;
        drawDesk(ink, on, { x: -0.1, y: 0.3, long: 2.6, deep: 0.7, up });
        drawDeskFront(ink, on, { from: -1.4, to: 1.2, y: 0.65, up: up - 0.05 });
        drawNamePlate(ink, on, [0.66, 0.5, up], 'OFFICE');
        // The phone it belongs to; it shakes with every ring.
        const beat = (since / 0.62) % 1;
        const rings = beat < 0.55 ? 1 : 0;
        const [bx, by] = on.p(-0.72 + 0.004 * rings * Math.sin(since * 70), 0.4, up);
        const m = on.wide;
        const box: V2[] = [[bx - 0.15 * m, by], [bx + 0.15 * m, by], [bx + 0.11 * m, by - 0.13 * m], [bx - 0.11 * m, by - 0.13 * m]]; // prettier-ignore
        const ear: V2 = [right[0] + 0.03 * unit, right[1] - 0.085 * unit];
        const mouth: V2 = [right[0] + 0.045 * unit, right[1] + 0.1 * unit];
        drawCord(ink, mouth, [bx + 0.1 * m, by - 0.06 * m], 110 + 10 * Math.sin(since * 3), 11);
        shape(ink, box, 'rgb(150 58 36)');
        ink.strokeStyle = 'rgb(255 200 150)';
        draft(ink, box, 5, { closed: true });
        for (let i = 0; i < 9; i++) {
          ink.fillStyle = 'rgb(255 226 190)';
          ink.beginPath();
          ink.arc(
            bx + ((i % 3) - 1) * 0.055 * m,
            by - (0.03 + Math.floor(i / 3) * 0.035) * m,
            5,
            0,
            7,
          );
          ink.fill();
        }
        drawHandset(ink, ear, mouth, 0.032 * unit);
        // One wave after another out of it.
        for (let k = 0; k < 3; k++) {
          const f = beat * 1.5 - k * 0.2;
          if (f <= 0 || f >= 1) continue;
          ink.strokeStyle = rgb([255, 214, 120], (1 - f) ** 1.2);
          ink.lineWidth = 13 * (1 - 0.6 * f);
          ink.lineCap = 'round';
          ink.beginPath();
          ink.arc(ear[0] - 8, ear[1], 50 + 120 * f, Math.PI - 0.75, Math.PI + 0.75);
          ink.stroke();
        }
        main.shine(g, 0.9);
      },
    },

    // The two on their branch; and out of the leaves, their mother.
    3: {
      stage: ({ since }) => stage({ on: [-1.35, 0], x: 180, y: 776, scale: 60 * (1 + 0.012 * since), pitch: 84, bearing: 1.5 - since }), // prettier-ignore
      captions: 0.25,
      draw: (frame, { t, since }) => {
        const on = stageAt(frame, [0, 0], 0, 1);
        const tree = after('is in the', 3);
        const leans = spring((since - tree) / 0.7, 0.7);
        const ends = done(3);
        const looks = pose(since, tree + 0.12, 0.25, Math.max(0.2, ends - tree - 0.45));
        main.clear();
        drawTree(ink, on, t);
        [-3.28, -1.86].forEach((right, i) => {
          const size = 1.42;
          drawBear(ink, frame.room, {
            ...on.at(right, 0.3 + 0.1 * i),
            size: size * on.scale,
            up: (topOf(BOUGHS.left, right) - 0.12) / size,
            turn: on.turn(UP + (i === 0 ? -0.12 : 0.1)),
            brain: YOUNG,
            // They look up at her, then at us again.
            pose: alive({ ...BEAR.PERCH, yaw: (i === 0 ? 0.66 : 0.62) * looks, nod: -0.24 + 0.22 * looks }, t, i), // prettier-ignore
            eyes: blink(since, [0.6 + i * 0.13, ends + 0.2 + i * 0.1]),
          });
        });
        drawLeaves(ink, on, t);
        // She comes from the right, large, and stays.
        const size = 3.1;
        const x = mix(5.4, 2.72, leans);
        const shakes = 0.12 * Math.sin(since * 21) * during(since, tree - 0.25, tree + 0.3, 0.12, 0.3); // prettier-ignore
        drawClump(ink, on, { at: [2.2 + shakes * 0.5, 7.9], r: 1.35 }, 21, t, 1);
        drawBear(ink, frame.room, {
          ...on.at(x, 1.4),
          size: size * on.scale,
          up: 4.75 / size,
          turn: on.turn(Math.PI - 0.5),
          pose: alive({ ...BEAR.LEAN, yaw: 0.98, nod: -0.36, tip: -0.16 + 0.3 * smooth((since - ends - 0.05) / 0.3) }, t, 7), // prettier-ignore
          eyes: blink(since, [ends + 0.32]),
          ears: [0, 0.8 * during(since, tree + 0.9, tree + 1.0, 0.07, 0.14)],
        });
        for (const [k, [cx, cy, r]] of (
          [
            [2.0, 4.7, 1.05],
            [2.6, 7.3, 0.95],
          ] as const
        ).entries())
          // prettier-ignore
          drawClump(ink, on, { at: [cx + shakes, cy + shakes * 0.5], r, near: true }, 24 + k, t, 1);
        main.shine(frame.g);
      },
    },

    // Two round ears on the one light in the state; down there, the tree.
    4: {
      seat: ({ since }) => {
        const share = clamp(since / 1.3);
        const way = 1 - (1 - share) ** 3;
        const held = Math.max(0, since - 0.91);
        return {
          on: at(30 * way, -14 * way),
          x: mix(180, 188, way),
          y: mix(404, 470, way),
          zoom: mix(8.8, 17.05, way) + 0.045 * held,
          pitch: 58 * smooth((way - 0.45) / 0.55),
          bearing: mix(0, 146, smooth((way - 0.3) / 0.7)) + 3 * held,
        };
      },
      captions: 0.29,
      // The sign says the town and its state, and the day hangs under it: none of it is written twice.
      written: ({ t }) => t < said('Bridger', 5) - 1e-6,
      sign: { x: 200, y: 180 },
      lights: [after('Bridger', 5) - 0.03, 0.12],
      windows: morning,
      plate: ({ t }) => ({ text: 'May 20, 2026', down: spring((t - said('2026', 5) + 0.04) / 0.3, 2.2) }), // prettier-ignore
      draw: (frame, { t, since }) => {
        const { g, room, ground } = frame;
        dawn(g, 0.8);
        // From far off it is the one light down there, never smaller than one can see: it stands upright
        // before the camera, in a room of its own, and the ground comes up to it.
        const [fx, fy] = room.cast(...ground(TREE), 0);
        const lean = 0.3;
        const upright: Frame = {
          ...frame,
          room: { cast: (x, y, h) => [x, y * lean - h, 6000 - y], eye: [540, 6000, 1800] },
          ground: ([x, y]) => [fx + x, fy / lean + y],
          scale: 1,
          bearing: 0,
        };
        const wide = Math.hypot(30, treeOn(frame, TREE, 6.3).wide);
        const on = stageAt(upright, [0, 0], 0, 1, wide);
        gleam(g, [fx, fy - 5 * wide], 620, LAMP, 0.34 * (1 - smooth((since - 0.3) / 0.6)));
        // One of them is still on its way up while she names the town, and sits down when she is done.
        const [from, to] = [after('Bridger', 5) - 0.5, done(5) - 0.05];
        const go = clamp((since - from) / (to - from));
        const top = clamp((since - to) / 0.4);
        const size = 1.45;
        const nod = 0.3;
        const climbs = (): void => {
          const up = mix(0.4, FORK.up - 1.2, smooth(go) * 0.4 + go * 0.6);
          // Up there it turns round, and is the one that sits in the fork.
          const round = smooth(top);
          const sits = { ...BEAR.PERCH, nod, tip: 0.34 * Math.sin(Math.PI * clamp((since - to - 0.3) / 0.45)) }; // prettier-ignore
          const holds = { ...bearClimb(up / size / BEAR_STRIDE.climb, 1), yaw: 0.5 * Math.sin(since * 2) * (1 - go), nod: 0, tip: 0 }; // prettier-ignore
          drawBear(ink, upright.room, {
            ...on.at(mix(0, FORK.right, round), mix(0.62, 0.3, round)),
            size: size * on.scale,
            up: mix(up, FORK.up - 0.12, round) / size,
            turn: on.turn(mix(-UP + 0.25, UP, round)),
            brain: YOUNG,
            pose: bearToward(holds, sits, round),
          });
        };
        grove(
          upright,
          on,
          t,
          {
            left: { yaw: 0.35 * (1 - top), nod },
            mother: { yaw: -0.3 * (1 - top), nod: nod - 0.4 * (1 - top) },
            fork: { gone: true },
          },
          { before: climbs },
        );
      }, // prettier-ignore
    },

    // The clock on the lawn, and the children sit down to wait.
    6: {
      stage: ({ since }) => stage({ x: 172, y: 488, scale: 120 * (1 + 0.015 * since), pitch: 74, bearing: 2 - 1.4 * since, town: 0 }), // prettier-ignore
      captions: 0.25,
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const on = stageAt(frame, [0, 0], 0, 1);
        const late = after('late', 6);
        // It runs round and round, and stops when she says it.
        const run = clamp(since / late);
        const minutes = TIMES.late - 125 * (1 - run) ** 1.2;
        const stops = 5 * Math.exp(-(since - late) * 9) * Math.sin((since - late) * 34) * (since > late ? 1 : 0); // prettier-ignore
        dawn(g, 0.8);
        main.clear();
        gleam(ink, on.p(0, -0.6, 0.9), 760, LAMP, 0.2);
        drawGrass(ink, on, t, { from: -2, to: 2, near: 1.2, far: -1.6, count: 170 });
        const r = 0.58 * on.wide;
        ink.fillStyle = 'rgb(0 0 0 / 0.45)';
        const [sx, sy] = on.p(-0.36, -0.7, 0);
        ink.beginPath();
        ink.ellipse(sx, sy, r * 0.95, r * 0.13, 0, 0, 7);
        ink.fill();
        const kick = 0.05 * Math.exp(-Math.max(0, since - late) * 6) * Math.sin((since - late) * 26) * (since > late ? 1 : 0); // prettier-ignore
        drawLawnClock(ink, [sx, sy], r, { minutes: minutes + stops, tips: kick, post: 1.2 });
        main.shine(g, 0.3);
        // Why they wait: one of the three, on a branch beside it, and it watches the hands.
        const bough = stageAt(frame, [0, 0], 0, 1, 0.25);
        main.clear();
        drawClump(ink, bough, { at: [5.7, 8.3], r: 1.5 }, 31, t, 1);
        drawClump(ink, bough, { at: [5.9, 5.3], r: 1.1 }, 33, t, 1);
        drawBough(ink, bough, { line: [[6.6, 5.9], [5.2, 6.2], [3.8, 6.3], [2.7, 6.6]], thick: [0.5, 0.16] }, 1, 'rgb(150 88 50 / 0.5)'); // prettier-ignore
        const cub = 1.5;
        const up = pose(since, late + 0.15, 0.25);
        drawBear(ink, frame.room, {
          ...bough.at(3.75, 0.3),
          size: cub * bough.scale,
          up: 6.4 / cub,
          turn: bough.turn(UP),
          brain: YOUNG,
          pose: alive({ ...BEAR.PERCH, yaw: -0.5 * (1 - up), nod: 0, tip: 0.25 * up }, t, 2),
          eyes: blink(since, [0.9, late + 0.7]),
          ears: [0, 0.8 * during(since, 0.35, 0.5, 0.07, 0.14)],
        });
        main.shine(g);
        main.clear();
        drawPlate(ink, [sx, sy - r * 1.75], '10:00', spring((since - late - 0.12) / 0.28, 1.6), 78);
        main.shine(g, 0.35);
        // One after another, down on the backpack.
        const starts = late + 0.04;
        const next = Math.min(0.15, (cutOf(7) - cutOf(6) - 0.1 - 0.28 - starts) / 4);
        const tall = 0.96;
        LINE.forEach((seed, i) => {
          const x = (i - 2) * 0.47;
          const y = 0.55 + (i % 2) * 0.1;
          const mine = starts + i * next;
          const yawns = i === 1 ? pose(since, 0.4, 0.2, 0.5) : 0;
          const down = glide((since - mine) / 0.28);
          const lands = clamp((since - mine) / 0.2);
          const { bag = 'coral', ...bare } = child(seed);
          const foot = on.at(x, mix(y - 0.17, y - 0.03, lands));
          drawBox(
            g,
            frame.room,
            {
              ...foot,
              up: mix(0.33, 0, lands * lands) * on.scale,
              size: [0.24 * on.scale, 0.34 * on.scale, 0.15 * on.scale],
              turn: on.turn(UP),
              wear: bag,
            },
            tall * on.scale,
          );

          people(frame, on, [
            {
              at: [x, y],
              who: {
                ...bare,
                tall,
                turn: UP,
                sit: down,
                floor: true,
                hop: 0.1 * down,
                // One yawns, one lets its head hang.
                mood: yawns > 0.5 ? 'oh' : 'flat',
                tilt: i === 3 ? 0.3 * pose(since, 0.95, 0.25, 0.5) : 0,
                look: (i - 2) * -0.12 + 0.1 * Math.sin(t * 1.4 + i),
                nod:
                  mix(-0.12, 0.12, down) -
                  0.22 * yawns +
                  0.12 * pose(since, mine + 0.1, 0.12, 0.05),
                blink: Math.max(blinks(seed, t), yawns),
              },
            },
          ]);
        });
      },
    },

    // Nothing. A leaf comes down on the mother's head, and stays there.
    7: {
      stage: ({ since }) => stage({ on: [0.25, 0], x: 180, y: 636, scale: 40 * (1 + 0.035 * since), pitch: 84, bearing: -2 + 1.6 * since }), // prettier-ignore
      captions: 0.25,
      draw: (frame, { t, since }) => {
        const on = stageAt(frame, [0, 0], 0, 1);
        dawn(frame.g, 0.8);
        const ends = done(7);
        const minds: Partial<Record<Name, Mind>> = {
          left: { nod: -0.16, calm: true, eyes: 1 },
          fork: { nod: -0.2, calm: true, eyes: 1 },
          mother: {
            nod: -0.16,
            calm: true,
            ears: [0, during(since, ends + 0.36, ends + 0.48, 0.07, 0.14)],
            eyes: blink(since, [ends + 0.22]),
          },
        };
        const seen = grove(frame, on, t, minds);
        const { mother } = seen;
        if (mother === undefined) return;
        const crown = onBearHead(frame.room, mother, [-0.02, 0, 0.235]);
        const f = clamp((since - 0.15) / (ends - 0.1));
        const sway = Math.sin(f * Math.PI * 3.5) * (1 - f) ** 0.5;
        front.clear();
        drawLeaf(
          front.ink,
          [crown[0] + 150 * sway * (1 - f * 0.4), mix(600, crown[1], f ** 1.15)],
          92,
          0.12 + 0.9 * sway,
          mix(0.75 + 0.25 * Math.cos(f * 14), 0.8, smooth((f - 0.85) / 0.15)),
        );
        front.shine(frame.g, 0.7);
      },
    },

    // The whole day: the clock goes over, the school turns blue, and up go the arms.
    8: {
      seat: ({ since }) => ({ on: at(26, -42), x: 180, y: 424, zoom: 16.78 + 0.03 * since, pitch: 57, bearing: 200 - 2.2 * since }), // prettier-ignore
      captions: 0.25,
      windows: morning,
      closed: ({ since }) => smooth((since - after('canceled', 8) + 0.05) / 0.22),
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const yard = stageAt(frame, hub, 180 * deg, meter);
        dawn(g, 0.8);
        const day = after('whole', 8);
        const off = after('canceled', 8);
        drawFlag(frame, at(-34, -34), { tall: 23, t });
        const nod = 0.3;
        grove(frame, treeOn(frame, TREE, 9.4), t, {
          left: { yaw: 0.2, nod: nod - 0.4 * pose(since, off + 0.25, 0.2) },
          fork: { nod: nod - 0.4 * pose(since, off + 0.32, 0.2) },
          mother: { yaw: -0.2, nod: nod - 0.4 * pose(since, off + 0.18, 0.2) },
        });
        // It leans, it goes, it lies there.
        const falls = clamp((since - day - 0.1) / 0.5) ** 2;
        const after_ = Math.max(0, since - day - 0.6);
        const hop = 0.12 * Math.exp(-after_ * 7) * Math.sin(after_ * 16);
        main.clear();
        const [cx, cy] = yard.p(-34, 41);
        drawLawnClock(ink, [cx, cy], 11.5 * yard.wide, { post: 1, minutes: TIMES.late, tips: (Math.PI / 2 - 0.25) * falls - hop, flat: falls * 0.9 }); // prettier-ignore
        main.shine(g, 0.35);
        main.clear();
        const [rx, ry] = yard.p(0, 8, 14);
        drawClosed(ink, [rx + 118, ry - 22], spring((since - off - 0.06) / 0.26, 1.6));
        main.shine(g, 0.25);
        const tall = 32;
        people(
          frame,
          yard,
          LINE.map((seed, i) => {
            // Round to us, up with the arms, and off the ground, one right after another.
            const mine = off + 0.06 + ((i * 2) % 5) * 0.045;
            const up = smooth((since - mine) / 0.13);
            const round = smooth((since - mine + 0.06) / 0.2);
            return {
              at: [-82 + i * 20.5, -STREET + 24 + (i % 2) * 4],
              who: {
                ...child(seed),
                bag: child(seed).bag ?? 'coral',
                tall,
                turn: -UP + 0.5 - 0.25 * i + (Math.PI - 0.5 + 0.25 * i) * round,
                mood: round > 0.4 ? 'smile' : 'flat',
                cheer: up,
                nod: -0.15 * (1 - round),
                hop: since > mine ? 0.34 * Math.abs(Math.sin((since - mine) * 6.4)) : 0,
                walk: 0.2 * (1 - up),
                step: t * 2.4 + i,
              },
            };
          }),
        );
      },
    },

    // The sun goes down. So do they, and away down the street, one round back behind the other.
    9: {
      seat: ({ since }) => ({ on: at(54, -26), x: 85 - 8 * since, y: 408, zoom: 17.15 + 0.02 * since, pitch: 60, bearing: 180 + 1.5 * since }), // prettier-ignore
      captions: 0.25,
      school: () => 0.12,
      draw: (frame, { t, since }) => {
        const { room, g } = frame;
        evening(g, 1.5 * since);
        const G = 8.1;
        const on = treeOn(frame, TREE, G);
        const plain = stageAt(frame, hub, 0, meter);
        main.clear();
        drawTree(ink, on, t, { light: 0.8 });
        // Down the trunk, and west over the grass before the school, with room between them.
        const path: readonly V3[] = [[54, -33, 0], [45, -42, 0], [31, -47, 0], ...[14, -4, -22, -40, -58, -76].map((x): V3 => [x, -48, 0])]; // prettier-ignore
        const all = [
          { size: 1.45, brain: YOUNG, off: -1.24, drop: 3.6 },
          { size: 1.5, brain: YOUNG, off: 0.46, drop: 3.6 },
          { size: 2.3, brain: 1, off: 2.28, drop: 2.5 },
        ] as const;
        const walkers = all.map(({ size, brain, off, drop }, i) => {
          const age = since - off;
          const own = size * G;
          // Down the trunk with its back to us; on the ground it turns round, and goes.
          const up = 0.2 + drop * Math.max(0, -age);
          const holds = { ...bearClimb(up / size / BEAR_STRIDE.climb), yaw: 0.5, nod: -0.3 };
          const far = Math.max(0, age) * 20.5;
          const { x, y, way } = walkOn(path, far);
          const goes = smooth(age / 0.42);
          const [climbing, walking] = [on.at(i === 2 ? 0.1 : 0, 0.7), plain.at(x, y)];
          const from = on.turn(-UP + 0.3);
          const turned = (plain.turn(way) - from) % (Math.PI * 2);
          // Their heads a little our way, so each has its face; last the mother looks at us.
          const looks = -0.98 - (i === 2 ? 0.4 * smooth((since - done(9) + 0.12) / 0.3) : 0);
          const one: Bear = {
            x: mix(climbing.x, walking.x, goes),
            y: mix(climbing.y, walking.y, goes),
            size: own * plain.scale,
            brain,
            up: (mix(up, 0, goes) * on.scale) / (own * plain.scale),
            turn: from + (turned < 0 ? turned + Math.PI * 2 : turned) * goes,
            pose: bearToward(
              holds,
              { ...bearWalk(far / own / BEAR_STRIDE.walk), yaw: looks },
              goes,
            ),
          };
          return { deep: age < 0 ? on.deep(0, 0.7) : plain.deep(x, y), one };
        });
        drawLeaves(ink, on, t, { light: 0.8 });
        main.shine(g);
        // The clock still lies in the grass where it fell; they go past before it.
        main.clear();
        const [cx, cy] = plain.p(-6, -33);
        drawLawnClock(ink, [cx, cy], 10.5 * plain.wide, { minutes: TIMES.night, post: 0.3, tips: -0.3, flat: 0.6 }); // prettier-ignore
        drawPlate(ink, [cx + 21 * plain.wide, cy - 25 * plain.wide], '8:30', 1, 62);
        main.shine(g, 0.15);
        main.clear();
        for (const { one } of [...walkers].sort((a, b) => b.deep - a.deep))
          drawBear(ink, room, one);
        main.shine(g);
      },
    },

    // The same room. Nobody.
    10: {
      stage: ({ since }) => roomStage(since + 0.4),
      captions: 0.25,
      // "Detention" stands on the board, large, and lights up as she says it.
      written: ({ t }) => t < said('detention', 10) - 1e-6,
      draw: (frame, { t, since }) => {
        const on = stageAt(frame, [0, 0], 0, 1);
        const lit = smooth((since - after('detention', 10)) / 0.12);
        detention(frame, on, t, 0.07 * Math.cos(since * 3.6) * Math.exp(-since * 0.22), lit);
        const last = clamp((since - 0.1) / 0.3) ** 2;
        main.clear();
        drawPrints(ink, on, [0.3, 0.98], 6);
        drawSmallChair(ink, on, ROOM.chair, 1, last, 'all');
        // A leaf of theirs comes in and lies down on the seat.
        const f = clamp((since - 0.2) / (done(10) + 0.12));
        const [sx, sy] = on.p(ROOM.chair[0], ROOM.chair[1], 0.14);
        const sway = Math.sin(f * Math.PI * 4) * (1 - f) ** 0.6;
        drawLeaf(ink, [mix(-90, sx, f) + 70 * sway, mix(860, sy, f ** 1.3)], 104, -0.2 + 0.8 * sway, mix(0.8 + 0.2 * Math.cos(f * 15), 0.75, smooth((f - 0.85) / 0.15))); // prettier-ignore
        main.shine(frame.g);
      },
    },

    // Our name, and a small bear on its last letter.
    11: {
      seat: ({ since, left }) => {
        const falls = clamp((0.46 - left) / 0.46) ** 2;
        const slow = 0.03 * since;
        const zoom = COUNTRY.zoom + slow;
        const size = 512 * 2 ** zoom;
        const [cx, cy] = mercator(COUNTRY);
        const { on, x, y } = opening(0);
        const top = COUNTRY.y + NORTH * (2 ** slow - 1);
        return {
          on,
          x: mix(COUNTRY.x + (on[0] - cx) * size, x, smooth(falls)),
          y: mix(top + (on[1] - cy) * size, y, smooth(falls)),
          zoom: zoom + 3 * falls,
          pitch: 0,
          bearing: 0,
        };
      },
      // The name stands there large and blue: it is not written twice.
      written: ({ t }) => t >= said("can't", 11) - 1e-6,
      draw: ({ g, room, ground }, { left }) => {
        const falls = clamp((0.46 - left) / 0.46);
        if (falls <= 0) return;
        const [x, y] = room.cast(...ground(heart), 0);
        gleam(g, [x, y], 60 + 460 * falls * falls, LAMP, 0.95 * smooth(falls / 0.5));
        gleam(g, [x, y], 14 + 34 * falls * falls, [255, 250, 236], smooth(falls / 0.5));
      },
      over: ({ g }, { since, left, shot, t, aside }) => {
        // It makes room for the picture all the videos share, and is back for its climb.
        const here = Math.max(1 - aside, smooth((AGAIN - left) / 0.12));
        if (here <= 0) return;
        const slide = slideAt(since, left, shot.to - shot.from);
        const SIZE = 98;
        const again = left < AGAIN;
        // It never lets go of the letter: down there it hangs on its foot, and its feet look for the ground.
        const [top, foot] = [name.top * 3 + 142, name.line * 3 + 48];
        const hangs = again ? 0 : smooth((slide - 0.55) / 0.45);
        const still = bearClimb(again ? left * 4.4 : 0, again ? 1 : 0);
        const climbs: BearPose = {
          ...still,
          paws: still.paws.map(([x, y, z], i): V3 => [
            x - (i > 1 ? 0.12 * hangs : 0),
            y,
            z + (i > 1 ? (0.16 * Math.sin(t * 7 + i * Math.PI) - 0.1) * hangs : 0.16 * hangs),
          ]),
        };
        main.clear();
        drawBear(ink, flatRoom(0.2), {
          x: name.right * 3 + 26,
          y: 0,
          up: -mix(top, foot, slide) / SIZE,
          size: SIZE,
          turn: Math.PI - 0.3,
          brain: YOUNG,
          pose: alive({ ...climbs, yaw: 0.9, nod: 0.05 }, t, 3),
          eyes: blink(since, [1.6, 2.9]),
        });
        main.shine(g, 1, here);
      },
    },
  };
};
