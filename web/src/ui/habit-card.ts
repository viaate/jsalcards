/**
 * The picture a student sends: how easily the school closes next to those nearby, as a story
 * (1080 x 1920) or for a group chat (1080 x 1350), drawn in the browser with the share card's own
 * type tools (ui/share-card.ts). The phrase as large as it goes in the night sky, the snowflake on
 * its place along the hill, and in the snow the two counts, large, under the days and winters they
 * come from, then the question and the site's name. A chat shows it about 250 points wide, so no
 * word is set under 42 pixels: that is 10 points there. No day stands on it: a habit does not go
 * stale overnight. Loaded with the press on "Show a friend", never with the page.
 */
import { habitCopy, ladder, message, pictureProof } from '../copy-habit';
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
  wrap,
} from './share-card';
import type { Face, Row } from './share-card';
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
  /** How much lower the hill is at both edges. */
  readonly drop: number;
  /** The phrase's largest size. */
  readonly big: number;
  readonly name: number;
  /** The largest snowflake's arm. */
  readonly arm: number;
  /** The two counts. */
  readonly count: number;
  readonly ask: number;
  /** From the hill's edge down to the places' marks, and between the parts in the snow. */
  readonly below: number;
  readonly gap: number;
}

const WIDTH = 1080;
/** A story's own bars cover its top 250 and bottom 260 pixels: no words there. */
export const PLANS: Readonly<Record<HabitKind, Plan>> = Object.freeze({
  story: {
    height: 1920,
    top: 262,
    bottom: 1650,
    drop: 40,
    big: 240,
    name: 58,
    arm: 178,
    count: 124,
    ask: 52,
    below: 42,
    gap: 66,
  },
  chat: {
    height: 1350,
    top: 84,
    bottom: 1270,
    drop: 34,
    big: 230,
    name: 58,
    arm: 172,
    count: 116,
    ask: 52,
    below: 40,
    gap: 62,
  },
});

const BIG: Row = row(700, 100, -0.045);
const NAME: Row = row(600, 100, -0.02);
const TITLE: Row = row(600, 100, -0.02);
const COUNT: Row = row(700, 100, -0.045);
const ENDS: Row = row(600, 40, -0.014);
const ASK: Row = row(700, 100, -0.035);
/** Geist's cap height, and the big phrase's line. */
const CAP = 0.71;
const LINE = 0.95;
/** The smallest words, and where the second count starts. */
const LEAST = 44;
const SECOND = 540;

/** Words that read as one stay on one line: "snow days", "no school". */
const TOGETHER =
  /(snow) (days?|globe)|(not) (cook)|(super|kinda) (strict)|(an) (igloo)|(on) (easy|hard|normal)|(no|have) (school)/giu;
function together(text: string): string {
  return text.replace(TOGETHER, (pair) => pair.replace(' ', '\u00a0'));
}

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
  const { height, drop } = plan;

  const say = (text: string, r: Row, size: number, x: number, y: number, color: string): void => {
    // Measured first: the face sets its own size on the context as it measures.
    const from = x + (read(text, r.w).left * size) / 100;
    const at = offsets(face, text, r.w, r.tr, r.ws);
    ctx.font = fontOf(size, r.w);
    ctx.fillStyle = color;
    graphemes(text).forEach((letter, i) => {
      ctx.fillText(letter, from + ((at[i] ?? 0) * size) / 100, y);
    });
  };
  const wide = (text: string, r: Row, size: number): number => (ink(read, text, r) * size) / 100;
  /** The largest size, stepping down, at which the text stands on `most` lines and `fine` holds. */
  const lines = (
    text: string,
    r: Row,
    largest: number,
    least: number,
    most: number,
    fine: (size: number, found: readonly string[]) => boolean = () => true,
  ): { size: number; lines: string[] } => {
    for (let size = largest; size > least; size -= 2) {
      const found = even(read, text, r, size, most);
      if (found !== null && fine(size, found)) return { size, lines: found };
    }
    // A word longer than the picture is broken, never run off it.
    const cut = (): string[] => wrap(text, RIGHT - LEFT, (line) => wide(line, r, least));
    return { size: least, lines: even(read, text, r, least, most + 1) ?? cut() };
  };

  // The snow's words from the bottom up: what they need says where the hill stands.
  const proof = pictureProof(whose, habit.none, habit.days, habit.home, habit.near, habit.winters);
  const said = together(proof.title);
  const oneLine = lines(said, TITLE, 48, LEAST, 1);
  const title = oneLine.lines.length === 1 ? oneLine : lines(said, TITLE, 48, LEAST, 2);
  /** One size for both counts, the largest at which each stays in its half. */
  const count = Math.min(
    ...proof.counts.map(
      ([text], i) =>
        lines(text, COUNT, plan.count, 60, 1, (size) =>
          i === 0
            ? LEFT + wide(text, COUNT, size) + 40 < SECOND
            : SECOND + wide(text, COUNT, size) < RIGHT,
        ).size,
    ),
  );
  const namesAt = plan.bottom - CAP * plan.ask - plan.gap;
  const countsAt = namesAt - CAP * LEAST - 26;
  const titleEnd = countsAt - CAP * count - 0.62 * plan.gap;
  const titleAt = titleEnd - (title.lines.length - 1) * title.size * 1.18;
  const endsAt = titleAt - CAP * title.size - plan.gap;
  const crest = endsAt - CAP * LEAST - 34 - plan.below - drop;

  // The night.
  const sky = ctx.createLinearGradient(0, 0, 0, crest);
  sky.addColorStop(0, look.sky[0]);
  sky.addColorStop(1, look.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, height);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // The words in the sky, laid out before the snowflake: it takes the room they leave.
  const named = lines(picture.name, NAME, plan.name, LEAST, 2);
  const nameAt = plan.top + CAP * named.size;
  const nameEnd = nameAt + (named.lines.length - 1) * named.size * 1.14;
  // The snowflake, on its place along the hill: the phrase leaves it most of its height, so a
  // school's place is seen at a glance whatever the phrase.
  const x = WIDTH * look.at;
  const ground = hillAt(x, WIDTH, crest, drop);
  const arm = plan.arm * look.size;
  const bigTop = nameEnd + 0.92 * plan.name;
  const endOf = (size: number, count: number): number =>
    bigTop + CAP * size + (count - 1) * size * LINE;
  const stands = (r: number, size: number, found: readonly string[]): boolean => {
    // No small word alone on a line, nor "with", which leans on the next.
    if (found.some((line) => line.length < 4 || line === 'with')) return false;
    const end = endOf(size, found.length);
    // The last line may end before the snowflake: then it stands up beside it.
    const clear = LEFT + wide(found.at(-1) ?? '', BIG, size) + 40;
    const tip = ground - r * STANDS;
    return tip > end + 0.17 * size + 28 || (x - r * REACH > clear && tip > end - 0.6 * size);
  };
  const big = lines(
    together(habitCopy.phrases[habit.tier][ladder(habit.part)] ?? ''),
    BIG,
    plan.big,
    90,
    4,
    (size, found) => stands(0.86 * arm, size, found),
  );
  const bigAt = bigTop + CAP * big.size;
  const bigEnd = endOf(big.size, big.lines.length);
  let r = arm;
  while (r > 60 && !stands(r, big.size, big.lines)) r -= 2;
  const cy = ground - r * (STANDS - 1);

  const widest = Math.max(...big.lines.map((text) => wide(text, BIG, big.size)));
  for (const flake of snowfall(look.falling)) {
    // None among the letters, where it would read as dirt, nor on the snowflake.
    const [fx, fy] = [flake.x * WIDTH, flake.y * (crest + drop)];
    const inWords =
      fx < LEFT + widest + 24 && fy > plan.top - 24 && fy < bigEnd + 0.2 * big.size + 24;
    if (inWords || Math.hypot(fx - x, fy - cy) < r * 1.15) continue;
    ctx.fillStyle = `rgba(255, 255, 255, ${String(0.18 + 0.42 * flake.size)})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 2 + 4.5 * flake.size, 0, 2 * Math.PI);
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
  const { below } = plan;
  for (const tier of TIERS) {
    const at = LOOKS[tier].at * WIDTH;
    const own = tier === habit.tier;
    ctx.fillStyle = own ? INK.own : INK.rest;
    ctx.beginPath();
    ctx.arc(at, hillAt(at, WIDTH, crest, drop) + below, own ? 18 : 10, 0, 2 * Math.PI);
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

  // In the snow: the ends of the scale, the days counted, the two counts, the question, the site.
  say(habitCopy.less, ENDS, LEAST, LEFT, endsAt, INK.small);
  say(habitCopy.more, ENDS, LEAST, RIGHT - wide(habitCopy.more, ENDS, LEAST), endsAt, INK.small);
  title.lines.forEach((text, i) => {
    say(text, TITLE, title.size, LEFT, titleAt + i * title.size * 1.18, INK.big);
  });
  proof.counts.forEach(([text, of], i) => {
    const from = i === 0 ? LEFT : SECOND;
    say(text, COUNT, count, from, countsAt, i === 0 ? INK.own : INK.big);
    say(of, ENDS, LEAST, from, namesAt, INK.small);
  });
  // The two on one line, clear of each other in whatever face the browser has.
  const site = RIGHT - wide(picture.host, NAME, 42);
  const asked = lines(habitCopy.ask, ASK, plan.ask, 42, 1, (size) => {
    return LEFT + wide(habitCopy.ask, ASK, size) + 28 < site;
  });
  say(habitCopy.ask, ASK, asked.size, LEFT, plan.bottom, INK.big);
  say(picture.host, NAME, 42, site, plan.bottom, INK.big);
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
