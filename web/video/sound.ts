/**
 * The sound of a spoken video: the voice at the loudness the apps play at, and under it, when a
 * file is given, quiet music that steps back while the voice speaks.
 */
import { ffmpeg } from './tools.ts';

/** How loud the voice is, and the highest its peaks go. */
const VOICE = 'loudnorm=I=-14:TP=-1.5:LRA=11';
/** How loud the music is before it steps back: well under the voice even on its own. */
const MUSIC = 'loudnorm=I=-26:TP=-6:LRA=7';

export interface Mix {
  readonly voice: string;
  /** Seconds before the voice's own start that are cut (`lead` under 0) or left silent. */
  readonly lead: number;
  readonly seconds: number;
  readonly music: string | null;
  readonly out: string;
}

/** What ffmpeg is told to mix `mix`: 48 kHz stereo, exactly as long as the video. */
export function mixArgs({ voice, lead, seconds, music, out }: Mix): string[] {
  const long = seconds.toFixed(3);
  const shift =
    lead < 0
      ? `atrim=start=${(-lead).toFixed(3)},asetpts=PTS-STARTPTS`
      : `adelay=${String(Math.round(lead * 1000))}:all=1`;
  const said = `[0:a]${shift},${VOICE},aresample=48000,aformat=channel_layouts=stereo,apad,atrim=end=${long}`;
  const graph =
    music === null
      ? `${said}[mix]`
      : [
          `${said},asplit=2[said][key]`,
          `[1:a]${MUSIC},aresample=48000,aformat=channel_layouts=stereo,atrim=end=${long},afade=t=in:d=0.3,afade=t=out:st=${(seconds - 0.8).toFixed(3)}:d=0.8[under]`,
          '[under][key]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=350[low]',
          '[said][low]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.84:level=0[mix]',
        ].join(';');
  return [
    ...['-i', voice],
    ...(music === null ? [] : ['-stream_loop', '-1', '-i', music]),
    ...['-filter_complex', graph, '-map', '[mix]', '-t', long, '-c:a', 'pcm_s16le', out],
  ];
}

export function mix(given: Mix): void {
  ffmpeg(mixArgs(given));
}
