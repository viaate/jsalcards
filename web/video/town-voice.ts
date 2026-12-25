/**
 * Her voice on the song's bars. She says the whole text in one take; it is cut at the silences
 * between its lines, never inside a word, and each line is laid where its shot begins. When a line
 * would run into the next one's shot the whole take is read a little faster, evenly; what is left
 * over moves the next line, and is told. A block may set the pause before a line itself, and have the
 * take read a little slower where the bars leave her too much silence.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ffmpeg } from './ffmpeg.ts';
import { LEAD, cutAt } from './town-time.ts';
import type { Line } from './town-time.ts';
import type { Heard } from './voice-sound.ts';
import { heardIn, loudness, readSound } from './voice-sound.ts';
import { LONG_GAP, MOST_GAP } from './voice-times.ts';
import type { Stretch, Word } from './voice-times.ts';

/** A take may be read this much faster: more is heard. */
export const FASTEST = 1.08;
/** A line starts this long after its cut, so the picture is there first; the first one at once. */
export const LAG = 0.03;
/** The least time between two lines, when one runs late. */
const BREATH = 0.12;
/** Two frames: nobody sees her words run over a cut by this much. */
const NOTHING = 0.07;
/** They may run over it by this much, and no more. */
const OVER = 0.3;
/** A pause this long is made shorter where the line after its own cut can wait; the last line longer. */
const WAITS = 0.32;
const LAST_WAITS = 0.64;
/** The last word is over this long before the video's end, at the most and at the least. */
export const END = [0.08, 0.6] as const;
/** A silence shorter than this is inside a word or between two run together. */
const SILENCE = 0.05;

/** A part of the take: what is heard of it, and when that is in the video. */
export interface Piece extends Stretch {
  readonly at: number;
}

export interface Laid {
  readonly tempo: number;
  readonly pieces: readonly Piece[];
  /** Every word, in seconds of the video. */
  readonly words: readonly Word[];
  /** When each line is said. */
  readonly lines: readonly Stretch[];
  readonly wrong: readonly string[];
  readonly look: readonly string[];
}

/** Where the take can be cut: between the last word of each line and the next one. */
function seams(words: readonly Word[], heard: Heard, ends: readonly number[]): (Stretch | null)[] {
  return ends.slice(0, -1).map((last) => {
    const [before, after] = [words[last], words[last + 1]];
    if (before === undefined || after === undefined) throw new Error('a line has no words');
    if (heard.silences.length === 0) return { from: before.end, to: after.start };
    // The letters' times may be a little off: the silence itself is what counts.
    const mid = (before.end + after.start) / 2;
    const near = heard.silences
      .filter(
        ({ from, to }) =>
          to - from >= SILENCE &&
          from > before.start &&
          to < after.end &&
          from < mid + 0.25 &&
          to > mid - 0.25,
      )
      .sort((a, b) => b.to - b.from - (a.to - a.from))[0];
    return near ?? null;
  });
}

/**
 * The lines on their bars. `words` and `heard` are the take's own, `ends` the last word of each
 * line. `tempo` is only told; both are given as they are at that tempo.
 */
export function layOut(
  words: readonly Word[],
  heard: Heard,
  ends: readonly number[],
  lines: readonly Line[],
  seconds: number,
  tempo = 1,
): Laid {
  const [wrong, look]: [string[], string[]] = [[], []];
  const between = seams(words, heard, ends);
  // Lines she says without a breath between them stay one piece.
  const pieces: { first: number; last: number; from: number; to: number }[] = [];
  lines.forEach((_, i) => {
    const seam = i === 0 ? null : (between[i - 1] ?? null);
    const last = pieces.at(-1);
    const to = between[i]?.from ?? (i === lines.length - 1 ? heard.to : NaN);
    if (last !== undefined && seam === null) {
      last.last = i;
      last.to = to;
      look.push(`she takes no breath before line ${String(i + 1)}: it stays with the one before`);
    } else pieces.push({ first: i, last: i, from: seam?.to ?? heard.from, to });
  });
  const cut = (i: number): number => cutAt(lines[i]?.bar ?? 0);
  const at: number[] = [];
  pieces.forEach(({ first }, k) => {
    const before = pieces[k - 1];
    const free = before === undefined ? 0 : (at[k - 1] ?? 0) + before.to - before.from + BREATH;
    const after = lines[first]?.after;
    if (first > 0 && after !== undefined) {
      const early = lines[first]?.stay === true ? 0 : cut(first) - LEAD;
      at.push(Math.max(early, free - BREATH + after));
    } else at.push(first === 0 ? 0 : Math.max(cut(first) + LAG, free));
  });
  // From the last one back, and again: a pause too long is shared out, as far as a line can wait.
  const waited = pieces.map(() => 0);
  for (let go = 0; go < 4; go++) {
    for (let k = pieces.length - 1; k > 0; k--) {
      const [before, piece] = [pieces[k - 1], pieces[k]];
      if (before === undefined || piece === undefined) continue;
      if (lines[piece.first]?.after !== undefined) continue;
      const isLast = k === pieces.length - 1;
      const start = at[k] ?? 0;
      const over = start + piece.to - piece.from;
      const hole = (isLast ? seconds : (at[k + 1] ?? 0)) - over;
      const gap = start - (at[k - 1] ?? 0) - (before.to - before.from);
      const wait = Math.min(
        hole - (isLast ? END[1] - 0.15 : MOST_GAP - 0.1),
        (isLast ? LAST_WAITS : WAITS) - (waited[k] ?? 0),
        MOST_GAP - 0.05 - gap,
        isLast ? Infinity : cut(piece.last + 1) - over,
      );
      if (wait <= 0) continue;
      at[k] = start + wait;
      waited[k] = (waited[k] ?? 0) + wait;
    }
  }
  const placed: Word[] = [];
  const said = lines.map((_, i): Stretch => {
    const k = pieces.findIndex(({ first, last }) => i >= first && i <= last);
    const { from = 0, to = 0, last = 0 } = pieces[k] ?? {};
    const shift = (at[k] ?? 0) - from;
    const mine = words.slice(i === 0 ? 0 : (ends[i - 1] ?? 0) + 1, (ends[i] ?? 0) + 1);
    for (const { word, start, end } of mine) {
      // The times of the letters start a little before the sound and go on a little after it.
      placed.push({
        word,
        start: Math.max(start, from) + shift,
        end: Math.max(start, Math.min(end, to)) + shift,
      });
    }
    return {
      from: placed.at(-mine.length)?.start ?? 0,
      to: i === last ? to + shift : (placed.at(-1)?.end ?? 0),
    };
  });

  const named = (i: number): string => `line ${String(i + 1)}`;
  said.forEach(({ from, to }, i) => {
    const next = said[i + 1];
    const cutHere = cut(i);
    const early = lines[i]?.after === undefined ? NOTHING : LEAD + 1e-6;
    if (i > 0 && lines[i]?.stay !== true && from < cutHere - early) {
      wrong.push(`${named(i)} starts ${(cutHere - from).toFixed(2)} s before its shot`);
    }
    if (next === undefined) {
      const left = seconds - to;
      if (left < END[0]) {
        wrong.push(`she is not done by the end: ${(END[0] - left).toFixed(2)} s too long`);
      } else if (left > END[1]) {
        wrong.push(`her last word is over ${left.toFixed(2)} s before the end: start it later`);
      }
      return;
    }
    const pause = next.from - to;
    const line = `a pause of ${pause.toFixed(2)} s after ${named(i)}`;
    if (pause > MOST_GAP + 1e-6) wrong.push(`${line}: move a line's bar`);
    else if (pause > LONG_GAP) look.push(line);
    if (lines[i + 1]?.stay === true) return;
    const over = to - cut(i + 1);
    if (over > NOTHING) {
      (over > OVER ? wrong : look).push(
        `${named(i)} runs ${over.toFixed(2)} s into the next shot: fewer words, or a later bar there`,
      );
    }
  });
  // A pause inside a line is hers: too long, and the words have to change.
  for (const { from, to } of heard.silences) {
    const piece = pieces.findIndex((one) => from > one.from && to < one.to);
    if (piece < 0 || to - from <= LONG_GAP) continue;
    const when = (at[piece] ?? 0) + from - (pieces[piece]?.from ?? 0);
    const line = `a pause of ${(to - from).toFixed(2)} s inside a line at ${when.toFixed(1)} s`;
    (to - from > MOST_GAP ? wrong : look).push(line);
  }
  return {
    tempo,
    pieces: pieces.map(({ from, to }, k) => ({ from, to, at: at[k] ?? 0 })),
    words: placed,
    lines: said,
    wrong,
    look,
  };
}

const faster = (one: Stretch, by: number): Stretch => ({
  from: one.from / by,
  to: one.to / by,
});
export const wordsAt = (words: readonly Word[], by: number): Word[] =>
  words.map(({ word, start, end }) => ({ word, start: start / by, end: end / by }));
const heardAt = ({ from, to, silences }: Heard, by: number): Heard => ({
  ...faster({ from, to }, by),
  silences: silences.map((one) => faster(one, by)),
});

/** The slowest tempo from `pace` on at which every line is over before the next one's shot, or FASTEST. */
export function paced(
  words: readonly Word[],
  heard: Heard,
  ends: readonly number[],
  lines: readonly Line[],
  seconds: number,
  pace = 1,
): Laid {
  const at = (by: number): Laid =>
    layOut(wordsAt(words, by), heardAt(heard, by), ends, lines, seconds, by);
  let laid = at(pace);
  for (let go = 1; pace * 100 + go <= FASTEST * 100 + 1e-6; go++) {
    const late = laid.lines.some((_, i) => {
      const next = lines[i + 1];
      return (
        (laid.lines[i]?.to ?? 0) >
        (next === undefined ? seconds - END[0] : next.stay ? Infinity : cutAt(next.bar) + NOTHING)
      );
    });
    if (!late) break;
    laid = at(pace + go / 100);
  }
  return laid;
}

const RATE = 48_000;
/** Kept around each piece, so no breath and no last letter is cut hard. */
const EDGE = 0.05;
const FADE = 0.012;

/** The sound of the whole video, in one channel: each piece of `take` at its time, silence between. */
export function assemble(
  take: Float32Array,
  pieces: readonly Piece[],
  seconds: number,
  rate = RATE,
): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  pieces.forEach(({ from, to, at }, k) => {
    // Never into the words of the next piece or of the one before.
    const before = Math.min(EDGE, Math.max(0, (from - (pieces[k - 1]?.to ?? 0)) / 2), at);
    const after = Math.min(EDGE, Math.max(0, ((pieces[k + 1]?.from ?? Infinity) - to) / 2));
    const [a, b] = [Math.round((from - before) * rate), Math.round((to + after) * rate)];
    const start = Math.round((at - before) * rate);
    const fade = Math.max(1, FADE * rate);
    for (let i = a; i < b; i++) {
      const p = start + i - a;
      if (p < 0 || p >= out.length) continue;
      const soft = Math.min(1, (i - a) / fade, (b - i) / fade);
      out[p] = (out[p] ?? 0) + (take[i] ?? 0) * soft;
    }
  });
  return out;
}

/** `samples` as a sound file of its own: one channel, floats. */
export function writeSound(file: string, samples: Float32Array, rate = RATE): void {
  const head = Buffer.alloc(44);
  const bytes = samples.length * 4;
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(36 + bytes, 4);
  head.write('WAVEfmt ', 8, 'latin1');
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(3, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(32, 34);
  head.write('data', 36, 'latin1');
  head.writeUInt32LE(bytes, 40);
  writeFileSync(
    file,
    Buffer.concat([head, Buffer.from(samples.buffer, samples.byteOffset, bytes)]),
  );
}

/** The voice of a video, made in `folder` from the take `sound`: the file, and what she says when. */
export function layTake(
  sound: string,
  words: readonly Word[],
  ends: readonly number[],
  lines: readonly Line[],
  seconds: number,
  folder: string,
  pace = 1,
): Laid & { readonly sound: string } {
  let laid = paced(words, heardIn(loudness(readSound(sound))), ends, lines, seconds, pace);
  let take = sound;
  if (laid.tempo !== 1) {
    take = join(folder, 'paced.wav');
    ffmpeg([
      '-i',
      sound,
      '-ac',
      '1',
      '-ar',
      String(RATE),
      '-af',
      `atempo=${String(laid.tempo)}`,
      take,
    ]);
    // Where its silences are now is heard again, not worked out.
    const heard = heardIn(loudness(readSound(take)));
    laid = layOut(wordsAt(words, laid.tempo), heard, ends, lines, seconds, laid.tempo);
  }
  const file = join(folder, 'laid.wav');
  writeSound(file, assemble(readSound(take, RATE), laid.pieces, seconds));
  return { ...laid, sound: file };
}
