/**
 * A spoken script: what the voice says, what the captions show, and when. Pure, tested without
 * a voice or a page.
 *
 * A script is a list of lines, one or two sentences each. In a line, " / " ends a caption: each
 * piece is one phrase on the screen. "{73%|73 percent}" shows the first and says the second.
 */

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

/** When the voice says a word, in seconds from its start. */
export interface Timed {
  readonly text: string;
  readonly start: number;
  readonly end: number;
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

/** The captions of `script` as `voice` says it, `lead` seconds into the video. */
export function phrases(script: Script, voice: readonly Timed[], lead = 0): Phrase[] {
  if (
    voice.length !== script.spoken.length ||
    voice.some(({ text }, i) => text !== script.spoken[i])
  ) {
    throw new Error('the voice did not say the script');
  }
  let before = -Infinity;
  for (const { start, end } of voice) {
    if (!(start >= before && end >= start)) throw new Error("the voice's words are out of order");
    before = start;
  }
  const at = (i: number): Timed => voice[i] ?? { text: '', start: 0, end: 0 };
  const starts = script.pieces.map(({ words }) => at(words[0]?.first ?? 0).start + lead);
  return script.pieces.map(({ line, words }, i) => {
    const last = at(words.at(-1)?.last ?? 0).end + lead;
    return {
      line,
      from: starts[i] ?? 0,
      to: starts[i + 1] ?? last,
      words: words.map(({ show, first, last: end }) => ({
        text: show,
        from: at(first).start + lead,
        to: at(end).end + lead,
      })),
    };
  });
}

/** When a line is said: from its first word to its last. */
export function lineTimes(said: readonly Phrase[], line: number): { from: number; to: number } {
  const mine = said.filter((phrase) => phrase.line === line);
  const first = mine[0];
  const last = mine.at(-1);
  if (first === undefined || last === undefined) throw new Error(`no line ${String(line)}`);
  return { from: first.from, to: last.words.at(-1)?.to ?? last.to };
}
