/**
 * What a person, or an agent, looks at before a video goes out: a sheet of its frames, and what
 * is measured in the finished file.
 */
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

import { ffmpeg } from './ffmpeg.ts';
import { FPS } from './story.ts';
import { LOUD, LOUD_OFF, PEAK, edgesOf, loudnessOf } from './voice-mix.ts';
import { heardIn, longIn, loudness, readSound } from './voice-sound.ts';
import { MOST_GAP } from './voice-times.ts';
import { numberText } from './words.ts';

/** A video that stands still this long loses its viewer. */
const STILL_SECONDS = 0.5;
/** The apps take no more than this. */
export const MOST_BYTES = 20_000_000;
/** More frames than this share jumping back and forth is a flicker: 0.59 of one that had it, 0 of ten good ones. */
const MOST_FLICKER = 0.05;
/** A sound that starts or ends louder than this clicks, in dB. */
const CLICK = -30;
/** The voice starts on the first frame. */
const LATEST = 1.5 / FPS;

/** A frame's lights, as they were drawn. */
export interface SheetFrame {
  readonly second: number;
  readonly closed: number;
  readonly late: number;
  /** What the voice says there. */
  readonly words?: string;
}

/** What stands beside a finished video, for `--keep`, the evening's run (reels.ts) and a person. */
export interface Report {
  /** What the video was made from. */
  readonly made: string;
  readonly bytes: number;
  readonly place: string;
  readonly day: string;
  /** What the first and the last frame count. */
  readonly first: SheetFrame;
  readonly last: SheetFrame;
  /** The frames of the sheet, in its order. */
  readonly frames: readonly SheetFrame[];
  /** The measured file in words, and why it is not to go out. */
  readonly lines: readonly string[];
  readonly wrong: readonly string[];
}

/** The file `out` has beside it: ".json" the report, ".jpg" the sheet. */
export const beside = (out: string, end: string): string => out.replace(/\.mp4$/, end);

/**
 * The report of the video `out` when it is there whole, was made from the same (`made`) and nothing
 * was wrong with it. One that flickered, say, is drawn again.
 */
export function madeBefore(out: string, made: string): Report | null {
  try {
    const report = JSON.parse(readFileSync(beside(out, '.json'), 'utf8')) as Report;
    const same = report.made === made && statSync(out).size === report.bytes;
    return same && report.wrong.length === 0 ? report : null;
  } catch {
    return null;
  }
}

/** How the video command ends when the file is there and something in it is wrong; 1 is no file. */
export const MADE_WRONG = 2;

/** What is measured in a finished file. */
export interface Measured {
  readonly seconds: number;
  readonly bytes: number;
  /** The longest time nothing moves. */
  readonly still: number;
  /** The share of the frames that jump back and forth. */
  readonly flicker: number;
  readonly sound: {
    readonly lufs: number;
    readonly peak: number;
    /** When the voice is first and last heard, and its pauses longer than half a second. */
    readonly from: number;
    readonly to: number;
    readonly gaps: readonly { readonly from: number; readonly to: number }[];
    readonly edges: { readonly first: number; readonly last: number };
  } | null;
}

/** The map under the words, small: the number over it is told anew in every frame. */
const MAP = 'crop=1080:1100:0:820';
const WIDTH = 540;
const HEIGHT = 550;

/**
 * The share of the frames that are more unlike the ones beside them than those are to each other,
 * as when two browsers draw in turn and not the same: what only moves changes more in two frames
 * than in one. Holds three small gray frames at a time.
 */
export class Flicker {
  readonly #last: Uint8Array[] = [];
  #between = 0;
  #seen = 0;
  #jumps = 0;

  add(frame: Uint8Array): void {
    const [before, middle] = [this.#last.at(-2), this.#last.at(-1)];
    const near = middle === undefined ? 0 : unlike(middle, frame);
    if (before !== undefined) {
      this.#seen++;
      if ((this.#between + near) / 2 > Math.max(unlike(before, frame), 1e-3)) this.#jumps++;
    }
    this.#between = near;
    this.#last.push(frame);
    if (this.#last.length > 2) this.#last.shift();
  }

  get share(): number {
    return this.#seen === 0 ? 0 : this.#jumps / this.#seen;
  }
}

function unlike(a: Uint8Array, b: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
  return sum / a.length;
}

async function flickerOf(file: string): Promise<number> {
  const small = `${MAP},scale=${String(WIDTH)}:${String(HEIGHT)}`;
  const args = ['-v', 'error', '-i', file, '-vf', small];
  const run = spawn('ffmpeg', [...args, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const flicker = new Flicker();
  const size = WIDTH * HEIGHT;
  let frame = new Uint8Array(size);
  let filled = 0;
  for await (const chunk of run.stdout as AsyncIterable<Buffer>) {
    for (let at = 0; at < chunk.length;) {
      const part = chunk.subarray(at, at + size - filled);
      frame.set(part, filled);
      at += part.length;
      filled += part.length;
      if (filled < size) continue;
      flicker.add(frame);
      frame = new Uint8Array(size);
      filled = 0;
    }
  }
  return flicker.share;
}

/** The longest time nothing moves in `file`, from what ffmpeg's freezedetect said. */
export function stillIn(said: string, seconds: number): number {
  const starts = [...said.matchAll(/freeze_start: ([\d.]+)/g)].map(([, at]) => Number(at));
  const ends = [...said.matchAll(/freeze_end: ([\d.]+)/g)].map(([, at]) => Number(at));
  return Math.max(0, ...starts.map((start, i) => (ends[i] ?? seconds) - start));
}

export async function measure(file: string, frames: number, voiced: boolean): Promise<Measured> {
  const seconds = frames / FPS;
  const said = ffmpeg(['-i', file, '-vf', 'freezedetect=n=0.0001:d=0.05', '-f', 'null', '-']);
  const heard = voiced ? heardIn(loudness(readSound(file))) : null;
  return {
    seconds,
    bytes: statSync(file).size,
    still: stillIn(said, seconds),
    flicker: await flickerOf(file),
    sound:
      heard === null
        ? null
        : {
            ...loudnessOf(file),
            from: heard.from,
            to: heard.to,
            gaps: longIn(heard),
            edges: edgesOf(file),
          },
  };
}

/** How long a video may run on after her last word, at the least and at the most. */
const AFTER = [0.1, 0.35] as const;

/** Why a file is not to go out. */
export function wrongIn(
  { seconds, bytes, still, flicker, sound }: Measured,
  [least, most]: readonly [number, number] = AFTER,
): string[] {
  const wrong: string[] = [];
  if (still >= STILL_SECONDS) wrong.push(`nothing moves for ${still.toFixed(2)} s`);
  if (flicker > MOST_FLICKER) {
    wrong.push(`${String(Math.round(flicker * 100))}% of the frames flicker`);
  }
  if (bytes > MOST_BYTES) {
    wrong.push(`${numberText(bytes)} bytes is more than ${numberText(MOST_BYTES)}`);
  }
  if (sound === null) return wrong;
  if (Math.abs(sound.lufs - LOUD) > LOUD_OFF) {
    wrong.push(`the voice has ${sound.lufs.toFixed(1)} LUFS, not ${String(LOUD)}`);
  }
  if (sound.peak >= PEAK) wrong.push(`its peak is ${sound.peak.toFixed(1)} dB`);
  if (sound.from > LATEST) wrong.push(`the voice starts only at ${sound.from.toFixed(2)} s`);
  const after = seconds - sound.to;
  if (after < least || after > most) {
    wrong.push(
      `the video ends ${after.toFixed(2)} s after her last word, not ${String(least)} to ${String(most)}`,
    );
  }
  const { first, last } = sound.edges;
  if (Math.max(first, last) > CLICK) wrong.push('the sound starts or ends with a click');
  for (const { from, to } of sound.gaps) {
    if (to - from > MOST_GAP) {
      wrong.push(`a pause of ${(to - from).toFixed(2)} s at ${from.toFixed(1)} s`);
    }
  }
  return wrong;
}

/** The measured file in a few lines. */
export function linesOf({ seconds, bytes, still, flicker, sound }: Measured): string[] {
  const lines = [
    `${seconds.toFixed(2)} s, ${(bytes / 1e6).toFixed(1)} MB; the longest still moment ` +
      `${still.toFixed(2)} s; ${String(Math.round(flicker * 100))}% of the frames flicker`,
  ];
  if (sound === null) return [...lines, 'no sound'];
  const { lufs, peak, from, to, gaps, edges } = sound;
  const pauses = gaps.map((gap) => `${(gap.to - gap.from).toFixed(2)} s at ${gap.from.toFixed(1)}`);
  lines.push(
    `voice: ${lufs.toFixed(1)} LUFS, peak ${peak.toFixed(1)} dB, heard from ${from.toFixed(2)} to ` +
      `${to.toFixed(2)} s, starts at ${edges.first.toFixed(0)} dB and ends at ${edges.last.toFixed(0)}`,
    `pauses over half a second: ${pauses.length === 0 ? 'none' : pauses.join(', ')}`,
  );
  return lines;
}

const ACROSS = 6;

/** A picture of the frames at these seconds, side by side, in order. */
export function sheet(file: string, at: readonly number[], out: string): void {
  const chosen = at.map((second) => `eq(n,${String(Math.round(second * FPS))})`).join('+');
  const rows = Math.ceil(at.length / ACROSS);
  ffmpeg([
    ...['-i', file, '-frames:v', '1', '-q:v', '3', '-vf'],
    `select='${chosen}',scale=360:-2,tile=${String(ACROSS)}x${String(rows)}:padding=8:color=gray`,
    out,
  ]);
}
