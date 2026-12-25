/**
 * Makes an "In this town" video: `npm run video -- --kind town --story KEY`.
 *
 * The words, the bar of each shot and the text of the post are the story's own block "inThisTown"
 * in stories.json (town-words.ts). Her one take is laid on the song's bars (town-voice.ts), the line
 * all of them end on follows it (town-night.ts), the picture is cut on the bars (looks/town-look.ts),
 * and beside the video stand its thumbnail, its caption and, with --song, the same video with the
 * song under her. docs/video.md has the rest.
 */
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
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
import { phrases } from './phrases.ts';
import { throughProxy } from './proxy.ts';
import { rehearsal } from './spoken-voice.ts';
import { TILES, forget, taleOf, tell } from './spoken.ts';
import type { TownJob } from './spoken-job.ts';
import { stateName } from './stories.ts';
import { FPS } from './story.ts';
import { layNight } from './town-night.ts';
import type { Night } from './town-night.ts';
import { mixSong, toldOf } from './town-song.ts';
import { cutAt, lengthOf, shotsOf } from './town-time.ts';
import { END, layTake, paced } from './town-voice.ts';
import type { Laid } from './town-voice.ts';
import { captionsOf, readNight, readTown, townCaption, wrongTown } from './town-words.ts';
import type { Caption, Told, Town } from './town-words.ts';
import { outside } from './voice-net.ts';
import { wordsOf } from './voice-times.ts';
import { keptVoice, speak } from './voice.ts';
import { closedWords, numberText } from './words.ts';

const here = import.meta.dirname;

/** How evenly she reads these, 0 to 1: flat, as if it were normal. */
const STEADY = 0.75;

const USAGE = `npm run video -- --kind town --story KEY
  --silent   without her: her usual pace, no letters, no sound
  --speak    she says it, once: paid for by the letter; prints when she says what; no video
  --times    only prints the bars, the cuts and her times
  --song FILE        also makes NAME-with-song.mp4
  --mix VIDEO.mp4    only that, for a video that is there: with --song
  --thumbnail "School closed by / *85* / *chickens*" --at SECONDS   only the thumbnail
  --block FILE.json  the words of this file instead of the story's own
  [--voices FOLDER] [--out FILE.mp4] [--stills 0,90] [--browsers N] [--chromium PATH]`;

/** Seconds, as the timetable has them. */
const s = (seconds: number): string => seconds.toFixed(2).padStart(5);

/** When every line is said, and how it lies on its bar. */
function timetable(told: Told, laid: Laid, seconds: number, captions: readonly Caption[]): void {
  const shots = shotsOf(told.lines, seconds);
  laid.lines.forEach(({ from, to }, i) => {
    const { bar = 0, stay = false } = told.lines[i] ?? {};
    const scene = shots.find((shot) => shot.lines.includes(i))?.scene ?? 'play';
    const pause = (laid.lines[i + 1]?.from ?? seconds) - to;
    const words = captions
      .filter(({ line }) => line === i)
      .map((one) => one.words.map(({ text }) => text).join(' '))
      .join(' | ');
    say(
      `bar ${bar.toFixed(2).padStart(5)}  ${stay ? ' stays  ' : `cut${s(cutAt(bar))}`}  said ${s(from)} to ${s(to)}, ` +
        `then ${pause.toFixed(2)} s  [${scene}]  ${words}`,
    );
  });
  say(
    `${String(shots.length)} shots, ${seconds.toFixed(2)} s, ${String(Math.round(seconds * FPS))} frames, ` +
      `read ${String(Math.abs(Math.round((laid.tempo - 1) * 1000)) / 10)}% ${laid.tempo < 1 ? 'slower' : 'faster'}, ` +
      `${String(told.script.text.length)} letters, ${String(told.script.spoken.length)} words`,
  );
}

/** The same for the line that follows the story, and how long all of it is. */
function nightTable(night: Night, last: number): void {
  const { from, said, seconds, captions } = night;
  const words = captions.map((one) => one.words.map(({ text }) => text).join(' ')).join(' | ');
  say(
    `then the line all share: ${said.from.toFixed(2)} s, ${(said.from - last).toFixed(2)} s after her last word\n` +
      `           cut${s(from)}  said ${s(said.from)} to ${s(said.to)}, ` +
      `then ${(seconds - said.to).toFixed(2)} s  [night]  ${words}\n` +
      `${seconds.toFixed(2)} s, ${String(Math.round(seconds * FPS))} frames with it`,
  );
}

export async function town(argv: readonly string[]): Promise<void> {
  if (argv.includes('--speak')) throughProxy();
  const { values: args } = parseArgs({
    args: [...argv],
    options: {
      kind: { type: 'string' },
      story: { type: 'string' },
      block: { type: 'string' },
      speak: { type: 'boolean', default: false },
      silent: { type: 'boolean', default: false },
      times: { type: 'boolean', default: false },
      song: { type: 'string' },
      mix: { type: 'string' },
      thumbnail: { type: 'string' },
      at: { type: 'string' },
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
  ffmpeg(['-version']);
  const folder = mkdtempSync(join(tmpdir(), 'snowlight-town-'));
  process.once('exit', () => {
    rmSync(folder, { recursive: true, force: true });
  });
  const song = args.song === undefined ? null : resolve(args.song);
  if (song !== null && !existsSync(song)) throw new Error(`there is no song at ${song}`);
  /** The video with the song, beside the one without. */
  const withSong = (video: string, seconds: number, file: string): void => {
    const mixed = mixSong({ video, song: file, seconds }, beside(video, '-with-song.mp4'), folder);
    const { line, wrong } = toldOf(mixed);
    say(line);
    tell({ wrong, look: [] });
    if (wrong.length > 0) process.exitCode = MADE_WRONG;
    say(mixed.out);
  };
  if (args.mix !== undefined) {
    if (song === null) throw new Error('--mix needs --song FILE');
    const video = resolve(args.mix);
    if (!video.endsWith('.mp4') || !existsSync(video)) throw new Error(`no video at ${video}`);
    const length = /Duration: (\d+):(\d+):([\d.]+)/.exec(
      ffmpeg(['-i', video, '-map', '0:v', '-c', 'copy', '-f', 'null', '-']),
    );
    const [, h = 0, m = 0, sec = 0] = (length ?? []).map(Number);
    withSong(video, h * 3600 + m * 60 + sec, song);
    return;
  }
  if (args.story === undefined) throw new Error(USAGE);
  if (args.speak && args.silent) throw new Error('--speak and --silent are one or the other');
  if (!(args.out ?? '.mp4').endsWith('.mp4')) throw new Error('--out is a file that ends in .mp4');
  const browsers = Number(args.browsers ?? Math.max(1, Math.min(3, availableParallelism() - 1)));
  if (!Number.isInteger(browsers) || browsers < 1) throw new Error('--browsers is 1 or more');

  const { tale, places, lngLat } = await taleOf(args.story);
  const block =
    args.block === undefined
      ? tale.inThisTown
      : (JSON.parse(readFileSync(args.block, 'utf8')) as Town);
  if (block === undefined) throw new Error(`${tale.key} has no "inThisTown" block in stories.json`);
  const wrong = wrongTown(tale, block);
  if (wrong.length > 0) throw new Error(wrong.join('\n'));
  const told = readTown(block);
  const { text } = told.script;
  /** The story's own: the line that follows it makes the video longer (`whole`). */
  const seconds = lengthOf(block.bars);
  const follows = block.nightBefore === false ? null : readNight().script.text;
  const cuts = shotsOf(told.lines, seconds).map(({ from }) => from);
  const shownOf = (laid: Laid): { shown: ReturnType<typeof phrases>; captions: Caption[] } => {
    const shown = phrases(told.script, laid.words);
    return { shown, captions: captionsOf(shown, told.hot, cuts, seconds) };
  };

  const voices = resolve(args.voices);
  /** Her pace with no sound. */
  const trial = (): Laid => {
    const { words, cut } = rehearsal(text);
    const heard = { from: 0, to: cut.over, silences: [] };
    return paced(words, heard, told.ends, told.lines, seconds, block.pace);
  };
  let kept = keptVoice(text, voices);
  if (args.speak && kept === null) {
    // Known before a letter is paid for.
    const before = trial();
    if (before.wrong.length > 0) {
      timetable(told, before, seconds, shownOf(before).captions);
      throw new Error(`nothing is asked for yet:\n${before.wrong.join('\n')}`);
    }
    kept = await speak(text, voices, outside, { steady: STEADY });
    say(`${kept.sound}; ${numberText(kept.paid)} letters paid for`);
  }
  // One take for all the stories: paid for once, and never again.
  let shared = follows === null ? null : keptVoice(follows, voices);
  if (args.speak && follows !== null && shared === null) {
    shared = await speak(follows, voices, outside, { steady: STEADY });
    say(`${shared.sound}; ${numberText(shared.paid)} letters paid for`);
  }
  const unsaid = kept === null || (follows !== null && shared === null);
  if (unsaid && !args.silent && !args.times) {
    throw new Error(
      'nobody has said these words yet: --speak has them said, --silent does without',
    );
  }
  const taken =
    kept === null || args.silent
      ? { ...trial(), sound: null }
      : layTake(
          kept.sound,
          wordsOf(kept.letters),
          told.ends,
          told.lines,
          seconds,
          folder,
          block.pace,
        );
  const { shown, captions } = shownOf(taken);
  timetable(told, taken, seconds, captions);
  tell(taken);
  const last = taken.lines.at(-1) ?? { from: 0, to: 0 };
  const before = { bars: block.bars, last, sound: taken.sound };
  const night = follows === null ? null : layNight(before, shared, folder);
  if (night !== null) {
    nightTable(night, last.to);
    tell({ wrong: night.wrong, look: [] });
  }
  const { seconds: whole, said: end, sound } = night ?? { seconds, said: last, sound: taken.sound };
  const frames = Math.round(whole * FPS);
  const isWrong = taken.wrong.length + (night?.wrong.length ?? 0) > 0;
  if (args.speak || args.times) {
    if (isWrong) process.exitCode = MADE_WRONG;
    return;
  }

  const stills = args.stills?.split(',').map(Number);
  if (stills?.some((n) => !Number.isInteger(n) || n < 0 || n >= frames) === true) {
    throw new Error(`--stills are frames from 0 to ${String(frames - 1)}`);
  }
  const only = args.thumbnail !== undefined;
  if (stills === undefined && !only && isWrong) {
    throw new Error('not drawn: put right what is wrong above');
  }
  const out = resolve(
    args.out ?? join(here, 'out', `town-${tale.key}${args.silent ? '-SILENT' : ''}.mp4`),
  );
  if (args.silent && !only && !out.includes('SILENT')) throw new Error('--out must say SILENT');

  const closings = await stormClosings();
  const job: TownJob = {
    kind: 'town',
    story: tale.key,
    seconds: whole,
    bars: block.bars,
    lines: told.lines,
    phrases: shown,
    captions,
    night,
    dots: [...lngLat],
    town: tale.town,
    state: stateName(tale.state),
    how: tale.how,
    places,
    visit: tale.visit === undefined ? null : tale.schools.indexOf(tale.visit),
    closings,
    closed: closedWords(closings.length / 2, STORM.day),
    thumbnail: null,
  };
  const film = {
    page: 'talk.html',
    out,
    browsers,
    chromium: args.chromium,
    hosts: [TILES],
    rate: String(Math.min(10_000_000, Math.floor((MOST_BYTES * 8 * 0.9) / whole - 192_000))),
    trial: (count: number) => [0, Math.floor(count / 2), count - 1],
    told: (count: number) =>
      `${tale.key}, in this town: ${whole.toFixed(2)} s, ${String(count)} frames`,
  };
  /** The still of `at` under `words`, as NAME-thumbnail.png. */
  const thumbnail = async (words: string, at: number): Promise<void> => {
    const frame = Math.min(frames - 1, Math.max(0, Math.round(at * FPS)));
    const own = join(folder, 'thumb.mp4');
    await shoot({
      ...film,
      out: own,
      job: { ...job, thumbnail: words },
      stills: [frame],
      browsers: 1,
      voice: null,
      trial: () => [],
      finish: () => Promise.resolve(),
    });
    const name = beside(out, '-thumbnail.png');
    copyFileSync(beside(own, `-${String(frame).padStart(3, '0')}.png`), name);
    say(name);
  };
  if (args.thumbnail !== undefined) {
    const at = Number(args.at ?? block.thumbnail?.at ?? 0);
    if (!(at >= 0 && at < whole)) throw new Error('--at is a second of the video');
    await thumbnail(args.thumbnail, at);
    return;
  }

  if (stills === undefined) forget(out);
  const finish = async (part: string): Promise<void> => {
    const measured = await measure(part, frames, sound !== null);
    const lines = linesOf(measured);
    const bad = wrongIn(measured, [END[0] - 0.06, END[1] + 0.05]);
    // A frame of every caption, a moment after its first word.
    const written = [...captions, ...(night?.captions ?? [])];
    const at = [0, ...written.map(({ from }) => from + 0.1), (frames - 1) / FPS];
    sheet(part, [...new Set(at)], beside(out, '.jpg'));
    for (const line of lines) say(line);
    say(`look at ${beside(out, '.jpg')}`);
    if (bad.length > 0) {
      tell({ wrong: bad, look: [] });
      const whole = beside(out, '.part.mp4');
      renameSync(part, whole);
      say(`not finished: look at ${whole}`);
      process.exitCode = MADE_WRONG;
      return;
    }
    renameSync(part, out);
    const post = block.caption === undefined ? '' : townCaption(tale, block.caption);
    const note = {
      kind: 'town',
      story: tale.key,
      made_up: false,
      sources: tale.sources.map(({ url }) => url),
      silent: args.silent,
      text: follows === null ? text : `${text} ${follows}`,
      post: args.silent ? '' : post,
      seconds: whole,
      bytes: measured.bytes,
      lines,
    };
    writeFileSync(beside(out, '.json'), `${JSON.stringify(note, null, 1)}\n`);
    if (post !== '') writeFileSync(beside(out, '-caption.txt'), post);
    say(out);
    if (song !== null && sound !== null) withSong(out, whole, song);
  };
  await shoot({
    ...film,
    job,
    stills,
    voice: sound === null ? null : { sound, cut: { skip: 0, seconds: whole, over: end.to } },
    finish,
  });
  if (stills === undefined && existsSync(out) && block.thumbnail !== undefined) {
    await thumbnail(block.thumbnail.words, block.thumbnail.at);
  }
}
