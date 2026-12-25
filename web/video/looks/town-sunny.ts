/**
 * "In this town, school closes when it's sunny": the sun day of Bellingham as an "In this town"
 * video. The gold town, the sun and the days of the week are those of sunshine.ts; the people are
 * of blocks. The school's name stands nowhere, and nothing here is blue: snow did not close it.
 */
import { CORAL, CREAM, GOLD, ROSE, deckChair, kite, parasol } from './beach.ts';
import { blinks, drawBlock, drawBox, handsOf, pose, strideOf } from './block.ts';
import type { Block } from './block.ts';
import { drawBus } from './bus.ts';
import { drawDay } from './days.ts';
import { drawFlake } from './flake.ts';
import type { Room } from './hen.ts';
import { clamp, smooth } from './look.ts';
import { drawPhone } from './phone.ts';
import type { Frame, Point, Seat } from './play.ts';
import { arrive, blend, glide, ink, inked, mix, onFace, shape, spot, spring } from './stand.ts';
import type { G, RGB, Spot, V2 } from './stand.ts';
import { drawSun, sunAir } from './sun.ts';
import { NOTICE, SHOUT, WEEK } from './sunshine.ts';
import { sightOf } from './town-ground.ts';
import type { TownPlay, TownSet } from './town-play.ts';
import { drawSign, postOf } from './town-type.ts';
import type { Post } from './town-type.ts';
import { DOOR, lay, town } from './town.ts';
import type { Light } from './town.ts';

const W = 1080;
const H = 1920;
const DEG = Math.PI / 180;
const UP = Math.PI / 2;
/** May 3, 2013 was a Friday. */
const FRIDAY = 4;
/** The phone's height in widths: no more than its words need. */
const PHONE = 1.68;

/** The one child who is in it from the first shot to the last. */
const KID = {
  age: 'child',
  kind: 0,
  shirt: 'coral',
  pants: 'cream',
  hair: 'short',
} as const satisfies Partial<Block>;

/** The sun of a shot: where its foot is on the ground, how far down the picture, and how large, in pixels. */
interface Sun {
  readonly at: V2;
  readonly y: number;
  readonly r: number;
  readonly light: number;
  readonly low: number;
}
/** Something that stands on the ground, drawn when its turn comes: the farthest first. */
interface Thing {
  readonly at: V2;
  readonly draw: () => void;
}

export const sunny = ({ heart, hub, meter, clock }: TownSet): TownPlay => {
  const { said } = clock;
  const map = town(heart, meter);
  const layer = inked(W, H);
  const pen_ = layer.g;

  /** Meters east and south of the school's point, on the world. */
  const place = ([e, s]: V2): Point => [heart[0] + e * meter, heart[1] + s * meter];
  const seatAt = (
    on: V2,
    x: number,
    y: number,
    zoom: number,
    pitch: number,
    bearing: number,
  ): Seat => ({ on: place(on), x, y, zoom, pitch, bearing });
  const sightAt = (seat: Seat) => {
    const size = 512 * 2 ** seat.zoom;
    return sightOf({ ...seat, size, scale: meter * size });
  };
  /** A place so far from the school, `bearing` degrees from north. */
  const toward = (bearing: number, far: number): V2 => [
    far * Math.sin(bearing * DEG),
    -far * Math.cos(bearing * DEG),
  ];
  const put = (frame: Frame, at: V2, scale: number, turn = UP, up = 0): Spot => {
    const [x, y] = frame.ground(place(at));
    return spot(frame.room, x, y, frame.scale * scale, turn, up / scale);
  };
  /** A person on the map: `turn` as in the picture, `tall` in meters. */
  const block = (
    g: G,
    frame: Frame,
    at: V2,
    tall: number,
    who: Omit<Block, 'x' | 'y' | 'size'>,
  ): Block => {
    const [x, y] = frame.ground(place(at));
    const all = { ...who, x, y, size: tall * frame.scale };
    drawBlock(g, frame.room, all);
    return all;
  };

  /** The town in the light of a sun, and all that stands there. */
  const golden = (
    frame: Frame,
    sun: Sun,
    more: Partial<Light>,
    things: readonly Thing[],
    behind?: (at: { x: number; y: number; r: number }) => void,
  ): void => {
    const { g, t } = frame;
    const { cast, inRoom } = lay(frame, heart, meter);
    const light: Light = {
      sun: sun.light,
      at: sun.at,
      long: 4.6,
      front: 460,
      hot: 0,
      gray: 0,
      closed: 0,
      own: 0.8,
      windows: 0.9,
      door: 0,
      there: 1,
      ...more,
    };
    map.ground(frame, light);
    const [, line] = inRoom(...sun.at);
    map.standing(frame, light, -1e9, line);
    // Nothing stands behind the address.
    const fade = g.createLinearGradient(0, 0, 0, 520);
    fade.addColorStop(0, 'rgb(0 0 0 / 0.96)');
    fade.addColorStop(0.5, 'rgb(0 0 0 / 0.8)');
    fade.addColorStop(1, 'rgb(0 0 0 / 0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, W, 520);
    const [fx, fy] = cast(...sun.at);
    const one = { x: fx, y: sun.y, r: sun.r, t, light: sun.light, low: sun.low };
    if (sun.light > 0) {
      sunAir(g, { ...one, light: 0.9 * sun.light }, 5.6);
      layer.clear();
      pen_.save();
      pen_.beginPath();
      pen_.rect(0, 0, W, fy + sun.r * 0.1);
      pen_.clip();
      drawSun(pen_, one);
      pen_.restore();
      layer.shine(g, 0.8);
    }
    behind?.(one);
    map.standing(frame, light, line, 1e9);
    layer.clear();
    [...things]
      .sort((a, b) => inRoom(...a.at)[1] - inRoom(...b.at)[1])
      .forEach(({ draw }) => {
        draw();
      });
    layer.shine(g, 0.8);
  };

  // ---- The parasols, on the school and around it.
  interface Shade {
    readonly at: V2;
    readonly up: number;
    readonly size: number;
    readonly color: RGB;
    readonly lean: number;
  }
  const SHADES: readonly Shade[] = [
    { at: [-3, 9], up: 11, size: 10.4, color: CORAL, lean: 0.14 },
    { at: [14, -6], up: 11, size: 7.6, color: GOLD, lean: -0.1 },
    { at: [-52, -44], up: 0, size: 8.2, color: GOLD, lean: 0.12 },
    { at: [-40, -14], up: 0, size: 7.8, color: ROSE, lean: -0.16 },
    { at: [-10, 52], up: 12, size: 7.6, color: CORAL, lean: 0.1 },
    { at: [-80, 6], up: 0, size: 7.4, color: ROSE, lean: -0.1 },
    { at: [34, 40], up: 9, size: 7.4, color: CREAM, lean: 0.1 },
  ];
  /** One of them, `open` from 0 to a little over 1, `born` how far it is there at all. */
  const shade = (frame: Frame, one: Shade, open: number, born = 1, light = 1): Thing => ({
    at: one.at,
    draw: () => {
      if (born <= 0) return;
      parasol(pen_, put(frame, one.at, one.size * born, UP, one.up), one.color, {
        open: Math.max(0, open),
        lean: one.lean + 0.02 * Math.sin(frame.t * 1.3 + one.at[0]),
        spin: 0.2 + one.at[1] * 0.1,
        light,
      });
    },
  });
  /** Somebody of blocks in a deck chair on the roof. */
  const lounger = (frame: Frame, t: number): Thing => {
    const at: V2 = [-10, 14];
    return {
      at,
      draw: () => {
        deckChair(pen_, put(frame, at, 14, UP + 0.5, 11), GOLD);
        const [x, y] = frame.ground(place(at));
        drawBlock(pen_, raised(frame.room, 11.6 * frame.scale), {
          ...KID,
          x,
          y,
          size: 20 * frame.scale,
          turn: UP + 0.5,
          sit: 1,
          lean: -0.35,
          shades: 1,
          glint: (t * 0.4) % 1,
          mood: 'smile',
          nod: 0.06 * Math.sin(t * 3),
        });
      },
    };
  };

  // ---- The town from above.
  const above = (since: number): Seat =>
    seatAt([6, 0], 190, 414, 17.12 + 0.012 * since, 63, 50 + 1.6 * since);
  /** The school bus rolls up before the school, and stops. */
  const bus = (frame: Frame, since: number): Thing => {
    const come = 11 * (arrive(since / 2.6) - 1);
    const at: V2 = [-35 + 0.62 * come, -1 + 0.78 * come];
    return {
      at,
      draw: () => {
        drawBus(pen_, put(frame, at, 30, UP - 0.3));
      },
    };
  };
  let post: Post | null = null;

  // ---- The sheet of paper, and the child before the school.
  const KID_AT: V2 = [-100, 34];
  const before = (since: number): Seat =>
    seatAt([-30, 18], 190, 440, 17.1 + 0.012 * since, 62, 62 + 1.4 * since);
  const sheetOf = (g: G, [x, y]: V2, unit: number, { turn = 0, fold = 0 }): void => {
    const [w, h] = [0.33 * unit, 0.27 * unit];
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    // Down to a dart: first the corners, then the wings.
    const [a, b] = [smooth(fold / 0.5), smooth((fold - 0.45) / 0.55)];
    const wide = w * (1 - 0.72 * b);
    const points: V2[] = [
      [mix(-wide, 0, a), -h * (1 + 0.35 * b)],
      [mix(wide, 0, a), -h * (1 + 0.35 * b)],
      [wide, mix(-h, -h * 0.1 + h * b, a)],
      [wide, h],
      [-wide, h],
      [-wide, mix(-h, -h * 0.1 + h * b, a)],
    ];
    shape(g, points);
    g.fillStyle = ink([250, 240, 218]);
    g.fill();
    g.lineJoin = 'round';
    g.lineWidth = Math.max(3, unit * 0.008);
    g.strokeStyle = ink([255, 255, 250]);
    g.stroke();
    if (a < 1) {
      g.save();
      g.globalAlpha *= 1 - a;
      g.fillStyle = ink([54, 32, 26]);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `800 ${String(h * 0.46)}px 'Geist Variable'`;
      g.fillText('Math test', 0, -h * 0.6);
      g.font = `700 ${String(h * 0.33)}px 'Geist Variable'`;
      g.fillText('7 × 8 =', -w * 0.42, h * 0.02);
      g.fillText('9 × 6 =', -w * 0.42, h * 0.56);
      g.strokeStyle = ink([54, 32, 26]);
      g.lineWidth = Math.max(2, h * 0.03);
      for (const row of [0.14, 0.68]) {
        g.beginPath();
        g.moveTo(w * 0.12, h * row);
        g.lineTo(w * 0.78, h * row);
        g.stroke();
      }
      g.restore();
    }
    if (b > 0) {
      g.strokeStyle = ink([196, 160, 120], b);
      g.lineWidth = Math.max(2, unit * 0.007);
      g.beginPath();
      g.moveTo(0, -h * (1 + 0.35 * b));
      g.lineTo(0, h);
      g.stroke();
    }
    g.restore();
  };

  // ---- The week.
  const TILE = 13.2;
  const dayAt = (i: number): V2 => [-66, -12 + i * 15.6];
  const week = (
    frame: Frame,
    { over, come, glint, off = [0, 0] }: {
      over: number;
      come: (i: number) => number;
      glint: (s: number) => number;
      off?: V2;
    },
  ): Thing[] =>
    WEEK.map((name, i) => {
      const [de, ds] = dayAt(i);
      const at: V2 = [de + off[0], ds + off[1]];
      const mine = i === FRIDAY ? over : 0;
      return {
        at,
        draw: () => {
          const born = come(i);
          if (born <= 0) return;
          drawDay(pen_, put(frame, at, 1), {
            name,
            size: TILE * mix(0.6, 1, born) * (1 + 0.16 * Math.sin(Math.PI * clamp(mine))),
            over: mine,
            t: frame.t,
            light: born,
            glint: Math.max(0, glint(at[1])),
            raise: 0.42,
          });
        },
      };
    }); // prettier-ignore

  /** The cards lie so much nearer to us than their row, so her words have their place above them. */
  const CLOSER = -9;
  const WAITS: V2 = [-136, 27];
  const GLAD: V2 = [-99, 70];
  const WOOL = { hat: 'beanie', hatWear: 'yellow', scarf: 'rose' } as const;

  /** Where those who come out of the door stop. */
  const GOALS: readonly [V2, ...V2[]] = [[-68, 21], [-42, 18], [-58, 4]]; // prettier-ignore

  // ---- The phone.
  const page =
    (typed: number, jump: number) =>
    (g: G): void => {
      const tall = 1000 * PHONE;
      const bright = g.createLinearGradient(0, 0, 0, tall);
      bright.addColorStop(0, ink([72, 40, 18]));
      bright.addColorStop(1, ink([30, 17, 12]));
      g.fillStyle = bright;
      g.fillRect(0, 0, 1000, tall);
      const t = clock.shots.length;
      drawSun(g, { x: 700, y: tall + 40, r: 230, t, light: 0.9, low: 0.4 });
      g.textBaseline = 'alphabetic';
      g.textAlign = 'left';
      const out = smooth(jump / 0.14);
      if (out < 1) {
        g.save();
        g.globalAlpha *= 1 - out;
        g.translate(0, -260 * out);
        g.fillStyle = ink([255, 236, 206], 0.1);
        g.fillRect(0, 0, 1000, 280);
        g.fillStyle = ink([255, 240, 216]);
        g.font = "600 76px 'Geist Variable'";
        g.fillText('School website', 86, 196);
        g.font = "800 142px 'Geist Variable'";
        let first = 0;
        NOTICE.forEach((row, k) => {
          const y = 500 + k * 188;
          for (let i = 0; i < row.length; i++) {
            const age = typed - first - i;
            if (age <= 0) break;
            g.fillStyle = ink(blend([255, 255, 240], [255, 204, 104], clamp(age / 3)));
            g.fillText(row[i] ?? '', 80 + g.measureText(row.slice(0, i)).width, y);
          }
          const at = Math.ceil(typed - first);
          if (typed > first && typed - first <= row.length) {
            g.fillStyle = ink([255, 236, 200]);
            g.fillRect(92 + g.measureText(row.slice(0, at)).width, y - 108, 14, 122);
          }
          first += row.length;
        });
        g.restore();
      }
      if (jump <= 0) return;
      // The shout fills it, letter after letter, each with its own leap.
      let n = 0;
      g.font = "800 400px 'Geist Variable'";
      SHOUT.forEach((row, k) => {
        const wide = g.measureText(row).width;
        const size = Math.min(1.16, 880 / wide);
        for (let i = 0; i < row.length; i++, n++) {
          const age = jump - 0.06 - n * 0.075;
          if (age <= 0) continue;
          const come = spring(age / 0.26, 2.2);
          const leap = Math.max(0, Math.sin((age - 0.26) * 9 - n * 0.6)) * (age > 0.26 ? 30 : 0);
          g.save();
          g.translate(
            500 +
              (g.measureText(row.slice(0, i)).width +
                g.measureText(row[i] ?? '').width / 2 -
                wide / 2) *
                size,
            455 + k * 392 - leap,
          );
          g.scale(size * come, size * come);
          g.rotate(0.05 * Math.sin(age * 7 + n));
          g.fillStyle = ink(n % 2 === 0 ? [255, 206, 98] : [255, 132, 84]);
          g.textAlign = 'center';
          g.fillText(row[i] ?? '', 0, 0);
          g.restore();
        }
      });
    };

  const PALS: readonly Omit<Block, 'x' | 'y' | 'size' | 'turn'>[] = [
    { age: 'child', kind: 1, shirt: 'yellow', pants: 'rust', hair: 'long' },
    { ...KID, shades: 1 },
    { age: 'child', kind: 2, shirt: 'rose', pants: 'cream', hair: 'bun' },
    { age: 'child', kind: 3, shirt: 'sage', pants: 'rust', hat: 'cap', hatWear: 'yellow' },
    { age: 'child', kind: 5, shirt: 'cream', pants: 'coral', hair: 'short', shades: 1 },
  ];

  const TAKE = {
    into: said('in sunglasses', 1),
    glasses: said('sunglasses', 1),
    cream: said('and sunscreen', 1),
    cloud: said('One cloud', 2),
    and: said('and there', 2),
    math: said('math test', 2),
    town: said('Bellingham', 4),
    state: said('Washington', 4),
    year: said('2013', 4),
    sunDay: said('sun day', 6),
    said: said('said', 7),
    canceled: said('canceled', 7),
    great: said('great weather', 7),
    wahoo: said('wahoo', 8),
    cant: said('can', 10),
    only: said('only snow', 10),
  };

  return {
    // The gold town, and the parasols that open on it.
    0: {
      sign: null,
      seat: ({ since }) => above(since),
      draw: (frame, { t, since }) => {
        const at = toward(63, 230);
        golden(frame, { at, y: 612 - 9 * since, r: 202, light: 1, low: 0.4 - 0.04 * since }, {}, [
          lounger(frame, t),
          bus(frame, since),
          ...SHADES.flatMap((one, i) => {
            // Here the bus stands.
            if (i === 3) return [];
            const from = i === 0 ? -9 : 0.25 + (i - 1) * 0.42;
            return shade(
              frame,
              one,
              spring((t - from - 0.1) / 0.34, 2.4),
              arrive((t - from) / 0.2),
            );
          }),
        ]);
        const sight = sightAt(above(since));
        post ??= postOf(sightAt(above(1.6)), 412, 1566);
        drawSign(frame.g, sight, post, { town: 'Bellingham', state: 'Washington', light: 1 });
      },
    },

    // A bedroom at night.
    1: {
      // The face stays where it is, and comes a quarter closer.
      stage: ({ since, share }) => ({
        on: [0, -0.57],
        x: 180,
        y: 330 + 40 * share,
        scale: 246 * (1 + 0.27 * share),
        pitch: 28,
        bearing: 1.6 - 1 * since,
        town: 0,
      }),
      draw: (frame, { t, since }) => {
        const { g, room, scale: m, bearing } = frame;
        const thing = (
          x: number,
          y: number,
          up: number,
          [long, wide, high]: readonly [number, number, number],
          wear: RGB,
        ): void => {
          const [gx, gy] = frame.ground([x, y]);
          const size = [long * m, wide * m, high * m] as const;
          drawBox(g, room, { x: gx, y: gy, up: up * m, size, turn: UP + bearing, wear }, m);
        };
        const on = (x: number, y: number, up: number): V2 => {
          const [gx, gy] = frame.ground([x, y]);
          const [px, py] = room.cast(gx, gy, up * m);
          return [px, py];
        };
        const breath = 0.5 - 0.5 * Math.cos((since / 1.92) * Math.PI * 2);
        // Asleep, until the sunglasses drop on the nose by themselves.
        const drop = clamp((t - TAKE.into + 0.32) / 0.3);
        const awake = smooth((t - TAKE.into - 0.02) / 0.1);
        // The bed, and what stands ready beside the pillow.
        thing(0, -1.12, 0, [0.1, 1.3, 0.98], [150, 92, 52]);
        thing(0, 0.02, 0.1, [2.2, 1.2, 0.3], [255, 226, 186]);
        thing(0, -0.72, 0.4, [0.52, 0.9, 0.13], [255, 226, 176]);
        thing(0.52, -0.62, 0.4, [0.11, 0.13, 0.25], [255, 150, 60]);
        thing(0.52, -0.62, 0.65, [0.07, 0.07, 0.07], [255, 244, 224]);
        const flat = lying(room, frame.ground([0, 0.27]), 0.58 * m);
        drawBlock(g, flat, {
          ...KID,
          x: 0,
          y: 0,
          size: 1.22 * m,
          turn: -bearing,
          onBack: true,
          shades: drop <= 0 ? 0 : 0.02 + 0.98 * spring(drop, 1.1),
          blink: 1 - awake,
          mood: awake > 0.5 ? 'flat' : 'oh',
          nod: 0.05 * breath,
          glint: smooth((t - TAKE.glasses + 0.05) / 0.75),
          cream: 0.5 * smooth((t - TAKE.cream) / 0.16) + 0.5 * smooth((t - TAKE.cream - 0.26) / 0.16),
        });
        // The hand comes up from under the blanket, and goes back.
        const lift = smooth((t - TAKE.cream + 0.3) / 0.28) * (1 - smooth((t - TAKE.cream - 0.46) / 0.2));
        if (lift > 0) {
          // One cheek, then the other, each from its own side: the tube goes along with its stripe.
          const over = smooth((t - TAKE.cream - 0.12) / 0.16);
          const [side, stripe] = [
            mix(-1, 1, over),
            0.08 * (smooth((t - TAKE.cream) / 0.16) - over) +
              0.08 * smooth((t - TAKE.cream - 0.26) / 0.16),
          ];
          const [dx, dy] = [-0.86 * side, -0.5];
          const long = Math.hypot(dx, dy);
          const high = 1;
          const tip = [0.16 * side - 0.04 + stripe, -0.5] as const;
          const hand = [
            mix(0.5 * side, tip[0] - dx * 0.17, lift),
            mix(0.05, tip[1] - dy * 0.17, lift),
            high,
          ] as const;
          limb(g, frame, [0.4 * side, 0.1, 0.62], hand, 0.042 * m, CORAL, 1.22 * m);
          const along = (far: number): V2 => [
            hand[0] + (dx / long) * far,
            hand[1] + (dy / long) * far,
          ];
          const spin = Math.atan2(dy, dx) + bearing;
          const part = (
            [x, y]: V2,
            size: readonly [number, number, number],
            wear: RGB,
            up: number,
          ): void => {
            const [gx, gy] = frame.ground([x, y]);
            const [a, b, c] = size;
            const box = [a * m, b * m, c * m] as const;
            drawBox(
              g,
              room,
              { x: gx, y: gy, up: up * m, size: box, turn: spin, wear, bright: true },
              m,
            );
          };
          part(along(0.155), [0.04, 0.045, 0.04], GOLD, high + 0.01);
          part(along(0.08), [0.13, 0.085, 0.05], [255, 252, 240], high);
          const [x, y] = along(0.08);
          const [sx, sy] = on(x, y, high + 0.05);
          const [ex, ey] = on(x + 0.022, y, high + 0.05);
          const r = Math.hypot(ex - sx, ey - sy);
          drawSun(g, { x: sx, y: sy, r, t, plain: true, low: 0.2 });
        }
        // The blanket rises and falls, with small suns on it and the window's light.
        const top = 0.66 + 0.17 * breath;
        thing(0, 0.42, 0.4, [1.42, 1.28, 0.1], [178, 66, 44]);
        thing(0, 0.44, 0.5, [1.24, 0.96, top - 0.5], [214, 84, 52]);
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = 'rgb(226 226 246 / 0.1)';
        for (const [x, y] of [[-0.3, 0.02], [0.06, 0.02], [-0.3, 0.42], [0.06, 0.42]] as const) {
          const lean = (v: number): number => 0.3 * (v - 0.4);
          shape(g, [
            on(x + lean(y), y, top),
            on(x + 0.32 + lean(y), y, top),
            on(x + 0.32 + lean(y + 0.36), y + 0.36, top),
            on(x + lean(y + 0.36), y + 0.36, top),
          ]);
          g.fill();
        }
        g.restore();
        for (let i = 0; i < 8; i++) {
          const [x, y] = [(i % 3) * 0.32 - (i % 6 < 3 ? 0.32 : 0.16), 0.06 + Math.floor(i / 3) * 0.33];
          if (x > 0.4) continue;
          g.save();
          onFace(g, on(x, y, top), on(x + 0.01, y, top), on(x, y + 0.01, top));
          drawSun(g, { x: 0, y: 0, r: 5.4, t: t * 1.5 + i, plain: true, light: 0.8, low: 0.2 });
          g.restore();
        }
        thing(0, -0.33, 0.49, [0.2, 1.27, top - 0.45], [255, 206, 120]);
      },
    }, // prettier-ignore

    // One cloud.
    2: {
      sign: null,
      seat: ({ since }) => before(since),
      draw: (frame, { t, since }) => {
        const gray = smooth((t - TAKE.cloud - 0.55) / 0.5);
        const at = toward(70, 190);
        const things: Thing[] = SHADES.map((one, i) =>
          shade(frame, one, 1 - smooth((t - TAKE.cloud - 0.95 - i * 0.13) / 0.3)),
        );
        const fall = clamp((t - TAKE.and + 0.2) / 0.74);
        let out: V2 = [600, 600];
        const holds = pose(t, TAKE.and + 0.3, 0.25);
        const cheer = 1 - smooth((t - TAKE.cloud - 0.6) / 0.3);
        things.push({
          at: KID_AT,
          draw: () => {
            const who = block(pen_, frame, KID_AT, 46, {
              ...KID,
              turn: UP + 0.12,
              cheer: cheer * (0.9 + 0.1 * Math.sin(t * 8)),
              carry: holds,
              nod: 0.22 * pose(t, TAKE.math, 0.2, 0.5) - 0.2 * pose(t, TAKE.cloud + 0.5, 0.2, 0.4),
              mood: cheer > 0.5 ? 'smile' : 'flat',
              hop: 0.03 * cheer * Math.abs(Math.sin(t * 6)),
              blink: blinks(3, t),
            });
            if (fall <= 0) return;
            const { mid, unit } = handsOf(frame.room, { ...who, carry: 1, cheer: 0, hop: 0 });
            // It falls out of the cloud, glides past her words on their left, and grows on its way to us.
            const down = fall ** 1.25;
            const sway = Math.sin(Math.PI * fall);
            const past = mix(out[0], 100, smooth(fall / 0.4));
            sheetOf(
              pen_,
              [mix(past, mid[0], smooth((fall - 0.62) / 0.38)), mix(out[1], mid[1] - 40, down)],
              unit * mix(0.12, 1, smooth((fall - 0.12) / 0.88)),
              { turn: 0.35 * Math.sin(fall * 7 + 1) * sway },
            );
          },
        });
        golden(
          frame,
          { at, y: 570, r: 176, light: 1 - 0.999 * gray, low: 0.25 },
          { gray, own: 0.8 },
          things,
          ({ x, y, r }) => {
            const go = glide((t - TAKE.cloud + 0.3) / 1.1);
            out = [x + mix(-760, 0, go), y + 60];
            // What is left of it: a pale disc, like a lamp that is off.
            frame.g.fillStyle = ink([112, 122, 136], 0.75 * gray);
            frame.g.beginPath();
            frame.g.arc(x, y, r, 0, 7);
            frame.g.fill();
            cloud(frame.g, x + mix(-760, 0, go), y + 34, r * 0.66, gray, since);
          },
        );
      },
    },

    // The real place, with a sun over it.
    3: {
      seat: ({ since }) => {
        const share = clamp((since - 0.3) / 1.35);
        const way = share < 1 ? 1 - (1 - share) ** 2.6 : 1;
        const go = smooth(share / 0.25) * way;
        const held = Math.max(0, since - 1.3);
        return {
          on: hub,
          x: mix(23, 180, smooth(go * 1.3)),
          y: mix(357, 404, go),
          zoom: mix(2.06 + 0.1 * since, 16.75, go) + 0.04 * held,
          pitch: 58 * smooth((go - 0.45) / 0.55),
          bearing: mix(0, 48, smooth((go - 0.3) / 0.7)) + 2.4 * held,
        };
      },
      school: ({ since }) => smooth((since - 1.5) / 0.5),
      rows: 1,
      // One word, one thing that happens: the town lights its windows, the child comes out of the
      // school, the day is hung under the sign.
      windows: ({ t }, [x, y]) => {
        const far = Math.hypot(x - heart[0], y - heart[1]) / meter;
        const dice = (Math.abs(Math.sin(x * 9e6 + y * 7e6)) * 1000) % 1;
        return smooth((t - TAKE.town + 0.12 - far * 0.0028 - dice * 0.3) / 0.12);
      },
      plate: ({ t }) => ({ text: 'May 3, 2013', down: spring((t - TAKE.year + 0.04) / 0.3, 2.2) }),
      draw: (frame, { t, since }) => {
        const { cast } = lay(frame, heart, meter);
        const open = smooth((t - TAKE.state + 0.3) / 0.2);
        if (open > 0) {
          layer.clear();
          const [d0, d1] = DOOR.sill;
          const corner = ([e, s]: V2, up: number): V2 => {
            const [px, py] = cast(e, s, up);
            return [px, py];
          };
          shape(pen_, [corner(d0, 0), corner(d1, 0), corner(d1, 7.6), corner(d0, 7.6)]);
          pen_.fillStyle = ink([255, 232, 178], open);
          pen_.fill();
          const [from, to]: [V2, V2] = [
            [-20, 8.5],
            [-46, 24],
          ];
          const u = clamp((t - TAKE.state + 0.12) / 1.1);
          const stand = smooth((u - 0.92) / 0.08);
          const way = Math.atan2(to[1] - from[1], to[0] - from[0]) - frame.bearing;
          const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
          const up = pose(t, TAKE.year + 0.12, 0.18);
          block(pen_, frame, [mix(from[0], to[0], u), mix(from[1], to[1], u)], 27, {
            ...KID,
            turn: mix(way < 0 ? way + Math.PI * 2 : way, UP, stand),
            walk: 1 - stand,
            step: ((u * far) / 27) * ((2 * Math.PI) / strideOf({ age: 'child' })),
            cheer: up,
            hop: 0.12 * up * Math.abs(Math.sin((t - TAKE.year) * 6.5)),
            mood: up > 0.3 ? 'smile' : 'flat',
            light: smooth((t - TAKE.state + 0.14) / 0.12),
          });
          layer.shine(frame.g, 0.8);
        }
        const [x, y] = cast(6, 0);
        const land = smooth((since - 1.35) / 0.6);
        const light = 1 - smooth((since - 1.75) / 0.35);
        const one = {
          x,
          y: y - 60 * land,
          r: mix(30, 92, smooth((since - 0.4) / 0.9)) * (1 - 0.7 * land),
          t: t * 2,
          light,
          low: 0.2,
          plain: true,
        };
        if (light <= 0) return;
        sunAir(frame.g, one, 5);
        layer.clear();
        drawSun(pen_, one);
        layer.shine(frame.g);
      },
    },

    // A winter with no snow.
    5: {
      sign: null,
      captions: 0.495,
      seat: ({ since }) => seatAt([-30, 19], 178, 318, 17.45 + 0.02 * since, 60, 85 + 1.2 * since),
      draw: (frame, { t, since }) => {
        const go = clamp((since - 0.05) / 2.95);
        const along = mix(-26, 72, go);
        const things = week(frame, {
          over: 0,
          come: () => 1,
          off: [CLOSER, 0],
          glint: (s) => 0.9 * Math.exp(-(((along - s) / 9) ** 2)),
        });
        // Somebody who had hoped for more of them.
        things.push({
          at: WAITS,
          draw: () => {
            const sad = smooth((since - 2.3) / 0.35);
            block(pen_, frame, WAITS, 30, {
              ...KID,
              ...WOOL,
              turn: UP,
              look: 0.55 * (1 - 2 * go) * (1 - sad),
              nod: mix(-0.24, 0.2, sad),
              carry: 0.55 * (1 - sad),
              shrug: 0,
              blink: blinks(2, t),
            });
          },
        });
        golden(
          frame,
          { at: [100, 0], y: 0, r: 1, light: 0, low: 0 },
          { gray: 1, own: 0.8 },
          things,
        );
        const { cast } = lay(frame, heart, meter);
        const high = 17 + 3.4 * Math.cos(((along + 12) / 15.6) * Math.PI * 2);
        const [x, y] = cast(CLOSER - 70, along, high);
        const [ax] = cast(CLOSER - 70, along + 1, high);
        layer.clear();
        drawFlake(pen_, {
          x,
          y,
          r: Math.abs(ax - x) * 6.4,
          tip: 0.25 + 0.55 * Math.sin(t * 2.1),
          side: 0.5 * Math.sin(t * 1.6 + 1),
          turn: t * 0.8,
        });
        layer.shine(frame.g);
      },
    },

    // Friday turns over.
    6: {
      sign: null,
      captions: 0.495,
      seat: ({ since }) => seatAt([-66, 46], 165, 412, 18.1 + 0.03 * since, 63, 63 + 1.5 * since),
      draw: (frame, { t, since }) => {
        const day = glide((since + 0.12) / 1.0);
        golden(
          frame,
          {
            at: toward(76, 60),
            y: mix(900, 575, day) - 12 * since,
            r: 190,
            light: smooth((since + 0.25) / 0.45),
            low: mix(0.8, 0.15, day),
          },
          {
            long: mix(6.5, 3, day),
            front: 20 + 440 * smooth((since - 0.05) / 0.95) ** 1.3,
            hot: 1 - smooth((since - 0.8) / 0.5),
            gray: 1 - smooth(since / 0.9),
            own: 0.8,
          },
          [
            ...week(frame, {
              over: glide((t - TAKE.sunDay + 0.25) / 0.55),
              come: () => 1,
              off: [CLOSER - 2, -8],
              glint: () => 0,
            }),
            {
              at: GLAD,
              draw: () => {
                const up = pose(t, TAKE.sunDay + 0.1, 0.16);
                block(pen_, frame, GLAD, 23, {
                  ...KID,
                  ...WOOL,
                  turn: UP,
                  look: -0.5 * (1 - up),
                  cheer: up,
                  hop: 0.16 * up * Math.abs(Math.sin((t - TAKE.sunDay) * 6.5)),
                  mood: up > 0.3 ? 'smile' : since > 0.25 ? 'oh' : 'flat',
                });
              },
            },
          ],
        );
      },
    },

    // The notice.
    7: {
      sign: null,
      captions: 0.235,
      seat: ({ since }) => seatAt([-8, 10], 262, 455, 17.2 + 0.015 * since, 60, 76 + 1.2 * since),
      draw: (frame, { t, since }) => {
        const letters = NOTICE.join('').length;
        const typed =
          letters * clamp((t - TAKE.said) / Math.max(0.8, TAKE.great + 0.5 - TAKE.said));
        const door: V2 = [DOOR.sill[0][0], (DOOR.sill[0][1] + DOOR.sill[1][1]) / 2];
        const things = SHADES.slice(0, 2).map((one, i) =>
          shade(frame, one, spring((since - 0.75 - i * 0.7) / 0.34, 2.2), arrive((since - 0.65 - i * 0.7) / 0.2)),
        );
        PALS.slice(0, 3).forEach((pal, i) => {
          const goal = GOALS[i] ?? GOALS[0];
          const from = 0.15 + i * 0.6;
          const long = 1.75;
          const u = clamp((since - from) / long);
          if (since < from) return;
          const at: V2 = [mix(door[0] + 3, goal[0], u), mix(door[1], goal[1], u ** 1.4)];
          const far = Math.hypot(goal[0] - door[0], goal[1] - door[1]);
          const stand = smooth((u - 0.94) / 0.06);
          const way = Math.atan2(goal[1] - door[1], goal[0] - door[0]) - frame.bearing;
          things.push({
            at,
            draw: () => {
              block(pen_, frame, at, 28, {
                ...pal,
                turn: mix(way < 0 ? way + Math.PI * 2 : way, UP + 0.2, stand),
                walk: 1 - stand,
                step: ((u * far) / 28) * ((2 * Math.PI) / strideOf({ age: 'child' })),
                mood: 'smile',
                blink: blinks(i, t),
                light: smooth((since - from) / 0.12),
              });
            },
          });
        });
        const phone: V2 = [-66, -20];
        things.push({
          at: phone,
          draw: () => {
            drawPhone(pen_, put(frame, phone, 1, UP - 0.1), {
              wide: 46,
              tall: PHONE,
              lean: 0.4,
              on: 1,
              page: page(typed, 0),
            });
          },
        });
        golden(
          frame,
          { at: toward(88, 150), y: 745, r: 132, light: 1, low: 0.1 },
          { long: 2.6, door: 1 },
          things,
        );
      },
    }, // prettier-ignore

    // The shout.
    8: {
      sign: null,
      captions: 0.235,
      seat: ({ since }) => seatAt([-46, 12], 180, 505, 17.3 + 0.03 * since, 60, 88 + 2 * since),
      draw: (frame, { t }) => {
        const things: Thing[] = [];
        const phone: V2 = [-37, 12];
        things.push({
          at: phone,
          draw: () => {
            drawPhone(pen_, put(frame, phone, 1, UP), {
              wide: 56 * (1 + 0.03 * pose(t, TAKE.wahoo, 0.08, 0.05)),
              tall: PHONE,
              lean: 0.4,
              page: page(99, t - TAKE.wahoo + 0.05),
            });
          },
        });
        PALS.forEach((pal, i) => {
          const at: V2 = [-62 - (i % 2) * 7, 5 + (i - 2) * 15.3];
          const go = t - TAKE.wahoo - 0.02 - i * 0.13;
          const up = pose(go, 0, 0.16);
          things.push({
            at,
            draw: () => {
              const who = block(pen_, frame, at, 26, {
                ...pal,
                turn: UP + (2 - i) * 0.12,
                cheer: up,
                hop: go > 0 ? 0.2 * Math.abs(Math.sin(go * 6.2)) : 0,
                mood: up > 0.3 ? 'smile' : 'flat',
                blink: blinks(i, t),
              });
              if (i === 4 && go > 0) {
                const { right } = handsOf(frame.room, who);
                const fly = arrive(go / 0.9);
                kite(pen_, [mix(right[0], 930, fly), mix(right[1], 800, fly)], 66 * fly, right, t);
              }
            },
          }); // prettier-ignore
        });
        golden(
          frame,
          { at: toward(100, 190), y: 720, r: 200, light: 1, low: 0.1 },
          { long: 2.6 },
          things,
        );
      },
    },

    // The same sheet, before the same child.
    9: {
      sign: null,
      seat: ({ since }) => before(since),
      draw: (frame, { since }) => {
        const at = toward(70, 190);
        const fold = clamp((since - 0.2) / 0.62);
        const away = clamp((since - 0.96) / 0.88);
        let sun: V2 = [W / 2, 500];
        let hands: { readonly at: V2; readonly unit: number } = { at: [0, 0], unit: 0 };
        const things: Thing[] = SHADES.map((one) => shade(frame, one, 1));
        things.push({
          at: KID_AT,
          draw: () => {
            const throwing = pose(since, 0.84, 0.14, 0.25);
            const who = block(pen_, frame, KID_AT, 46, {
              ...KID,
              turn: UP + 0.12,
              shades: 1,
              glint: smooth((since - 0.05) / 0.5),
              carry: 1 - smooth((since - 0.8) / 0.15),
              point: throwing,
              aim: 1.2,
              mood: since > 1.05 ? 'smile' : 'flat',
              nod: -0.25 * pose(since, 1, 0.25),
            });
            const { mid, unit } = handsOf(frame.room, { ...who, carry: 1, point: 0 });
            hands = { at: [mid[0], mid[1] - 40], unit };
            if (away <= 0) sheetOf(pen_, hands.at, unit, { fold });
          },
        });
        golden(frame, { at, y: 570, r: 176, light: 1, low: 0.25 }, {}, things, (one) => {
          sun = [one.x, one.y];
        });
        if (away <= 0) return;
        // The dart flies a bow, and is gone in the light.
        const [a, b, c] = [hands.at, [hands.at[0] + 330, 900], sun] as const;
        const way = (u: number): V2 => {
          const v = 1 - u;
          return [0, 1].map(
            (k) => v * v * (a[k] ?? 0) + 2 * v * u * (b[k] ?? 0) + u * u * (c[k] ?? 0),
          ) as unknown as V2;
        };
        const u = mix(away, smooth(away), 0.4);
        const [p, q] = [way(u), way(Math.min(1, u + 0.02))];
        layer.clear();
        for (let k = 1; k < 16; k++) {
          const back = u - k * 0.035;
          if (back < 0.03) break;
          const [x, y] = way(back);
          pen_.fillStyle = ink([255, 246, 222], 0.75 * (1 - k / 16));
          pen_.beginPath();
          pen_.arc(x, y, mix(7, 3, back), 0, 7);
          pen_.fill();
        }
        pen_.globalAlpha = 1 - smooth((u - 0.9) / 0.1);
        sheetOf(pen_, p, hands.unit * mix(0.95, 0.32, u), {
          fold: 1,
          turn: Math.atan2(q[1] - p[1], q[0] - p[0]) + UP,
        });
        pen_.globalAlpha = 1;
        layer.shine(frame.g, 0.8);
      },
    },

    // It goes down behind the edge of the country.
    10: {
      // The name stands there large: she says it, and it is not written twice.
      written: ({ t }) => t >= TAKE.cant - 1e-6,
      draw: (frame, { t, shot, left }) => {
        const { g, room, ground } = frame;
        const north = (lon: number): V2 => {
          const [x, y] = ground([
            (lon + 180) / 360,
            (1 - Math.asinh(Math.tan(49 * DEG)) / Math.PI) / 2,
          ]);
          const [px, py] = room.cast(x, y, 0);
          return [px, py];
        };
        const [, ly] = north(-122.75);
        // Left of the line that says how many schools are closed, so both can be read.
        const cx = north(-118.4)[0] - 74;
        const down = clamp((t - shot.from) / Math.max(1, TAKE.only + 0.15 - shot.from)) ** 1.25;
        // In the last moment it is up again, on its way to its place over the town: the video starts over.
        const again = clamp((0.52 - left) / 0.49);
        const rise = again ** 1.5 * (1.5 - 0.5 * again);
        const r = mix(104, 202, rise);
        const low = ly - 14 + (104 * 1.3 + 14) * Math.max(down, again > 0 ? 1 : 0);
        const much = Math.max(1 - smooth((down - 0.94) / 0.06), smooth(again / 0.12));
        if (much <= 0) return;
        const one = {
          x: mix(cx, 766, rise),
          y: mix(low, 610, rise ** 0.7),
          r,
          t,
          light: much,
          low: mix(0.3 + 0.5 * down, 0.4, rise),
        };
        // Then its light lies on the land too.
        if (again > 0) sunAir(g, { ...one, light: 0.9 * rise }, 5.6);
        g.save();
        g.beginPath();
        g.rect(0, 0, W, ly);
        g.clip();
        sunAir(g, { ...one, light: much * 0.8 * (1 - rise) }, 4);
        layer.clear();
        drawSun(pen_, one);
        layer.shine(g, 0.8);
        g.restore();
      },
    },
  };
};

/** A room whose ground lies `up` pixels higher. */
function raised(room: Room, up: number): Room {
  const { eye } = room;
  return { cast: (x, y, h) => room.cast(x, y, h + up), eye: [eye[0], eye[1], eye[2] - up] };
}

/**
 * A room for somebody on the back: who stands in it, facing right, lies in `room` with the feet at
 * (`x`, `y`), `up` pixels off the ground, the head away from us and the face to the ceiling.
 */
function lying(room: Room, [x, y]: readonly [number, number], up: number): Room {
  const { eye } = room;
  return {
    cast: (f, l, h) => room.cast(x - l, y - h, up + f),
    eye: [eye[2] - up, x - eye[0], y - eye[1]],
  };
}

/** An arm from one place to another (meters: right, towards us, up), with a hand at its end. */
function limb(
  g: G,
  { room, ground, scale }: Frame,
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  half: number,
  wear: RGB,
  like: number,
): void {
  const [ax, ay] = ground([from[0], from[1]]);
  const [bx, by] = ground([to[0], to[1]]);
  const [a, b] = [
    [ax, ay, from[2] * scale],
    [bx, by, to[2] * scale],
  ] as const;
  const way = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const long = Math.hypot(...way) || 1;
  const u = way.map((one) => one / long) as unknown as readonly [number, number, number];
  // Two ways across it: one level, one square to both.
  const flat = Math.hypot(u[0], u[1]) || 1;
  const s = [-u[1] / flat, u[0] / flat, 0] as const;
  const n = [
    s[1] * u[2] - s[2] * u[1],
    s[2] * u[0] - s[0] * u[2],
    s[0] * u[1] - s[1] * u[0],
  ] as const;
  const inside: Room = {
    cast: (x, y, h) =>
      room.cast(
        a[0] + s[0] * x - n[0] * y + u[0] * h,
        a[1] + s[1] * x - n[1] * y + u[1] * h,
        a[2] + s[2] * x - n[2] * y + u[2] * h,
      ),
    eye: room.eye,
  };
  const size = half * 2;
  const box = (up: number, high: number, wide: number, color: RGB, bright = false): void => {
    const all = { x: 0, y: 0, up, size: [wide, wide, high] as const, turn: 0, wear: color, bright };
    drawBox(g, inside, all, like);
  };
  box(0, long * 0.8, size, wear);
  box(long * 0.76, long * 0.24, size * 1.05, SKIN, true);
}

/** The child's own (block.ts has it as the first of its skins). */
const SKIN: RGB = [255, 196, 144];

/** One small cloud, `dark` from 0 white to 1 gray. */
function cloud(g: G, x: number, y: number, r: number, dark: number, t: number): void {
  const puffs = [
    [-0.95, 0.22, 0.5],
    [-0.4, -0.18, 0.66],
    [0.35, -0.3, 0.74],
    [0.98, 0.16, 0.54],
    [0.1, 0.26, 0.66],
  ] as const;
  const tone = blend([255, 238, 214], [176, 186, 198], dark);
  g.save();
  g.translate(x, y + 5 * Math.sin(t * 2));
  const outline = (grow: number): void => {
    g.beginPath();
    for (const [px, py, pr] of puffs) {
      g.moveTo(px * r + pr * r + grow, py * r);
      g.arc(px * r, py * r, pr * r + grow, 0, 7);
    }
  };
  outline(Math.max(4, r * 0.035));
  g.fillStyle = ink(tone);
  g.fill();
  outline(0);
  const fill = g.createLinearGradient(0, -r, 0, r);
  fill.addColorStop(0, ink(blend(tone, [70, 74, 84], 0.35)));
  fill.addColorStop(1, ink(blend(tone, [40, 44, 54], 0.72)));
  g.fillStyle = fill;
  g.fill();
  g.restore();
}
