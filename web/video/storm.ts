/**
 * Makes a storm's video: `npm run video -- --day 2026-12-15 --place michigan`. Which places of a
 * day are worth one, `npm run reels` says (area.ts).
 *
 * Reads the site's own public files (the school directory, the time zones, the day's record),
 * works out the story (story.ts) and films it (film.ts) on a page of its own (stage.ts). With
 * --script the clock follows the voice (voice-plan.ts). Beside the video it leaves a sheet of its
 * frames and what was measured in it (look.ts). docs/video.md has the options.
 */
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { aimOf } from './aim.ts';
import { mayTurn } from './day.ts';
import type { Told } from './day.ts';
import type { Job } from './design.ts';
import { ffmpeg } from './ffmpeg.ts';
import { say, shoot } from './film.ts';
import { MADE_WRONG, beside, linesOf, measure, sheet, wrongIn } from './look.ts';
import type { Report, SheetFrame } from './look.ts';
import { openDay } from './open.ts';
import type { Opened } from './open.ts';
import { placeOf } from './place.ts';
import { isDay } from './record.ts';
import type { Script } from './script-check.ts';
import { toldScene } from './script-day.ts';
import { holdTo, planOf, scriptIn } from './script-run.ts';
import type { Drawn } from './stage.ts';
import { FPS, builds, oneByOne } from './story.ts';
import type { School } from './story.ts';
import type { Cut, Pair } from './voice-times.ts';
import { keptVoice } from './voice.ts';
import { isTold } from './when.ts';
import { WHYS, clockLetters, clockText, numberText } from './words.ts';

const here = import.meta.dirname;

/** The lower 48 from corner to corner. */
const COUNTRY: readonly School[] = [
  { lon: -124.8, lat: 49.4 },
  { lon: -66.9, lat: 24.5 },
];

/** How a video is asked for beside its place. */
interface Wish {
  readonly why: string;
  readonly bpm: number | null;
  readonly clock: readonly Pair[] | null;
  readonly seconds: number;
}

/** What the page needs to draw `place`'s day. */
function jobOf({ day, site, shapes }: Opened, told: Told, wish: Wish): Job {
  const { place, story, clock } = told;
  const name = day.record.day;
  if (!builds(story)) {
    const count = story.closed + story.late;
    const all = count === 1 ? 'the only school' : `all ${numberText(count)} schools`;
    throw new Error(
      `${all} in ${place.name} came on in the same minute, so there is nothing to build up: ` +
        'try a bigger place',
    );
  }
  if (told.dark > 0) {
    say(
      `${place.name}: the site's map had ${numberText(told.dark)} of these ` +
        `${numberText(told.lit.size)} schools dark at ${clockText(story.end)}, a gap in the ` +
        'reading (docs/video.md)',
    );
  }
  return {
    story: oneByOne(story),
    place: place.name,
    day: name,
    ...wish,
    zone: clockLetters(clock),
    aim: aimOf(place, story.schools, shapes),
    wide: place.slug === 'us' ? COUNTRY : null,
    dots: [...site.lngLat],
  };
}

const USAGE = `npm run video -- --day YYYY-MM-DD [--place us|michigan|great-lakes]
  [--bpm 120] [--why snow] [--seconds 10] [--browsers N] [--out FILE.mp4]
npm run video -- --script FILE.json (its day and place, told by its voice) [--why ...]
  [--keep (leave the file as it is when it was made from the same)]
  [--stills 0,90,180 (PNG frames beside the video's name, no video)]
  [--chromium PATH (or CHROMIUM; Playwright's own by default)]`;

/** A voice for the video: its file, the part of it that is heard, and when what is said. */
interface Voice {
  readonly sound: string;
  readonly cut: Cut;
  readonly said: readonly { readonly second: number; readonly words: string }[];
}

/** The video to make: what is on it, and the file it goes to. */
interface Film {
  readonly job: Job;
  readonly voice: Voice | null;
  readonly out: string;
}

const madeFrom = ({ job, voice }: Film): string => {
  const hash = createHash('sha256').update(JSON.stringify(job));
  if (voice !== null) hash.update(JSON.stringify(voice.cut)).update(readFileSync(voice.sound));
  return hash.digest('hex').slice(0, 16);
};

/** The report of `film` when its file is there whole and was made from the same. */
function madeBefore(film: Film): Report | null {
  try {
    const report = JSON.parse(readFileSync(beside(film.out, '.json'), 'utf8')) as Report;
    const same = report.made === madeFrom(film) && statSync(film.out).size === report.bytes;
    return same ? report : null;
  } catch {
    return null;
  }
}

function tell({ frames, lines, wrong }: Report): void {
  for (const { second, closed, late, words } of frames) {
    if (words === undefined) continue;
    const counts = `${numberText(closed)} closed, ${numberText(late)} late`;
    say(`${second.toFixed(2).padStart(5)} s  ${counts} as she says "${words}"`);
  }
  for (const line of lines) say(line);
  for (const line of wrong) say(`WRONG: ${line}`);
  if (wrong.length > 0) process.exitCode = MADE_WRONG;
}

/** How many frames of a video without a voice are on its sheet. */
const SHEET = 12;

/** Measures the finished `file` and draws its sheet; the report is written once it is in place. */
async function lookAt(film: Film, file: string, drawn: readonly Drawn[]): Promise<Report> {
  const { job, voice, out } = film;
  const end = drawn.length - 1;
  const shown = (second: number, words?: string): SheetFrame => {
    const frame = Math.min(end, Math.max(0, Math.round(second * FPS)));
    const { closed = 0, late = 0 } = drawn[frame] ?? {};
    return { second: frame / FPS, closed, late, ...(words === undefined ? {} : { words }) };
  };
  const [first, last] = [shown(0), shown(end / FPS)];
  const middle =
    voice === null
      ? Array.from({ length: SHEET - 2 }, (_, i) => shown((end * (i + 1)) / (SHEET - 1) / FPS))
      : voice.said.map(({ second, words }) => shown(second, words));
  const frames = [first, ...middle, last].sort((a, b) => a.second - b.second);
  const measured = await measure(file, drawn.length, voice !== null);
  const wrong = wrongIn(measured);
  for (const [name, { closed, late }] of Object.entries({ first, last })) {
    if (closed !== job.story.closed || late !== job.story.late) {
      wrong.push(
        `the ${name} frame counts ${numberText(closed)} closed and ${numberText(late)} late, not ` +
          `${numberText(job.story.closed)} and ${numberText(job.story.late)}`,
      );
    }
  }
  sheet(file, [...new Set(frames.map(({ second }) => second))], beside(out, '.jpg'));
  return {
    made: madeFrom(film),
    bytes: measured.bytes,
    place: job.place,
    day: job.day,
    first,
    last,
    frames,
    lines: linesOf(measured),
    wrong,
  };
}

async function draw(
  film: Film,
  options: {
    stills: readonly number[] | undefined;
    browsers: number;
    chromium: string | undefined;
  },
): Promise<void> {
  const { job, voice, out } = film;
  const { closed, late } = job.story;
  // The nearest view and the widest.
  const widest = job.clock?.[0]?.[0] ?? 1.4;
  const took = await shoot<Drawn>({
    ...options,
    page: 'index.html',
    job,
    hosts: [],
    voice,
    out,
    rate: '10M',
    trial: (frames) => [0, Math.min(frames - 1, Math.round(widest * FPS))],
    told: (frames) =>
      `${job.place}, ${job.day}: ${String(closed)} closed, ${String(late)} late; ` +
      `${String(frames)} frames`,
    async finish(part, drawn) {
      const report = await lookAt(film, part, drawn);
      renameSync(part, out);
      writeFileSync(beside(out, '.json'), `${JSON.stringify(report, null, 2)}\n`);
      tell(report);
      say(`look at ${beside(out, '.jpg')}`);
    },
  });
  const { stills } = options;
  say(
    `${stills === undefined ? out : `${String(stills.length)} pictures beside ${out}`} in ` +
      `${String(took)} s`,
  );
}

/** The voice of `script`, kept beside it (script-cli.ts speak), and the clock it gives the day. */
function voicedBy(
  script: Script,
  folder: string,
  opened: Opened,
  told: Told,
): { voice: Voice; clock: readonly Pair[]; seconds: number } {
  const held = holdTo(script, toldScene(opened, told));
  const { wrong } = held.result;
  if (wrong.length > 0) throw new Error(`the script is not right:\n${wrong.join('\n')}`);
  const spoken = keptVoice(script.text, folder);
  if (spoken === null)
    throw new Error('nobody has said this script yet: video/script-cli.ts speak');
  const plan = planOf(held, spoken);
  if (plan.wrong.length > 0) throw new Error(plan.wrong.join('\n'));
  const { cut, pairs, said } = plan;
  return {
    voice: { sound: spoken.sound, cut, said },
    clock: pairs,
    seconds: cut.seconds,
  };
}

export async function storm(argv: readonly string[]): Promise<void> {
  const { values: args } = parseArgs({
    args: [...argv],
    options: {
      kind: { type: 'string' },
      day: { type: 'string' },
      place: { type: 'string' },
      script: { type: 'string' },
      keep: { type: 'boolean', default: false },
      seconds: { type: 'string' },
      why: { type: 'string', default: 'weather' },
      bpm: { type: 'string' },
      out: { type: 'string' },
      browsers: { type: 'string' },
      stills: { type: 'string' },
      chromium: { type: 'string', default: process.env.CHROMIUM },
      help: { type: 'boolean', default: false },
    },
  });
  const script = args.script === undefined ? null : scriptIn(args.script);
  const name = script?.day ?? args.day;
  if (args.help || name === undefined || !isDay(name)) {
    say(USAGE);
    process.exitCode = args.help ? 0 : 1;
    return;
  }
  const own = [args.day, args.place, args.bpm, args.seconds];
  if (script !== null && own.some((given) => given !== undefined)) {
    throw new Error('with --script, the day, the place and the length come from it, and no beat');
  }
  const seconds = Number(args.seconds ?? 10);
  if (!(seconds >= 8 && seconds <= 15)) throw new Error('--seconds is 8 to 15');
  const bpm = args.bpm === undefined ? null : Number(args.bpm);
  if (bpm !== null && !(bpm >= 60 && bpm <= 200)) throw new Error('--bpm is 60 to 200');
  const browsers = Number(args.browsers ?? Math.max(1, Math.min(3, availableParallelism() - 1)));
  if (!Number.isInteger(browsers) || browsers < 1) throw new Error('--browsers is 1 or more');
  if (!(args.out ?? '.mp4').endsWith('.mp4')) throw new Error('--out is a file that ends in .mp4');
  if (!WHYS.includes(args.why)) throw new Error(`--why is one of ${WHYS.join(', ')}`);
  const stills = args.stills?.split(',').map(Number);
  // Asked for now, not after minutes of drawing.
  if (stills === undefined) ffmpeg(['-version']);
  const place = placeOf(script?.place ?? args.place ?? 'us');
  const opened = await openDay(name);
  const { record } = opened.day;
  const told = opened.day.tell(place);
  if (told === null) {
    throw new Error(
      `no school in ${place.name} was closed or late on ${name} ` +
        '(one that went remote does not count)',
    );
  }
  if (!isTold(record)) say(`${name} is not over yet: this is the record so far`);
  if (mayTurn(told, record.final)) {
    say(
      `${place.name} is mostly late starts, and many of those still close or go remote until ` +
        'about 9 AM: it is best made after that',
    );
  }
  const voiced =
    script === null || args.script === undefined
      ? { voice: null, clock: null, seconds }
      : voicedBy(script, dirname(resolve(args.script)), opened, told);
  const film: Film = {
    job: jobOf(opened, told, {
      why: args.why,
      bpm,
      clock: voiced.clock,
      seconds: voiced.seconds,
    }),
    voice: voiced.voice,
    out: resolve(args.out ?? join(here, 'out', `${name}-${place.slug}.mp4`)),
  };
  const frames = Math.round(film.job.seconds * FPS);
  if (stills?.some((frame) => !Number.isInteger(frame) || frame < 0 || frame >= frames) === true) {
    throw new Error(`--stills are frames from 0 to ${String(frames - 1)}`);
  }
  const before = args.keep && stills === undefined ? madeBefore(film) : null;
  if (before !== null) {
    say(`${film.out} is there already`);
    tell(before);
    return;
  }
  await draw(film, { stills, browsers, chromium: args.chromium });
}
