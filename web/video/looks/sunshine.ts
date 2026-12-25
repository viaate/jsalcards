/**
 * The school that closed because the weather was too nice, told in light on its own streets: the
 * sun comes up at the end of East Sunset Drive, as it does there on a morning in early May, and
 * floods the small school with gold. Then the winter before it, when one snowflake falls and
 * melts; the day that turns over and is a sun; the school's own words on a phone; everybody out
 * of the door; and the sun that goes down behind the edge of the country.
 */
import { CORAL, CREAM, GOLD, ROSE, deckChair, kite, parasol } from './beach.ts';
import { drawDay } from './days.ts';
import { drawFlake } from './flake.ts';
import { clamp, smooth } from './look.ts';
import { drawPerson, handOf } from './child.ts';
import type { Person } from './child.ts';
import { TALL, drawPhone } from './phone.ts';
import type { Frame, Play, Point, Seat, Set as Stand } from './play.ts';
import {
  arrive,
  between,
  blend,
  chance,
  glide,
  ink,
  inked,
  mix,
  onFace,
  spot,
  shape,
  spring,
} from './stand.ts';
import type { G, RGB, Spot, V2 } from './stand.ts';
import { drawSun, sunAir } from './sun.ts';
import { DOOR, STREET, lay, town } from './town.ts';
import type { Light } from './town.ts';

const W = 1080;
const H = 1920;
const DEG = Math.PI / 180;
/** Where the sun comes up in Bellingham on May 3: degrees from north. The street points at 60. */
const DAWN = 66;
/** The words on the school's website that morning, as the news of the day gives them. */
export const NOTICE = ['SCHOOL', 'CANCELLED', 'DUE TO', 'GREAT', 'WEATHER!'] as const;
export const SHOUT = ['WA', 'HOO', 'O!'] as const;
export const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const;
/** The day it was: May 3, 2013 was a Friday. */
const FRIDAY = 4;

/** Meters east and south of the school's point. */
type Meters = V2;

export function sunshine(set: Stand): Play {
  const { heart, meter, said } = set;
  const place = ([e, s]: Meters): Point => [heart[0] + e * meter, heart[1] + s * meter];
  /** So many meters right and down in a picture taken at `bearing`. */
  const aside = ([e, s]: Meters, bearing: number, right: number, down: number): Meters => {
    const [c, n] = [Math.cos(bearing * DEG), Math.sin(bearing * DEG)];
    return [e + right * c - down * n, s + right * n + down * c];
  };

  const because = said('because');
  const tooNice = said('too nice');
  const back = said('Bellingham');
  const winter = said('The school');
  const none = said('no snow');
  const soIt = said('So it');
  const website = said('The website');
  const canceled = said('School canceled');
  const great = said('great weather');
  const wahoo = said('Wahooo');
  const leave = said('Snowlight');
  const sunDays = said('sun days');

  const map = town(heart, meter);
  const layer = inked(W, H);
  const pen_ = layer.g;

  // ---- Where the camera is.
  const SCHOOL: Meters = [6, 0];
  interface Key extends Seat {
    readonly at: number;
    readonly long: number;
    readonly in: number;
    readonly turn: number;
  }
  const first: Seat = { on: place(SCHOOL), x: 184, y: 490, zoom: 16.58, pitch: 63.5, bearing: 50 };
  const keys: Key[] = [
    { at: -0.2, long: 3.2, on: place(SCHOOL), x: 182, y: 490, zoom: 16.62, pitch: 63.5, bearing: 56, in: 0.012, turn: 2 },
    { at: back + 0.2, long: 0.6, on: place([-30, 14]), x: 180, y: 380, zoom: 17.0, pitch: 58, bearing: 66, in: 0.04, turn: 2 },
    { at: winter - 0.5, long: 1.5, on: place([-46, 21]), x: 172, y: 418, zoom: 17.62, pitch: 62, bearing: 80, in: 0.025, turn: 1.8 },
    { at: soIt - 0.1, long: 1.5, on: place([-10, 14]), x: 184, y: 430, zoom: 17.08, pitch: 63, bearing: 77, in: 0.02, turn: 1 },
    { at: website - 0.25, long: 1.2, on: place(SCHOOL), x: 258, y: 398, zoom: 16.98, pitch: 63, bearing: 71, in: 0.02, turn: 1 },
    { at: wahoo - 0.35, long: 0.9, on: place(SCHOOL), x: 256, y: 398, zoom: 17.0, pitch: 62, bearing: 73.5, in: -0.05, turn: 1.5 },
  ]; // prettier-ignore
  const seat = (t: number): Seat =>
    keys.reduce<Seat>((was, key) => {
      const share = glide((t - key.at) / key.long);
      if (share <= 0) return was;
      const held = Math.max(0, t - key.at);
      return {
        on: [mix(was.on[0], key.on[0], share), mix(was.on[1], key.on[1], share)],
        x: mix(was.x, key.x, share),
        y: mix(was.y, key.y, share),
        zoom: mix(was.zoom, key.zoom + key.in * held, share),
        pitch: mix(was.pitch, key.pitch, share),
        bearing: mix(was.bearing, key.bearing + key.turn * held, share),
      };
    }, first);

  // ---- The sun: where over the ground, how high, how large, all in meters.
  const riseAt = soIt + 0.42;
  const sunAt = (t: number) => {
    const early = t < back + 1.5;
    const day = glide((t - riseAt) / 1.5);
    const bearing = early ? DAWN + 0.5 * t : mix(DAWN + 4, 81, glide((t - riseAt) / 3.4));
    const far = early ? 118 : mix(118, 128, day);
    const swell = early ? 0.09 * Math.exp(-(((t - tooNice - 0.42) / 0.3) ** 2)) : 0;
    return {
      at: [
        SCHOOL[0] + far * Math.sin(bearing * DEG),
        SCHOOL[1] - far * Math.cos(bearing * DEG),
      ] as Meters,
      up: early ? 15 + 0.8 * t : mix(-40, 11, day) + 1.1 * Math.max(0, t - riseAt - 1.5),
      r: (early ? 36 : 24.5) * (1 + swell),
      long: early ? 5.4 - 0.25 * t : mix(6.5, 2.3, glide((t - riseAt - 0.25) / 2)),
      much: early ? 1 - smooth((t - back - 0.95) / 0.5) : smooth((t - riseAt - 0.1) / 0.8),
      low: early ? 0.42 : mix(0.8, 0.05, day),
    };
  };
  const lightAt = (t: number, zoom: number): Light => {
    const { at, long, much } = sunAt(t);
    const early = t < back + 1.5;
    return {
      sun: much,
      at,
      long,
      front: early
        ? mix(118, 460, glide((t - tooNice - 0.05) / 0.95))
        : 10 + 440 * smooth((t - riseAt - 0.35) / 1.7) ** 1.3,
      hot: early
        ? smooth((t - tooNice) / 0.2) * (1 - smooth((t - tooNice - 0.8) / 0.5))
        : 1 - smooth((t - riseAt - 1.6) / 0.6),
      gray: early ? 0 : 1 - smooth((t - riseAt - 0.2) / 1.2),
      closed: early ? 0.85 : 0.9 * smooth((t - canceled - 0.2) / 0.7),
      door: smooth((t - great + 0.25) / 0.3),
      there: smooth((zoom - 14.1) / 0.9),
    };
  };

  // ---- What stands about.
  const R = 8;
  interface Shade {
    readonly at: Meters;
    readonly up: number;
    readonly size: number;
    readonly color: RGB;
    readonly opens: number;
    readonly lean: number;
  }
  const pop = (i: number): number => because + 0.02 + i * 0.29;
  const SHADES: readonly Shade[] = [
    { at: [-3, 9], up: 11, size: 10.4, color: CORAL, opens: -9, lean: 0.14 },
    { at: [14, -6], up: 11, size: R * 0.9, color: GOLD, opens: pop(0), lean: -0.1 },
    { at: [-42, -8], up: 0, size: R * 0.92, color: ROSE, opens: pop(2), lean: -0.16 },
    { at: [-46, 34], up: 0, size: R, color: GOLD, opens: pop(1), lean: 0.12 },
    { at: [-8, 52], up: 12, size: R * 0.9, color: CORAL, opens: pop(3), lean: 0.1 },
    { at: [-78, 8], up: 0, size: R * 0.86, color: CORAL, opens: pop(4), lean: -0.1 },
  ];

  /** The row of days, along the drive before the school. */
  const TILE = 13.2;
  const dayAt = (i: number): Meters => [-46, -12 + i * 15.6];
  const flipAt = said('a sun day') - 0.12;

  // ---- The people: out of the door, one by one.
  interface Child {
    readonly from: number;
    readonly path: readonly [Meters, Meters, Meters];
    readonly long: number;
    readonly size: number;
    readonly shirt: RGB;
    readonly hair: Person['hair'];
    readonly kind: number;
    readonly then: 'jump' | 'kite' | 'lie';
  }
  const SHIRTS = [CORAL, GOLD, ROSE, CREAM] as const;
  const HAIR = ['tail', 'cap', 'short', 'long'] as const;
  /** Where each comes to rest: by hand, so none hides another. */
  const GOALS: readonly Meters[] = [
    [-30, -3], [-54, 29], [-56, -2], [-43, 16], [-43, -10], [-30, 33],
    [-56, 9], [-30, 22], [-43, 28], [-30, 9],
  ]; // prettier-ignore
  const start = great - 0.34;
  const door: Meters = [DOOR.sill[0][0], (DOOR.sill[0][1] + DOOR.sill[1][1]) / 2];
  const children: readonly Child[] = GOALS.map((goal, i) => {
    const far = Math.hypot(goal[0] - door[0], goal[1] - door[1]);
    return {
      from: start + i * 0.095,
      path: [[door[0] + 5, door[1]], [door[0] - 12, door[1] + between(i, 3, -3, 4)], goal],
      long: 0.34 + far / 92,
      size: 18 * between(i, 4, 0.88, 1.08),
      shirt: SHIRTS[(i * 3 + 1) % 4] ?? CORAL,
      hair: HAIR[(i * 5 + 2) % 4] ?? 'short',
      kind: (i * 7 + (i >> 1)) % 4,
      then: i === 0 ? 'kite' : i === 1 ? 'lie' : 'jump',
    };
  });
  const childAt = (child: Child, i: number, t: number, bearing: number) => {
    const u = clamp((t - child.from) / child.long);
    if (t <= child.from) return null;
    const v = 1 - u;
    const [a, b, c] = child.path;
    const bend = (k: 0 | 1): number => v * v * a[k] + 2 * v * u * b[k] + u * u * c[k];
    const slope = (k: 0 | 1): number => 2 * v * (b[k] - a[k]) + 2 * u * (c[k] - b[k]);
    const way = Math.atan2(slope(1), slope(0)) - bearing;
    const rest = smooth((t - child.from - child.long + 0.06) / 0.2);
    /** They turn to us when they stand, a little to one side. */
    const calm = Math.PI / 2 + (chance(i, 8) - 0.5) * 1.5;
    const turn = way + (calm - way - Math.PI * 2 * Math.round((calm - way) / (Math.PI * 2))) * rest;
    // They jump at her word, one after another, and again.
    const beat = t - Math.max(wahoo + 0.05 + 0.055 * ((i * 7) % 12), child.from + child.long);
    const round = 0.52 + 0.06 * chance(i, 9);
    const phase = beat > 0 && child.then !== 'lie' ? (beat % round) / round : 0;
    const jump = beat > 0 && child.then === 'jump' ? Math.sin(Math.PI * phase) : 0;
    const lie = child.then === 'lie' ? rest : 0;
    return {
      at: [bend(0), bend(1)] as Meters,
      pose: {
        size: child.size,
        turn: child.then === 'lie' ? mix(turn, Math.PI * 0.98, rest) : turn,
        run: 1 - rest,
        step: (t - child.from) * 15 + i,
        hop: 0.42 * Math.max(0, jump) + 0.05 * (1 - rest) * Math.abs(Math.sin((t - child.from) * 15 + i)),
        tuck: Math.max(0, jump) ** 2 * (0.55 + 0.45 * chance(i, 10)),
        cheer: child.then === 'jump' ? smooth(beat / 0.12) : 0,
        hold: child.then === 'kite' ? smooth((t - child.from - 0.2) / 0.3) : 0,
        lie,
        shirt: child.shirt,
        hair: child.hair,
        kind: child.kind,
      } satisfies Omit<Person, 'x' | 'y'>,
    }; // prettier-ignore
  };

  // ---- Drawing.
  const put = (frame: Frame, at: Meters, scale: number, turn: number, up = 0): Spot => {
    const [x, y] = frame.ground(place(at));
    return spot(frame.room, x, y, frame.scale * scale, turn, up / scale);
  };

  /** Nothing stands behind the words. */
  const underWords = (g: G, high: number, low: number, much = 1): void => {
    const fade = g.createLinearGradient(0, 0, 0, low * 3);
    fade.addColorStop(0, ink([0, 0, 0], 0.96 * much));
    fade.addColorStop(high / low, ink([0, 0, 0], 0.9 * much));
    fade.addColorStop(mix(high / low, 1, 0.55), ink([0, 0, 0], 0.4 * much));
    fade.addColorStop(1, 'rgb(0 0 0 / 0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, W, low * 3);
  };

  /** The street's name, lying on the street. */
  const streetName = (frame: Frame, much: number, color: RGB): void => {
    if (much <= 0) return;
    const { g } = frame;
    const { cast } = lay(frame, heart, meter);
    const [fe, fs] = STREET.from;
    const [te, ts] = STREET.to;
    const long = Math.hypot(te - fe, ts - fs);
    const [de, ds] = [(te - fe) / long, (ts - fs) / long];
    g.save();
    g.font = "600 100px 'Geist Variable'";
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = ink(color, much);
    const high = 0.085;
    const wide = 0.118;
    Array.from(STREET.name).forEach((letter, i) => {
      const s = 7 + g.measureText(STREET.name.slice(0, i)).width * wide * 1.03;
      const [e, n] = [fe + de * s, fs + ds * s];
      const [o, r, d] = [
        cast(e, n),
        cast(e + de * wide * 10, n + ds * wide * 10),
        cast(e - ds * high * 10, n + de * high * 10),
      ];
      g.save();
      onFace(g, [o[0], o[1]], [r[0], r[1]], [d[0], d[1]]);
      g.scale(0.1, 0.1);
      g.fillText(letter, 0, 6);
      g.restore();
    });
    g.restore();
  };

  const page = (t: number) => (g: G): void => {
    // A plain page: whose it is, and what it says.
    const tall = 1000 * TALL;
    const bright = g.createLinearGradient(0, 0, 0, tall);
    bright.addColorStop(0, ink([72, 40, 18]));
    bright.addColorStop(1, ink([30, 17, 12]));
    g.fillStyle = bright;
    g.fillRect(0, 0, 1000, tall);
    g.fillStyle = ink([255, 236, 206], 0.1);
    g.fillRect(0, 0, 1000, 330);
    // A small sun comes up on it, too.
    const up = arrive((t - website - 0.25) / 1.8);
    if (up > 0) drawSun(g, { x: 700, y: tall + 260 - 250 * up, r: 215, t, light: 0.9, low: 0.4 });
    g.fillStyle = ink([255, 240, 216]);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.font = "600 72px 'Geist Variable'";
    g.fillText('Bellingham', 92, 196);
    g.fillText('Christian School', 92, 280);
    const typed = NOTICE.join('');
    const share = clamp((t - canceled + 0.04) / Math.max(0.6, great + 0.5 - canceled));
    const shown = share * typed.length;
    const jump = t - wahoo + 0.04;
    const out = smooth(jump / 0.16);
    g.font = "800 136px 'Geist Variable'";
    let before = 0;
    NOTICE.forEach((row, k) => {
      const y = 520 + k * 172 - out * 90;
      for (let i = 0; i < row.length; i++) {
        const age = shown - before - i;
        if (age <= 0) break;
        g.fillStyle = ink(blend([255, 255, 240], [255, 204, 104], clamp(age / 3)), 1 - out);
        g.fillText(row[i] ?? '', 86 + g.measureText(row.slice(0, i)).width, y);
      }
      const own = clamp(shown - before);
      if (own > 0 && shown - before <= row.length && share < 1) {
        const at = Math.ceil(shown - before);
        g.fillStyle = ink([255, 236, 200], 1 - out);
        g.fillRect(96 + g.measureText(row.slice(0, at)).width, y - 108, 14, 122);
      }
      before += row.length;
    });
    if (jump > 0) {
      // The shout fills it, letter after letter, each with its own leap.
      let n = 0;
      g.font = "800 400px 'Geist Variable'";
      SHOUT.forEach((row, k) => {
        const wide = g.measureText(row).width;
        const size = Math.min(1.12, 860 / wide);
        for (let i = 0; i < row.length; i++, n++) {
          const age = jump - 0.02 - n * 0.055;
          if (age <= 0) continue;
          const come = spring(age / 0.26, 2.2);
          const leap = Math.max(0, Math.sin((age - 0.26) * 11 - n * 0.6)) * (age > 0.26 ? 34 : 0);
          g.save();
          g.translate(
            500 + (g.measureText(row.slice(0, i)).width + g.measureText(row[i] ?? '').width / 2 - wide / 2) * size,
            745 + k * 400 - leap,
          );
          g.scale(size * come, size * come);
          g.rotate(0.05 * Math.sin(age * 9 + n));
          g.fillStyle = ink(n % 2 === 0 ? [255, 206, 98] : [255, 132, 84]);
          g.textAlign = 'center';
          g.fillText(row[i] ?? '', 0, 0);
          g.restore();
        }
      });
    }
  }; // prettier-ignore

  const draw = (frame: Frame): void => {
    const { t, g, scale } = frame;
    // The map's zoom, from what a meter is.
    const zoom = Math.log2(scale / meter / 512);
    const light = lightAt(t, zoom);
    const { cast, inRoom } = lay(frame, heart, meter);
    const sun = sunAt(t);
    const early = t < back + 1.5;

    if (light.there > 0) {
      map.ground(frame, light);
      const gold = clamp(light.sun) * smooth((light.front - 60) / 100);
      streetName(
        frame,
        light.there * (early ? 0.9 : 0.85),
        blend([150, 162, 178], [255, 240, 206], gold),
      );
      const [, sunY] = inRoom(sun.at[0], sun.at[1]);
      const words = t < back ? [262, 330] : [206, 268];
      map.standing(frame, light, -1e9, sunY - 3 * scale);
      underWords(g, words[0] ?? 0, words[1] ?? 1, light.there);

      const [fx, fy] = cast(sun.at[0], sun.at[1]);
      const { x: sx, y: sy, r, way } = sunIn(frame);
      if (sun.much > 0) {
        const shown = early ? sun.much * light.there : sun.much;
        const one = { x: sx, y: sy, r, t, light: shown, low: mix(sun.low, 0.45, way) };
        sunAir(g, { ...one, light: one.light * (early ? 0.95 : 0.8) }, 6);
        layer.clear();
        // It comes up from behind the land, out of a line of light.
        pen_.save();
        pen_.beginPath();
        pen_.rect(0, 0, W, fy + r * (0.1 + 12 * way));
        pen_.clip();
        drawSun(pen_, one);
        pen_.restore();
        layer.shine(g, 0.9);
        if (sy + r > fy) {
          const land = g.createRadialGradient(fx, fy, 0, fx, fy, r * 2.4);
          land.addColorStop(0, ink([255, 214, 130], 0.75 * one.light * (1 - way)));
          land.addColorStop(0.35, ink([255, 150, 60], 0.35 * one.light * (1 - way)));
          land.addColorStop(1, 'rgb(255 120 40 / 0)');
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.translate(0, fy);
          g.scale(1, 0.12);
          g.translate(0, -fy);
          g.fillStyle = land;
          g.fillRect(fx - r * 3, fy - r * 3, r * 6, r * 6);
          g.restore();
        }
      }
      map.standing(frame, light, sunY - 3 * scale, 1e9);

      layer.clear();
      if (early) cover(frame);
      else {
        week(frame);
        if (t > website - 0.4) outside(frame);
      }
      layer.shine(g, 1, light.there);
      if (!early) label(frame, light);
    }
    if (light.there < 1 && t > back + 1.2 && t < leave) {
      // On the way down to the winter the school is not closed: its blue is not shown yet.
      const [px, py] = cast(6, 0);
      const r = 95 * scale * 3;
      const dark = g.createRadialGradient(px, py, 0, px, py, r);
      const much = (1 - light.there) * smooth((zoom - 12.5) / 0.8);
      dark.addColorStop(0, ink([5, 7, 10], much));
      dark.addColorStop(0.5, ink([5, 7, 10], much));
      dark.addColorStop(1, 'rgb(5 7 10 / 0)');
      g.fillStyle = dark;
      g.fillRect(px - r, py - r, r * 2, r * 2);
    }
    if (light.there < 1 || t > leave) country(frame, light.there);
  };

  /** The first picture: a day at the beach, on a school. */
  const cover = (frame: Frame): void => {
    const { t } = frame;
    const { inRoom } = lay(frame, heart, meter);
    const things: { y: number; draw: () => void }[] = SHADES.map((one) => ({
      y: inRoom(...one.at)[1],
      draw: () => {
        const age = one.opens < 0 ? 9 : t - one.opens;
        if (age <= 0) return;
        const open = spring((age - 0.1) / 0.34, 2.4);
        parasol(
          pen_,
          put(frame, one.at, one.size * arrive(age / 0.2), Math.PI / 2, one.up),
          one.color,
          {
            open: Math.max(0, open),
            lean: one.lean + 0.02 * Math.sin(t * 1.3 + one.at[0]),
            spin: 0.2 + one.at[1] * 0.1,
          },
        );
      },
    }));
    const chair: Meters = [-10, 14];
    const faces = 0.5 * Math.PI + 0.72;
    things.push({
      y: inRoom(...chair)[1] + 0.01,
      draw: () => {
        lounge(frame, chair, 11, 12.5, faces, GOLD, t);
      },
    });
    things.sort((a, b) => a.y - b.y);
    for (const { draw: one } of things) one();
  };

  /** Someone in a deck chair: at ease, one foot keeping time. */
  const lounge = (
    frame: Frame,
    at: Meters,
    up: number,
    size: number,
    faces: number,
    color: RGB,
    t: number,
  ): void => {
    deckChair(pen_, put(frame, at, size, faces, up), color);
    const [x, y] = frame.ground(place(at));
    const [c, s] = [Math.cos(faces), Math.sin(faces)];
    const tall = size * 1.62;
    // The hips are a little before the chair's middle.
    const ahead = 0.06 * size * frame.scale;
    drawPerson(pen_, frame.room, {
      x: x + c * ahead,
      y: y + s * ahead,
      size: tall * frame.scale,
      turn: faces,
      hop: up / tall + 0.02,
      lie: 0.6,
      cheer: 0.0 + 0.95 * smooth((t - tooNice) / 0.25) * (1 - smooth((t - tooNice - 0.9) / 0.3)),
      wide: 1,
      shirt: CORAL,
      hair: 'short',
      kind: 1,
    });
  };

  /** The days of a week without snow, and the flake that finds none of them. */
  const week = (frame: Frame): void => {
    const { t } = frame;
    const gone = 1 - smooth((t - website + 0.35) / 0.4);
    if (gone <= 0) return;
    const { cast } = lay(frame, heart, meter);
    // Its way: down over the days, a swing for each, and past the last.
    const from = winter - 0.3;
    const landed = none + 1.2;
    const u = clamp((t - from) / (landed - from));
    // First down to Monday, then along the row, a small leap over each, and down before Friday.
    const turnsAt = 0.32;
    const along =
      u < turnsAt
        ? -13 + 62 * ((turnsAt - u) / turnsAt) ** 2
        : -13 + 60 * ((u - turnsAt) / (1 - turnsAt)) ** 1.35;
    const row = smooth((u - turnsAt) / 0.12) * (1 - smooth((u - 0.88) / 0.12));
    const high =
      mix(58, 20, smooth(u / (turnsAt + 0.06))) * (1 - smooth((u - 0.84) / 0.16)) +
      3 * row * Math.cos(((along + 12) / 15.6) * Math.PI * 2);
    const spotE = mix(-40, -62.5, smooth((u - 0.79) / 0.15));
    WEEK.forEach((name, i) => {
      const [e, s] = dayAt(i);
      const born = winter - 0.75 + i * 0.13;
      const come = arrive((t - born) / 0.4);
      if (come <= 0) return;
      const over = i === FRIDAY ? glide((t - flipAt) / 0.62) : 0;
      const glint =
        u > 0 && u < 1 ? Math.exp(-(((along - s) / 9) ** 2)) * (1 - high / 90) * 0.9 : 0;
      drawDay(pen_, put(frame, [e, s], 1, Math.PI / 2, 0), {
        name,
        size: TILE * mix(0.6, 1, come) * (1 + 0.16 * Math.sin(Math.PI * over)),
        over,
        t,
        light: come * gone,
        glint: Math.max(glint, 0),
        raise: 0.42,
      });
    });
    const melting = clamp((t - landed + 0.05) / 0.95);
    const [x, y] = cast(spotE, along, Math.max(0.6, high * (1 - smooth(melting * 3))));
    const [gx, gy] = cast(spotE, along, 0);
    const [wx] = cast(spotE, along + 1, 0);
    const unit = Math.abs(wx - gx);
    const seen = smooth(u / 0.08) * gone;
    if (seen > 0 && u > 0) {
      if (melting > 0.3) {
        // What it leaves on the walk: a small wet place, and one ring that runs out.
        const wet = smooth((melting - 0.3) / 0.5) * (1 - 0.7 * smooth((t - riseAt) / 1));
        pen_.save();
        pen_.translate(gx, gy);
        pen_.scale(1, 0.46);
        pen_.fillStyle = ink([150, 196, 226], 0.3 * wet * seen);
        pen_.beginPath();
        pen_.arc(0, 0, unit * 4.6 * wet, 0, 7);
        pen_.fill();
        for (const late of [0, 0.35]) {
          const ring = clamp((t - landed - 0.3 - late) / 0.9);
          pen_.strokeStyle = ink([210, 236, 252], 0.85 * (1 - ring) * seen * (ring > 0 ? 1 : 0));
          pen_.lineWidth = unit * 0.4;
          pen_.beginPath();
          pen_.arc(0, 0, unit * (2 + 9 * arrive(ring)), 0, 7);
          pen_.stroke();
        }
        pen_.restore();
      }
      drawFlake(pen_, {
        x,
        y,
        r: unit * 8.2,
        tip: mix(0.25 + 0.55 * Math.sin(t * 2.1), 1.08, smooth(melting * 3)),
        side: 0.5 * Math.sin(t * 1.6 + 1) * (1 - smooth(melting * 3)),
        turn: t * 0.7,
        melt: melting,
        light: seen * (1 - smooth((melting - 0.86) / 0.14)),
      });
    }
  };

  /** A beach towel on the ground, rolled out along `s`. */
  const towel = (frame: Frame, at: Meters, open: number, light: number): void => {
    if (open <= 0) return;
    const { cast } = lay(frame, heart, meter);
    const [half, long] = [4.6, 24 * open];
    const corner = (e: number, s: number): V2 => {
      const [x, y] = cast(at[0] + e, at[1] + s);
      return [x, y];
    };
    const STRIPES = 9;
    pen_.save();
    pen_.globalAlpha = light;
    for (let i = 0; i < STRIPES; i++) {
      const [a, b] = [-12 + (long * i) / STRIPES, -12 + (long * (i + 1)) / STRIPES];
      shape(pen_, [corner(-half, a), corner(-half, b), corner(half, b), corner(half, a)]);
      pen_.fillStyle = ink(i % 2 === 0 ? [222, 78, 58] : [255, 220, 164]);
      pen_.fill();
    }
    const end = -12 + long;
    shape(pen_, [corner(-half, -12), corner(-half, end), corner(half, end), corner(half, -12)]);
    pen_.strokeStyle = ink([255, 232, 196]);
    pen_.lineWidth = 3;
    pen_.lineJoin = 'round';
    pen_.stroke();
    pen_.restore();
  };

  /** The phone, and everybody out. */
  const phoneAt: Meters = aside(SCHOOL, 72, -55.5, 57);
  const outside = (frame: Frame): void => {
    const { t, room, scale, bearing } = frame;
    const { inRoom } = lay(frame, heart, meter);
    const gone = 1 - smooth((t - leave - 0.05) / 0.6);
    const things: { y: number; draw: () => void }[] = [];
    // The phone gets up from the ground with a swing.
    const up = spring((t - website + 0.22) / 0.75, 1.1);
    if (t > website - 0.22) {
      things.push({
        y: inRoom(...phoneAt)[1],
        draw: () => {
          drawPhone(pen_, put(frame, phoneAt, 1, Math.PI / 2 - 0.1), {
            wide: 45,
            lean: mix(1.5, 0.4, up),
            light: gone * smooth((t - website + 0.22) / 0.15),
            on: smooth((t - website - 0.1) / 0.35),
            page: page(t),
          });
        },
      });
    }
    for (const [i, one] of [SHADES[0], SHADES[1]].entries()) {
      if (one === undefined) continue;
      const from = canceled + 0.3 + i * 0.42;
      if (t < from) continue;
      things.push({
        y: inRoom(...one.at)[1],
        draw: () => {
          parasol(pen_, put(frame, one.at, one.size * arrive((t - from) / 0.25), Math.PI / 2, one.up), one.color, {
            open: Math.max(0, spring((t - from - 0.12) / 0.34, 2.2)),
            lean: one.lean + 0.02 * Math.sin(t * 1.3 + one.at[0]),
            light: gone,
          });
        },
      }); // prettier-ignore
    }
    children.forEach((child, i) => {
      const now = childAt(child, i, t, bearing);
      if (now === null) return;
      const [x, y] = inRoom(...now.at);
      const person: Person = {
        ...now.pose,
        x,
        y,
        size: now.pose.size * scale,
        light: gone * smooth((t - child.from) / 0.12),
      };
      things.push({
        y,
        draw: () => {
          drawPerson(pen_, room, person);
        },
      });
      if (child.then === 'kite' && t > child.from + 0.35) {
        const flown = arrive((t - child.from - 0.35) / 1.1);
        const hand = handOf(room, person);
        things.push({
          y: y + 1,
          draw: () => {
            kite(
              pen_,
              [
                mix(hand[0], 640, flown) + 16 * Math.sin(t * 1.7),
                mix(hand[1], 790, flown) + 12 * Math.sin(t * 2.6),
              ],
              mix(16, 62, flown),
              hand,
              t,
              { light: gone, lean: -0.3, out: flown },
            );
          },
        });
      }
    });
    const lying = children.find(({ then }) => then === 'lie');
    if (lying) {
      const [e, s] = lying.path[2];
      towel(frame, [e, s], arrive((t - lying.from - lying.long + 0.35) / 0.35), gone);
    }
    things.sort((a, b) => a.y - b.y);
    for (const { draw: one } of things) one();
  };

  /** Whose school it is, small, as a map would write it. */
  const label = (frame: Frame, light: Light): void => {
    const { t, g } = frame;
    const much = smooth((t - winter + 0.3) / 0.35) * (1 - smooth((t - soIt) / 0.4)) * light.there;
    if (much <= 0) return;
    const { cast } = lay(frame, heart, meter);
    // It lies on the roof, along its front edge.
    const [o, r, d] = [cast(-8, 8.5, 11), cast(-8, 9.5, 11), cast(-9, 8.5, 11)];
    g.save();
    g.globalAlpha = much;
    onFace(g, [o[0], o[1]], [r[0], r[1]], [d[0], d[1]]);
    g.scale(0.1, 0.15);
    g.font = "600 33px 'Geist Variable'";
    g.textAlign = 'center';
    g.fillStyle = '#e9f0f6';
    g.fillText('Bellingham', 0, -26);
    g.fillText('Christian School', 0, 18);
    g.restore();
  };

  /** Where the sun is in the picture: over the town, and on its way to the edge of the country. */
  const sunIn = (frame: Frame): { x: number; y: number; r: number; way: number } => {
    const { t, scale } = frame;
    const { cast } = lay(frame, heart, meter);
    const { at, up, r } = sunAt(t);
    const [x, y, deep] = cast(at[0], at[1], up);
    const own = (r * scale * 960 * 3) / Math.max(1, deep);
    const way = glide((t - leave - 0.02) / 1.2);
    // The place over the north of the country where it goes down.
    const [gx, gy] = north(frame, -112.8);
    // Where that edge comes to rest, or a little lower if the country does.
    const edge = way > 0.9 && Number.isFinite(gy) ? Math.min(960, Math.max(905, gy)) : 905;
    const goal = way > 0.6 && Number.isFinite(gx) ? Math.min(W * 0.72, gx) : W * 0.72;
    return {
      x: mix(clamp(x / W) * W, goal, way),
      y: mix(y, edge - 0.42 * BIG, way),
      r: mix(own, BIG, way),
      way,
    };
  };
  const BIG = 124;
  /** A place on the country's northern border, which is one straight line in the west. */
  const north = ({ ground, room }: Frame, lon: number): readonly [number, number, number] => {
    const [x, y] = ground([(lon + 180) / 360, (1 - Math.asinh(Math.tan(49 * DEG)) / Math.PI) / 2]);
    return room.cast(x, y, 0);
  };

  /** Over the whole country: one gold point at first; at the end the sun goes down behind it. */
  const country = (frame: Frame, near: number): void => {
    const { t, g, room, ground } = frame;
    const far = 1 - near;
    const [x, y] = ground(heart);
    const [px, py] = room.cast(x, y, 0);
    const beat = 1 + 0.06 * Math.sin(t * 4);
    layer.clear();
    if (t < back + 1.5) {
      const much = far * (1 - smooth((t - back - 0.72) / 0.45));
      const one = { x: px, y: py, r: 21 * beat, t: t * 3, light: much, plain: true };
      sunAir(g, { ...one, r: 26 }, 7);
      drawSun(pen_, one);
      layer.shine(g);
    }
    if (t < leave) {
      // It goes cold, and leads the way down into the winter.
      dot(
        g,
        px,
        py,
        34 * beat,
        1 - smooth((t - back - 0.6) / 0.6),
        far * smooth((t - back - 0.5) / 0.5),
      );
      return;
    }
    // The edge it goes down behind comes down the picture, and holds it when it is there.
    const [lx, ly, ld] = north(frame, -122.75);
    const [rx, ry, rd] = north(frame, -95.15);
    const seen = ld > 90 && rd > 90 && rx > lx;
    const sun = sunIn(frame);
    const down = clamp((t - sunDays + 0.1) / 0.95);
    const sink = glide(down);
    const [cx, cy, r] = [sun.x, sun.y + BIG * 1.55 * sink, sun.r];
    const lineAt = (x: number): number => (seen ? mix(ly, ry, (x - lx) / (rx - lx)) : -H);
    const held = smooth((lineAt(cx) - 790) / 105);
    const beyond = (to: G, less: number, under: boolean): void => {
      const end = under ? H + 10 : -10;
      to.beginPath();
      to.moveTo(0, end);
      to.lineTo(W, end);
      to.lineTo(W, lineAt(W) - less);
      to.lineTo(0, lineAt(0) - less);
      to.clip();
    };
    const much = 1 - smooth((down - 0.86) / 0.14);
    const one = { x: cx, y: cy, r, t, light: much, low: mix(0.05, 0.45, sun.way) + 0.55 * sink };
    if (much > 0 && near === 0) {
      for (const under of [false, true]) {
        const own = under ? 1 - held : 1;
        if (own <= 0) continue;
        g.save();
        beyond(g, 0, under);
        sunAir(g, { ...one, light: own * own * much * (1 - 0.55 * sink) }, 4.6);
        g.restore();
        pen_.save();
        beyond(pen_, under ? 0 : 1, under);
        drawSun(pen_, { ...one, light: much * own });
        pen_.restore();
      }
      layer.shine(g, 0.9);
      const strong = much * (1 - 0.75 * sink) * far * held ** 3;
      if (seen && strong > 0) {
        // Its light lies over the land, and along the edge.
        const flat = lineAt(cx);
        g.save();
        g.globalCompositeOperation = 'lighter';
        const land = g.createRadialGradient(cx, flat, 0, cx, flat, 520);
        land.addColorStop(0, ink([255, 150, 60], 0.42 * strong));
        land.addColorStop(0.4, ink([210, 90, 30], 0.14 * strong));
        land.addColorStop(1, 'rgb(160 60 20 / 0)');
        g.fillStyle = land;
        g.fillRect(0, flat, W, 520);
        const edge = g.createLinearGradient(cx - 420, 0, cx + 420, 0);
        edge.addColorStop(0, 'rgb(255 190 100 / 0)');
        edge.addColorStop(0.5, ink([255, 226, 150], strong));
        edge.addColorStop(1, 'rgb(255 190 100 / 0)');
        g.strokeStyle = edge;
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(Math.max(lx, cx - 420), lineAt(Math.max(lx, cx - 420)));
        g.lineTo(Math.min(rx, cx + 420), lineAt(Math.min(rx, cx + 420)));
        g.stroke();
        g.restore();
      }
    }
    // Ours, gold while the sun is up.
    const gold = far * (1 - smooth((down - 0.7) / 0.3));
    dot(g, px, py, 34 * beat, gold, far);
  };
  /** The school from far away: a point of light, gold or cold. */
  const dot = (g: G, x: number, y: number, r: number, gold: number, much: number): void => {
    const halo = g.createRadialGradient(x, y, 0, x, y, r);
    const tone = blend([226, 232, 238], [255, 206, 110], gold);
    halo.addColorStop(0, ink([255, 255, 250], much));
    halo.addColorStop(0.24, ink(tone, 0.9 * much));
    halo.addColorStop(0.5, ink(tone, 0.24 * much));
    halo.addColorStop(1, ink(tone, 0));
    g.fillStyle = halo;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };

  return {
    seat,
    open: () => 0,
    lit: () => 0,
    point: () => 0,
    tag: () => 0,
    draw,
  };
}
