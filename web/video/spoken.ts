/**
 * Makes a spoken video: `npm run video -- --kind why --story KEY` and `--kind ready`.
 *
 * The words come first (stories.json, or ready-words.ts over checked facts), then the voice says
 * them (voice/), then the captions and the picture follow the voice's own times (talk.ts).
 * docs/video.md has the options.
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { film } from './film.ts';
import { inOrder, placeNames, readyPost, readyScript, weatherOf } from './ready-words.ts';
import type { Ready } from './ready-words.ts';
import { lineTimes, phrases, readScript } from './script.ts';
import type { Phrase, Script } from './script.ts';
import { readSchools, tonight } from './site.ts';
import { mix } from './sound.ts';
import type { TalkJob } from './spoken-job.ts';
import { isOf, longDate, readTales, stateName, talePost, wrongWith } from './stories.ts';
import { FPS } from './story.ts';
import { ffmpeg, say } from './tools.ts';
import { elevenLabs } from './voice/elevenlabs.ts';
import { kokoro } from './voice/kokoro.ts';
import { PACED } from './voice/paced.ts';
import { speech } from './voice/voice.ts';
import type { Engine } from './voice/voice.ts';
import { momentText, shortDay } from './words.ts';

const here = import.meta.dirname;
const root = join(here, '../..');

/** Seconds: the picture before the first word, and after the last. */
const LEAD = 0.1;
const TAIL = 0.9;
/** A spoken video is 15 to 25 seconds, a little more or less with the voice. */
const LENGTH = { least: 13, most: 30 };
const MOST_BYTES = 12_000_000;
/** Where the street map's tiles come from (src/map/basemap/openfreemap.ts). */
const TILES = 'tiles.openfreemap.org';

const USAGE = `npm run video -- --kind why --story KEY | --list
npm run video -- --kind ready [--made-up]
npm run video -- --kind ready --check NOTE.json
  [--voice elevenlabs|kokoro|none] [--voice-id ID] [--model ID] [--speed 1] [--voices FOLDER]
  [--python PATH (Kokoro's)] [--music FILE] [--out FILE.mp4] [--stills 0,90] [--browsers N]
  [--chromium PATH (or CHROMIUM)]`;

/** What a job needs said and drawn, before the voice. */
interface Plan {
  readonly name: string;
  readonly script: Script;
  readonly job: (said: readonly Phrase[], seconds: number) => TalkJob;
  readonly hosts: readonly string[];
  readonly post: string;
  /** What goes in the note beside the video. */
  readonly note: Readonly<Record<string, unknown>>;
  /** Why the finished video may no longer go out, or null. */
  readonly stands: () => Promise<string | null>;
}

const cache = join(here, 'out/cache');

async function why(key: string): Promise<Plan> {
  const tale = readTales().find((one) => one.key === key);
  if (tale === undefined) throw new Error(`no story "${key}": --list names them`);
  const wrong = wrongWith(tale);
  if (wrong.length > 0) throw new Error(wrong.join('\n'));
  const { ids, names, district, districtNames, lngLat } = await readSchools(cache);
  const places = tale.schools.map((id) => {
    const at = ids.indexOf(id);
    if (at < 0) throw new Error(`the school directory has no ${id}`);
    const called = [names[at] ?? '', districtNames[district[at] ?? -1] ?? ''];
    if (!isOf(tale, called)) throw new Error(`${id} is ${called.join(', ')}, not ${tale.school}`);
    return { lon: lngLat[at * 2] ?? 0, lat: lngLat[at * 2 + 1] ?? 0 };
  });
  if (tale.place !== undefined) places.push({ lon: tale.place[0], lat: tale.place[1] });
  return {
    name: `why-${key}`,
    script: readScript(tale.lines),
    job: (said, seconds) => ({
      kind: 'why',
      seconds,
      phrases: said,
      dots: [...lngLat],
      reason: tale.reason,
      how: tale.how,
      school: tale.school,
      town: `${tale.town}, ${stateName(tale.state)}`,
      when: longDate(tale.date),
      places,
      visit: tale.visit === undefined ? null : tale.schools.indexOf(tale.visit),
    }),
    hosts: [TILES],
    post: talePost(tale),
    note: { story: key, made_up: false, sources: tale.sources.map(({ url }) => url) },
    stands: () => Promise.resolve(null),
  };
}

/** Asks the chance posts' own code (pipeline/snowlight/social/ready.py) what may be told now. */
async function facts(
  folder: string,
  madeUp: boolean,
  same: string | null,
): Promise<Ready | string> {
  const { files } = await readSchools(cache);
  copyFileSync(files.meta, join(folder, 'meta.json'));
  copyFileSync(files.points, join(folder, 'points.bin'));
  if (!madeUp) {
    const { predictions, closings } = await tonight();
    writeFileSync(join(folder, 'predictions.json'), predictions);
    writeFileSync(join(folder, 'closings.json'), closings);
  }
  const out = join(folder, same === null ? 'ready.json' : 'ready-again.json');
  const run = spawnSync(
    'uv',
    [
      ...['run', '--quiet', '--locked', 'python', '-m', 'snowlight.social.ready'],
      ...['--files', folder, '--root', root, '--out', out],
      ...(madeUp ? ['--made-up'] : []),
      ...(same === null ? [] : ['--same', same]),
    ],
    { cwd: join(root, 'pipeline'), encoding: 'utf8' },
  );
  if (run.error !== undefined) throw new Error('uv is not installed', { cause: run.error });
  const why = /no video: .*/.exec(run.stderr)?.[0];
  if (run.status === 3 && why !== undefined) return why;
  if (run.status !== 0) throw new Error(`the chances could not be read: ${run.stderr.slice(-600)}`);
  return JSON.parse(readFileSync(out, 'utf8')) as Ready;
}

async function ready(folder: string, madeUp: boolean): Promise<Plan | string> {
  const told = await facts(folder, madeUp, null);
  if (typeof told === 'string') return told;
  const areas = inOrder(told);
  const { lines, areaLines, weatherLine, endLine } = readyScript(told);
  const weather = weatherOf(areas, told.day);
  const { lngLat } = await readSchools(cache);
  const clock = momentText(told.predictions_at, areas[0]?.zone ?? 'America/New_York');
  return {
    name: `ready-${madeUp ? 'MADE-UP-' : ''}${told.day}`,
    script: readScript(lines),
    job: (said, seconds) => ({
      kind: 'ready',
      seconds,
      phrases: said,
      dots: [...lngLat],
      day: shortDay(told.day),
      estimate: `Our estimate at ${clock}`,
      coming: weather.coming,
      heavy: weather.heavy,
      places: areas.map((area, i) => {
        const { from, to } = lineTimes(said, areaLines[i] ?? 0);
        const number = said
          .filter(({ line }) => line === areaLines[i])
          .flatMap(({ words }) => words)
          .find(({ text }) => text.includes('%'));
        return {
          ...placeNames(area),
          chance: area.chance,
          outcome: area.outcome,
          from,
          number: number?.from ?? to,
          schools: area.schools,
        };
      }),
      weatherFrom: lineTimes(said, weatherLine).from,
      endFrom: lineTimes(said, endLine).from,
    }),
    hosts: [],
    post: madeUp ? '' : readyPost(told, clock),
    note: { made_up: madeUp, day: told.day, until: told.until, facts: told },
    stands: async () => {
      const again = await facts(folder, madeUp, join(folder, 'ready.json'));
      return typeof again === 'string' ? again : null;
    },
  };
}

/**
 * Whether the video of this note may still be posted: asked just before it is, of files read now.
 * Says why not and sets exit code 3, or says that it stands.
 */
async function check(folder: string, note: string): Promise<void> {
  const {
    made_up,
    until,
    facts: told,
  } = JSON.parse(readFileSync(note, 'utf8')) as {
    made_up?: unknown;
    until?: unknown;
    facts?: unknown;
  };
  const late = typeof until !== 'string' || !(Date.now() < Date.parse(until));
  let gone: string | null = null;
  if (made_up !== false) gone = 'no video: this one is made up';
  else if (late) gone = 'no video: its time is over';
  else {
    const before = join(folder, 'before.json');
    writeFileSync(before, JSON.stringify(told));
    const again = await facts(folder, false, before);
    if (typeof again === 'string') gone = again;
  }
  say(gone ?? 'it still stands: post it now');
  if (gone !== null) process.exitCode = 3;
}

/** Takes away a video and its note, so an older one is never mistaken for this run's. */
function forget(out: string): void {
  rmSync(out, { force: true });
  rmSync(out.replace(/\.mp4$/, '.json'), { force: true });
}

interface VoiceArgs {
  readonly voice: string;
  readonly 'voice-id'?: string | undefined;
  readonly model?: string | undefined;
  readonly speed?: string | undefined;
  readonly python?: string | undefined;
}

function engineOf({ voice, 'voice-id': id, model, speed, python }: VoiceArgs): Engine {
  const pace = speed === undefined ? {} : { speed: Number(speed) };
  if (pace.speed !== undefined && !(pace.speed >= 0.7 && pace.speed <= 1.2)) {
    throw new Error('--speed is 0.7 to 1.2');
  }
  if (voice === 'none') return PACED;
  if (voice === 'kokoro') {
    return kokoro({
      ...pace,
      ...(id === undefined ? {} : { voice: id }),
      ...(python === undefined ? {} : { python }),
    });
  }
  if (voice === 'elevenlabs') {
    if (id === undefined) throw new Error('--voice elevenlabs needs --voice-id');
    return elevenLabs({ voice: id, ...pace, ...(model === undefined ? {} : { model }) });
  }
  throw new Error('--voice is elevenlabs, kokoro or none');
}

export async function spoken(kind: 'why' | 'ready', argv: readonly string[]): Promise<void> {
  const { values: args } = parseArgs({
    args: [...argv],
    options: {
      kind: { type: 'string' },
      story: { type: 'string' },
      list: { type: 'boolean', default: false },
      check: { type: 'string' },
      'made-up': { type: 'boolean', default: false },
      voice: { type: 'string', default: 'kokoro' },
      'voice-id': { type: 'string' },
      model: { type: 'string' },
      speed: { type: 'string' },
      voices: { type: 'string', default: join(here, 'out/voices') },
      python: { type: 'string', default: process.env.KOKORO_PYTHON },
      music: { type: 'string' },
      out: { type: 'string' },
      stills: { type: 'string' },
      browsers: { type: 'string' },
      chromium: { type: 'string', default: process.env.CHROMIUM },
      help: { type: 'boolean', default: false },
    },
  });
  if (args.help) {
    say(USAGE);
    return;
  }
  if (args.list) {
    for (const { key, reason, school, share } of readTales()) {
      say(`${String(share).padStart(2)}  ${key}: ${reason} (${school})`);
    }
    return;
  }
  if (kind === 'why' && args.story === undefined) throw new Error(USAGE);
  if (!(args.out ?? '.mp4').endsWith('.mp4')) throw new Error('--out is a file that ends in .mp4');
  const browsers = Number(args.browsers ?? Math.max(1, Math.min(3, availableParallelism() - 1)));
  if (!Number.isInteger(browsers) || browsers < 1) throw new Error('--browsers is 1 or more');
  const engine = args.check === undefined ? engineOf(args) : PACED;
  ffmpeg(['-version']);
  const folder = mkdtempSync(join(tmpdir(), 'snowlight-spoken-'));
  process.once('exit', () => {
    rmSync(folder, { recursive: true, force: true });
  });

  if (args.check !== undefined) {
    if (kind !== 'ready') throw new Error('--check is for --kind ready');
    await check(folder, args.check);
    return;
  }
  if (kind === 'ready' && args.stills === undefined && !args['made-up']) {
    // First of all: whatever happens next, no video of an earlier run is left to be posted.
    const own = join(here, 'out');
    const old = existsSync(own) ? readdirSync(own) : [];
    for (const file of old) {
      if (/^ready-\d{4}-\d\d-\d\d\.mp4$/.test(file)) forget(join(own, file));
    }
    if (args.out !== undefined) forget(resolve(args.out));
  }
  const plan = kind === 'why' ? await why(args.story ?? '') : await ready(folder, args['made-up']);
  if (typeof plan === 'string') {
    // A calm evening is no failure: there is nothing to say, so nothing is made.
    say(plan);
    return;
  }
  const { key, file, words } = await speech(engine, plan.script.text, resolve(args.voices));
  // The voice starts at once: what it breathes before its first word is cut.
  const shift = LEAD - (words[0]?.start ?? 0);
  const said = phrases(plan.script, words, shift);
  const seconds = Math.ceil(((words.at(-1)?.end ?? 0) + shift + TAIL) * FPS) / FPS;
  if (seconds < LENGTH.least || seconds > LENGTH.most) {
    throw new Error(`it would be ${seconds.toFixed(1)} s long: change its words or --speed`);
  }
  const frames = Math.round(seconds * FPS);
  const stills = args.stills?.split(',').map(Number);
  if (stills?.some((n) => !Number.isInteger(n) || n < 0 || n >= frames) === true) {
    throw new Error(`--stills are frames from 0 to ${String(frames - 1)}`);
  }
  const out = resolve(args.out ?? join(here, 'out', `${plan.name}.mp4`));
  if (args['made-up'] && !out.includes('MADE-UP')) throw new Error('--out must say MADE-UP');
  // It has its own name only once it has passed every check, with its note beside it.
  const part = out.replace(/\.mp4$/, '.part.mp4');
  if (stills === undefined) forget(out);
  let sound: string | null = null;
  if (stills === undefined) {
    sound = join(folder, 'sound.wav');
    mix({ voice: file, lead: shift, seconds, music: args.music ?? null, out: sound });
  }
  await film({
    page: 'talk.html',
    job: plan.job(said, seconds),
    out: stills === undefined ? part : out,
    stills,
    browsers,
    chromium: args.chromium,
    hosts: plan.hosts,
    sound,
    mostBytes: MOST_BYTES,
    // The sound takes 160,000 of the bits a second; a tenth is kept free.
    rate: String(Math.floor((MOST_BYTES * 8 * 0.9) / seconds - 160_000)),
    told: (count) => `${plan.name}: ${seconds.toFixed(1)} s, ${String(count)} frames`,
  });
  if (stills !== undefined) return;
  const gone = await plan.stands();
  if (gone !== null) {
    // The evening moved on while it was drawn: a video of what is no longer so is not kept.
    rmSync(part, { force: true });
    say(gone);
    return;
  }
  if (process.exitCode !== undefined && process.exitCode !== 0) {
    say(`not finished: look at ${part}`);
    return;
  }
  mkdirSync(resolve(out, '..'), { recursive: true });
  renameSync(part, out);
  writeFileSync(
    out.replace(/\.mp4$/, '.json'),
    `${JSON.stringify(
      {
        kind,
        ...plan.note,
        post: plan.post,
        voice: { engine: engine.name, key, synthetic: engine.synthetic },
        music: args.music !== undefined,
        seconds,
      },
      null,
      1,
    )}\n`,
  );
  say(out);
}
