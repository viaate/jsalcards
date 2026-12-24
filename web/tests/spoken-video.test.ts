/**
 * The spoken videos (video/): a script read into a voice's words and captions, the voice step and
 * what it keeps, the words of a "get ready" evening, and every story a video may be made of.
 * Every place, chance and answer here is made up, but for the stories themselves.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { phraseAt } from '../video/captions.ts';
import { hoursText, inOrder, placeNames, readyPost, readyScript } from '../video/ready-words.ts';
import type { Ready, ReadyArea } from '../video/ready-words.ts';
import { LONGEST, lineTimes, phrases, readScript } from '../video/script.ts';
import { mixArgs } from '../video/sound.ts';
import { isOf, longDate, readTales, talePost, wrongWith } from '../video/stories.ts';
import type { Tale } from '../video/stories.ts';
import { MOST_CHARACTERS, elevenLabs, readAnswer } from '../video/voice/elevenlabs.ts';
import { joinPieces, kokoro } from '../video/voice/kokoro.ts';
import { PACED, paced, silence } from '../video/voice/paced.ts';
import { keyOf, kept, speech, wordsOf } from '../video/voice/voice.ts';
import type { Engine } from '../video/voice/voice.ts';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'snowlight-test-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const LINES = [
  'Snow day tomorrow? / A {73%|73 percent} chance.',
  'Look at {testmap.example|test map}.',
];

/** Nothing kept from before. */
const FRESH = { read: () => null, write: () => undefined };

describe('a script', () => {
  it('says one thing and shows another where it is told to', () => {
    const { text, spoken, pieces } = readScript(LINES);
    expect(text).toBe('Snow day tomorrow? A 73 percent chance. Look at test map.');
    expect(spoken).toHaveLength(11);
    expect(pieces.map(({ words }) => words.map(({ show }) => show).join(' '))).toEqual([
      'Snow day tomorrow?',
      'A 73% chance.',
      'Look at testmap.example.',
    ]);
  });

  it.each([['a / '], ['{a|b'], ['a|b'], ['x'.repeat(LONGEST + 1)]])('refuses %s', (line) => {
    expect(() => readScript([line])).toThrow(/caption|read/);
  });

  it('puts each caption and each word on the time the voice says it', () => {
    const script = readScript(LINES);
    const voice = script.spoken.map((text, i) => ({ text, start: i, end: i + 0.8 }));
    const said = phrases(script, voice, 0.5);
    expect(said.map(({ from, to }) => [from, to])).toEqual([
      [0.5, 3.5],
      [3.5, 7.5],
      [7.5, 11.3],
    ]);
    // "73%" is bright from "73" to the end of "percent".
    expect(said[1]?.words[1]).toEqual({ text: '73%', from: 4.5, to: 6.3 });
    expect(lineTimes(said, 0)).toEqual({ from: 0.5, to: 7.3 });
    expect(phraseAt(said, 0)).toBe(said[0]);
    expect(phraseAt(said, 3.49)).toBe(said[0]);
    expect(phraseAt(said, 3.5)).toBe(said[1]);
    expect(phraseAt(said, 99)).toBe(said[2]);
    expect(() => lineTimes(said, 2)).toThrow('no line 2');
  });

  it('refuses a voice that said other words, or in no order', () => {
    const script = readScript(['One two.']);
    const word = (text: string, start: number): { text: string; start: number; end: number } => ({
      text,
      start,
      end: start + 0.2,
    });
    expect(() => phrases(script, [word('One', 0)])).toThrow('did not say');
    expect(() => phrases(script, [word('One', 0), word('too.', 1)])).toThrow('did not say');
    expect(() => phrases(script, [word('One', 1), word('two.', 0)])).toThrow('out of order');
    expect(() => phrases(script, [word('One', 0), word('two.', Number.NaN)])).toThrow('order');
  });
});

describe('the voice step', () => {
  const engine = (speak: Engine['speak'], settings: Engine['settings'] = {}): Engine => ({
    name: 'test',
    settings,
    synthetic: true,
    speak,
  });
  const answer = (text: string): ReturnType<Engine['speak']> =>
    Promise.resolve({ sound: Buffer.from('sound'), type: 'mp3', words: paced(text) });

  it('never makes the same words twice', async () => {
    const speak = vi.fn(answer);
    const first = await speech(engine(speak), 'One two.', folder);
    const again = await speech(engine(speak), 'One two.', folder);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(again).toEqual(first);
    expect(readFileSync(first.file, 'utf8')).toBe('sound');
  });

  it('makes them again for other words, other settings, or a sound that was changed', async () => {
    const speak = vi.fn(answer);
    const { key, file } = await speech(engine(speak), 'One two.', folder);
    await speech(engine(speak), 'One three.', folder);
    await speech(engine(speak, { speed: 2 }), 'One two.', folder);
    expect(speak).toHaveBeenCalledTimes(3);
    writeFileSync(file, 'cut sh');
    expect(kept(folder, key)).toBeNull();
    await speech(engine(speak), 'One two.', folder);
    expect(speak).toHaveBeenCalledTimes(4);
    expect(kept(folder, key)).not.toBeNull();
  });

  it('names a sound by all that made it, in any order', () => {
    const one = keyOf({ name: 'a', settings: { x: 1, y: 2 } }, 'Hi');
    expect(keyOf({ name: 'a', settings: { y: 2, x: 1 } }, 'Hi')).toBe(one);
    expect(keyOf({ name: 'b', settings: { x: 1, y: 2 } }, 'Hi')).not.toBe(one);
  });

  it('never buys an answer again that came but did not read', async () => {
    const fetched = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ audio_base64: 'c291bmQ=', alignment: null }))),
    );
    const paid = elevenLabs({ voice: 'madeUpVoice0' }, fetched);
    await expect(speech(paid, 'One two.', folder)).rejects.toThrow('no times');
    await expect(speech(paid, 'One two.', folder)).rejects.toThrow('no times');
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('keeps a paid answer that skipped a word, and refuses it', async () => {
    const short = engine(() => answer('One'));
    await expect(speech(short, 'One two.', folder)).rejects.toThrow('whole script');
    expect(readdirSync(folder)).toHaveLength(2);
  });

  it('refuses times that are not those of the text', () => {
    expect(() => wordsOf('One', [0, 1], [1, 2])).toThrow('not those');
    expect(wordsOf('a bc', [0, 1, 2, 3], [1, 2, 3, 4])).toEqual([
      { text: 'a', start: 0, end: 1 },
      { text: 'bc', start: 2, end: 4 },
    ]);
  });
});

describe("ElevenLabs' voice, on a made-up answer", () => {
  const recorded = readFileSync(
    resolve(import.meta.dirname, 'fixtures/elevenlabs-made-up.json'),
    'utf8',
  );
  const TEXT = 'A 73 percent chance.';
  const ask = (body: string, status = 200): ReturnType<typeof vi.fn<typeof fetch>> =>
    vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(body, { status, headers: { 'request-id': 'made-up' } })),
    );
  const VOICE = 'MadeUpVoice0001';

  it('asks once, with no key of its own, and reads the time of each word', async () => {
    const asked = ask(recorded);
    const said = await elevenLabs({ voice: VOICE, speed: 1.1 }, asked).speak(TEXT, FRESH);
    expect(said.words.map(({ text }) => text)).toEqual(['A', '73', 'percent', 'chance.']);
    expect(said.words[1]).toEqual({ text: '73', start: 0.12, end: 0.6 });
    expect(said).toMatchObject({ type: 'mp3', note: 'made-up' });
    expect(said.sound.toString()).toBe('not a real sound');
    expect(asked).toHaveBeenCalledTimes(1);
    const [url, init] = asked.mock.calls[0] ?? [];
    expect(url).toBe(
      `https://api.elevenlabs.io/v1/text-to-speech/${VOICE}/with-timestamps?output_format=mp3_44100_128`,
    );
    expect(init?.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(init?.body as string)).toEqual({
      text: TEXT,
      model_id: 'eleven_multilingual_v2',
      voice_settings: { stability: 0.5, speed: 1.1 },
    });
  });

  it('never asks twice after a refusal, and says what it was', async () => {
    const asked = ask('{"detail":{"status":"quota_exceeded"}}', 401);
    await expect(elevenLabs({ voice: VOICE }, asked).speak(TEXT, FRESH)).rejects.toThrow(
      /401.*quota_exceeded/,
    );
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('refuses an answer without a sound, without times, or of another text', () => {
    const whole = JSON.parse(recorded) as Record<string, unknown>;
    expect(() => readAnswer({ ...whole, audio_base64: '' }, TEXT)).toThrow('no sound');
    expect(() => readAnswer({ ...whole, alignment: null }, TEXT)).toThrow('no times');
    expect(() => readAnswer(whole, 'A 74 percent chance.')).toThrow('another text');
    expect(() => readAnswer(null, TEXT)).toThrow('no sound');
  });

  it('sends no text longer than a script, and to no voice that is none', async () => {
    const asked = ask(recorded);
    await expect(
      elevenLabs({ voice: VOICE }, asked).speak('a'.repeat(MOST_CHARACTERS + 1), FRESH),
    ).rejects.toThrow('too long');
    expect(asked).not.toHaveBeenCalled();
    expect(() => elevenLabs({ voice: '../v1/history' }, asked)).toThrow('no voice');
  });
});

describe('the free voices', () => {
  it("joins Kokoro's pieces into the script's words", () => {
    const piece = (text: string, start: number | null, end: number | null, space = false) => ({
      text,
      space,
      start,
      end,
    });
    expect(
      joinPieces('The map, now.', [
        piece('The', 0.1, 0.2, true),
        piece('map', 0.2, 0.5),
        piece(',', 0.5, 0.9, true),
        piece('now', 0.9, 1.2),
        piece('.', 1.2, 1.6),
      ]),
    ).toEqual([
      { text: 'The', start: 0.1, end: 0.2 },
      { text: 'map,', start: 0.2, end: 0.5 },
      { text: 'now.', start: 0.9, end: 1.2 },
    ]);
    expect(() => joinPieces('The map', [piece('A', 0, 1)])).toThrow('does not read');
    expect(() => kokoro({ voice: 'x; rm' })).toThrow('no Kokoro voice');
  });

  it('gives a quick look a steady pace over silence that long', async () => {
    const { sound, words } = await PACED.speak('One, two. Three.', FRESH);
    expect(words.map(({ text }) => text)).toEqual(['One,', 'two.', 'Three.']);
    expect(words[1]?.start).toBeGreaterThan(words[0]?.end ?? 0);
    expect(PACED.synthetic).toBe(false);
    expect(sound).toHaveLength(silence(words.at(-1)?.end ?? 0).length);
    expect(silence(1)).toHaveLength(44 + 48_000);
  });
});

describe('the sound', () => {
  const given = { voice: 'v.wav', seconds: 20, music: null, out: 'o.wav' };

  it('cuts what the voice breathes before its first word, or waits for it', () => {
    expect(mixArgs({ ...given, lead: -0.2 }).join(' ')).toContain('atrim=start=0.200');
    expect(mixArgs({ ...given, lead: 0.1 }).join(' ')).toContain('adelay=100:all=1');
  });

  it('plays music only when given some, and turns it down under the voice', () => {
    expect(mixArgs({ ...given, lead: 0 }).join(' ')).not.toContain('sidechain');
    const args = mixArgs({ ...given, lead: 0, music: 'm.mp3' });
    expect(args).toContain('m.mp3');
    expect(args.join(' ')).toContain('[under][key]sidechaincompress');
  });
});

const area = (over: Partial<ReadyArea> = {}): ReadyArea => ({
  slot: 'm-1',
  kind: 'm',
  place: 'Testville area, Indiana',
  city: 'Testville',
  state: 'Indiana',
  chance: 73,
  low: 68,
  high: 78,
  outcome: 'a snow day',
  coming: 'snow',
  cold: false,
  heavy: [2, 6],
  alert: 'winter storm warning',
  zone: 'America/New_York',
  schools: [[0, 0, 73]],
  ...over,
});
const evening = (...places: ReadyArea[]): Ready => ({
  made_up: true,
  day: '2027-01-21',
  predictions_at: '2027-01-20T22:04:00Z',
  until: '2027-01-20T23:04:00Z',
  places,
});
const shown = (ready: Ready): string =>
  readScript(readyScript(ready).lines)
    .pieces.map(({ words }) => words.map(({ show }) => show).join(' '))
    .join(' / ');

const second = area({
  slot: 'm-2',
  place: 'Sampleton area, New York',
  state: 'New York',
  chance: 81,
});

describe('the words of a "get ready" video', () => {
  it('names each area with its own chance, the highest first', () => {
    const ready = evening(area(), second);
    expect(inOrder(ready).map(({ slot }) => slot)).toEqual(['m-2', 'm-1']);
    expect(shown(ready)).toBe(
      'Snow day tomorrow? / An 81% chance / around Sampleton, New York. / 73% / ' +
        'around Testville, Indiana. / Snow is in the forecast, / the heaviest from 2–6 AM. / ' +
        'The National Weather Service / has a winter storm warning out. / Our estimate. / ' +
        'Each district decides. / For your town, / look tonight, / and at 5 or 6 AM, / at snowlightmap.com.',
    );
    const { areaLines, weatherLine, endLine, lines } = readyScript(ready);
    expect(areaLines).toEqual([0, 1]);
    expect(lines[weatherLine]).toContain('forecast');
    expect(lines[endLine]).toContain('snowlightmap.com');
  });

  it('says of the weather only what is true of every area told', () => {
    const other = shown(
      evening(area(), {
        ...second,
        coming: 'ice',
        heavy: [3, 7],
        alert: 'ice storm warning',
        cold: true,
      }),
    );
    expect(other).toContain('Winter weather is in the forecast.');
    expect(other).toContain('For alerts, check / the National Weather Service.');
    expect(other).not.toMatch(/heaviest|feel like|warning/);
    // The same hours on two clocks are not the same hours.
    const clocks = evening(area(), { ...second, zone: 'America/Chicago' });
    expect(shown(clocks)).not.toContain('heaviest');
  });

  it('says what each number is the chance of when the areas differ', () => {
    const words = shown(evening(area(), { ...second, outcome: 'no school', coming: 'ice' }));
    expect(words).toContain(
      'No school tomorrow? / An 81% chance / of no school / around Sampleton',
    );
    expect(words).toContain('73% chance / of a snow day / around Testville');
  });

  it('gives one area alone the range of its schools', () => {
    expect(shown(evening(area()))).toContain('Most schools there / are between 68 / and 78%.');
    expect(shown(evening(area({ low: 73, high: 73 })))).toContain('have the same chance.');
  });

  it('names an area as the chance posts do', () => {
    expect(placeNames(area())).toEqual({ name: 'Testville area', state: 'Indiana' });
    expect(placeNames(area({ kind: 's', place: 'Indiana' }))).toEqual({
      name: 'Indiana',
      state: '',
    });
    expect(placeNames(area({ place: 'Washington, D.C. area' })).name).toBe('Washington, D.C. area');
    expect(hoursText([2, 6])).toBe('2 to 6 AM');
    expect(hoursText([22, 3])).toBe('10 PM to 3 AM');
    expect(hoursText([0, 12])).toBe('12 AM to 12 PM');
  });

  it('never promises, warns, or tells anyone what to do about the weather', () => {
    const kinds = ['m', 's', 'd'] as const;
    for (const kind of kinds) {
      for (const coming of ['snow', 'ice', 'winter weather'] as const) {
        for (const alert of [null, 'blizzard warning', 'ice storm warning']) {
          for (const cold of [true, false]) {
            const one = area({
              kind,
              coming,
              alert,
              cold,
              outcome: coming === 'snow' ? 'a snow day' : 'no school',
              place: { m: 'Testville area, Indiana', s: 'Indiana', d: 'Test schools, Indiana' }[
                kind
              ],
            });
            const words = `${shown(evening(one))}\n${readyPost(evening(one), '5:04 PM ET')}`;
            expect(words).not.toMatch(
              /\b(will|likely|expect|guarantee|closed|cancel|danger|deadly|stay home|safe|prepare|huge|inch|probably)/i,
            );
            expect(words).not.toMatch(/[!—]/);
            expect(words).toContain('Each district decides.');
            expect(words).toMatch(/73%/);
          }
        }
      }
    }
  });

  it('says in the post that the voice is computer made', () => {
    const post = readyPost(evening(area()), '5:04 PM ET');
    expect(post).toContain('Testville area, Indiana: 73% chance of a snow day tomorrow');
    expect(post).toContain('The voice is computer made.');
  });
});

describe('the stories (stories.json)', () => {
  const tales = readTales();

  it('has at least 30, each whole, each from two sources, each under its own key', () => {
    expect(tales.flatMap(wrongWith)).toEqual([]);
    expect(tales.length).toBeGreaterThanOrEqual(30);
    expect(new Set(tales.map(({ key }) => key)).size).toBe(tales.length);
  });

  it('holds nothing sad, frightening or unkind', () => {
    const words =
      /\b(dea(d|th)|died|dies|kill|injur|hurt(?! it either)|sick|ill\b|illness|hospital|attack|shoot|shot|gun|bomb|threat|weapon|abuse|drug|lawsuit|sued|arrest|police|vomit|stupid|dumb|poor)/i;
    for (const tale of tales) expect(tale.lines.join(' ')).not.toMatch(words);
  });

  it('starts with what happened, and ranks the best first', () => {
    for (const { lines } of tales)
      expect(lines[0]).toMatch(/clos|canceled class|day off|sent \w+ home|let out early|snow day/i);
    const shares = tales.map(({ share }) => share);
    expect(shares).toEqual([...shares].sort((a, b) => b - a));
    for (const share of shares) expect(share >= 1 && share <= 10).toBe(true);
  });

  it('refuses a story that is not whole', () => {
    const [good] = tales;
    if (good === undefined) throw new Error('there is no story');
    const wrong = (over: Partial<Tale>): string => wrongWith({ ...good, ...over }).join();
    expect(wrong({})).toBe('');
    expect(wrong({ sources: good.sources.slice(0, 1), facts: [] })).toContain('two sources');
    expect(wrong({ facts: [{ fact: 'It flew.', sources: [] }] })).toContain('no source says');
    expect(wrong({ facts: [{ fact: 'It flew.', sources: [99] }] })).toContain('no source says');
    expect(wrong({ date: '2025' })).toContain('no whole date');
    expect(wrong({ date: '2023-02-29' })).toContain('no whole date');
    expect(wrong({ visit: '010000500870' })).toContain('not its own');
    expect(wrong({ facts: [] })).toContain('no facts');
    expect(wrong({ state: 'TX', schools: ['250477000659'] })).toContain('another state');
    for (const early of [
      'This school dismissed early / because of a cat.',
      'This school closed early / because of a cat.',
      'This school let students out early / because of a cat.',
      'This school sent all students home / because of a cat.',
    ]) {
      expect(wrong({ how: 'closed', lines: [early] })).toContain('another way');
    }
    expect(wrong({ schools: [], place: undefined as never })).toContain('no one place');
    expect(wrong({ how: 'sent students home early', lines: ['It closed.'] })).toContain('another');
    expect(wrong({ lines: good.lines.slice(0, -1) })).toContain('end at the map');
    expect(wrong({ state: 'ZZ' })).toContain('no such state');
  });

  it('knows a school by its own name or its town, not by the words every school has', () => {
    const tale = { school: 'Northeast High School', town: 'Philadelphia' };
    expect(isOf(tale, ['Northeast High School', 'Philadelphia City SD'])).toBe(true);
    expect(isOf(tale, ['Austin High School', 'Houston ISD'])).toBe(false);
  });

  it('gives its post the place, the day, the sources, the map credit and the voice', () => {
    for (const tale of tales) {
      const post = talePost(tale);
      expect(post).toContain(longDate(tale.date));
      expect(post).toContain('The voice is computer made.');
      expect(post).toContain('© OpenStreetMap');
    }
    expect(longDate('2025-09-05')).toBe('September 5, 2025');
  });
});

describe('the map credit', () => {
  it("is the site's own, word for word", () => {
    const own = readFileSync(
      resolve(import.meta.dirname, '../src/map/basemap/openfreemap.ts'),
      'utf8',
    );
    const street = readFileSync(resolve(import.meta.dirname, '../video/street.ts'), 'utf8');
    const credit = /CREDIT = '([^']+)'/.exec(street)?.[1] ?? 'none';
    for (const name of ['OpenFreeMap', 'OpenMapTiles', 'OpenStreetMap']) {
      expect(own).toContain(name);
      expect(credit).toContain(name);
    }
  });
});
