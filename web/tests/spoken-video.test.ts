/**
 * The spoken videos (video/): a script read into a voice's words and captions, what may be said and
 * for how long, the words of a "get ready" evening, and every story a video may be made of. The
 * voice itself is tested with the storms' (storm-voice.test.ts): it is the same one.
 * Every place, chance and answer here is made up, but for the stories themselves.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { LONGEST, lineTimes, phrases, readScript } from '../video/phrases.ts';
import { hoursText, inOrder, placeNames, readyPost, readyScript } from '../video/ready-words.ts';
import type { Ready, ReadyArea } from '../video/ready-words.ts';
import { rehearsal, wrongSize, wrongText } from '../video/spoken-voice.ts';
import { isOf, longDate, readTales, stateName, talePost, wrongWith } from '../video/stories.ts';
import type { Tale } from '../video/stories.ts';

const LINES = [
  'Snow day tomorrow? / A {73%|73 percent} chance.',
  'Look at {testmap.example|test map}.',
];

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
    const voice = script.spoken.map((word, i) => ({ word, start: i, end: i + 0.8 }));
    // The video starts on her first word: what comes before it in the sound is left out.
    const said = phrases(script, voice, 0.5);
    expect(said.map(({ from, to }) => [from, to])).toEqual([
      [0, 2.5],
      [2.5, 6.5],
      [6.5, 10.3],
    ]);
    // "73%" is bright from "73" to the end of "percent".
    expect(said[1]?.words[1]).toEqual({ text: '73%', from: 3.5, to: 5.3 });
    expect(lineTimes(said, 0)).toEqual({ from: 0, to: 6.3 });
    expect(() => lineTimes(said, 2)).toThrow('no line 2');
  });

  it('refuses a voice that said other words', () => {
    const script = readScript(['One two.']);
    const word = (said: string): { word: string; start: number; end: number } => ({
      word: said,
      start: 0,
      end: 0.2,
    });
    expect(() => phrases(script, [word('One')])).toThrow('did not say');
    expect(() => phrases(script, [word('One'), word('too.')])).toThrow('did not say');
  });
});

describe('what may be said', () => {
  it.each([
    // The address, however it is written, and any call: the name beside them does not help.
    ['The cow went home. Snowlight says at snowlightmap.com who closed today.', 'advertises'],
    ['The cow went home. Snowlight is at snow light map dot com.', 'advertises'],
    ['The cow went home. See who is closed on Snowlight.', 'advertises'],
    ['The cow went home. Look it up on Snowlight.', 'advertises'],
    ['The cow got a day off too. Snowlight asks: got snow instead?', 'advertises'],
    // How she ends, so that she does not wait.
    ['The cow walked right in. Snowlight stayed.', 'too short'],
    ['The cow walked right in. Snowlight stayed home, too.', 'before the last word'],
    ['The cow walked right in. Snowlight stayed home', 'full stop'],
    // Snowlight by its name, in the last sentence and in no other.
    ['The cow walked right in and stayed.', 'does not name Snowlight'],
    ['The cow walked right in. The snow light stayed home.', 'does not name Snowlight'],
    ['The cow walked into Snowlight. Snowlight stayed home.', 'before the end'],
    ['Did Snowlight see it? The cow walked in. Snowlight stayed home.', 'before the end'],
  ])('refuses "%s", and for that alone', (text, why) => {
    expect(wrongText(text)).toEqual([expect.stringContaining(why)]);
  });

  it('refuses a name that comes early instead of last, for both', () => {
    const wrong = wrongText('Snowlight saw a cow. It walked right in.');
    expect(wrong.join()).toContain('does not name Snowlight');
    expect(wrong.join()).toContain('before the end');
  });

  it('does not take the address for the name', () => {
    const wrong = wrongText('The cow went home. You can read it all on the snowlightmap.com page.');
    expect(wrong.join()).toContain('advertises');
    expect(wrong.join()).toContain('does not name Snowlight');
  });

  it('takes a story with its numbers, whose marks are no pause', () => {
    for (const last of [
      "Snowlight can't count 3,600 cows.",
      'Snowlight was not there in 2008.',
      "Snowlight rests on Presidents' Day.",
    ]) {
      expect(wrongText(`A cow walked in. It cost 3,600 students their test. ${last}`)).toEqual([]);
    }
  });

  it('knows a text too short or too long before a letter is paid for', () => {
    // One time is 1.27 s of hers.
    const text = (times: number): string => 'A cow walked in. '.repeat(times).trim();
    expect(wrongSize(text(9)).join()).toContain('11.5 s is not 12 to 26');
    expect(wrongSize(text(10))).toEqual([]);
    expect(wrongSize(text(20))).toEqual([]);
    expect(wrongSize(text(21)).join()).toContain('26.9 s is not 12 to 26');
    // "3,600" is a long word to say.
    expect(wrongSize(`${text(17)} ${'cows '.repeat(5).trim()}.`)).toEqual([]);
    expect(wrongSize(`${text(17)} ${'3,600 '.repeat(5).trim()}.`)).toHaveLength(1);
  });
});

describe('a rehearsal without her', () => {
  const text = 'A cow walked into the school and nobody knew why. '.repeat(5).trim();

  it('has the words of the text at about her pace, from the first frame on', () => {
    const { sound, cut, words, wrong, look } = rehearsal(text);
    expect(sound).toBeNull();
    expect(words.map(({ word }) => word).join(' ')).toBe(text);
    expect(words[0]?.start).toBe(0);
    // She says 14 letters a second, and the video ends 0.2 s after her.
    expect(text.length / cut.over).toBeGreaterThan(13);
    expect(text.length / cut.over).toBeLessThan(15.5);
    expect(cut.seconds - cut.over).toBeCloseTo(0.2, 1);
    expect([wrong, look]).toEqual([[], []]);
  });

  it('says when it would be no video', () => {
    expect(rehearsal('A cow walked in and stayed.').wrong.join()).toContain('not 12 to 26');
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

/** What she says of an evening. */
const told = (ready: Ready): string => readScript(readyScript(ready).lines).text;

/** Her sentences; the full stops of "Washington, D.C." end none. */
const sentences = (text: string): string[] => text.replaceAll('D.C.', 'DC').split(/(?<=[.!?])\s+/);

/** Places with names as long as the longest real ones. */
const LONG = [
  { place: 'Sampletonville area, North Carolina', state: 'North Carolina' },
  { place: 'Mocksborough area, South Carolina', state: 'South Carolina' },
  { place: 'Testburg Springs area, Colorado', state: 'Colorado' },
];

/** Every kind of evening with one, two and three areas, each area with a long name. */
function* everyEvening(): Generator<Ready> {
  const comings = ['snow', 'ice', 'winter weather'] as const;
  const alerts = [null, 'winter storm warning', 'ice storm warning', 'blizzard warning'];
  const hours = [null, [2, 6], [22, 3], [10, 12]] as const;
  for (const count of [1, 2, 3]) {
    for (const first of comings) {
      for (const others of count === 1 ? [first] : comings) {
        for (const alert of alerts) {
          for (const cold of [true, false]) {
            for (const heavy of hours) {
              const places = LONG.slice(0, count).map((where, i) => {
                const coming = i === 1 ? others : first;
                return area({
                  ...where,
                  slot: `m-${String(i)}`,
                  chance: [87, 77, 76][i] ?? 0,
                  low: 67,
                  high: 87,
                  coming,
                  outcome: coming === 'snow' ? 'a snow day' : 'no school',
                  alert,
                  cold,
                  heavy: coming === 'snow' ? heavy : null,
                });
              });
              yield evening(...places);
            }
          }
        }
      }
    }
  }
}

describe('the words of a "get ready" video', () => {
  it('names each area with its own chance, the highest first', () => {
    const ready = evening(area(), second);
    expect(inOrder(ready).map(({ slot }) => slot)).toEqual(['m-2', 'm-1']);
    expect(shown(ready)).toBe(
      'Snow day tomorrow? / An 81% chance / around Sampleton, New York. / 73% / ' +
        'around Testville, Indiana. / Snow is in the forecast, / the heaviest from 2–6 AM. / ' +
        "There's a / winter storm warning out. / " +
        'Each district decides, / so keep your fingers crossed. / ' +
        'Snowlight checks for closings / all night while you sleep.',
    );
    const { areaLines, weatherLine, endLine, lines } = readyScript(ready);
    expect(areaLines).toEqual([0, 1]);
    expect(lines[weatherLine]).toContain('forecast');
    expect(lines[endLine]).toContain('Snowlight checks');
  });

  it('ends on what Snowlight does that night, in fewer words the more there is to tell', () => {
    const third = area({ slot: 'm-3', place: 'Mockville area, Michigan', state: 'Michigan' });
    const long = 'Snowlight checks for closings all night while you sleep.';
    expect(sentences(told(evening(area()))).at(-1)).toBe(long);
    expect(sentences(told(evening(area(), second))).at(-1)).toBe(long);
    const three = evening(area({ alert: null }), second, third);
    expect(told(three)).toContain('For alerts, check the National Weather Service.');
    expect(sentences(told(three)).at(-1)).toBe(
      'Each district decides, and Snowlight checks for closings all night.',
    );
    // Three areas, and each says what its number is the chance of: no time for the rest.
    const icy = { ...second, outcome: 'no school', coming: 'ice' } as const;
    const full = evening(area({ alert: null }), icy, third);
    expect(told(full)).not.toContain('For alerts');
    expect(sentences(told(full)).at(-1)).toBe(
      'Each district decides, and Snowlight checks all night.',
    );
    // A warning every area is under is told all the same.
    expect(told(evening(area(), icy, third))).toContain("There's a winter storm warning out.");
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

  it('is as long as a video may be and names Snowlight last, however much there is to tell', () => {
    const evenings = [
      ...everyEvening(),
      evening(area({ kind: 's', place: 'Indiana', low: 73, high: 73, heavy: null })),
      evening(area({ kind: 'd', place: 'Test schools, Indiana', heavy: null, alert: null })),
      evening(area({ place: 'Washington, D.C. area', state: 'the District of Columbia' })),
    ];
    expect(evenings).toHaveLength(675);
    for (const one of evenings) {
      const text = told(one);
      expect([text, ...rehearsal(text).wrong, ...wrongText(text)]).toEqual([text]);
      const said = sentences(text);
      expect(said.at(-1)).toMatch(/\bSnowlight checks\b.* all night\b/);
      expect(said.slice(0, -1).join(' ')).not.toMatch(/snowlight/i);
      const { lines, endLine } = readyScript(one);
      expect(endLine).toBe(lines.length - 1);
      expect(text).toContain('Each district decides');
    }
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
            expect(words).toContain('Each district decides');
            // She never says the address, nor sends anyone to it.
            expect(wrongText(readScript(readyScript(evening(one)).lines).text)).toEqual([]);
            expect(words).toMatch(/73%/);
          }
        }
      }
    }
  });

  it('says in the post whose number it is, and has the address there', () => {
    const post = readyPost(evening(area()), '5:04 PM ET');
    expect(post).toContain('Testville area, Indiana: 73% chance of a snow day tomorrow');
    expect(post).toContain('Our estimate at 5:04 PM ET. Each district decides.');
    expect(post).toContain('snowlightmap.com');
    expect(post).not.toMatch(/voice/i);
  });
});

describe('the stories (stories.json)', () => {
  const tales = readTales();

  it('has at least 30, each whole, each from two sources, each under its own key', () => {
    expect(tales.flatMap(wrongWith)).toEqual([]);
    expect(tales.length).toBeGreaterThanOrEqual(30);
    expect(new Set(tales.map(({ key }) => key)).size).toBe(tales.length);
  });

  it('brings each back to Snowlight in its last sentence, and names it nowhere else', () => {
    for (const { key, lines } of tales) {
      const said = sentences(readScript(lines).text);
      expect([key, said.at(-1)]).toEqual([key, expect.stringMatching(/\bSnowlight\b/)]);
      expect([key, said.slice(0, -1).join(' ')]).toEqual([
        key,
        expect.not.stringMatching(/snow ?light/i),
      ]);
      // The address stands on the picture: she never says it.
      expect(said.join(' ')).not.toMatch(/\bdot\b|\.com|light ?map/i);
    }
  });

  it('says where and in which year right after what happened, and never the name of the school', () => {
    for (const tale of tales) {
      const text = readScript(tale.lines).text;
      const [, where = ''] = sentences(text);
      expect([tale.key, where]).toEqual([
        tale.key,
        expect.stringMatching(new RegExp(`^[A-Z].*, ${tale.date.slice(0, 4)}\\.$`)),
      ]);
      expect([tale.town, stateName(tale.state)].some((name) => where.includes(name))).toBe(true);
      // The camera jumps out to the country on the second line.
      expect(readScript([tale.lines[1] ?? '']).text.startsWith(where)).toBe(true);
      expect(text).not.toContain(tale.school);
    }
  });

  it('is as long as a video may be, each', () => {
    for (const { key, lines } of tales) {
      expect([key, ...wrongSize(readScript(lines).text)]).toEqual([key]);
    }
  });

  it('holds nothing sad, frightening or unkind', () => {
    const words =
      /\b(dea(d|th)|died|dies|kill|injur|hurt|sick|ill\b|illness|hospital|attack|shoot|shot|gun|bomb|threat|weapon|abuse|drug|lawsuit|sued|arrest|police|vomit|stupid|dumb|poor)/i;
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
    expect(wrong({ lines: good.lines.slice(0, 3) })).toContain('four lines');
    expect(wrong({ lines: [...good.lines, 'See more at snowlightmap.com.'] })).toContain(
      'advertises',
    );
    expect(wrong({ lines: good.lines.slice(0, -1) })).toContain('does not name Snowlight');
    expect(wrong({ lines: ['It closed, says Snowlight.', ...good.lines] })).toContain(
      'names Snowlight before the end',
    );
    expect(wrong({ state: 'ZZ' })).toContain('no such state');
  });

  it('knows a school by its own name or its town, not by the words every school has', () => {
    const tale = { school: 'Northeast High School', town: 'Philadelphia' };
    expect(isOf(tale, ['Northeast High School', 'Philadelphia City SD'])).toBe(true);
    expect(isOf(tale, ['Austin High School', 'Houston ISD'])).toBe(false);
  });

  it('gives its post the place, the day, the address, the sources and the map credit', () => {
    for (const tale of tales) {
      const post = talePost(tale);
      expect(post).toContain(longDate(tale.date));
      expect(post).toContain('snowlightmap.com');
      expect(post).not.toMatch(/voice|live map/i);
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
