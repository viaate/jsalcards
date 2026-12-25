/**
 * "In this town, a snow day costs cookies": a sixth grader's box of cookies and the snow day after it,
 * on the song's beat. First the prices, as in a shop; then the real town, its schools blue with one
 * snow day and the next, the note's own words, and what the district said about the cookies. Its
 * words are the story's `inThisTown` block.
 *
 * Nothing is blue but the schools, and only once they are closed. Nobody is seen eating.
 */
import { mercator } from '../camera.ts';
import type { TownClock } from '../town-time.ts';
import {
  DOOR,
  WALL,
  balance,
  bigClock,
  entry,
  office,
  panOf,
  shove,
  wheel,
} from './cookie-rooms.ts';
import {
  LETS_GO,
  drawHand,
  drawSchoolBoard,
  officeSign,
  shoved,
  sledge,
  snowLump,
  snowPour,
  snowSpray,
  snowTrack,
  speedOf,
} from './cookie-things.ts';
import { blinks, drawBlock, handsOf, pose, someone, strideOf } from './block.ts';
import type { Block } from './block.ts';
import { rgb } from './blob.ts';
import type { Pen, V2 } from './blob.ts';
import { drawBus } from './bus.ts';
import { H, LAMP, W, arrive, chance, draft, gleam, glide, shape, sheet, stageAt } from './light.ts';
import type { Stage as Place } from './light.ts';
import { clamp, smooth } from './look.ts';
import { along, drawNote, drawParcel, NOTE_SPOTS } from './parcel.ts';
import type { Frame, Point, Seat } from './play.ts';
import { drawFlag, drawSchoolLight } from './school-yard.ts';
import { drawSnowStreet, drawSnowfall, drawToySchool } from './snowfall.ts';
import type { Board } from './snowfall.ts';
import { spot, spring } from './stand.ts';
import {
  HEAP,
  drawCake,
  drawCookie,
  drawCrumbs,
  drawPlateful,
  drawSteam,
  flatPut,
  onPut,
} from './sweets.ts';
import type { Cookie, Put } from './sweets.ts';
import { sightOf } from './town-ground.ts';
import { COUNTRY, NORTH } from './town-play.ts';
import type { Stage, TownPlay, TownSet } from './town-play.ts';
import { drawBar, pane, wall } from './town-school.ts';

const UP = Math.PI / 2;
const deg = Math.PI / 180;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The two days, as the story's facts have them: the snow day he was thanked for, and the next. */
export const DAYS = { first: 'Mon, Mar 25, 2024', again: 'Tue, Mar 26, 2024' } as const;

/** The one who sends the cookies, the same from the first shot to the last. */
const KID = {
  age: 'child',
  kind: 2,
  shirt: 'sage',
  pants: 'dark',
  hair: 'short',
  hat: 'beanie',
  hatWear: 'coral',
  scarf: 'cream',
} as const satisfies Partial<Block>;

/** When what she says happens, in seconds of the video. */
export function momentsOf({ said, lines }: Pick<TownClock, 'said' | 'lines'>) {
  const done = (line: number): number => lines[line]?.to ?? 0;
  return {
    price: said('cookies', 0),
    one: (lines[1]?.from ?? 0) + 0.18,
    late: said('late', 1),
    two: said('two', 1),
    summer: said('Summer', 2),
    wedding: said('wedding', 2),
    cake: said('cake', 2),
    duluth: said('Duluth', 4),
    state: said('Minnesota', 4),
    year: said('2024', 4),
    told: done(4),
    sent: said('sent', 5),
    boss: said('superintendent', 5),
    cookies: said('cookies', 5),
    note: said('note', 6),
    could: said('they could', 6),
    bribe: said('bribe', 6),
    none: said('no school', 7),
    again: said('again', 7),
    both: done(7),
    notThem: said("wasn't", 8),
    them: said('cookies', 8),
    weighed: done(8),
    but: said('But', 9),
    not: said('not hurt', 9),
    either: said('either', 9),
    fewer: done(9),
    doesnt: said("doesn't", 10),
    take: said('take', 10),
    sweet: said('cookies', 10),
    only: said('it only', 10),
    predicts: said('predicts', 10),
    days: said('snow days', 10),
  };
}
export type Moments = ReturnType<typeof momentsOf>;

/** How far a school is closed at `t` when they close one after another: the `i`th of `count`, 0 to 1. */
export const closes = (t: number, from: number, to: number, i: number, count: number): number => {
  const long = 0.3;
  const mine = from + ((to - from - long) * i) / Math.max(1, count - 1);
  return smooth((t - mine) / long);
};

/** The shop's clock, in minutes: two cookies are two hours, one for each. */
export const lateBy = (t: number, { one, two }: Pick<Moments, 'one' | 'two'>): number =>
  60 * arrive((t - one - 0.18) / 0.62) + 60 * arrive((t - two - 0.3) / 0.4);

/** How many cookies are in the box at each look into it, the first to the last. */
export const LEFT = [9, 1] as const;

/** What one sees of them before the lid shuts, in the small box on the street. */
const SENT: readonly Cookie[] = [-1, 0, 1].map((k) => ({
  at: [k * 0.165, 0.02, 0.24],
  r: 0.12,
  lean: 0.9,
  to: UP,
  seed: k + 4,
}));

type Who = Omit<Block, 'x' | 'y' | 'size'> & { readonly tall: number };
/** People on a stage, the farthest first; `turn` 0 faces right, a quarter turn us. */
function people(
  { room }: Frame,
  g: Pen,
  on: Place,
  all: readonly { readonly at: Point; readonly who: Who }[],
): void {
  [...all]
    .sort((a, b) => on.deep(...b.at) - on.deep(...a.at))
    .forEach(({ at, who: { tall, ...who } }) => {
      drawBlock(g, room, { ...who, ...on.at(...at), turn: on.turn(who.turn), size: tall * on.scale }); // prettier-ignore
    });
}

/** A small board of light with a few words: the days, and what a school's blue means. */
function drawTag(
  g: Pen,
  [x, y]: V2,
  text: string,
  { size = 58, light = 1, blue = false, grown = 1 } = {},
): void {
  if (light <= 0 || grown <= 0) return;
  g.save();
  g.globalAlpha *= clamp(light);
  g.translate(x, y);
  g.scale(grown, grown);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `800 ${String(size)}px 'Geist Variable'`;
  g.letterSpacing = `${(-0.02 * size).toFixed(2)}px`;
  const wide = g.measureText(text).width + size;
  const high = size * 1.6;
  g.shadowColor = blue ? 'rgb(127 212 255 / 0.65)' : 'rgb(255 206 140 / 0.6)';
  g.shadowBlur = 34;
  g.beginPath();
  g.roundRect(-wide / 2, -high / 2, wide, high, size * 0.28);
  g.fillStyle = blue ? 'rgb(127 212 255)' : '#ffd88f';
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = blue ? 'rgb(222 244 255)' : 'rgb(255 240 214)';
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = blue ? '#06202f' : '#17110c';
  g.fillText(text, 0, size * 0.355);
  g.restore();
}

export const cookies = ({ hub, heart, axis, places, meter, clock, name }: TownSet): TownPlay => {
  const at = momentsOf(clock);
  const main = sheet();
  const { ink } = main;
  const stage = (more: Partial<Stage>): Stage => ({
    on: [0, 0], x: 180, y: 500, scale: 110, pitch: 78, bearing: 0, town: 0, ...more,
  }); // prettier-ignore
  const place = (frame: Frame, way = 0): Place => stageAt(frame, [0, 0], way * deg, 1);
  const near = (since: number, by = 1): number => 1 + 0.018 * by * since;
  /** Draws on the sheet of light, and lays it on the picture. */
  const lit = (g: CanvasRenderingContext2D, much: number, draw: () => void): void => {
    main.clear();
    draw();
    main.shine(g, much);
  };

  // ---- 0: the plate on the town.
  /** Where the camera looks: out over the town, to the lake. */
  const LAKE = 128;
  const SCHOOL = { x: 116, y: 362 };
  const above = (since: number): Seat => ({
    on: hub,
    x: SCHOOL.x - 5 * since,
    y: SCHOOL.y,
    zoom: 16.05 + 0.03 * since,
    pitch: 58,
    bearing: LAKE + 0.7 * since,
  });
  /** The plate's middle (meters to the right of the school and towards us), and half its width. */
  const PLATE = { right: 72, down: 92, r: 79 };
  /** That camera's ground as a stage: the school's place is its zero. */
  const opening = (frame: Frame): Place => stageAt(frame, hub, (LAKE + 2) * deg, meter);
  /** The same as it stands in the very first picture, wherever the camera is now. */
  const atStart = (frame: Frame): Place => {
    const seat = above(0);
    const size = 512 * 2 ** seat.zoom;
    return opening({ ...frame, ...sightOf({ ...seat, size, scale: meter * size }) });
  };
  /** Snow lies under the plate and the lamps shine on it; the plate throws its shadow there. */
  const under = (g: CanvasRenderingContext2D, on: Place, much = 1): void => {
    const [px, py] = on.p(PLATE.right, PLATE.down);
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.translate(px, py);
    g.scale(1, 0.55);
    gleam(g, [0, 0], on.wide * PLATE.r * 2.7, [255, 232, 204], 0.42 * much);
    g.restore();
  };
  const steam = (g: CanvasRenderingContext2D, on: Place, t: number, much = 1): void => {
    drawSteam(g, on.p(PLATE.right, PLATE.down, PLATE.r * 0.7), t, { high: 230, wide: on.wide * PLATE.r * 1.25, much: 0.8 * much }); // prettier-ignore
  };

  // ---- 3 and 7: every school of the district, seen from high above.
  /** From one end of the town to the other, the way the lake's shore runs. */
  const shore = places
    .map((one, i) => ({ one, i, far: one[0] - one[1] }))
    .sort((a, b) => a.far - b.far);
  /** The visited one closes last: it is the one that stands in the middle. */
  const HERE = shore.filter(({ one }) => Math.hypot(one[0] - heart[0], one[1] - heart[1]) <= 100 * meter).length; // prettier-ignore
  const order = [
    ...shore.filter(({ one }) => Math.hypot(one[0] - heart[0], one[1] - heart[1]) > 100 * meter),
    ...shore.filter(({ one }) => Math.hypot(one[0] - heart[0], one[1] - heart[1]) <= 100 * meter),
  ];
  const isHere = (i: number): boolean => i >= order.length - HERE;
  const district = (
    frame: Frame,
    t: number,
    { wide, light, closed, hop }: {
      wide: number;
      light: (i: number) => number;
      closed: (i: number) => number;
      hop: (i: number) => number;
    },
  ): void => {
    const size = wide / (3 * frame.scale);
    order
      .map(({ one }, i) => ({ one, i, y: frame.room.cast(...frame.ground(one), 0)[1] }))
      .sort((a, b) => a.y - b.y)
      .forEach(({ one, i }) => {
        drawToySchool(frame, one, { size, closed: closed(i), hop: hop(i), t: t + i * 0.7, light: light(i) });
      });
  }; // prettier-ignore

  const drop = (since: number): Seat => {
    const [far, city] = [smooth((since - 0.22) / 0.85), smooth((since - 1.4) / 0.85)];
    const held = Math.max(0, since - 0.9);
    return {
      on: hub,
      x: mix(mix(196, 190, far), 180, city),
      y: mix(mix(396, 432, far), 404, city),
      zoom: mix(5.7 + 0.3 * since, 10.05, far) + (16.55 - 10.05) * city + 0.03 * held,
      pitch: 44 * far + 14 * city,
      bearing: mix(-8 * far, axis + 28, city) + 1.2 * held,
    };
  };

  // ---- 5: the box on its way: the share of its time that is over.
  const FROM = 0.72;
  const goes5 = (t: number): number => (t - at.sent + 0.04) / (at.cookies - at.sent + 0.06);
  /** So long after its push begins he lets go of it. */
  const freed = at.sent - 0.04 + LETS_GO * (at.cookies - at.sent + 0.06);

  // ---- 6 and 9: the box, close.
  const BOX = { half: [0.62, 0.44], high: 0.42 } as const;
  /** Nine cookies in three rows. */
  const inBox = (i: number, more: Partial<Cookie> = {}): Cookie => ({
    at: [((i % 3) - 1) * 0.385, (Math.floor(i / 3) - 1) * 0.27, 0.27],
    r: 0.205,
    lean: 0.42,
    to: UP,
    spin: i * 1.37,
    seed: i,
    ...more,
  });

  // ---- 10: the plate and the cake at our name.
  /** On its last letters, clear of them and of the address to their left. */
  const top = name.top * 3 - 12;
  const rest = 905;
  /** How far the name has gone at the very end, for the town that comes back. */
  const goneAt = (left: number): number => smooth((0.3 - left) / 0.26);

  return {
    0: {
      seat: ({ since }) => above(since),
      captions: 0.395,
      sign: { x: 180, y: 178 },
      draw: (frame, { t, since }) => {
        const { g, room } = frame;
        const on = opening(frame);
        under(g, on);
        // A lamp over the school's door, and a board that says what it is.
        gleam(g, on.p(-6, 34, 6), 330, LAMP, 0.34);
        drawFlag(frame, [hub[0] + (-44 * Math.cos((LAKE + 2) * deg) - 22 * Math.sin((LAKE + 2) * deg)) * meter, hub[1] + (-44 * Math.sin((LAKE + 2) * deg) + 22 * Math.cos((LAKE + 2) * deg)) * meter], { tall: 74, t }); // prettier-ignore
        lit(g, 0.3, () => {
          drawSchoolBoard(ink, on, [2, 20]);
        });
        lit(g, 0.34, () => {
          const put = onPut(on.p, [PLATE.right, PLATE.down, 0]);
          shape(ink, Array.from({ length: 40 }, (_, i) => put(Math.cos((i / 20) * Math.PI) * PLATE.r * 1.02 + 6, Math.sin((i / 20) * Math.PI) * PLATE.r * 1.02 + 5, 0)), 'rgb(0 0 0 / 0.55)'); // prettier-ignore
          // One more is paid: it comes in from the right with its face to us and lands on the others
          // as she says what it costs, and all of them give.
          const lands = at.price + 0.06;
          const falls = clamp((t - lands + 0.42) / 0.42);
          const since_ = t - lands;
          const shake = since_ > 0 ? 0.13 * Math.exp(-since_ * 6.5) * Math.abs(Math.sin(since_ * 14)) : 0; // prettier-ignore
          drawPlateful(ink, put, PLATE.r, {
            lifts: (i) => shake * (0.4 + chance(i, 5)),
          });
          if (falls > 0) {
            const lies = HEAP.at(-1)?.at ?? [0, 0, 0];
            const arc = 0.62 * Math.sin(Math.PI * falls ** 1.2);
            drawCookie(ink, onPut(put, [0, 0, 0], PLATE.r), {
              at: [mix(2.1, 0.26, falls), 0.42, mix(0.1, lies[2] - 0.06, falls) + arc + shake],
              r: 0.34,
              lean: 0.62,
              to: UP - 0.5,
              spin: -4.2 * (1 - falls),
              seed: 21,
            });
          }
        });
        // The bus rolls up to the school, before all of it.
        const come = 16 * (arrive((since + 0.5) / 2.6) - 1);
        const { x: bx, y: by } = on.at(-15 + come, 104);
        lit(g, 0.3, () => {
          drawBus(ink, spot(room, bx, by, 80 * on.scale, on.turn(UP - 0.1)));
        });
        steam(g, on, t);
        // Behind the sign, which comes a little nearer with the camera.
        const nears = since / 3.27;
        drawSnowfall(g, t + 4, { count: 260, boards: [[mix(344, 274, nears), mix(430, 390, nears), mix(794, 750, nears), mix(668, 641, nears)]] }); // prettier-ignore
      },
    },

    // The shop: a late start is two cookies.
    1: {
      stage: ({ since }) =>
        stage({ y: 520, scale: 150 * near(since), pitch: 70, bearing: -2 + 1.6 * since }),
      captions: 0.235,
      draw: (frame, { t }) => {
        const { g, room } = frame;
        const on = place(frame);
        const [first, second] = [at.one, at.two + 0.02];
        const back = -1.15;
        const minutes = lateBy(t, at);
        lit(g, 0.42, () => {
          wall(ink, on, back, on.p(0, back, 1.5), 0.42);
          bigClock(ink, on, [0, back, 1.73], 480 + minutes, t);
        });
        // The first is laid down, then a look at the clock, then one more.
        const lays = (from: number): number => pose(t, from - 0.24, 0.2, 0.1);
        const down = Math.max(lays(first), lays(second));
        const waits = pose(t, first + 0.18, 0.16, second - first - 0.84);
        const glad = pose(t, second + 0.42, 0.16);
        const who: Who = {
          ...KID,
          tall: 1.24,
          turn: UP,
          carry: 1 - glad,
          lean: 0.16 * down,
          nod: 0.12 * down - 0.42 * waits,
          look: 0.25 * waits,
          cheer: glad,
          hop: 0.05 * glad * Math.abs(Math.sin((t - second) * 8)),
          mood: waits > 0.4 && lateBy(t, at) < 59 ? 'oh' : down > 0.5 ? 'flat' : 'smile',
          blink: blinks(5, t),
        };
        const stands: Point = [0, -0.42];
        people(frame, g, on, [{ at: stands, who }]);
        const { tall, ...own } = who;
        const hands = handsOf(room, { ...own, carry: 1, cheer: 0, hop: 0, ...on.at(...stands), turn: on.turn(UP), size: tall * on.scale }); // prettier-ignore
        lit(g, 0.4, () => {
          const up = 0.62;
          drawBar(ink, on, { y: -0.12, deep: 0.86, up });
          [
            { x: -0.4, lands: first, seed: 3, from: -9 },
            { x: 0.4, lands: second, seed: 6, from: second - 0.78 },
          ].forEach(({ x, lands, seed, from }) => {
            const there = smooth((t - from) / 0.14);
            if (there <= 0) return;
            const lay = clamp((t - lands + 0.17) / 0.17) ** 1.6;
            const m = on.wide;
            const [hx, hy] = hands.mid;
            // In the hands it is seen from the front; on the counter it lies.
            const flat = on.p(x, 0.36, up);
            // First it is held up for us to see, and then it goes down hard.
            const held = Math.sin(Math.PI * clamp((t - lands + 0.62) / 0.62) ** 1.5);
            const [cx, cy] = [mix(hx, flat[0], lay), mix(hy + 26 - 30 * held, flat[1], lay)];
            const lands_ = Math.exp(-Math.max(0, t - lands) * 9) * (t > lands ? 1 : 0);
            const put = flatPut(cx, cy - 26 * lands_ * Math.abs(Math.sin((t - lands) * 14)), m, 62);
            drawCookie(ink, put, { at: [0, 0, 0.04], r: 0.285 * mix(0.5, 1, there), lean: (1.05 + 0.22 * Math.sin(t * 5.5)) * (1 - lay), to: UP, seed, spin: seed }); // prettier-ignore
            // Both hands have it by its edge until it lies there.
            for (const side of [-1, 1]) {
              const size = 0.12 * m * there * (1 - smooth((t - lands - 0.03) / 0.1));
              drawHand(ink, [cx + side * m * mix(0.265, 0.29, lay), cy + m * mix(0.1, 0.0, lay)], size); // prettier-ignore
            }
            // A puff of crumbs as it is put down.
            if (t > lands) drawCrumbs(ink, onPut(on.p, [x, 0.36, up]), [0, 0, 0.05], { age: t - lands, r: 0.16, floor: 0, seed, count: 7 }); // prettier-ignore
          });
        });
      },
    },

    // Summer break: tier after tier.
    2: {
      stage: ({ since }) =>
        stage({ y: 478, scale: 101 * near(since), pitch: 79, bearing: 3 - 2 * since }),
      captions: 0.235,
      // The words of the shop end with the shop, also while she still says the last of them.
      written: ({ t }) => t >= at.summer - 1e-6,
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const on = place(frame);
        const back = -1.5;
        lit(g, 0.55, () => {
          wall(ink, on, back, on.p(0.3, back, 1.5), 0.42);
          // The door they came through: the cake will be taller.
          pane(ink, on, [[-1.32, back, 0], [-0.42, back, 0], [-0.42, back, 1.95], [-1.32, back, 1.95]], LAMP, { holds: 0.34, fat: 1.6 }); // prettier-ignore
          pane(ink, on, [[-1.2, back, 0.06], [-0.54, back, 0.06], [-0.54, back, 1.82], [-1.2, back, 1.82]], LAMP, { holds: 0.12, line: 0.5 }); // prettier-ignore
        });
        const SIZE = 2.2;
        // It rolls in and comes to rest; they push from behind.
        const roll = arrive((since + 0.12) / 1.15);
        const x = mix(-2.35, 0.5, roll);
        const stops = smooth((since - 0.78) / 0.25);
        const born = [-9, at.summer + 0.1, at.summer + 0.5, at.wedding - 0.34, at.wedding + 0.12];
        const grown = born.map((from) => spring((t - from) / 0.3, 1.9));
        const shines = t < at.cake - 0.06 ? 0 : spring((t - at.cake + 0.06) / 0.3, 2.4);
        const far = (x + 2.35) / 1.07;
        const glad = pose(t, at.cake + 0.02, 0.18);
        const pushing = (
          seed: number,
          [px, py]: Point,
          look: Partial<Who>,
        ): { at: Point; who: Who } => ({
          // prettier-ignore
          at: [px + x - 0.5, py],
          who: {
            ...someone(seed, 'child'),
            ...look,
            tall: 1.08,
            turn: mix(0.12, UP - 0.65, glad),
            walk: 1 - stops,
            step: (far * 2 * Math.PI) / strideOf({ age: 'child' }) + seed,
            carry: 1 - glad,
            lean: 0.42 * (1 - stops),
            nod: -0.4 * smooth((since - 1.1) / 0.3) * (1 - 0.4 * glad),
            cheer: glad * (seed === 0 ? 1 : 0.94),
            hop: 0.12 * glad * Math.abs(Math.sin((t - at.cake) * 7 + seed)),
            mood: glad > 0.4 ? 'smile' : 'flat',
            blink: blinks(seed, t),
          },
        });
        people(frame, g, on, [
          pushing(8, [-0.53, -0.7], { shirt: 'coral', hat: 'none' }),
          pushing(3, [-0.94, -0.1], { shirt: 'yellow' }),
        ]); // prettier-ignore
        lit(g, 0.24, () => {
          const cart = onPut(on.p, [x, 0, 0]);
          const r = 0.4 * SIZE;
          for (const k of [-0.62, 0.62]) wheel(ink, cart, [k * r, r * 0.62, 0.075], 0.085, (x + k) / 0.085); // prettier-ignore
          const board = [
            [-1, 0.13],
            [1, 0.13],
            [1, 0.2],
            [-1, 0.2],
          ].map(([k = 0, up = 0]) => cart(k * r * 1.04, r * 0.7, up));
          shape(ink, board, 'rgb(150 92 50)');
          ink.strokeStyle = rgb([255, 206, 150]);
          draft(ink, board, 4, { closed: true });
          drawCake(ink, onPut(on.p, [x, 0, 0.2]), SIZE, t, { grown, sun: shines });
        });
        people(frame, g, on, [pushing(0, [-1.36, 0.5], KID)]);
        if (shines > 0) {
          const [sx, sy] = on.p(x, 0, 0.2 + 0.86 * SIZE + 0.2);
          gleam(g, [sx, sy], 420 * shines, [255, 190, 96], 0.32);
        }
      },
    },

    // The real town: its schools are blue from that day's snow.
    3: {
      seat: ({ since }) => drop(since),
      sign: { x: 180, y: 156 },
      lights: [2.0, 0.2],
      // The sign says the state, and the day hangs under it: neither is written twice.
      written: ({ t }) => t < at.state - 1e-6,
      closed: () => 1,
      plate: ({ t }) => ({ text: DAYS.first, down: spring((t - at.state - 0.24) / 0.3, 2.2) }),
      draw: (frame, { t, since, shot }) => {
        const { g, scale } = frame;
        const { zoom } = drop(since);
        const high = zoom;
        const shuts = shot.from + 0.8;
        const lights = smooth((high - 5) / 1.5) * (1 - smooth((high - 8.4) / 1.2));
        for (const { one } of order) drawSchoolLight(frame, one, { r: 8, light: lights });
        const [hx, hy] = frame.room.cast(...frame.ground(heart), 0);
        // It closes with the others, and stays so on the whole way down: its light turns blue, too.
        const blue = closes(t, shuts, shuts + 0.6, order.length - 1, order.length);
        if (blue > 0 && high < 15.4) {
          g.save();
          g.globalCompositeOperation = 'color';
          const turn = g.createRadialGradient(hx, hy, 0, hx, hy, 100);
          turn.addColorStop(0, `rgb(127 212 255 / ${blue.toFixed(3)})`);
          turn.addColorStop(0.8, `rgb(127 212 255 / ${blue.toFixed(3)})`);
          turn.addColorStop(1, 'rgb(127 212 255 / 0)');
          g.fillStyle = turn;
          g.fillRect(hx - 100, hy - 100, 200, 200);
          g.globalCompositeOperation = 'multiply';
          g.fillStyle = `rgb(127 212 255 / ${blue.toFixed(3)})`;
          g.beginPath();
          g.arc(hx, hy, 26, 0, 7);
          g.fill();
          g.restore();
        }
        // The cookie of the prices becomes the light of the real town: this one.
        const far = arrive(since / 0.5);
        if (since < 0.62) {
          gleam(g, [hx, hy], mix(520, 150, far), LAMP, 0.5 * (1 - smooth((since - 0.3) / 0.32)));
          g.strokeStyle = `rgb(255 222 176 / ${(0.8 * (1 - smooth(since / 0.6))).toFixed(3)})`;
          g.lineWidth = 6;
          for (const lag of [0, 0.14]) {
            const age = since - lag;
            if (age <= 0) continue;
            g.beginPath();
            g.arc(hx, hy, 60 + 175 * arrive(age / 0.6), 0, 7);
            g.stroke();
          }
          lit(g, 0.4, () => {
            drawCookie(ink, flatPut(hx, hy, mix(178, 0, glide((since + 0.06) / 0.5)), 90), { at: [0, 0, 0], r: 1, lean: UP - 0.12, to: UP, spin: 1.4 * since, seed: 12 }); // prettier-ignore
          });
        }
        const toys = smooth((high - 8.2) / 1.2);
        district(frame, t, {
          wide: mix(56, 84, smooth((high - 8.5) / 1.5)),
          // The one we fly to hands over to its real building: the same size, the same blue.
          light: (i) =>
            toys * (1 - smooth((high - (isHere(i) ? 14 : 11.6)) / (isHere(i) ? 1 : 1.6))),
          closed: (i) => closes(t, shuts, shuts + 0.6, i, order.length),
          hop: () => 0,
        });
        if (high < 14.6) {
          drawSnowfall(g, t, { count: 170, much: smooth((since - 0.7) / 0.6) });
          return;
        }
        const on = stageAt(frame, hub, (axis + 28) * deg, meter);
        const lands = smooth((high - 14.6) / 1.4);
        const said_ = spring((t - at.year + 0.06) / 0.3, 2);
        // It has the day off: down past the school on a sled.
        const goes = (t - at.year - 0.05) / (shot.to - at.year - 0.05);
        if (goes > 0 && scale > 0) {
          const run = goes * 1.02;
          const path = (f: number): V2 => [mix(-104, 40, f), mix(62, 74, f)];
          const [sx, sy] = path(run);
          const tall = 36;
          const bob = 0.9 * Math.abs(Math.sin(run * 17));
          lit(g, 0.4, () => {
            // The snow it throws up behind.
            for (let i = 0; i < 26; i++) {
              const back = (i / 26) * 0.2;
              if (run - back < 0) continue;
              const [qx, qy] = path(run - back);
              const flies = Math.sin(Math.min(1, back / 0.2 + 0.1) * Math.PI);
              const [ax, ay] = on.p(qx - 12, qy + 12 * (chance(i, 71) - 0.5), 12 * flies * chance(i, 72)); // prettier-ignore
              ink.beginPath();
              ink.arc(ax, ay, mix(10, 4, back / 0.2) * (0.6 + 0.6 * chance(i, 73)), 0, 7);
              ink.fillStyle = `rgb(255 250 240 / ${(0.85 * (1 - back / 0.2)).toFixed(3)})`;
              ink.fill();
            }
            sledge(ink, frame, on, [sx, sy], bob);
          });
          people(frame, g, on, [
            {
              at: [sx - 3, sy],
              who: { ...KID, pants: 'gray', tall, turn: 0.8, sit: 1, floor: true, hop: (5 + bob) / tall, cheer: 0.9 + 0.1 * Math.sin(t * 11), lean: -0.1, mood: 'smile' }, // prettier-ignore
            },
          ]);
        }
        // Behind the sign and the boards under it, from the moment each is there.
        const boards: Board[] = [];
        if (since > 2.1) boards.push([284, 330, 764, 578]);
        if (t > at.state + 0.3) boards.push([216, 556, 828, 672]);
        if (t > at.year) boards.push([340, 652, 704, 774]);
        drawSnowfall(g, t, { count: 230, much: lands, boards });
        // What the blue is: a second board under the day's.
        if (t > at.year - 0.06) drawTag(g, [mix(536, 520, since / 4), 712], 'snow day', { size: 62, blue: true, grown: said_ }); // prettier-ignore
      },
    },

    // Along the street, to the one lamp that is on.
    5: {
      stage: ({ t, since }) => {
        return stage({
          on: [mix(FROM, DOOR.x + 0.36, shoved(goes5(t))), 0],
          y: 474,
          scale: 112 * near(since),
          pitch: 80,
          town: 0.75,
        });
      },
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const on = place(frame);
        // Fields under snow, from the far houses to the street.
        const [, foot] = on.p(0, WALL);
        const field = g.createLinearGradient(0, 780, 0, foot);
        field.addColorStop(0, 'rgb(8 8 10)');
        field.addColorStop(1, 'rgb(62 58 54)');
        g.fillStyle = field;
        g.fillRect(0, 780, W, foot - 780);
        const u = goes5(t);
        const x = mix(FROM, DOOR.x, shoved(u));
        // Behind the box he runs, lets go of it, and comes to a stop.
        const let_ = mix(FROM, DOOR.x, shoved(LETS_GO)) - 0.52;
        const his = t < freed ? x - 0.52 : let_ + 0.42 * arrive((t - freed) / 0.4);
        lit(g, 0.3, () => {
          drawSnowStreet(ink, on, { back: WALL, from: -3, to: 9 });
          snowTrack(ink, on, { from: FROM - 0.27, to: x - 0.2, steps: his - 0.1, down: 0.32, half: 0.2 }); // prettier-ignore
        });
        // Through the door while it is open a crack, and shut behind it.
        const opens = smooth((t - at.cookies - 0.02) / 0.24) * (1 - smooth((t - at.cookies - 0.86) / 0.2)); // prettier-ignore
        const enters = glide((t - at.cookies - 0.24) / 0.6);
        lit(g, 0.42, () => {
          office(ink, on, t);
          officeSign(ink, on, [DOOR.x - 0.13, WALL + 0.02, 1.76]);
        });
        const deep = mix(0.32, WALL - 0.62, enters);
        const inside = deep < WALL + 0.2;
        // One look at what is in it; then the lid, then the bow.
        const shuts = smooth((since - 0.22) / 0.24);
        const tied = 0.7 * smooth((since - 0.46) / 0.2) + 0.3 * spring((since - 0.72) / 0.24, 3);
        const parcel = (): void => {
          const put = onPut(on.p, [x, deep, 0.02]);
          drawParcel(ink, put, {
            half: [0.27, 0.2],
            high: 0.3,
            open: 1 - shuts,
            bow: tied,
            mark: true,
            holds: SENT,
          });
        };
        const door = (): void => {
          entry(ink, on, opens, inside ? parcel : undefined);
        };
        lit(g, 0.35, door);
        // It ties the bow, is glad of it, runs with the box, and waves after it.
        const ties = 1 - smooth((since - 0.62) / 0.14);
        const pushes = smooth((t - at.sent + 0.26) / 0.2) * (1 - smooth((t - freed) / 0.16));
        const runs = smooth((u - 0.02) / 0.1) * (1 - smooth((t - freed - 0.16) / 0.24));
        const waves = pose(t, freed + 0.2, 0.18);
        const tall = 1.42;
        people(frame, g, on, [
          {
            at: [his, 0.24],
            who: {
              ...KID,
              tall,
              turn: mix(0.85, 0.36, pushes),
              walk: runs,
              run: runs * smooth(u / 0.2),
              step: ((his - FROM) / tall / strideOf({ age: 'child', run: 0.8 })) * 2 * Math.PI,
              carry: Math.max(ties, pushes),
              lean: 0.2 * ties + 0.5 * pushes + 0.05 * Math.sin(since * 14) * ties,
              nod: 0.16 * ties - 0.3 * pushes,
              point: waves,
              aim: 1 + 0.35 * Math.sin(t * 9),
              mood: since > 0.68 ? 'smile' : 'flat',
              blink: blinks(5, t),
            },
          },
        ]);
        if (!inside) lit(g, 0.3, parcel);
        snowSpray(g, on, [x, 0.36], t, speedOf(u));
        drawSnowfall(g, t, { count: 190, wind: 40 });
      },
    },

    // The note, in its own words.
    6: {
      stage: ({ since }) => stage({ y: 500, scale: 176 * near(since), pitch: 56, bearing: 0 }),
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const on = place(frame);
        // The lamp's light on the desk.
        gleam(g, [540, 900], 1000, LAMP, 0.26);
        const open = arrive((since + 0.06) / 0.34);
        const rises = arrive((since - 0.1) / 0.42);
        const falls = spring((since - 0.42) / 0.36, 1.3);
        const wide = 800;
        const put = onPut(on.p, [0, 0.42, 0]);
        lit(g, 0.34, () => {
          drawParcel(ink, put, {
            ...BOX,
            open,
            mark: true,
            holds: Array.from({ length: LEFT[0] }, (_, i) => inBox(i)),
          });
        });
        const sway = 0.012 * Math.sin(t * 2.4);
        const y = mix(1180, 568, rises) + 5 * Math.sin(t * 2.1);
        const x = 538;
        // It is before the box, and its shadow lies on the lid.
        g.save();
        g.globalAlpha = 0.55 * smooth((since - 0.12) / 0.2);
        g.shadowColor = 'rgb(20 10 6)';
        g.shadowBlur = 46;
        g.shadowOffsetX = 14 + W * 2;
        g.shadowOffsetY = 26;
        const half = wide * mix(0.3, 1, rises) * 0.5;
        g.fillRect(x - half - W * 2, y, half * 2, half * 0.75 * (1 + clamp(falls)));
        g.restore();
        lit(g, 0.14, () => {
          ink.save();
          ink.globalAlpha = smooth((since - 0.08) / 0.1);
          const grown = mix(0.3, 1, rises);
          drawNote(ink, [x, y], wide * grown, { falls: Math.max(0, falls), ring: (t - at.bribe + 0.2) / 0.3, tilt: sway }); // prettier-ignore
          ink.restore();
          // One cookie stands with the first half, and changes its mind by itself.
          const comes = arrive((since - 0.34) / 0.3);
          if (comes <= 0) return;
          const goes = glide((t - at.could - 0.1) / Math.max(0.3, at.bribe - at.could - 0.3));
          const k = wide / 800;
          const [nx, ny] = along(NOTE_SPOTS[0], NOTE_SPOTS[1], goes);
          const bow = 12 * Math.sin(Math.PI * goes);
          const rest_ = t > at.bribe ? 0.1 * Math.sin((t - at.bribe) * 9) * Math.exp(-(t - at.bribe) * 2.5) : 0; // prettier-ignore
          const cx = x + (nx + bow) * k;
          const cy = y + ny * k;
          drawCookie(ink, flatPut(cx, cy, 90 * comes, 90, sway), {
            at: [0, 0, 0],
            r: 1,
            lean: UP - 0.14,
            to: UP,
            seed: 12,
            spin: goes * Math.PI * 2 + rest_ + 0.05 * Math.sin(t * 3),
            bites: [],
          });
        });
      },
    },

    // Morning over the town, and every school goes blue again.
    7: {
      seat: ({ since }) => ({
        on: hub,
        x: 196,
        y: 402,
        zoom: 10.02 + 0.035 * since,
        pitch: 38,
        bearing: -6 + 2.2 * since,
      }),
      sign: null,
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const day = smooth((since - 0.1) / 1.3);
        // The sun comes up on the lake's side.
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = `rgb(72 60 50 / ${day.toFixed(3)})`;
        g.fillRect(0, 0, W, H);
        gleam(g, [mix(1240, 1010, day), mix(1240, 1120, day)], 900, [255, 176, 104], 0.46 * day);
        g.restore();
        const jump = t - at.both - 0.06;
        district(frame, t, {
          wide: 96,
          light: () => 1,
          closed: (i) => closes(t, at.none - 0.12, at.both + 0.02, i, order.length),
          // All shut: now they jump for it, once and then a little.
          hop: (i) => {
            const own = jump - 0.05 * chance(i, 3);
            return own <= 0 ? 0 : 0.75 * Math.abs(Math.sin(own * 7.6)) * Math.exp(-own * 1.6);
          },
        });
        drawSnowfall(g, t, { count: 270, wind: 50 });
        // As the day before had it: the day in the middle under the words, and under it what the blue is.
        drawTag(g, [540, 640], DAYS.again, { size: 60, grown: spring((since - 0.12) / 0.32, 1.8) });
        if (t > at.none) drawTag(g, [540, 742], 'snow day', { size: 56, blue: true, grown: spring((t - at.none) / 0.3, 1.8) }); // prettier-ignore
      },
    },

    // The scale: the cookies are the heavier ones, until the snow comes.
    8: {
      stage: ({ since }) =>
        stage({ y: 500, scale: 96 * near(since), pitch: 80, bearing: 1.5 - since }),
      captions: 0.235,
      draw: (frame, { t, shot }) => {
        const { g } = frame;
        const on = place(frame);
        gleam(g, [540, 960], 900, LAMP, 0.2);
        const thud = at.them + 0.02;
        const last = at.weighed + 0.06;
        const { tips, snow } = weighs(t, shot.from, thud, last);
        lit(g, 0.42, () => {
          balance(ink, on, tips, {
            snow,
            leap: (i) => {
              const leap = (from: number, high: number, long: number): number => {
                const f = (t - from - 0.025 * i) / long;
                return f <= 0 || f >= 1 ? 0 : high * 4 * f * (1 - f);
              };
              // Thrown up once as the snow lands, a little after that, and once more at the last lump.
              return leap(thud + 0.05, 0.34, 0.42) + leap(thud + 0.48, 0.07, 0.17) + leap(last + 0.02, 0.18, 0.28); // prettier-ignore
            },
          });
          const pan = panOf(tips, -1);
          const peak = pan[1] + 0.94 * snow;
          snowPour(ink, on, { x: pan[0], top: 2.95, to: peak - 0.25, t, much: 1 - smooth((t - at.weighed) / 0.3) }); // prettier-ignore
          snowLump(ink, on, { x: pan[0] - 0.05, top: 2.74, to: peak - 0.1, r: 0.27, age: t - thud }); // prettier-ignore
          snowLump(ink, on, { x: pan[0] - 0.05, top: 2.2, to: peak - 0.1, r: 0.2, age: t - last });
        });
        drawSnowfall(g, t, { count: 60, much: 0.55, wind: 20 });
      },
    },

    // The box again: its lid falls shut, and when it is up again only one is left, with a bite out of it.
    9: {
      stage: ({ since }) => stage({ y: 478, scale: 178 * near(since, 1.4), pitch: 47, bearing: -5 + 2.4 * since }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { t, shot }) => {
        const { g } = frame;
        const on = place(frame);
        gleam(g, [540, 1000], 950, LAMP, 0.24);
        const { open, look, claps } = peeks(t, shot.from, at);
        const hopped = Math.exp(-claps * 9) * Math.abs(Math.sin(claps * 16));
        // It is put down as the shot begins, and what is in it hops, one row after the other.
        const since = t - shot.from;
        const down = (after: number): number =>
          since <= after ? 0 : Math.exp(-(since - after) * 5) * Math.abs(Math.sin((since - after) * 13)); // prettier-ignore
        const put = onPut(on.p, [0, 0, 0.09 * hopped + 0.1 * down(0)]);
        const last = LEFT.length - 1;
        const over = clamp((t - at.fewer - 0.04) / 0.2) ** 2;
        const rock = t > at.fewer + 0.24 ? Math.exp(-(t - at.fewer - 0.24) * 8) * Math.sin((t - at.fewer - 0.24) * 24) : 0; // prettier-ignore
        const holds = Array.from({ length: LEFT[0] }, (_, i) => i)
          .filter((i) => keeps(look, i))
          .map((i): Cookie => {
            if (look === 0) {
              const lies = inBox(i);
              const [cx, cy, up] = lies.at;
              return { ...lies, at: [cx, cy, up + 0.2 * down(0.05 + 0.05 * Math.floor(i / 3) + 0.03 * (i % 3))] }; // prettier-ignore
            }
            // The last one stands against the back; then it falls over.
            return {
              at: [0.02, mix(-0.12, 0.06, over), mix(0.32, 0.2, over) + 0.03 * Math.abs(rock)],
              r: 0.27,
              lean: mix(1.12, 0.16, over) + 0.12 * rock + 0.05 * (1 - over) * Math.sin(t * 5),
              to: UP,
              seed: 12,
              spin: -0.2,
              bites: [{ at: 2.35, size: 0.62 }],
            };
          });
        lit(g, 0.34, () => {
          drawParcel(ink, put, {
            ...BOX,
            open: open * 1.26,
            mark: true,
            holds,
            inside: (pen, own) => {
              // What the others left.
              for (let i = 0; i < 9; i++) {
                if (keeps(look, i) || look === 0) continue;
                for (let k = 0; k < 4; k++) {
                  const [cx, cy] = own(((i % 3) - 1) * 0.385 + 0.26 * (chance(i * 9 + k, 81) - 0.5), (Math.floor(i / 3) - 1) * 0.27 + 0.2 * (chance(i * 9 + k, 82) - 0.5), 0.01); // prettier-ignore
                  pen.beginPath();
                  pen.arc(cx, cy, 5 + 8 * chance(i * 9 + k, 83), 0, 7);
                  pen.fillStyle = k === 0 ? 'rgb(58 30 18)' : 'rgb(232 164 92)';
                  pen.fill();
                }
              }
            },
          });
          if (look === last && over >= 1) {
            drawCrumbs(ink, onPut(put, [0, 0.1, 0]), [0, 0, 0.12], { age: t - at.fewer - 0.24, r: 0.16, floor: 0.01, seed: 4, count: 12 }); // prettier-ignore
          }
        });
      },
    },

    // It takes no cookies, and no cake.
    10: {
      // Last the camera falls towards the town, and the plate is there before it.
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
      // The name stands there large and blue: it is not written twice.
      written: ({ t, left }) => t >= at.doesnt - 1e-6 && left > 0.2,
      draw: () => undefined,
      over: (frame, { t, left, beats, shot, small }) => {
        const { g } = frame;
        // The plate comes, waits, and is sent back; then the cake.
        const shift = (from: number, back: number, wide: number): { x: number; y: number; tilt: number; gone: number } => {
          const comes = arrive((t - from) / 0.42);
          const out = clamp((t - back) / 0.3);
          // While it waits it hops on each beat, for it would like to be taken.
          const f = ((beats % 1) - 0.02) / 0.4;
          const waits = t > from + 0.42 && t < back - 0.1 && f > 0 && f < 1 ? 4 * f * (1 - f) : 0;
          return {
            x: mix(1330, rest - wide, comes) + 430 * out ** 1.7 + (t > back - 0.12 && t < back ? -9 : 0) * smooth((t - back + 0.12) / 0.06),
            y: -20 * waits,
            tilt: 0.1 * Math.sin(Math.PI * comes) * (comes < 1 ? 1 : 0) + 0.05 * waits * Math.sin(Math.floor(beats) * 2.2) + 0.16 * out,
            gone: out,
          };
        }; // prettier-ignore
        const plate = shift(shot.from - 0.14, at.sweet - 0.06, 0);
        const cake = shift(at.only - 0.2, at.days - 0.08, 22);
        lit(g, 0.3, () => {
          if (plate.gone < 1) {
            drawPlateful(ink, flatPut(plate.x, top - 34 + plate.y, 116, 73, plate.tilt), 1);
          }
          if (t > at.only - 0.22 && cake.gone < 1) {
            drawCake(ink, flatPut(cake.x, top - 16 + cake.y, 222, 80, cake.tilt), 1, t);
          }
          for (const back of [at.sweet - 0.06, at.days - 0.08]) shove(ink, [rest - 120, top - 46], t - back + 0.06); // prettier-ignore
        });
        // The words make room: first the line the plate comes to stand on, then all of it.
        const veil = (y0: number, y1: number, much: number): void => {
          if (much <= 0) return;
          const dark = g.createLinearGradient(0, y0, 0, y1);
          for (const [where, share] of [[0, 0], [0.16, 1], [0.84, 1], [1, 0]] as const) {
            dark.addColorStop(where, `rgb(0 0 0 / ${(much * share).toFixed(3)})`);
          }
          g.fillStyle = dark;
          g.fillRect(0, y0, W, y1 - y0);
        }; // prettier-ignore
        veil(994, 1062, small * smooth((0.5 - left) / 0.2));
        veil(340, 730, goneAt(left));
        // The town's own light, where the camera falls to.
        const falls = clamp((0.5 - left) / 0.5);
        const [tx, ty] = frame.room.cast(...frame.ground(heart), 0);
        gleam(g, [tx, ty], 60 + 150 * falls * falls, LAMP, 0.9 * smooth(falls / 0.5));
        // The plate goes home, up north: at the end it stands to the pixel as the first picture has it.
        const home = clamp((0.5 - left) / 0.46);
        if (home <= 0) return;
        const go = glide(home);
        const town = atStart(frame);
        const there = onPut(town.p, [PLATE.right, PLATE.down, 0]);
        const [ex, ey] = there(0, 0, 0);
        const [u, by] = [1 - go, [1010, ey - 60]] as const;
        const x = u * u * 1290 + 2 * u * go * by[0] + go * go * ex;
        const y = u * u * 640 + 2 * u * go * by[1] + go * go * ey;
        const flies = flatPut(x, y, 150 / PLATE.r, 70, 0.14 * Math.sin(Math.PI * home));
        const put: Put = (...at_) => {
          const [a, b] = [flies(...at_), there(...at_)];
          return [mix(a[0], b[0], go), mix(a[1], b[1], go)];
        };
        under(g, town, smooth((go - 0.5) / 0.5));
        lit(g, 0.34, () => {
          drawPlateful(ink, put, PLATE.r);
        });
        // The first picture's own snow and steam are there before it.
        steam(g, town, -left, smooth((go - 0.8) / 0.2));
        drawSnowfall(g, 4 - left, { count: 260, much: smooth((0.4 - left) / 0.36) });
      },
    },
  };
};

/**
 * The scale at `t`: 1 is the snow's side on the floor, -1 the cookies'. Snow gathers and the beam creeps
 * towards level; at `thud` it falls, trembles, and rests, and at `last` it is struck once more.
 */
export function weighs(
  t: number,
  from: number,
  thud: number,
  last: number,
): { tips: number; snow: number } {
  const over = clamp((t - from) / (thud - from));
  const creeps = -0.96 + 0.62 * over ** 1.5 + 0.035 * Math.sin((t - from) * 11) * (1 - over);
  const down = clamp((t - thud) / 0.13) ** 1.5;
  const shakes = (since: number, much: number): number =>
    since <= 0 ? 0 : -much * Math.exp(-since * 6.5) * Math.abs(Math.sin(since * 17));
  return {
    tips: mix(creeps, 1, down) + shakes(t - thud - 0.13, 0.17) + shakes(t - last, 0.09),
    snow: 0.1 + 0.6 * over + 0.24 * smooth((t - thud) / 0.08) + 0.06 * smooth((t - last) / 0.08),
  };
}

/**
 * Which look into the box it is, how far its lid is up, and seconds since it clapped shut. It shuts once
 * and stays shut for a moment: a white lid that claps again and again is a light that flickers.
 */
export function peeks(
  t: number,
  from: number,
  { but }: Pick<Moments, 'but'>,
): { look: number; open: number; claps: number } {
  const shuts = Math.max(from + 0.42, but + 0.38);
  if (t < shuts) return { look: 0, open: 1, claps: 9 };
  const [falls, stays] = [0.13, 0.34];
  const down = clamp((t - shuts) / falls) ** 2;
  const up = arrive((t - shuts - falls - stays) / 0.24);
  return {
    look: t >= shuts + falls ? 1 : 0,
    open: Math.max(1 - down, up),
    claps: Math.max(0, t - shuts - falls),
  };
}

/** Whether the `i`th of the nine is still there at this look. */
export const keeps = (look: number, i: number): boolean => look === 0 || i === 4;
