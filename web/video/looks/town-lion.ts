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
import type { V2, V3 } from './blob.ts';
import { WEAR, blinks, drawBlock, drawBox, pose, someone, strideOf } from './block.ts';
import type { Block } from './block.ts';
import { alive, blink, during, walkOn } from './bobcat.ts';
import { toward } from './cat.ts';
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
import {
  H,
  PLAIN,
  flatRoom,
  LAMP,
  W,
  arrive,
  chance,
  draft,
  gleam,
  glide,
  sheet,
  stageAt,
} from './light.ts';
import type { Stage as Place } from './light.ts';
import type { Room } from './hen.ts';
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

/** Sat at a desk: its paws up on the top, `desk` high in its own size, its tail up beside it, or `laid` on the floor. */
export function seated(
  desk: number,
  {
    sway = 0,
    lift = 0,
    reach = 0.62,
    laid = false,
  }: { sway?: number; lift?: number; reach?: number; laid?: boolean } = {},
): Pose {
  const { SIT } = LION;
  return {
    ...SIT,
    paws: [[reach, 0.15, desk], [reach, -0.15, desk], ...SIT.paws.slice(2)],
    splay: 0.12,
    // From the seat it lies on the floor, and then stands up close beside its back.
    tail: laid
      ? [
          [-0.66, 0.14, 0.08],
          [-0.68, 0.3, 0.07],
          [-0.54, 0.44, 0.07],
          [-0.34, 0.5 + 0.02 * sway, 0.07],
          [-0.12, 0.47 + 0.05 * sway, 0.09],
        ]
      : [
          [-0.64, 0.22, 0.08],
          [-0.66, 0.44, 0.12],
          [-0.6, 0.6 + 0.02 * sway, mix(0.36, 0.5, lift)],
          [-0.54, 0.62 + 0.05 * sway, mix(0.66, 1.0, lift)],
          [-0.52, 0.56 + 0.13 * sway, mix(0.96, 1.52, lift)],
        ],
  };
}

/** The picture as a room seen from above by `lean`, its ground at a place of the picture: 0 is level. */
const slopedRoom = ([ox, oy]: V2, lean: number): Room => {
  const high = Math.sqrt(1 - lean * lean);
  return {
    cast: (x, y, h) => [ox + x, oy + y * lean - h * high, 6000 - y * high - h * lean],
    eye: [0, 6000 * high, 6000 * lean],
  };
};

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
  const layer = ({ g }: Frame, light: number, draw: () => void, all = 1): void => {
    main.clear();
    draw();
    main.shine(g, light, all);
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
  const near = (since: number, by = 1): number => 1 + 0.018 * by * since;

  // ---- 0: the classroom on the town, its roof off.
  const ROOM = { left: -2.1, right: 2.1, back: -1.6, front: 1.62, high: 1.62 };
  const GROWN = 172;
  const DOOR = { x: -2.0, y: ROOM.back, wide: 0.66, high: 1.34 };
  const openWay = axis - 24;
  const opening = ({ since }: { since: number }): Seat => ({
    on: hub,
    x: 178,
    y: 445,
    zoom: 14.88 + 0.02 * since,
    pitch: 57,
    bearing: openWay + 1.6 * since,
  });
  const openStage = (sight: Pick<Frame, 'room' | 'ground' | 'scale' | 'bearing'>): Place =>
    stageAt(sight as Frame, hub, (openWay + 9) * deg, meter, GROWN);

  /** Seconds of the fall back into the first picture. */
  const FALL = 0.4;
  /** Where the classroom's door stands in the video's first frame: its corners from the lower left on. */
  const doorAt = (): readonly [V2, V2, V2, V2] => {
    const at = gateIn(openStage(first()), DOOR);
    return [at(0, 0, 0), at(1, 0, 0), at(1, 1, 0), at(0, 1, 0)];
  };
  /** The camera of the video's first frame, for the last ones to draw its room with. */
  const first = (): Pick<Frame, 'room' | 'ground' | 'scale' | 'bearing'> => {
    const seat = opening({ since: 0 });
    const size = 512 * 2 ** seat.zoom;
    return sightOf({ ...seat, size, scale: meter * size });
  };
  const classroom = (frame: Frame, t: number): void => {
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
    row(-1.0, [[-0.95, 14], [1.34, 15]]); // prettier-ignore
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
          nod: 0.14 - 0.3 * reads,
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
    row(0.75, [[-1.35, 0], [1.58, 7]]); // prettier-ignore
  };
  return {
    0: {
      seat: opening,
      captions: 0.351,
      sign: { x: 180, y: 157 },
      draw: (frame, { t }) => {
        classroom(frame, t);
      },
    },
    // The class from the front: every hand is up but two paws.
    1: {
      stage: ({ since }) => stage({ y: 478, scale: 92 * near(since), pitch: 77, bearing: 2 - 1.6 * since }), // prettier-ignore
      captions: 0.328,
      draw: (frame, { since }) => {
        const on = place(frame);
        const back = -2.3;
        layer(frame, 0.7, () => {
          wall(ink, on, back, on.p(0, back, 1.2), 0.4);
          for (const x of [-1.2, 1.2]) tube(ink, on, [x, -1, 3.3], 0.9);
        });
        const hand = after('its hand', 1);
        const ups: readonly (readonly [x: number, y: number, seed: number, at: number])[] = [
          [1.0, -0.55, 15, 0.12],
          [-0.92, -0.6, 14, 0.42],
          [1.8, -1.35, 12, 0.7],
          [-1.52, -1.4, 18, 0.86],
          [1.36, 0.55, 7, 1.06],
          [-1.16, 0.5, 0, 1.3],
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
            const skin = HANDS[seed % HANDS.length] ?? HANDS[0];
            // An open hand: a palm, three fingers and a thumb, and it waves.
            const waves = 0.035 * Math.sin(since * 9 + seed) * up;
            const wrist = 0.72 + long - 0.2;
            for (const [aside, from, wide, high, wear, bright] of [
              [0, 0.72, 0.17, long - 0.2, WEAR[shirt], false],
              [0.15 + waves, wrist + 0.02, 0.08, 0.13, skin, true],
              [-0.085 + waves, wrist + 0.13, 0.075, 0.13, skin, true],
              [waves, wrist + 0.13, 0.075, 0.16, skin, true],
              [0.085 + waves, wrist + 0.13, 0.075, 0.13, skin, true],
              [waves, wrist, 0.26, 0.17, skin, true],
            ] as const)
              drawBox(
                frame.g,
                frame.room,
                {
                  ...on.at(x - 0.36 + aside, y),
                  up: from * on.scale,
                  size: [0.15 * on.scale, wide * on.scale, high * on.scale],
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
              ...seated((up + 0.02) / SIZE, { sway: Math.sin(since * 3.4), lift: -0.55 + 1.4 * tail }),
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
        const base = seated((up + 0.02) / SIZE, { sway: Math.sin(since * 3.2), laid: true, reach: 0.6 }); // prettier-ignore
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
            nod: mix(-0.1, 0.16, smooth((since - goes + 0.3) / 0.2)),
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
        const swallows = done(3) - 0.1;
        const gulp = pose(since, swallows + 0.22, 0.12, 0.02);
        const open =
          0.32 *
          (0.5 - 0.5 * Math.cos(chew * Math.PI * 2)) *
          (1 - smooth((since - swallows - 0.14) / 0.12));
        // The last of it goes in with a swallow, while the one beside it saves his own.
        const left =
          mix(1, 0.4, smooth((since - 0.3) / (swallows - 0.4))) *
          (1 - smooth((since - swallows) / 0.2));
        const sinks = -0.42 / SIZE;
        const base = seated((up + 0.02) / SIZE - sinks, {
          sway: Math.sin(since * 2.4),
          laid: true,
        });
        const one = beast(on, [0.32, -0.8], SIZE, {
          turn: UP,
          up: sinks,
          jaw: open,
          pose: alive(
            {
              ...base,
              yaw: -0.05 + 0.03 * Math.sin(chew * Math.PI * 2) - 0.42 * pose(since, saves + 0.06, 0.2, 0.16),
              nod: 0.02 + 0.025 * Math.cos(chew * Math.PI * 2) + 0.16 * gulp,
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
          const [w, h] = [0.33 * unit, 0.5 * unit * left];
          const sway = 0.06 * Math.sin(chew * Math.PI * 2 + 0.6);
          if (left > 0.02)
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
            for (let i = 0; i < 5; i++) {
              const [one_, two, three] = [chance(k * 5 + i, 1), chance(k * 5 + i, 2), chance(k * 5 + i, 3)]; // prettier-ignore
              const age = since - born - 0.16 * one_;
              if (age <= 0 || age > 0.62) continue;
              const aside = (two - 0.5) * 2;
              const x = mx + aside * 70 + aside * 190 * age;
              const y = my + 18 + 40 * three - 130 * one_ * age + 980 * age * age;
              const big = mix(5, 11, three);
              ink.fillStyle = rgb([255, 244, 220], smooth((0.62 - age) / 0.15));
              ink.save();
              ink.translate(x, y);
              ink.rotate(age * 6 * (aside + 1.4) + i);
              ink.fillRect(-big, -big * 0.7, big * 2, big * 1.4);
              ink.restore();
            }
          }
        });
      },
    },

    // The one flight: it sits on the one light, comes down with us, and walks on from there.
    4: {
      // The sign says the name with her: it is not written a second time under it.
      lights: [said('Pescadero', 5) - cutOf(4) - 0.12, 0.16],
      written: ({ t }) => t < said('Pescadero', 5) - 1e-6 || t >= said('2022', 5) - 1e-6,
      draw: (frame, { since }) => {
        const { room, ground } = frame;
        const on = stageAt(frame, hub, (axis + 28) * deg, meter);
        const SIZE = 31;
        const starts = 1.12;
        // Line 5 stays in this shot.
        const stops = (clock.lines[5]?.to ?? 0) - cutOf(4) - 0.34;
        const slows = smooth((since - starts) / 0.25) * (1 - smooth((since - stops) / 0.3));
        const run =
          25 * Math.max(0, Math.min(since, stops) - starts) + 4 * smooth((since - stops) / 0.3);
        const [right, down] = [-56 + run, 86 + 0.05 * run];
        // How far it is down: before that it is as large as the whole coast.
        const lands = glide((since - 0.62) / 0.5);
        const [lx, ly] = room.cast(...ground(hub), 0);
        const [gx, gy] = on.p(right, down);
        const lean = 0.5;
        const tall = Math.hypot(gx - on.p(right, down, SIZE)[0], gy - on.p(right, down, SIZE)[1]);
        const [x, y] = [mix(lx + 14, gx, lands), mix(ly + 196, gy, lands)];
        const size = mix(255, tall / Math.sqrt(1 - lean * lean), lands);
        const rises = glide((since - 0.8) / 0.42);
        const turns = glide((since - stops) / 0.36);
        const walk = prowling(run / SIZE / LION_STRIDE, slows);
        layer(frame, 0.9, () => {
          if (lands < 1) gleam(ink, [x, y - 150], 420, LAMP, 0.3 * (1 - lands));
          drawLion(ink, slopedRoom([x, y], mix(0.2, lean, lands)), {
            x: 0,
            y: 0,
            size,
            turn: mix(UP - 0.35, on.turn(0.1 + 0.25 * turns), rises),
            glow: 1.2,
            eyes: blink(since, [0.5]),
            pose: alive(
              {
                ...toward(LION.SIT, walk, rises),
                yaw: mix(0.3 * smooth(since / 0.4), -0.55 - 0.95 * turns, rises),
                nod: 0.1 * turns,
              },
              since,
            ),
          });
        }); // prettier-ignore
      },
    },

    // Late for the final: the room is empty but for the papers.
    6: {
      stage: ({ since }) => stage({ x: 184, y: 486, scale: 122 * near(since), pitch: 75, bearing: -5 + 2.2 * since }), // prettier-ignore
      captions: 0.27,
      draw: (frame, { since }) => {
        const on = place(frame);
        const back = -1.4;
        const peeks = glide((since - 0.16) / 0.3);
        const wide = glide((since - 0.78) / 0.3);
        const open = 0.8 * peeks + 0.5 * wide;
        const SIZE = 1.2;
        // Its nose first; then the rest of it, low, along the wall.
        const comes = 0.42 * glide((since - 0.22) / 0.28) + Math.max(0, since - 0.78) * 1.75 * smooth((since - 0.72) / 0.25); // prettier-ignore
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
          for (const x of [-1.16, 1.12]) {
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
        y: 476,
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
            peeks: after('thought', 7) - 0.08,
            loses: after('prank', 7) - 0.04,
          });
        });
      },
    },

    // Under the teacher's desk: two eyes, a lamp, a yawn, and its head on an exam.
    8: {
      stage: ({ since }) => stage({ y: 476, scale: 127 * near(since), pitch: 79, bearing: 2 - 1.5 * since }), // prettier-ignore
      captions: 0.3,
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        const lamp = after('was', 8);
        // A lamp is on at once.
        const lit = smooth((since - lamp + 0.04) / 0.09);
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
              nod: 0.46 * jaw - 0.12 * rests,
              tip: 0.06 * Math.sin(since * 2.2) + 0.24 * rests,
              tail: LIE.tail.map(([x, y, z], i): V3 => [x, 0.42 * y + 0.05 * i * Math.sin(since * 3 - i * 0.5), z]), // prettier-ignore
            },
            since,
          ),
          eyes: Math.min(smooth((since - 0.04) / 0.14), 1 - smooth(jaw / 0.4)) * mix(1, 0.4, rests), // prettier-ignore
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
            // The whole of it is there at once.
            if (lit > 0) drawLion(ink, frame.room, one);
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
        x: 186,
        y: 376,
        zoom: 17.02 + 0.03 * since,
        pitch: 57,
        bearing: axis - 14 + 1.8 * since,
      }),
      captions: 0.27,
      sign: null,
      // The windows go out, and it is blue: as fast as a switch.
      school: ({ since }) => 1 - 0.7 * pose(since, after('sent', 9) - 0.14, 0.1, 0.02),
      closed: ({ since }) => smooth((since - after('sent', 9)) / 0.1),
      draw: (frame, { since }) => {
        const on = stageAt(frame, hub, (axis - 14) * deg, meter);
        const flash = Math.max(0, since - after('sent', 9) - 0.02);
        layer(frame, 0.5, () => {
          gleam(ink, on.p(8, 4, 8), 760, PLAIN, 0.24 * smooth(flash / 0.08) * (1 - smooth((flash - 0.08) / 0.4))); // prettier-ignore
        });
        // Everyone else: the one who stays looks over the roof, its paws on the edge, and sees them off.
        const EDGE = { left: -60.8, right: -28.9, down: -33, up: 10.8 };
        const BIG = 50;
        const rises = glide((since - 0.12) / 0.42);
        const behind: Point = [-46, EDGE.down - 22];
        const [way, glow] = [UP - 0.08, 1.2];
        const watcher = beast(on, behind, BIG, {
          turn: way,
          up: mix(-1.34, -0.72, rises),
          pose: alive(
            {
              ...LION.SIT,
              tail: seated(0, { laid: true }).tail,
              yaw: mix(0.3, -0.55, smooth((since - 0.4) / (cutOf(10) - cutOf(9) - 0.6))),
              nod: -0.12,
              tip: 0.1 * pose(since, after('home', 9) + 0.1, 0.2),
            },
            since,
          ),
          eyes: 0.86 * blink(since, [after('else', 9) + 0.15, done(9) + 0.12]),
          glow,
        });
        // Its paws hold on to the edge, one on each side of its face; the rest of them is behind the wall.
        const LOW = 1.34;
        const hold = EDGE.up / BIG + LOW + 0.02;
        const sat = seated(hold);
        const paws = beast(on, behind, BIG, {
          turn: way,
          up: -LOW,
          arms: true,
          pose: { ...sat, paws: [[0.44, 0.27, hold], [0.44, -0.27, hold], ...sat.paws.slice(2)] },
          glow,
        });
        layer(frame, 0.8, () => {
          const [ax, ay] = on.p(EDGE.left, EDGE.down, EDGE.up);
          const [bx, by] = on.p(EDGE.right, EDGE.down, EDGE.up);
          for (const [one, low] of [
            [watcher, 0],
            [paws, 12],
          ] as const) {
            ink.save();
            ink.beginPath();
            for (const [x, y] of [
              [ax - 60, 0],
              [bx + 60, 0],
              [bx + 60, by + low],
              [ax - 60, ay + low],
            ] as const)
              ink.lineTo(x, y);
            ink.clip();
            drawLion(ink, frame.room, one);
            ink.restore();
          }
        });
        const tall = 21;
        const speed = 34;
        const apart = 21;
        const line: readonly V3[] = [[36, 25, 0], [32, 37, 0], [14, 49, 0], [-20, 56, 0], [-60, 60, 0], [-110, 64, 0], [-190, 68, 0]]; // prettier-ignore
        people(
          frame,
          on,
          Array.from({ length: 11 }, (_, i) => ({ i, far: since * speed + 78 - i * apart }))
            .filter(({ far }) => far > 0)
            .map(({ i, far }) => {
              const teacher = i % 4 === 2;
              // Out of the door they are small, and never seen through.
              const size = (teacher ? tall * 1.28 : tall) * mix(0.12, 1, smooth(far / 17));
              const at = walkOn(line, far);
              return {
                at: [at.x, at.y] as const,
                who: {
                  ...someone(i * 5 + 2, teacher ? 'grown' : 'child'),
                  tall: size,
                  turn: at.way,
                  walk: 1,
                  step: ((far / (teacher ? tall * 1.28 : tall)) * 2 * Math.PI) / strideOf({ age: teacher ? 'grown' : 'child' }), // prettier-ignore
                },
              };
            }),
        );
      },
    },

    // What became of it: a warm rock, its old desk, and still no exam.
    10: {
      stage: () => stage({ y: 440, scale: 100, pitch: 74 }),
      captions: 0.27,
      // The words of the line before end with its shot.
      written: ({ t }) => t >= said('It still', 10) - 1e-6,
      draw: (frame, { since }) => {
        const { g } = frame;
        drawDesert(g, since);
        const falls = clamp(since / 1.0);
        const seesUs = 1.12;
        const bites = 1.5;
        // Down to the sheet, and up again with it in its mouth.
        const dips = glide((since - bites) / 0.24) * (1 - glide((since - bites - 0.3) / 0.3));
        const holds = since - bites - 0.27;
        const grip = smooth((holds + 0.03) / 0.09);
        const { LIE } = LION;
        const looks = pose(since, seesUs, 0.18, Math.max(0, bites - seesUs - 0.3));
        const again = smooth((holds - 0.12) / 0.2);
        const chews = Math.max(0, holds - 0.2);
        const size = 290;
        const one: Lion = {
          x: 700,
          y: 0,
          up: -1352 / size,
          size,
          turn: Math.PI - 0.62,
          pose: alive(
            {
              ...LIE,
              // Its neck goes out over the desk, and is seen to.
              head: [mix(0.79, 1.2, dips), 0.06 * dips, mix(0.74, 0.66, dips)],
              spine: LIE.spine.map(([x, y, z], i): V3 => [x + ([0, 0, 0, 0, 0, 0.12, 0.29][i] ?? 0) * dips, y, z - ([0, 0, 0, 0, 0, 0.03, 0.06][i] ?? 0) * dips]), // prettier-ignore
              // First up at the paper, then down at the pencil, then at us.
              yaw: mix(mix(0.05, 0.62, looks), 0.5, again) + 0.12 * dips,
              nod: mix(mix(0.42, -0.3, smooth((falls - 0.3) / 0.7)), 0.04, Math.max(looks, again)) + 0.04 * Math.sin(chews * 15), // prettier-ignore
              tip: 0.07 * Math.sin(chews * 7.5),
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
          jaw:
            0.42 * pose(since, bites + 0.08, 0.12, 0.02) +
            0.26 * (0.5 - 0.5 * Math.cos(chews * 15)) * smooth(chews / 0.1),
          eyes: mix(0.62, 1, clamp(since * 4)) * blink(since, [seesUs + 0.26]),
          pupils: 0.4,
          glow: 1.25,
        };
        // Its desk from the class: it came along.
        const K = 300;
        const desk = { x: 0, y: 0, long: 1.06, deep: 0.62, up: 0.69 };
        const p = (r: number, d: number, u = 0): V2 => [236 + r * K + d * 12, 1452 + d * K * 0.5 - u * K]; // prettier-ignore
        const its = { ...place(frame), p, wide: K };
        layer(frame, 0.8, () => {
          drawRock(ink);
          drawTag(ink, 'SAGE', 'the lion', { x: 800, y: 1428 });
        });
        layer(frame, 0.7, () => {
          ink.fillStyle = 'rgb(20 9 6 / 0.5)';
          ink.beginPath();
          ink.ellipse(...p(0, 0.05), 190, 40, 0, 0, 7);
          ink.fill();
          drawDesk(ink, its, desk);
        });
        const paper = (): void => {
          const swings = Math.sin(since * 6.5) * (1 - falls) ** 0.5;
          const flat = smooth((falls - 0.8) / 0.2);
          const angle = 0.34 * swings;
          const [sx, sy] = [mix(1250, 226, glide(falls * 1.15)), mix(752, 1130, falls ** 1.7)];
          const lies = lying(its, { x: -0.03, y: 0, up: desk.up + 0.01, wide: 0.62, high: 0.56, turn: -0.06 }); // prettier-ignore
          const [mx, my] = mouthOf(flatRoom(0.2), one, [0.215, 0.0, -0.11]);
          const eaten = 0.42 * smooth((chews - 0.05) / 0.5);
          const hangs = -0.1 + 0.12 * Math.sin(holds * 9) * Math.exp(-Math.max(0, holds) * 2);
          drawPaper(
            ink,
            (u, v) => {
              const [a, b] = [(u - 0.5) * 230, (v - 0.5) * 290];
              const flies: V2 = [sx + 90 * swings + a * Math.cos(angle) - b * Math.sin(angle), sy + a * Math.sin(angle) + b * Math.cos(angle)]; // prettier-ignore
              const rests = lies(u, v);
              // Held at the middle of its head end, and it hangs from there.
              const [c, d] = [(u - 0.5) * 190 * mix(0.6, 1, Math.min(1, v * 2.4)), v * 236 * (1 - eaten)]; // prettier-ignore
              const hung: V2 = [mx + c * Math.cos(hangs) - d * Math.sin(hangs), my + c * Math.sin(hangs) + d * Math.cos(hangs)]; // prettier-ignore
              const down: V2 = [mix(flies[0], rests[0], flat), mix(flies[1], rests[1], flat)];
              return [mix(down[0], hung[0], grip), mix(down[1], hung[1], grip)];
            },
            { title: 'FINAL', fat: 4 },
          );
          for (let i = 0; i < 7; i++) {
            const age = chews - 0.1 - 0.05 * i;
            if (age <= 0 || age > 0.6) continue;
            const aside = (chance(i, 21) - 0.5) * 2;
            const big = mix(5, 10, chance(i, 22));
            ink.save();
            ink.translate(mx + aside * (50 + 150 * age), my + 24 + 900 * age * age);
            ink.rotate(age * 7 * aside + i);
            ink.fillStyle = 'rgb(255 244 220)';
            ink.fillRect(-big, -big * 0.7, big * 2, big * 1.4);
            ink.restore();
          }
        };
        // One pencil rides on it, stays on the desk, and rolls off when the sheet is gone.
        const pencil = (): void => {
          const rolls = Math.max(0, holds - 0.08);
          const off = Math.max(0, rolls - 0.36);
          const swings = Math.sin(since * 6.5) * (1 - falls) ** 0.5;
          const flat = smooth((falls - 0.8) / 0.2);
          const [sx, sy] = [mix(1250, 226, glide(falls * 1.15)), mix(752, 1130, falls ** 1.7)];
          const [rx, ry] = p(
            -0.06,
            mix(0.12, desk.deep / 2 + 0.02, smooth(rolls / 0.36)),
            desk.up + 0.03,
          );
          const [px, py] = [mix(sx + 90 * swings - 12, rx, flat), mix(sy + 66, ry, flat) + 1500 * off * off]; // prettier-ignore
          const way = mix(0.34 * swings - 0.14, -0.1, flat) + 2.4 * off;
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
        const held = grip > 0;
        if (!held)
          layer(frame, 0.75, () => {
            paper();
            pencil();
          });
        layer(frame, 0.85, () => {
          drawLion(ink, flatRoom(0.2), one);
        });
        if (held)
          layer(frame, 0.75, () => {
            pencil();
            paper();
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
      // Half way between our line and the land.
      captions: 0.436,
      // The name stands there large: it is not written twice. Nothing is written when the room comes.
      written: ({ t, left }) => t >= said("can't", 11) - 1e-6 && left > FALL + 1e-6,
      draw: ({ g, room, ground }, { left }) => {
        const falls = clamp((FALL - left) / FALL);
        if (falls <= 0) return;
        const [x, y] = room.cast(...ground(hub), 0);
        gleam(g, [x, y], 60 + 330 * falls * falls, LAMP, 0.8 * smooth(falls / 0.5));
      },
      over: (frame, { since, left, aside, small }) => {
        const falls = clamp((FALL - left) / FALL);
        // The door makes room for the picture all the videos share, and rises again as that one goes.
        const BACK = 0.5;
        const here = Math.max(1 - aside, smooth((BACK - left) / 0.05));
        const opens = after('who walks', 11);
        const shuts = after('only', 11) + 0.35;
        // At once somebody looks out through the crack, and thinks better of it.
        const peeks = glide((since - 0.42) / 0.26) * (1 - glide((since - opens + 0.4) / 0.26));
        const open =
          1.02 * peeks + 1.15 * glide((since - opens) / 0.4) * (1 - glide((since - shuts) / 0.32));
        const out =
          glide((since - opens - 0.22) / 0.42) * (1 - glide((since - shuts + 0.26) / 0.3));
        const grow = arrive(aside > 0 && left < BACK ? (BACK - left) / 0.16 : since / 0.3);
        const [x0, foot, w, h] = [58, 1392, 150, 290 * grow];
        const stood = [[x0, foot], [x0 + w, foot], [x0 + w, foot - h], [x0, foot - h]] as const; // prettier-ignore
        const last = doorAt();
        const way = glide(falls);
        const corner = (k: 0 | 1 | 2 | 3): V2 => [
          mix(stood[k][0], last[k][0], way),
          mix(stood[k][1], last[k][1], way),
        ];
        const at = (u: number, v: number, out_: number): V2 => {
          const [a, b, c, d] = [corner(0), corner(1), corner(2), corner(3)];
          const one = (k: 0 | 1): number => mix(mix(a[k], b[k], u), mix(d[k], c[k], u), v);
          return [one(0) - 0.12 * w * out_, one(1) + (0.3 - 0.36 * v) * w * out_];
        };
        const { g } = frame;
        // The number belongs to the snow days: it comes with them.
        const counts = smooth((since - after('only', 11) + 0.45) / 0.25);
        const ends = smooth((BACK - 0.02 - left) / 0.16);
        for (const [top, low, much] of [
          [0, 622, ends],
          [622, 720, small * ends],
          [990, 1062, small * Math.max(1 - counts, ends)],
        ] as const) {
          if (much <= 0) continue;
          g.fillStyle = `rgb(0 0 0 / ${much.toFixed(3)})`;
          g.fillRect(0, top, W, low - top);
        }
        if (falls > 0) {
          // The first picture's room comes out from behind its own door.
          const grown = mix(0.1, 1, glide(falls));
          const middle = (all: readonly V2[]): V2 => [
            all.reduce((sum, [v]) => sum + v, 0) / 4,
            all.reduce((sum, [, v]) => sum + v, 0) / 4,
          ];
          const [fx, fy] = middle(last);
          const [tx, ty] = middle([corner(0), corner(1), corner(2), corner(3)]);
          g.save();
          g.translate(tx, ty);
          g.scale(grown, grown);
          g.translate(-fx, -fy);
          classroom({ ...frame, ...first() }, 0);
          g.restore();
        }
        // The room has the same door, with the class before it: that one takes over.
        if (here <= 0) return;
        layer(
          frame,
          0.8,
          () => {
            drawGate(ink, at, {
              open,
              fat: 3,
              comes: out > 0,
              through: () => {
                if (out <= 0 && peeks <= 0) return;
                const SIZE = 168;
                const looks = pose(since, opens + 0.95, 0.25);
                const beast_: Lion = {
                  x: x0 + mix(-70, 118, 0.3 * peeks + out),
                  y: 0,
                  up: -(foot - 2) / SIZE,
                  size: SIZE,
                  turn: 0.42,
                  pose: alive({ ...prowling(0.12, 0.4, 0.1), yaw: mix(-0.35, -0.95, Math.max(looks, peeks)), tip: 0.12 * looks }, since), // prettier-ignore
                  eyes: blink(since, [0.95, opens + 0.8, opens + 1.7]),
                  ears: 0.3 * during(since, opens + 1.3, opens + 1.5, 0.1, 0.2),
                };
                ink.save();
                ink.beginPath();
                // What is still behind the wall is not seen.
                ink.rect(at(0, 0, 0)[0], 0, out > 0 ? W : w, H);
                ink.clip();
                drawLion(ink, flatRoom(0.2), beast_);
                ink.restore();
              },
            });
          },
          here * (1 - smooth((falls - 0.55) / 0.36)),
        );
      },
    },
  };
};
