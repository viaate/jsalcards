/**
 * "In this town, the cat decides when school ends": the house cat that was taken for a bobcat, on the
 * song's beat. It has no locker, does no reading and comes for lunch; then the real one, through the
 * camera, on the paper, under the scanner and at home. Its words are the story's `inThisTown` block.
 *
 * Its students were sent home early, no snow closed it: the school's light is warm, and goes out.
 */
import { blinks, drawBlock, drawBox, pose, someone, strideOf } from './block.ts';
import type { Block } from './block.ts';
import { between, mix, rgb } from './blob.ts';
import type { V2, V3 } from './blob.ts';
import { add3, alive, blink, during, walkOn } from './bobcat.ts';
import { HALL, drawCounter, drawHall, drawScreen, drawTable, grainOf, lightWall, wallOf, wallRoom } from './cafeteria.ts'; // prettier-ignore
import { POSES, STRIDE, drawCat, onCat, toward, walking } from './cat.ts';
import type { Cat, Pose } from './cat.ts';
import { drawLetter, mark } from './letter.ts';
import { H, LAMP, PLAIN, W, arrive, chance, draft, flatRoom, gleam, glide, shape, sheet, stageAt } from './light.ts'; // prettier-ignore
import type { Stage as Place } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Point } from './play.ts';
import { PORCH, drawPorch } from './porch.ts';
import { drawScanner } from './scanner.ts';
import type { Stage, TownPlay, TownSet } from './town-play.ts';
import {
  LOCKER,
  drawBar,
  drawBoard,
  drawBook,
  drawClock,
  drawDesk,
  drawLocker,
  drawTray,
  tube,
  wall,
} from './town-school.ts';

const UP = Math.PI / 2;
const deg = Math.PI / 180;
const CHILD = 1.2;

type Who = Omit<Block, 'x' | 'y' | 'size'> & { readonly tall?: number };
/** People on a stage, the farthest first; `turn` 0 faces right, a quarter turn us. */
function people(
  { g, room }: Frame,
  on: Place,
  all: readonly { readonly at: Point; readonly who: Who }[],
): void {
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
}
const child = (seed: number): ReturnType<typeof someone> => someone(seed, 'child');

export const bobcat = ({ hub, axis, meter, clock, heart, name }: TownSet): TownPlay => {
  const { said } = clock;
  const [main, over] = [sheet(), sheet()];
  const { ink } = main;
  const grain = grainOf(chance);
  const cutOf = (line: number): number =>
    clock.shots.find(({ lines }) => lines[0] === line)?.from ?? 0;
  /** When she says a word, in seconds after the cut of its shot. */
  const after = (word: string, line: number): number => said(word, line) - cutOf(line);
  const stage = (more: Partial<Stage>): Stage => ({
    on: [0, 0], x: 180, y: 500, scale: 110, pitch: 78, bearing: 0, town: 0, ...more,
  }); // prettier-ignore
  const place = (frame: Frame, way = 0, grown = 1): Place => stageAt(frame, [0, 0], way * deg, 1, grown); // prettier-ignore
  /** The cat alone, with the light it throws. */
  const cat = ({ g, room }: Frame, one: Cat, light = 1): void => {
    main.clear();
    drawCat(ink, room, one);
    main.shine(g, light);
  };

  // ---- 0: it lies around the school, and lifts its head; then everyone may go.
  const coverWay = axis - 40;
  const GIANT = 208;
  const WAY: readonly V3[] = [[14, 78, 0], [36, 104, 0], [62, 138, 0], [92, 176, 0], [104, 232, 0], [84, 300, 0], [40, 380, 0]]; // prettier-ignore
  const lifted = (t: number, lifts: number): Pose => {
    // The tip of its tail taps the street, at its own pace.
    const tap = (k: number): number => {
      const f = ((((t - 0.12) * 0.95) % 1) + 1) % 1;
      return 0.2 * k * Math.sin(Math.PI * clamp(f / 0.62)) ** 2;
    };
    const { CURL } = POSES;
    return {
      ...CURL,
      spine: CURL.spine.map((v, i): V3 => [
        v[0],
        v[1],
        v[2] + (i === 6 ? 0.17 : i === 5 ? 0.08 : 0) * lifts,
      ]),
      head: add3(CURL.head, [0.02 * lifts, 0.03 * lifts, 0.28 * lifts]),
      yaw: (CURL.yaw ?? 0) + 0.07 * Math.sin(t * 1.1),
      nod: (CURL.nod ?? 0) - 0.05 * lifts,
      tip: mix(CURL.tip ?? 0, -0.06, lifts),
      tail: CURL.tail.map((v, i): V3 => [v[0], v[1], v[2] + tap(i === 4 ? 1 : i === 3 ? 0.42 : 0)]),
    };
  };

  // ---- 6: only the shadow, as large as the wall, through the camera.
  const seen = (frame: Frame, since: number, long: number): void => {
    const { g } = frame;
    g.fillStyle = '#030406';
    g.fillRect(0, 0, W, H);
    const on = place(frame, 1.5);
    const { back: end, high } = HALL;
    const lamp: V3 = [6, 20.5, 0.5];
    lightWall(g, on, { half: 60, back: end, high, x: 3, up: 15, wide: 58, color: PLAIN, much: 1.2 }); // prettier-ignore
    main.clear();
    drawHall(ink, on, 1, 60);
    const stops = long - 0.55;
    const go = clamp((since + 0.25) / (stops + 0.25));
    const far = mix(-13.5, 3.2, 1 - (1 - go) ** 1.5);
    const slows = 1 - smooth((since - stops + 0.3) / 0.35);
    const walk = walking((far + 15.5) / 7.4 / STRIDE.walk, 0.15, slows);
    const beast: Cat = {
      ...on.at(far, 8),
      size: 7.4 * on.scale,
      turn: on.turn(0.12),
      pose: { ...walk, yaw: -0.25 - 0.9 * arrive((since - stops) / 0.4), nod: 0.05 },
      ears: 0.12 * Math.sin(since * 2) ** 2,
    };
    over.clear();
    drawCat(over.ink, wallRoom(on, lamp, end), { ...beast, wild: 1, shadow: '#000' });
    g.save();
    g.beginPath();
    for (const [px, py] of wallOf(on, 60, end, high)) g.lineTo(px, py);
    g.closePath();
    g.clip();
    g.filter = 'blur(3px)';
    g.globalAlpha = 0.93;
    g.drawImage(over.ink.canvas, 0, 0);
    g.filter = 'none';
    g.restore();
    drawTable(ink, on, { x: -27, y: -14, long: 34, seen: 1 });
    drawTable(ink, on, { x: 21, y: -14, long: 34, seen: 1 });
    // What there is of itself: the tips of its ears behind the counter.
    drawCat(ink, frame.room, { ...beast, light: 0.7, glow: 0.5 });
    drawCounter(ink, on, 14, 1);
    // Through that camera there is no color.
    over.clear();
    over.ink.filter = 'grayscale(1)';
    over.ink.drawImage(ink.canvas, 0, 0);
    over.ink.filter = 'none';
    over.shine(g, 0.8);
    drawScreen(g, since + 24, { from: 0, seen: 1, grain, top: 392, foot: 1800 });
  };

  // ---- 9: the shelter's table: the scanner, the chip, and the light that shows what it is.
  const GROWN = 1.75;
  const found = (frame: Frame, since: number): void => {
    const { g } = frame;
    const reads = after("somebody's", 9);
    const truth = after('house cat', 9) - 0.12;
    g.fillStyle = '#030406';
    g.fillRect(0, 0, W, H);
    const on = place(frame, 1, GROWN);
    const rises = glide((since - truth) / 0.6);
    const [end, high, top] = [-17, 80, 11];
    const color = between(PLAIN, LAMP, 0.3 + 0.5 * rises);
    lightWall(g, on, {
      half: 60,
      back: end,
      high,
      x: 2,
      up: mix(20, 14, rises),
      wide: mix(40, 56, rises),
      color,
      much: mix(0.8, 1, rises),
    });
    const sits = glide((since - truth - 0.05) / 0.55);
    const { LIE, SIT } = POSES;
    const base = toward(LIE, SIT, sits);
    const size = mix(13.2, 11.4, sits);
    const one: Cat = {
      ...on.at(mix(-1.5, 0.5, sits), 0),
      size: size * on.scale,
      up: top / size,
      turn: on.turn(mix(0.34, 0.8, sits)),
      flip: true,
      pose: alive(
        { ...base, yaw: mix(-0.42, 0.55, sits), nod: 0.1 * sits, tip: 0.16 * smooth((since - truth - 0.7) / 0.25) }, // prettier-ignore
        since,
      ),
      eyes: mix(0.62, 1, smooth((since - truth) / 0.4)),
      pupils: mix(0.75, 0.4, rises),
      glow: mix(0.75, 1.35, rises),
    };
    const lamp: V3 = [mix(5.5, 17, rises), mix(25.5, 50, rises), mix(17, 40, rises)];
    over.clear();
    drawCat(over.ink, wallRoom(on, lamp, end), { ...one, wild: 1 - rises, shadow: '#000' });
    g.save();
    g.beginPath();
    for (const [px, py] of wallOf(on, 60, end, high)) g.lineTo(px, py);
    g.closePath();
    g.clip();
    g.filter = `blur(${mix(3, 6, rises).toFixed(1)}px)`;
    g.globalAlpha = mix(0.93, 0.6, rises);
    g.drawImage(over.ink.canvas, 0, 0);
    g.filter = 'none';
    g.restore();

    main.clear();
    g.save();
    for (let k = -60; k <= 60; k += 12) {
      ink.strokeStyle = rgb(PLAIN, 0.1);
      draft(ink, [on.p(k, end), on.p(k, 40)], 1.6);
    }
    ink.strokeStyle = rgb(PLAIN, 0.4);
    draft(ink, [on.p(-60, end), on.p(60, end)], 3);
    const [tw, td] = [21, 9.5];
    const plate = (h: number): [V2, V2, V2, V2] => [
      on.p(-tw, -td, h),
      on.p(tw, -td, h),
      on.p(tw, td, h),
      on.p(-tw, td, h),
    ];
    const w = on.wide * 0.22;
    ink.strokeStyle = rgb(PLAIN, 0.75);
    for (const s of [-1.6, 1.6]) draft(ink, [on.p(s, 0, top), on.p(s, 0, 0)], w * 1.1);
    draft(ink, [on.p(-8, 0, 0), on.p(8, 0, 0)], w * 1.6);
    const [t0, t1, t2, t3] = plate(top);
    const [, , u2, u3] = plate(top - 1.3);
    const face = ink.createLinearGradient(0, t0[1], 0, t3[1]);
    face.addColorStop(0, 'rgb(74 76 76)');
    face.addColorStop(1, 'rgb(38 40 42)');
    shape(ink, [t3, t2, u2, u3], 'rgb(15 17 19)');
    shape(ink, [t0, t1, t2, t3], face);
    ink.strokeStyle = rgb(PLAIN);
    draft(ink, [t0, t1, t2, t3], w, { closed: true });
    draft(ink, [t3, u3, u2, t2], w * 0.8);
    drawCat(ink, frame.room, one);
    main.shine(g);
    g.restore();

    over.clear();
    // The hand with the scanner: in, over the neck, and away.
    const slides = glide(since / Math.max(0.2, reads - 0.02));
    const leaves = smooth((since - truth - 0.02) / 0.32);
    if (leaves < 1) {
      const s = mix(1.6, 5.05, slides);
      const [sx, sy] = onCat(frame.room, one, s, -0.06, mix(0.12, 0.03, slides));
      drawScanner(over.ink, {
        x: sx + leaves * 900,
        y: sy + leaves * 420 + 4 * Math.sin(since * 5),
        size: 100,
        angle: mix(0.62, 0.42, slides),
        light: 1 - leaves,
        reads: smooth((since - reads) / 0.12),
        words: '',
      });
    }
    const lit = during(since, reads - 0.02, truth + 0.05, 0.14, 0.25);
    if (lit > 0) {
      const neck = onCat(frame.room, one, 5.05, -0.02, 0.03);
      gleam(over.ink, neck, 130, [255, 236, 190], 0.7 * lit);
      over.ink.save();
      over.ink.translate(...neck);
      over.ink.rotate(-0.5);
      over.ink.fillStyle = rgb([255, 252, 240], lit);
      over.ink.beginPath();
      over.ink.roundRect(-24, -8.5, 48, 17, 8.5);
      over.ink.fill();
      over.ink.restore();
      for (const k of [0, 1]) {
        const f = clamp((since - reads - k * 0.3) / 0.7);
        if (f <= 0 || f >= 1) continue;
        over.ink.strokeStyle = rgb([255, 226, 170], 0.85 * lit * (1 - f) ** 1.5);
        over.ink.lineWidth = 7 * (1 - f) + 1;
        over.ink.beginPath();
        over.ink.arc(...neck, 60 + 260 * f, 0, 7);
        over.ink.stroke();
      }
    }
    // "BOBCAT" comes off the wall, drops, and lies there.
    const f = clamp((since - truth - 0.2) / 0.62);
    const [mx, my] = on.p(-13.4, end, 15);
    const [fx, fy] = on.p(-9, 15, 0);
    const flat = smooth((f - 0.82) / 0.18);
    over.ink.save();
    over.ink.translate(mix(mx, fx, f), mix(my, fy, f * f) - 60 * Math.sin(Math.PI * clamp(f * 2.6)) * (f < 0.385 ? 1 : 0)); // prettier-ignore
    over.ink.scale(1, mix(1, 0.5, flat));
    over.ink.rotate(-0.16 + 0.7 * f * f);
    mark(over.ink, 'BOBCAT', mix(112, 128, f), mix(0.95, 0.6, flat), 'rgb(20 20 21)');
    over.ink.restore();
    over.shine(g, 0.9);
  };

  /** A soft push towards what the shot is about. */
  const near = (since: number, by = 1): number => 1 + 0.018 * by * since;

  return {
    0: {
      seat: ({ since }) => ({
        on: hub,
        x: 173,
        y: 462,
        zoom: 15.42 + 0.03 * since,
        pitch: 58,
        bearing: coverWay + 2.4 * since,
      }),
      captions: 0.4,
      sign: { x: 180, y: 180 },
      draw: (frame, { t, since }) => {
        const on = stageAt(frame, hub, (coverWay + 3) * deg, meter);
        const lifts = arrive((t - after('cat', 0) + 0.12) / 0.42);
        cat(frame, {
          ...on.at(-2, -16),
          size: GIANT * on.scale,
          turn: on.turn(0),
          pose: alive(lifted(t, lifts), t),
          ears: 0.42 * lifts * (1 - 0.6 * smooth((t - 1.6) / 0.3)),
          eyes: blink(t, [after('decides', 0) + 0.22]),
          pupils: mix(0.4, 0.75, lifts),
        });
        // Now they may go: one after another, out past its paws.
        const starts = after('decides', 0) + 0.34;
        const tall = 40;
        const stride = strideOf({ age: 'child' });
        people(
          frame,
          on,
          Array.from({ length: 9 }, (_, i) => ({ i, age: since - starts - i * 0.3 }))
            .filter(({ age }) => age > 0)
            .map(({ i, age }) => {
              const far = age * 78;
              const at = walkOn(WAY, far);
              return {
                at: [at.x, at.y] as const,
                who: {
                  ...child(i * 3 + 2),
                  tall,
                  turn: at.way,
                  walk: 1,
                  step: ((far / tall) * 2 * Math.PI) / stride,
                  light: smooth(age / 0.12),
                },
              };
            }),
        );
      },
    },

    // A hallway: every child has a locker.
    1: {
      stage: ({ since }) => stage({ y: 520, scale: 136 * near(since), bearing: -3 + 2.2 * since }),
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        const back = -1.05;
        main.clear();
        wall(ink, on, back, on.p(0, back, 0.9), 0.3);
        tube(ink, on, [-0.9, -0.3, 2.42], 1);
        tube(ink, on, [0.9, -0.3, 2.42], 1);
        drawClock(ink, on, [0, back, 2.2], 507 + since * 4);
        // One after another, on the beat and between.
        const opens = [0.2, 0.55, 0.95, 1.3];
        const gap = 0.46;
        for (const n of [0, 1, 2, 3]) {
          for (const side of [-1, 1]) {
            const x = side < 0 ? -gap - LOCKER.wide * (n + 1) : gap + LOCKER.wide * n;
            const mine = n === 0 ? (side < 0 ? 0 : 1) : n === 2 ? (side < 0 ? 2 : 3) : -1;
            const open = mine < 0 ? 0 : arrive((since - (opens[mine] ?? 9)) / 0.3);
            drawLocker(ink, on, x, back, open, n + (side < 0 ? 4 : 0));
          }
        }
        main.shine(g, 0.8);
        // Then they look round, at the one who has none.
        const looks = pose(since, after('no locker', 1) - 0.1, 0.3);
        const faces: readonly (readonly [x: number, seed: number, mine: number])[] = [
          [-1.12, 2, 0],
          [1.12, 4, 1],
          [-1.72, 7, 2],
          [1.86, 9, 3],
        ];
        people(
          frame,
          on,
          faces.map(([x, seed, mine]) => {
            const side = x < 0 ? 1 : -1;
            const from = -UP + side * 0.4;
            const to = UP - side * 0.75;
            return {
              at: [x, back + 0.56 + (mine > 1 ? 0.12 : 0)] as const,
              who: {
                ...child(seed),
                tall: 1.14,
                turn: mix(from, side > 0 ? to : to - 2 * Math.PI, looks),
                point: pose(since, (opens[mine] ?? 0) - 0.18, 0.18, 0.25),
                aim: 0.15,
                look: -side * 0.35 * looks,
                nod: 0.12 * looks,
                blink: blinks(seed, since),
              },
            };
          }),
        );
        cat(frame, {
          ...on.at(0, 0.42),
          size: 0.74 * on.scale,
          turn: on.turn(UP + 0.12),
          pose: alive({ ...POSES.SIT, yaw: -0.12, tip: 0.22 * pose(since, after('no locker', 1) + 0.25, 0.22) }, since), // prettier-ignore
          eyes: blink(since, [0.75, 2.25]),
          pupils: 0.6,
        });
      },
    },

    // A classroom: the book is a bed.
    2: {
      stage: ({ since }) => stage({ y: 560, scale: 182 * near(since), pitch: 66, bearing: 5 - 2 * since }), // prettier-ignore
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        const back = -1.5;
        main.clear();
        wall(ink, on, back, on.p(-0.2, back, 0.9), 0.28);
        drawBoard(ink, on, { x: 0, y: back, up: 1.52, long: 1.62, high: 0.56, written: 1 });
        main.shine(g, 0.7);
        const down_ = after('the reading', 2);
        const hand = pose(since, 0.3, 0.18, Math.max(0.3, down_ + 0.05 - 0.48));
        people(frame, on, [
          {
            at: [0.66, -0.5],
            who: {
              ...child(6),
              tall: 0.98,
              turn: UP + 0.25,
              look: 0.3,
              nod: 0.16 * (1 - hand),
              point: hand,
              aim: 1.12,
              side: -1.25,
              tilt: -0.1 * hand,
              mood: hand > 0.5 ? 'oh' : 'flat',
              blink: blinks(3, since),
            },
          },
        ]);
        main.clear();
        const up = 0.5;
        drawDesk(ink, on, { x: 0, y: 0.05, long: 1.66, deep: 0.92, up });
        drawBook(ink, on, { x: -0.2, y: 0.14, up, size: 0.5, turn: -0.06 });
        const down = glide((since - 0.1) / 0.6);
        const { LIE, STAND } = POSES;
        const lies: Pose = {
          ...LIE,
          yaw: 0.1,
          tip: 0.12,
          tail: LIE.tail.map((v, i): V3 => [v[0], v[1], v[2] + (i > 2 ? 0.05 * (1 + Math.sin(since * 4)) : 0)]), // prettier-ignore
        };
        const size = 0.52;
        drawCat(ink, frame.room, {
          ...on.at(-0.16, 0.02 + 0.05 * down),
          size: size * on.scale,
          up: (up + 0.035) / size,
          turn: on.turn(mix(2.55, 2.1, down)),
          pose: alive(toward({ ...STAND, yaw: 0.5, nod: -0.1 }, lies, down), since),
          eyes: mix(1, 0.55, smooth((since - 0.95) / 0.3)) * blink(since, [1.62]),
          pupils: 0.55,
        });
        main.shine(g);
      },
    },

    // The cafeteria, in plain light: heads turn after it, one after another.
    3: {
      stage: ({ since }) => stage({ y: 520, scale: 108 * near(since), pitch: 70, bearing: 2 - 2.5 * since }), // prettier-ignore
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        const back = -2.9;
        main.clear();
        wall(ink, on, back, on.p(0, back, 1.4), 0.36);
        for (const x of [-1.5, 0, 1.5]) tube(ink, on, [x, -1.6, 2.75], 0.8);
        main.shine(g, 0.7);
        const stops = Math.max(1.35, after('lunch', 3) + 0.12);
        const go = clamp((since + 0.12) / (stops + 0.12));
        const x = mix(-1.7, 0.18, go * (2 - go) * 0.45 + go * 0.55);
        const row = (y: number, seats: readonly number[], seed: number): void => {
          people(
            frame,
            on,
            seats.map((sx, i) => {
              // Their eyes stay on it once it has come near.
              const sees = smooth((x - sx + 1.15) / 0.35);
              const to = Math.atan2(0.55 - y, x - sx) - UP;
              return {
                at: [sx, y] as const,
                who: {
                  ...child(seed + i * 2),
                  sit: 1,
                  turn: UP,
                  // Its left is our right.
                  look: -clamp((to + 1.2) / 2.4) * 2.4 * sees + 1.2 * sees,
                  nod: 0.26 * (1 - sees),
                  blink: blinks(seed + i, since),
                },
              };
            }),
          );
          main.clear();
          drawDesk(ink, on, { x: 0, y: y + 0.42, long: 5.2, deep: 0.5, up: 0.46 });
          seats.forEach((sx) => {
            drawTray(ink, on, sx, y + 0.42, 0.46, 0.17);
          });
          main.shine(g, 0.7);
        };
        row(-2.2, [-1.75, -1.05, -0.35, 0.35, 1.05, 1.75], 31);
        row(-0.95, [-1.4, -0.7, 0, 0.7, 1.4], 12);
        main.clear();
        const up = 0.62;
        drawBar(ink, on, { y: 0.2, deep: 0.72, up });
        for (const tx of [-1.25, 1.1]) drawTray(ink, on, tx, 0.72, up, 0.2);
        const size = 0.64;
        const sits = glide((since - stops + 0.08) / 0.42);
        const slows = 1 - smooth((since - stops + 0.25) / 0.25);
        const walk = walking((x + 1.7) / size / 1.2, 0.4, slows, 1);
        drawCat(ink, frame.room, {
          ...on.at(x, 0.5),
          size: size * on.scale,
          up: up / size,
          turn: on.turn(mix(0.08, UP - 0.25, sits)),
          pose: alive(toward(walk, { ...POSES.SIT, yaw: -0.2 }, sits), since),
          eyes: blink(since, [stops + 0.62]),
          pupils: 0.5,
        });
        main.shine(g);
      },
    },

    // Two ears on the one light in the state, and down there it goes in.
    4: {
      draw: (frame, { since }) => {
        const { g, room, ground, scale } = frame;
        const [x, y] = room.cast(...ground(heart), 0);
        const far = 1 - smooth((since - 0.42) / 0.3);
        if (far > 0) {
          const r = 34;
          g.globalAlpha = far;
          for (const side of [-1, 1]) {
            const ear: V2[] = [
              [x + side * r * 0.2, y - r * 0.85],
              [x + side * r * 0.98, y - r * 2.15],
              [x + side * r * 1.12, y - r * 0.2],
            ];
            shape(g, ear, 'rgb(255 214 150)');
            g.strokeStyle = 'rgb(255 244 220)';
            draft(g, ear, 4, { closed: true });
          }
          g.globalAlpha = 1;
        }
        const on = stageAt(frame, hub, (axis + 28) * deg, meter);
        const starts = 1.7;
        const go = smooth((since - starts) / 0.25);
        if (go > 0 && scale > 0) {
          const line: readonly V3[] = [[-150, 118, 0], [-90, 104, 0], [-40, 94, 0], [4, 88, 0]]; // prettier-ignore
          const run = Math.min(157, (since - starts) * 76);
          const at = walkOn(line, run);
          const size = 25;
          // At the door it sits down and looks round at us.
          const sits = glide((since - starts - 1.98) / 0.42);
          const walk = walking(run / size / STRIDE.trot, 1, 1 - smooth((run - 140) / 17), 1);
          cat(frame, {
            ...on.at(at.x, at.y),
            size: size * on.scale,
            turn: on.turn(mix(at.way, UP - 0.55, sits)),
            pose: alive(toward(walk, POSES.SIT, sits), since),
            light: go,
            glow: 1.2,
          });
        }
      },
    },

    6: {
      stage: () => stage({ y: 548, scale: 3.72, pitch: 63 }),
      captions: 0.36,
      draw: (frame, { since, shot }) => {
        seen(frame, since, shot.to - shot.from);
      },
    },

    // The paper, and two stamps.
    7: {
      stage: ({ since }) => stage({ y: 572, scale: 3.86 * near(since), pitch: 62, bearing: -8 + 3 * since }), // prettier-ignore
      captions: 0.3,
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        gleam(g, on.p(0, 0, 40), 700, PLAIN, 0.14);
        main.clear();
        const first = after('bobcat', 7) + 0.06;
        drawLetter(ink, on, since, {
          high: 86,
          up: mix(0.86, 1, arrive(since / 0.3)),
          from: -0.5,
          title: 'From the principal',
          stamps: [
            { x: 0.27, y: 0.725, at: first, tilt: -0.2, word: 'BOBCAT', by: 'Animal control' },
            { x: 0.73, y: 0.725, at: Math.min(first + 0.62, 2.2), tilt: 0.14, word: 'BOBCAT', by: 'Game Commission' }, // prettier-ignore
          ],
        });
        main.shine(g, 0.85);
      },
    },

    // Everyone home early; one has to come back.
    8: {
      seat: ({ since }) => ({
        on: hub,
        x: 212,
        y: 404,
        zoom: 16.72 + 0.03 * since,
        pitch: 58,
        bearing: axis + 4 + 2 * since,
      }),
      school: ({ since }) => 1 - 0.72 * smooth((since - 1.45) / 0.5),
      draw: (frame, { since }) => {
        const { g, room } = frame;
        const on = stageAt(frame, hub, axis * deg, meter);
        const tall = 31;
        // Out of the door, down to the street, along it, and round the corner towards us.
        const line: readonly V3[] = [[30, 60, 0], [20, 76, 0], [-6, 84, 0], [-44, 84, 0], [-76, 90, 0], [-86, 122, 0], [-90, 190, 0], [-96, 270, 0]]; // prettier-ignore
        const stride = strideOf({ run: 1, age: 'child' });
        const speed = 94;
        const out = (i: number, t: number): number => (t + 0.8 - i * 0.28) * speed;
        people(
          frame,
          on,
          Array.from({ length: 7 }, (_, i) => ({ i, far: out(i, since) }))
            .filter(({ far }) => far > 0)
            .map(({ i, far }) => {
              const at = walkOn(line, far);
              return {
                at: [at.x, at.y + 4 * (chance(i, 9) - 0.5)] as const,
                who: {
                  ...child(i * 2 + 40),
                  tall,
                  turn: at.way,
                  run: 1,
                  step: ((far / tall) * 2 * Math.PI) / stride,
                  light: smooth(far / 7),
                },
              };
            }),
        );
        // The last one: gone, back for the bag, and gone again.
        const [turns, there] = [1.42, 2.0];
        const bag: Point = [44, 66];
        const gone = walkOn(line, out(7, turns));
        const has = since >= there + 0.08;
        const far = out(7, since);
        if (!has) {
          drawBox(
            g,
            room,
            {
              ...on.at(...bag),
              size: [5 * on.scale, 9.5 * on.scale, 10 * on.scale],
              turn: on.turn(UP - 0.35),
              wear: 'coral',
            },
            tall * on.scale,
          );
        }
        if (far <= 0) return;
        const share = clamp((since - turns) / (there - turns));
        const home = walkOn(line, far);
        const way = Math.atan2(bag[1] - gone.y, bag[0] - 9 - gone.x);
        const after_ = Math.max(0, since - there - 0.14) * speed;
        const at: Point =
          since < turns
            ? [home.x, home.y]
            : [mix(gone.x, bag[0] - 9, share) - after_, mix(gone.y, bag[1] + 3, share) + after_ * 0.25]; // prettier-ignore
        const round = smooth((since - turns + 0.1) / 0.2);
        const again = smooth((since - there - 0.02) / 0.2);
        const stands = during(since, there - 0.05, there + 0.12, 0.08, 0.08);
        people(frame, on, [
          {
            at,
            who: {
              kind: 1,
              age: 'child',
              shirt: 'yellow',
              hat: 'beanie',
              hatWear: 'rose',
              ...(has ? { bag: 'coral' as const } : {}),
              tall,
              turn: mix(
                mix(gone.way, way + 2 * Math.PI, round),
                Math.PI - 0.25 + 2 * Math.PI,
                again,
              ),
              run: 1 - stands,
              lean: 0.5 * stands,
              step: (((far * (since < turns ? 1 : 0) + (since < turns ? 0 : out(7, turns) + share * 70 + after_)) / tall) * 2 * Math.PI) / stride, // prettier-ignore
              light: smooth(far / 7),
            },
          },
        ]);
      },
    },

    9: {
      stage: ({ since }) => stage({ y: 520, scale: 4.4 * near(since), pitch: 63, bearing: 1 - since }), // prettier-ignore
      captions: 0.32,
      draw: (frame, { since }) => {
        found(frame, since);
      },
    },

    // Home, and the book.
    10: {
      stage: ({ since }) => stage({ x: 172, y: 520, scale: 10.5 * near(since), pitch: 66, bearing: 15 - 2.5 * since, town: 0.8 }), // prettier-ignore
      draw: (frame, { since }) => {
        const { g } = frame;
        const on = place(frame);
        const { p } = on;
        const SIZE = 6.2;
        const { up, door, high } = PORCH;
        const run = clamp((since + 0.25) / 1.05);
        const line: readonly V3[] = [[7, 33, 0], [3, 25, 0], [0.5, 16, 0], [0, 6, 0], [0, -4.6, 0]]; // prettier-ignore
        const far = 38.7 * (1 - (1 - run) ** 1.3);
        const at = walkOn(line, far);
        const step = smooth((far - 14) / 8);
        const down = glide((since - 0.92) / 0.42);
        const turns = glide((since - 0.78) / 0.42);
        const lies: Pose = { ...POSES.LIE, yaw: 0.1, tip: 0.1 };
        const one: Cat = {
          ...on.at(at.x, at.y),
          size: SIZE * on.scale,
          up: (up * step + 0.3 * down) / SIZE,
          // Round on the spot, till it looks out at us.
          turn: on.turn(at.way + (Math.PI + 0.35) * turns),
          pose: alive(toward(walking(far / SIZE / STRIDE.trot, 1, 1 - smooth((run - 0.8) / 0.2), 1), lies, down), since), // prettier-ignore
          eyes: mix(1, 0.62, down) * blink(since, [2.15]),
          glow: 1.1,
        };
        main.clear();
        drawPorch(ink, g, on, { drawn: 1, open: 1, light: 1 }, () => {
          // What is behind the door: a hall, a lamp in it, and the book on its floor.
          const hole = [p(-door, 0, up), p(door, 0, up), p(door, 0, up + high), p(-door, 0, up + high)]; // prettier-ignore
          ink.save();
          ink.beginPath();
          for (const [x, y] of hole) ink.lineTo(x, y);
          ink.closePath();
          ink.clip();
          const end = -9;
          const back = ink.createLinearGradient(...p(0, end, up + high), ...p(0, end, up));
          back.addColorStop(0, 'rgb(196 122 58)');
          back.addColorStop(1, 'rgb(126 70 34)');
          shape(ink, [p(-9, end, up), p(9, end, up), p(9, end, up + 20), p(-9, end, up + 20)], back); // prettier-ignore
          shape(ink, [p(-9, end, up), p(9, end, up), p(9, 0, up), p(-9, 0, up)], 'rgb(92 50 26)'); // prettier-ignore
          ink.strokeStyle = 'rgb(255 196 132 / 0.7)';
          draft(ink, [p(-9, end, up), p(9, end, up)], 3);
          gleam(ink, p(0, end, up + 11), 170, LAMP, 0.55);
          drawBook(ink, on, { x: 0, y: -3, up: up + 0.1, size: 4.1 });
          ink.restore();
        });
        main.shine(g);
        people(frame, on, [
          {
            at: [8.8, 7.2],
            who: {
              ...someone(5),
              tall: 11.6,
              sit: 1,
              floor: true,
              turn: UP + 0.7,
              hop: up / 11.6,
              carry: pose(since, 0.12, 0.2, 0.55),
              look: 0.55,
              nod: 0.15,
              mood: 'smile',
              blink: blinks(4, since),
            },
          },
        ]);
        cat(frame, one);
      },
    },

    // Asleep on our name; last it lifts its head, as in the first picture.
    11: {
      draw: () => undefined,
      over: ({ g }, { since, left }) => {
        main.clear();
        const SIZE = 150;
        const wakes = arrive((0.55 - left) / 0.4);
        const breath = Math.sin(since * 2.4);
        const { LIE } = POSES;
        const asleep: Pose = {
          ...LIE,
          spine: LIE.spine.map((v, i): V3 => [
            v[0],
            v[1],
            v[2] + (i > 0 && i < 5 ? 0.012 * breath : 0) - (i > 4 ? 0.12 * (1 - wakes) : 0),
          ]),
          head: add3(LIE.head, [0.1 * (1 - wakes), 0, -0.36 * (1 - wakes)]),
          yaw: mix(-0.35, -0.7, wakes),
          nod: mix(-0.25, 0, wakes),
          tail: [
            [-0.94, 0.02, 0.1],
            [-1.1, -0.08, 0.02],
            [-1.16, -0.12, -0.16],
            [-1.15 + 0.04 * Math.sin(since * 2.1), -0.12, -0.36],
            [-1.2 + 0.1 * Math.sin(since * 2.1 - 0.6), -0.12, -0.52],
          ],
        };
        drawCat(ink, flatRoom(0.2), {
          x: name.right * 3 - 152,
          y: 0,
          up: -(name.top * 3 + 6) / SIZE,
          size: SIZE,
          turn: 0.3,
          pose: asleep,
          ears: 0.5 * during(since, 1.7, 1.85, 0.1, 0.2),
          eyes: wakes,
        });
        main.shine(g);
      },
    },
  };
};
