/**
 * The 85 hens as an "In this town" video, small on purpose: how a play is written. Its words are in
 * tests/fixtures/video/town-chickens.json; the finished film of this story is chickens.ts.
 */
import { drawBlock, blinks, pose, someone, strideOf } from './block.ts';
import type { Block } from './block.ts';
import { drawHen } from './hen.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Point } from './play.ts';
import type { Stage, TownPlay, TownSet } from './town-play.ts';

const UP = Math.PI / 2;
/** A grown-up, a child and a hen, in meters. */
const TALL = { grown: 1.75, child: 1.2, hen: 0.48 };

const stage = (more: Partial<Stage>): Stage => ({
  on: [0, 0],
  x: 180,
  y: 500,
  scale: 86,
  pitch: 68,
  bearing: 0,
  ...more,
});

/** Everybody of a shot, the farthest first. */
function put(
  { g, room, ground, scale, bearing }: Frame,
  all: readonly ({ readonly at: Point } & (
    | { readonly hen: Partial<Parameters<typeof drawHen>[2]> & { turn: number } }
    | { readonly who: Omit<Block, 'x' | 'y' | 'size'> & { tall?: number } }
  ))[],
): void {
  all
    .map((one) => ({ one, seen: ground(one.at) }))
    .sort((a, b) => a.seen[1] - b.seen[1])
    .forEach(({ one, seen: [x, y] }) => {
      if ('hen' in one) {
        const turn = one.hen.turn + bearing;
        drawHen(g, room, { size: TALL.hen * scale, ...one.hen, turn, x, y });
        return;
      }
      const { tall = one.who.age === 'child' ? TALL.child : TALL.grown, ...who } = one.who;
      drawBlock(g, room, { ...who, turn: who.turn + bearing, x, y, size: tall * scale });
    });
}

export const chickens = ({ hub, axis, meter }: TownSet): TownPlay => {
  /** Meters from the school along its long side and across it, on the world. */
  const beside = (along: number, across: number): Point => {
    const a = (axis * Math.PI) / 180;
    return [
      hub[0] + (along * Math.cos(a) - across * Math.sin(a)) * meter,
      hub[1] + (along * Math.sin(a) + across * Math.cos(a)) * meter,
    ];
  };
  return {
    // Hens as large as houses walk to the school.
    0: {
      draw: (frame, { since }) => {
        const a = (axis * Math.PI) / 180;
        put(
          frame,
          Array.from({ length: 5 }, (_, i) => ({
            at: beside(-250 + i * 74 + since * 13, 118 + (i % 2) * 14),
            hen: {
              turn: -a,
              size: 52 * frame.scale,
              run: 0.4,
              step: since * 7 + i * 1.9,
              look: 0.25 * Math.sin(since * 2 + i),
            },
          })),
        );
      },
    },
    1: {
      stage: ({ since }) => stage({ scale: 84 + 2 * since, bearing: -6 + 4 * since }),
      draw: (frame, { since, beats }) => {
        put(
          frame,
          [0, 1, 2].map((i) => ({
            at: [(i - 1) * 1.15, i === 1 ? 0.35 : 0] as const,
            who: {
              ...someone(i * 3 + 1, i === 1 ? 'child' : 'grown'),
              turn: UP + (1 - i) * 0.35,
              // One after the other, on the beat.
              shrug: pose(beats, i * 0.75 + 0.25, 0.3, 1.1),
              tilt: 0.16 * (i - 1) * pose(beats, i * 0.75 + 0.25, 0.3),
              blink: blinks(i, since),
            },
          })),
        );
      },
    },
    2: {
      stage: ({ since }) => stage({ scale: 92, on: [0.1 * since, 0], bearing: 10, town: 0 }),
      draw: (frame, { since }) => {
        const way = Math.min(since, 1) * 1.3;
        const walk = 1 - smooth((since - 0.9) / 0.15);
        put(frame, [
          {
            at: [-1.5 + way, 0],
            who: {
              kind: 2,
              shirt: 'cream',
              vest: true,
              hat: 'cap',
              hatWear: 'coral',
              turn: 0.45,
              walk,
              step: ((way / TALL.grown) * 2 * Math.PI) / strideOf({}),
              point: pose(since, 0.95, 0.16),
              aim: 0.5,
              blink: blinks(5, since),
            },
          },
        ]);
      },
    },
    3: {
      stage: ({ since }) =>
        stage({ pitch: 56, scale: 104 + 3 * since, y: 450, bearing: 7 * since, town: 0 }),
      draw: (frame, { since }) => {
        put(
          frame,
          Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return {
              at: [Math.cos(a) * 1.15, Math.sin(a) * 1.15] as const,
              // All eyes to the door.
              hen: {
                turn: mixTurn(a + Math.PI, UP, smooth((since - 0.5 - i * 0.03) / 0.25)),
                tilt: 0.5 * smooth((since - 1.1) / 0.2),
              },
            };
          }),
        );
      },
    },
    4: {
      stage: ({ since }) => stage({ pitch: 60, scale: 74 - 5 * since, y: 450, town: 0 }),
      draw: (frame, { since }) => {
        put(
          frame,
          Array.from({ length: 73 }, (_, i) => {
            // One by one from all sides, each to its own place.
            const a = i * 2.39996;
            const r = 0.35 + 0.29 * Math.sqrt(i);
            const from = 5.5 * (1 - smooth((since - i * 0.013) / 0.7));
            return {
              at: [Math.cos(a) * (r + from), Math.sin(a) * (r + from) * 0.8] as const,
              hen: { turn: a + Math.PI, run: clamp(from), step: since * 16 + i },
            };
          }),
        );
      },
    },
    5: {
      stage: ({ since }) => stage({ scale: 82 + 3 * since, bearing: 3 * since - 4 }),
      draw: (frame, { since, beats }) => {
        put(
          frame,
          Array.from({ length: 5 }, (_, i) => {
            const up = pose(beats, 0.5 + i * 0.25, 0.3);
            return {
              at: [(i - 2) * 0.74, (i % 2) * 0.55 - 0.2] as const,
              who: {
                ...someone(i + 7, 'child'),
                turn: UP + (2 - i) * 0.12,
                cheer: up,
                mood: up > 0.5 ? ('smile' as const) : ('flat' as const),
                hop: 0.16 * up * Math.abs(Math.sin(beats * Math.PI)),
                blink: blinks(i, since),
              },
            };
          }),
        );
      },
    },
    7: {
      stage: ({ since }) => stage({ on: [since * 0.9, 0], scale: 96, bearing: -12 }),
      draw: (frame, { since }) => {
        const go = since * 0.9;
        put(frame, [
          {
            at: [go - 0.55, 0],
            who: {
              kind: 1,
              shirt: 'sage',
              hat: 'cap',
              hatWear: 'yellow',
              turn: 0.3,
              walk: 0.8,
              step: ((go / TALL.grown) * 2 * Math.PI) / strideOf({}),
              carry: 1,
              box: { size: [0.26, 0.34, 0.2], wear: 'rust' },
            },
          },
          ...[0, 1].map((i) => ({
            at: [go + 0.75 + i * 0.62, 0.35 - i * 0.5] as const,
            hen: { turn: 0.2, run: 0.5, step: since * 11 + i * 2 },
          })),
        ]);
      },
    },
    8: {
      stage: ({ since }) => stage({ scale: 90, pitch: 66, bearing: 5 * since }),
      draw: (frame, { since }) => {
        put(frame, [
          {
            at: [0, 0.9],
            hen: { turn: UP, size: 0.62 * frame.scale, tilt: 0.7 * pose(since, 1.2) },
          },
          ...Array.from({ length: 6 }, (_, i) => {
            const x = -3 - i * 1.15 + since * 3.1;
            return {
              at: [x, -0.5 + (i % 3) * 0.45] as const,
              who: {
                ...someone(i + 20, 'child'),
                turn: 0.12,
                run: 1,
                step: ((x / TALL.child) * 2 * Math.PI) / strideOf({ run: 1, age: 'child' }),
                mood: 'smile' as const,
              },
            };
          }),
        ]);
      },
    },
  };
};

/** From one way to another, the short way round. */
function mixTurn(from: number, to: number, share: number): number {
  const off = ((((to - from + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return from + off * share;
}
