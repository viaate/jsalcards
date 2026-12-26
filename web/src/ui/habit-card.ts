/**
 * The picture a student sends: how easily the school closes next to those nearby, as a story
 * (1080 x 1920) or for a group chat (1080 x 1080), drawn in the browser with the share card's own
 * type tools (ui/share-card.ts). The phrase as large as it goes in the night sky, the snowflake on
 * its place along the hill, and in the snow the counts, the winters they come from, the question
 * and the site's name. No day stands on it: a habit does not go stale overnight. Loaded with the
 * press on "Show a friend", never with the page.
 */
import { habitCopy, ladder, message, proof, winters } from '../copy-habit';
import type { Whose } from '../copy-habit';
import type { Habit } from '../data/habit';
import {
  GAP,
  INK,
  LOOKS,
  REACH,
  SNOW,
  STANDS,
  TIERS,
  flakeArms,
  hillAt,
  snowfall,
} from './habit-art';
import {
  LEFT,
  RIGHT,
  canvasFace,
  even,
  fontOf,
  fontsReady,
  graphemes,
  ink,
  offsets,
  reader,
  row,
} from './share-card';
import type { Face, Row } from './share-card';
import { drawMark } from './share-card-art';
import { canShareFile, save } from './share-cards';

export type HabitKind = 'story' | 'chat';
export type HabitOutcome = 'shared' | 'saved' | 'imageSaved' | 'cancelled' | 'failed';

export interface HabitPicture {
  readonly id: string;
  readonly name: string;
  readonly whose: Whose;
  readonly habit: Habit;
  /** The site's name as the picture ends with it. */
  readonly host: string;
}

interface Plan {
  readonly height: number;
  /** The first line's cap top, and the last line's baseline. */
  readonly top: number;
  readonly bottom: number;
  readonly crest: number;
  readonly drop: number;
  /** The phrase's largest size and the room its lines have. */
  readonly big: number;
  readonly room: number;
  readonly name: number;
  readonly arm: number;
  readonly proof: number;
  readonly ask: number;
}

const WIDTH = 1080;
/** A story's own bars cover its top 250 and bottom 260 pixels: no words there. */
export const PLANS: Readonly<Record<HabitKind, Plan>> = Object.freeze({
  story: {
    height: 1920,
    top: 262,
    bottom: 1650,
    crest: 1130,
    drop: 40,
    big: 236,
    room: 600,
    name: 56,
    arm: 250,
    proof: 58,
    ask: 76,
  },
  chat: {
    height: 1080,
    top: 84,
    bottom: 1000,
    crest: 652,
    drop: 34,
    big: 176,
    room: 330,
    name: 46,
    arm: 170,
    proof: 44,
    ask: 54,
  },
});

const BIG: Row = row(700, 100, -0.045);
const NAME: Row = row(600, 100, -0.02);
const PROOF: Row = row(600, 100, -0.022);
const SMALL: Row = row(500, 40, -0.012);
const ENDS: Row = row(600, 40, -0.014);
const ASK: Row = row(700, 100, -0.035);
/** Geist's cap height, and the big phrase's line. */
const CAP = 0.71;
const LINE = 0.95;

/** Draws the picture on a 2D context of its size. */
export function drawHabit(
  ctx: CanvasRenderingContext2D,
  picture: HabitPicture,
  kind: HabitKind,
  face: Face,
): void {
  const { habit, whose } = picture;
  const plan = PLANS[kind];
  const look = LOOKS[habit.tier];
  const read = reader(face);
  const { height, crest, drop } = plan;

  const say = (text: string, r: Row, size: number, x: number, y: number, color: string): void => {
    ctx.font = fontOf(size, r.w);
    ctx.fillStyle = color;
    const from = x + (read(text, r.w).left * size) / 100;
    const at = offsets(face, text, r.w, r.tr, r.ws);
    graphemes(text).forEach((letter, i) => {
      ctx.fillText(letter, from + ((at[i] ?? 0) * size) / 100, y);
    });
  };
  const wide = (text: string, r: Row, size: number): number => (ink(read, text, r) * size) / 100;
  /** The largest size, stepping down, at which the text stands on `most` lines within `room`. */
  const lines = (
    text: string,
    r: Row,
    largest: number,
    least: number,
    most: number,
    room = Infinity,
  ): { size: number; lines: string[] } => {
    for (let size = largest; size > least; size -= 2) {
      const found = even(read, text, r, size, most);
      if (found !== null && found.length * size * LINE <= room) return { size, lines: found };
    }
    return { size: least, lines: even(read, text, r, least, most + 1) ?? [text] };
  };

  // The night.
  const sky = ctx.createLinearGradient(0, 0, 0, crest);
  sky.addColorStop(0, look.sky[0]);
  sky.addColorStop(1, look.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, height);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // The words in the sky, laid out before the snowflake: it takes the room they leave.
  const named = lines(picture.name, NAME, plan.name, 40, 2);
  const nameAt = plan.top + CAP * named.size;
  const nameEnd = nameAt + (named.lines.length - 1) * named.size * 1.14;
  const big = lines(
    habitCopy.phrases[habit.tier][ladder(habit.part)] ?? '',
    BIG,
    plan.big,
    90,
    4,
    plan.room,
  );
  const bigAt = nameEnd + 0.62 * plan.name + CAP * big.size;
  const bigEnd = bigAt + (big.lines.length - 1) * big.size * LINE;

  // The snowflake, on its place along the hill.
  const x = WIDTH * look.at;
  const ground = hillAt(x, WIDTH, crest, drop);
  // The last line may end before the snowflake: then it may stand up beside it.
  const clear = LEFT + wide(big.lines.at(-1) ?? '', BIG, big.size) + 40;
  const free = (r: number): boolean =>
    ground - r * STANDS > bigEnd + 0.17 * big.size + 24 ||
    (x - r * REACH > clear && ground - r * STANDS > bigEnd - big.size * 0.7);
  let r = plan.arm * look.size;
  while (r > 60 && !free(r)) r -= 2;
  const cy = ground - r * (STANDS - 1);

  for (const flake of snowfall(look.falling)) {
    ctx.fillStyle = `rgba(255, 255, 255, ${String(0.18 + 0.42 * flake.size)})`;
    ctx.beginPath();
    ctx.arc(flake.x * WIDTH, flake.y * (crest + drop), 2 + 4.5 * flake.size, 0, 2 * Math.PI);
    ctx.fill();
  }

  const light = ctx.createRadialGradient(x, cy, 0, x, cy, r * 2.1);
  light.addColorStop(0, `${look.glow}73`);
  light.addColorStop(0.45, `${look.glow}21`);
  light.addColorStop(1, `${look.glow}00`);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, WIDTH, height);

  const curve = (lift: number, down: boolean): void => {
    ctx.beginPath();
    ctx.moveTo(0, crest + drop - lift);
    ctx.quadraticCurveTo(WIDTH / 2, crest - drop - lift, WIDTH, crest + drop - lift);
    ctx.lineTo(WIDTH, down ? height : 0);
    ctx.lineTo(0, down ? height : 0);
    ctx.closePath();
  };
  ctx.save();
  curve(GAP * r, false);
  ctx.clip();
  ctx.fillStyle = look.flake;
  ctx.shadowColor = `${look.glow}99`;
  ctx.shadowBlur = r * 0.22;
  ctx.beginPath();
  for (const arm of flakeArms(r)) {
    arm.forEach(([a, b], i) => {
      if (i === 0) ctx.moveTo(x + a, cy + b);
      else ctx.lineTo(x + a, cy + b);
    });
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();

  // The snow, and the five places along it.
  const snow = ctx.createLinearGradient(0, crest, 0, height);
  snow.addColorStop(0, SNOW[0]);
  snow.addColorStop(0.4, SNOW[1]);
  snow.addColorStop(1, SNOW[2]);
  ctx.fillStyle = snow;
  curve(0, true);
  ctx.fill();
  const below = kind === 'story' ? 42 : 34;
  for (const tier of TIERS) {
    const at = LOOKS[tier].at * WIDTH;
    const own = tier === habit.tier;
    ctx.fillStyle = own ? INK.own : INK.rest;
    ctx.beginPath();
    ctx.arc(at, hillAt(at, WIDTH, crest, drop) + below, own ? 17 : 9, 0, 2 * Math.PI);
    ctx.fill();
  }

  // The name first, then the phrase over everything.
  named.lines.forEach((text, i) => {
    say(
      text,
      NAME,
      named.size,
      LEFT,
      nameAt + i * named.size * 1.14,
      habit.tier === 5 ? '#ffffff' : '#c3d0dc',
    );
  });
  big.lines.forEach((text, i) => {
    say(text, BIG, big.size, LEFT, bigAt + i * big.size * LINE, '#ffffff');
  });

  // In the snow: the ends of the scale, the counts, the winters, the question, the site.
  const endsAt = crest + drop + below + (kind === 'story' ? 62 : 46);
  say(habitCopy.less, ENDS, 40, LEFT, endsAt, INK.small);
  say(habitCopy.more, ENDS, 40, RIGHT - wide(habitCopy.more, ENDS, 40), endsAt, INK.small);

  const counted = lines(
    proof(whose, habit.none, habit.days, habit.home, habit.near),
    PROOF,
    plan.proof,
    40,
    3,
  );
  const step = counted.size * 1.22;
  let y = endsAt + (kind === 'story' ? 66 : 34) + CAP * counted.size;
  for (const text of counted.lines) {
    say(text, PROOF, counted.size, LEFT, y, INK.big);
    y += step;
  }
  say(winters(habit.winters), SMALL, 40, LEFT, y - step + (kind === 'story' ? 66 : 54), INK.small);

  const { bottom } = plan;
  const hostWide = wide(picture.host, NAME, 40);
  const u = 40 / 21;
  if (kind === 'story') {
    say(habitCopy.ask, ASK, plan.ask, LEFT, bottom - 74, INK.own);
    drawMark(ctx, LEFT - 0.5 * u, bottom - 21 * u + 2, u, INK.big);
    say(picture.host, NAME, 40, LEFT + 24 * u + 14, bottom, INK.big);
  } else {
    say(habitCopy.ask, ASK, plan.ask, LEFT, bottom, INK.own);
    say(picture.host, NAME, 40, RIGHT - hostWide, bottom, INK.big);
  }
}

export async function renderHabit(picture: HabitPicture, kind: HabitKind): Promise<Blob> {
  await fontsReady(picture.name + habitCopy.ask);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = PLANS[kind].height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (ctx === null) throw new Error('habit card: no 2D canvas');
  drawHabit(ctx, picture, kind, canvasFace(ctx));
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error('habit card: no PNG'));
      else resolve(blob);
    }, 'image/png');
  });
}

export interface HabitSharer {
  /** Makes both pictures ahead of a tap. */
  prepare(): void;
  share(kind: HabitKind): Promise<HabitOutcome>;
}

export function createHabitSharer(
  source: Omit<HabitPicture, 'host'> & { readonly url: () => string | null },
): HabitSharer {
  const made = new Map<HabitKind, Promise<Blob>>();
  const picture: HabitPicture = { ...source, host: location.host.replace(/^www\./u, '') };
  let queue: Promise<unknown> = Promise.resolve();
  const make = (kind: HabitKind): Promise<Blob> => {
    const found = made.get(kind);
    if (found !== undefined) return found;
    const blob = queue.then(() => renderHabit(picture, kind));
    queue = blob.catch(() => undefined);
    made.set(kind, blob);
    blob.catch(() => made.delete(kind));
    return blob;
  };
  return {
    prepare() {
      void make('story');
      void make('chat');
    },
    async share(kind) {
      const url = source.url();
      let blob: Blob;
      try {
        blob = await make(kind);
      } catch {
        return 'failed';
      }
      const file = new File([blob], `snowlight-${source.id}-${kind}.png`, { type: 'image/png' });
      const text = message(source.habit.tier, source.whose, source.name);
      if (canShareFile(file)) {
        try {
          await navigator.share({ files: [file], text, ...(url === null ? {} : { url }) });
          return 'shared';
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
        }
      }
      save(blob, file.name);
      if (url === null) return 'imageSaved';
      try {
        await navigator.clipboard.writeText(url);
        return 'saved';
      } catch {
        return 'imageSaved';
      }
    },
  };
}
