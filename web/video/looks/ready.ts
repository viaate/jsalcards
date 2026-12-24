/**
 * The number is the hero: one huge chance and its place, over the map alive. The camera dives on
 * the first area and flies on to the next, and each number lands with its own place as the voice
 * says it. Then all the areas stand on one map with their numbers while the weather is told, and
 * the picture ends on every school of the country, under the address.
 */
import { CLOSEST, HEIGHT, SCALE, SCREEN, WIDTH, fit, mercator } from '../camera.ts';
import type { Box, View } from '../camera.ts';
import { SAFE, clamp, line, smooth } from '../look.ts';
import type { Look } from '../look.ts';
import type { Phrase, Word } from '../script.ts';
import type { ReadyJob } from '../spoken-job.ts';
import { openStreet } from '../street.ts';

const BLUE = '#7fd4ff';
const WHITE = '#f5f5f5';
const GRAY = '#a3a3a3';
const LEFT = SAFE.left;
const WIDE = SAFE.right - SAFE.left;
const WIDE_BELOW = SAFE.rightBelow - SAFE.left;

/** Where on the screen the camera's ground point stands, in CSS pixels: it turns about it. */
const ANCHOR = { x: 150, y: 382 };
/** A word not said yet. */
const DIM = 0.75;
/** Above this the map gives way to black, for the words. */
const FLOOR = 322;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const within = (n: number, least: number, most: number): number =>
  Math.min(most, Math.max(least, n));
const px = (n: number): string => `${n.toFixed(2)}px`;

// -- The camera ------------------------------------------------------------------------------

/** What stands at ANCHOR, on the world's square of side 1, and how much of it the screen is wide. */
interface Aim {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly pitch: number;
  readonly bearing: number;
}

/** MapLibre's lens: how far its eye is from the ground point, in CSS pixels. */
const LENS = SCREEN.height / 2 / Math.tan((36.87 * Math.PI) / 360);
const TILE = 512;
const zoomOf = (w: number): number => Math.log2(SCREEN.width / (TILE * w));

/** The view as the camera has it, looking straight down. */
function aimOf(view: View): Aim {
  const [x, y] = mercator(view);
  const w = SCREEN.width / (TILE * 2 ** view.zoom);
  return {
    x: x + ((ANCHOR.x - SCREEN.width / 2) / SCREEN.width) * w,
    y: y + ((ANCHOR.y - SCREEN.height / 2) / SCREEN.width) * w,
    w,
    pitch: 0,
    bearing: 0,
  };
}

const posed = (aim: Aim, closer: number, pitch: number, bearing: number): Aim => ({
  ...aim,
  w: aim.w / 2 ** closer,
  pitch,
  bearing,
});

const lonLat = (x: number, y: number): { lon: number; lat: number } => ({
  lon: x * 360 - 180,
  lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
});

/** Where places of the world stand on the screen, in CSS pixels, and how much nearer they look. */
function screenOf(aim: Aim): (x: number, y: number) => [x: number, y: number, size: number] {
  const scale = SCREEN.width / aim.w;
  const [turn, lean] = [(aim.bearing * Math.PI) / 180, (aim.pitch * Math.PI) / 180];
  const [c, s, up, away] = [Math.cos(turn), Math.sin(turn), Math.cos(lean), Math.sin(lean)];
  return (x, y) => {
    const [dx, dy] = [(x - aim.x) * scale, (y - aim.y) * scale];
    const down = dy * c - dx * s;
    const size = LENS / Math.max(1, LENS - down * away);
    return [ANCHOR.x + (dx * c + dy * s) * size, ANCHOR.y + down * up * size, size];
  };
}

/** The way from `a` to `b` that looks shortest: out, over and in at once (van Wijk and Nuij). */
function flight(a: Aim, b: Aim, s: number, rho = 1.55): Pick<Aim, 'x' | 'y' | 'w'> {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d < a.w * 1e-4) return { x: a.x, y: a.y, w: a.w * (b.w / a.w) ** s };
  const r2 = rho * rho;
  const b0 = (b.w * b.w - a.w * a.w + r2 * r2 * d * d) / (2 * a.w * r2 * d);
  const b1 = (b.w * b.w - a.w * a.w - r2 * r2 * d * d) / (2 * b.w * r2 * d);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
  const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
  const at = (s * (r1 - r0)) / rho;
  const way = (a.w / (r2 * d)) * (Math.cosh(r0) * Math.tanh(rho * at + r0) - Math.sinh(r0));
  return {
    x: a.x + way * (b.x - a.x),
    y: a.y + way * (b.y - a.y),
    w: (a.w * Math.cosh(r0)) / Math.cosh(rho * at + r0),
  };
}

/** Quick off, soft down, never a jerk. */
const fly = (t: number): number => {
  const c = clamp(t);
  return c * c * c * (c * (6 * c - 15) + 10);
};

interface Stop {
  /** The camera leaves the stop before at `from`, and is here from `to` on. */
  readonly from: number;
  readonly to: number;
  readonly aim: (t: number) => Aim;
}

function cameraOf(stops: readonly Stop[]): (t: number) => Aim {
  return (t) => {
    let now = stops[0]?.aim(t);
    if (now === undefined) throw new Error('the camera has nowhere to stand');
    for (const { from, to, aim } of stops) {
      if (t <= from) break;
      const next = aim(t);
      const s = fly((t - from) / (to - from));
      now =
        t >= to
          ? next
          : {
              ...flight(now, next, s),
              pitch: mix(now.pitch, next.pitch, s),
              bearing: mix(now.bearing, next.bearing, s),
            };
    }
    return now;
  };
}

// -- The lights ------------------------------------------------------------------------------

/** A chance's light is soft and blue, with none of the white heart a closed school's has. */
const sprites = new Map<string, OffscreenCanvas>();
function sprite(kind: 'halo' | 'core', radius: number): OffscreenCanvas {
  const key = `${kind}${radius.toFixed(2)}`;
  let canvas = sprites.get(key);
  if (canvas !== undefined) return canvas;
  const side = Math.ceil(radius) * 2 + 2;
  canvas = new OffscreenCanvas(side, side);
  const g = canvas.getContext('2d');
  if (g === null) throw new Error('no 2d canvas');
  const fill = g.createRadialGradient(side / 2, side / 2, 0, side / 2, side / 2, radius);
  const stops: readonly (readonly [number, string])[] =
    kind === 'halo'
      ? [
          [0, 'rgb(127 212 255 / 0.5)'],
          [0.3, 'rgb(127 212 255 / 0.2)'],
          [1, 'rgb(127 212 255 / 0)'],
        ]
      : [
          [0, 'rgb(186 232 255)'],
          [0.3, 'rgb(127 212 255)'],
          [0.55, 'rgb(127 212 255 / 0.75)'],
          [1, 'rgb(127 212 255 / 0)'],
        ];
  for (const [at, color] of stops) fill.addColorStop(at, color);
  g.fillStyle = fill;
  g.fillRect(0, 0, side, side);
  sprites.set(key, canvas);
  return canvas;
}

interface Lamp {
  readonly x: number;
  readonly y: number;
  /** 0 to 1, by its chance. */
  readonly strength: number;
  /** 0 to 1: how far from the middle of its area. */
  readonly away: number;
  /** 0 to 1, its own. */
  readonly phase: number;
  readonly pace: number;
}

/** A light that jumps up and dies down. */
const swell = (age: number): number =>
  age <= 0 ? 0 : smooth(age / 0.1) * Math.exp(-Math.max(0, age - 0.1) / 0.3);

const glint = (hit: number): string =>
  `color-mix(in srgb, #fff ${String(Math.round(clamp(hit) * 85))}%, ${BLUE})`;

// -- The words -------------------------------------------------------------------------------

/** A word as it is written: `late` ones are not there before they are said. */
type Written = Word & { readonly color?: string; readonly late?: boolean };

const textOf = (words: readonly Word[]): string => words.map(({ text }) => text).join(' ');

/** How wide words are at `size`, in the page's own type. */
function widthOf(words: HTMLElement, text: string, size: number): number {
  const probe = line(words, { fontSize: `${String(size)}px`, letterSpacing: '-0.02em' });
  probe.textContent = text;
  const { width } = probe.getBoundingClientRect();
  probe.remove();
  return width;
}

/** Words in as few rows as fit in `room`, as even as they go. */
function rowsOf(words: HTMLElement, said: readonly Word[], size: number, room: number): Word[][] {
  const fill = (most: number): Word[][] => {
    const rows: Word[][] = [];
    for (const word of said) {
      const last = rows.at(-1);
      if (last !== undefined && widthOf(words, textOf([...last, word]), size) <= most) {
        last.push(word);
      } else rows.push([word]);
    }
    return rows;
  };
  const best = fill(room);
  for (let most = room * 0.3; most < room; most += 8) {
    const even = fill(most);
    if (
      even.length === best.length &&
      even.every((row) => widthOf(words, textOf(row), size) <= most)
    )
      return even;
  }
  return best;
}

/** Words on the page: `show` sets how much of them is seen, `say` brings each up as it is said. */
interface Text {
  show(alpha: number, up?: number): void;
  say(t: number): void;
}

function written(
  words: HTMLElement,
  rows: readonly (readonly Written[])[],
  style: Partial<CSSStyleDeclaration>,
): Text {
  const root = line(words, {
    left: px(LEFT),
    letterSpacing: '-0.02em',
    lineHeight: '1.1',
    color: WHITE,
  });
  Object.assign(root.style, style);
  const spans: { span: HTMLElement; from: number; dim: number }[] = [];
  for (const row of rows) {
    const div = document.createElement('div');
    row.forEach(({ text, from, color, late }, i) => {
      const span = document.createElement('span');
      span.textContent = text;
      if (color !== undefined) span.style.color = color;
      if (i > 0) div.append(' ');
      div.append(span);
      spans.push({ span, from, dim: late === true ? 0 : DIM });
    });
    root.append(div);
  }
  return {
    show(alpha, up = 0) {
      root.style.visibility = alpha > 0.004 ? 'visible' : 'hidden';
      root.style.opacity = alpha.toFixed(3);
      root.style.transform = up === 0 ? 'none' : `translateY(${px(up)})`;
    },
    say(t) {
      for (const { span, from, dim } of spans) {
        span.style.opacity = mix(dim, 1, clamp((t - from) * 10 + 0.4)).toFixed(3);
      }
    },
  };
}

/** Every phrase of a line, one under the other, each there from when it is said. */
function cardOf(
  words: HTMLElement,
  said: readonly Phrase[],
  digits: string,
): (t: number, alpha: number) => void {
  const [top, bottom] = [134, 286];
  const LEAD = 1.12;
  const setAt = (size: number): Word[][][] =>
    said.map((phrase) => rowsOf(words, phrase.words, size, WIDE));
  const fits = (set: Word[][][], size: number): boolean => {
    const rows = set.flat();
    const high = size * LEAD;
    return (
      top + rows.length * high <= bottom &&
      rows.every((row, i) => {
        const low = top + (i + 1) * high > SAFE.turn + 4;
        return widthOf(words, textOf(row), size) <= (low ? WIDE_BELOW : WIDE);
      })
    );
  };
  // As few rows as large type allows, then as large as they go.
  let size = 18;
  let set = setAt(size);
  let least = Infinity;
  for (let one = 38; one > 18 && (one >= 28 || least === Infinity); one--) {
    const tried = setAt(one);
    const count = tried.flat().length;
    if (count < least && fits(tried, one)) [size, set, least] = [one, tried, count];
  }
  let y = top;
  const parts = said.map((phrase, i) => {
    const rows = set[i] ?? [];
    const text = written(
      words,
      rows.map((row) =>
        row.map((word) => (/\d/.test(word.text) ? { ...word, color: digits } : word)),
      ),
      { top: px(y), fontSize: px(size), lineHeight: String(LEAD) },
    );
    y += rows.length * size * LEAD;
    return { text, from: phrase.from };
  });
  return (t, alpha) => {
    for (const { text, from } of parts) {
      const since = smooth((t - from + 0.04) / 0.14);
      text.show(alpha * since, 7 * (1 - since));
      text.say(t);
    }
  };
}

/** One huge word or number on its baseline, with small words at its right, on the same line. */
interface Hero {
  readonly root: HTMLElement;
  /** `press` is 0 at rest, 1 pressed in: it springs up from there, `hit` is how much it flashes. */
  show(alpha: number, press: number, hit?: number): void;
}

/** Geist's own: the share of its size above the baseline in a line of height 1. */
const RISE = 0.855;

function heroOf(
  words: HTMLElement,
  rows: readonly string[],
  look: {
    blue?: boolean;
    baseline: number;
    /** The largest type, and the most height for all rows. */
    most: number;
    high?: number;
    side?: readonly Word[];
    /** How large the words at its side are. */
    small?: number;
  },
): Hero {
  const { blue = false, baseline, most, high = Infinity, side = [], small = 20 } = look;
  const GAP = 8;
  const beside = Math.max(0, ...side.map(({ text }) => widthOf(words, text, small)));
  const room = WIDE - (side.length > 0 ? beside + GAP : 0);
  const root = line(words, { left: '0', top: '0', transformOrigin: `${px(LEFT)} ${px(baseline)}` });
  const big = line(root, {
    color: blue ? BLUE : WHITE,
    letterSpacing: '-0.055em',
    fontSize: `${String(most)}px`,
  });
  for (const row of rows) {
    const div = document.createElement('div');
    div.textContent = row;
    big.append(div);
  }
  const wide = big.getBoundingClientRect().width;
  const size = Math.min(most, (most * room) / wide, high / rows.length);
  big.style.fontSize = px(size);
  big.style.left = px(LEFT - size * 0.035);
  big.style.top = px(baseline - size * (rows.length - 1 + RISE));
  if (side.length > 0) {
    const left = LEFT + big.getBoundingClientRect().width + GAP - size * 0.05;
    let type = small;
    let stack = rowsOf(words, side, type, SAFE.right - left);
    // No higher than what they stand beside.
    while (stack.length * type > size * 0.72 && type > 12) {
      stack = rowsOf(words, side, --type, SAFE.right - left);
    }
    written(root, stack, {
      left: px(left),
      top: px(baseline - type * (stack.length * 1.1 - 0.195)),
      fontSize: px(type),
    });
  }
  return {
    root,
    show(alpha, press, hit = 0) {
      root.style.visibility = alpha > 0.004 ? 'visible' : 'hidden';
      root.style.opacity = alpha.toFixed(3);
      root.style.transform = `scale(${(1 - 0.08 * press).toFixed(4)})`;
      if (blue) big.style.color = glint(hit);
    },
  };
}

/** How long words take to leave, in seconds. */
const OUT = 0.2;
/** How much is seen of what comes at `from`, with the voice, and leaves at `until`. */
const stay = (t: number, from: number, until: number): number =>
  smooth((t - from + 0.05) / 0.1) * (1 - smooth((t - until) / OUT));
/** What comes at `from` springs up as it lands. */
const landing = (t: number, from: number): number => 1 - smooth((t - from + 0.05) / 0.2);

// -- The look --------------------------------------------------------------------------------

const meets = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const boxAround = (x: number, y: number, wide: number, high: number): Box => ({
  x0: x - wide / 2,
  y0: y - high / 2,
  x1: x + wide / 2,
  y1: y + high / 2,
});

export const look: Look<ReadyJob> = async (job, { g, words }) => {
  const { places, phrases, seconds, weatherFrom, endFrom } = job;
  const [first] = places;
  if (first === undefined) throw new Error('no place');

  // -- When: the lines of the voice.
  const lineOf = (from: number): number =>
    phrases.find((phrase) => phrase.from >= from - 0.02)?.line ?? 0;
  const saidOn = (id: number): Phrase[] => phrases.filter((phrase) => phrase.line === id);
  /** When what is on the screen starts to leave, so that it is gone at `next`. */
  const leaveFor = (next: number): number => {
    const quiet = phrases
      .flatMap((phrase) => phrase.words)
      .filter(({ from }) => from < next - 0.02)
      .reduce((end, { to }) => Math.max(end, Math.min(to, next)), 0);
    return Math.min(quiet + 0.04, next - OUT - 0.06);
  };
  const areaIds = new Set(places.map(({ from }) => lineOf(from)));
  const weatherId = lineOf(weatherFrom);
  const endId = lineOf(endFrom);
  /** What stands as a card: every line but the areas', the weather's and the end's. */
  const cardLines = [...new Set(phrases.map((phrase) => phrase.line))]
    .filter((id) => !areaIds.has(id) && id !== weatherId && id !== endId)
    .map(saidOn);
  const startOf = (said: string): number | undefined =>
    phrases.find((phrase) => textOf(phrase.words).startsWith(said))?.from;
  const estimateFrom = startOf('Our estimate') ?? endFrom - 2;
  const eachFrom = startOf('Each district') ?? endFrom - 1;
  /** Every area is told: from here on their numbers stand on the map. */
  const toldAt = phrases.find((phrase) => !areaIds.has(phrase.line))?.from ?? weatherFrom;
  /** When the weather is told. */
  const weatherTo = leaveFor(
    phrases.find(({ from, line: id }) => from > weatherFrom && id !== weatherId)?.from ?? endFrom,
  );

  // -- Where the camera is: each area, all of them at once, the country, and where it began.
  const asSchools = (list: ReadyJob['places'][number]['schools']): { lon: number; lat: number }[] =>
    list.map(([lon, lat]) => ({ lon, lat }));
  const near = places.map(({ schools }) =>
    aimOf(fit(asSchools(schools), { x0: 60, y0: 300, x1: 240, y1: 464 }, 0.04)),
  );
  const nearFirst = near[0] ?? aimOf({ lon: -96, lat: 38, zoom: 3 });
  const pullFrom = Math.max(leaveFor(weatherFrom) - 0.1, weatherFrom - 0.6);
  const pullTo = weatherFrom + 1.7;
  const stops: Stop[] = [{ from: 0, to: 0, aim: () => posed(nearFirst, -1.4, 0, 0) }];
  near.forEach((aim, i) => {
    const said = places[i]?.number ?? 0;
    const to = said + 0.15;
    const until = places[i + 1]?.number ?? pullFrom;
    const side = i % 2 === 0 ? 1 : -1;
    stops.push({
      // Already moving on the first frame.
      from: i === 0 ? -0.45 : said - 0.85,
      to,
      aim: (t) =>
        posed(aim, 0.2 * clamp((t - to) / (until - to)) - 0.2, 44, side * (5 * (t - to) - 9)),
    });
  });
  const all = fit(
    places.flatMap(({ schools }) => asSchools(schools)),
    { x0: 82, y0: 340, x1: 218, y1: 440 },
    0,
  );
  const wideAim = aimOf({
    ...all,
    zoom: Math.min(all.zoom, ...near.map(({ w }) => zoomOf(w) - 0.8)),
  });
  // Around the areas for the weather, in on them for the estimate, back around for who decides.
  stops.push(
    {
      from: pullFrom,
      to: pullTo,
      aim: (t) => posed(wideAim, 0.03 * (t - pullTo), 34, 9 - 3.2 * (t - pullTo)),
    },
    {
      from: estimateFrom - 0.2,
      to: estimateFrom + 0.8,
      aim: (t) => posed(wideAim, 0.2 + 0.03 * (t - estimateFrom), 50, -3 * (t - estimateFrom)),
    },
    {
      from: eachFrom - 0.1,
      to: eachFrom + 1.3,
      aim: (t) => posed(wideAim, 0.34, 40, 16 + 3 * (t - eachFrom)),
    },
  );
  const corners = [
    { lon: -124.7, lat: 49 },
    { lon: -67, lat: 25 },
  ];
  const country = aimOf(fit(corners, { x0: 13, y0: 296, x1: 347, y1: 530 }, 0));
  const farFrom = endFrom - 0.15;
  stops.push({
    from: farFrom,
    to: farFrom + 1.7,
    aim: (t) => posed(country, 0.028 * (t - farFrom - 1.7), 0, 0),
  });
  const backFrom = seconds - 0.7;
  const began = cameraOf(stops)(0);
  stops.push({ from: backFrom, to: seconds, aim: () => began });
  const camera = cameraOf(stops);

  const street = await openStreet(
    { ...lonLat(began.x, began.y), zoom: zoomOf(began.w), pitch: 0, bearing: 0 },
    job.dots,
  );
  // The map's own middle stands at ANCHOR.
  street.map.setPadding({
    left: 0,
    right: SCREEN.width - 2 * ANCHOR.x,
    top: 2 * ANCHOR.y - SCREEN.height,
    bottom: 0,
  });

  // -- The areas' lights.
  const lamps: Lamp[][] = places.map(({ schools }, i) => {
    const at = schools.map(([lon, lat]) => mercator({ lon, lat }));
    const middle = near[i] ?? nearFirst;
    const far = Math.max(...at.map(([x, y]) => Math.hypot(x - middle.x, y - middle.y)), 1e-9);
    return schools.map(([, , chance], j) => {
      const [x, y] = at[j] ?? [0, 0];
      return {
        x,
        y,
        strength: Math.min(1, 0.1 + chance / 100) ** 1.4,
        away: Math.hypot(x - middle.x, y - middle.y) / far,
        phase: (j * 0.618034) % 1,
        pace: 0.3 + 0.35 * ((j * 0.7548777) % 1),
      };
    });
  });
  /** How wide each area lies: the middle distance of its schools from its middle. */
  const spreads = lamps.map((area, i) => {
    const middle = near[i] ?? nearFirst;
    const ways = area.map(({ x, y }) => Math.hypot(x - middle.x, y - middle.y));
    return ways.sort((a, b) => a - b)[ways.length >> 1] ?? 0;
  });
  const hours =
    job.heavy === null
      ? undefined
      : saidOn(weatherId)
          .flatMap(({ words: said }) => said)
          .find(({ text }) => text.includes('–'));
  const warning = cardLines
    .flat()
    .flatMap(({ words: said }) => said)
    .find(({ text }) => text === 'warning');
  /** When each area answers the voice on the way through, one after the other. */
  const answers = places.map((_, i) => [
    ...(hours === undefined ? [] : [hours.from]),
    ...(warning === undefined ? [] : [warning.from + i * 0.1]),
    estimateFrom + 0.05 + i * 0.18,
  ]);

  /** How bright a light is, and how much it swells. */
  const lightAt = (lamp: Lamp, area: number, t: number): readonly [light: number, up: number] => {
    const said = (places[area]?.number ?? 0) + lamp.away * 0.3;
    // Half lit until its number is said, and again where the video closes its circle.
    const on = smooth((t - said) / 0.12) * (area === 0 ? 1 - smooth((t - backFrom) / 0.7) : 1);
    let up = swell(t - said);
    // A first wave through them, with the first word.
    if (area === 0) up += 0.8 * swell(t - 0.1 - lamp.away * 0.5);
    for (const beat of answers[area] ?? []) up += swell(t - beat - lamp.away * 0.2);
    // Each district decides: every school goes low, and comes up by itself.
    const alone = eachFrom + 0.15 + lamp.phase * 0.95;
    const low = smooth((t - eachFrom + 0.05) / 0.2) * (1 - smooth((t - alone) / 0.12));
    up += 0.8 * swell(t - alone);
    const breath = 1 + 0.16 * Math.sin(2 * Math.PI * (t * lamp.pace + lamp.phase));
    return [lamp.strength * breath * mix(0.5, 1, on) * (1 - 0.75 * low), up];
  };

  const drawLights = (aim: Aim, t: number): void => {
    const at = screenOf(aim);
    const put = (kind: 'halo' | 'core', x: number, y: number, radius: number): void => {
      if (x < -radius || y < -radius || x > WIDTH + radius || y > HEIGHT + radius) return;
      const image = sprite(kind, Math.round(radius * 4) / 4);
      g.drawImage(image, x - image.width / 2, y - image.height / 2);
    };
    const out = CLOSEST - zoomOf(aim.w);
    lamps.forEach((area, i) => {
      const base = Math.max(1.5, Math.min(11, 17.5 - Math.log2(area.length)) * 2 ** (-out * 0.62));
      const now = area.map((lamp) => {
        const [x, y, size] = at(lamp.x, lamp.y);
        const [light, up] = lightAt(lamp, i, t);
        return { x: x * SCALE, y: y * SCALE, size, light, up, strength: lamp.strength };
      });
      // Far out an area is a point: its halos keep a size the eye still finds. Together they never
      // add up past the light's own blue, so no area looks closed, or a hole of white.
      const reach = Math.max(base * 6, 64);
      const spread = Math.max(1, ((spreads[i] ?? 0) * WIDTH) / aim.w);
      // Some of its schools stand for all: each halo is then strong enough to keep its color.
      const nth = Math.ceil(area.length / 40);
      const deep = Math.ceil(area.length / nth) * Math.min(1, (reach / spread) ** 2 * 0.3);
      const thin = Math.min(0.8, (5 * Math.cos((aim.pitch * Math.PI) / 180)) / deep);
      g.globalCompositeOperation = 'lighter';
      now.forEach(({ x, y, size, light, up }, j) => {
        if (j % nth !== 0) return;
        g.globalAlpha = clamp(light * thin * (1 + 0.6 * up));
        put('halo', x, y, reach * size * (1 + 0.35 * up));
      });
      g.globalCompositeOperation = 'lighten';
      for (const { x, y, size, light, up, strength } of now) {
        g.globalAlpha = clamp(light * (1 + 0.6 * up));
        put('core', x, y, base * size * (0.7 + 0.5 * strength) * (1 + 0.45 * up));
      }
    });
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  };

  // -- Every school of the country, a grain each: faint around the areas, then run out from them
  // over the whole country for the end. The areas' own schools are lights, not grains.
  const spotOf = (lon: number, lat: number): string => `${lon.toFixed(4)} ${lat.toFixed(4)}`;
  const lit = new Set(places.flatMap(({ schools }) => schools.map(([x, y]) => spotOf(x, y))));
  const grains: [x: number, y: number, away: number][] = [];
  for (let i = 0; i < job.dots.length; i += 2) {
    const [lon = 0, lat = 0] = [job.dots[i], job.dots[i + 1]];
    if (lon < -125 || lon > -66.5 || lat < 24 || lat > 49.5 || lit.has(spotOf(lon, lat))) continue;
    const [x, y] = mercator({ lon, lat });
    grains.push([x, y, Math.hypot(x - wideAim.x, y - wideAim.y) / country.w]);
  }
  const dustFrom = endFrom + 0.55;
  const drawDust = (aim: Aim, t: number): void => {
    const near = 0.5 * clamp((zoomOf(aim.w) - 4.6) / 1.2);
    const far = t < dustFrom ? 0 : clamp((country.w / aim.w - 2.2) / -0.9);
    if (near + far <= 0) return;
    const at = screenOf(aim);
    const edge = 0.04 + 1.2 * smooth((t - dustFrom) / 1.9) ** 0.8;
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgb(205 222 235)';
    for (const [gx, gy, away] of grains) {
      const [x, y] = at(gx, gy);
      if (x < 0 || x > SCREEN.width || y < 0 || y > SCREEN.height) continue;
      // The front of it is brighter as it passes.
      const behind = (edge - away) / 0.1;
      const run = 0.15 * clamp(behind) + 0.6 * Math.max(0, 1 - Math.abs(behind - 1));
      const alpha = near + far * run;
      if (alpha <= 0) continue;
      const size = near > 0 ? 2.4 : 1.8;
      g.globalAlpha = Math.min(1, alpha);
      g.fillRect(x * SCALE - size / 2, y * SCALE - size / 2, size, size);
    }
    g.globalCompositeOperation = 'source-over';
    // Where they lie thick they are light gray, not the white of a light.
    g.globalAlpha = 0.3 * far;
    g.fillStyle = '#000';
    g.fillRect(0, 0, WIDTH, HEIGHT);
    g.globalAlpha = 1;
  };

  // -- Snow in the air, where snow is what is coming: fine and soft, thicker once its hours are
  // said. Each flake falls a whole number of times, so the last frame's snow is the first one's.
  const flake = document.createElement('canvas');
  flake.width = flake.height = 32;
  const soft = flake.getContext('2d');
  if (soft === null) throw new Error('no 2d canvas');
  const white = soft.createRadialGradient(16, 16, 0, 16, 16, 16);
  white.addColorStop(0, 'rgb(235 246 255)');
  white.addColorStop(0.5, 'rgb(235 246 255 / 0.45)');
  white.addColorStop(1, 'rgb(235 246 255 / 0)');
  soft.fillStyle = white;
  soft.fillRect(0, 0, 32, 32);
  const dice = (i: number, k: number): number => {
    const n = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const FLAKES = 220;
  const flakes = Array.from({ length: FLAKES }, (_, i) => ({
    x: dice(i, 1),
    y: dice(i, 2),
    deep: dice(i, 3),
    when: i / FLAKES,
    falls: 2 + Math.round(2 * dice(i, 3) + dice(i, 4)),
  }));
  const drawSnow = (t: number): void => {
    if (job.coming !== 'Snow') return;
    const over = smooth((t - endFrom) / 0.6);
    const thick = mix(0.32, 1, smooth((t - (hours?.from ?? weatherFrom)) / 0.5) * (1 - over));
    const seen = 1 - over * (1 - smooth((t - backFrom) / 0.6));
    for (const { x, y, deep, when, falls } of flakes) {
      const alpha = clamp((thick - when) * 10) * seen * mix(0.5, 0.2, deep);
      if (alpha <= 0) continue;
      const down = (y + (falls * t) / seconds) % 1;
      const across = x * 1.1 - 0.05 + 0.02 * Math.sin(2 * Math.PI * (down * 2 + x));
      const size = mix(7, 46, deep ** 3);
      g.globalAlpha = alpha;
      g.drawImage(flake, across * WIDTH - size / 2, mix(230, 650, down) * SCALE, size, size);
    }
    g.globalAlpha = 1;
  };

  // -- The areas' numbers and names on the map, each beside its own lights.
  const tags = places.map(({ chance, name }) => {
    const root = line(words, { left: '0', top: '0', transformOrigin: '50% 50%' });
    const number = line(root, {
      position: 'static',
      fontSize: '27px',
      letterSpacing: '-0.04em',
      color: BLUE,
    });
    number.textContent = `${String(chance)}%`;
    const where = line(root, {
      position: 'static',
      marginTop: '1px',
      fontSize: '14px',
      color: WHITE,
    });
    where.textContent = name.replace(/ area$/, '');
    const { width, height } = root.getBoundingClientRect();
    return { root, number, width, height };
  });
  /** One area alone is told on in its close-up; more of them wait for the camera to draw back. */
  const closeUp = toldAt < weatherFrom - 0.02;
  const tagsFrom = closeUp ? toldAt : weatherFrom + 0.75;
  interface Spot {
    readonly x: number;
    readonly y: number;
    /** How far around it its lights reach. */
    readonly reach: number;
  }
  const spotsAt = (t: number): Spot[] => {
    const aim = camera(t);
    const at = screenOf(aim);
    return near.map((one, i) => {
      const [x, y] = at(one.x, one.y);
      return { x, y, reach: 12 + Math.min(58, (1.3 * (spreads[i] ?? 0) * SCREEN.width) / aim.w) };
    });
  };
  /** The sides of its lights a tag may stand on, the plainer first. */
  const SIDES = [
    [1, 0],
    [-1, 0],
    [0, -1],
    [0, 1],
    [0.8, -0.8],
    [-0.8, -0.8],
    [0.8, 0.8],
    [-0.8, 0.8],
  ] as const;
  const tagBox = ({ x, y, reach }: Spot, tag: number, side: number): Box => {
    const [sx, sy] = SIDES[side] ?? SIDES[0];
    const { width, height } = tags[tag] ?? { width: 0, height: 0 };
    // Always whole inside what the apps leave clear.
    return boxAround(
      within(x + sx * (reach + width / 2), LEFT + width / 2, SAFE.rightBelow - width / 2),
      within(y + sy * (reach + height / 2), FLOOR - 26 + height / 2, SAFE.bottom - height / 2),
      width,
      height,
    );
  };
  /** The side each stands on, the same all the while: clear of each other and of every light. */
  const sides = ((): readonly number[] => {
    const start = closeUp ? tagsFrom : pullTo - 0.3;
    const views = [0, 0.2, 0.4, 0.6, 0.8, 1].map((s) => spotsAt(mix(start, endFrom, s)));
    const cost = (spots: readonly Spot[], chosen: readonly number[]): number => {
      const boxes = spots.map((spot, i) => tagBox(spot, i, chosen[i] ?? 0));
      let bad = 0;
      boxes.forEach((box, i) => {
        const roomy = { x0: box.x0 - 16, y0: box.y0 - 6, x1: box.x1 + 16, y1: box.y1 + 6 };
        boxes.forEach((other, j) => {
          if (j > i && meets(roomy, other)) bad += 4000;
        });
        spots.forEach(({ x, y, reach }, j) => {
          const own = j === i ? 0.7 : 1.8;
          if (meets(box, boxAround(x, y, own * reach, own * reach))) bad += 2000;
        });
      });
      return bad;
    };
    let best: readonly number[] = [];
    let least = Infinity;
    for (let n = 0; n < SIDES.length ** places.length; n++) {
      const chosen = places.map((_, i) => Math.floor(n / SIDES.length ** i) % SIDES.length);
      const total =
        views.reduce((sum, spots) => sum + cost(spots, chosen), 0) +
        chosen.reduce((sum, side) => sum + side, 0) * 3;
      if (total < least) [best, least] = [chosen, total];
    }
    return best;
  })();
  /** How far from its light a tag had to go to stay in the picture: far off, it is no one's. */
  const strayed = ({ x, y, reach }: Spot, { x0, y0, x1, y1 }: Box): number =>
    Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, y0 - y, y - y1)) - reach;
  /** How far a tag is from those before it: with no room between two, the later one is not there. */
  const roomFor = (spots: readonly Spot[], i: number): number => {
    const boxes = spots.slice(0, i + 1).map((spot, k) => tagBox(spot, k, sides[k] ?? 0));
    const own = boxes.pop();
    if (own === undefined) return 0;
    return Math.min(
      ...boxes.map((box) =>
        Math.max(own.x0 - box.x1, box.x0 - own.x1, own.y0 - box.y1, box.y0 - own.y1),
      ),
      9,
    );
  };
  /** Whether each tag stands whole, clear of the others and by its own light: 0 to 1. */
  const standing = (spots: readonly Spot[]): number[] =>
    spots.map((spot, i) => {
      const room = Math.min(
        spot.x,
        SCREEN.width - spot.x,
        spot.y - 284,
        600 - spot.y,
        2 * roomFor(spots, i),
        24 - strayed(spot, tagBox(spot, i, sides[i] ?? 0)),
      );
      return clamp(room / 10);
    });
  const wholeAll = standing(spotsAt(estimateFrom - 0.3)).every((one) => one === 1);
  const showTags = (t: number): void => {
    const spots = spotsAt(t);
    const each = standing(spots);
    // Once all of them stand there, they leave together.
    const least = wholeAll && t > estimateFrom - 0.3 ? Math.min(...each) : 1;
    const gone = smooth((t - endFrom + 0.2) / 0.15);
    tags.forEach(({ root, number }, i) => {
      const spot = spots[i];
      if (spot === undefined) return;
      const side = sides[i] ?? 0;
      const { x0, y0 } = tagBox(spot, i, side);
      const alpha =
        smooth((t - tagsFrom - i * 0.12) / 0.15) * (1 - gone) * Math.min(least, each[i] ?? 0);
      root.style.visibility = alpha > 0.004 ? 'visible' : 'hidden';
      const hit = swell(t - estimateFrom - 0.05 - i * 0.18);
      root.style.opacity = alpha.toFixed(3);
      root.style.textAlign = (SIDES[side]?.[0] ?? 0) < 0 ? 'right' : 'left';
      root.style.transform = `translate(${px(x0)}, ${px(y0)})`;
      number.style.color = glint(hit);
    });
  };

  // -- The words that stay: the day, and whose number it is.
  const day = line(words, { left: px(LEFT), top: '97px', fontSize: '16px', color: WHITE });
  day.textContent = `Tomorrow, ${job.day}`;
  const whose = line(words, {
    left: px(LEFT),
    top: '115px',
    fontSize: '13px',
    fontWeight: '500',
    color: GRAY,
  });
  whose.textContent = job.estimate;
  const head = { top: '134px', fontSize: '28px', letterSpacing: '-0.025em' };
  const title = written(words, [phrases[0]?.words ?? []], head);

  // -- Each area's number and place: one thing, that comes and goes whole.
  const BASE = 249;
  const asWord = (text: string): Word => ({ text, from: 0, to: 0 });
  const heroes = places.map((place, i) => {
    const said = saidOn(lineOf(place.from))
      .slice(i === 0 ? 1 : 0)
      .flatMap((phrase) => phrase.words);
    const after = said.slice(said.findIndex(({ text }) => text.includes('%')) + 1);
    const at = after.findIndex(({ text }) => /^(around|in|for)$/.test(text));
    const side = after.slice(0, at + 1);
    const where = after
      .slice(at + 1)
      // The sentence's own full stop goes: "D.C." keeps its.
      .map((word, w, all) =>
        w < all.length - 1 ? word : { ...word, text: word.text.replace(/\.$/, '') },
      );
    const hero = heroOf(words, [`${String(place.chance)}%`], {
      blue: true,
      baseline: BASE,
      most: 98,
      side: side[0]?.text === 'chance' ? side : [asWord('chance'), ...side],
    });
    // In one row, or its state in a second one, which the apps' buttons leave less room.
    const comma = where.findLastIndex(({ text }) => text.endsWith(','));
    const sizeFor = (rows: readonly Word[][]): number =>
      Math.min(
        26,
        ...rows.map(
          (row, r) => (100 * (r === 0 ? WIDE : WIDE_BELOW)) / widthOf(words, textOf(row), 100),
        ),
      );
    const one = [where];
    const rows =
      comma < 0 || sizeFor(one) > 21 ? one : [where.slice(0, comma + 1), where.slice(comma + 1)];
    written(hero.root, rows, { top: px(BASE + 8), fontSize: px(sizeFor(rows)) });
    return hero;
  });

  // -- What is coming, and its heaviest hours.
  const [forecast, heaviest] = saidOn(weatherId);
  const kinds = job.coming.split(' ');
  const coming = heroOf(words, kinds, { baseline: 248, most: 122, high: 126 });
  const inForecast = written(words, [(forecast?.words ?? []).slice(kinds.length)], {
    top: '258px',
    fontSize: '26px',
  });
  const heaviestFrom = written(
    words,
    [(heaviest?.words ?? []).filter((word) => word !== hours)],
    head,
  );
  // "2–6" with its "AM ET" beside it; "10 PM–3 AM" in two rows.
  const zone = /[A-Z]+$/.exec(job.heavy ?? '')?.[0] ?? '';
  const span = hours?.text.replace(/[.,]$/, '') ?? '';
  const [, short = '', half = ''] = /^(\d+–\d+) (AM|PM)$/.exec(span) ?? [];
  const heavy =
    short !== ''
      ? heroOf(words, [short], {
          baseline: 268,
          most: 124,
          small: 36,
          side: [asWord(half), asWord(zone)],
        })
      : heroOf(
          words,
          span.split('–').map((row, i) => (i === 0 ? `${row}–` : `${row} ${zone}`)),
          { baseline: 275, most: 124, high: 122 },
        );
  /** Hours that begin in the evening are not tomorrow's: the day is not over them. */
  const evening = /^\d+ (to \d+ )?PM/.test(job.heavy ?? '');

  const cards = cardLines.map((said, i) => {
    const from = said[0]?.from ?? 0;
    const next = cardLines[i + 1]?.[0]?.from ?? endFrom;
    const early = from < weatherFrom;
    return {
      from,
      until: leaveFor(early ? Math.min(next, weatherFrom) : next),
      show: cardOf(words, said, early ? BLUE : WHITE),
    };
  });

  // -- The end: one sentence that builds, and where it leads, as wide as the words may be.
  const address = 'snowlightmap.com';
  const leads: Written[][] = [];
  let addressFrom = endFrom + 1;
  for (const { words: said } of saidOn(endId)) {
    const there = said.find(({ text }) => text.includes(address));
    if (there === undefined) leads.push([...said]);
    else {
      addressFrom = there.from;
      leads.at(-1)?.push(...said.filter((w) => w !== there).map((w) => ({ ...w, late: true })));
    }
  }
  const endSize = Math.min(
    30,
    ...leads.map((row) => (100 * WIDE) / widthOf(words, textOf(row), 100)),
  );
  const endRows = leads.map((row, i) => ({
    from: row[0]?.from ?? endFrom,
    text: written(words, [row], { top: px(98 + i * endSize * 1.14), fontSize: px(endSize) }),
  }));
  const link = line(words, {
    left: px(LEFT),
    top: px(98 + leads.length * endSize * 1.14 + 8),
    letterSpacing: '-0.035em',
    fontSize: '100px',
  });
  link.textContent = address;
  link.style.fontSize = px((100 * WIDE) / link.getBoundingClientRect().width);

  const shade = g.createLinearGradient(0, 0, 0, FLOOR * SCALE);
  shade.addColorStop(0, '#000');
  shade.addColorStop(0.8, 'rgb(0 0 0 / 0.97)');
  shade.addColorStop(0.9, 'rgb(0 0 0 / 0.7)');
  shade.addColorStop(1, 'rgb(0 0 0 / 0)');

  const titleTo = leaveFor(toldAt);
  const forecastTo = heaviest === undefined ? weatherTo : leaveFor(heaviest.from);
  const estimateTo = leaveFor(estimateFrom);
  const tonight = leaveFor(weatherFrom);

  return async (t) => {
    const aim = camera(t);
    await street.draw(g, {
      ...lonLat(aim.x, aim.y),
      zoom: Math.min(CLOSEST, zoomOf(aim.w)),
      pitch: aim.pitch,
      bearing: aim.bearing,
    });
    drawDust(aim, t);
    drawLights(aim, t);
    drawSnow(t);
    g.fillStyle = shade;
    g.fillRect(0, 0, WIDTH, FLOOR * SCALE);

    const ending = t >= endFrom - 0.05;
    const dayless = ending || (evening && t >= tonight && t < weatherTo + OUT);
    day.style.visibility = dayless ? 'hidden' : 'visible';
    // The voice says it itself, large.
    whose.style.opacity = (1 - smooth((t - estimateTo) / OUT)).toFixed(3);
    title.show(1 - smooth((t - titleTo) / OUT));

    heroes.forEach((hero, i) => {
      const number = places[i]?.number ?? 0;
      // Gone by the time the camera is on its way to the next one's place.
      const next = places[i + 1]?.number;
      const until = next === undefined ? titleTo : Math.min(leaveFor(next), next - 0.55);
      // The first is there from the start: it is pressed in, and springs up as it is said.
      const pressed = smooth((t - number + 0.14) / 0.12) * (1 - smooth((t - number) / 0.16));
      const hit = swell(t - number + 0.03);
      if (i === 0) hero.show(stay(t, -1, until), pressed, hit);
      else hero.show(stay(t, number, until), landing(t, number), hit);
    });

    coming.show(stay(t, weatherFrom, forecastTo), landing(t, weatherFrom));
    inForecast.show(stay(t, weatherFrom, forecastTo));
    inForecast.say(t);
    heaviestFrom.show(heaviest === undefined ? 0 : stay(t, heaviest.from, weatherTo));
    heaviestFrom.say(t);
    if (hours === undefined) heavy.show(0, 0);
    else heavy.show(stay(t, hours.from, weatherTo), landing(t, hours.from));

    for (const { from, until, show } of cards) show(t, stay(t, from, until));
    showTags(t);

    for (const { from, text } of endRows) {
      const since = ending ? smooth((t - from + 0.05) / 0.16) : 0;
      text.show(since, 8 * (1 - since));
      text.say(t);
    }
    const there = smooth((t - addressFrom + 0.05) / 0.14);
    link.style.visibility = there > 0 ? 'visible' : 'hidden';
    link.style.opacity = there.toFixed(3);
    link.style.color = glint(swell(t - addressFrom));
  };
};
