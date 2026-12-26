/**
 * Makes a spoken video: `npm run video -- --kind why --story KEY` and `--kind ready`.
 *
 * The words come first (stories.json, or ready-words.ts over checked facts). With --speak the
 * voice says them, once: it is paid for by the letter and kept (voice.ts). Then the captions and
 * the picture follow the times of her words (talk.ts). docs/video.md has the options.
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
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

import { STORM, stormClosings } from './closings.ts';
import { ffmpeg } from './ffmpeg.ts';
import { say, shoot } from './film.ts';
import { MADE_WRONG, MOST_BYTES, beside, linesOf, measure, sheet, wrongIn } from './look.ts';
import { lineTimes, phrases, readScript } from './phrases.ts';
import type { Phrase, Script } from './phrases.ts';
import { throughProxy } from './proxy.ts';
import { inOrder, placeNames, readyPost, readyScript, thatFit, weatherOf } from './ready-words.ts';
import type { Ready } from './ready-words.ts';
import { readSchools, tonight } from './site.ts';
import type { TalkJob } from './spoken-job.ts';
import { rehearsal, said, wrongSize, wrongText } from './spoken-voice.ts';
import type { Take } from './spoken-voice.ts';
import { isOf, longDate, readTales, stateName, talePost, wrongWith } from './stories.ts';
import type { Tale } from './stories.ts';
import { FPS } from './story.ts';
import type { School } from './story.ts';
import { outside } from './voice-net.ts';
import { keptVoice, speak } from './voice.ts';
import { closedWords, dayWords, momentText, numberText } from './words.ts';

const here = import.meta.dirname;
const root = join(here, '../..');

/** Where the street map's tiles come from (src/map/basemap/openfreemap.ts). */
export const TILES = 'tiles.openfreemap.org';

const USAGE = `npm run video -- --kind why --story KEY | --list
npm run video -- --kind ready [--made-up]
npm run video -- --kind ready --check NOTE.json
  each of them: --speak (she says the words: paid for by the letter, once; no video)
                --silent (a rehearsal without her: no letters, no sound)
  [--voices FOLDER] [--out FILE.mp4] [--stills 0,90 (PNG frames, no video)] [--browsers N]
  [--chromium PATH (or CHROMIUM)]`;

/** What a job needs said and drawn, before the voice. */
interface Plan {
  readonly name: string;
  readonly script: Script;
  readonly job: (shown: readonly Phrase[], seconds: number) => TalkJob;
  readonly hosts: readonly string[];
  readonly post: string;
  /** What goes in the note beside the video. */
  readonly note: Readonly<Record<string, unknown>>;
  /** Why the finished video may no longer go out, or null. */
  readonly stands: () => Promise<string | null>;
}

const cache = join(here, 'out/cache');

/** A story of stories.json that passes every check, with where its schools and all others are. */
export async function taleOf(
  key: string,
): Promise<{ tale: Tale; places: School[]; lngLat: Float64Array }> {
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
  return { tale, places, lngLat };
}

async function why(key: string): Promise<Plan> {
  const { tale, places, lngLat } = await taleOf(key);
  const closings = await stormClosings();
  return {
    name: `why-${key}`,
    script: readScript(tale.lines),
    job: (shown, seconds) => ({
      kind: 'why',
      story: key,
      seconds,
      phrases: shown,
      dots: [...lngLat],
      reason: tale.reason,
      how: tale.how,
      school: tale.school,
      town: `${tale.town}, ${stateName(tale.state)}`,
      when: longDate(tale.date),
      places,
      visit: tale.visit === undefined ? null : tale.schools.indexOf(tale.visit),
      closings,
      closed: closedWords(closings.length / 2, STORM.day),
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
  const found = await facts(folder, madeUp, null);
  if (typeof found === 'string') return found;
  const told = thatFit(found);
  // What must still stand when the film is made: the areas in it, and no other.
  const inIt = join(folder, 'told.json');
  writeFileSync(inIt, JSON.stringify(told));
  const areas = inOrder(told);
  const { lines, areaLines, weatherLine, heavy, endLine } = readyScript(told);
  const script = readScript(lines);
  const wrong = wrongText(script.text);
  if (wrong.length > 0) throw new Error(wrong.join('\n'));
  const weather = weatherOf(areas);
  const { lngLat } = await readSchools(cache);
  const clock = momentText(told.predictions_at, areas[0]?.zone ?? 'America/New_York');
  return {
    name: `ready-${madeUp ? 'MADE-UP-' : ''}${told.day}`,
    script,
    job: (shown, seconds) => ({
      kind: 'ready',
      seconds,
      phrases: shown,
      dots: [...lngLat],
      day: dayWords(told.day, 0),
      estimate: `Our estimate at ${clock}`,
      coming: weather.coming,
      heavy,
      places: areas.map((area, i) => {
        const { from, to } = lineTimes(shown, areaLines[i] ?? 0);
        const number = shown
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
      weatherFrom: lineTimes(shown, weatherLine).from,
      endFrom: lineTimes(shown, endLine).from,
    }),
    hosts: [],
    post: madeUp ? '' : readyPost(told, clock),
    note: { made_up: madeUp, day: told.day, until: told.until, facts: told },
    stands: async () => {
      const again = await facts(folder, madeUp, inIt);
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
    silent,
    until,
    facts: told,
  } = JSON.parse(readFileSync(note, 'utf8')) as {
    made_up?: unknown;
    silent?: unknown;
    until?: unknown;
    facts?: unknown;
  };
  const late = typeof until !== 'string' || !(Date.now() < Date.parse(until));
  let gone: string | null = null;
  if (made_up !== false) gone = 'no video: this one is made up';
  else if (silent !== false) gone = 'no video: this one is a rehearsal without a voice';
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

/** Takes away a video and what is beside it, so an older one is never mistaken for this run's. */
export function forget(out: string): void {
  for (const end of ['.mp4', '.part.mp4', '.json', '.jpg'])
    rmSync(beside(out, end), { force: true });
}

/** The voice of `plan`: hers, said before, or with `silent` the time she would take. */
function takeIn(folder: string, { script }: Plan, silent: boolean): Take {
  if (silent) return rehearsal(script.text);
  const kept = keptVoice(script.text, folder);
  if (kept === null) {
    throw new Error(
      'nobody has said these words yet: --speak has them said, --silent does without',
    );
  }
  return said(kept);
}

/** Says what is wrong with a voice, or to be looked at. */
export function tell({ wrong, look }: Pick<Take, 'wrong' | 'look'>): void {
  for (const line of look) say(`look: ${line}`);
  for (const line of wrong) say(`WRONG: ${line}`);
}

/** Has the words said, once, and shows when she says what. */
async function sayIt(folder: string, { name, script }: Plan): Promise<void> {
  const size = wrongSize(script.text);
  // Known before a letter is paid for.
  if (size.length > 0 && keptVoice(script.text, folder) === null) throw new Error(size.join('\n'));
  const spoken = await speak(script.text, folder, outside);
  const take = said(spoken);
  for (const { from, words } of phrases(script, take.words, take.cut.skip)) {
    say(`${from.toFixed(2).padStart(5)} s  ${words.map(({ text }) => text).join(' ')}`);
  }
  say(
    `${name}: ${spoken.sound}, the video is ${take.cut.seconds.toFixed(2)} s; ` +
      `${numberText(spoken.paid)} letters paid for`,
  );
  tell(take);
  if (take.wrong.length > 0) process.exitCode = MADE_WRONG;
}

export async function spoken(kind: 'why' | 'ready', argv: readonly string[]): Promise<void> {
  if (argv.includes('--speak')) throughProxy();
  const { values: args } = parseArgs({
    args: [...argv],
    options: {
      kind: { type: 'string' },
      story: { type: 'string' },
      list: { type: 'boolean', default: false },
      check: { type: 'string' },
      'made-up': { type: 'boolean', default: false },
      speak: { type: 'boolean', default: false },
      silent: { type: 'boolean', default: false },
      voices: { type: 'string', default: join(here, 'out/voices') },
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
  if (args.speak && args.silent) throw new Error('--speak and --silent are one or the other');
  if (!(args.out ?? '.mp4').endsWith('.mp4')) throw new Error('--out is a file that ends in .mp4');
  const browsers = Number(args.browsers ?? Math.max(1, Math.min(3, availableParallelism() - 1)));
  if (!Number.isInteger(browsers) || browsers < 1) throw new Error('--browsers is 1 or more');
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
  const voices = resolve(args.voices);
  if (args.speak) {
    await sayIt(voices, plan);
    return;
  }
  const { silent } = args;
  const stills = args.stills?.split(',').map(Number);
  const take = takeIn(voices, plan, silent);
  // Her pauses and her length are known before minutes of drawing.
  if (!silent && stills === undefined && take.wrong.length > 0) {
    throw new Error(take.wrong.join('\n'));
  }
  tell(take);
  const { sound, cut } = take;
  const { seconds } = cut;
  const shown = phrases(plan.script, take.words, cut.skip);
  const frames = Math.round(seconds * FPS);
  if (stills?.some((n) => !Number.isInteger(n) || n < 0 || n >= frames) === true) {
    throw new Error(`--stills are frames from 0 to ${String(frames - 1)}`);
  }
  const out = resolve(args.out ?? join(here, 'out', `${plan.name}${silent ? '-SILENT' : ''}.mp4`));
  if (args['made-up'] && !out.includes('MADE-UP')) throw new Error('--out must say MADE-UP');
  if (silent && !out.includes('SILENT')) throw new Error('--out must say SILENT');
  if (stills === undefined) forget(out);

  /** The file has its own name only once it has passed every check, with its note beside it. */
  const finish = async (part: string): Promise<void> => {
    const gone = await plan.stands();
    if (gone !== null) {
      // The evening moved on while it was drawn: a video of what is no longer so is not kept.
      rmSync(part, { force: true });
      say(gone);
      return;
    }
    const measured = await measure(part, frames, sound !== null);
    const lines = linesOf(measured);
    const wrong = wrongIn(measured);
    // A frame of every caption, a moment after its first word.
    const at = [0, ...shown.map(({ from }) => from + 0.2), (frames - 1) / FPS];
    sheet(part, [...new Set(at)], beside(out, '.jpg'));
    for (const line of lines) say(line);
    say(`look at ${beside(out, '.jpg')}`);
    if (wrong.length > 0) {
      tell({ wrong, look: [] });
      const whole = beside(out, '.part.mp4');
      renameSync(part, whole);
      say(`not finished: look at ${whole}`);
      process.exitCode = MADE_WRONG;
      return;
    }
    renameSync(part, out);
    const note = {
      kind,
      ...plan.note,
      silent,
      text: plan.script.text,
      post: silent ? '' : plan.post,
      seconds,
      bytes: measured.bytes,
      lines,
    };
    writeFileSync(beside(out, '.json'), `${JSON.stringify(note, null, 1)}\n`);
    say(out);
  };
  await shoot({
    page: 'talk.html',
    job: plan.job(shown, seconds),
    out,
    stills,
    browsers,
    chromium: args.chromium,
    hosts: plan.hosts,
    voice: sound === null ? null : { sound, cut },
    // As good as a storm's, as far as the apps' limit goes: a tenth of it is kept free.
    rate: String(Math.min(10_000_000, Math.floor((MOST_BYTES * 8 * 0.9) / seconds - 192_000))),
    trial: (count) => [0, Math.floor(count / 2), count - 1],
    told: (count) => `${plan.name}: ${seconds.toFixed(1)} s, ${String(count)} frames`,
    finish,
  });
}
