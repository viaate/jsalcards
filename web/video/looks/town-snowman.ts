/**
 * "In this town, homework is a snowman": the snow day a school district gave while it taught online,
 * and the letter that said so. First the homework, as a teacher would grade it; then the real county,
 * its schools blue in a window, the letter's own last words, and the grade. Its words are the story's
 * `inThisTown` block.
 *
 * Nothing is blue but the schools, and only once they are closed. The snowman has no nose in the first
 * picture and none in the last: a carrot is extra.
 */
import { mercator } from '../camera.ts';
import type { TownClock } from '../town-time.ts';
import { drawDrop, ripple } from './basin.ts';
import { blinks, drawBlock, drawBox, handsOf, pose, someone, strideOf } from './block.ts';
import type { Block } from './block.ts';
import { mix, rgb } from './blob.ts';
import type { Pen, V2 } from './blob.ts';
import { COUNTY } from './jefferson.ts';
import { LAMP, W, arrive, chance, draft, gleam, glide, shape, sheet, stageAt } from './light.ts';
import type { Stage as Place } from './light.ts';
import { CLOCK } from './lion-class.ts';
import type { Face } from './lion-class.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Point, Seat } from './play.ts';
import { drawSchoolLight } from './school-yard.ts';
import {
  DOTS,
  doorway,
  drawDrip,
  drawLaptop,
  drawLetter,
  drawLongDesk,
  drawMarks,
  drawPencilOn,
  drawPuddle,
  drawWindow,
  leaf,
  outside,
  paperFlake,
  raised,
} from './snow-rooms.ts';
import { drawSnowStreet, drawSnowfall, drawToySchool } from './snowfall.ts';
import type { Board } from './snowfall.ts';
import {
  bodyOf,
  drawBall,
  drawCarrot,
  drawCoal,
  drawFist,
  drawHat,
  drawMark,
  drawSnowman,
  drawTag,
  nook,
  noseWay,
} from './snowman.ts';
import type { Snowman } from './snowman.ts';
import { spring } from './stand.ts';
import { flatPut, onPut } from './sweets.ts';
import { sightOf } from './town-ground.ts';
import { COUNTRY, NORTH } from './town-play.ts';
import type { Stage, TownPlay, TownSet } from './town-play.ts';
import { drawClock, drawDesk, wall } from './town-school.ts';

const UP = Math.PI / 2;
const deg = Math.PI / 180;

/** The day the whole district was closed. */
export const DAY = 'Wed, Dec 16, 2020';

/** Two of those who build the large one, and grade theirs with carrots. */
const LEFT = { ...someone(3, 'child'), kind: 0, shirt: 'coral', hair: 'long', hat: 'beanie', hatWear: 'cream' } as const; // prettier-ignore
const RIGHT = { ...someone(11, 'child'), kind: 2, shirt: 'sage', bag: 'coral', hat: 'beanie', hatWear: 'coral' } as const; // prettier-ignore
/** The one whose snowman does not last, the same from the first shot to the last. */
const KID = {
  age: 'child',
  kind: 1,
  shirt: 'yellow',
  pants: 'rust',
  hair: 'short',
  hat: 'beanie',
  hatWear: 'sage',
} as const satisfies Partial<Block>;

/** When what she says happens, in seconds of the video. */
export function momentsOf({ said, lines }: Pick<TownClock, 'said' | 'lines'>) {
  const done = (line: number): number => lines[line]?.to ?? 0;
  return {
    homework: said('homework', 0),
    snowman: said('snowman', 0),
    carrot: said('carrot', 1),
    extra: said('extra', 1),
    credit: said('credit', 1),
    late: said('Late', 2),
    work: said('work', 2),
    melts: said('melts', 2),
    turned: said('turned', 3),
    puddle: said('puddle', 3),
    county: said('Jefferson', 5),
    state: said('West', 5),
    year: said('2020', 5),
    online: said('Online', 6),
    school: said('school', 6),
    got: said('got', 6),
    snow: said('snow day', 6),
    free: done(6),
    letter: said('letter', 7),
    go: said('go build', 7),
    build: said('build', 7),
    stands: said('snowman', 7),
    growing: said('Growing', 8),
    can: said('can wait', 8),
    wait: said('wait', 8),
    again: said('puddle', 9),
    grade: said('an A', 9),
    cannot: said("can't", 10),
    puddles: said('puddles', 10),
    only: said('only', 10),
    days: said('snow days', 10),
  };
}
export type Moments = ReturnType<typeof momentsOf>;

/** How far a school is closed at `t` when they close one after another: the `i`th of `count`, 0 to 1. */
export const closes = (t: number, from: number, to: number, i: number, count: number): number => {
  const long = 0.24;
  const mine = from + ((to - from - long) * i) / Math.max(1, count - 1);
  return smooth((t - mine) / long);
};

/** How many balls of the late one are left: three, then two on "work", and none on "melts". */
export const lateBalls = (t: number, { work, melts }: Pick<Moments, 'work' | 'melts'>): number =>
  3 - glide((t - work - 0.04) / 0.26) - 2 * clamp((t - melts + 0.03) / 0.2) ** 1.4;

/** The three dots of the letter: when each leaves its place, lands, and is a ball where it belongs. */
export const dotsOf = ({ letter, go, build, stands }: Pick<Moments, 'letter' | 'go' | 'build' | 'stands'>) => {
  const [first, last] = [letter + 0.12, stands + 0.12];
  return [
    { goes: first, lands: go + 0.1, up: 0 },
    { goes: mix(first, last, 0.3), lands: build + 0.12, up: 1 },
    { goes: mix(first, last, 0.58), lands: last, up: 2 },
  ] as const;
}; // prettier-ignore

type Who = Omit<Block, 'x' | 'y' | 'size'> & { readonly tall: number };
/** People on a stage, the farthest first; `turn` 0 faces right, a quarter turn us. */
function people(
  g: Pen,
  on: Place,
  all: readonly { readonly at: Point; readonly who: Who }[],
): void {
  [...all]
    .sort((a, b) => on.deep(...b.at) - on.deep(...a.at))
    .forEach(({ at, who: { tall, ...who } }) => {
      drawBlock(g, on.room, { ...who, ...on.at(...at), turn: on.turn(who.turn), size: tall * on.scale }); // prettier-ignore
    });
}

export const snowman = ({ hub, heart, axis, places, meter, clock, name }: TownSet): TownPlay => {
  const at = momentsOf(clock);
  const main = sheet();
  const { ink } = main;
  const cutOf = (line: number): number =>
    clock.shots.find(({ lines }) => lines[0] === line)?.from ?? 0;
  const stage = (more: Partial<Stage>): Stage => ({
    on: [0, 0], x: 180, y: 500, scale: 110, pitch: 78, bearing: 0, town: 0, ...more,
  }); // prettier-ignore
  const place = (frame: Frame, way = 0): Place => stageAt(frame, [0, 0], way * deg, 1);
  const near = (since: number, by = 1): number => 1 + 0.018 * by * since;
  /** Draws on the sheet of light, and lays it on the picture. */
  const lit = (g: CanvasRenderingContext2D, much: number, draw: () => void, all = 1): void => {
    main.clear();
    draw();
    main.shine(g, much, all);
  };

  // ---- 0: the snowman before the school.
  const WAY = axis - 24;
  const SCHOOL = { x: 96, y: 306 };
  const above = (since: number): Seat => ({
    on: hub,
    x: SCHOOL.x,
    y: SCHOOL.y,
    zoom: 16.0 + 0.03 * since,
    pitch: 58,
    bearing: WAY + 0.8 * since,
  });
  /** Where it stands: meters to the right of the school and towards us, and how high it is. */
  const SPOT = { right: 70, down: 246, tall: 190 };
  const ground = (sight: Pick<Frame, 'room' | 'ground' | 'scale' | 'bearing'>): Place =>
    stageAt(sight as Frame, hub, (WAY + 1) * deg, meter);
  /** The same as it stands in the very first picture, wherever the camera is now. */
  const atStart = (): Place => {
    const seat = above(0);
    const size = 512 * 2 ** seat.zoom;
    return ground(sightOf({ ...seat, size, scale: meter * size }));
  };
  /** The snowman and those who build it, as one group: its foot, and pixels for its height. */
  const groupAt = (on: Place): { foot: V2; tall: number } => ({
    foot: on.p(SPOT.right, SPOT.down),
    tall: on.wide * SPOT.tall,
  });
  const LAST = at.snowman + 0.02;
  /** Gives back where the tag hangs: the snow falls behind it, so it can be read. */
  const builders = (
    g: CanvasRenderingContext2D,
    { foot, tall }: { foot: V2; tall: number },
    t: number,
    { crew = 1, look = 0 }: { crew?: number; look?: number } = {},
  ): Board => {
    const own = nook(foot, tall, 77);
    // The last button goes in, and all of it gives a little.
    const sets = glide((t - LAST + 0.3) / 0.3);
    const since = t - LAST;
    const shake = since > 0 ? Math.exp(-since * 5) * Math.sin(since * 21) : 0;
    const put = onPut(flatPut(foot[0], foot[1], tall, 77, 0.012 * shake), [0, 0, 0]);
    const one: Snowman = {
      t,
      look: 0.34 + look,
      buttons: 2 + (sets >= 1 ? 1 : 0),
      arms: [0.62 + 0.03 * shake, 0.4 + 0.05 * shake],
      pack: true,
      seed: 1,
    };
    let tag: Board = [0, 0, 0, 0];
    lit(g, 0.3, () => {
      // Its shadow, and the snow it stands in.
      const [fx, fy] = own.p(0, 0.1);
      ink.save();
      ink.translate(fx, fy);
      ink.scale(1, 0.3);
      gleam(ink, [tall * 0.05, tall * 0.05], tall * 0.66, [8, 6, 6], 0.95);
      ink.restore();
      const drift = Array.from({ length: 40 }, (_, i): V2 => {
        const a = (i / 40) * Math.PI * 2;
        const k = 1 + 0.05 * Math.sin(3 * a + 1) + 0.03 * Math.sin(7 * a);
        return own.p(Math.cos(a) * 0.5 * k, 0.16 + Math.sin(a) * 0.42 * k);
      });
      const white = ink.createLinearGradient(0, fy - tall * 0.1, 0, fy + tall * 0.14);
      white.addColorStop(0, 'rgb(96 86 80)');
      white.addColorStop(1, 'rgb(170 154 138)');
      shape(ink, drift, white);
      ink.strokeStyle = 'rgb(228 212 192)';
      draft(ink, drift, Math.max(2, tall * 0.004), { closed: true });
      const body = drawSnowman(ink, put, one);
      // Its homework hangs on the arm on our right.
      const swing = 0.07 * Math.sin(t * 2.9 + 0.7) + 0.16 * shake;
      const [tx, ty, wide] = [body.hands[1][0] - tall * 0.028, body.hands[1][1] + tall * 0.008, tall * 0.4]; // prettier-ignore
      drawTag(ink, [tx, ty], wide, { swing, string: 0.12 });
      tag = [tx - wide * 0.5, ty + wide * 0.12, tx + wide * 0.5, ty + wide * 0.46];
    });
    if (crew <= 0) return tag;
    const { button } = bodyOf(put, one);
    const child = 0.285;
    /** On the ladder: how high the feet are, in the group's own height. */
    const step = 0.235;
    const [bx, by] = button;
    const reaches: Who = {
      ...KID,
      tall: child,
      turn: 0.42,
      point: 1,
      aim: 0.34 + 0.1 * (1 - sets) + 0.55 * pose(t, LAST + 0.2, 0.16),
      side: 0.12,
      hop: step / child + 0.05 * Math.abs(Math.sin(Math.max(0, since - 0.2) * 8)) * pose(t, LAST + 0.2, 0.16), // prettier-ignore
      nod: -0.12,
      mood: since > 0.12 ? 'smile' : 'flat',
      blink: blinks(5, t),
    };
    const stands: Point = [-0.315, 0.27];
    g.save();
    g.globalAlpha = crew;
    lit(g, 0.3, () => {
      // The ladder leans on its belly.
      const rail = (aside: number, k: number): V2 => own.p(mix(-0.47, -0.14, k) + aside, mix(0.3, 0.17, k), mix(0, 0.62, k)); // prettier-ignore
      for (const [fat, color] of [
        [0.019, 'rgb(255 226 178)'],
        [0.012, 'rgb(176 104 54)'],
      ] as const) {
        ink.strokeStyle = color;
        for (const side of [-0.062, 0.062]) draft(ink, [rail(side, 0), rail(side, 1)], tall * fat);
        for (let i = 1; i < 9; i++) draft(ink, [rail(-0.062, i / 9), rail(0.062, i / 9)], tall * fat * 0.8); // prettier-ignore
      }
    }, crew); // prettier-ignore
    people(g, own, [
      { at: stands, who: reaches },
      {
        // One holds the ladder, and looks up.
        at: [-0.6, 0.4],
        who: { ...LEFT, tall: child * 1.02, turn: 0.35, carry: 1, lean: 0.12, nod: -0.34 + 0.04 * Math.sin(t * 2), mood: 'smile', blink: blinks(3, t) }, // prettier-ignore
      },
      {
        // One pats its foot smooth.
        at: [0.47, 0.42],
        who: { ...RIGHT, tall: child, turn: Math.PI - 0.5, carry: 0.9 - 0.9 * pose(t, LAST + 0.24, 0.16), cheer: pose(t, LAST + 0.24, 0.16), hop: 0.09 * Math.abs(Math.sin(Math.max(0, since - 0.24) * 8)), lean: 0.2 * (1 - pose(t, LAST + 0.1, 0.16)) + 0.05 * Math.sin(t * 9) * (1 - pose(t, LAST, 0.1)), nod: -0.2 * pose(t, LAST - 0.5, 0.3), mood: 'smile', blink: blinks(8, t) }, // prettier-ignore
      },
    ]);
    // The last button, in its hand until it is in.
    if (sets < 1) {
      const { tall: high, ...who } = reaches;
      const hand = handsOf(own.room, { ...who, ...own.at(...stands), size: high * own.scale });
      const [hx, hy] = hand.right;
      const [x, y] = [mix(hx + tall * 0.02, bx, sets), mix(hy, by, sets)];
      lit(g, 0.3, () => {
        drawCoal(ink, [x, y], tall * mix(0.032, 0.026, sets), 4);
        drawFist(ink, [x - tall * 0.036, y + tall * 0.012], tall * 0.042 * (1 - 0.4 * sets), KID.kind);
      }, crew); // prettier-ignore
    }
    g.restore();
    return tag;
  };
  /** The lamps shine on the snow round it. */
  const under = (g: CanvasRenderingContext2D, { foot, tall }: { foot: V2; tall: number }, much = 1): void => {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.translate(...foot);
    g.scale(1, 0.5);
    gleam(g, [0, 0], tall * 1.05, [255, 228, 194], 0.34 * much);
    g.restore();
  }; // prettier-ignore

  // ---- 1 and 3: homework on a desk.
  const small = (t: number, more: Partial<Snowman> = {}): Snowman => ({ t, arms: [0.5, 0.42], seed: 2, ...more }); // prettier-ignore

  // ---- 4: the county.
  const drop = (since: number): Seat => {
    const far = smooth((since - 0.16) / 1.55);
    const held = Math.max(0, since - 1.0);
    return {
      on: hub,
      x: mix(212, 184, far),
      y: mix(404, 420, far),
      zoom: mix(4.7 + 0.35 * since, 9.17, far) + 0.03 * held,
      pitch: 34 * far,
      bearing: mix(0, -8, far) + 1.3 * held,
    };
  };
  const windowed = outside(places);
  const border = COUNTY.map(([lon, lat]) => mercator({ lon, lat }));

  // ---- 3 and 8: the teacher's desk.
  const desk = (
    frame: Frame,
    t: number,
    {
      slides = 1,
      flag = 0,
      hit = Infinity,
      spin = 0,
      proud = 0,
      tips = 0,
      glance = 1,
      falls,
      first,
    }: {
      slides?: number;
      flag?: number;
      hit?: number;
      spin?: number;
      proud?: number;
      /** How far it stands on its toes. */
      tips?: number;
      /** How far the two behind it look over at the tray. */
      glance?: number;
      falls: number;
      first: number;
    },
  ): void => {
    const { g } = frame;
    const on = place(frame);
    const back = -1.3;
    const up = 0.78;
    lit(g, 0.45, () => {
      wall(ink, on, back, on.p(0, back, 1.5), 0.5);
    });
    lit(g, 0.3, () => {
      for (const [i, [r, u, size]] of ([[-0.98, 2.02, 0.17], [0.94, 2.1, 0.19]] as const).entries())
        paperFlake(ink, on.p(r, back + 0.1, u), on.wide * size, on.wide * 1.4, t, i + 2);
    }); // prettier-ignore
    // It stands as straight as it can.
    const shoves = 1 - smooth((slides - 0.72) / 0.28);
    const straight = 1 - shoves;
    people(g, on, [
      {
        at: [0.02, -0.46],
        who: {
          ...KID,
          tall: 1.76 + 0.03 * straight,
          turn: UP,
          carry: shoves,
          lean: 0.2 * shoves,
          nod: 0.12 * shoves - 0.13 * straight - 0.05 * proud,
          hop: 0.05 * tips + (proud > 0 ? 0.045 * proud * Math.abs(Math.sin(hit * 9)) * Math.exp(-hit * 3) : 0), // prettier-ignore
          mood: 'smile',
          blink: blinks(4, t),
        },
      },
    ]);
    lit(g, 0.4, () => {
      drawLongDesk(ink, on, { y: -0.3, deep: 1.0, up });
      const top = raised(on, up);
      // What the others turned in stands behind it, and has its marks.
      for (const [x, carrots, seed] of [
        [-0.72, [1], 4],
        [0.72, [1, 1], 7],
      ] as const)
        drawSnowman(ink, onPut(top.p, [x, -0.16, 0], 0.56), small(t, { look: Math.sign(x) * mix(0.35, -0.75, glance), nod: 0.24 * glance, arms: [0.5 + 0.3 * glance, 0.42 + 0.3 * glance], carrots, seed })); // prettier-ignore
      const slid = arrive(slides);
      const wash = 0.07 * Math.sin(slides * 9) * (1 - slides) + 0.012 * Math.sin(t * 1.7);
      drawPuddle(ink, top, { x: 0, y: mix(-0.1, 0.24, slid), t, wash, spin, flag, hit });
      drawDrip(ink, on, { x: 0.52, y: 0.7, up, falls, first, t });
      drawTag(ink, on.p(-0.5, 0.7, up - 0.01), on.wide * 0.52, { swing: 0.05 * Math.sin(t * 2.2), string: 0.1 }); // prettier-ignore
    });
  };

  // ---- 10: it leans on our name.
  const LEANS = { x: 900, y: name.top * 3 + 3, tall: 262 };
  const goneAt = (left: number): number => smooth((0.3 - left) / 0.26);

  return {
    0: {
      seat: ({ since }) => above(since),
      captions: 0.352,
      sign: { x: 180, y: 157 },
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const group = groupAt(ground(frame));
        under(g, group);
        const tag = builders(g, group, t);
        const nears = since / 2.7;
        drawSnowfall(g, t + 4, { count: 250, boards: [[mix(250, 226, nears), 340, mix(832, 856, nears), 612], tag] }); // prettier-ignore
      },
    },

    // Three desks: a carrot is five points, and two are ten.
    1: {
      stage: ({ since }) =>
        stage({ y: 512, scale: 145 * near(since), pitch: 74, bearing: -2 + 1.7 * since }),
      captions: 0.235,
      // The end of the line before is not written over this picture, not for a single frame.
      written: ({ t }) => t >= (clock.lines[1]?.from ?? 0) - 1e-6,
      draw: (frame, { t }) => {
        const { g } = frame;
        const on = place(frame);
        const back = -1.7;
        lit(g, 0.45, () => {
          wall(ink, on, back, on.p(0, back, 1.6), 0.46);
        });
        lit(g, 0.3, () => {
          for (const [i, [r, u, size]] of ([[-1.1, 2.1, 0.15], [1.08, 2.16, 0.17]] as const).entries())
            paperFlake(ink, on.p(r, back + 0.1, u), on.wide * size, on.wide * 1.4, t, i);
        }); // prettier-ignore
        // One goes in on the word; then two next door.
        const one = at.carrot + 0.12;
        const [second, third] = [at.extra + 0.16, at.credit + 0.04];
        const into = (from: number): number => clamp((t - from + 0.2) / 0.2) ** 1.6;
        const looks = pose(t, one + 0.1, 0.14, Math.max(0.1, second - one - 0.42));
        const seats = [
          { x: -0.63, y: 0.5, who: LEFT, seed: 3 },
          { x: 0.02, y: -0.98, who: { ...someone(14, 'child'), kind: 3, shirt: 'rose', hair: 'bun', hat: 'none' }, seed: 5 },
          { x: 0.64, y: 0.5, who: RIGHT, seed: 9 },
        ] as const; // prettier-ignore
        const carrots = [
          [{ at: one, side: -1 }],
          [],
          [{ at: second, side: -1 }, { at: third, side: 1 }],
        ] as const; // prettier-ignore
        const up = 0.52;
        for (const i of [1, 0, 2] as const) {
          const { x, y, who, seed } = seats[i];
          const glad = i === 0 ? pose(t, one + 0.1, 0.16) : i === 2 ? pose(t, third + 0.12, 0.16) : 0; // prettier-ignore
          const works = Math.max(...carrots[i].map((c) => pose(t, c.at - 0.24, 0.12, 0.16)), 0);
          people(g, on, [
            {
              at: [x, y - 0.62],
              who: {
                ...who,
                tall: i === 1 ? 1.98 : 1.8,
                turn: UP,
                hop: 0.05 * glad * Math.abs(Math.sin((t - one) * 9)),
                lean: 0.12 * works,
                nod: 0.2 * works - 0.06 * glad,
                // The one beside it looks over, and has an idea.
                look: i === 2 ? -0.75 * looks : i === 1 ? -0.5 * pose(t, one, 0.16, 0.5) + 0.55 * pose(t, second, 0.16) : 0, // prettier-ignore
                mood: i === 1 ? (t > third + 0.05 ? 'oh' : 'flat') : glad > 0.4 ? 'smile' : 'flat',
                blink: blinks(seed, t),
              },
            },
          ]);
          lit(g, 0.4, () => {
            drawDesk(ink, on, { x, y, long: 0.96, deep: 0.56, up });
            const top = raised(on, up);
            const push = Math.max(0, ...carrots[i].map((c) => (t > c.at ? Math.exp(-(t - c.at) * 9) * Math.sin((t - c.at) * 26) : 0))); // prettier-ignore
            const put = onPut(top.p, [x, y + 0.05, 0], 0.6);
            const man = small(t, {
              seed,
              look: i === 1 ? 0.1 : 0,
              nod: -0.12 * push,
              carrots: carrots[i].map((c) => into(c.at)),
              arms: [0.5 + 0.2 * push, 0.42 + 0.2 * push],
            });
            const waits: Snowman = { ...man, carrots: [] };
            const body = drawSnowman(ink, put, waits);
            const r = 0.158 * body.unit;
            carrots[i].forEach((c, k) => {
              const share = into(c.at);
              if (t < c.at - 0.42) return;
              // Up from below in a hand, over to the face, and in.
              const comes = arrive((t - c.at + 0.42) / 0.24);
              const many = carrots[i].length;
              const [sx, sy] = noseWay(0, k, many);
              const [nx, ny] = [body.nose[0] + (many > 1 ? (k - 0.5) * 0.34 * r : 0), body.nose[1]];
              const away = (1 - share) * r * 1.5;
              const low = (1 - comes) * r * 2.4;
              const [ax, ay] = [nx + sx * (away - r * 0.12), ny + sy * away + low];
              const long = r * 1.25;
              drawCarrot(ink, [ax, ay], [ax + sx * long, ay + sy * long], r * 0.46);
              const holds = r * 0.62 * comes * (1 - smooth((t - c.at - 0.05) / 0.12));
              drawFist(
                ink,
                [ax + sx * long * 0.62, ay + sy * long * 0.62 + r * 0.16],
                holds,
                who.kind,
              );
            });
          });
        }
        // The red pen.
        lit(g, 0.5, () => {
          for (const [i, from, text] of [
            [0, one + 0.06, '+5'],
            [2, third + 0.06, '+10'],
          ] as const) {
            if (t < from) continue;
            const { x, y } = seats[i];
            const [mx, my] = on.p(
              x + (i === 0 ? 0.32 : 0.02),
              y + 0.26,
              up + (i === 0 ? 0.2 : 0.14),
            );
            const pops = spring((t - from) / 0.24, 2.6);
            drawMark(ink, [mx, my - 26 * arrive((t - from) / 0.5)], text, on.wide * (i === 0 ? 0.3 : 0.34) * pops, { tilt: i === 0 ? -0.12 : 0.08 }); // prettier-ignore
          }
        });
      },
    },

    // Late, and less of it at every step.
    2: {
      stage: ({ since }) =>
        stage({ y: 506, scale: 136 * near(since, 1.6), pitch: 77, bearing: 4 - 2 * since }),
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const on = place(frame);
        const back = -1.5;
        const door = { x: -1.2, y: back, wide: 0.92, high: 2.02 };
        lit(g, 0.45, () => {
          wall(ink, on, back, on.p(0.2, back, 1.4), 0.42);
          doorway(ink, on, { ...door, t });
          leaf(ink, on, { ...door, y: back + 0.03, way: 1.9 + 0.1 * Math.exp(-since * 6) * Math.sin(since * 18) }); // prettier-ignore
          drawClock(ink, on, [0.78, back, 1.92], CLOCK);
        });
        // In at a run, and a slide to a stop.
        const run = arrive((since + 0.3) / 1.12);
        const [x, y] = [mix(-1.02, 0.08, run), mix(-1.3, 0.42, run)];
        const stops = smooth((since - 0.42) / 0.22);
        const balls = lateBalls(t, at);
        const splash = t - at.melts - 0.06;
        const tall = 1.5;
        const who: Who = {
          ...KID,
          tall,
          turn: mix(0.95, UP - 0.12, stops),
          walk: 1 - stops,
          run: 1 - stops,
          step: ((run * 2.05) / tall / strideOf({ age: 'child', run: 1 })) * 2 * Math.PI,
          carry: 1,
          lean: 0.24 * (1 - stops) - 0.1 * stops * (1 - smooth((since - 0.7) / 0.25)),
          nod: 0.32 * pose(t, at.melts + 0.12, 0.16, 0.12),
          look: 0.25 * (1 - stops),
          mood: t > at.work + 0.12 ? 'oh' : 'flat',
          blink: blinks(4, t),
        };
        // What has run off it already lies on the way.
        const wet = clamp((t - at.work) / (at.melts - at.work));
        const pooled = arrive(splash / 0.3);
        lit(g, 0.3, () => {
          for (let i = 0; i < 9; i++) {
            const k = i / 9;
            if (run < k + 0.08) continue;
            const [px, py] = on.p(mix(-1.02, 0.08, k) + 0.3 + 0.1 * (chance(i, 3) - 0.5), mix(-1.3, 0.42, k) + 0.2); // prettier-ignore
            ink.fillStyle = 'rgb(214 206 188 / 0.8)';
            ink.beginPath();
            ink.ellipse(px, py, on.wide * (0.03 + 0.03 * k), on.wide * 0.012, 0, 0, 7);
            ink.fill();
          }
          const much = 0.3 * wet * stops + 0.7 * pooled;
          if (much > 0.02) {
            const [px, py] = on.p(x + 0.03, y + 0.34);
            const line = Array.from({ length: 44 }, (_, i): V2 => {
              const a = (i / 44) * Math.PI * 2;
              const k = 1 + 0.09 * Math.sin(3 * a + 1) + 0.06 * Math.sin(5 * a - t);
              return [px + Math.cos(a) * k * on.wide * 0.62 * much, py + Math.sin(a) * k * on.wide * 0.15 * much]; // prettier-ignore
            });
            shape(ink, line, 'rgb(148 142 128 / 0.72)');
            ink.strokeStyle = 'rgb(248 248 236)';
            draft(ink, line, 5, { closed: true });
            if (splash > 0) ripple(ink, [px, py], on.wide * 0.9, 0.25, splash / 0.6, 8);
          }
        });
        people(g, on, [{ at: [x, y], who }]);
        const { tall: high, ...own } = who;
        const hands = handsOf(on.room, { ...own, ...on.at(x, y), turn: on.turn(who.turn), size: high * on.scale }); // prettier-ignore
        const [hx, hy] = hands.mid;
        const m = on.wide * 1.02;
        const sway = 0.05 * Math.sin(since * 17) * (1 - stops);
        const put = flatPut(hx + 14, hy + m * 0.02, m, 80, sway - 0.1 * (1 - stops));
        const man: Snowman = { t: t * 2, balls: Math.max(0, balls), arms: [0.3, 0.2], scarf: balls > 1.6, hat: false, melt: 0.12 * wet, seed: 6, carrots: [], look: 0.2, face: smooth(balls / 0.8) }; // prettier-ignore
        lit(g, 0.36, () => {
          const body = bodyOf(put, man);
          if (balls > 0.04) drawSnowman(ink, put, man);
          // The hat comes down with it, and stays in the hands.
          const lands = clamp((balls - 0.05) / 0.5);
          const hat: V2 = [mix(hx, body.crown[0], lands), mix(hy + 6, body.crown[1], lands)];
          const bounce = splash > 0.02 ? 16 * Math.exp(-splash * 9) * Math.abs(Math.sin(splash * 20)) : 0; // prettier-ignore
          drawHat(ink, [hat[0], hat[1] - bounce], m * mix(0.235, 0.155, lands), sway + 0.1);
          // It runs, it drips, and then all of it goes at once.
          for (let i = 0; i < 26; i++) {
            const all = i >= 7;
            const born = all ? at.melts - 0.02 + 0.09 * chance(i, 21) : at.work - 0.04 + 0.07 * i;
            const age = t - born;
            if (age <= 0) continue;
            const aside = (chance(i, 22) - 0.5) * 2;
            const dx = hx + aside * m * 0.24 + (all ? aside * 420 * age : 0);
            const dy = hy + (all ? -m * 0.3 * chance(i, 23) - 330 * chance(i, 24) * age : m * 0.03) + 1500 * age * age; // prettier-ignore
            const floor = on.p(x, y + 0.34)[1] + 30 * aside;
            if (dy > floor) continue;
            drawDrop(ink, [dx, dy], on.wide * (0.018 + 0.026 * chance(i, 25)), 0.7);
          }
        });
      },
    },

    // Turned in.
    3: {
      stage: ({ since }) => stage({ y: 584, scale: 162 * near(since), pitch: 63, bearing: 2 - 1.2 * since }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { t, since }) => {
        desk(frame, t, {
          slides: clamp((since + 0.1) / 0.62),
          falls: at.puddle + 0.1,
          first: cutOf(3) - 0.3,
          // On its toes as she names it, and down again: the desk feels that.
          tips: pose(t, at.puddle, 0.14, 0.34),
          hit: t - at.puddle - 0.44,
          glance: spring((since - 0.66) / 0.3, 2),
        });
      },
    },

    // The one flight: out of the dark country, down on the county between its rivers.
    4: {
      seat: ({ since }) => drop(since),
      sign: { x: 180, y: 156 },
      lights: [at.county - cutOf(4) + 0.02, 0.2],
      // The sign says both names with her, and the day hangs under it: neither is written twice.
      written: ({ t }) => t < at.county - 1e-6,
      plate: ({ t }) => ({ text: DAY, down: spring((t - at.state - 0.12) / 0.3, 2.2) }),
      draw: (frame, { t, since, shot }) => {
        const { g } = frame;
        const { zoom } = drop(since);
        const [hx, hy] = frame.room.cast(...frame.ground(heart), 0);
        // This one: the light is there on the first frame, and rings go out from it.
        const calls = 1 - smooth((zoom - 6.4) / 1.6);
        if (calls > 0) {
          gleam(g, [hx, hy], mix(330, 170, arrive(since / 0.6)), LAMP, 0.62 * calls);
          for (const lag of [0, 0.42]) {
            const age = (since + 0.12 - lag) / 0.75;
            if (age <= 0 || age >= 1) continue;
            g.strokeStyle = rgb([255, 222, 176], 0.85 * (1 - age) * calls);
            g.lineWidth = 7 * (1 - 0.5 * age);
            g.beginPath();
            g.arc(hx, hy, 34 + 210 * arrive(age), 0, 7);
            g.stroke();
          }
        }
        // The county comes out of the dark, and its line runs round it.
        const stands = smooth((zoom - 7.2) / 1.4);
        if (stands > 0) {
          const line = border.map((one): V2 => {
            const [x, y] = frame.room.cast(...frame.ground(one), 0);
            return [x, y];
          });
          lit(g, 0.5, () => {
            const ys = line.map(([, y]) => y);
            const land = ink.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
            land.addColorStop(0, rgb([40, 34, 32], 0.92 * stands));
            land.addColorStop(1, rgb([66, 56, 49], 0.92 * stands));
            shape(ink, line, land);
            ink.strokeStyle = rgb([255, 226, 184], stands);
            draft(ink, line, 6, { closed: true, to: smooth((since - 0.75) / 0.95) });
          });
        }
        // Sixteen schools, and one after the other has its lamps on.
        const toys = smooth((zoom - 7.9) / 1.1);
        for (const one of places) drawSchoolLight(frame, one, { r: 8, light: smooth((zoom - 5.4) / 1.4) * (1 - toys) }); // prettier-ignore
        const size = 74 / (3 * frame.scale);
        places
          .map((one, i) => ({ one, i, y: frame.room.cast(...frame.ground(one), 0)[1] }))
          .sort((a, b) => a.y - b.y)
          .forEach(({ one, i }) => {
            const hop = t - at.year - 0.03 * i;
            drawToySchool(frame, one, {
              size,
              closed: 0,
              hop: hop > 0 ? 0.55 * Math.abs(Math.sin(hop * 8)) * Math.exp(-hop * 2.6) : 0,
              t: t + i * 0.7,
              light: toys * smooth((since - 1.2 - 0.05 * i) / 0.2),
            });
          });
        const boards: Board[] = [];
        if (t > at.county) boards.push([200, 330, 880, 578]);
        if (t > at.state + 0.3) boards.push([200, 556, 880, 672]);
        drawSnowfall(g, t, { count: 200, much: smooth((t - shot.from - 0.9) / 0.7), boards });
      },
    },

    // The class goes out of the screen, and the county's schools go blue behind it.
    6: {
      stage: ({ since }) => stage({ y: 566, scale: 119 * near(since), pitch: 75, bearing: -2.5 + 1.8 * since }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { t }) => {
        const { g } = frame;
        const on = place(frame);
        const back = -1.25;
        const shuts = at.snow + 0.04;
        const open = 1 - clamp((t - shuts) / 0.17) ** 1.7;
        const clap = t - shuts - 0.17;
        const jolt = clap > 0 ? Math.exp(-clap * 10) * Math.sin(clap * 34) : 0;
        lit(g, 0.4, () => {
          wall(ink, on, back, on.p(0.1, back, 1.9), 0.4);
          drawWindow(ink, on, { left: -0.92, right: 1.1, low: 1.96, high: 2.92, y: back, t }, windowed, (i) => closes(t, at.online + 0.1, at.snow + 0.34, i, places.length)); // prettier-ignore
        });
        const up = 0.8;
        lit(g, 0.36, () => {
          drawDesk(ink, on, { x: 0.2, y: 0.2, long: 2.24, deep: 1.05, up });
          // Its light on the table.
          gleam(ink, on.p(0.24, 0.4, up), on.wide * 1.0, LAMP, 0.4 * open);
          const all = Array.from({ length: 9 }, (_, i) => {
            const goes = mix(at.online + 0.12, at.snow - 0.34, ((i * 4) % 9) / 8);
            // Lilac is too near the blue of the schools behind it.
            const one = someone(i * 3 + 2, i === 1 ? 'grown' : 'child');
            const who = one.shirt === 'lilac' ? ({ ...one, shirt: 'yellow' } as const) : one;
            return { who, gone: clamp((t - goes) / 0.32) };
          });
          drawLaptop(ink, on, { x: 0.36, y: 0.0, up: up + 0.008 * Math.abs(jolt), wide: 1.66, high: 1.14, deep: 0.62, open, t, all }); // prettier-ignore
          // A mug that keeps it warm, and it jumps when the lid claps.
          const [cx, cy] = on.p(-0.7, 0.36, up + 0.05 * Math.abs(jolt));
          const m = on.wide * 0.12;
          ink.fillStyle = 'rgb(214 88 58)';
          ink.strokeStyle = 'rgb(255 222 196)';
          ink.lineWidth = 5;
          ink.beginPath();
          ink.ellipse(cx + m * 1.02, cy - m * 0.72, m * 0.42, m * 0.46, 0, 0, 7);
          ink.stroke();
          ink.beginPath();
          ink.roundRect(cx - m * 0.84, cy - m * 1.6, m * 1.68, m * 1.66, m * 0.3);
          ink.fill();
          ink.stroke();
          ink.beginPath();
          ink.ellipse(cx, cy - m * 1.54, m * 0.8, m * 0.24, 0, 0, 7);
          ink.fillStyle = 'rgb(88 44 28)';
          ink.fill();
          ink.stroke();
        });
        // It stares at the screen with its back to us; then it turns round, and up it goes.
        const turns = glide((t - at.snow - 0.08) / 0.24);
        const glad = pose(t, at.snow + 0.2, 0.14);
        people(g, on, [
          {
            at: [-0.7, 1.1],
            who: {
              ...KID,
              tall: 1.5,
              turn: mix(-UP + 0.5, UP - 0.22, turns),
              look: 0.3 * Math.sin(t * 1.6) * (1 - turns),
              nod: 0.05 * Math.sin(t * 2.3) * (1 - turns) - 0.08 * glad,
              cheer: glad,
              hop: 0.16 * glad * Math.abs(Math.sin((t - at.snow - 0.2) * 7.4)),
              mood: 'smile',
              blink: blinks(4, t),
            },
          },
        ]);
      },
    },

    // The letter's own last words, and what its three dots were for.
    7: {
      stage: ({ since }) => stage({ y: 536, scale: 118 * near(since), pitch: 77, bearing: 1.5 - 1.2 * since }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const on = place(frame);
        lit(g, 0.3, () => {
          drawSnowStreet(ink, on, { back: -1.5, from: -4, to: 4 });
        });
        gleam(g, on.p(0, 0.2, 0.6), 760, LAMP, 0.3);
        // It stands in the snow, large, a little back.
        const comes = spring((since + 0.14) / 0.34, 1.4);
        const [y0, tall, half] = [-0.55, 1.92 * comes, 1.4];
        const tilt = 0.016 * Math.sin(t * 1.8);
        const face: Face = (u, v) => on.p((u - 0.5) * 2 * half + tilt * (1 - v) * 2, y0 - 0.06 * (1 - v), 0.94 + (1 - v) * tall); // prettier-ignore
        const dots = dotsOf(at);
        lit(g, 0.2, () => {
          drawLetter(ink, face, dots.map(({ goes }) => (t < goes ? 1 : 0)), 5); // prettier-ignore
        });
        // Down from their line, larger as they roll, and one on the other.
        const base = on.p(0.04, 0.62);
        const unit = on.wide * 1.32;
        const R = [0.285, 0.208, 0.158];
        const HIGH = [0.265, 0.63, 0.905];
        const stands = t - dots[2].lands;
        const shake = stands > 0 ? Math.exp(-stands * 6) * Math.sin(stands * 24) : 0;
        const fall = t - dots[0].lands;
        const grows = smooth((stands - 0.02) / 0.16);
        lit(g, 0.3, () => {
          ink.save();
          ink.translate(base[0], base[1] + 6);
          ink.scale(1, 0.28);
          gleam(ink, [0, 0], unit * 0.5 * smooth(fall / 0.2), [10, 8, 8], 0.8);
          ink.restore();
          dots.forEach(({ goes, lands }, i) => {
            const age = (t - goes) / (lands - goes);
            if (age <= 0 || grows >= 1) return;
            const from = face(DOTS.u[i] ?? 0, DOTS.v);
            const k = clamp(age);
            const r = mix(DOTS.r * ((2 * half * on.wide) / 1000), (R[i] ?? 0) * unit, smooth((k - 0.12) / 0.88)); // prettier-ignore
            const rests: V2 = [base[0], base[1] - (HIGH[i] ?? 0) * unit * 0.975];
            // First along the line and off the sheet, then down, then up on the others.
            const out: V2 = [from[0] + 70 + 26 * i, from[1]];
            const side = 1 - k;
            const x = side ** 3 * from[0] + 3 * side * side * k * (out[0] + 190) + 3 * side * k * k * (rests[0] + 330) + k ** 3 * rests[0]; // prettier-ignore
            const deep = i === 0 ? 120 : -330 - 60 * i;
            const y = side ** 3 * from[1] + 3 * side * side * k * (from[1] - 40) + 3 * side * k * k * (rests[1] + deep) + k ** 3 * rests[1]; // prettier-ignore
            const after = t - lands;
            const give = after > 0 ? 0.16 * Math.exp(-after * 11) * Math.cos(after * 30) : 0;
            // On the paper it is still ink, and its shadow lies there.
            const inked = 1 - smooth((k - 0.1) / 0.3);
            if (k < 0.75) gleam(ink, [x + r * 0.3, y + r * 0.4], r * 1.8, [70, 44, 30], 0.6 * (1 - smooth((k - 0.5) / 0.25))); // prettier-ignore
            drawBall(ink, [x, y + r * give * 0.9], r * (1 + give), r * (1 - give), { seed: i * 3, spin: -5.5 * (1 - k) }); // prettier-ignore
            if (inked > 0) {
              ink.fillStyle = rgb([58, 32, 22], inked);
              ink.beginPath();
              ink.arc(x, y, r * 1.03, 0, 7);
              ink.fill();
            }
          });
          if (grows > 0) {
            // It has all it needs but one thing.
            const put = flatPut(base[0], base[1], unit, 77, 0.02 * shake);
            drawSnowman(ink, put, { t, look: 0.06, buttons: 3 * smooth((stands - 0.02) / 0.2), face: spring((stands - 0.04) / 0.2, 2), arms: [0.62 + 0.25 * shake, 0.62 - 0.25 * shake], hat: stands > 0.16, scarf: false, seed: 0 }); // prettier-ignore
          }
        });
        // Snow it throws up where a ball lands.
        for (const { lands, up } of dots) {
          const age = t - lands;
          if (age <= 0 || age > 0.5) continue;
          for (let i = 0; i < 16; i++) {
            const aside = (chance(i, 31 + up) - 0.5) * 2;
            const y = base[1] - ([0, 0.5, 0.8][up] ?? 0) * unit * 0.975;
            g.fillStyle = rgb([255, 250, 240], 0.85 * (1 - age / 0.5));
            g.beginPath();
            g.arc(base[0] + aside * unit * (0.24 + 0.7 * age), y - 260 * chance(i, 33) * age + 700 * age * age, 5 + 8 * chance(i, 34), 0, 7); // prettier-ignore
            g.fill();
          }
        }
        drawSnowfall(g, t, { count: 110, boards: [[60, 560, 1020, 1160]] });
      },
    },

    // Its height is due, and it has other plans.
    8: {
      stage: ({ since }) => stage({ y: 520, scale: 146 * near(since), pitch: 78, bearing: -2 + 1.6 * since }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { t, since }) => {
        const { g } = frame;
        const on = place(frame);
        const back = -0.35;
        const door = { x: -0.3, y: back, wide: 1.22, high: 2.22 };
        const mark = { left: -0.98, right: -0.42, y: back + 0.04, high: 2.2 };
        const goes = at.can - 0.06;
        const run = clamp((t - goes) / 1.0);
        const tall = 1.3;
        // Out through the door, and off over the snow.
        const path = (k: number): Point => {
          const s = 1 - k;
          return [s * s * -0.68 + 2 * s * k * 0.28 + k * k * 0.42, s * s * (back + 0.38) + 2 * s * k * (back + 0.5) + k * k * -5.6]; // prettier-ignore
        };
        const gone = run ** 1.25;
        const [x, y] = path(gone);
        const moves = smooth((t - goes) / 0.14);
        const out = y < back;
        const [ax, ay] = path(Math.min(1, gone + 0.02));
        const heads = Math.atan2(ay - y, ax - x);
        const stride = 3.4 * gone;
        const who: Who = {
          ...KID,
          hat: 'none',
          tall,
          turn: moves > 0.02 ? mix(UP - 0.1, heads, smooth((t - goes) / 0.2)) : UP - 0.1,
          walk: moves,
          run: moves,
          step: (stride / tall / strideOf({ age: 'child', run: 1 })) * 2 * Math.PI,
          cheer: pose(t, goes + 0.22, 0.18),
          lean: 0.16 * moves,
          mood: 'smile',
          nod: -0.05,
          hop: 0,
        };
        const seen = (pen: Pen): void => {
          people(pen, on, [{ at: [x, y], who }]);
          bigHat(pen, on, [x, y], tall, who.turn, 0.06 * Math.sin(stride * 7) * moves + 0.02 * Math.sin(t * 2.4)); // prettier-ignore
        };
        lit(g, 0.4, () => {
          wall(ink, on, back, on.p(0.1, back, 1.5), 0.46);
          doorway(ink, on, { ...door, t }, () => {
            // Its steps in the snow, one after the other.
            for (let i = 0; i < 12; i++) {
              const k = i / 12;
              const [fx, fy] = path(k);
              if (fy > back - 0.1 || k > gone - 0.03) continue;
              const [px, py] = on.p(fx + (i % 2 === 0 ? -0.07 : 0.07), fy);
              const far = on.wide * 0.07 * (1 + 0.12 * fy);
              ink.fillStyle = 'rgb(126 108 96)';
              ink.beginPath();
              ink.ellipse(px, py, Math.max(2, far * 0.6), Math.max(1.4, far * 0.34), 0, 0, 7);
              ink.fill();
            }
            if (out) seen(ink);
          });
          // This year's mark is made at the very top of the hat.
          const top = tall + 0.42;
          drawMarks(ink, on, mark, { up: top, drawn: smooth((t - at.growing - 0.1) / 0.24) });
        });
        if (!out) seen(g);
        // The pencil makes the mark, is let go, and swings.
        const nail = on.p(-0.5, mark.y + 0.04, 2.12);
        const size = on.wide * 0.3;
        const long = on.wide * 0.32;
        const free = Math.max(0, t - goes - 0.05);
        const draws = smooth((t - at.growing - 0.02) / 0.3);
        const held = mix(-0.62, -0.1, draws);
        const way = free > 0 ? held * Math.exp(-free * 0.55) * Math.cos(free * 6.4) - 0.5 * Math.exp(-free * 0.7) * Math.sin(free * 6.4) : held + 0.03 * Math.sin(since * 30) * draws * (1 - draws) * 4; // prettier-ignore
        lit(g, 0.3, () => {
          drawPencilOn(ink, nail, long, way, size);
        });
      },
    },

    // CALLBACK: graded.
    9: {
      stage: ({ since }) => stage({ y: 584, scale: 168 * near(since, 1.6), pitch: 62, bearing: -1.4 + 1.4 * since }), // prettier-ignore
      captions: 0.235,
      draw: (frame, { t }) => {
        const lands = at.grade + 0.1;
        const hit = t - lands;
        desk(frame, t, {
          flag: clamp((t - lands + 0.24) / 0.24) ** 1.5,
          hit: hit > 0 ? hit : Infinity,
          spin: glide((hit - 0.02) / 0.95),
          proud: smooth(hit / 0.1),
          falls: at.again + 0.16,
          first: cutOf(9) - 0.3,
        });
      },
    },

    // It leans on our name, and waits for its grade.
    10: {
      // Last the camera falls towards the town, and the snowman is there before it.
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
      written: ({ t, left }) => t >= at.cannot - 1e-6 && left > 0.2,
      draw: () => undefined,
      over: (frame, { t, since, left, aside, small: lines }) => {
        const { g } = frame;
        const here = left < 0.5 ? 0 : 1 - aside;
        if (here > 0) {
          // It leans on the last letter; who can say, say its arms; then it looks where the lights are.
          const comes = arrive((since + 0.16) / 0.4);
          const asks = pose(t, at.cannot, 0.2, Math.max(0.1, at.only - at.cannot - 0.4));
          const sees = smooth((t - at.only - 0.1) / 0.3);
          const tilt = 0.1 + 0.03 * Math.sin(t * 2.1) - 0.09 * asks;
          lit(g, 0.3, () => {
            const put = flatPut(LEANS.x + 260 * (1 - comes), LEANS.y, LEANS.tall, 80, tilt);
            drawSnowman(ink, put, { t, look: mix(-0.35, -0.6, sees) + 0.5 * asks, nod: 0.3 * sees - 0.04, arms: [mix(-0.95, 1.05, asks), mix(0.72, 1.05, asks)], pack: false, seed: 1 }); // prettier-ignore
          }, here); // prettier-ignore
        }
        // The words make room for the first picture.
        const veil = (y0: number, y1: number, much: number): void => {
          if (much <= 0) return;
          const dark = g.createLinearGradient(0, y0, 0, y1);
          for (const [where, share] of [[0, 0], [0.16, 1], [0.84, 1], [1, 0]] as const) {
            dark.addColorStop(where, `rgb(0 0 0 / ${(much * share).toFixed(3)})`);
          }
          g.fillStyle = dark;
          g.fillRect(0, y0, W, y1 - y0);
        }; // prettier-ignore
        veil(994, 1062, lines * smooth((0.5 - left) / 0.2));
        veil(340, 730, goneAt(left));
        const falls = clamp((0.5 - left) / 0.5);
        const [tx, ty] = frame.room.cast(...frame.ground(heart), 0);
        gleam(g, [tx, ty], 60 + 150 * falls * falls, LAMP, 0.9 * smooth(falls / 0.5));
        // It goes back to where it was built: at the end it stands to the pixel as the first picture has it.
        const home = clamp((0.5 - left) / 0.46);
        if (home <= 0) return;
        const go = glide(home);
        const last = groupAt(atStart());
        // Low enough that its hat stays under her last word.
        const [u, by] = [1 - go, [1000, last.foot[1] + 330]] as const;
        const foot: V2 = [
          u * u * 1420 + 2 * u * go * by[0] + go * go * last.foot[0],
          u * u * 760 + 2 * u * go * by[1] + go * go * last.foot[1],
        ];
        const group = { foot, tall: mix(LEANS.tall, last.tall, go) };
        under(g, group, smooth((go - 0.5) / 0.5));
        const tag = builders(g, group, -left, { crew: smooth((go - 0.72) / 0.24) });
        drawSnowfall(g, 4 - left, { count: 250, much: smooth((0.4 - left) / 0.36), boards: [tag] });
      },
    },
  };
};

/** A knitted hat for a head twice as large: down over the eyes of whoever wears it. */
function bigHat(
  g: Pen,
  on: Place,
  [x, y]: Point,
  tall: number,
  turn: number,
  wobble: number,
): void {
  const m = tall * on.scale;
  const { x: px, y: py } = on.at(x, y);
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const box = (size: readonly [number, number, number], up: number, wear: Block['hatWear'], drift: number): void => {
    drawBox(g, on.room, { x: px - n * drift * m, y: py + c * drift * m, up: up * m, size: [size[0] * m, size[1] * m, size[2] * m], turn: on.turn(turn), wear: wear ?? 'sage' }, m);
  }; // prettier-ignore
  box([0.56, 0.6, 0.15], 0.76, 'cream', 0);
  box([0.52, 0.56, 0.2], 0.9, 'sage', wobble * 0.3);
  box([0.4, 0.44, 0.13], 1.09, 'sage', wobble * 0.8);
  box([0.17, 0.17, 0.14], 1.21, 'cream', wobble * 1.5);
}
