/**
 * "In this town, a mountain lion takes English": the young mountain lion that walked into an English
 * classroom. It sits in the front row, has no pencil and eats its homework; then the real one, late for
 * the final, taken for a prank, found under the teacher's desk, and what became of it. Its words are
 * the story's `inThisTown` block.
 *
 * Nothing is blue before the shot in which everyone is sent home.
 */
import { mercator } from '../camera.ts';
import { between, mix, rgb } from './blob.ts';
import type { Pen, V2, V3 } from './blob.ts';
import { WEAR, blinks, drawBlock, drawBox, pose, someone, strideOf } from './block.ts';
import type { Block } from './block.ts';
import { alive, blink, during, walkOn } from './bobcat.ts';
import type { Pose } from './cat.ts';
import { LION, LION_STRIDE, drawLion, mouthOf, prowling } from './cougar.ts';
import type { Lion } from './cougar.ts';
import {
  CLOCK,
  drawChalk,
  drawGate,
  drawPaper,
  drawRoom,
  drawTeacherDesk,
  gateIn,
  lying,
} from './lion-class.ts';
import { H, flatRoom, LAMP, W, arrive, draft, gleam, glide, sheet, stageAt } from './light.ts';
import type { Stage as Place } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Point, Seat } from './play.ts';
import { drawApple, drawDesert, drawLamp, drawPrank, drawRock, drawTag } from './lion-tales.ts';
import { sightOf } from './town-ground.ts';
import { COUNTRY, NORTH } from './town-play.ts';
import type { Stage, TownPlay, TownSet } from './town-play.ts';
import { pane, drawBoard, drawClock, drawDesk, drawPencil, tube, wall } from './town-school.ts';

const UP = Math.PI / 2;
const deg = Math.PI / 180;
const CHILD = 1.2;

type Who = Omit<Block, 'x' | 'y' | 'size'> & { readonly tall?: number };
interface Seen {
  readonly at: Point;
  readonly who: Who;
}

/** The skins of the people of block.ts, for a hand that is drawn alone. */
const HANDS = [[255, 196, 144], [172, 104, 66], [230, 160, 108], [120, 74, 52]] as const; // prettier-ignore
/** The one who sits beside it, in every shot of the class. */
const PAL = { age: 'child', kind: 0, shirt: 'sage', pants: 'rust', hair: 'short' } as const;
const child = (seed: number): ReturnType<typeof someone> => someone(seed, 'child');

/** Sat at a desk: its paws up on the top, `desk` high in its own size, its tail up beside it. */
export function seated(
  desk: number,
  { sway = 0, lift = 0, reach = 0.62 }: { sway?: number; lift?: number; reach?: number } = {},
): Pose {
  const { SIT } = LION;
  return {
    ...SIT,
    paws: [[reach, 0.15, desk], [reach, -0.15, desk], ...SIT.paws.slice(2)],
    splay: 0.12,
    tail: [
      [-0.66, 0.24, 0.12],
      [-0.66, 0.56, mix(0.16, 0.3, lift)],
      [-0.6, 0.84 + 0.05 * sway, mix(0.36, 0.7, lift)],
      [-0.56, 0.96 + 0.13 * sway - 0.1 * lift, mix(0.66, 1.12, lift)],
      [-0.56, 0.98 + 0.27 * sway - 0.16 * lift, mix(0.94, 1.52, lift)],
    ],
  };
}

export const lion = ({ hub, axis, meter, clock }: TownSet): TownPlay => {
  const { said } = clock;
  const [main, over] = [sheet(), sheet()];
  const { ink } = main;
  const cutOf = (line: number): number =>
    clock.shots.find(({ lines }) => lines[0] === line)?.from ?? 0;
  /** When she says a word, and when she is done with a line, in seconds after the cut of its shot. */
  const after = (word: string, line: number): number => said(word, line) - cutOf(line);
  const done = (line: number): number => (clock.lines[line]?.to ?? 0) - cutOf(line);
  const stage = (more: Partial<Stage>): Stage => ({
    on: [0, 0], x: 180, y: 500, scale: 110, pitch: 78, bearing: 0, town: 0, ...more,
  }); // prettier-ignore
  const place = (frame: Frame, way = 0): Place => stageAt(frame, [0, 0], way * deg, 1);
  /** What is drawn in one go, with the light it throws. */
  const layer = ({ g }: Frame, light: number, draw: () => void): void => {
    main.clear();
    draw();
    main.shine(g, light);
  };
  const people = ({ g, room }: Frame, on: Place, all: readonly Seen[]): void => {
    [...all]
      .sort((a, b) => on.deep(...b.at) - on.deep(...a.at))
      .forEach(({ at, who: { tall = CHILD, ...who } }) => {
        drawBlock(g, room, {
          ...who,
          ...on.at(...at),
          turn: on.turn(who.turn),
          size: tall * on.scale,
        });
      });
  };
  /** The lion at a place of a stage, `size` meters at its shoulder. */
  const beast = (
    on: Place,
    [x, y]: Point,
    size: number,
    one: Omit<Lion, 'x' | 'y' | 'size'>,
  ): Lion => ({ ...one, ...on.at(x, y), size: size * on.scale, turn: on.turn(one.turn) });
  /** The lion behind its desk: the desk before it, what lies there, and its paws on top of that. */
  const atDesk = (
    frame: Frame,
    on: Place,
    one: Lion,
    desk: Parameters<typeof drawDesk>[2],
    things: () => void,
    { light = 0.9, from = Infinity }: { light?: number; from?: number } = {},
  ): void => {
    const { x, y, long, deep, up } = desk;
    layer(frame, light, () => {
      drawLion(ink, frame.room, one);
      drawDesk(ink, on, desk);
      things();
      ink.save();
      ink.beginPath();
      // The top, and as much over its far edge as a paw is high.
      const [a, b, c, d] = [Math.min(x - long / 2, from), x + long / 2, y - deep / 2, y + deep / 2];
      for (const [r, s, h] of [
        [a, c, up + 0.12],
        [b, c, up + 0.12],
        [b, d + 0.1, up],
        [a, d + 0.1, up],
      ] as const)
        ink.lineTo(...on.p(r, s, h));
      ink.clip();
      drawLion(ink, frame.room, { ...one, arms: true });
      ink.restore();
    });
  };
  /** Draws on a sheet of its own, and lays that down as thin as `much`. */
  const faded = (much: number, draw: (pen: Pen) => void): void => {
    over.clear();
    draw(over.ink);
    ink.save();
    ink.globalAlpha = much;
    ink.drawImage(over.ink.canvas, 0, 0);
    ink.restore();
  };
  const near = (since: number, by = 1): number => 1 + 0.018 * by * since;

  // ---- 0: the classroom on the town, its roof off.
  const ROOM = { left: -2.1, right: 2.1, back: -1.6, front: 1.62, high: 1.62 };
  const GROWN = 172;
  const DOOR = { x: -2.0, y: ROOM.back, wide: 0.66, high: 1.34 };
  const openWay = axis - 24;
  const opening = ({ since }: { since: number }): Seat => ({
    on: hub,
    x: 178,
    y: 432,
    zoom: 14.88 + 0.02 * since,
    pitch: 57,
    bearing: openWay + 1.6 * since,
  });
  const openStage = (sight: Pick<Frame, 'room' | 'ground' | 'scale' | 'bearing'>): Place =>
    stageAt(sight as Frame, hub, (openWay + 9) * deg, meter, GROWN);

  /** Seconds of the fall back into the first picture. */
  const FALL = 0.5;
  /** Where the classroom's door stands in the video's first frame: its corners from the lower left on. */
  const doorAt = (): readonly [V2, V2, V2, V2] => {
    const seat = opening({ since: 0 });
    const size = 512 * 2 ** seat.zoom;
    const sight = sightOf({ ...seat, size, scale: meter * size });
    const on = openStage(sight);
    const at = gateIn(on, DOOR);
    return [at(0, 0, 0), at(1, 0, 0), at(1, 1, 0), at(0, 1, 0)];
  };
  return {
    0: {
      seat: opening,
      captions: 0.342,
      sign: { x: 180, y: 154 },
      draw: (frame, { t }) => {
        const on = openStage(frame);
        layer(frame, 0.6, () => {
          drawRoom(ink, on, ROOM);
          drawGate(ink, gateIn(on, DOOR), { open: 0, fat: 3 });
          drawChalk(ink, on, { x: -0.1, y: ROOM.back, up: 0.72, long: 2.1, high: 0.74, text: 'English', from: 0.035, to: 0.42 }); // prettier-ignore
          drawClock(ink, on, [1.27, ROOM.back, 1.2], CLOCK);
        });
        const looks = after('a mountain', 0);
        const reads = during(t, 0.55, after('English', 0) - 0.1, 0.3, 0.3);
        const LX = 0.5;
        const row = (y: number, seats: readonly (readonly [x: number, seed: number])[]): void => {
          people(
            frame,
            on,
            seats.map(([x, seed], i) => ({
              at: [x, y] as const,
              who: {
                ...(seed === 0 ? PAL : child(seed)),
                sit: 1,
                turn: UP,
                // Its left is our right.
                look: Math.max(-1, Math.min(1, (LX - x) / 1.2)) * 1.05 * pose(t, looks + 0.12 * i + 0.1 * (0.75 - y), 0.24), // prettier-ignore
                nod: 0.18 * (1 - pose(t, looks + 0.12 * i, 0.24)),
                blink: blinks(seed, t),
              },
            })),
          );
          layer(frame, 0.5, () => {
            for (const [x] of seats) {
              drawDesk(ink, on, { x, y: y + 0.42, long: 0.62, deep: 0.36, up: 0.46 });
              drawPaper(ink, lying(on, { x, y: y + 0.44, up: 0.47, wide: 0.26, high: 0.28 }), { fat: 2 }); // prettier-ignore
            }
          });
        };
        row(-1.0, [[-0.95, 14], [1.42, 15]]); // prettier-ignore
        row(-0.1, [[-1.42, 18]]);
        const SIZE = 1.62;
        const up = 0.52;
        const flick = pose(t, done(0) - 0.05, 0.16);
        const one = beast(on, [LX, 0.2], SIZE, {
          turn: UP - 0.06,
          pose: alive(
            {
              ...seated((up + 0.02) / SIZE, {
                sway: Math.sin(t * 3.1 + 0.6),
                lift: 0.05 + 0.36 * flick,
              }),
              yaw: 0.08 * Math.sin(t * 1.3) + 0.12 * reads,
              nod: 0.14 - 0.42 * reads,
              tip: 0.1 * flick,
            },
            t,
          ),
          ears: 0.6 * during(t, looks + 0.15, looks + 0.3, 0.08, 0.16),
          eyes: blink(t, [after('takes', 0) + 0.05]),
        });
        atDesk(frame, on, one, { x: LX, y: 1.2, long: 1.25, deep: 0.5, up }, () => {
          drawPaper(ink, lying(on, { x: LX, y: 1.27, up: up + 0.01, wide: 0.42, high: 0.34 }), { fat: 2.5 }); // prettier-ignore
        });
        row(0.75, [[-1.35, 0], [1.66, 7]]); // prettier-ignore
      },
    },
    // The class from the front: every hand is up but two paws.
    1: {
      stage: ({ since }) => stage({ y: 478, scale: 92 * near(since), pitch: 77, bearing: 2 - 1.6 * since }), // prettier-ignore
      captions: 0.325,
      draw: (frame, { since }) => {
        const on = place(frame);
        const back = -2.3;
        layer(frame, 0.7, () => {
          wall(ink, on, back, on.p(0, back, 1.2), 0.4);
          for (const x of [-1.2, 1.2]) tube(ink, on, [x, -1, 3.05], 0.9);
        });
        const hand = after('its hand', 1);
        const ups: readonly (readonly [x: number, y: number, seed: number, at: number])[] = [
          [1.0, -0.55, 15, 0.12],
          [-1.0, -0.6, 14, 0.42],
          [1.62, -1.35, 12, 0.7],
          [-1.66, -1.4, 18, 0.86],
          [1.36, 0.55, 7, 1.06],
          [-1.3, 0.5, 0, 1.3],
        ];
        const TALL = 1.4;
        const crowd = (from: number, to: number): void => {
          const some = ups.filter(([, y]) => y >= from && y < to);
          people(
            frame,
            on,
            some.map(([x, y, seed, at]) => {
              const up = pose(since, at, 0.2);
              return {
                at: [x, y] as const,
                who: {
                  ...(seed === 0 ? PAL : child(seed)),
                  tall: TALL,
                  sit: 1,
                  turn: UP,
                  point: up,
                  // It is straight up, and waves a little: ask me.
                  aim: 1.42 + 0.1 * Math.sin(since * 9 + seed) * up,
                  side: 0.1,
                  hop: 0.03 * up,
                  mood: up > 0.5 ? ('smile' as const) : ('flat' as const),
                  look: Math.max(-1, Math.min(1, -x)) * 0.7 * pose(since, hand + 0.1, 0.25),
                  blink: blinks(seed, since),
                },
              };
            }),
          );
          // A raised arm is as long as the wish to be asked.
          for (const [x, y, seed, at] of some) {
            const up = pose(since, at, 0.2);
            if (up < 0.5) continue;
            const { shirt } = seed === 0 ? PAL : child(seed);
            const long = mix(0.36, 1.0, smooth((up - 0.5) / 0.5)) + 0.035 * Math.sin(since * 11 + seed); // prettier-ignore
            const spot = on.at(x - 0.36, y);
            for (const [from, high, wear, bright] of [
              [0.72, long - 0.18, WEAR[shirt], false],
              [0.72 + long - 0.18, 0.19, HANDS[seed % HANDS.length] ?? HANDS[0], true],
            ] as const)
              drawBox(
                frame.g,
                frame.room,
                {
                  ...spot,
                  up: from * on.scale,
                  size: [0.17 * on.scale, 0.17 * on.scale, high * on.scale],
                  turn: on.turn(UP),
                  wear,
                  bright,
                },
                TALL * on.scale,
              );
          }
          layer(frame, 0.6, () => {
            for (const [x, y] of some)
              drawDesk(ink, on, { x, y: y + 0.44, long: 0.72, deep: 0.4, up: 0.46 });
          });
        };
        crowd(-9, -1);
        crowd(-1, 0);
        const SIZE = 1.55;
        const up = 0.52;
        const looks =
          0.62 * pose(since, 0.2, 0.2, 0.18) -
          0.62 * pose(since, 0.58, 0.2, 0.16) +
          0.5 * pose(since, 1.0, 0.16, 0.1);
        // Now it looks at us, and only its tail goes up.
        const tail = pose(since, done(1) - 0.12, 0.2);
        const one = beast(on, [0, 0.35], SIZE, {
          turn: UP,
          pose: alive(
            {
              ...seated((up + 0.02) / SIZE, { sway: Math.sin(since * 3.4), lift: 0.1 + 0.75 * tail }),
              yaw: looks,
              nod: -0.04 + 0.1 * Math.abs(looks),
              tip: 0.09 * pose(since, hand + 0.16, 0.2),
            },
            since,
          ),
          ears: 0.35 * during(since, 0.2, 0.9, 0.1, 0.3),
          eyes: blink(since, [hand + 0.05, done(1) + 0.02]),
        }); // prettier-ignore
        atDesk(frame, on, one, { x: 0, y: 1.32, long: 1.3, deep: 0.52, up }, () => {
          drawPaper(ink, lying(on, { x: 0, y: 1.4, up: up + 0.01, wide: 0.42, high: 0.3 }), { fat: 3 }); // prettier-ignore
        });
        crowd(0, 9);
      },
    },

    // Two desks from above: a pencil on one, a paw on the other.
    2: {
      stage: ({ since }) => stage({ y: 468, scale: 127 * near(since), pitch: 46, bearing: -3 + 1.6 * since }), // prettier-ignore
      captions: 0.27,
      draw: (frame, { since }) => {
        const on = place(frame);
        const up = 0.5;
        const [pal, own] = [
          { x: -0.66, y: 0.36, long: 0.98, deep: 0.74, up },
          { x: 0.5, y: 0.36, long: 1.1, deep: 0.74, up },
        ];
        const goes = done(2) + 0.02;
        const reach = glide((since - goes + 0.22) / 0.24);
        const pushes = glide((since - goes - 0.02) / 0.16);
        const falls = Math.max(0, since - goes - 0.13);
        const sees = after('no pencil', 2);
        const eyesOn = pose(since, sees - 0.05, 0.18, Math.max(0, goes - sees - 0.32));
        const startled = smooth((falls - 0.05) / 0.12);
        people(frame, on, [
          {
            at: [pal.x, -0.14],
            who: {
              ...PAL,
              sit: 1,
              turn: UP,
              carry: 0.75,
              look: 0.45 * startled,
              nod: mix(0.1, 0.3, startled) + 0.04 * Math.sin(since * 5) * (1 - startled),
              mood: startled > 0.5 ? 'oh' : 'flat',
              blink: blinks(5, since),
            },
          },
        ]);
        const SIZE = 1.32;
        const at: Point = [0.52, -0.62];
        const base = seated((up + 0.02) / SIZE, { sway: Math.sin(since * 3.2), lift: 0.3, reach: 0.6 }); // prettier-ignore
        const pencil: V3 = [-0.41, mix(0.5, pal.y + pal.deep / 2 + 0.02, pushes) + 0.5 * falls, up + 0.03 - Math.min(up, 4.6 * falls * falls)]; // prettier-ignore
        /** The paw that goes out: where the pencil's far side is, in its own space. */
        const paw: V3 = [
          (mix(0.36, pal.y + pal.deep / 2 - 0.1, pushes) - at[1]) / SIZE,
          (-0.3 - at[0]) / SIZE,
          (up + 0.02 + 0.16 * Math.sin(Math.PI * reach) * (1 - pushes)) / SIZE,
        ];
        const tap = 0.05 * Math.max(0, Math.sin(since * 9)) * (1 - reach);
        const spine = base.spine.map(([x, y, z], i): V3 => [x + 0.05 * Math.min(i, 5) * 0.4, y - 0.035 * i * 0.5 * reach, z - 0.012 * i]); // prettier-ignore
        const one = beast(on, at, SIZE, {
          turn: UP,
          pose: {
            ...alive(base, since),
            spine,
            head: [0.5, -0.1 * reach, 1.16],
            paws: base.paws.map((v, i) =>
              i === 1 ? between([v[0], v[1], v[2] + tap], paw, reach) : v,
            ),
            // At its own paper, at the pencil next door, and then at us.
            yaw: -0.62 * eyesOn,
            nod: mix(-0.24, 0.16, smooth((since - goes + 0.3) / 0.2)),
            tip: 0.1 * reach,
          },
          eyes: blink(since, [0.3, goes + 0.42]),
          ears: 0.3 * startled,
        });
        atDesk(
          frame,
          on,
          one,
          own,
          () => {
            drawDesk(ink, on, pal);
            drawPaper(ink, lying(on, { x: pal.x - 0.14, y: 0.36, up: up + 0.01, wide: 0.4, high: 0.5, turn: 0.05 }), { title: 'FINAL', fat: 3 }); // prettier-ignore
            drawPaper(ink, lying(on, { x: own.x + 0.02, y: 0.4, up: up + 0.01, wide: 0.42, high: 0.5, turn: -0.04 }), { title: 'FINAL', fat: 3 }); // prettier-ignore
            if (falls < 0.33)
              drawPencil(ink, on, {
                at: pencil,
                long: 0.42,
                way: 0.12 - 1.4 * falls,
                tips: 2.4 * falls,
              });
          },
          { from: pal.x - pal.long / 2 },
        );
      },
    },

    // Close: it chews, and the paper gets less.
    3: {
      stage: ({ since }) => stage({ y: 560, scale: 172 * near(since, 0.7), pitch: 72, bearing: 3 - 1.4 * since }), // prettier-ignore
      captions: 0.27,
      draw: (frame, { since }) => {
        const on = place(frame);
        const back = -2;
        layer(frame, 0.6, () => {
          wall(ink, on, back, on.p(0.2, back, 1.2), 0.42);
          drawBoard(ink, on, { x: -0.1, y: back, up: 1.12, long: 1.7, high: 0.56, written: 1 });
        });
        const up = 0.5;
        const saves = done(3) + 0.04;
        const away = glide((since - saves) / 0.34);
        const wary = pose(since, saves - 0.3, 0.2);
        const PX = -0.6;
        people(frame, on, [
          {
            at: [PX - 0.05 * away, -0.42],
            who: {
              ...PAL,
              tall: 1.32,
              sit: 1,
              turn: UP,
              carry: 0.9,
              look: 0.75 * wary - 0.2 * away,
              nod: 0.12 * (1 - wary) + 0.1 * away,
              tilt: -0.07 * away,
              mood: away > 0.3 ? 'oh' : 'flat',
              blink: blinks(1, since),
            },
          },
        ]);
        const SIZE = 1.5;
        // Slowly, as one who has all day: open, shut, and a little to the side.
        const chew = since * 1.75;
        const open = 0.32 * (0.5 - 0.5 * Math.cos(chew * Math.PI * 2));
        const left = mix(1, 0.34, smooth((since - 0.2) / 1.9));
        const sinks = -0.42 / SIZE;
        const base = seated((up + 0.02) / SIZE - sinks, { sway: Math.sin(since * 2.4), lift: 0.5 });
        const one = beast(on, [0.32, -0.8], SIZE, {
          turn: UP,
          up: sinks,
          jaw: open,
          pose: alive(
            {
              ...base,
              yaw: -0.05 + 0.03 * Math.sin(chew * Math.PI * 2) - 0.42 * pose(since, saves + 0.06, 0.2, 0.16),
              nod: 0.02 + 0.025 * Math.cos(chew * Math.PI * 2),
              tip: 0.05 * Math.sin(chew * Math.PI),
            },
            since,
          ),
          eyes: mix(0.72, 1, pose(since, saves, 0.15)) * blink(since, [1.0]),
        }); // prettier-ignore
        layer(frame, 0.6, () => {
          drawDesk(ink, on, { x: PX, y: 0.2, long: 0.92, deep: 0.62, up });
          drawPaper(ink, lying(on, { x: PX + 0.1 - 0.2 * away, y: 0.2, up: up + 0.01, wide: 0.36, high: 0.4, turn: 0.06 - 0.1 * away }), { fat: 4 }); // prettier-ignore
        });
        atDesk(frame, on, one, { x: 0.42, y: 0.2, long: 1.02, deep: 0.62, up }, () => undefined, {
          light: 0.8,
        });
        layer(frame, 0.5, () => {
          // The desks are closed in front.
          for (const [x, long] of [
            [PX, 0.92],
            [0.42, 1.02],
          ] as const) {
            const [a, b, d] = [x - long / 2 - 0.06, x + long / 2, 0.2 + 0.32];
            pane(ink, on, [[a, d, up - 0.06], [b, d, up - 0.06], [b, d, -0.9], [a, d, -0.9]], [255, 196, 132], { holds: 0.22 }); // prettier-ignore
          }
          const dusk = ink.createLinearGradient(0, 1330, 0, 1760);
          dusk.addColorStop(0, 'rgb(12 9 8 / 0)');
          dusk.addColorStop(1, 'rgb(12 9 8 / 0.94)');
          ink.fillStyle = dusk;
          ink.fillRect(0, on.p(0, 0.54, up - 0.07)[1], W, H);
        }); // prettier-ignore
        layer(frame, 0.7, () => {
          const [mx, my] = mouthOf(frame.room, one, [0.235, 0.0, -0.115 - 0.03 * open]);
          const unit = on.wide;
          const [w, h] = [0.27 * unit, 0.4 * unit * left];
          const sway = 0.06 * Math.sin(chew * Math.PI * 2 + 0.6);
          drawPaper(
            ink,
            (u, v) => {
              const a = 0.16 + sway * (0.4 + v);
              const [x, y] = [(u - 0.44) * w * mix(0.62, 1, Math.min(1, v * 2.2)), v * h + 0.05 * w * Math.sin(u * 5)]; // prettier-ignore
              return [
                mx + x * Math.cos(a) - y * Math.sin(a),
                my + x * Math.sin(a) + y * Math.cos(a),
              ];
            },
            { fat: 4 },
          );
          // Crumbs of it, at every bite.
          for (let k = 0; k < 4; k++) {
            const born = (k + 0.5) / 1.75;
            for (let i = 0; i < 4; i++) {
              const age = since - born - i * 0.03;
              if (age <= 0 || age > 0.62) continue;
              const x = mx + (i - 1.5) * 46 + (i - 1.5) * 70 * age;
              const y = my + 30 + 900 * age * age;
              ink.fillStyle = rgb([255, 244, 220], smooth((0.62 - age) / 0.15));
              ink.save();
              ink.translate(x, y);
              ink.rotate(age * 6 + i);
              ink.fillRect(-9, -7, 18, 14);
              ink.restore();
            }
          }
        });
      },
    },

    // The one flight: two ears on the one light, and down there it comes out of the fields.
    4: {
      lights: [0.86, 0.2],
      draw: (frame, { since }) => {
        const { room, ground } = frame;
        const [x, y] = room.cast(...ground(hub), 0);
        const far = 1 - smooth((since - 0.42) / 0.3);
        if (far > 0) {
          // It sits on the light, till we are down there.
          layer(frame, 0.9, () => {
            faded(far, (pen) => {
              drawLion(pen, flatRoom(0.2), {
                x,
                y: 0,
                up: -(y + 26) / 112,
                size: 112,
                turn: UP - 0.35,
                pose: alive({ ...LION.SIT, yaw: 0.3 }, since),
              });
            });
          });
        }
        const on = stageAt(frame, hub, (axis + 28) * deg, meter);
        const starts = 0.95;
        if (since < starts) return;
        const SIZE = 27;
        const way = Math.max(0, since - starts);
        // Line 5 stays in this shot.
        const stops = (clock.lines[5]?.to ?? 0) - cutOf(4) - 0.34;
        const slows = 1 - smooth((since - stops) / 0.3);
        const run = 41 * Math.min(way, stops - starts) + 5 * (1 - slows);
        const turns = glide((since - stops) / 0.36);
        const walk = prowling(run / SIZE / LION_STRIDE, slows);
        layer(frame, 0.9, () => {
          drawLion(ink, room, beast(on, [-150 + run, 78 + 0.06 * run], SIZE, {
            turn: 0.1 + 0.25 * turns,
            glow: 1.15,
            pose: alive({ ...walk, yaw: -0.55 - 0.95 * turns, nod: 0.1 * turns }, since),
          })); // prettier-ignore
        });
      },
    },

    // Late for the final: the room is empty but for the papers.
    6: {
      stage: ({ since }) => stage({ y: 440, scale: 100 * near(since), pitch: 75, bearing: -5 + 2.2 * since }), // prettier-ignore
      captions: 0.27,
      draw: (frame, { since }) => {
        const on = place(frame);
        const back = -1.4;
        const peeks = glide((since - 0.16) / 0.3);
        const wide = glide((since - 0.78) / 0.3);
        const open = 0.8 * peeks + 0.5 * wide;
        const SIZE = 1.2;
        // Its nose first; then the rest of it, low, along the wall.
        const comes = 0.42 * glide((since - 0.26) / 0.3) + Math.max(0, since - 0.86) * 1.75 * smooth((since - 0.8) / 0.25); // prettier-ignore
        const line = [0.13 + 0.05 * comes, back - 1.6 + comes] as const;
        const walk = prowling(comes / SIZE / LION_STRIDE, smooth((since - 0.2) / 0.15), 0.75);
        const checks = pose(since, 0.5, 0.12, 0.1) - pose(since, 0.74, 0.12, 0.06);
        const one = beast(on, line, SIZE, {
          turn: UP - 0.08,
          pose: alive(
            { ...walk, yaw: 0.42 * checks + 0.1, nod: 0.16 + 0.1 * smooth((since - 1) / 0.3) },
            since,
          ),
          ears: 0.5 * during(since, 0.35, 1.05, 0.1, 0.3),
          eyes: blink(since, [1.25]),
        });
        layer(frame, 0.75, () => {
          wall(ink, on, back, on.p(0, back, 1), 0.34);
          drawClock(ink, on, [1.08, back, 1.72], CLOCK);
          const at = gateIn(on, { x: -0.66, y: back, wide: 1.2, high: 2.02 });
          const inside = comes > 1.15;
          drawGate(ink, at, {
            open,
            fat: 4,
            sign: ['FINAL', 'EXAM'],
            through: () => {
              if (inside || open < 0.02) return;
              // The wall beside the door hides what has not come in yet.
              ink.save();
              ink.beginPath();
              ink.rect(0, 0, at(1, 0, 0)[0], H);
              ink.clip();
              drawLion(ink, frame.room, one);
              ink.restore();
            },
          });
          if (inside) drawLion(ink, frame.room, one);
        });
        layer(frame, 0.7, () => {
          for (const x of [-1.12, 1.24]) {
            drawDesk(ink, on, { x, y: 0.35, long: 0.86, deep: 0.5, up: 0.5 });
            drawPaper(ink, lying(on, { x, y: 0.36, up: 0.51, wide: 0.34, high: 0.4 }), { fat: 3 });
          }
        });
      },
    },
    // What it was taken for: two students in one suit.
    7: {
      seat: ({ since }) => ({
        on: hub,
        x: 186,
        y: 462,
        zoom: 16.1 + 0.03 * since,
        pitch: 57,
        bearing: axis + 30 + 1.6 * since,
      }),
      captions: 0.25,
      sign: null,
      draw: (frame, { since }) => {
        layer(frame, 0.75, () => {
          drawPrank(ink, over, {
            since,
            pops: done(7) + 0.04,
            peeks: after('a senior', 7) - 0.1,
          });
        });
      },
    },

    // Under the teacher's desk: two eyes, a lamp, a yawn, and its head on an exam.
    8: {
      stage: ({ since }) => stage({ y: 466, scale: 127 * near(since), pitch: 79, bearing: 2 - 1.5 * since }), // prettier-ignore
      captions: 0.32,
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        const lamp = after('was', 8);
        const lit = smooth((since - lamp + 0.1) / 0.26);
        g.fillStyle = rgb([5, 6, 8], 0.88 * (1 - lit));
        g.fillRect(0, 0, W, H);
        const yawns = after('very', 8);
        const jaw = pose(since, yawns - 0.08, 0.26, 0.16);
        const rests = glide((since - done(8) + 0.12) / 0.34);
        const { LIE } = LION;
        const SIZE = 1.3;
        const one = beast(on, [-0.02, -0.52], SIZE, {
          turn: UP + 0.1,
          jaw,
          pose: alive(
            {
              ...LIE,
              spine: LIE.spine.map(([x, y, z], i): V3 => [x, y, z - (i > 4 ? (i - 4) * 0.13 : 0) * rests]), // prettier-ignore
              head: [mix(0.79, 0.96, rests), 0.02 * rests, mix(0.72, 0.31, rests) + 0.03 * jaw],
              nod: 0.3 * jaw - 0.12 * rests,
              tip: 0.06 * Math.sin(since * 2.2) + 0.24 * rests,
              tail: LIE.tail.map(([x, y, z], i): V3 => [x, 0.42 * y + 0.05 * i * Math.sin(since * 3 - i * 0.5), z]), // prettier-ignore
            },
            since,
          ),
          eyes: Math.min(smooth((since - 0.04) / 0.14), 1 - 0.96 * jaw) * mix(1, 0.4, rests), // prettier-ignore
          pupils: mix(0.62, 0.55, lit),
          glow: mix(0.5, 1.1, lit),
        }); // prettier-ignore
        layer(frame, mix(0.25, 0.85, lit), () => {
          if (lit > 0) gleam(ink, on.p(0, 0.6, 0), 620, LAMP, 0.4 * lit);
          drawTeacherDesk(ink, on, { half: 1.14, up: 1.32, deep: 0.8, chest: 0.4, lit }, () => {
            gleam(ink, on.p(0, 0, 0.6), 420, LAMP, 0.34 * lit);
            ink.save();
            ink.globalAlpha = lit;
            drawPaper(ink, lying(on, { x: 0.02, y: 0.62, up: 0.01, wide: 0.72, high: 0.66, turn: 0.08 }), { title: 'FINAL', fat: 3.5 }); // prettier-ignore
            ink.restore();
            if (lit < 1) {
              const shine_ = smooth((since - 0.04) / 0.2) * (1 - lit);
              gleam(ink, mouthOf(frame.room, one, [0.2, 0, 0.02]), 210, [255, 206, 96], 0.42 * shine_); // prettier-ignore
              drawLion(ink, frame.room, { ...one, stare: true });
            }
            if (lit > 0) {
              // The whole of it comes out of the dark at once.
              faded(lit, (pen) => {
                drawLion(pen, frame.room, one);
              });
            }
          });
          drawLamp(ink, on, { x: -0.78, y: -0.3, up: 1.41, lit });
          drawApple(ink, on, { x: 0.62, y: -0.2, up: 1.41, size: 0.1, lit });
        });
      },
    },

    // Everyone else goes home, and the school turns blue.
    9: {
      seat: ({ since }) => ({
        on: hub,
        x: 196,
        y: 352,
        zoom: 16.5 + 0.03 * since,
        pitch: 57,
        bearing: axis - 14 + 1.8 * since,
      }),
      captions: 0.27,
      sign: null,
      closed: ({ since }) => smooth((since - after('got', 9) - 0.1) / 0.5),
      draw: (frame, { since }) => {
        const on = stageAt(frame, hub, (axis - 14) * deg, meter);
        const tall = 27;
        const line: readonly V3[] = [[26, 29, 0], [22, 44, 0], [10, 66, 0], [-20, 84, 0], [-60, 92, 0], [-110, 98, 0], [-190, 104, 0]]; // prettier-ignore
        const speed = 40;
        people(
          frame,
          on,
          Array.from({ length: 9 }, (_, i) => ({ i, far: (since + 2.5 - i * 0.5) * speed }))
            .filter(({ far }) => far > 0)
            .map(({ i, far }) => {
              const teacher = i % 4 === 2;
              const size = teacher ? tall * 1.32 : tall;
              const at = walkOn(line, far);
              return {
                at: [at.x, at.y + 7 * (i % 2)] as const,
                who: {
                  ...someone(i * 5 + 2, teacher ? 'grown' : 'child'),
                  tall: size,
                  turn: at.way,
                  walk: 1,
                  step: ((far / size) * 2 * Math.PI) / strideOf({ age: teacher ? 'grown' : 'child' }),
                  light: smooth(far / 6),
                },
              };
            }),
        ); // prettier-ignore
      },
    },

    // What became of it: a warm rock, and still no exam.
    10: {
      stage: () => stage({ y: 440, scale: 100, pitch: 74 }),
      captions: 0.27,
      draw: (frame, { since }) => {
        const { g } = frame;
        drawDesert(g, since);
        const lands = after('English', 10) - 0.12;
        const falls = clamp(since / lands);
        const seesUs = after('final', 10);
        const bites = done(10) - 0.2;
        const dips = pose(since, bites, 0.2, 0.05);
        const eaten = smooth((since - bites - 0.2) / 0.06);
        const { LIE } = LION;
        const [sx, sy] = [mix(1250, 262, glide(falls * 1.2)), mix(752, 1292, falls ** 1.7)];
        const looks = 1 - pose(since, seesUs - 0.06, 0.2, Math.max(0, bites - seesUs - 0.2));
        const size = 285;
        const one: Lion = {
          x: 640,
          y: 0,
          up: -1352 / size,
          size,
          turn: Math.PI - 0.62,
          pose: alive(
            {
              ...LIE,
              head: [mix(0.79, 1.12, dips), 0.12 * dips, mix(0.72, 0.42, dips)],
              spine: LIE.spine.map(([x, y, z], i): V3 => [x + (i > 4 ? 0.1 * dips : 0), y, z - (i > 4 ? (i - 4) * 0.08 * dips : 0)]), // prettier-ignore
              // First up at the paper, then down at the pencil, then at us.
              yaw: mix(0.62, 0.02, looks) - 0.12 * dips,
              nod: mix(0.02, mix(0.42, -0.38, smooth((falls - 0.3) / 0.7)), looks),
              tail: [
                [-1.06, -0.04, 0.12],
                [-1.26, -0.12, 0.02],
                [-1.38, -0.18, -0.16],
                [-1.42, -0.2 + 0.03 * Math.sin(since * 2.6), -0.36],
                [-1.5, -0.2 + 0.08 * Math.sin(since * 2.6 - 0.6), -0.52],
              ],
            },
            since,
          ),
          jaw: 0.5 * pose(since, bites + 0.02, 0.12, 0.02),
          eyes: mix(0.62, 1, clamp(since * 4)) * blink(since, [seesUs + 0.32]),
          pupils: 0.4,
          glow: 1.25,
        };
        layer(frame, 0.8, () => {
          drawRock(ink);
          drawTag(ink, 'SAGE', { x: 770, y: 1420 });
        });
        const paper = (): void => {
          const swings = Math.sin(since * 6.5) * (1 - falls) ** 0.5;
          const flat = smooth((falls - 0.82) / 0.18);
          const angle = 0.34 * swings - 0.1 * flat;
          const [w, h] = [250, mix(290, 118, flat)];
          const lean = mix(0, 0.5, flat);
          const at = (u: number, v: number): V2 => {
            const [a, b] = [(u - 0.5) * w - (v - 0.5) * h * lean, (v - 0.5) * h];
            return [
              sx + 90 * swings + a * Math.cos(angle) - b * Math.sin(angle),
              sy + a * Math.sin(angle) + b * Math.cos(angle),
            ];
          };
          drawPaper(ink, at, { title: 'FINAL', fat: 4, bitten: eaten });
          // One pencil rides on it.
          const [px, py] = at(0.42, 0.72);
          const way = angle - 0.14;
          for (const [from, to, fat, color] of [
            [-92, 92, 26, 'rgb(255 236 190)'],
            [-92, -72, 18, 'rgb(214 88 78)'],
            [-72, 72, 18, 'rgb(246 178 48)'],
            [72, 90, 9, 'rgb(60 40 30)'],
          ] as const) {
            ink.strokeStyle = color;
            draft(ink, [from, to].map((k): V2 => [px + Math.cos(way) * k, py + Math.sin(way) * k - 8]), fat); // prettier-ignore
          }
        };
        layer(frame, 0.75, () => {
          paper();
        });
        layer(frame, 0.85, () => {
          drawLion(ink, flatRoom(0.2), one);
        });
      },
    },

    // A door on the country: who is that? Then it shuts, and is the door of the first picture.
    11: {
      seat: ({ since, left }) => {
        const falls = clamp((FALL - left) / FALL) ** 2;
        const slow = 0.03 * since;
        const zoom = COUNTRY.zoom + slow;
        const size = 512 * 2 ** zoom;
        const [cx, cy] = mercator(COUNTRY);
        const y = COUNTRY.y + NORTH * (2 ** slow - 1);
        const to = opening({ since: 0 });
        return {
          on: hub,
          x: mix(COUNTRY.x + (hub[0] - cx) * size, to.x, smooth(falls)),
          y: mix(y + (hub[1] - cy) * size, to.y, smooth(falls)),
          zoom: zoom + 3 * falls,
          pitch: 0,
          bearing: 0,
        };
      },
      warm: true,
      // Over the door, that comes up at the end.
      captions: 0.383,
      // The name stands there large: it is not written twice.
      written: ({ t }) => t >= said("can't", 11) - 1e-6,
      draw: ({ g, room, ground }, { left }) => {
        const falls = clamp((FALL - left) / FALL);
        if (falls <= 0) return;
        const [x, y] = room.cast(...ground(hub), 0);
        gleam(g, [x, y], 60 + 330 * falls * falls, LAMP, 0.8 * smooth(falls / 0.5));
      },
      over: (frame, { since, left }) => {
        const falls = clamp((FALL - left) / FALL);
        const opens = after('who walks', 11);
        const shuts = after('only', 11) + 0.35;
        const open = 1.15 * glide((since - opens) / 0.4) * (1 - glide((since - shuts) / 0.32));
        const out =
          glide((since - opens - 0.22) / 0.42) * (1 - glide((since - shuts + 0.26) / 0.3));
        const grow = arrive(since / 0.3);
        const [x0, foot, w, h] = [58, 1392, 150, 290 * grow];
        const small = [[x0, foot], [x0 + w, foot], [x0 + w, foot - h], [x0, foot - h]] as const; // prettier-ignore
        const last = doorAt();
        const way = glide(falls);
        const corner = (k: 0 | 1 | 2 | 3): V2 => [
          mix(small[k][0], last[k][0], way),
          mix(small[k][1], last[k][1], way),
        ];
        const at = (u: number, v: number, out_: number): V2 => {
          const [a, b, c, d] = [corner(0), corner(1), corner(2), corner(3)];
          const one = (k: 0 | 1): number => mix(mix(a[k], b[k], u), mix(d[k], c[k], u), v);
          return [one(0) - 0.12 * w * out_, one(1) + (0.3 - 0.36 * v) * w * out_];
        };
        layer(frame, 0.8, () => {
          drawGate(ink, at, {
            open,
            fat: 3,
            through: () => {
              if (out <= 0) return;
              const SIZE = 168;
              const looks = pose(since, opens + 0.95, 0.25);
              const beast_: Lion = {
                x: x0 + mix(40, 118, out),
                y: 0,
                up: -(foot - 2) / SIZE,
                size: SIZE,
                turn: 0.42,
                pose: alive({ ...prowling(0.12, 0.4, 0.1), yaw: mix(-0.35, -0.95, looks), tip: 0.12 * looks }, since), // prettier-ignore
                eyes: blink(since, [opens + 0.8, opens + 1.7]),
                ears: 0.3 * during(since, opens + 1.3, opens + 1.5, 0.1, 0.2),
              };
              ink.save();
              ink.beginPath();
              // What is still behind the wall is not seen.
              ink.rect(at(0, 0, 0)[0], 0, W, H);
              ink.clip();
              drawLion(ink, flatRoom(0.2), beast_);
              ink.restore();
            },
          });
        });
      },
    },
  };
};
