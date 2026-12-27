/**
 * Lays the voice under a silent video, as loud as the apps play everything (-14 LUFS), so they
 * change nothing of it; and measures the sound a finished file really has.
 */
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { ffmpeg } from './ffmpeg.ts';
import { readSound } from './voice-sound.ts';
import type { Cut } from './voice-times.ts';

/** How loud the voice is to be, in LUFS, and how far off that it may end up. */
export const LOUD = -14;
export const LOUD_OFF = 0.5;
/** No true peak above this, in dB: AAC makes a sound a little taller than it was. */
export const PEAK = -1;
/** The sound comes in and goes out over this many seconds, too short to hear and no click. */
const IN = 0.004;
const OUT = 0.02;
/** How often the loudness is set right. */
const GOES = 6;

export interface Loudness {
  /** Integrated loudness, LUFS. */
  readonly lufs: number;
  /** The true peak, dB. */
  readonly peak: number;
}

/** What ffmpeg's ebur128 said, read from its summary. */
export function readLoudness(said: string): Loudness {
  const summary = said.slice(said.lastIndexOf('Integrated loudness:'));
  const lufs = Number(/\bI:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]);
  const peak = Number(/\bPeak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]);
  if (Number.isNaN(lufs) || Number.isNaN(peak)) throw new Error('the loudness does not read');
  return { lufs, peak };
}

export const loudnessOf = (file: string): Loudness =>
  readLoudness(ffmpeg(['-i', file, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-']));

/** How loud the first and the last thousandth of a second are, in dB: a click starts or ends high. */
export function edgesOf(file: string): { first: number; last: number } {
  const sound = readSound(file);
  const db = (part: Float32Array): number =>
    20 * Math.log10(part.reduce((most, value) => Math.max(most, Math.abs(value)), 1e-6));
  return { first: db(sound.subarray(0, 16)), last: db(sound.subarray(-16)) };
}

/** The sound of `cut` at `gain` dB, held under `ceiling` dB. */
function filterOf({ skip, seconds }: Cut, gain: number, ceiling: number): string {
  return [
    // Counted in samples, as voice-sound.ts reads it: an MP3's own clock starts a little later.
    'asetpts=N/SR/TB',
    `atrim=start=${String(skip)}`,
    'asetpts=PTS-STARTPTS',
    `volume=${gain.toFixed(2)}dB`,
    // Four times as fine, so the limiter sees the peaks between two samples too. Without
    // level=disabled it would turn the whole sound up again.
    'aresample=192000',
    `alimiter=limit=${(10 ** (ceiling / 20)).toFixed(4)}:level=disabled:attack=2:release=50`,
    'aresample=48000',
    'aformat=sample_fmts=fltp:channel_layouts=stereo',
    'apad',
    `atrim=duration=${String(seconds)}`,
    `afade=t=in:d=${String(IN)}`,
    `afade=t=out:st=${String(seconds - OUT)}:d=${String(OUT)}`,
  ].join(',');
}

/** `picture` (silent, H.264) with the part `cut` of `sound` under it, as `out`. */
export function layVoice(
  { picture, sound, cut }: { picture: string; sound: string; cut: Cut },
  out: string,
  folder: string,
): Loudness {
  if (!existsSync(sound)) throw new Error(`${sound} is not there`);
  const voice = join(folder, 'voice.m4a');
  let gain = 0;
  let ceiling = PEAK - 0.5;
  let is: Loudness = { lufs: -Infinity, peak: 0 };
  for (let go = 0; go < GOES; go++) {
    ffmpeg([
      ...['-i', sound, '-af', filterOf(cut, gain, ceiling)],
      ...['-c:a', 'aac', '-b:a', '192k', voice],
    ]);
    is = loudnessOf(voice);
    if (Math.abs(is.lufs - LOUD) <= 0.1 && is.peak < PEAK) break;
    gain += LOUD - is.lufs;
    if (is.peak >= PEAK) ceiling -= is.peak - PEAK + 0.2;
  }
  ffmpeg([
    ...['-i', picture, '-i', voice, '-map', '0:v', '-map', '1:a', '-c', 'copy'],
    ...['-t', String(cut.seconds), '-map_metadata', '-1', '-movflags', '+faststart', out],
  ]);
  rmSync(voice);
  return is;
}
