/**
 * A bobcat that was a house cat, drawn in light: it lies around the school, larger than all of it,
 * and everyone walks out; a camera sees its shadow; the experts stamp what it is; a shelter finds
 * its chip; and as the light comes up its shadow shrinks to the small cat it was. It goes home, and
 * last it walks along the top of the country and lies down on the name.
 *
 * Its students were sent home early: the school never turns blue again, and no tag says "Closed".
 */
import { between, mix, rgb } from './blob.ts';
import type { V2, V3 } from './blob.ts';
import {
  HALL,
  drawCounter,
  drawHall,
  drawScreen,
  drawTable,
  grainOf,
  lightWall,
  wallOf,
  wallRoom,
} from './cafeteria.ts';
import { POSES, STRIDE, drawCat, onCat, toward, walking } from './cat.ts';
import type { Cat, Pose } from './cat.ts';
import { drawPerson } from './folk.ts';
import { drawLetter, mark } from './letter.ts';
import {
  FOLK,
  LAMP,
  PLAIN,
  W,
  H,
  arrive,
  chance,
  draft,
  flatRoom,
  gleam,
  glide,
  shape,
  sheet,
  stageAt,
} from './light.ts';
import type { Stage } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Play, Point, Seat, Set as Stand } from './play.ts';
import { PORCH, drawPorch } from './porch.ts';
import { drawScanner } from './scanner.ts';

const deg = Math.PI / 180;
const world = ({ lon, lat }: { lon: number; lat: number }): Point => [
  (lon + 180) / 360,
  (1 - Math.asinh(Math.tan(lat * deg)) / Math.PI) / 2,
];
/** A real street near the school, for a house that is drawn: not the family's own. */
export const HOME = { lon: -75.68499, lat: 41.41331 } as const;
/** Which way that house looks at its street, in degrees. */
const FACES = -57;
/** The line the country ends on in the north, from sea to lake: the cat walks along it. */
const NORTH = { lat: 49, from: -121.5, to: -93 } as const;
/** A chip's number that no animal has: those that begin with 999 are for trials. */
const CHIP = '999 000 001 234 567';

/** A thing that comes and goes: from `a` to `b`, over `x` and `y` seconds. */
export const during = (t: number, a: number, b: number, x = 0.4, y = 0.4): number =>
  smooth((t - a) / x) * (1 - smooth((t - b) / y));

/** It breathes. */
export const alive = (pose: Pose, t: number, much = 1): Pose => ({
  ...pose,
  spine: pose.spine.map(([x, y, z], i): V3 => [
    x,
    y,
    z + (i > 0 && i < 5 ? 0.008 * much * Math.sin(t * 2.6) : 0),
  ]),
  head: [pose.head[0], pose.head[1], pose.head[2] + 0.005 * much * Math.sin(t * 2.6 + 0.5)],
});
/** Its eyes close for a moment at each of `times`. */
export const blink = (t: number, times: readonly number[]): number =>
  1 - Math.max(0, ...times.map((at) => 1 - clamp(Math.abs(t - at) / 0.13)));

export function bobcat(set: Stand): Play {
  const { hub, meter, axis, said } = set;
  const from = ([x, y]: Point, east: number, south: number): Point => [
    x + east * meter,
    y + south * meter,
  ];
  const along = (bearing: number, right: number, down: number): [number, number] => {
    const [c, n] = [Math.cos(bearing * deg), Math.sin(bearing * deg)];
    return [right * c - down * n, right * n + down * c];
  };

  const named = said('bobcat');
  const back = said('Scranton');
  const camera = said('A camera');
  const hall = said('in the');
  const letter = said('The principal');
  const experts = said('experts');
  const agreed = said('agreed');
  const shelter = said('Then a');
  const chip = said('microchip');
  const truth = said('It was');
  const home = said('It went');
  const leave = said('Snowlight');
  const only = said('only');

  // ---- Where the camera is.
  const coverWay = axis - 40;
  const hallWay = axis + 32;
  const letterWay = hallWay + 34;
  const tableWay = letterWay + 24;
  // The turn to the house is the short one.
  const homeWay = FACES - 30 + 360 * Math.round((tableWay - FACES + 30) / 360);
  const porch = world(HOME);
  /** The table stands where the letter stood, with the map dark behind it: it names no real shelter. */
  const table = from(hub, ...along(letterWay, 0, 20));
  interface Key extends Seat {
    readonly at: number;
    readonly long: number;
    readonly in: number;
    readonly turn: number;
    readonly hop?: number;
  }
  const first: Seat = { on: hub, x: 174, y: 418, zoom: 15.5, pitch: 58, bearing: coverWay - 7 };
  const keys: Key[] = [
    { at: -0.4, long: 2.6, on: hub, x: 173, y: 420, zoom: 15.53, pitch: 58, bearing: coverWay, in: 0.01, turn: 2.4 },
    { at: back + 0.2, long: 0.6, on: hub, x: 180, y: 380, zoom: 16.4, pitch: 56, bearing: hallWay - 22, in: 0.1, turn: 3 },
    { at: camera - 0.75, long: 1.25, on: hub, x: 180, y: 452, zoom: 17.72, pitch: 63, bearing: hallWay, in: 0.02, turn: 1.2 },
    { at: letter - 0.3, long: 1.0, on: from(hub, ...along(letterWay, 0, 20)), x: 176, y: 446, zoom: 17.1, pitch: 60, bearing: letterWay, in: 0.05, turn: 2.6 },
    { at: shelter - 0.28, long: 1.15, on: table, x: 176, y: 446, zoom: 17.95, pitch: 63, bearing: tableWay, in: 0, turn: 1.5 },
    { at: truth - 0.14, long: 0.95, on: table, x: 180, y: 452, zoom: 17.72, pitch: 63, bearing: tableWay + 3, in: 0.03, turn: 1.5 },
    { at: home - 0.32, long: 0.72, on: porch, x: 184, y: 416, zoom: 17.75, pitch: 62, bearing: homeWay, in: 0.02, turn: 2, hop: 1.5 },
  ]; // prettier-ignore
  const seat = (t: number): Seat =>
    keys.reduce<Seat>((was, key) => {
      const share = glide((t - key.at) / key.long);
      if (share <= 0) return was;
      const held = Math.max(0, t - key.at);
      const hop = (key.hop ?? 0) * Math.sin(Math.PI * share) ** 2;
      return {
        on: [mix(was.on[0], key.on[0], share), mix(was.on[1], key.on[1], share)],
        x: mix(was.x, key.x, share),
        y: mix(was.y, key.y, share),
        zoom: mix(was.zoom, key.zoom + key.in * held, share) - hop,
        pitch: mix(was.pitch, key.pitch, share),
        bearing: mix(was.bearing, key.bearing + key.turn * held, share),
      };
    }, first);

  const [main, over] = [sheet(), sheet()];
  const { ink } = main;
  const grain = grainOf(chance);
  const stage = (frame: Frame, at: Point, way: number, grown = 1): Stage =>
    stageAt(frame, at, way * deg, meter, grown);

  /** A gray veil over the map: what stands on it is a room of its own. */
  const veil = (g: CanvasRenderingContext2D, much: number): void => {
    if (much <= 0) return;
    g.fillStyle = `rgb(3 4 6 / ${(0.94 * much).toFixed(3)})`;
    g.fillRect(0, 0, W, H);
  };

  // ---- The first picture: it lies around the school, and everyone goes home.
  const GIANT = 208;
  const cover = (frame: Frame): void => {
    const { t, g } = frame;
    const gone = 1 - smooth((t - back + 0.05) / 0.45);
    if (gone <= 0) return;
    const on = stage(frame, hub, coverWay + 3);
    main.clear();
    // The tip of its tail taps the street, at its own pace.
    const tap = (k: number): number => {
      const f = ((((t - 0.12) * 0.95) % 1) + 1) % 1;
      return 0.2 * k * Math.sin(Math.PI * clamp(f / 0.62)) ** 2;
    };
    const lifts = arrive((t - named + 0.12) / 0.42);
    const curl = POSES.CURL;
    const looks: Pose = {
      ...curl,
      spine: curl.spine.map((v, i): V3 =>
        i === 6
          ? [v[0], v[1], v[2] + 0.17 * lifts]
          : i === 5
            ? [v[0], v[1], v[2] + 0.08 * lifts]
            : v,
      ),
      head: add3(curl.head, [0.02 * lifts, 0.03 * lifts, 0.28 * lifts]),
      yaw: (curl.yaw ?? 0) + 0.07 * Math.sin(t * 1.1),
      nod: (curl.nod ?? 0) - 0.05 * lifts,
      tip: mix(curl.tip ?? 0, -0.06, lifts),
      tail: curl.tail.map((v, i): V3 => [v[0], v[1], v[2] + tap(i === 4 ? 1 : i === 3 ? 0.42 : 0)]),
    };
    const { x, y } = on.at(-2, -16);
    drawCat(ink, frame.room, {
      x,
      y,
      size: GIANT * on.scale,
      turn: on.turn(0),
      pose: alive(looks, t),
      // One ear turns to what the voice says, then both.
      ears:
        0.42 * lifts * (1 - 0.6 * smooth((t - named - 0.4) / 0.3)) +
        0.16 * during(t, 0.9, 1.05, 0.1, 0.16),
      eyes: blink(t, [2.35]),
      pupils: mix(0.4, 0.75, lifts),
      light: 1,
    });
    // Out of the doors, past its paws, one after another.
    const way: readonly V2[] = [
      [14, 78],
      [36, 104],
      [62, 138],
      [92, 176],
      [104, 232],
      [84, 300],
      [40, 380],
    ];
    const folk = Array.from({ length: 12 }, (_, i) => {
      const age = t + 1.5 - i * 0.56;
      const pace = 42 * (0.94 + 0.12 * chance(i, 7));
      const far = age * pace;
      return { i, far, age };
    }).filter(({ age }) => age > 0);
    const lane = way.map(([r, d]): V3 => [r, d, 0]);
    for (const { i, far, age } of folk) {
      const at = walkOn(lane, far);
      const aside = (chance(i, 9) - 0.5) * 16;
      const spot = on.at(at.x + aside, at.y);
      drawPerson(
        ink,
        frame.room,
        {
          x: spot.x,
          y: spot.y,
          size: 31 * on.scale * (0.92 + 0.14 * chance(i, 8)),
          turn: on.turn(at.way),
          step: far / 25 + chance(i, 6),
          walk: 1,
          bag: chance(i, 5) > 0.35,
          light: gone * smooth(age / 0.3),
        },
        FOLK,
      );
    }
    main.underWords(256, 226);
    // It fades as one thing: its dark goes with its light.
    main.shine(g, 1, gone);
  };

  // ---- What the camera saw: only its shadow, as large as the wall.
  const seen = (frame: Frame): void => {
    const { t, g } = frame;
    const here = during(t, camera - 0.42, letter - 0.12, 0.45, 0.34);
    if (here <= 0) return;
    veil(g, here);
    const on = stage(frame, hub, hallWay + 1.5);
    const { back: end, high } = HALL;
    const lit = here * mix(0.55, 1, smooth((t - hall + 0.1) / 0.35));
    const lamp: V3 = [6, 20.5, 0.5];
    lightWall(g, on, {
      half: 60,
      back: end,
      high,
      x: 3,
      up: 15,
      wide: 58,
      color: PLAIN,
      much: lit * 1.2,
    });
    main.clear();
    drawHall(ink, on, here, 60);
    // It comes from the left, stops, and turns its head.
    const from_ = camera - 0.35;
    const stops = letter - 0.62;
    const go = clamp((t - from_) / (stops - from_));
    const far = mix(-15.5, 3.2, 1 - (1 - go) ** 1.5);
    const slows = 1 - smooth((t - stops + 0.3) / 0.35);
    const pose = walking((far + 15.5) / 7.4 / STRIDE.walk, 0.15, slows);
    const turns = arrive((t - stops) / 0.4);
    const { x, y } = on.at(far, 8);
    const beast: Cat = {
      x,
      y,
      size: 7.4 * on.scale,
      turn: on.turn(0.12),
      pose: { ...pose, yaw: -0.25 - 0.9 * turns, nod: 0.05 },
      ears: 0.12 * Math.sin(t * 2) ** 2,
    };
    // Its shadow, on the wall and nowhere else.
    over.clear();
    drawCat(over.ink, wallRoom(on, lamp, end), { ...beast, wild: 1, shadow: '#000' });
    g.save();
    g.beginPath();
    for (const [px, py] of wallOf(on, 60, end, high)) g.lineTo(px, py);
    g.closePath();
    g.clip();
    g.filter = 'blur(3px)';
    g.globalAlpha = 0.93 * here;
    g.drawImage(over.ink.canvas, 0, 0);
    g.filter = 'none';
    g.restore();
    drawTable(ink, on, { x: -27, y: -14, long: 34, seen: here });
    drawTable(ink, on, { x: 21, y: -14, long: 34, seen: here });
    // What there is of itself: the tips of its ears behind the counter.
    drawCat(ink, frame.room, { ...beast, light: 0.7 * here, glow: 0.5 });
    drawCounter(ink, on, 14, here);
    main.underWords(236, 208);
    // Through that camera there is no color.
    over.clear();
    over.ink.filter = 'grayscale(1)';
    over.ink.drawImage(ink.canvas, 0, 0);
    over.ink.filter = 'none';
    over.shine(g, 0.8);
    drawScreen(g, t, { from: camera - 0.3, seen: here, grain });
  };

  // ---- The principal's message, and two stamps.
  const told = (frame: Frame): void => {
    const { t, g } = frame;
    const light = during(t, letter - 0.12, shelter - 0.1, 0.3, 0.3);
    if (light <= 0) return;
    const on = stage(frame, hub, letterWay + 2);
    const up = arrive((t - letter + 0.02) / 0.6) * (1 - smooth((t - shelter + 0.12) / 0.35));
    const [cx, cy] = on.p(0, 46, 34);
    gleam(g, [cx, cy], 620, PLAIN, 0.1 * light);
    main.clear();
    const paper: Stage = {
      ...on,
      spot: (r, d, u = 0) => on.spot(r, d + 46, u),
      p: (r, d, u) => on.p(r, d + 46, u),
    };
    drawLetter(ink, paper, t, {
      high: 82,
      up,
      from: letter + 0.12,
      title: 'From the principal',
      light,
      stamps: [
        { x: 0.27, y: 0.725, at: experts + 0.16, tilt: -0.2, word: 'BOBCAT', by: 'Animal control' },
        { x: 0.73, y: 0.725, at: agreed + 0.02, tilt: 0.14, word: 'BOBCAT', by: 'Game Commission' },
      ],
    });
    main.underWords(230, 200);
    main.shine(g, 0.85);
  };

  // ---- The shelter: a table, a scanner, a chip; then the light comes up.
  const GROWN = 1.75;
  const found = (frame: Frame): void => {
    const { t, g } = frame;
    const here = during(t, shelter - 0.02, home - 0.22, 0.45, 0.3);
    if (here <= 0) return;
    veil(g, here);
    const on = stage(frame, table, tableWay + 1, GROWN);
    /** The light goes up: from low before the cat to high above us. */
    const rises = glide((t - truth + 0.1) / 0.72);
    const color = between(PLAIN, LAMP, 0.3 + 0.5 * rises);
    const [end, high, top] = [-17, 80, 11];
    lightWall(g, on, {
      half: 60,
      back: end,
      high,
      x: 2,
      up: mix(20, 14, rises),
      wide: mix(40, 56, rises),
      color,
      much: here * mix(0.72, 1, rises),
    });
    const sits = glide((t - truth - 0.02) / 0.6);
    const wakes = smooth((t - truth) / 0.5);
    const { LIE, SIT } = POSES;
    const pose = toward(LIE, SIT, sits);
    const spot = on.at(mix(-1.5, 0.5, sits), 0);
    const purr = 0.5 + 0.5 * Math.sin(t * 2.4);
    const cat: Cat = {
      ...spot,
      size: mix(13.2, 11.4, sits) * on.scale,
      up: top / mix(13.2, 11.4, sits),
      turn: on.turn(mix(0.34, 0.8, sits)),
      flip: true,
      pose: alive(
        {
          ...pose,
          yaw: mix(-0.42, -0.28, sits) - 0.3 * during(t, chip - 0.1, truth, 0.25, 0.3),
          nod: mix(0.0, 0.1, sits),
          tip: 0.16 * during(t, truth + 0.75, home + 0.4, 0.3, 0.3),
          tail: pose.tail.map((v, i): V3 => [
            v[0],
            v[1],
            v[2] + (i > 2 ? 0.05 * purr * (i - 2) : 0),
          ]),
        },
        t,
      ),
      eyes: mix(0.62, 1, wakes) * blink(t, [truth + 1.05]),
      pupils: mix(0.75, 0.4, rises),
      light: 1,
      glow: mix(0.75, 1.35, rises),
    };
    const lamp: V3 = [mix(5.5, 17, rises), mix(23, 50, rises), mix(17, 40, rises)];
    over.clear();
    drawCat(over.ink, wallRoom(on, lamp, end), { ...cat, wild: 1 - rises, shadow: '#000' });
    // The stamp still sticks to it, until the light shows what it is.
    const falls = t - truth - 0.1;
    g.save();
    g.beginPath();
    for (const [px, py] of wallOf(on, 60, end, high)) g.lineTo(px, py);
    g.closePath();
    g.clip();
    g.filter = `blur(${mix(3, 6, rises).toFixed(1)}px)`;
    g.globalAlpha = mix(0.93, 0.6, rises) * here;
    g.drawImage(over.ink.canvas, 0, 0);
    g.filter = 'none';
    g.restore();

    main.clear();
    for (let k = -60; k <= 60; k += 12) {
      ink.strokeStyle = rgb(PLAIN, 0.1 * here);
      draft(ink, [on.p(k, end), on.p(k, 40)], 1.6);
    }
    ink.strokeStyle = rgb(PLAIN, 0.4 * here);
    draft(ink, [on.p(-60, end), on.p(60, end)], 3);
    // The table: a bright top on one leg.
    const [tw, td] = [21, 9.5];
    const plate = (h: number, k = 1): V2[] => [
      on.p(-tw * k, -td * k, h),
      on.p(tw * k, -td * k, h),
      on.p(tw * k, td * k, h),
      on.p(-tw * k, td * k, h),
    ];
    const w = on.wide * 0.22;
    ink.strokeStyle = rgb(PLAIN, 0.75 * here);
    for (const s of [-1.6, 1.6]) draft(ink, [on.p(s, 0, top), on.p(s, 0, 0)], w * 1.1);
    draft(ink, [on.p(-8, 0, 0), on.p(8, 0, 0)], w * 1.6);
    const [t0, t1, t2, t3] = plate(top) as [V2, V2, V2, V2];
    const [, , u2, u3] = plate(top - 1.3) as [V2, V2, V2, V2];
    const face = ink.createLinearGradient(0, t0[1], 0, t3[1]);
    face.addColorStop(0, `rgb(74 76 76 / ${here.toFixed(3)})`);
    face.addColorStop(1, `rgb(38 40 42 / ${here.toFixed(3)})`);
    shape(ink, [t3, t2, u2, u3], `rgb(15 17 19 / ${here.toFixed(3)})`);
    shape(ink, [t0, t1, t2, t3], face);
    ink.strokeStyle = rgb(PLAIN, here);
    draft(ink, [t0, t1, t2, t3], w, { closed: true });
    draft(ink, [t3, u3, u2, t2], w * 0.8);
    drawCat(ink, frame.room, cat);

    // Its bowl, beside it.
    const bowl = smooth((t - truth - 0.3) / 0.3) * here;
    if (bowl > 0) {
      const [bx, by] = on.p(13, 2.5, top);
      const r = 3.6 * on.wide * mix(0.7, 1, arrive((t - truth - 0.3) / 0.4));
      const [rx, ry, hh] = [r, r * 0.44, r * 0.62];
      ink.beginPath();
      ink.moveTo(bx - rx, by - hh);
      ink.lineTo(bx - rx * 1.22, by);
      ink.ellipse(bx, by, rx * 1.22, ry * 1.1, 0, Math.PI, 0, true);
      ink.lineTo(bx + rx, by - hh);
      ink.closePath();
      ink.fillStyle = `rgb(20 12 10 / ${bowl.toFixed(3)})`;
      ink.fill();
      ink.fillStyle = rgb([255, 128, 98], 0.28 * bowl);
      ink.fill();
      ink.strokeStyle = rgb([255, 150, 112], bowl);
      ink.lineWidth = w;
      ink.stroke();
      ink.beginPath();
      ink.ellipse(bx, by - hh, rx, ry, 0, 0, 7);
      ink.fillStyle = `rgb(24 12 8 / ${bowl.toFixed(3)})`;
      ink.fill();
      ink.stroke();
      // Full.
      for (let i = 0; i < 26; i++) {
        const [a, d] = [chance(i, 21) * 6.3, Math.sqrt(chance(i, 22)) * 0.8];
        ink.beginPath();
        ink.ellipse(
          bx + Math.cos(a) * d * rx,
          by - hh + Math.sin(a) * d * ry - r * 0.09,
          r * 0.12,
          r * 0.085,
          a,
          0,
          7,
        );
        ink.fillStyle = rgb([mix(190, 236, chance(i, 23)), 128, 66], bowl);
        ink.fill();
      }
      // A fish on it.
      ink.save();
      ink.translate(bx, by - hh * 0.05 + ry * 0.55);
      ink.strokeStyle = rgb([255, 214, 180], bowl);
      ink.lineWidth = w * 0.7;
      ink.beginPath();
      ink.ellipse(-r * 0.06, 0, r * 0.32, r * 0.15, 0, 0.45, Math.PI * 2 - 0.45);
      ink.lineTo(r * 0.46, r * 0.14);
      ink.moveTo(r * 0.23, r * 0.065);
      ink.lineTo(r * 0.46, -r * 0.14);
      ink.lineTo(r * 0.46, r * 0.14);
      ink.stroke();
      ink.restore();
    }
    main.underWords(226, 200);
    main.shine(g, 1, here);

    over.clear();
    // The chip in its neck: a grain of light, and its number runs out of it.
    const lit = during(t, chip - 0.02, truth + 0.16, 0.14, 0.3) * here;
    const neck = onCat(frame.room, cat, 5.05, -0.02, 0.03);
    // The hand with the scanner: along its back, and home over the neck.
    const reach = arrive((t - shelter - 0.12) / 0.5) * (1 - smooth((t - truth + 0.05) / 0.4));
    if (reach > 0) {
      const slides = glide((t - shelter - 0.45) / (chip - shelter - 0.55));
      const s = mix(1.0, 5.05, slides);
      const [sx, sy] = onCat(frame.room, cat, s, -0.06, mix(0.12, 0.03, slides));
      drawScanner(over.ink, {
        x: sx + (1 - reach) * 900,
        y: sy + (1 - reach) * 420 + 5 * Math.sin(t * 5),
        size: 100,
        angle: mix(0.62, 0.42, slides),
        light: here * smooth(reach * 3),
        reads: smooth((t - chip) / 0.12),
        words: t >= chip ? CHIP.slice(0, Math.max(1, Math.floor((t - chip) * 40))).slice(-7) : '',
      });
    }
    if (lit > 0) {
      gleam(over.ink, neck, 120, [255, 236, 190], 0.6 * lit);
      over.ink.save();
      over.ink.translate(...neck);
      over.ink.rotate(-0.5);
      over.ink.fillStyle = rgb([255, 252, 240], lit);
      over.ink.beginPath();
      over.ink.roundRect(-24, -8.5, 48, 17, 8.5);
      over.ink.fill();
      over.ink.fillStyle = rgb([190, 120, 50], lit);
      over.ink.fillRect(-9, -8.5, 4, 17);
      over.ink.fillRect(5, -8.5, 4, 17);
      over.ink.restore();
      for (const k of [0, 1]) {
        const f = ((t - chip) * 1.05 + k * 0.5) % 1;
        if (t - chip + 0.0 < k * 0.45) continue;
        over.ink.strokeStyle = rgb([255, 226, 170], 0.75 * lit * (1 - f) ** 1.5);
        over.ink.lineWidth = 5 * (1 - f) + 1;
        over.ink.beginPath();
        over.ink.arc(...neck, 34 + 175 * f, 0, 7);
        over.ink.stroke();
      }
    }
    if (lit > 0) {
      // Digit after digit flies out of it, to where the number is read.
      const [tx, ty] = [540, 1452];
      over.ink.textBaseline = 'middle';
      over.ink.textAlign = 'left';
      const font = (size: number): string => `600 ${size.toFixed(1)}px 'Geist Mono Variable'`;
      over.ink.font = font(74);
      const wide = over.ink.measureText(CHIP).width;
      const x0 = tx - wide / 2;
      CHIP.split(/(?=.)/).forEach((c, i) => {
        const f = clamp((t - chip - 0.04 - i * 0.03) / 0.42);
        if (f <= 0) return;
        const k = arrive(f);
        const [ex, ey] = [x0 + (wide / CHIP.length) * i, ty];
        const x = mix(neck[0], ex, k);
        const y = mix(neck[1], ey, f * f * (3 - 2 * f));
        over.ink.font = font(mix(20, 74, k));
        over.ink.fillStyle = rgb([255, mix(222, 242, k), mix(150, 214, k)], lit * smooth(f / 0.3));
        over.ink.fillText(c, x, y);
      });
      over.ink.strokeStyle = rgb([255, 226, 170], 0.6 * lit);
      draft(
        over.ink,
        [
          [x0, ty + 62],
          [x0 + wide, ty + 62],
        ],
        3,
        { to: arrive((t - chip - 0.1) / 0.7) },
      );
    }
    // "BOBCAT" comes off the wall and drops.
    if (falls < 0.9) {
      const [mx, my] = on.p(-15, end, 21);
      const f = Math.max(0, falls);
      over.ink.save();
      over.ink.translate(mx + 90 * f, my + 1900 * f * f - 60 * f);
      over.ink.rotate(-0.16 + 1.5 * f * f + 0.4 * f);
      mark(
        over.ink,
        'BOBCAT',
        104,
        here * (1 - smooth((f - 0.55) / 0.3)) * smooth((t - shelter - 0.1) / 0.3) * 0.95,
        'rgb(20 20 21)',
      );
      over.ink.restore();
    }
    over.shine(g, 0.9);
  };

  // ---- Home: a lamp left on, and a door.
  const goes = (frame: Frame): void => {
    const { t, g } = frame;
    const light = smooth((t - home + 0.26) / 0.33) * (1 - smooth((t - leave - 0.35) / 0.5));
    if (light <= 0) return;
    const on = stage(frame, porch, homeWay + 30, 1.12);
    const open = glide((t - home - 0.42) / 0.55);
    main.clear();
    const SIZE = 8.6;
    // Along the sidewalk, and up the walk to the door.
    const path: readonly V3[] = [
      [-46, 45, 0],
      [-26, 45, 0],
      [-8, 42, 0],
      [0, 33, 0],
      [0, 24, 0],
      [0, 9.5, 0],
    ];
    const run = Math.max(0, t - home + 0.2);
    const far = Math.min(69, 38 * run + 13);
    const at = walkOn(path, far);
    const spot = on.at(at.x, at.y);
    const still = 1 - smooth((far - 62) / 7);
    const step = smooth((far - 57) / 11);
    const cat: Cat = {
      ...spot,
      size: SIZE * on.scale,
      up: (PORCH.up * step) / SIZE,
      turn: on.turn(at.way),
      pose: walking(far / SIZE / STRIDE.trot, 1, still, 1),
      light,
      glow: 1.2,
    };
    drawPorch(ink, g, on, { drawn: clamp((t - home + 0.35) / 0.6), open, light }, () => {
      const kid = on.at(0.5, 3.6);
      drawPerson(
        ink,
        frame.room,
        {
          ...kid,
          size: 11.5 * on.scale,
          turn: on.turn(1.75),
          kneel: 1,
          open: arrive((t - home - 0.75) / 0.35),
          light: light * smooth((t - home - 0.55) / 0.25),
        },
        FOLK,
      );
    });
    drawCat(ink, frame.room, cat);
    main.underWords(214, 192);
    main.shine(g);
  };

  // ---- The end: along the top of the country, and onto the name.
  /** Where it lands: on the last letters of the name, in picture pixels. */
  const LEDGE = { x: 920, y: 449 } as const;
  const last = (frame: Frame): void => {
    const { t, g, ground, room } = frame;
    const starts = leave + 1.0;
    if (t < starts) return;
    const place = (lon: number): V2 => {
      const [x, y] = ground(world({ lon, lat: NORTH.lat }));
      const [px, py] = room.cast(x, y, 0);
      return [px, py];
    };
    const flat = flatRoom(0.2);
    main.clear();
    const springs = only - 0.42;
    const lands = only + 0.2;
    const seenHere = smooth((t - starts) / 0.4);
    const SIZE = 78;
    if (t < springs + 0.001) {
      const crouch = smooth((t - springs + 0.22) / 0.2);
      const f = clamp((t - starts) / (springs - 0.1 - starts));
      const [x, y] = place(mix(NORTH.from, NORTH.to, f));
      const [x0] = place(NORTH.from);
      const pose = walking((x - x0) / SIZE / STRIDE.trot, 0.7, 1 - crouch, 1 - crouch);
      drawCat(ink, flat, {
        x,
        y: 0,
        up: -y / SIZE,
        size: SIZE,
        turn: 0.12,
        pose: { ...toward(pose, { ...POSES.CROUCH, nod: 0.75 }, crouch), nod: 0.75 * crouch },
        light: seenHere,
      });
    } else {
      const [x0, y0] = place(NORTH.to);
      const f = clamp((t - springs) / (lands - springs));
      const x = mix(x0, LEDGE.x, 1 - (1 - f) ** 1.7);
      // Up steeply, a little over the edge, and down on it.
      const top = LEDGE.y - 12;
      const y =
        f < 0.8 ? mix(y0, top, 1 - (1 - f / 0.8) ** 2) : mix(top, LEDGE.y, ((f - 0.8) / 0.2) ** 2);
      const air =
        f < 0.22
          ? toward({ ...POSES.CROUCH, nod: 0.75 }, POSES.LEAP, f / 0.22)
          : toward(POSES.LEAP, POSES.LAND, smooth((f - 0.45) / 0.55));
      const down = glide((t - lands) / 0.5);
      const hang: Pose = {
        ...POSES.LIE,
        tail: [
          [-0.94, 0.02, 0.1],
          [-1.1, -0.08, 0.02],
          [-1.16, -0.12, -0.2],
          [-1.15 + 0.05 * Math.sin(t * 3), -0.12, -0.42],
          [-1.22 + 0.12 * Math.sin(t * 3 - 0.6), -0.12, -0.6],
        ],
      };
      const pose = alive(toward(air, hang, down), t);
      drawCat(ink, flat, {
        x,
        y: 0,
        up: -y / SIZE,
        size: SIZE,
        turn: mix(0.12, 0.3, down),
        pose: { ...pose, yaw: -0.75 * down },
        eyes: blink(t, [lands + 0.72]),
        light: 1,
      });
    }
    main.shine(g);
  };

  const draw = (frame: Frame): void => {
    const { t } = frame;
    if (t < back + 0.8) cover(frame);
    if (t > camera - 0.5 && t < letter + 0.4) seen(frame);
    if (t > letter - 0.2 && t < shelter + 0.4) told(frame);
    if (t > shelter - 0.1 && t < home + 0.4) found(frame);
    if (t > home - 0.32 && t < leave + 1) goes(frame);
    if (t > leave + 0.9) last(frame);
  };

  return {
    seat,
    open: (t) => during(t, camera - 0.6, letter - 0.25, 0.5, 0.5),
    lit: () => 0,
    point: (t) =>
      t < back
        ? 0
        : t < leave
          ? 1 - smooth((t - camera + 0.75) / 0.35)
          : smooth((t - leave - 0.3) / 0.5),
    tag: () => 0,
    draw,
  };
}

export function add3(a: V3, b: V3): V3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/** A place `far` meters along a soft way through `points` (right, down), and the way it goes. */
export function walkOn(points: readonly V3[], far: number): { x: number; y: number; way: number } {
  const line: V2[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map(
      (k) => points[Math.min(points.length - 1, Math.max(0, k))] ?? [0, 0, 0],
    ) as [V3, V3, V3, V3];
    for (let k = 0; k < 14; k++) {
      const f = k / 14;
      const one = (j: 0 | 1): number =>
        b[j] +
        0.5 *
          f *
          (c[j] -
            a[j] +
            f * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + f * (3 * (b[j] - c[j]) + d[j] - a[j])));
      line.push([one(0), one(1)]);
    }
  }
  const end = points.at(-1);
  if (end !== undefined) line.push([end[0], end[1]]);
  let left = Math.max(0, far);
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1] ?? [0, 0], line[i] ?? [0, 0]];
    const long = Math.hypot(bx - ax, by - ay);
    if (left <= long || i === line.length - 1) {
      const f = left / (long || 1);
      const k = Math.min(line.length - 1, i + 1);
      const [nx, ny] = line[k] ?? [bx, by];
      const [w0, w1] = [Math.atan2(by - ay, bx - ax), Math.atan2(ny - by, nx - bx)];
      const bend = i === line.length - 1 ? 0 : Math.atan2(Math.sin(w1 - w0), Math.cos(w1 - w0));
      return {
        x: mix(ax, bx, Math.min(1, f)),
        y: mix(ay, by, Math.min(1, f)),
        way: w0 + bend * clamp(f),
      };
    }
    left -= long;
  }
  return { x: 0, y: 0, way: 0 };
}
