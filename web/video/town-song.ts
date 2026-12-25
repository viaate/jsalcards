/**
 * The second file of an "In this town" video: the song under her voice, the picture untouched. The
 * song is a file of whoever makes the video. It is named on the command line and never kept here.
 */
import { existsSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { ffmpeg } from './ffmpeg.ts';
import { loudnessOf } from './voice-mix.ts';
import type { Loudness } from './voice-mix.ts';

/** How much quieter the song is than its own file, in dB: with this one about 11 under her. */
const GAIN = -4;
/** It goes out over the last quarter of a second. */
const OUT = 0.25;
/** The voice's own loudness may rise by this much with the song under it. */
export const LOUDER = 1.2;

/** The song from its own start, a little quieter still while she speaks. */
const under = (seconds: number): string =>
  [
    `[1:a]atrim=0:${String(seconds)}`,
    'asetpts=PTS-STARTPTS',
    'aresample=48000',
    'aformat=channel_layouts=stereo',
    `volume=${String(GAIN)}dB`,
    `afade=t=out:st=${String(seconds - OUT)}:d=${String(OUT)}[m]`,
  ].join(',') + ';[m][k]sidechaincompress=threshold=0.04:ratio=2:attack=60:release=400:makeup=1[d]';

export interface Mixed {
  readonly out: string;
  /** The voice alone, the song as it lies under her, and both together. */
  readonly voice: Loudness;
  readonly song: Loudness;
  readonly both: Loudness;
}

/** `video` (H.264, her voice) with `song` under it, `seconds` long, as `out`. */
export function mixSong(
  { video, song, seconds }: { video: string; song: string; seconds: number },
  out: string,
  folder: string,
): Mixed {
  if (!existsSync(song)) throw new Error(`there is no song at ${song}`);
  const part = join(folder, 'with-song.mp4');
  const alone = join(folder, 'song.wav');
  const stereo = 'aresample=48000,aformat=channel_layouts=stereo';
  ffmpeg([
    ...['-i', video, '-i', song, '-filter_complex'],
    `[0:a]${stereo},asplit=2[v][k];${under(seconds)};` +
      '[v][d]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89:level=false,' +
      // As long as the picture, or an app that plays it again leaves a hole there.
      `apad=whole_dur=${String(seconds)},atrim=0:${String(seconds)}[a]`,
    ...['-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k'],
    ...['-map_metadata', '-1', '-movflags', '+faststart', part],
  ]);
  ffmpeg([
    ...['-i', video, '-i', song, '-filter_complex', `[0:a]${stereo}[k];${under(seconds)}`],
    ...['-map', '[d]', alone],
  ]);
  const mixed = { out, voice: loudnessOf(video), song: loudnessOf(alone), both: loudnessOf(part) };
  rmSync(alone);
  try {
    renameSync(part, out);
  } catch {
    // The folder may be on another disk.
    ffmpeg(['-i', part, '-c', 'copy', '-movflags', '+faststart', out]);
  }
  return mixed;
}

/** What is told of it, and why it is not to go out. */
export function toldOf({ voice, song, both }: Mixed): { line: string; wrong: string[] } {
  const wrong: string[] = [];
  if (both.lufs - voice.lufs > LOUDER) wrong.push('the song makes it too loud');
  if (both.peak >= -0.3) wrong.push(`with the song its peak is ${both.peak.toFixed(1)} dB`);
  if (voice.lufs - song.lufs < 8) wrong.push('the song is too loud under her');
  return {
    line:
      `with the song: ${both.lufs.toFixed(1)} LUFS, peak ${both.peak.toFixed(1)} dB; the song is ` +
      `${(voice.lufs - song.lufs).toFixed(1)} under her`,
    wrong,
  };
}
