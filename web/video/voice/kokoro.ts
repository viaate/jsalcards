/**
 * The free voice for samples: Kokoro-82M (Apache 2.0, huggingface.co/hexgrad/Kokoro-82M), run on
 * this machine by speak_kokoro.py. docs/video.md says how to install it.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Timed } from '../script.ts';
import type { Engine } from './voice.ts';

export interface Piece {
  readonly text: string;
  readonly space: boolean;
  readonly start: number | null;
  readonly end: number | null;
}

/** The words of `text` from the pieces the voice cut it into ("D.C.", "goose" and "."). */
export function joinPieces(text: string, pieces: readonly Piece[]): Timed[] {
  const wanted = text.split(' ');
  const words: Timed[] = [];
  let i = 0;
  for (const word of wanted) {
    let found = '';
    let start: number | null = null;
    let end: number | null = null;
    while (found !== word) {
      const piece = pieces[i++];
      if (piece === undefined || !word.startsWith(found + piece.text)) {
        throw new Error(`Kokoro cut "${word}" in a way that does not read`);
      }
      found += piece.text;
      // Punctuation takes the pause after a word: the word itself ends before it.
      if (/[\p{L}\p{N}]/u.test(piece.text)) {
        start ??= piece.start;
        end = piece.end ?? end;
      }
    }
    const before = words.at(-1)?.end ?? 0;
    words.push({
      text: word,
      start: start ?? before,
      end: Math.max(end ?? before, start ?? before),
    });
  }
  return words;
}

export function kokoro({
  python = 'python3',
  voice = 'am_michael',
  speed = 1.15,
}: { python?: string; voice?: string; speed?: number } = {}): Engine {
  if (!/^[ab][fm]_[a-z]+$/.test(voice)) throw new Error('--voice-id is no Kokoro voice');
  return {
    name: 'kokoro-82m',
    settings: { voice, speed },
    synthetic: true,
    speak(text) {
      const folder = mkdtempSync(join(tmpdir(), 'snowlight-voice-'));
      try {
        const file = join(folder, 'voice.wav');
        const run = spawnSync(
          python,
          [join(import.meta.dirname, 'speak_kokoro.py'), file, voice, String(speed)],
          { input: text, encoding: 'utf8', maxBuffer: 1 << 26 },
        );
        if (run.error !== undefined) throw new Error('no python for Kokoro', { cause: run.error });
        if (run.status !== 0) throw new Error(`Kokoro failed: ${run.stderr.slice(-600)}`);
        const last = run.stdout.slice(run.stdout.lastIndexOf('{"seconds"'));
        const { pieces } = JSON.parse(last) as { pieces: Piece[] };
        return Promise.resolve({
          sound: readFileSync(file),
          type: 'wav',
          words: joinPieces(text, pieces),
        });
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    },
  };
}
