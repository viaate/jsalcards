/**
 * "The Olympics took the school": Lake Placid, New York, 1980. The high school was the press center of
 * the Winter Games, and its pupils had five weeks off (stories.json has the sources). The slalom at
 * recess, the torch, the curling and the gold are jokes, and look like it: they happen in a school of
 * light, never on the map.
 */
import { mercator } from '../camera.ts';
import type { Now, TownClock } from '../town-time.ts';
import { mix, rgb } from './blob.ts';
import type { V2, V3 } from './blob.ts';
import { blinks, drawBlock, handsOf, pose, someone, strideOf } from './block.ts';
import type { Block } from './block.ts';
import type { Room } from './hen.ts';
import { H, LAMP, W, arrive, chance, draft, gleam, glide, shape, sheet, stageAt } from './light.ts';
import type { Stage as Place } from './light.ts';
import type { Face } from './lion-class.ts';
import { clamp, smooth } from './look.ts';
import {
  BRONZE,
  GOLD,
  PAGE,
  SILVER,
  drawAngel,
  drawBedTruck,
  drawBoardTo,
  drawBow,
  drawBroomHead,
  drawBrush,
  drawCrossed,
  drawGate,
  drawGift,
  drawMedal,
  drawMopBucket,
  drawPage,
  drawPupilDesk,
  drawSlide,
  drawStep,
  drawStick,
  drawTarget,
  drawTorch,
  drawTree,
  drawTurning,
  drawTypewriter,
  drawWeek,
  slideAt,
} from './olympic-things.ts';
import type { Frame, Point, Seat } from './play.ts';
import { drawSnowfall } from './snowfall.ts';
import type { RGB } from './stand.ts';
import { sightOf } from './town-ground.ts';
import { COUNTRY, NORTH } from './town-play.ts';
import type { Stage, TownPlay, TownSet } from './town-play.ts';
import { LOCKER, drawLocker, pane } from './town-school.ts';
import {
  JUMP,
  drawJump,
  drawJumper,
  drawPuff,
  drawRidges,
  flightAt,
  posed,
  waysOf,
} from './winter-games.ts';

const WOOD: RGB = [255, 190, 122];
const UP = Math.PI / 2;
const deg = Math.PI / 180;

type Who = Omit<Block, 'x' | 'y' | 'size'> & { readonly tall: number };

/** Who comes off the jump: each their own colors, and one after another. */
const JUMPERS = [
  { shirt: 'coral', pants: 'dark', hat: 'beanie', hatWear: 'yellow', scarf: 'yellow', kind: 0, skis: 'yellow' }, // prettier-ignore
  { shirt: 'sage', pants: 'dark', hat: 'beanie', hatWear: 'coral', scarf: 'coral', kind: 2, skis: 'coral' }, // prettier-ignore
  { shirt: 'rose', pants: 'dark', hat: 'beanie', hatWear: 'cream', scarf: 'cream', kind: 1, skis: 'cream' }, // prettier-ignore
] as const;
/** Seconds from the top to the end of the jump, in the air, and from one of them to the next. */
export const RUN = { slides: 1.0, flies: 1.3, every: 1.42 } as const;

/** How far along somebody is `since` seconds after the start at the top, and in what of the three. */
export function runAt(since: number): number {
  const { slides, flies } = RUN;
  if (since < slides) {
    const u = clamp(since / slides);
    return mix(JUMP.top, JUMP.table, u ** 1.7);
  }
  const speed = (JUMP.land - JUMP.table) / flies;
  const air = since - slides;
  return air < flies ? JUMP.table + speed * air : JUMP.land + speed * 0.9 * (air - flies);
}

/** When what she says happens, in seconds of the video. */
export function momentsOf({ said }: Pick<TownClock, 'said'>) {
  return {
    torch: said('torch', 2),
    curls: said('curling', 3),
    classrooms: said('classrooms', 6),
    five: said('five weeks', 7),
    two: said('two days', 8),
    paper: said('the paper', 8),
    gold: said('gold', 9),
  };
}

export const olympics = ({ hub, axis, meter, clock, name }: TownSet): TownPlay => {
  const { said } = clock;
  const at = momentsOf(clock);
  const main = sheet();
  const { ink } = main;
  const lit = (g: CanvasRenderingContext2D, much: number, draw: () => void, all = 1): void => {
    main.clear();
    draw();
    main.shine(g, much, all);
  };
  const people = (
    { room, g }: Frame,
    on: Place,
    all: readonly { readonly at: Point; readonly who: Who }[],
  ): void => {
    [...all]
      .sort((a, b) => on.deep(...b.at) - on.deep(...a.at))
      .forEach(({ at, who: { tall, ...who } }) => {
        drawBlock(g, room, { ...who, ...on.at(...at), turn: on.turn(who.turn), size: tall * on.scale }); // prettier-ignore
      });
  };

  // ---- 0: the jump on the school's roof.
  /** The town's sign and the words under it: no flake falls before them. */
  const BOARDS = [[168, 392, 924, 664], [120, 700, 960, 820]] as const; // prettier-ignore
  const WAY = axis - 24;
  const opening = (since: number): Seat => ({
    on: hub,
    x: 138 + 1.5 * since,
    y: 438,
    zoom: 16.06 + 0.03 * since,
    pitch: 63,
    bearing: WAY + 1.1 * since,
  });
  /** The jump goes to our right and towards us. */
  const DOWN = 47 * deg;
  const along = (s: number): Point => [s * Math.cos(DOWN), s * Math.sin(DOWN)];
  /** How long ago the one who is in the air in the first frame has started. */
  const AHEAD = RUN.slides + 0.46;
  const TALL = 60;
  const jumper = (frame: Frame, on: Place, i: number, t: number): void => {
    const since = t + AHEAD - i * RUN.every;
    if (since < -0.6) return;
    const who = JUMPERS[i % JUMPERS.length] ?? JUMPERS[0];
    const { skis, ...wears } = who;
    const s = runAt(Math.max(0, since));
    const { slides, flies } = RUN;
    const air = clamp((since - slides) / flies);
    const lands = since - slides - flies;
    const flying = smooth((since - slides) / 0.2) * (1 - smooth((lands + 0.12) / 0.16));
    const down = smooth((lands + 0.06) / 0.1);
    const crouch = (since < slides ? 0.62 : 0.62 * (1 - smooth((since - slides + 0.05) / 0.12))) + 0.5 * down * (1 - smooth((lands - 0.2) / 0.4)); // prettier-ignore
    // The slope under the skis.
    const [h0, h1] = [flightAt(s - 1.5), flightAt(s + 1.5)];
    const slope = lands > -0.05 ? 0 : Math.atan2(h1 - h0, 3);
    const [x, y] = along(s);
    drawJumper(frame.g, frame.room, {
      at: on.spot(x, y, flightAt(s) + 1.2),
      turn: on.turn(DOWN),
      size: TALL * on.scale,
      lean: mix(-slope * 0.6 * (1 - down), 0.86, flying) + 0.12 * down,
      tips: mix(slope, 0.24 - 0.12 * air, flying),
      who: {
        ...wears,
        age: 'grown',
        sit: crouch,
        lean: 0.9 * crouch,
        cheer: smooth((lands - 0.22) / 0.2),
        nod: -1.05 * flying - 0.3 * crouch,
        mood: lands > 0.1 ? 'smile' : 'flat',
      },
      skis,
      wind: since < 0 ? 0.2 : 1,
      t: t + i,
    });
    const [lx, ly] = along(JUMP.land);
    drawPuff(frame.g, on, [lx, ly], lands, 34);
  };
  const LINE = [
    [-73, 110, 3],
    [-47, 116, 8],
    [-21, 121, 5],
    [5, 125, 12],
    [31, 129, 1],
  ] as const;
  /** The one in the air in the first frame: alone, and where he is in the picture. */
  const hero = (frame: Frame, t: number): void => {
    jumper(frame, stageAt(frame, hub, WAY * deg, meter), 0, t);
  };
  const heroAt = (frame: Frame): V2 => {
    const s = runAt(AHEAD);
    return stageAt(frame, hub, WAY * deg, meter).p(...along(s), flightAt(s));
  };
  const jumping = (frame: Frame, t: number, { hero: too = true, much = 1 } = {}): void => {
    const { g } = frame;
    const on = stageAt(frame, hub, WAY * deg, meter);
    gleam(g, on.p(0, 10, 0), on.wide * 150, LAMP, 0.3);
    lit(
      g,
      0.6,
      () => {
        drawJump(ink, on, { way: DOWN, base: 11, t });
      },
      much,
    );
    // All heads go with the one in the air.
    const flown = (t + AHEAD - RUN.slides) / RUN.every;
    const now = Math.max(0, Math.floor(flown));
    const next = smooth(((flown - now) * RUN.every - RUN.flies * 0.92) / 0.3);
    const placeOf = (i: number): V2 => {
      const s = Math.max(JUMP.table - 30, runAt(t + AHEAD - i * RUN.every));
      return on.p(...along(Math.min(s, JUMP.land + 40)), flightAt(s));
    };
    const [a, b] = [placeOf(now), placeOf(now + 1)];
    const sees: V2 = [mix(a[0], b[0], next), mix(a[1], b[1], next)];
    for (const i of [2, 1, 0]) if (t + AHEAD - i * RUN.every < RUN.slides) jumper(frame, on, i, t);
    people(
      frame,
      on,
      LINE.map(([x, y, seed], i) => {
        const turn = 0.95;
        const [hx, hy] = on.p(x, y, 34);
        // As it is seen from here: we want their faces.
        const to = UP - 1.3 * Math.tanh((sees[0] - hx) / 420);
        const own = someone(seed, 'child');
        return {
          at: [x, y] as const,
          who: {
            ...own,
            bag: own.bag ?? 'rust',
            tall: 42,
            turn,
            look: turn - to,
            nod: -0.12 - 0.34 * smooth((hy - sees[1]) / 260),
            hop: 0.03 * Math.abs(Math.sin(t * 6 + i)),
            mood: chance(i, 4) > 0.5 ? ('oh' as const) : ('smile' as const),
            blink: blinks(seed, t),
          },
        };
      }),
    );
    for (const i of [2, 1, 0]) {
      if (i === 0 && !too) continue;
      if (t + AHEAD - i * RUN.every >= RUN.slides) jumper(frame, on, i, t);
    }
  };

  // ---- 1: down the slide, one after another.
  /** Seconds from its top to its end, and from one of them to the next. */
  const SLIDES = { long: 0.98, every: 0.4 };
  const DOWNHILL = [
    { shirt: 'coral', hatWear: 'yellow', scarf: 'yellow', kind: 0, skis: 'yellow' },
    { shirt: 'sage', hatWear: 'cream', scarf: 'coral', kind: 3, skis: 'coral' },
    { shirt: 'yellow', hatWear: 'rose', scarf: 'cream', kind: 2, skis: 'rose' },
    { shirt: 'rust', hatWear: 'coral', scarf: 'yellow', kind: 1, skis: 'cream' },
  ] as const;
  const GATES = [0.2, 0.4, 0.6, 0.8] as const;
  const weaves = (u: number): number => 0.3 * Math.sin((u - 0.2) * Math.PI * 5 + Math.PI / 2);
  const playground = (frame: Frame, since: number, t: number): void => {
    const { g } = frame;
    const on = place(frame);
    drawRidges(g, 900, 1);
    // Snow under it, with a lamp on it.
    g.save();
    g.translate(...on.p(0.2, 0.6));
    g.scale(1, 0.42);
    gleam(g, [0, 0], on.wide * 3.6, [255, 236, 208], 0.55);
    g.restore();
    const rides: { u: number; draw: () => void }[] = [];
    for (let i = -3; i < 5; i++) {
      const s = (since - i * SLIDES.every + 0.12) / SLIDES.long;
      if (s < 0 || s > 1.75) continue;
      const u = 0.02 + 0.55 * s + 0.43 * s * s;
      const who = DOWNHILL[(i + 8) % DOWNHILL.length] ?? DOWNHILL[0];
      const { skis, ...wears } = who;
      const [x, y, up] = slideAt(u, weaves(u));
      const [bx, by, bup] = slideAt(u + 0.02, weaves(u + 0.02));
      const slope = Math.atan2(bup - up, Math.hypot(bx - x, by - y));
      rides.push({
        u,
        draw: () => {
          drawJumper(ink, frame.room, {
            at: on.spot(x, y, up + 0.05),
            turn: on.turn(Math.atan2(by - y, bx - x)),
            size: 1.3 * on.scale,
            lean: -slope * 0.8,
            tips: slope,
            skis,
            wind: 1,
            straight: true,
            t: t + i,
            who: {
              ...wears,
              pants: 'dark',
              hat: 'beanie',
              age: 'child',
              sit: 0.72,
              lean: 0.72,
              carry: 0.9,
              nod: -0.62,
              mood: i % 2 === 0 ? 'smile' : 'oh',
            },
          });
        },
      });
    }
    lit(g, 0.5, () => {
      drawSlide(ink, on, 'back', t);
      const gates = GATES.map((u, i) => {
        const near = rides.map((one) => one.u - u).filter((far) => far > 0);
        const last = near.length === 0 ? 9 : Math.min(...near);
        const hit = smooth(last / 0.03) * (1 - smooth((last - 0.05) / 0.22));
        return { u: u + 0.004, draw: () => { drawGate(ink, on, u, i % 2 === 0 ? -0.6 : 0.6, i, hit); } }; // prettier-ignore
      });
      const all = [...rides, ...gates].sort((a, b) => a.u - b.u);
      for (const one of all) if (one.u < 1) one.draw();
      drawSlide(ink, on, 'front', t);
      for (const one of all) if (one.u >= 1) one.draw();
    });
    // The snow that their skis throw up at the end.
    for (const { u } of rides) if (u > 1) drawPuff(g, on, [slideAt(u - 0.05)[0], slideAt(u - 0.05)[1]], (u - 1) * 0.75, 0.75); // prettier-ignore
    drawSnowfall(g, t + 2, { count: 70, wind: 60, boards: [[120, 400, 960, 510]] });
  };

  // ---- 2 and 9: the school's hallway.
  const BACK = -1.35;
  const TALL_KID = 1.36;
  /** Lockers along the wall, from one meter to another, and what light there is on them. */
  const hallway = (
    g: CanvasRenderingContext2D,
    on: Place,
    [from, to]: Point,
    light: { readonly at: V2; readonly r: number; readonly much: number },
    rest: number,
    more: () => void = () => undefined,
  ): void => {
    main.clear();
    const wide = on.wide;
    shape(ink, [on.p(from, BACK), on.p(to, BACK), on.p(to, BACK, 4.6), on.p(from, BACK, 4.6)], 'rgb(20 16 15)'); // prettier-ignore
    for (let i = Math.floor(from / LOCKER.wide); i * LOCKER.wide < to; i++) {
      drawLocker(ink, on, i * LOCKER.wide, BACK, 0, i);
    }
    ink.strokeStyle = 'rgb(255 206 150)';
    draft(ink, [on.p(from, BACK, 1.56), on.p(to, BACK, 1.56)], wide * 0.016);
    draft(ink, [on.p(from, BACK), on.p(to, BACK)], wide * 0.014);
    more();
    // Only what the light falls on is seen.
    ink.globalCompositeOperation = 'destination-in';
    const fall = ink.createRadialGradient(...light.at, 0, ...light.at, light.r);
    fall.addColorStop(0, `rgb(0 0 0 / ${light.much.toFixed(3)})`);
    fall.addColorStop(0.35, `rgb(0 0 0 / ${mix(rest, light.much, 0.62).toFixed(3)})`);
    fall.addColorStop(1, `rgb(0 0 0 / ${rest.toFixed(3)})`);
    ink.fillStyle = fall;
    ink.fillRect(0, 0, W, H);
    ink.globalCompositeOperation = 'source-over';
    main.shine(g, 0.4);
  };
  /** The one with the torch, and the one who has waited for it. */
  const RUNNER = { age: 'child', kind: 0, shirt: 'coral', pants: 'dark', hair: 'long', hatWear: 'yellow', bag: 'yellow' } as const; // prettier-ignore
  const WAITS = { age: 'child', kind: 2, shirt: 'sage', pants: 'rust', hair: 'short', hat: 'cap', hatWear: 'cream' } as const; // prettier-ignore
  const SPEED = 3.3;
  const relayAt = ({ since, shot }: Now) => {
    const before = since - (at.torch + 0.14 - shot.from);
    const MEET = -0.42;
    const stops = 0.34;
    // The first one runs, and comes to a stop just behind the other.
    const x1 = before < 0 ? MEET + SPEED * before : MEET + SPEED * stops * 0.33 * (1 - (1 - clamp(before / stops)) ** 3); // prettier-ignore
    const gone = before - 0.12;
    const x2 = 0.5 + (gone > 0 ? SPEED * 1.12 * (gone < 0.22 ? (gone * gone) / 0.44 : gone - 0.11) : 0); // prettier-ignore
    return {
      before,
      gone,
      x1,
      x2,
      goes1: 1 - smooth(before / (stops * 0.8)),
      goes2: smooth(gone / 0.16),
      cam: mix(x1 + 0.5, 0.2 + 0.7 * smooth((before - 0.1) / 1.0), smooth((before + 0.5) / 0.55)), // prettier-ignore
    };
  };
  const relay = (frame: Frame, now: Now): void => {
    const { t } = now;
    const { before, gone, x1, x2, goes1, goes2, cam } = relayAt(now);
    const { g, room } = frame;
    const on = stageAt(frame, [0, 0], 0, 1);
    const strides = (x: number): number => ((x / TALL_KID) * 2 * Math.PI) / strideOf({ run: 1, age: 'child' }); // prettier-ignore
    const dance = Math.sin(t * 15);
    const first: Block = {
      ...RUNNER,
      ...on.at(x1, 0.12),
      size: TALL_KID * on.scale,
      turn: on.turn(0),
      step: strides(x1),
      run: goes1,
      point: 1 - 0.9 * smooth((before - 0.05) / 0.25),
      aim: 0.16,
      look: -0.3,
      lean: 0.42 * smooth((before - 0.3) / 0.3) + 0.05 * Math.sin(t * 9) * (1 - goes1),
      mood: before > 0.1 ? 'oh' : 'smile',
      blink: blinks(3, t),
    };
    const takes = smooth((before + 0.2) / 0.18);
    const turns = smooth((before + 0.02) / 0.16);
    const second: Block = {
      ...WAITS,
      ...on.at(x2 + (gone < 0 ? 0.018 * dance : 0), 0.02),
      size: TALL_KID * on.scale,
      turn: on.turn(mix(UP, 0, turns)),
      step: strides(x2 - 0.5),
      run: goes2,
      hop: gone < 0 ? 0.03 * Math.abs(dance) : 0,
      point: takes,
      aim: mix(0.3, 0.16, turns),
      side: mix(-1.15, 0, turns),
      carry: 0.2 * (1 - takes),
      look: mix(-0.95, -0.3, turns),
      tilt: 0.09 * dance * (1 - turns),
      mood: turns > 0.5 ? 'smile' : 'oh',
      blink: blinks(8, t),
    };
    const [from, to] = [handsOf(room, first).right, handsOf(room, second).right];
    const over = smooth((before + 0.07) / 0.12);
    const hand: V2 = [mix(from[0], to[0], over), mix(from[1], to[1], over)];
    const high = 0.42 * on.wide;
    const wind = mix(goes1, goes2, over);
    const tip: V2 = [hand[0] - 20 * wind, hand[1] - high * 0.95];
    hallway(g, on, [cam - 3, cam + 3], { at: tip, r: on.wide * 1.75, much: 1 }, 0.24, () => {
      // Where all of this goes to.
      drawBoardTo(ink, on, [1.42, BACK + 0.02, 1.92], 'RESTROOM');
    });
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.translate(hand[0], on.p(0, 0.1)[1]);
    g.scale(1, 0.2);
    gleam(g, [0, 0], on.wide * 1.5, [255, 176, 96], 0.55);
    g.restore();
    lit(g, 0.36, () => {
      if (gone < 0.02) drawCrossed(ink, room, second);
      else drawBlock(ink, room, second);
      drawBlock(ink, room, first);
      drawTorch(ink, hand, high, t, { tilt: 0.2 + 0.42 * wind, wind: 0.42 * wind, tag: 'HALL PASS' }); // prettier-ignore
    });
  };

  // ---- 3: the janitor, and a stone of a kind.
  const JANITOR = { age: 'grown', kind: 1, shirt: 'sage', pants: 'rust', hair: 'short', hat: 'cap', hatWear: 'sage' } as const; // prettier-ignore
  const HOUSE: V2 = [0.12, 0.95];
  const curling = (frame: Frame, { since, t, shot }: Now): void => {
    const { g, room } = frame;
    const on = place(frame);
    const ends = at.curls + 0.42 - shot.from;
    const k = clamp(since / ends);
    // It loses its speed as a stone does, and then it stands.
    const far = 3.5 * (1 - k) ** 1.7;
    const way = 62 * deg;
    const from = (much: number, aside = 0): V2 => [
      HOUSE[0] - Math.cos(way) * much - Math.sin(way) * aside,
      HOUSE[1] - Math.sin(way) * much + Math.cos(way) * aside,
    ];
    const stone = from(far);
    // The floor: long boards of light, down the hall, so shiny that things stand in it twice.
    const floor = [on.p(-3.4, -9), on.p(3.4, -9), on.p(3.4, 3.4), on.p(-3.4, 3.4)];
    const [, y0] = on.p(0, -9);
    const [, y1] = on.p(0, 3.4);
    const fall = g.createLinearGradient(0, y0, 0, y1);
    fall.addColorStop(0, 'rgb(10 9 9)');
    fall.addColorStop(0.3, 'rgb(58 48 41)');
    fall.addColorStop(0.62, 'rgb(48 40 34)');
    fall.addColorStop(1, 'rgb(16 14 14)');
    shape(g, floor, fall);
    g.strokeStyle = 'rgb(255 222 176 / 0.13)';
    for (let r = -3.2; r <= 3.2; r += 0.8) draft(g, [on.p(r, -9), on.p(r, 3.4)], 3);
    for (let d = -6.6; d <= 3; d += 0.8) draft(g, [on.p(-3.4, d), on.p(3.4, d)], 3);
    lit(g, 0.32, () => {
      drawTarget(ink, on, HOUSE, 0.92);
    });
    // The wet way behind it.
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = 'rgb(255 236 204 / 0.12)';
    draft(g, [on.p(...from(8)), on.p(...stone)], on.wide * 0.34);
    g.strokeStyle = 'rgb(255 244 222 / 0.16)';
    draft(g, [on.p(...from(8, 0.05)), on.p(...from(far, 0.05))], on.wide * 0.08);
    g.restore();
    // He sweeps in front of it, hard; then he lets it go, and steps aside.
    const lets = smooth((since - ends + 0.52) / 0.3);
    const hard = 1 - lets;
    const swing = Math.sin(since * 25) * hard;
    const him = from(far - 1.0 - 0.08 * hard, 0);
    const aside = from(far + 0.32, -0.92);
    const spot: V2 = [mix(him[0] + 0.55, aside[0], lets), mix(him[1] - 0.42, aside[1], lets)];
    const brush: V2 = [mix(from(far - 0.62, 0.26 * swing)[0], spot[0] - 0.44, lets), mix(from(far - 0.62, 0.26 * swing)[1], spot[1] + 0.16, lets)]; // prettier-ignore
    const nod = pose(since, ends + 0.14, 0.14, 0.1);
    const to = Math.atan2(brush[1] - spot[1], brush[0] - spot[0]);
    const person: Block = {
      ...JANITOR,
      ...on.at(...spot),
      size: 1.8 * on.scale,
      turn: on.turn(mix(to, UP + 0.35, lets)),
      walk: 0.8 * hard + 0.6 * lets * (1 - lets) * 4 * 0.25,
      step: since * 15,
      lean: 0.44 * hard,
      carry: 1,
      nod: 0.12 * hard - 0.12 * lets + 0.42 * nod,
      tilt: 0.07 * swing,
      look: 0.5 * lets * (1 - nod),
      blink: blinks(2, t),
    };
    const drawHim = (): void => {
      const [bx, by] = on.p(brush[0], brush[1], 0.18);
      const hands = handsOf(room, person);
      const mid: V2 = [
        mix(hands.mid[0], hands.right[0], lets),
        mix(hands.mid[1], hands.right[1], lets),
      ];
      drawBrush(ink, on, [brush[0], brush[1], 0], way);
      const topOf: V2 = [mid[0] + (mid[0] - bx) * 0.36, mid[1] + (mid[1] - by) * 0.36];
      drawBlock(ink, room, {
        ...person,
        thing: (pen) => {
          drawStick(pen, [bx, by], topOf, on.wide * 0.05);
        },
      });
    };
    const drawIt = (): void => {
      const [sx, sy] = on.p(stone[0], stone[1], 0);
      ink.save();
      ink.translate(sx, sy);
      ink.scale(1, 0.4);
      gleam(ink, [0, 0], on.wide * 0.6, [0, 0, 0], 0.8);
      ink.restore();
      drawMopBucket(ink, on, [...stone, 0], { turn: way, t, roll: -far / 0.055, size: 1.22 });
    };
    // What flies from the brush.
    lit(g, 0.45, () => {
      if (spot[1] > stone[1]) {
        drawIt();
        drawHim();
      } else {
        drawHim();
        drawIt();
      }
      for (let i = 0; i < 14; i++) {
        const age = (since * 3 + chance(i, 91)) % 1;
        const much = hard * Math.sin(Math.PI * age);
        if (much <= 0.02) continue;
        const [px, py] = on.p(brush[0] + (chance(i, 92) - 0.5) * 1.3 * age, brush[1] + 0.35 * age, 0.05 + 0.4 * age * (1 - age) * 2 * chance(i, 93)); // prettier-ignore
        ink.beginPath();
        ink.arc(px, py, on.wide * 0.016, 0, 7);
        ink.fillStyle = `rgb(255 236 200 / ${(0.8 * much).toFixed(3)})`;
        ink.fill();
      }
    });
    // It stops dead: the rings answer once.
    const rang = since - ends + 0.02;
    if (rang > 0 && rang < 0.5) {
      const ring = Array.from({ length: 48 }, (_, i): V2 => {
        const a = (i / 48) * Math.PI * 2;
        const r = 0.92 * (1 + 0.45 * arrive(rang / 0.5));
        return on.p(HOUSE[0] + Math.cos(a) * r, HOUSE[1] + Math.sin(a) * r);
      });
      g.strokeStyle = `rgb(255 226 170 / ${(0.8 * (1 - rang / 0.5)).toFixed(3)})`;
      draft(g, ring, 6, { closed: true });
    }
  };

  // ---- 6: the classroom is a newsroom now.
  const ROOM = { half: 2.62, back: -5.3, high: 2.05, low: 0.6 } as const;
  const DOOR_L: Point = [-2.2, -1.05];
  const DOOR_R: Point = [1.05, 2.2];
  /** Where the desks stood, in the order they go. */
  const PLACES: readonly Point[] = [[-1.2, -1.0], [1.15, -1.0], [-1.2, -3.35], [1.15, -3.35]]; // prettier-ignore
  const MACHINES: readonly RGB[] = [[196, 92, 52], [150, 176, 118], [214, 160, 58], [226, 134, 120]]; // prettier-ignore
  const PRESS = [
    { kind: 1, shirt: 'cream', pants: 'dark', hair: 'short', hat: 'cap', hatWear: 'rust' },
    { kind: 0, shirt: 'rose', pants: 'gray', hair: 'bun' },
    { kind: 3, shirt: 'yellow', pants: 'dark', hair: 'short', scarf: 'coral' },
    { kind: 2, shirt: 'coral', pants: 'dark', hair: 'long', hat: 'beanie', hatWear: 'cream' },
  ] as const;
  const along3 = (points: readonly Point[], k: number): Point => {
    const legs = points.slice(1).map((b, i) => {
      const a = points[i] ?? b;
      return { a, b, long: Math.hypot(b[0] - a[0], b[1] - a[1]) };
    });
    let left = clamp(k) * legs.reduce((sum, { long }) => sum + long, 0);
    for (const { a, b, long } of legs) {
      if (left <= long) return [mix(a[0], b[0], left / long), mix(a[1], b[1], left / long)];
      left -= long;
    }
    return points.at(-1) ?? [0, 0];
  };
  const newsroom = (frame: Frame, { since, t }: Now): void => {
    const { g, room } = frame;
    const on = place(frame);
    const { half, back, high, low } = ROOM;
    gleam(g, on.p(0, -1.6, 0.4), on.wide * 4.4, LAMP, 0.26);
    const flips = glide((t - at.classrooms + 0.02) / 0.42);
    const leaves = (i: number): number => (since + 0.3 - i * 0.36) / 0.72;
    const lands = (i: number): number => 0.42 + i * 0.36;
    const enters = (i: number): number => (since - lands(i) + 0.66) / 0.66;
    const wallOf = (points: readonly V3[], holds: number): void => {
      pane(ink, on, points, [226, 190, 146], { holds, line: 0.95, fat: 1.6 });
    };
    lit(g, 0.36, () => {
      // The floor, and the walls behind and beside it: the roof is off.
      const [, fy0] = on.p(0, back);
      const [, fy1] = on.p(0, 0.2);
      const wood = ink.createLinearGradient(0, fy0, 0, fy1);
      wood.addColorStop(0, 'rgb(92 62 40)');
      wood.addColorStop(1, 'rgb(58 40 28)');
      shape(ink, [on.p(-half, back), on.p(half, back), on.p(half, 0), on.p(-half, 0)], wood);
      ink.strokeStyle = 'rgb(255 206 150 / 0.16)';
      for (let d = back + 0.5; d < 0; d += 0.5) draft(ink, [on.p(-half, d), on.p(half, d)], 2.5);
      wallOf([[-half, back, 0], [half, back, 0], [half, back, high], [-half, back, high]], 0.2); // prettier-ignore
      wallOf([[-half, back, 0], [-half, 0, 0], [-half, 0, low], [-half, back, high]], 0.12); // prettier-ignore
      wallOf([[half, back, 0], [half, 0, 0], [half, 0, low], [half, back, high]], 0.12); // prettier-ignore
      // The door of the room, and the board over it.
      const WIDE = 1.75;
      const face: Face = (u, v) => on.p((u - 0.5) * WIDE * 2, back + 0.05, 1.86 - v * 0.78);
      drawTurning(ink, face, [WIDE * 200, 78], flips, 'ENGLISH', 'NEWS');
      pane(ink, on, [[-0.42, back + 0.03, 0], [0.42, back + 0.03, 0], [0.42, back + 0.03, 0.98], [-0.42, back + 0.03, 0.98]], [255, 206, 146], { holds: 0.4, fat: 1.4 }); // prettier-ignore
    });
    const things: { deep: number; draw: () => void }[] = [];
    PLACES.forEach(([x, y], i) => {
      // Out goes a desk.
      const k = leaves(i);
      if (k < 1) {
        const u = glide(k) * 0.5 + 0.5 * clamp(k) ** 1.3;
        const [dx, dy] = along3([[x, y], [mix(x, -1.6, 0.8), Math.min(y + 0.4, -0.4)], [-1.62, 0.1], [-1.55 + 0.1 * i, 1.35]], k <= 0 ? 0 : u); // prettier-ignore
        const upOf = 0.4 * smooth((dy - 0.35) / 0.8);
        things.push({ deep: dy, draw: () => { drawPupilDesk(ink, on, [dx, dy, upOf], 0.12 * Math.sin(k * 9) * clamp(k)); } }); // prettier-ignore
      }
      // In hops a typewriter, and who writes on it.
      const m = enters(i);
      if (m <= 0) return;
      const [tx, ty] = along3(
        [
          [1.75, 1.7],
          [1.62, 0.05],
          [mix(1.62, x, 0.6), y + 0.35],
          [x, y],
        ],
        m,
      );
      const hops = 3;
      const jump = m >= 1 ? 0 : Math.abs(Math.sin(m * Math.PI * hops));
      const down = since - lands(i);
      const flat = down > 0 && down < 0.2 ? 0.02 * Math.sin((down / 0.2) * Math.PI * 3) : 0;
      const typed = clamp(0.1 + 0.52 * (since + 0.4 - lands(i)) * 1.0);
      things.push({ deep: ty + 0.2, draw: () => { drawTypewriter(ink, on, [tx, ty, 0.42 * jump + flat], { t: t + i * 0.37, typed, wear: MACHINES[i] ?? WOOD, tilt: 0.16 * Math.sin(m * Math.PI * hops * 2) * (m < 1 ? 1 : 0) }); } }); // prettier-ignore
      const w = clamp((since - lands(i) + 0.5) / 0.72);
      if (w <= 0) return;
      const [px, py] = along3(
        [
          [1.75, 1.9],
          [1.62, 0.05],
          [mix(1.62, x, 0.7), y - 0.2],
          [x, y - 0.52],
        ],
        w,
      );
      const sits = smooth((w - 0.86) / 0.14);
      const [nx, ny] = along3([[1.75, 1.9], [1.62, 0.05], [mix(1.62, x, 0.7), y - 0.2], [x, y - 0.52]], w + 0.03); // prettier-ignore
      const turn = sits > 0 ? mix(-UP, UP, sits) : Math.atan2(ny - py, nx - px);
      const who = PRESS[i] ?? PRESS[0];
      things.push({
        deep: py,
        draw: () => {
          drawBlock(ink, room, {
            ...who,
            age: 'grown',
            ...on.at(px, py),
            size: 1.42 * on.scale,
            turn: on.turn(turn),
            run: 0.8 * (1 - sits) * smooth(w / 0.1),
            step: w * 19,
            sit: 0.9 * sits,
            carry: sits,
            hop: 0.012 * sits * Math.abs(Math.sin(t * 16 + i)),
            nod: 0.2 * sits + 0.06 * Math.sin(t * 8 + i * 2),
            look: 0.12 * Math.sin(t * 3.1 + i),
            blink: blinks(i + 2, t),
          });
        },
      });
    });
    lit(g, 0.36, () => {
      const inside = things.filter(({ deep }) => deep < 0.02).sort((a, b) => a.deep - b.deep);
      for (const one of inside) one.draw();
      // The front wall is low, with a door at each side.
      for (const [a, b] of [
        [-half, DOOR_L[0]],
        [DOOR_L[1], DOOR_R[0]],
        [DOOR_R[1], half],
      ] as const) {
        wallOf([[a, 0, 0], [b, 0, 0], [b, 0, low], [a, 0, low]], 0.16); // prettier-ignore
      }
      ink.strokeStyle = 'rgb(255 236 204)';
      for (const x of [...DOOR_L, ...DOOR_R]) draft(ink, [on.p(x, 0, 0), on.p(x, 0, low + 0.1)], on.wide * 0.045); // prettier-ignore
      const goes = clamp((since - 1.72) / 0.85);
      const drives = 3.1 * goes ** 2;
      const TRUCK: V2 = [-1.2 - drives, 1.72];
      const bump = [0, 1, 2, 3].reduce((sum, i) => {
        const age = (leaves(i) - 1) * 0.72;
        return age > 0 && age < 0.3 ? sum + 0.03 * Math.sin((age / 0.3) * Math.PI * 2) * (1 - age / 0.3) : sum; // prettier-ignore
      }, 0);
      const outside = things.filter(({ deep }) => deep >= 0.02).sort((a, b) => a.deep - b.deep);
      const early = outside.filter(({ deep }) => deep < 1.3);
      for (const one of early) one.draw();
      drawBedTruck(ink, on, TRUCK, drives / 0.23, () => {
        PLACES.forEach((_, i) => {
          if (leaves(i) < 1) return;
          const [col, row] = [i % 2, Math.floor(i / 2)];
          drawPupilDesk(ink, on, [TRUCK[0] + 0.02 + col * 0.82, TRUCK[1] - 0.1 + 0.05 * row, 0.36 + row * 0.56 + bump], 0.1 * (i - 1.5)); // prettier-ignore
        });
      });
      for (const one of outside.filter(({ deep }) => deep >= 1.3)) one.draw();
    });
  };

  // ---- 7: five weeks, an angel each.
  const FIELD = { bearing: axis + 18, row: 114, step: 26, tall: 34 } as const;
  const field = (since: number): Seat => ({
    on: hub,
    x: 180,
    y: 262,
    zoom: 16.78 + 0.03 * since,
    pitch: 46,
    bearing: FIELD.bearing + 1.2 * since,
  });
  const angels = (frame: Frame, now: Now): void => {
    const { g, room } = frame;
    const { since, t, shot } = now;
    const on = stageAt(frame, hub, FIELD.bearing * deg, meter);
    const all = shot.to - shot.from;
    const { row, step, tall } = FIELD;
    const placeOf = (i: number): Point => [(i - 2) * step, row + (i % 2 === 0 ? 6 : -7)];
    // The field, white under its lamps.
    const [cx, cy] = on.p(0, row - 6);
    g.save();
    g.translate(cx, cy);
    g.scale(1, 0.44);
    const snow = g.createRadialGradient(0, 0, 0, 0, 0, on.wide * 108);
    snow.addColorStop(0, 'rgb(232 224 212)');
    snow.addColorStop(0.66, 'rgb(196 188 177)');
    snow.addColorStop(0.86, 'rgb(150 142 133 / 0.75)');
    snow.addColorStop(1, 'rgb(120 112 104 / 0)');
    g.fillStyle = snow;
    g.beginPath();
    g.arc(0, 0, on.wide * 108, 0, 7);
    g.fill();
    g.restore();
    // One lies there at the cut; the others take a beat each, and the last is done on the next cut.
    const each = all / 4;
    const turnOf = (i: number): number => (since - (i - 1) * each) / each;
    for (let i = 0; i < 5; i++) {
      const [x, y] = placeOf(i);
      const done = i === 0 ? 1 : clamp((turnOf(i) - 0.2) / 0.66);
      if (done <= 0) continue;
      drawAngel(g, on, [x, y], tall, done);
      const comes_ = i === 0 ? 1 : arrive((turnOf(i) - 0.22) / 0.3);
      const [lx, ly] = on.p(x, y + 14);
      drawWeek(g, [lx, ly], i + 1, comes_);
    }
    const i = Math.min(4, 1 + Math.floor(since / each));
    const own = turnOf(i);
    const [ax, ay] = placeOf(i - 1);
    const [bx, by] = placeOf(i);
    const hop = clamp(own / 0.24);
    const [x, y] = [mix(ax, bx, glide(hop)), mix(ay, by, glide(hop))];
    const air = 15 * 4 * hop * (1 - hop);
    // Arms and legs go once out and in again: that is the whole angel.
    const waves = own < 0.24 ? 0 : Math.sin(clamp((own - 0.24) / 0.7) * Math.PI) ** 0.8;
    const size = tall * on.scale;
    const { x: fx, y: fy } = on.at(x, y);
    // On his back, with his head away from us.
    const lies = posed(room, [fx, fy + size * 0.02, (1.6 + air) * on.scale], [[0, 0, 1], [-1, 0, 0], [0, -1, 0]]); // prettier-ignore
    lit(g, 0.24, () => {
      drawBlock(ink, lies, {
        age: 'child', kind: 2, shirt: 'coral', pants: 'rust', hair: 'short', scarf: 'yellow',
        x: 0, y: 0, size, turn: 0, onBack: true, cheer: waves, mood: 'smile', blink: blinks(4, t), tilt: 0.12 * Math.sin(t * 6),
      }); // prettier-ignore
    });
  };

  // ---- 8: Christmas, twice as long as a weekend is not.
  const MIDDLE: V2 = [-0.55, 0.55];
  const christmas = (frame: Frame, { t, since }: Now): void => {
    const { g, room } = frame;
    const on = place(frame);
    const away = clamp((t - at.two - 0.08) / 0.95);
    const goes = 4.6 * away ** 1.7;
    const starts = pose(t, at.two - 0.06, 0.1, 0.02);
    const tree: V2 = [0.62 + goes, -0.5];
    shape(g, [on.p(-4, -1.5), on.p(4, -1.5), on.p(4, -1.5, 5), on.p(-4, -1.5, 5)], 'rgb(14 11 11)');
    const [wx, wy] = on.p(tree[0], -1.5, 1.4);
    g.save();
    g.beginPath();
    g.rect(0, 0, W, on.p(0, -1.5)[1]);
    g.clip();
    gleam(g, [wx, wy], on.wide * 2.3, [255, 206, 140], 0.42);
    gleam(g, on.p(-0.6, -1.5, 1), on.wide * 1.6, LAMP, 0.2);
    g.restore();
    g.strokeStyle = 'rgb(255 214 160 / 0.6)';
    draft(g, [on.p(-4, -1.5), on.p(4, -1.5)], on.wide * 0.012);
    // A window with the night's snow in it.
    const pane_ = [on.p(-1.35, -1.5, 1.35), on.p(-0.35, -1.5, 1.35), on.p(-0.35, -1.5, 2.3), on.p(-1.35, -1.5, 2.3)]; // prettier-ignore
    shape(g, pane_, 'rgb(8 8 11)');
    g.save();
    g.beginPath();
    for (const [x, y] of pane_) g.lineTo(x, y);
    g.clip();
    drawSnowfall(g, t, { count: 260, wind: 12 });
    g.restore();
    g.strokeStyle = 'rgb(255 214 160)';
    draft(g, pane_, on.wide * 0.03, { closed: true });
    draft(g, [on.p(-0.85, -1.5, 1.35), on.p(-0.85, -1.5, 2.3)], on.wide * 0.016);
    draft(g, [on.p(-1.35, -1.5, 1.83), on.p(-0.35, -1.5, 1.83)], on.wide * 0.016);
    // The rug.
    g.save();
    g.translate(...on.p(-0.1, 0.35));
    g.scale(1, 0.26);
    g.beginPath();
    g.arc(0, 0, on.wide * 1.5, 0, 7);
    g.fillStyle = 'rgb(92 38 26)';
    g.fill();
    g.strokeStyle = 'rgb(255 170 120 / 0.7)';
    g.lineWidth = 7;
    g.stroke();
    gleam(g, [on.wide * (tree[0] - 0.1), 0], on.wide * 1.7, [255, 206, 140], 0.36);
    g.restore();
    const gone = goes > 0.02;
    const gift: V2 = [tree[0] - 0.52, 0.2 + 0.1 * smooth(goes / 0.3)];
    const sits = smooth((since + 0.1) / 0.4);
    const kid: Block = {
      age: 'child', kind: 1, shirt: 'yellow', pants: 'dark', hair: 'short', hat: 'none',
      ...on.at(...MIDDLE), size: 1.42 * on.scale,
      turn: on.turn(mix(0.35, UP - 0.12, smooth((t - at.two - 0.75) / 0.4))),
      sit: sits, floor: true, carry: gone ? 1 : 0.9, lean: gone ? 0 : 0.07 + 0.05 * Math.sin(t * 9),
      look: gone ? -0.75 * (1 - smooth((t - at.two - 0.75) / 0.35)) : 0,
      nod: gone ? 0.22 * smooth((t - at.two - 1.05) / 0.2) : 0.2,
      hop: 0.02 * (1 - sits), mood: gone ? 'flat' : 'smile', blink: blinks(6, t + 0.5),
    }; // prettier-ignore
    lit(g, 0.42, () => {
      drawTree(ink, on, tree, 2.42, t, { roll: goes / 0.075, lean: 0.05 * starts - 0.03 * away * (1 - away) * 4 }); // prettier-ignore
      // Who takes it has a cap and a list, and is not to blame.
      const pusher: V2 = [tree[0] - 0.95, -0.62];
      if (gone || t > at.two - 0.5) {
        const walksIn = smooth((t - at.two + 0.5) / 0.5);
        const px = mix(-2.6, pusher[0], walksIn);
        drawBlock(ink, room, {
          ...JANITOR, ...on.at(gone ? pusher[0] : px, -0.62), size: 1.78 * on.scale, turn: on.turn(0),
          walk: 1, step: (gone ? goes : px) * 4.4, carry: smooth(walksIn * 3 - 2), lean: 0.1 + 0.12 * away,
        }); // prettier-ignore
      }
      if (gone) drawGift(ink, on, gift, 0.42, false);
      const { mid } = handsOf(room, kid);
      if (!gone) drawGift(ink, on, [MIDDLE[0] + 0.62, MIDDLE[1] + 0.02], 0.42, false);
      drawBlock(ink, room, kid);
      const bow: V2 = gone ? [mid[0], mid[1] - 8] : [on.p(MIDDLE[0] + 0.62, MIDDLE[1] + 0.02, 0.5)[0], on.p(0, MIDDLE[1], 0.5)[1]]; // prettier-ignore
      drawBow(ink, bow, on.wide * 0.34, t, gone ? 1 : 0.55);
    });
  };
  const copy = new OffscreenCanvas(W, H);
  const taken = copy.getContext('2d');
  if (taken === null) throw new Error('no 2d canvas');
  /** The picture gets smaller, and is the photo on a page. */
  const printed = (g: CanvasRenderingContext2D, t: number): void => {
    const k = glide((t - at.paper + 0.12) / 0.5);
    if (k <= 0) return;
    taken.clearRect(0, 0, W, H);
    taken.drawImage(g.canvas, 0, 0);
    const [px, py, pw, ph] = PAGE.photo;
    // The part of the picture that the photo has: all of it at first, then what matters.
    const crop = [0, 1032, W, (W * ph) / pw] as const;
    const [sy, sh] = [mix(0, crop[1], k), mix(H, crop[3], k)];
    const slow = 1 + 0.05 * Math.max(0, t - at.paper - 0.1);
    const [dx, dy] = [mix(0, px, k), mix(0, py, k)];
    g.fillStyle = 'rgb(8 7 7)';
    g.fillRect(0, 0, W, H);
    g.save();
    g.translate(W / 2, 1060);
    g.scale(slow, slow);
    g.translate(-W / 2, -1060);
    // The page lies where it stays, and comes out of the dark under the picture that is put on it:
    // so nothing bright runs behind the words.
    g.save();
    g.globalAlpha = smooth((k - 0.6) / 0.3);
    if (k > 0.6) drawPage(g, t);
    g.restore();
    g.filter = `saturate(${mix(1, 0.5, k).toFixed(2)}) contrast(${mix(1, 1.12, k).toFixed(2)}) brightness(${mix(1, 1.25, k).toFixed(2)})`; // prettier-ignore
    g.drawImage(copy, 0, sy, W, sh, dx, dy, mix(W, pw, k), mix(H, ph, k));
    g.filter = 'none';
    g.strokeStyle = `rgb(44 32 24 / ${k.toFixed(3)})`;
    g.lineWidth = 4;
    g.strokeRect(dx, dy, mix(W, pw, k), mix(H, ph, k));
    g.restore();
  };

  // ---- 9: the podium.
  const podium = (frame: Frame, { t }: Now): void => {
    const { g, room } = frame;
    const on = place(frame);
    hallway(g, on, [-3.2, 3.2], { at: on.p(0, BACK, 1.4), r: on.wide * 2.5, much: 0.75 }, 0.2);
    const STEPS = [
      { x: 0, high: 0.74, n: 1 },
      { x: -1.02, high: 0.44, n: 2 },
      { x: 1.02, high: 0.3, n: 3 },
    ] as const;
    g.save();
    g.translate(...on.p(0, 0.2));
    g.scale(1, 0.24);
    gleam(g, [0, 0], on.wide * 2.6, LAMP, 0.5);
    g.restore();
    const drop = t - at.gold;
    const falls = clamp((drop + 0.24) / 0.26);
    const rests = Math.max(0, drop - 0.02);
    const nod = pose(t, at.gold + 0.02, 0.1, 0.02);
    const swing = 0.32 * Math.exp(-rests * 2.4) * Math.sin(rests * 11);
    // Paper that comes down for the winner, slowly, piece by piece.
    const much = smooth((drop + 0.05) / 0.12);
    for (let i = 0; i < 60; i++) {
      const age = drop + 0.05 - chance(i, 61) * 0.5;
      if (age <= 0 || much <= 0) continue;
      const x = ((i * 0.618034 + 0.2) % 1) * (W + 60) - 30 + 30 * Math.sin(t * 2 + i);
      const y = 470 + ((i * 0.7548777) % 1) * 300 + age * (330 + 180 * chance(i, 64));
      const a = t * (3 + 3 * chance(i, 65)) + i;
      const color = ([[255, 205, 74], [255, 122, 84], [255, 236, 204], [150, 206, 128]] as const)[i % 4] ?? WOOD; // prettier-ignore
      g.save();
      g.translate(x, y);
      g.rotate(a * 0.6);
      g.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(a)));
      g.fillStyle = rgb(color, 0.95 * smooth(age / 0.1));
      g.fillRect(-11, -7, 22, 14);
      g.restore();
    }
    /** A room whose floor is the top of a step. */
    const onTop = (x: number, up: number): Room => posed(room, on.spot(x, 0, up), waysOf(0));
    lit(g, 0.42, () => {
      for (const { x, high, n } of [STEPS[1], STEPS[2], STEPS[0]]) drawStep(ink, on, [x, 0], [1.0, 0.8, high], n); // prettier-ignore
      // Second: the bucket. Third: the one with the torch.
      drawMopBucket(ink, on, [STEPS[1].x, 0, STEPS[1].high], { turn: 0.35, t, size: 1.25 });
      const [sx, sy] = on.p(STEPS[1].x + 0.02, 0.27, STEPS[1].high + 0.47);
      drawMedal(ink, [[sx - 34, sy], [sx + 34, sy]], [sx + 9 * Math.sin(t * 3), sy + on.wide * 0.27], on.wide * 0.085, SILVER); // prettier-ignore
      const third: Block = {
        ...WAITS, x: 0, y: 0, size: 1.2 * on.scale, turn: on.turn(UP + 0.1), point: 1, aim: 1.25, side: -0.5,
        look: 0.4, nod: -0.2, mood: 'smile', blink: blinks(5, t), hop: 0.02 * Math.abs(Math.sin(t * 7)),
      }; // prettier-ignore
      const own = onTop(STEPS[2].x, STEPS[2].high);
      drawBlock(ink, own, third);
      drawTorch(ink, handsOf(own, third).right, on.wide * 0.34, t, { tilt: -0.06 });
      const [bx, by] = on.p(STEPS[2].x, 0.13, STEPS[2].high + 0.66);
      drawMedal(ink, [[bx - 36, by - 4], [bx + 36, by - 4]], [bx + 6 * Math.sin(t * 3 + 1), by + on.wide * 0.2], on.wide * 0.08, BRONZE); // prettier-ignore
      const him: Block = {
        ...JANITOR, x: 0, y: 0, size: 1.78 * on.scale, turn: on.turn(UP), point: 1, aim: -0.08, side: -0.42,
        nod: 0.3 * nod, look: 0.05 * Math.sin(t * 2), blink: blinks(2, t),
      }; // prettier-ignore
      const top = onTop(0, STEPS[0].high);
      const hand = handsOf(top, him).right;
      // The broom stands as straight as a flag.
      drawStick(ink, [hand[0], hand[1] + on.wide * 1.12], [hand[0], hand[1] - on.wide * 0.52], on.wide * 0.05); // prettier-ignore
      drawBroomHead(ink, on, [hand[0], hand[1] - on.wide * 0.52], on.wide * 0.5);
      drawBlock(ink, top, him);
      const chest = STEPS[0].high + 1.78 * 0.655;
      const [nx, ny] = on.p(0, 0.17, chest);
      const from = -on.wide * 0.7 * (1 - falls ** 2);
      const long = on.wide * 0.36;
      if (drop > -0.24) {
        ink.globalAlpha = smooth((drop + 0.24) / 0.1);
        drawMedal(
          ink,
          [[nx - on.wide * 0.17, ny + from], [nx + on.wide * 0.17, ny + from]],
          [nx + Math.sin(swing) * long, ny + from + Math.cos(swing) * long],
          on.wide * 0.135,
          GOLD,
        ); // prettier-ignore
        ink.globalAlpha = 1;
      }
    });
    // The school looks on from below: hands up, and higher when the medal is there.
    lit(g, 0.2, () => {
      const glad = smooth((drop + 0.05) / 0.2);
      for (const [i, x] of [-1.36, -0.7, 0.02, 0.72, 1.38].entries()) {
        const jumps = Math.abs(Math.sin(t * (5.2 + 0.5 * i) + i * 1.3));
        drawBlock(ink, posed(room, on.spot(x, 1.25, -1.2), waysOf(0)), {
          ...someone([3, 6, 5, 12, 1][i] ?? 0, 'child'), x: 0, y: 0, size: 1.16 * on.scale, turn: on.turn(-UP + 0.12 * (i - 2)),
          cheer: mix(0.25 + 0.2 * jumps, 0.8 + 0.2 * jumps, glad), hop: (0.03 + 0.09 * glad) * jumps, tilt: 0.06 * Math.sin(t * 4 + i),
        }); // prettier-ignore
      }
    });
    // They stand before the light, so they are darker than the ones on the steps.
    const shade = g.createLinearGradient(0, 1330, 0, 1800);
    shade.addColorStop(0, 'rgb(8 7 7 / 0)');
    shade.addColorStop(0.35, 'rgb(8 7 7 / 0.42)');
    shade.addColorStop(1, 'rgb(8 7 7 / 0.88)');
    g.fillStyle = shade;
    g.fillRect(0, 1330, W, H - 1330);
  };

  // ---- 10: the end, and the way back.
  const FALL = 0.5;
  const last = (frame: Frame): Frame => {
    const seat = opening(0);
    const size = 512 * 2 ** seat.zoom;
    return { ...frame, ...sightOf({ ...seat, size, scale: meter * size }) };
  };
  const seatEnd = ({ since, left }: Now): Seat => {
    const falls = clamp((FALL - left) / FALL) ** 2;
    const slow = 0.03 * since;
    const zoom = COUNTRY.zoom + slow;
    const size = 512 * 2 ** zoom;
    const [cx, cy] = mercator(COUNTRY);
    const y = COUNTRY.y + NORTH * (2 ** slow - 1);
    const to = opening(0);
    return {
      on: hub,
      x: mix(COUNTRY.x + (hub[0] - cx) * size, to.x, smooth(falls)),
      y: mix(y + (hub[1] - cy) * size, to.y, smooth(falls)),
      zoom: zoom + 3 * falls,
      pitch: 0,
      bearing: 0,
    };
  };
  const ending = (frame: Frame, { since, left, aside, small }: Now): void => {
    const { g } = frame;
    // The medal hangs on the arm of the name's last letter, and swings there.
    const here = left <= FALL + 1e-6 ? 0 : 1 - aside;
    if (here > 0 && left > 1) {
      const falls = clamp(since / 0.3);
      const swings =
        0.2 * Math.sin(since * 4.4) + 0.3 * Math.exp(-since * 1.6) * Math.sin(since * 9);
      const [hx, hy] = [name.right * 3 - 13, name.low * 3 + 8 - 430 * (1 - falls ** 2)];
      const long = 122;
      g.save();
      g.globalAlpha = here;
      main.clear();
      drawMedal(ink, [[hx - 10, hy], [hx + 12, hy]], [hx + 28 + Math.sin(swings) * long, hy + Math.cos(swings) * long], 46, GOLD); // prettier-ignore
      main.shine(g, 0.4, here);
      g.restore();
    }
    const falls = clamp((FALL - left) / FALL);
    if (falls <= 0) return;
    const veil = (y0: number, y1: number, much: number): void => {
      if (much <= 0) return;
      g.fillStyle = `rgb(0 0 0 / ${much.toFixed(3)})`;
      g.fillRect(0, y0, W, y1 - y0);
    };
    veil(994, 1062, small * smooth((FALL - left) / 0.16));
    veil(600, 720, small * smooth((FALL - left) / 0.16));
    // The name goes once he has left it.
    veil(340, 600, smooth((0.26 - left) / 0.2));
    const first = last(frame);
    const comes_ = smooth((0.3 - left) / 0.24);
    if (comes_ > 0) {
      g.save();
      g.globalAlpha = comes_;
      drawRidges(g, 404, comes_);
      jumping(first, 0, { hero: false, much: comes_ });
      g.restore();
    }
    // Along the top of the name, off its end, and to where he is when it all begins.
    const goal = heroAt(first);
    const edge: V2 = [name.right * 3 - 8, name.top * 3 - 4];
    const slides = clamp((FALL - left) / 0.16);
    const flies = clamp((0.34 - left) / (0.34 - 1 / 30));
    const at_: V2 =
      flies <= 0
        ? [mix(430, edge[0], slides ** 1.4), edge[1]]
        : [
            (1 - flies) ** 2 * edge[0] + 2 * flies * (1 - flies) * 1120 + flies ** 2 * goal[0],
            (1 - flies) ** 2 * edge[1] + 2 * flies * (1 - flies) * (edge[1] + 60) + flies ** 2 * goal[1],
          ]; // prettier-ignore
    const grown = mix(0.54, 1, glide(flies));
    g.save();
    g.translate(...at_);
    g.scale(grown, grown);
    g.translate(-goal[0], -goal[1]);
    hero(first, 0);
    g.restore();
    drawSnowfall(g, 4 - left, { count: 64, much: comes_, boards: BOARDS });
  };

  const stage = (more: Partial<Stage>): Stage => ({
    on: [0, 0], x: 180, y: 500, scale: 110, pitch: 78, bearing: 0, town: 0, ...more,
  }); // prettier-ignore
  const place = (frame: Frame, way = 0): Place => stageAt(frame, [0, 0], way * deg, 1);
  const near = (since: number, by = 1): number => 1 + 0.018 * by * since;
  return {
    0: {
      seat: ({ since }) => opening(since),
      captions: 0.395,
      sign: { x: 180, y: 178 },
      draw: (frame, { t }) => {
        drawRidges(frame.g, 404);
        jumping(frame, t);
        drawSnowfall(frame.g, t + 4, { count: 64, boards: BOARDS });
      },
    },
    1: {
      stage: ({ since }) => stage({ y: 528, scale: 74 * near(since, 2), pitch: 72, on: [0.12 * since, 0] }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { since, t }) => {
        playground(frame, since, t);
      },
    },
    2: {
      stage: (now) =>
        stage({ y: 510, scale: 146 * near(now.since), pitch: 82, on: [relayAt(now).cam, 0] }),
      captions: 0.235,
      draw: (frame, now) => {
        relay(frame, now);
      },
    },
    3: {
      stage: ({ since }) => stage({ y: 418, scale: 94 * near(since, 2), pitch: 52, on: [0, 0.35] }),
      captions: 0.235,
      draw: curling,
    },
    6: {
      stage: ({ since }) => stage({ y: 452, scale: 62 * near(since), pitch: 50, on: [0, 0.35] }),
      captions: 0.235,
      draw: newsroom,
    },
    7: {
      seat: ({ since }) => field(since),
      captions: 0.235,
      sign: null,
      closed: ({ since }) => smooth((since - 0.06) / 0.3),
      draw: angels,
    },
    8: {
      stage: ({ since }) => stage({ y: 508, scale: 108 * near(since), pitch: 76 }),
      captions: 0.235,
      draw: (frame, now) => {
        christmas(frame, now);
        printed(frame.g, now.t);
      },
    },
    9: {
      stage: ({ since }) => stage({ y: 480, scale: 100 * near(since, 2), pitch: 80 }),
      captions: 0.235,
      draw: podium,
    },
    10: {
      seat: seatEnd,
      written: ({ t, left }) => t >= said("can't", 10) - 1e-6 && left > FALL + 1e-6,
      draw: () => undefined,
      over: ending,
    },
  };
};
