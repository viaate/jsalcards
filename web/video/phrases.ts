/**
 * The lines of a spoken video: what she says, what the captions show, and when. Pure, tested
 * without a voice or a page.
 *
 * A script is a list of lines, one or two sentences each. In a line, " / " ends a caption: each
 * piece is one phrase on the screen. "{73%|73 percent}" shows the first and says the second.
 */

import type { Word as Said } from './voice-times.ts';

/** A word of a caption: what it shows, and which words of the voice say it. */
interface Shown {
  readonly show: string;
  readonly first: number;
  readonly last: number;
}

interface Piece {
  readonly line: number;
  readonly words: readonly Shown[];
}

export interface Script {
  /** What the voice is given, word by word. */
  readonly spoken: readonly string[];
  readonly text: string;
  readonly pieces: readonly Piece[];
}

/** A word on the screen and when it is said. */
export interface Word {
  readonly text: string;
  readonly from: number;
  readonly to: number;
}

/** One caption: on the screen from its first word until the next one starts. */
export interface Phrase {
  readonly line: number;
  readonly words: readonly Word[];
  readonly from: number;
  readonly to: number;
}

/** The longest a caption may be: two short lines on a phone. */
export const LONGEST = 34;

export function readScript(lines: readonly string[]): Script {
  const spoken: string[] = [];
  const pieces: Piece[] = [];
  lines.forEach((line, at) => {
    for (const piece of line.split(' / ')) {
      const words: Shown[] = [];
      for (const [mark, show, say] of piece.matchAll(/\{([^{}|]+)\|([^{}|]+)\}[.,?:]*|\S+/g)) {
        const tail = show === undefined ? '' : mark.slice(mark.indexOf('}') + 1);
        const said = (say ?? mark).trim().split(/\s+/);
        if (tail !== '') said[said.length - 1] = `${said.at(-1) ?? ''}${tail}`;
        const first = spoken.length;
        spoken.push(...said);
        words.push({
          show: show === undefined ? mark : show + tail,
          first,
          last: spoken.length - 1,
        });
      }
      const shown = words.map(({ show }) => show).join(' ');
      if (words.length === 0) throw new Error(`an empty caption in "${line}"`);
      if (/[{}|/]/.test(shown)) throw new Error(`"${line}" does not read`);
      if (shown.length > LONGEST) throw new Error(`"${shown}" is too long for one caption`);
      pieces.push({ line: at, words });
    }
  });
  return { spoken, text: spoken.join(' '), pieces };
}

/** The captions of `script` as she says it, in seconds of a video that leaves out the first `skip`. */
export function phrases(script: Script, voice: readonly Said[], skip = 0): Phrase[] {
  if (
    voice.length !== script.spoken.length ||
    voice.some(({ word }, i) => word !== script.spoken[i])
  ) {
    throw new Error('the voice did not say the script');
  }
  const at = (i: number): { from: number; to: number } => {
    const { start, end } = voice[i] ?? { start: 0, end: 0 };
    return { from: Math.max(0, start - skip), to: Math.max(0, end - skip) };
  };
  const starts = script.pieces.map(({ words }) => at(words[0]?.first ?? 0).from);
  return script.pieces.map(({ line, words }, i) => ({
    line,
    from: starts[i] ?? 0,
    to: starts[i + 1] ?? at(words.at(-1)?.last ?? 0).to,
    words: words.map(({ show, first, last }) => ({
      text: show,
      from: at(first).from,
      to: at(last).to,
    })),
  }));
}

/** When a line is said: from its first word to its last. */
export function lineTimes(said: readonly Phrase[], line: number): { from: number; to: number } {
  const mine = said.filter((phrase) => phrase.line === line);
  const first = mine[0];
  const last = mine.at(-1);
  if (first === undefined || last === undefined) throw new Error(`no line ${String(line)}`);
  return { from: first.from, to: last.words.at(-1)?.to ?? last.to };
}
