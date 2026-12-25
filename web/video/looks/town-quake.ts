/**
 * "In this town, school has an earthquake on Monday": the quake a man had announced for that week in
 * 1990, the two days without school, and the quake that did not come. First the week as a timetable,
 * then the real town at the river's bend, a coin that falls on neither side, a recorder with nothing
 * to record, and the burger that was sold torn. Its words are the story's `inThisTown` block.
 *
 * Nothing breaks and nothing shakes fast: the school hops softly, once a beat. Nothing is blue but the
 * schools that closed, and the snow day on the board at our name.
 */
import { mercator } from '../camera.ts';
import { CREDIT } from '../street.ts';
import { BEAT } from '../town-time.ts';
import type { TownClock } from '../town-time.ts';
import { blinks, drawBlock, handsOf, pose, someone, strideOf } from './block.ts';
import type { Block } from './block.ts';
import { rgb } from './blob.ts';
import type { V2 } from './blob.ts';
import { drawHand } from './cookie-things.ts';
import { H, LAMP, W, arrive, chance, draft, gleam, glide, shape, sheet, stageAt } from './light.ts';
import type { Stage as Place } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Point, Seat } from './play.ts';
import type { Room } from './hen.ts';
import { drawRecorder } from './quake-recorder.ts';
import { LOOP, RIVER } from './quake-river.ts';
import {
  HAT,
  ORANGE,
  YELLOW,
  drawBall,
  drawBurger,
  drawCoin,
  drawDay,
  drawDust,
  drawHardHat,
  drawLetterBoard,
  drawLowTown,
  drawNeighbor,
  drawQuakeSchool,
  drawSlice,
  drawString,
  drawWedge,
  headOf,
  hopAt,
  pressAt,
  rocked,
  tilesOf,
} from './quake-things.ts';
import type { OnHead, Tile } from './quake-things.ts';
import { drawFlag } from './school-yard.ts';
import { drawToySchool } from './snowfall.ts';
import { spring } from './stand.ts';
import { drawPlate, onPut } from './sweets.ts';
import type { Put } from './sweets.ts';
import { sightOf } from './town-ground.ts';
import { COUNTRY, NORTH } from './town-play.ts';
import type { Stage, TownPlay, TownSet } from './town-play.ts';
import { drawBar, pane, wall } from './town-school.ts';
import { drawCredit } from './town-type.ts';

const UP = Math.PI / 2;
const deg = Math.PI / 180;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The day under the town's sign, as the story's facts have it. */
export const DAY = 'Mon, Dec 3, 1990';

/** The one who gets ready for it, the same from the front door to the burger. */
const KID = {
  age: 'child',
  kind: 0,
  shirt: 'sage',
  pants: 'dark',
  hair: 'short',
} as const satisfies Partial<Block>;
const TALL = 1.24;

/** When what she says happens, in seconds of the video. */
export function momentsOf({ said }: Pick<TownClock, 'said'>) {
  return {
    monday: said('Monday', 0),
    tuesday: said('Tuesday', 1),
    wednesday: said('Wednesday', 2),
    pizza: said('pizza', 2),
    town: said('New Madrid', 4),
    state: said('Missouri', 4),
    year: said('1990', 4),
    big: said('a big', 5),
    said: said('was', 5),
    even: said('50-50', 5),
    closed: said('closed', 6),
    both: said('both', 6),
    days: said('days', 6),
    quake: said('quake', 7),
    noQuake: said('was', 7),
    absent: said('absent', 7),
    sold: said('sold', 8),
    burgers: said('quakeburgers', 8),
    enough: said('enough', 9),
    slice: said('pizza', 9),
    nobody: said('Nobody', 10),
    quakes: said('quakes', 10),
    sticks: said('sticks', 10),
    snow: said('snow days', 10),
  };
}
export type Moments = ReturnType<typeof momentsOf>;

/** How far a school is closed at `t` when they close one after another: the `i`th of `count`, 0 to 1. */
export const closes = (t: number, from: number, to: number, i: number, count: number): number => {
  const long = 0.26;
  const mine = from + ((to - from - long) * i) / Math.max(1, count - 1);
  return smooth((t - mine) / long);
};

/** Three half turns and a half: on its edge, and turned so far that a little of its face is still seen. */
const EDGED = 3.5 * Math.PI - 0.4;
/** The coin's way at `f` of its fall, 0 to 1: how far it has turned, and how high it still is. */
export function coinAt(f: number): { turn: number; up: number } {
  const c = clamp(f);
  // It slows down towards the side it will not fall on, and shows each face for a moment.
  const goes = EDGED * (1 - (1 - c) ** 1.45);
  return { turn: goes - 0.36 * Math.sin(2 * goes) * (1 - c ** 3), up: 1 - c ** 2.4 };
}

/** How wide the board at our name is, and where its ten letters hang, from its middle. */
const BOARD = 530;
const LETTERS = [-216, -170, -121, -73, -24, 24, 73, 121, 170, 216] as const;
/**
 * Where a letter is `age` seconds after it let go: a small hop off the board to its side, and down past
 * the words, not over them. What it passes is in the middle of the picture; it falls near the edge.
 */
export function leapAt(age: number, from: number, way: -1 | 1, i: number): Omit<Tile, 'letter'> {
  const [HOP, PULL, OVER] = [460, 2900, 0.38];
  const x = ((way < 0 ? -478 : 497) - from) * (1 - (1 - clamp(age / OVER)) ** 1.25);
  const y = PULL * 0.5 * age * age - HOP * age;
  const out = smooth((Math.abs(from + x) - BOARD / 2 + 34) / 30);
  return {
    x,
    y,
    turn: way * (2.6 + 2.2 * chance(i, 71)) * age,
    grown: 1 - smooth((age - 0.58) / 0.18),
    // Dark on the lit board, and a light of its own in the night beside it.
    color: rgb([mix(33, 255, out), mix(19, 214, out), mix(12, 140, out)]),
  };
}

type Who = Omit<Block, 'x' | 'y' | 'size'> & { readonly tall: number };

export const quake = ({ hub, meter, places, clock }: TownSet): TownPlay => {
  const at = momentsOf(clock);
  const main = sheet();
  const { ink } = main;
  const stage = (more: Partial<Stage>): Stage => ({
    on: [0, 0], x: 180, y: 500, scale: 110, pitch: 78, bearing: 0, town: 0, ...more,
  }); // prettier-ignore
  const place = (frame: Frame): Place => stageAt(frame, [0, 0], 0, 1);
  const near = (since: number, by = 1): number => 1 + 0.018 * by * since;
  /** Draws on the sheet of light, and lays it on the picture. */
  const lit = (g: CanvasRenderingContext2D, much: number, draw: () => void): void => {
    main.clear();
    draw();
    main.shine(g, much);
  };
  const blockAt = (on: Place, [x, y]: Point, { tall, ...who }: Who): Block => ({
    ...who, ...on.at(x, y), turn: on.turn(who.turn), size: tall * on.scale,
  }); // prettier-ignore

  // ---- 0: the school that has it in its timetable.
  /** Where the camera looks: south, over the town to the river. */
  const SOUTH = 176;
  const HERE = { x: 180, y: 365 };
  const above = (since: number): Seat => ({
    on: hub,
    x: HERE.x,
    y: HERE.y,
    zoom: 15.42 + 0.026 * since,
    pitch: 60,
    bearing: SOUTH + 0.8 * since,
  });
  const opening = (frame: Frame): Place => stageAt(frame, hub, (SOUTH + 1.3) * deg, meter);
  /** The same as it stands in the very first picture, wherever the camera is now. */
  const atStart = (frame: Frame): Frame => {
    const seat = above(0);
    const size = 512 * 2 ** seat.zoom;
    return { ...frame, ...sightOf({ ...seat, size, scale: meter * size }) };
  };
  /** Half the school's width in meters: much larger than life, as a toy on the town. */
  const HALF = 142;
  /** The school, its neighbors, its ball and its board, `t` seconds into the video. */
  const yard = (frame: Frame, t: number): void => {
    const { g } = frame;
    const on = opening(frame);
    const k = on.wide / 2.05;
    const put = onPut(on.p, [0, 0, 0], HALF);
    const beats = (t - 0.07) / BEAT;
    const [up, press] = [hopAt(beats), pressAt(beats)];
    const way = Math.floor(Math.max(0, beats)) % 2 === 0 ? 1 : -1;
    const own = rocked(put, { up: 0.115 * up, turn: 0.026 * way * up, press: 0.035 * press });
    // The lawn, in the light of all the windows, and a path from the door to the board.
    const [gx, gy] = put(0, 1.1, 0);
    const deep = put(0, 3.1, 0)[1] - gy;
    g.save();
    g.translate(gx, gy);
    g.scale(1, deep / (560 * k));
    const grass = g.createRadialGradient(0, 0, 0, 0, 0, 560 * k);
    grass.addColorStop(0, 'rgb(118 104 54)');
    grass.addColorStop(0.5, 'rgb(70 65 35 / 0.94)');
    grass.addColorStop(0.8, 'rgb(38 37 21 / 0.6)');
    grass.addColorStop(1, 'rgb(18 19 13 / 0)');
    g.fillStyle = grass;
    g.beginPath();
    g.arc(0, 0, 560 * k, 0, 7);
    g.fill();
    g.restore();
    shape(g, [put(-0.17, 0.4, 0), put(0.17, 0.4, 0), put(0.24, 2, 0), put(-0.24, 2, 0)], 'rgb(168 128 84 / 0.55)'); // prettier-ignore
    // The neighbors: nothing of theirs moves.
    lit(g, 0.24, () => {
      for (const [x, y, s, seed] of [
        [-1.5, -0.42, 0.19, 1],
        [1.5, -0.46, 0.19, 3],
        [-1.44, 0.42, 0.23, 2],
        [1.46, 0.36, 0.23, 4],
      ] as const) {
        drawNeighbor(ink, onPut(put, [x, y, 0], s), seed, 3 * k);
      }
    });
    // Its shadow stays on the ground, and is smaller the higher it is.
    const shadow = Array.from({ length: 32 }, (_, i): V2 => {
      const a = (i / 32) * Math.PI * 2;
      return put(Math.cos(a) * mix(1.08, 0.98, up), 0.02 + Math.sin(a) * mix(0.44, 0.36, up), 0);
    });
    shape(g, shadow, `rgb(4 3 2 / ${mix(0.75, 0.6, up).toFixed(3)})`);
    const flag = (frame_: Frame): void => {
      drawFlag({ ...frame_, scale: 1, ground: () => [0.66, -0.05], room: { ...frame_.room, cast: (x, y, h) => [...own(x, y, h + 0.5), 1] } }, hub, { tall: 0.46, t }); // prettier-ignore
    };
    flag(frame);
    lit(g, 0.34, () => {
      drawQuakeSchool(ink, own, 3.4 * k);
    });
    // The ball on the lawn goes with it, a little later and higher.
    const late = beats - 0.05;
    const [bx, by] = put(-1.1, 0.4, 0.075 + 0.2 * hopAt(late, 0.7));
    const [fx, fy] = put(-1.1, 0.42, 0);
    g.fillStyle = `rgb(4 3 2 / ${mix(0.7, 0.35, hopAt(late, 0.7)).toFixed(3)})`;
    g.beginPath();
    g.ellipse(fx, fy + 4 * k, 26 * k, 10 * k, 0, 0, 7);
    g.fill();
    lit(g, 0.3, () => {
      drawBall(ink, [bx, by], 25 * k, 0.5 + 0.6 * Math.floor(Math.max(0, late)) + 0.6 * glide(late - Math.floor(late)), pressAt(late, 0.7)); // prettier-ignore
    });
    // The board: whole in the first picture. All the hopping has loosened one letter by the time she says Monday.
    const [px, foot] = put(0, 2.62, 0);
    const slips = t - at.monday - 0.1;
    const hangs = slips <= 0 ? 0 : 0.3 * (1 - Math.exp(-slips * 5) * Math.cos(slips * 11));
    lit(g, 0.2, () => {
      const wide = 640 * k;
      const high = (346 / 700) * wide;
      drawLetterBoard(ink, {
        x: px,
        top: foot - high - 52 * k,
        wide,
        posts: 52 * k,
        rows: [
          { row: 0, tiles: tilesOf('MONDAY:') },
          { row: 1, tiles: tilesOf('EARTHQUAKE').map((one, i, all): Tile => (i === all.length - 1 ? { ...one, turn: hangs } : one)) }, // prettier-ignore
        ],
      });
    });
  };

  // ---- 1, 2 and 9: the kid.
  /** Two hats, each at its own place on a head, or wherever its `at` is. */
  const hats = (head: OnHead, unit: number, lifts: readonly (number | null)[]): void => {
    lifts.forEach((lift, i) => {
      if (lift === null) return;
      drawHardHat(ink, head, HAT.sits + i * HAT.stacks + lift, i === 0 ? YELLOW : ORANGE, unit);
    });
  };

  /** Where an arm of theirs begins: -1 is on our left. */
  const shoulder = (head: OnHead, way: number): V2 => head(0.06, way * 0.2, -0.1);
  /** An arm from the shoulder to what it holds, over the table. */
  const sleeve = (from: V2, to: V2, unit: number): void => {
    ink.lineCap = 'round';
    ink.strokeStyle = 'rgb(186 224 166)';
    draft(ink, [from, to], 0.125 * unit);
    ink.strokeStyle = 'rgb(58 88 50)';
    draft(ink, [from, to], 0.1 * unit);
    drawHand(ink, to, 0.12 * unit);
  };

  // ---- 3: from the country down to the river's bend.
  const far = RIVER.map(([lon, lat]) => mercator({ lon, lat }));
  const loop = LOOP.map(([lon, lat]) => mercator({ lon, lat }));
  /** The river, `wide` meters from bank to bank, or a line of light when that is less than a hair. */
  const river = (frame: Frame, line: readonly Point[], wide: number, light: number): void => {
    if (light <= 0) return;
    const { g, room, ground, scale } = frame;
    const banks: [V2[], V2[]] = [[], []];
    const half = (Math.max(wide, 3.2 / (3 * scale)) * meter) / 2;
    line.forEach((p, i) => {
      const [a, b] = [line[i - 1] ?? p, line[i + 1] ?? p];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, ny] = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
      const seen = [half, -half].map((h) => room.cast(...ground([p[0] + nx * h, p[1] + ny * h]), 0)); // prettier-ignore
      if (seen.some(([, , deep]) => deep < 80)) return;
      seen.forEach(([x, y], k) => banks[k === 0 ? 0 : 1].push([x, y]));
    });
    if (banks[0].length < 2) return;
    const all = [...banks[0], ...[...banks[1]].reverse()];
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineJoin = 'round';
    for (const [w, much] of [
      [34, 0.05],
      [14, 0.1],
    ] as const) {
      g.strokeStyle = rgb([226, 214, 196], much * light);
      draft(g, all, w, { closed: true });
    }
    shape(g, all, rgb([172, 164, 152], 0.36 * light));
    g.strokeStyle = rgb([255, 240, 214], 0.62 * light);
    for (const bank of banks) draft(g, bank, 2.6);
    g.restore();
  };
  /** The night's light on the water near by: short level strokes that come and go slowly. */
  const glints = (frame: Frame, t: number, light: number): void => {
    if (light <= 0) return;
    const { g, room, ground, bearing } = frame;
    const [c, n] = [Math.cos(bearing) * meter, Math.sin(bearing) * meter];
    for (let i = 0; i < 260; i++) {
      const f = chance(i, 81) * (loop.length - 1);
      const [a, b] = [loop[Math.floor(f)] ?? hub, loop[Math.ceil(f)] ?? hub];
      const x = mix(a[0], b[0], f % 1) + (chance(i, 82) - 0.5) * 640 * meter;
      const y = mix(a[1], b[1], f % 1) + (chance(i, 83) - 0.5) * 640 * meter;
      const long = 26 + 60 * chance(i, 84);
      const [x0, y0, deep] = room.cast(...ground([x - c * long, y - n * long]), 0);
      const [x1, y1] = room.cast(...ground([x + c * long, y + n * long]), 0);
      if (deep < 80 || Math.max(x0, x1) < 0 || Math.min(x0, x1) > W || y0 < 0 || y0 > H) continue;
      const shows = Math.sin(t * (1.1 + 0.9 * chance(i, 85)) + 40 * chance(i, 86));
      if (shows <= 0) continue;
      g.strokeStyle = rgb([255, 236, 204], 0.62 * light * shows);
      draft(g, [[x0, y0], [x1, y1]], 3.4); // prettier-ignore
    }
  };
  const drop = (since: number): Seat => {
    const [bend, town] = [smooth((since - 0.24) / 0.82), smooth((since - 1.28) / 0.92)];
    const held = Math.max(0, since - 1.9);
    return {
      on: hub,
      x: 180,
      y: mix(mix(400, 352, bend), 446, town),
      zoom: mix(4.7 + 0.25 * since, 10.75, bend) + (15.7 - 10.75) * town + 0.045 * held,
      pitch: 18 * bend + 43 * town,
      bearing: 24 * bend + (SOUTH - 24) * glide((since - 1.1) / 1.2) + 1.6 * held,
    };
  };

  // ---- 6: the county from above.
  /** Its schools from the north down to the town at the bend; those of one yard stand a little apart. */
  const county = places
    .map((one, i) => ({ one, i }))
    .sort((a, b) => a.one[1] - b.one[1] || a.i - b.i);
  const home = county.reduce((best, each) => (Math.hypot(each.one[0] - hub[0], each.one[1] - hub[1]) < Math.hypot(best.one[0] - hub[0], best.one[1] - hub[1]) ? each : best), county[0] ?? { one: hub, i: 0 }); // prettier-ignore
  const order = [...county.filter((each) => each !== home), home];
  const APART: readonly V2[] = [[0, 0], [-62, 4], [62, 4], [0, 78]]; // prettier-ignore
  /** How many of the schools before it stand within a kilometer of it. */
  const shares = (k: number): number => {
    const mine = order[k]?.one ?? hub;
    const close = order.filter(({ one }) => Math.hypot(one[0] - mine[0], one[1] - mine[1]) < 1000 * meter); // prettier-ignore
    return close.length < 2 ? 0 : 1 + close.findIndex((each) => each === order[k]);
  };
  const middle = mercator({ lon: -89.566, lat: 36.664 });

  // ---- 10: the board at our name.
  const goneAt = (left: number): number => smooth((0.3 - left) / 0.26);

  return {
    0: {
      seat: ({ since }) => above(since),
      // Above the roof, however high the school hops.
      captions: 0.369,
      sign: { x: 180, y: 173 },
      draw: (frame, { t }) => {
        river(frame, loop, 900, 0.8);
        glints(frame, t, 1);
        yard(frame, t);
      },
    },

    // At the front door: one hat for Monday, one more for Tuesday.
    1: {
      stage: ({ since }) => stage({ y: 506, scale: 176 * near(since, 1.6), pitch: 82 }),
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g, room } = frame;
        const on = place(frame);
        const back = -0.5;
        lit(g, 0.36, () => {
          wall(ink, on, back, on.p(0.1, back, 1.3), 0.5);
          // Boards of the wall, a door with a window in it, a lamp beside it, a mat.
          ink.strokeStyle = 'rgb(255 222 176 / 0.13)';
          for (let u = 0.2; u < 3; u += 0.2) draft(ink, [on.p(-3, back, u), on.p(3, back, u)], 3); // prettier-ignore
          pane(ink, on, [[-0.62, back, 0], [0.62, back, 0], [0.62, back, 2.02], [-0.62, back, 2.02]], [226, 190, 146], { holds: 0.2, fat: 1.2 }); // prettier-ignore
          pane(ink, on, [[-0.5, back, 0], [0.5, back, 0], [0.5, back, 1.9], [-0.5, back, 1.9]], [214, 96, 58], { holds: 0.5, fat: 1.2 }); // prettier-ignore
          pane(ink, on, [[-0.32, back, 1.24], [0.32, back, 1.24], [0.32, back, 1.72], [-0.32, back, 1.72]], LAMP, { holds: 0.86 }); // prettier-ignore
          ink.strokeStyle = 'rgb(150 62 34)';
          draft(ink, [on.p(0, back, 1.24), on.p(0, back, 1.72)], 7);
          draft(ink, [on.p(-0.32, back, 1.48), on.p(0.32, back, 1.48)], 7);
          pane(ink, on, [[-0.34, back, 0.2], [0.34, back, 0.2], [0.34, back, 1.02], [-0.34, back, 1.02]], [226, 130, 86], { holds: 0.12, line: 0.6 }); // prettier-ignore
          pane(ink, on, [[-0.62, 0.02, 0.012], [0.62, 0.02, 0.012], [0.62, 0.62, 0.012], [-0.62, 0.62, 0.012]], [206, 150, 96], { holds: 0.36 }); // prettier-ignore
          pane(ink, on, [[0.84, back, 1.52], [1.0, back, 1.52], [1.03, back, 1.78], [0.81, back, 1.78]], LAMP, { holds: 0.95 }); // prettier-ignore
          pane(ink, on, [[-1.5, back, 0.9], [-0.86, back, 0.9], [-0.86, back, 1.72], [-1.5, back, 1.72]], LAMP, { holds: 0.5 }); // prettier-ignore
        });
        gleam(g, on.p(0.92, back, 1.65), 300, LAMP, 0.4 + 0.02 * Math.sin(since * 3));
        // The first goes on in the pause; the second comes down by itself.
        const first = 0.3;
        const lands = at.tuesday + 0.09;
        const sits = clamp((since - 0.04) / (first - 0.04)) ** 1.6;
        const falls = clamp((t - lands + 0.3) / 0.3) ** 2;
        const hit = t - lands;
        const duck = hit <= 0 ? 0 : Math.exp(-hit * 7) * Math.abs(Math.sin(hit * 13));
        const tipped = hit <= 0 ? 0 : 0.13 * Math.exp(-hit * 4.5) * Math.sin(hit * 15);
        const arms = 1 - smooth((since - first - 0.06) / 0.22);
        const glance = pose(t, at.tuesday - 0.34, 0.12, 0.16);
        const who = blockAt(on, [0, 0.3], {
          ...KID,
          hair: sits > 0.75 ? 'none' : 'short',
          bag: 'coral',
          tall: TALL,
          turn: UP,
          cheer: arms,
          nod: -0.2 * glance + 0.16 * duck,
          shrug: 0.7 * duck,
          mood: 'flat',
          blink: hit > 0 && hit < 0.13 ? 1 : 0,
        });
        drawBlock(g, room, who);
        const head = headOf(room, who);
        const unit = TALL * on.wide;
        lit(g, 0.36, () => {
          hats(head, unit, [mix(0.2, 0, sits), null]);
          if (arms > 0.5 && sits < 1) {
            const { left, right } = handsOf(room, who);
            for (const hand of [left, right]) drawHand(ink, hand, 0.12 * unit);
          }
          if (falls > 0) {
            const high = mix(0.95, 0, falls) + 0.05 * duck;
            const [ax, ay] = head(0, 0, HAT.sits + HAT.stacks + high);
            ink.save();
            ink.translate(ax, ay);
            ink.rotate(tipped + 0.24 * (1 - falls));
            ink.translate(-ax, -ay);
            hats(head, unit, [null, high]);
            ink.restore();
          }
        });
        if (hit > 0 && hit < 0.4) {
          // Three short lines of light, as when something clicks into its place.
          const [ax, ay] = head(0, 0, 0.55);
          g.strokeStyle = `rgb(255 226 160 / ${(1 - hit / 0.4).toFixed(3)})`;
          for (const a of [-2.5, -2.05, -1.1, -0.65]) {
            const [r0, r1] = [0.27 * unit + 130 * hit, 0.27 * unit + 60 + 190 * hit];
            draft(g, [[ax + Math.cos(a) * r0, ay + Math.sin(a) * r0], [ax + Math.cos(a) * r1, ay + Math.sin(a) * r1]], 9); // prettier-ignore
          }
        }
      },
    },

    // Wednesday: both hats off, and the slice comes.
    2: {
      stage: ({ since }) => stage({ y: 545, scale: 184 * near(since), pitch: 68, bearing: 1.5 - since }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g, room } = frame;
        const on = place(frame);
        kitchen(g, on);
        const comes = at.pizza - 0.1;
        const takes = smooth((since - 0.1) / 0.2);
        const lays = glide((since - 0.24) / 0.5);
        const free = smooth((since - 0.76) / 0.2);
        const glad = pose(t, comes + 0.22, 0.2);
        const who = blockAt(on, [0.02, -0.42], {
          ...KID,
          hair: since < 0.24 ? 'none' : 'short',
          tall: TALL,
          turn: UP,
          cheer: glad,
          look: 0.5 * pose(t, comes - 0.24, 0.16, 0.3) + -0.3 * smooth(lays / 0.5) * (1 - free),
          hop: 0.05 * glad * Math.abs(Math.sin((t - comes) * 8)),
          mood: glad > 0.3 ? 'smile' : 'flat',
          blink: blinks(6, t),
        });
        drawBlock(g, room, who);
        const unit = TALL * on.wide;
        const head = headOf(room, { ...who, look: 0, hop: 0 });
        lit(g, 0.4, () => {
          drawBar(ink, on, { y: -0.12, deep: 0.98, up: TABLE });
        });
        lit(g, 0.36, () => {
          // The two go through the air as one and lie down on the table.
          const [x, y, z] = [mix(0, -0.55, lays), mix(0, 0.12, lays), lays];
          const lie = on.p(x, y, TABLE);
          const [sx, sy] = head(0, 0, HAT.sits);
          const [cx, cy] = [mix(sx, lie[0], z), mix(sy, lie[1] - 0.03 * unit, z) - 150 * Math.sin(Math.PI * lays)]; // prettier-ignore
          const moved: OnHead = (...p) => {
            const [hx, hy] = head(...p);
            return [hx - sx + cx, hy - sy + cy];
          };
          hats(moved, unit, [0, 0]);
          // Both hands on them, until they lie there.
          const holds = takes * (1 - free);
          if (holds > 0) {
            for (const way of [-1, 1]) {
              const from = shoulder(head, way);
              const to: V2 = [cx + way * 0.25 * unit, cy - 0.02 * unit];
              sleeve(from, [mix(from[0], to[0], holds), mix(from[1], to[1], holds)], unit);
            }
          }
        });
        const slides = arrive((t - comes) / 0.42);
        if (t > comes - 0.02) {
          lit(g, 0.36, () => {
            const x = mix(1.8, 0.16, slides);
            const put = onPut(on.p, [x, 0.4, TABLE], 0.8);
            // Its cheese has not let go of the rest: that is somewhere out there.
            [
              [0.3, -0.08, -96, 46],
              [0.42, -0.01, -34, 74],
              [0.4, 0.03, 20, 58],
              [0.28, 0.09, 74, 40],
            ].forEach(([u = 0, v = 0, high = 0, wide = 0], i) => {
              const from = put(u, v, 0.03);
              const [, level] = put(0.5, 0, 0);
              drawString(ink, from, [1420, level + high], wide, 20 + 30 * slides + 10 * (i % 2) + 5 * Math.sin(t * 6 + i)); // prettier-ignore
            });
            drawSlice(ink, put);
          });
        }
      },
    },

    // The real town.
    3: {
      seat: ({ since }) => drop(since),
      sign: { x: 180, y: 206 },
      lights: [1.96, 0.2],
      captions: 0.46,
      // The sign says the town and the state, and the day comes under it as she says the year.
      written: ({ t }) => t < at.state - 1e-6,
      plate: ({ t }) => ({ text: DAY, down: spring((t - at.year + 0.1) / 0.3, 2.2) }),
      draw: (frame, { since }) => {
        const { g } = frame;
        const { zoom } = drop(since);
        const high = 1 - smooth((zoom - 8.4) / 1.4);
        river(frame, far, 0, high);
        river(frame, loop, 900, 1 - high);
        glints(frame, since, smooth((zoom - 9.6) / 1));
        // The far river is the street map's too, and the map's own credit comes later.
        drawCredit(g, CREDIT, 1 - smooth((zoom - 6.4) / 0.4));
        const [hx, hy] = frame.room.cast(...frame.ground(hub), 0);
        const wave = clamp(since / 0.7);
        if (wave < 1) {
          g.strokeStyle = `rgb(255 222 176 / ${(0.75 * (1 - wave)).toFixed(3)})`;
          g.lineWidth = 6;
          g.beginPath();
          g.arc(hx, hy, 46 + 190 * arrive(wave), 0, 7);
          g.stroke();
        }
      },
    },

    // A coin of light over the roofs.
    5: {
      seat: ({ since }) => ({
        on: [hub[0] + 96 * meter, hub[1] + 62 * meter],
        x: 180,
        y: 336,
        zoom: 16.4 + 0.03 * since,
        pitch: 61,
        bearing: SOUTH + 6 + 1.6 * since,
      }),
      sign: null,
      captions: 0.235,
      written: ({ t }) => t < at.said - 1e-6,
      draw: (frame, { t, shot }) => {
        const { g } = frame;
        const on = stageAt(
          frame,
          [hub[0] + 96 * meter, hub[1] + 62 * meter],
          (SOUTH + 8) * deg,
          meter,
        );
        const lands = at.even + 0.06;
        const f = clamp((t - shot.from + 0.1) / (lands - shot.from + 0.1));
        const { turn, up } = coinAt(f);
        const age = t - lands;
        const rocks =
          age <= 0
            ? 0
            : 0.085 * Math.exp(-age * 4.2) * Math.sin(age * 15) +
              0.012 * Math.sin(age * 5) * smooth(age / 0.5);
        const settle = age <= 0 ? 0 : 0.05 * Math.exp(-age * 5) * Math.abs(Math.sin(age * 15));
        const r = 244 / on.wide;
        const foot: V2 = [0, 500 / on.wide];
        const put = onPut(on.p, [foot[0], foot[1], 0]);
        // Its light on the ground, and its shadow.
        const [gx, gy] = put(0, 0, 0);
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.translate(gx, gy);
        g.scale(1, 0.42);
        gleam(g, [0, 0], 620, [255, 206, 130], mix(0.16, 0.42, f));
        g.restore();
        g.fillStyle = `rgb(4 3 2 / ${mix(0.25, 0.7, f).toFixed(3)})`;
        g.beginPath();
        g.ellipse(gx, gy, mix(250, 170, f), mix(60, 40, f), 0, 0, 7);
        g.fill();
        lit(g, 0.42, () => {
          drawCoin(ink, onPut(put, [0, 0, (up * 240) / on.wide + settle * r]), { r, thick: r * 0.8, turn: turn + 0.05 * Math.max(0, age), lean: rocks, lit: spring((t - at.even - 0.12) / 0.26, 2.2) }); // prettier-ignore
        });
        drawDust(g, put, r * 0.5, age, 1.2);
      },
    },

    // Both days: the schools of the county.
    6: {
      seat: ({ since }) => ({
        on: middle, x: 136, y: 334, zoom: 10.12 + 0.03 * since, pitch: 50, bearing: -3 + 1.6 * since,
      }), // prettier-ignore
      sign: null,
      captions: 0.235,
      draw: (frame, { t, shot }) => {
        const { g, room, ground, scale } = frame;
        river(frame, loop, 1100, 0.9);
        glints(frame, t, 0.8);
        const count = order.length;
        const [from, to] = [shot.from + 0.16, at.both + 0.12];
        const jump = t - at.days;
        const seen = order.map(({ one }, k) => {
          const [dx, dy] = APART[shares(k)] ?? [0, 0];
          const lies: Point = [one[0] + (dx / (3 * scale)) * meter, one[1] + (dy / (3 * scale)) * meter]; // prettier-ignore
          return { lies, k, y: room.cast(...ground(lies), 0)[1] };
        });
        [...seen]
          .sort((a, b) => a.y - b.y)
          .forEach(({ lies, k }) => {
            const own = jump - 0.05 * chance(k, 3);
            drawToySchool(frame, lies, {
              size: 104 / (3 * scale),
              closed: closes(t, from, to, k, count),
              hop: own <= 0 ? 0 : 0.3 * Math.abs(Math.sin(own * 7)) * Math.exp(-own * 1.8),
              t: t + k * 0.7,
            });
          });
        // The last one is out of the door of the last one to close, and off the lawn.
        const door = seen.at(-1)?.lies ?? hub;
        const [doorX, doorY] = room.cast(...ground(door), 0);
        const goes = clamp((t - to + 0.16) / (shot.to - to + 0.1));
        if (goes > 0) {
          // Seen from the side, as the houses are, and not from above like the land.
          const lawn: Room = {
            eye: [0, 4000, 900],
            cast: (x, y, h) => [doorX + x, doorY + 92 + 0.26 * y - 0.97 * h, 2000 - 0.97 * y - 0.26 * h], // prettier-ignore
          };
          const run = 310 * goes ** 1.1;
          drawBlock(g, lawn, {
            age: 'child', kind: 2, shirt: 'yellow', pants: 'dark', hair: 'long', bag: 'coral',
            x: 24 + run,
            y: 90 * goes,
            size: 236,
            turn: 0.95,
            run: 0.35,
            walk: 1,
            step: (run / 236 / strideOf({ age: 'child', run: 0.35 })) * Math.PI * 2,
            hop: 0.17 * Math.abs(Math.sin(goes * Math.PI * 3)),
            cheer: 0.85 + 0.15 * Math.sin(t * 12),
            mood: 'smile',
            light: smooth(goes / 0.06),
          }); // prettier-ignore
        }
        drawDay(g, [354, 912], 'Mon', spring((t - at.both - 0.02) / 0.24, 2.6));
        drawDay(g, [640, 912], 'Tue', spring((t - at.days - 0.02) / 0.24, 2.6));
      },
    },

    // The recorder.
    7: {
      stage: ({ since }) => stage({ y: 520, scale: 150 + since, pitch: 60 }),
      captions: 0.235,
      written: ({ t }) => t < at.noQuake - 1e-6,
      draw: ({ g }, { t, since }) => {
        g.fillStyle = 'rgb(7 6 7)';
        g.fillRect(0, 0, W, H);
        gleam(g, [540, 900], 1050, LAMP, 0.3);
        lit(g, 0.16, () => {
          drawRecorder(ink, { t, since, from: at.absent - 0.1, to: at.absent + 0.58 });
        });
      },
    },

    // The burger in the street.
    8: {
      stage: ({ since }) => stage({ y: 474, scale: 43 * near(since), pitch: 76, bearing: 1.5 - 1.5 * since }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g, room } = frame;
        const on = place(frame);
        // It is a small town: low houses, and no more of them than that.
        drawLowTown(g, 1.5 - 1.5 * since);
        const lands = at.burgers + 0.02;
        const age = t - lands;
        const falls = clamp((age + 0.42) / 0.42);
        // The street it is as wide as: two kerbs and the line in the middle.
        lit(g, 0.2, () => {
          for (const [y, w] of [
            [-4.1, 5],
            [4.1, 8],
          ] as const) {
            ink.strokeStyle = 'rgb(255 224 172 / 0.7)';
            draft(ink, [on.p(-9, y), on.p(9, y)], w);
          }
          for (let x = -9; x < 9; x += 1.5) {
            shape(ink, [on.p(x, -0.1), on.p(x + 0.8, -0.1), on.p(x + 0.8, 0.1), on.p(x, 0.1)], 'rgb(255 224 172 / 0.5)'); // prettier-ignore
          }
        });
        // First the plate: on its edge as the shot begins, it rings itself flat, as a coin does.
        const down = since + 0.02;
        const rings = Math.exp(-down * 3.2);
        const spin = 11 * down + 5 * down * down;
        const hit = age <= 0 ? 0 : Math.exp(-age * 7) * Math.abs(Math.sin(age * 15));
        const [PLATE, R] = [3.05, 2.42];
        const tip = 0.3 * rings * smooth((0.94 - down) / 0.3);
        const lies = onPut(on.p, [0, 0.2, 0.1 + 0.16 * hit]);
        const tipped: Put = (x, y, z) =>
          lies(x, y, z + tip * (PLATE + x * Math.cos(spin) + y * Math.sin(spin)));
        lit(g, 0.34, () => {
          drawPlate(ink, tipped, PLATE);
        });
        const shade = Array.from({ length: 40 }, (_, i) => on.p(Math.cos((i / 20) * Math.PI) * R * mix(0.5, 1.04, falls), 0.25 + Math.sin((i / 20) * Math.PI) * R * mix(0.4, 1, falls), 0.36)); // prettier-ignore
        shape(g, shade, `rgb(110 72 44 / ${(0.46 * falls).toFixed(3)})`);
        const press = age <= 0 ? 0 : clamp(age / 0.05) * Math.exp(-age * 9) * Math.cos(age * 20);
        const high = 11 * (1 - falls ** 2);
        const opens =
          age <= 0 ? 0.07 : 0.07 + 0.085 * (1 - Math.exp(-age * 9) * Math.cos(age * 14));
        const hop = age <= 0.04 ? 0 : 0.11 * Math.exp(-age * 5) * Math.abs(Math.sin((age - 0.04) * 12)); // prettier-ignore
        if (falls > 0) {
          lit(g, 0.36, () => {
            drawBurger(ink, onPut(on.p, [0, 0.2, 0.34 + high], R), {
              press,
              gap: opens,
              hop,
              seeds: (i) => {
                const f = (age - 0.05 - 0.05 * chance(i, 61)) / (0.34 + 0.14 * chance(i, 62));
                return f <= 0 || f >= 1 ? 0 : (0.2 + 0.26 * chance(i, 63)) * 4 * f * (1 - f);
              },
            });
          });
        }
        drawDust(g, onPut(on.p, [0, 0.4, 0]), 3.2, age, 1.1);
        // Two who came for it: they watch the plate, then the sky, then what came out of it.
        [
          { x: -3.02, y: 2.75, turn: 0.75, seed: 9 },
          { x: 3.02, y: 2.85, turn: Math.PI - 0.75, seed: 14 },
        ].forEach(({ x, y, turn, seed }, i) => {
          const jump = age - 0.05 * i;
          const start = down - 0.05 * i;
          const looks = smooth((down - 0.42 - 0.08 * i) / 0.16) * (1 - smooth((age - 0.3) / 0.25));
          const up = (one: number, much: number): number => (one <= 0 ? 0 : much * Math.exp(-one * 5) * Math.abs(Math.sin(one * 10))); // prettier-ignore
          drawBlock(g, room, blockAt(on, [x, y], {
            ...someone(seed), hat: 'none', tall: 1.7, turn,
            nod: -0.42 * looks,
            hop: up(jump, 0.2) + up(start, 0.1),
            cheer: 0.95 * pose(t, lands + 0.5 + 0.08 * i, 0.2),
            mood: looks > 0.4 ? 'oh' : 'smile',
            blink: blinks(seed, t),
          })); // prettier-ignore
        });
      },
    },

    // The same table, the same kid.
    9: {
      stage: ({ since }) => stage({ y: 545, scale: 184 * near(since), pitch: 68, bearing: since - 1.5 }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g, room } = frame;
        const on = place(frame);
        kitchen(g, on);
        const pulls = glide((since - 0.02) / 0.5);
        const looks = pose(since, 0.42, 0.18, 0.3);
        const shrugs = pose(t, at.enough - 0.02, 0.13, 0.16);
        const bites = pose(t, at.slice - 0.06, 0.13, 0.15);
        const bitten = smooth((t - at.slice - 0.08) / 0.04);
        const chews = bitten * (1 - bites) * Math.sin((t - at.slice) * 17);
        const who = blockAt(on, [0.23, -0.42], {
          ...KID,
          hair: 'none',
          tall: TALL,
          turn: UP - 0.06,
          shrug: 0.5 * shrugs,
          tilt: 0.17 * shrugs,
          look: -0.42 * (1 - pulls) + 0.2 * looks * (1 - shrugs),
          nod: 0.16 * looks * (1 - shrugs) + 0.12 * bites + 0.05 * chews,
          mood: bites > 0.3 && bitten < 0.5 ? 'oh' : bitten > 0.5 ? 'smile' : 'flat',
          blink: Math.max(bitten > 0.5 && t - at.slice < 0.5 ? 1 : 0, blinks(7, t)),
        });
        drawBlock(g, room, who);
        const unit = TALL * on.wide;
        const head = headOf(room, who);
        lit(g, 0.36, () => {
          hats(head, unit, [0, 0.012 * Math.abs(chews)]);
        });
        const R = 0.32;
        const B: V2 = [-0.45, 0.3];
        lit(g, 0.4, () => {
          drawBar(ink, on, { y: -0.12, deep: 0.98, up: TABLE });
          drawPlate(ink, onPut(on.p, [B[0], B[1], TABLE]), 0.42);
        });
        lit(g, 0.34, () => {
          drawBurger(ink, onPut(on.p, [B[0], B[1], TABLE + 0.05], R), { gap: 0.13, cut: 1 });
          // The wedge: out of the burger, down beside the chin, up to the mouth and back again.
          const size = 0.44 * unit;
          const from = on.p(B[0] + 0.22, B[1] + 0.2, TABLE + 0.26);
          const [mx, my] = headOf(room, { ...who, nod: 0, tilt: 0, shrug: 0 })(0.2, 0, 0.09);
          const held: V2 = [mx + mix(0.28, 0.2, bites) * unit, my + mix(0.24, 0.11, bites) * unit - 0.03 * unit * shrugs]; // prettier-ignore
          const [cx, cy] = [mix(from[0], held[0], pulls), mix(from[1], held[1], pulls)];
          const tilt = mix(0.02, 0.36, pulls) + 0.12 * bites;
          const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
          const put: Put = (x, _, z) => [cx + (x * c + z * s) * size, cy + (x * s - z * c) * size];
          // Its cheese comes along, longer and longer, and lets go at last.
          const lets = smooth((t - at.enough - 0.02) / 0.2);
          if (lets < 1) {
            const root = on.p(B[0] + 0.15, B[1] + 0.12, TABLE + 0.22);
            [
              [-0.42, 0.05],
              [-0.3, 0.02],
              [-0.16, 0.0],
            ].forEach(([x = 0, z = 0], i) => {
              const a = put(x, 0, z);
              const b: V2 = [root[0] - 8 * i, root[1] - 14 + 24 * i];
              drawString(ink, [mix(a[0], b[0], lets), mix(a[1], b[1] + 26, lets)], b, (40 - 7 * i) * (1 - 0.6 * lets), 26 + 16 * i); // prettier-ignore
            });
          }
          const palms = [put(-0.06, 0, -0.26), put(0.36, 0, -0.25)];
          palms.forEach((palm, i) => {
            sleeve(shoulder(head, i === 0 ? -1 : 1), palm, unit);
          });
          drawWedge(ink, put, bitten);
          for (const palm of palms) drawHand(ink, palm, 0.12 * unit);
        });
      },
    },

    // Our name, and the board beside it.
    10: {
      seat: ({ since, left }) => {
        const falls = clamp((0.5 - left) / 0.5) ** 2;
        const slow = 0.03 * since;
        const zoom = COUNTRY.zoom + slow;
        const size = 512 * 2 ** zoom;
        const [cx, cy] = mercator(COUNTRY);
        const y = COUNTRY.y + NORTH * (2 ** slow - 1);
        return {
          on: hub,
          x: mix(COUNTRY.x + (hub[0] - cx) * size, HERE.x, smooth(falls)),
          y: mix(y + (hub[1] - cy) * size, HERE.y, smooth(falls)),
          zoom: zoom + 3 * falls,
          pitch: 0,
          bearing: 0,
        };
      },
      written: ({ left }) => left > 0.2,
      // Between the board that hangs from our name and the number of the closed schools.
      captions: 0.487,
      draw: () => undefined,
      over: (frame, { t, left, shot, aside, small }) => {
        const { g } = frame;
        // It hangs from our name from the cut on, where our line would stand, and goes before the picture
        // that all these videos share.
        const leaves = smooth((t - clock.seconds + 0.22) / 0.2);
        if (small > 0) {
          g.fillStyle = 'rgb(0 0 0)';
          g.fillRect(0, 598, W, 82);
        }
        if (leaves < 1 && aside <= 0) {
          const falls = clamp((t - shot.from + 0.1) / 0.24) ** 2;
          const drops = (n: number): number => at.quakes + 0.04 + 0.072 * n;
          const count = 10;
          // Each letter that lets go gives it a small push, and so does the snow day.
          const pushed = [shot.from + 0.14, drops(4), at.snow].reduce((sum, from, i) => {
            const age = t - from;
            return age <= 0 ? sum : sum + ([0.022, -0.016, 0.02][i] ?? 0) * Math.exp(-age * 1.7) * Math.sin(age * 7.5); // prettier-ignore
          }, 0);
          const top = 622 - 420 * (1 - falls) - 560 * leaves * leaves;
          const quakes = tilesOf('EARTHQUAKE').map((one, i): Tile => {
            // From both ends inward, one after the other lets go.
            const left_ = i < count / 2;
            const age = t - drops(left_ ? 2 * i : 2 * (count - 1 - i) + 1);
            return age <= 0 ? one : { ...one, ...leapAt(age, LETTERS[i] ?? 0, left_ ? -1 : 1, i) };
          });
          const snows = tilesOf('SNOW DAY').map((one, i): Tile => {
            const age = t - at.snow + 0.04 - 0.04 * i;
            return { ...one, color: '#1787c9', grown: age <= 0 ? 0 : spring(age / 0.16, 2.6) };
          });
          g.save();
          g.beginPath();
          g.rect(0, 566, W, H);
          g.clip();
          lit(g, 0.16, () => {
            ink.save();
            ink.beginPath();
            ink.rect(0, 566, W, H);
            ink.clip();
            // Two short chains hold it.
            ink.strokeStyle = 'rgb(255 224 172)';
            for (const x of top > 566 ? [-142, 142] : []) {
              draft(ink, [[540 + x, 566], [540 + x - pushed * 74, top + 6 + x * pushed]], 6); // prettier-ignore
            }
            drawLetterBoard(ink, { x: 540 - pushed * 74, top, wide: BOARD, turn: pushed, head: false, rows: [{ row: 0, tiles: tilesOf('MONDAY:') }, { row: 1, tiles: quakes }, { row: 1, tiles: snows }] }); // prettier-ignore
            ink.restore();
          });
          g.restore();
        }
        // The words make room for the town that comes back.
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
        const falls = clamp((0.5 - left) / 0.5);
        if (falls <= 0) return;
        const start = atStart(frame);
        const [tx, ty] = frame.room.cast(...frame.ground(hub), 0);
        gleam(g, [tx, ty], 60 + 150 * falls * falls, LAMP, 0.9 * smooth(falls / 0.5));
        // The first picture's yard comes up out of that light, the board with it.
        const grown = glide((0.46 - left) / 0.42);
        if (grown <= 0) return;
        g.save();
        g.translate(tx, ty);
        g.scale(grown, grown);
        g.translate(-HERE.x * 3, -HERE.y * 3);
        yard({ ...start, g }, 0);
        g.restore();
      },
    },
  };

  /** The kitchen of the pizza: a wall, a window with the noon in it, a lamp over the table. */
  function kitchen(g: CanvasRenderingContext2D, on: Place): void {
    const back = -1.25;
    lit(g, 0.36, () => {
      wall(ink, on, back, on.p(0.1, back, 1.5), 0.46);
      // It is noon out there: the clock says so too.
      pane(ink, on, [[-1.24, back, 1.04], [-0.54, back, 1.04], [-0.54, back, 1.74], [-1.24, back, 1.74]], [250, 236, 208], { holds: 0.62, fat: 1.3 }); // prettier-ignore
      ink.strokeStyle = 'rgb(134 98 64)';
      draft(ink, [on.p(-0.89, back, 1.04), on.p(-0.89, back, 1.74)], 5);
      draft(ink, [on.p(-1.24, back, 1.39), on.p(-0.54, back, 1.39)], 5);
      // A clock that has time.
      const [cx, cy] = on.p(0.74, back, 1.5);
      ink.beginPath();
      ink.arc(cx, cy, 78, 0, 7);
      ink.fillStyle = 'rgb(255 240 208)';
      ink.fill();
      ink.strokeStyle = 'rgb(255 206 140)';
      ink.lineWidth = 9;
      ink.stroke();
      ink.strokeStyle = 'rgb(150 108 70)';
      for (let i = 0; i < 12; i++) {
        const [c, n] = [Math.cos((i / 6) * Math.PI), Math.sin((i / 6) * Math.PI)];
        draft(ink, [[cx + c * 58, cy + n * 58], [cx + c * 66, cy + n * 66]], i % 3 === 0 ? 7 : 4); // prettier-ignore
      }
      ink.strokeStyle = 'rgb(72 42 24)';
      draft(ink, [[cx, cy], [cx + 3, cy - 38]], 9); // prettier-ignore
      draft(ink, [[cx, cy], [cx + 27, cy - 50]], 6); // prettier-ignore
    });
  }
};
/** How high the table is. */
const TABLE = 0.62;
