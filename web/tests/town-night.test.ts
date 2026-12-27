/**
 * The line every "In this town" video ends on (video/town-night.ts): its words, where it lies after a
 * story, how loud it is, and that the story before it stays as it was. The voice's times are made up;
 * the story is the test's own (fixtures/video/town-chickens.json).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { readTales, wrongWith } from '../video/stories.ts';
import { FPS } from '../video/story.ts';
import { layNight, joinNight, placeNight, speakingLevel } from '../video/town-night.ts';
import { cutAt, lengthOf } from '../video/town-time.ts';
import { NIGHT, readNight, readTown, wrongTown } from '../video/town-words.ts';
import type { Town } from '../video/town-words.ts';

const TOWN = JSON.parse(
  readFileSync(resolve(import.meta.dirname, 'fixtures/video/town-chickens.json'), 'utf8'),
) as Town;
const tale = readTales().find(({ key }) => key === 'chickens-philadelphia-pa-2008');
if (tale === undefined) throw new Error('the story is gone');

const SAID = 'It tells you the chance at your school the night before.';
/** A story whose last word is over this long before the end of its own bars. */
const story = (bars: number, left = 0.45) => ({
  bars,
  last: { from: lengthOf(bars) - 3.5, to: lengthOf(bars) - left },
  sound: null,
});
const night = layNight(story(12), null, '');

describe('the line all the videos end on', () => {
  it('says what Snowlight does, once, and names nobody', () => {
    const { script } = readNight();
    expect(script.text).toBe(SAID);
    expect(script.text).not.toMatch(/snow ?light|closed|always|will/i);
  });

  it('is no line of a story, whose own last sentence still names Snowlight', () => {
    expect(wrongTown(tale, TOWN)).toEqual([]);
    expect(readTown(TOWN).script.text).not.toContain(SAID);
    const twice = {
      ...TOWN,
      lines: TOWN.lines.map((one, i) =>
        i === TOWN.lines.length - 1 ? { ...one, say: `${one.say} ${SAID}` } : one,
      ),
    };
    expect(wrongTown(tale, twice).join('\n')).toContain('the line that follows every story');
  });

  it('may be switched off by a story', () => {
    expect(wrongTown(tale, { ...TOWN, nightBefore: false })).toEqual([]);
    expect(wrongWith({ ...tale, inThisTown: { ...TOWN, nightBefore: false } })).toEqual(
      wrongWith(tale),
    );
  });

  it.each([10, 12])('makes a story of %i bars longer, and is cut on the beat after it', (bars) => {
    const { from, seconds, wrong } = layNight(story(bars), null, '');
    expect(from).toBe(cutAt(bars));
    // The story's own frames all stay: the cut is no earlier than its end.
    expect(from).toBeGreaterThanOrEqual(lengthOf(bars));
    expect(seconds).toBeCloseTo(lengthOf(bars + NIGHT.bars), 9);
    expect(seconds * FPS).toBeCloseTo(Math.round(seconds * FPS), 6);
    // Whole beats, so the song can begin again.
    expect(((bars + NIGHT.bars) * 4) % 1).toBe(0);
    expect(wrong).toEqual([]);
  });

  it('starts with its picture, and is over 0.3 to 0.6 s before the end', () => {
    const { from, said, seconds } = night;
    expect(said.from - from).toBeGreaterThanOrEqual(0);
    expect(said.from - from).toBeLessThan(0.1);
    expect(said.to - said.from).toBeCloseTo(NIGHT.long, 6);
    expect(seconds - said.to).toBeGreaterThanOrEqual(0.3);
    expect(seconds - said.to).toBeLessThanOrEqual(0.6);
  });

  it('has captions of one to three words, one after another, and tells its picture when to move', () => {
    const { captions, chance, school, before, seconds } = night;
    const texts = captions.map(({ words }) => words.map(({ text }) => text).join(' '));
    expect(texts.join(' ')).toBe(SAID.replace('.', ''));
    captions.forEach(({ words, from, to }, i) => {
      expect(words.length).toBeLessThanOrEqual(3);
      expect(from).toBeLessThan(to);
      expect(to).toBeLessThanOrEqual(captions[i + 1]?.from ?? seconds);
    });
    const at = (first: string) =>
      captions.find(({ words }) =>
        words
          .map(({ text }) => text)
          .join(' ')
          .startsWith(first),
      )?.from;
    expect([chance, school, before]).toEqual([at('the chance'), at('at your'), at('the night')]);
  });

  it('is refused after a hole, and with a take that does not fill its bars', () => {
    const { from, wrong } = layNight(story(12, 0.7), null, '');
    expect(wrong.join()).toContain('before the last line');
    const words = SAID.split(' ').map((word, i) => ({
      word,
      start: from + i * 0.2,
      end: from + i * 0.2 + 0.19,
    }));
    const short = placeNight(story(12), words, from + 2.2);
    expect(short.wrong.join()).toContain('before the end');
  });
});

describe('its sound', () => {
  const rate = 8000;
  const tone = (seconds: number, from: number, to: number, loud: number): Float32Array =>
    Float32Array.from({ length: seconds * rate }, (_, i) =>
      i >= from * rate && i < to * rate ? loud * Math.sin((i / rate) * 2 * Math.PI * 200) : 0,
    );
  const own = tone(3, 0.5, 2.5, 0.2);
  const [last, said] = [
    { from: 0.5, to: 2.5 },
    { from: 3.1, to: 4.6 },
  ];

  it('is measured where she speaks, not where she is silent', () => {
    expect(speakingLevel(own, rate)).toBeCloseTo(20 * Math.log10(0.2 / Math.SQRT2), 1);
  });

  it('is as loud as the sentence before it, and leaves that one as it was', () => {
    const both = joinNight(own, tone(5, 3.1, 4.6, 0.28), { last, said }, rate);
    expect(both).toHaveLength(5 * rate);
    expect(both.subarray(0, own.length)).toEqual(own);
    expect(speakingLevel(both.subarray(3.1 * rate), rate)).toBeCloseTo(speakingLevel(own, rate), 1);
  });

  it('is never pulled up or down by more than 4 dB', () => {
    const both = joinNight(own, tone(5, 3.1, 4.6, 0.02), { last, said }, rate);
    const level = speakingLevel(both.subarray(3.1 * rate), rate);
    expect(level - speakingLevel(tone(5, 3.1, 4.6, 0.02), rate)).toBeCloseTo(4, 1);
  });
});
