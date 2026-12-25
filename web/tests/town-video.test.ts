/**
 * The "In this town" videos (video/town.ts): the song's clock and the cuts on it, the words of a
 * block and what is refused, the captions, and how one take of the voice is laid on the bars.
 * The block that is read here is the test's own (fixtures/video/town-chickens.json); the voice's
 * times are made up.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { blinks, pose, someone, strideOf } from '../video/looks/block.ts';
import { phrases } from '../video/phrases.ts';
import { rehearsal } from '../video/spoken-voice.ts';
import { readTales, wrongWith } from '../video/stories.ts';
import { FPS } from '../video/story.ts';
import { toldOf } from '../video/town-song.ts';
import {
  BEAT,
  LEAD,
  beatAt,
  clockOf,
  cutAt,
  lengthOf,
  pushAt,
  shotsOf,
} from '../video/town-time.ts';
import type { Line } from '../video/town-time.ts';
import { FASTEST, assemble, layOut, paced } from '../video/town-voice.ts';
import type { Laid } from '../video/town-voice.ts';
import { captionsOf, readTown, townCaption, wrongTown, yearSaid } from '../video/town-words.ts';
import type { Town, TownLine } from '../video/town-words.ts';

const read = (file: string): unknown =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, file), 'utf8'));
const TOWN = read('fixtures/video/town-chickens.json') as Town;
const TALES = readTales();
const tale = TALES.find(({ key }) => key === 'chickens-philadelphia-pa-2008');
if (tale === undefined) throw new Error('the story is gone');

const told = readTown(TOWN);
const seconds = lengthOf(TOWN.bars);
const shots = shotsOf(told.lines, seconds);
/** The block as she would say it at her usual pace. */
const laid = ((): Laid => {
  const { words, cut } = rehearsal(told.script.text);
  return paced(words, { from: 0, to: cut.over, silences: [] }, told.ends, told.lines, seconds);
})();
const captions = captionsOf(
  phrases(told.script, laid.words),
  told.hot,
  shots.map(({ from }) => from),
  seconds,
);

const line = (bar: number, more: Partial<Line> = {}): Line => ({
  bar,
  scene: 'play',
  stay: false,
  ...more,
});

describe('the clock', () => {
  it('is 12 or 10 bars of the song long, in whole frames', () => {
    expect(lengthOf(12)).toBeCloseTo(30.7, 9);
    expect(lengthOf(10)).toBeCloseTo(25.6, 9);
  });

  it('cuts on the frame nearest to a beat, and starts at once', () => {
    expect(cutAt(0)).toBe(0);
    for (let n = 1; n < 48; n++) {
      const at = beatAt(n);
      expect(Math.abs(at - (0.07 + n * BEAT))).toBeLessThanOrEqual(0.5 / FPS + 1e-9);
      expect(at * FPS).toBeCloseTo(Math.round(at * FPS), 6);
    }
    expect(cutAt(2.25)).toBe(beatAt(9));
  });

  it('gives each line a shot of its own, unless it stays in the one before', () => {
    const all = shotsOf([line(0), line(1), line(1.5, { stay: true }), line(3)], 10);
    expect(all.map(({ lines }) => lines)).toEqual([[0], [1, 2], [3]]);
    // No hole between them.
    expect(all.map(({ to }) => to)).toEqual([all[1]?.from, all[2]?.from, 10]);
  });

  it('tells a play which shot is on, how far it is, and when a word is said', () => {
    const clock = clockOf(told.lines, TOWN.bars, phrases(told.script, laid.words));
    const cut = shots[2]?.from ?? 0;
    expect(clock.now(cut - 1 / FPS).line).toBe(1);
    expect(clock.now(cut)).toMatchObject({ line: 2, since: 0, share: 0, beats: 0 });
    expect(clock.now(cut + BEAT).beats).toBeCloseTo(1, 9);
    expect(clock.now(seconds - 1 / FPS)).toMatchObject({ line: 9 });
    expect(clock.beats).toHaveLength(48);
    expect(clock.bars).toHaveLength(12);
    expect(clock.now(beatAt(5)).pulse).toBeCloseTo(1, 9);
    expect(clock.said('twelve')).toBe(captions.find(({ words }) => words[0]?.text === 'twelve')?.from); // prettier-ignore
    expect(clock.said('the chickens', 8)).toBeGreaterThan(clock.said('the chickens'));
    expect(() => clock.said('geese')).toThrow('she does not say "geese"');
  });

  it('pushes the picture at a cut for three frames and no longer', () => {
    const { from } = shots[1] ?? { from: 0 };
    const at = (frame: number): number => pushAt(shots, from + frame / FPS);
    expect(at(-1)).toBe(1);
    expect([at(0), at(1), at(2)].every((by, i, all) => by > 1 && by <= (all[i - 1] ?? 1.02))).toBe(
      true,
    );
    expect(at(3)).toBe(1);
    // The first frame of all stands still.
    expect(pushAt(shots, 0)).toBe(1);
  });
});

describe('the words of a block', () => {
  it('are taken as they stand in the fixture', () => {
    expect(wrongTown(tale, TOWN)).toEqual([]);
  });

  it('are asked for with the rest of the story', () => {
    expect(wrongWith({ ...tale, inThisTown: TOWN })).toEqual(wrongWith(tale));
    expect(wrongWith({ ...tale, inThisTown: { ...TOWN, bars: 11 } }).join()).toContain('bars');
  });

  const change = (at: number, more: Partial<TownLine>): Town => ({
    ...TOWN,
    lines: TOWN.lines.map((one, i) => (i === at % TOWN.lines.length ? { ...one, ...more } : one)),
  });
  it.each<[string, Town]>([
    ['its bars are not 10 or 12', { ...TOWN, bars: 11 }],
    ['fewer than four lines', { ...TOWN, lines: TOWN.lines.slice(0, 3) }],
    ['does not start on bar 0', change(0, { bar: 0.25 })],
    ['is on no beat', change(1, { bar: 1.3 })],
    ['is not after the one before', change(2, { bar: 1 })],
    ['holds a mark no caption has', change(1, { say: 'You see, nobody asked them to!' })],
    ['names no fact of the story', change(3, { fact: 'There were 400 hens on the roof.' })],
    ['its first words are not', change(0, { say: 'In that town, the chickens go to school.' })],
    [
      'more than 480',
      change(1, { say: `You see, ${'nobody asked them to do it, '.repeat(8)}no.` }),
    ],
    ['she says the address', change(1, { say: 'You see, look at Snowlight Map.' })],
    ['the name of the school', change(1, { say: 'You see, Northeast High did not ask them.' })],
    ['no one line says that the town is real', change(6, { say: 'Philadelphia, 2008.' })],
    ['she never says Philadelphia', change(6, { say: 'And this one is real. It was 2008.' })],
    ['she never says 2008', change(6, { say: 'And this one is real. Philadelphia, a while ago.' })],
    ['does not open on the town', change(0, { scene: 'play' })],
    ['does not end on the schools', change(9, { scene: 'play' })],
    ['asks nothing', { ...TOWN, caption: 'In this town, the chickens go to school.' }],
    ['too many tags', { ...TOWN, caption: 'In this town, hens? #a #b #c #d #e #f' }],
    ['more than 5 words', { ...TOWN, thumbnail: { words: 'one two three four five six', at: 0 } }],
  ])('are refused: %s', (why, town) => {
    expect(wrongTown(tale, town).join('\n')).toContain(why);
  });

  it('name Snowlight in the last sentence and in no other', () => {
    expect(wrongTown(tale, change(1, { say: 'You see, Snowlight asked them to.' }))).not.toEqual(
      [],
    );
    expect(wrongTown(tale, change(9, { say: 'Nobody can predict chickens.' }))).not.toEqual([]);
  });

  it('are not "closed" where the pupils were only sent home', () => {
    const home = { ...tale, how: 'sent students home early' as const };
    expect(wrongTown(home, TOWN).join()).toContain('did not close');
  });

  it('know a year however it is said', () => {
    expect(yearSaid(2013)).toEqual(
      expect.arrayContaining(['2013', 'twenty thirteen', 'two thousand thirteen']),
    );
    expect(yearSaid(2005)).toContain('twenty oh five');
  });

  it('become the text under the post, with the town as a tag', () => {
    const post = townCaption(tale, TOWN.caption ?? '');
    expect(post).toContain('In this town, the chickens go to school.');
    expect(post).toContain('#Philadelphia');
    expect(post.match(/#/g)).toHaveLength(5);
    // One that has tags of its own keeps them.
    expect(townCaption(tale, 'In this town, hens? #hens').match(/#/g)).toHaveLength(1);
  });
});

describe('the captions', () => {
  it('are one to three words each, and say what she says', () => {
    for (const { words } of captions) {
      expect(words.length).toBeGreaterThan(0);
      expect(words.length).toBeLessThanOrEqual(3);
    }
    const all = captions.flatMap(({ words }) => words.map(({ text }) => text)).join(' ');
    expect(all).toContain('In this town the chickens go to school');
    expect(all).not.toMatch(/[*/{}]/);
  });

  it('are there in every frame in which she says a word', () => {
    for (let frame = 0; frame < seconds * FPS; frame++) {
      const t = frame / FPS;
      if (laid.words.some(({ start, end }) => t >= start && t < end)) {
        expect(captions.some(({ from, to }) => t >= from - 1e-9 && t < to)).toBe(true);
      }
    }
  });

  it('follow one another, and none stays behind its own shot', () => {
    captions.forEach(({ from, to, line: said, words }, i) => {
      expect(to).toBeLessThanOrEqual(captions[i + 1]?.from ?? seconds);
      const shot = shots.find(({ lines }) => lines.includes(said));
      const last = laid.words.findLast(({ start }) => start < to)?.end ?? 0;
      expect(from).toBeGreaterThanOrEqual((shot?.from ?? 0) - 1e-9);
      expect(to).toBeLessThanOrEqual(Math.max(shot?.to ?? 0, last) + 1e-9);
      expect(words[0]?.from).toBe(from);
    });
  });

  it('wait for their own picture when she starts a line before its cut', () => {
    const word = (text: string, from: number, to: number) => ({ text, from, to });
    const shown = captionsOf(
      [
        { line: 0, from: 0, words: [word('One', 0, 0.9)] },
        { line: 1, from: 1.2, words: [word('Two', 1.2, 1.8)] },
      ] as never,
      new Set(),
      [0, 1.35],
      3,
    );
    expect(shown.map(({ from }) => from)).toEqual([0, 1.35]);
    expect(shown[0]?.to).toBeLessThanOrEqual(1.35);
  });

  it('are yellow between two stars, and cut where a stroke stands', () => {
    const block = (say: string): Town => ({ ...TOWN, lines: [{ bar: 0, say, fact: '' }] });
    const { hot, script } = readTown(block('In this / town, *two words* are {*85*|eighty-five}.'));
    const shown = script.pieces.map(({ words }) => words.map(({ show }) => show).join(' '));
    expect(shown[0]).toBe('In this');
    expect(shown.join(' ')).toBe('In this town, two words are 85.');
    expect(script.text).toBe('In this town, two words are eighty-five.');
    expect(hot.size).toBe(3);
    expect(() => readTown(block('In this *town.'))).toThrow('no other end');
  });
});

describe('her take', () => {
  /** Lines of three words of 0.3 s, with a silence of `pause` between two of them. */
  const take = (count: number, pause = 0.3, word = 0.3) => {
    const long = 3 * word;
    const words = Array.from({ length: count * 3 }, (_, i) => {
      const start = 0.2 + Math.floor(i / 3) * (long + pause) + (i % 3) * word;
      return { word: `w${String(i)}`, start, end: start + word - 0.01 };
    });
    const silences = Array.from({ length: count - 1 }, (_, i) => ({
      from: 0.2 + (i + 1) * long + i * pause,
      to: 0.2 + (i + 1) * (long + pause),
    }));
    return {
      words,
      heard: { from: 0.2, to: 0.2 + count * long + (count - 1) * pause, silences },
      ends: Array.from({ length: count }, (_, i) => i * 3 + 2),
    };
  };

  it('starts at once, and each line on its bar', () => {
    const { words, heard, ends } = take(4);
    const lines = [line(0), line(0.5), line(1), line(1.5)];
    const { lines: said, pieces, tempo } = layOut(words, heard, ends, lines, 5.2);
    expect(said[0]?.from).toBeCloseTo(0, 6);
    expect(tempo).toBe(1);
    expect(pieces).toHaveLength(4);
    said.slice(1).forEach(({ from }, i) => {
      const cut = cutAt(lines[i + 1]?.bar ?? 0);
      expect(from).toBeGreaterThanOrEqual(cut - 0.07);
      expect(from).toBeLessThan(cut + 0.7);
    });
  });

  it('is never cut where she takes no breath', () => {
    const { words, heard, ends } = take(3);
    const { pieces, look } = layOut(
      words,
      { ...heard, silences: heard.silences.slice(1) },
      ends,
      [line(0), line(0.5), line(1)],
      5,
    );
    expect(pieces).toHaveLength(2);
    expect(look.join()).toContain('no breath before line 2');
  });

  it('is read faster only as much as it must, and never by more than 8 in 100', () => {
    const lines = [line(0), line(0.5), line(1), line(1.5)];
    const run = (word: number): Laid => {
      const { words, heard, ends } = take(4, 0.3, word);
      return paced(words, heard, ends, lines, 5.5);
    };
    expect(run(0.3).tempo).toBe(1);
    const some = run(0.45);
    expect(some.tempo).toBeGreaterThan(1);
    expect(some.tempo).toBeLessThanOrEqual(FASTEST);
    expect(some.wrong).toEqual([]);
    const most = run(0.6);
    expect(most.tempo).toBeCloseTo(FASTEST, 9);
    expect(most.wrong).not.toEqual([]);
  });

  it('has the pause a line asks for, and may start it a moment before its cut', () => {
    const { words, heard, ends } = take(3);
    const cut = cutAt(0.5);
    const run = (after: number) =>
      layOut(words, heard, ends, [line(0), { ...line(0.5), after }, line(1)], 3.6);
    const short = run(0.25);
    // She is done with the first line at 0.89 s; the cut is at 1.33 s.
    expect(short.lines[1]?.from).toBeCloseTo(Math.max(cut - LEAD, 0.9 + 0.25), 1);
    expect(short.lines[1]?.from).toBeLessThan(cut);
    expect(short.wrong.join()).not.toContain('before its shot');
    const long = run(0.6);
    expect((long.lines[1]?.from ?? 0) - (long.lines[0]?.to ?? 0)).toBeCloseTo(0.6, 1);
  });

  it('is read slower only where the block says so', () => {
    const { words, heard, ends } = take(4);
    const lines = [line(0), line(0.5), line(1), line(1.5)];
    expect(paced(words, heard, ends, lines, 5.2, 0.96).tempo).toBeCloseTo(0.96, 9);
    expect(paced(words, heard, ends, lines, 5.2).tempo).toBe(1);
    const slow = { ...TOWN, pace: 0.9 };
    expect(wrongTown(tale, slow).join()).toContain('its pace');
  });

  it('is refused with a hole of more than 0.8 s in it, or an early end', () => {
    const { words, heard, ends } = take(3);
    const hole = layOut(words, heard, ends, [line(0), line(0.5), line(3)], 9);
    expect(hole.wrong.join()).toContain('pause');
    const early = layOut(words, heard, ends, [line(0), line(0.5), line(1)], 9);
    expect(early.wrong.join()).toContain('before the end');
  });

  it('keeps the order of its lines, with none over another', () => {
    laid.lines.slice(1).forEach(({ from }, i) => {
      expect(from).toBeGreaterThan(laid.lines[i]?.to ?? Infinity);
    });
    expect(laid.wrong).toEqual([]);
    expect(seconds - (laid.lines.at(-1)?.to ?? 0)).toBeLessThanOrEqual(0.6);
  });

  it('is put together with silence between its pieces, as long as the video', () => {
    const rate = 1000;
    const sound = new Float32Array(3 * rate).fill(0.5);
    const out = assemble(
      sound,
      [
        { from: 0, to: 0.5, at: 0 },
        { from: 1, to: 1.5, at: 2 },
      ],
      4,
      rate,
    );
    expect(out).toHaveLength(4000);
    expect(out[250]).toBeCloseTo(0.5, 6);
    expect(out[1500]).toBe(0);
    expect(out[2250]).toBeCloseTo(0.5, 6);
    expect(out[3000]).toBe(0);
  });
});

describe('the song', () => {
  const told14 = { voice: { lufs: -14, peak: -1.5 }, song: { lufs: -25, peak: -12 } };
  it('is well under her, and makes nothing louder', () => {
    const { line: text, wrong } = toldOf({ ...told14, out: '', both: { lufs: -13.6, peak: -1 } });
    expect(wrong).toEqual([]);
    expect(text).toContain('the song is 11.0 under her');
  });
  it('is refused when it is too loud', () => {
    const loud = { ...told14, out: '', song: { lufs: -18, peak: -6 } };
    expect(toldOf({ ...loud, both: { lufs: -12, peak: -0.1 } }).wrong).toHaveLength(3);
  });
});

describe('a blocky person', () => {
  it('is the same one for the same number, and never in blue', () => {
    expect(someone(5, 'child')).toEqual(someone(5, 'child'));
    const crowd = Array.from({ length: 40 }, (_, i) => someone(i, i % 2 === 0 ? 'child' : 'grown'));
    expect(new Set(crowd.map((one) => JSON.stringify(one))).size).toBeGreaterThan(30);
  });

  it('goes farther with a step at a run, and a child less far', () => {
    expect(strideOf({ run: 1 })).toBeGreaterThan(strideOf({}));
    expect(strideOf({ age: 'child' })).toBeLessThan(strideOf({}));
  });

  it('takes a pose on time, holds it, and lets it go', () => {
    expect(pose(0.9, 1)).toBe(0);
    expect(pose(1.2, 1)).toBe(1);
    expect(pose(9, 1)).toBe(1);
    expect(pose(2, 1, 0.2, 0.5)).toBe(0);
  });

  it('shuts its eyes now and then, for a moment', () => {
    const shut = Array.from({ length: 900 }, (_, frame) => blinks(3, frame / 30) > 0.5);
    const share = shut.filter(Boolean).length / shut.length;
    expect(share).toBeGreaterThan(0.005);
    expect(share).toBeLessThan(0.08);
  });
});
