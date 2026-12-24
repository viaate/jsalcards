// @vitest-environment node
/**
 * The voice of a storm's reel (video/script-cli.ts): what a script may say, how her words and the
 * picture's clock go together, and that no letter is paid for twice. Every storm here is made up,
 * and nothing reaches the network.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CLOSED, LATE } from '../video/record.ts';
import type { Change, Shown } from '../video/record.ts';
import { checkScript, minuteOf, placeMoments, readScript } from '../video/script-check.ts';
import type { Checked, Moment } from '../video/script-check.ts';
import { namesOf } from '../video/script-day.ts';
import { factsOf } from '../video/script-facts.ts';
import { claimsOf, numberAt, sentencesOf, tokensOf } from '../video/script-read.ts';
import { countAt } from '../video/script-scene.ts';
import type { Scene, Where } from '../video/script-scene.ts';
import { voicePlan } from '../video/voice-plan.ts';
import { heardIn, loudness } from '../video/voice-sound.ts';
import { cutOf, gapsOf, minuteAt, pairsOf, readLetters, wordsOf } from '../video/voice-times.ts';
import type { Letters } from '../video/voice-times.ts';
import { MODEL, filesOf, speak } from '../video/voice.ts';
import type { Outside } from '../video/voice.ts';

/** A Tuesday: the evening before is Monday's, and people watch on Wednesday. */
const DAY = '2027-02-02';

const CITIES = [
  { name: 'Flint', state: 'MI' },
  { name: 'Detroit', state: 'MI' },
  { name: 'Indianapolis', state: 'IN' },
];

/** `count` schools of one place, coming on one a minute from `from`. */
interface Wave {
  state: string;
  city?: string;
  from: number;
  count: number;
  status?: Shown;
  north?: number;
}

function sceneOf(waves: readonly Wave[], states: readonly string[] = ['MI']): Scene {
  const where: Where[] = [];
  const changes: Change[] = [];
  for (const { state, city, from, count, status = CLOSED, north = 0.2 } of waves) {
    for (let i = 0; i < count; i++) {
      const school = where.push({ state, city: city ?? null, east: 0.8, north }) - 1;
      changes.push({ school, minute: from + i, status });
    }
  }
  changes.sort((a, b) => a.minute - b.minute);
  return {
    day: DAY,
    name: states.length === 1 ? 'Michigan' : 'The Great Lakes',
    states: new Set(states),
    letters: 'ET',
    changes,
    where,
    lead: CLOSED,
    start: changes[0]?.minute ?? 0,
    end: changes.at(-1)?.minute ?? 0,
  };
}

/** Eight schools around Flint on Monday evening, a quiet night, 230 more from five on, to 9:10. */
const STORM = sceneOf([
  { state: 'MI', city: 'Flint, MI', from: -240, count: 8 },
  { state: 'MI', city: 'Detroit, MI', from: 300, count: 230 },
  { state: 'MI', city: 'Detroit, MI', from: 500, count: 51, status: LATE },
]);

const TEXT =
  'So Monday night, a few schools around Flint call it off, and that looks like all of it. ' +
  'Then Michigan sleeps. And right around five A.M. it starts again. One hundred closed. ' +
  'By eight it is more than a hundred and fifty, and fifty more start late.';
const MOMENTS: Moment[] = [
  { words: 'Monday night, a few schools around Flint', at: '8:05 PM' },
  { words: 'right around five A.M.', at: '5:02 AM' },
  { words: 'One hundred closed', at: '6:35 AM' },
  { words: 'By eight it is more than a hundred and fifty', at: '7:50 AM' },
  { words: 'fifty more start late', from: '8:10 AM', at: '9:10 AM' },
];

function check(text: string, moments: readonly Moment[], scene = STORM): Checked {
  const { names, parts } = namesOf(scene.states, scene.where, CITIES);
  return checkScript({ day: DAY, place: 'michigan', text, moments }, scene, names, parts);
}

/** What is wrong with one sentence that is said at one time, the text's length aside. */
function wrongs(text: string, at: string, scene = STORM, from?: string): string[] {
  const words = text.replace(/[.!?]$/, '');
  const moment = from === undefined ? { words, at } : { words, at, from };
  return check(text, [moment], scene).wrong.filter(
    (line) => !/^it has \d+ letters|seconds to say|last sentence/.test(line),
  );
}

describe('reading a script', () => {
  it('reads numbers as they are said', () => {
    const value = (text: string): number | undefined => numberAt(tokensOf(text), 0)?.value;
    expect(value('seven hundred')).toBe(700);
    expect(value('six hundred seventy-three closed')).toBe(673);
    expect(value('a hundred and fifty')).toBe(150);
    expect(value('one thousand two hundred and six')).toBe(1206);
    expect(value('fifteen hundred')).toBe(1500);
    expect(value('two hundred and Michigan')).toBe(200);
    // A full stop ends a number: these are two.
    expect(value('five hundred. Seven hundred')).toBe(500);
    expect(value('schools')).toBeUndefined();
  });

  it('tells a clock time from a count', () => {
    const clocks = (text: string): unknown[] =>
      claimsOf(text, []).flatMap((claim) =>
        claim.is === 'clock' ? [[claim.minute, claim.half, claim.how]] : [],
      );
    expect(clocks('right around five A.M., it starts')).toEqual([[300, 'am', 'around']]);
    expect(clocks("it's not even five thirty.")).toEqual([[330, null, 'before']]);
    expect(clocks('at half past six in the morning')).toEqual([[390, 'am', 'at']]);
    expect(clocks('quarter to ten at night')).toEqual([[585, 'pm', 'at']]);
    expect(clocks('by seven, it is over')).toEqual([[420, null, 'by']]);
    expect(clocks("by seven it's over")).toEqual([[420, null, 'by']]);
    expect(clocks('by seven schools')).toEqual([]);
    expect(clocks('five hundred closed')).toEqual([]);
  });

  it('knows where a sentence ends, A.M. and St. Louis included', () => {
    const last = (text: string): string[] => (sentencesOf(text).at(-1) ?? []).map((t) => t.word);
    expect(sentencesOf('Around five A.M. Detroit wakes up.')).toHaveLength(1);
    expect(sentencesOf('It is five A.M. And it goes on.')).toHaveLength(2);
    expect(sentencesOf('It starts in St. Louis tonight.')).toHaveLength(1);
    expect(last('More than nine hundred schools. Closed.')).toEqual(['closed']);
  });

  it('reads the clock of the evening before and of the day', () => {
    expect(minuteOf('5:05 AM')).toBe(305);
    expect(minuteOf('8:10 PM')).toBe(-230);
    expect(minuteOf('12:30 AM')).toBe(30);
    expect(minuteOf('12:00 PM')).toBe(720);
    expect(minuteOf('17:05')).toBeNull();
  });

  it('refuses a file that is no script, and says what is missing', () => {
    const good = { day: DAY, place: 'michigan', text: TEXT, moments: MOMENTS };
    expect(readScript(good)).toEqual(good);
    expect(() => readScript({ ...good, day: '2027-02-30' })).toThrow('"day"');
    expect(() => readScript({ ...good, moments: [] })).toThrow('"moments"');
    expect(() => readScript({ ...good, moments: [{ words: 'So', at: '25:00' }] })).toThrow(
      'moment 1',
    );
  });

  it('finds the words of a moment as whole words, one after the other', () => {
    const at = (words: string, text: string): number | undefined =>
      placeMoments({ text, moments: [{ words, at: '5:00 AM' }] })[0]?.from;
    expect(at('late', 'Later they start late.')).toBe(17);
    expect(at('gone', 'All of it.')).toBeUndefined();
  });
});

describe('the script held to the record', () => {
  it('takes a script that is true', () => {
    const { wrong, counts } = check(TEXT, MOMENTS);
    expect(wrong).toEqual([]);
    expect(counts.map(({ words }) => words)).toEqual([
      '"few"',
      '"One hundred"',
      '"more than a hundred and fifty"',
    ]);
  });

  it('never lets a count be rounded up, nor say too little', () => {
    // 108 are closed at 6:39.
    expect(wrongs('One hundred closed.', '6:39 AM')).toEqual([]);
    expect(wrongs('More than one hundred closed.', '6:39 AM')).toEqual([]);
    expect(wrongs('One hundred ten closed.', '6:39 AM')[0]).toContain('not so many yet');
    expect(wrongs('Two hundred closed.', '6:39 AM')[0]).toContain('108 closed');
    expect(wrongs('Fifty closed.', '6:39 AM')[0]).toContain('too little');
    expect(wrongs('Almost two hundred closed.', '8:00 AM')[0]).toContain('never rounded');
    expect(wrongs('Exactly one hundred eight closed.', '6:39 AM')).toEqual([]);
    expect(wrongs('Exactly one hundred closed.', '6:39 AM')[0]).toContain('108');
  });

  it('counts in the place the words name, and the kind they name', () => {
    expect(wrongs('Eight schools around Flint closed.', '6:39 AM')).toEqual([]);
    expect(wrongs('One hundred closed around Flint.', '6:39 AM')[0]).toContain('8 closed in Flint');
    expect(wrongs('Fifty start late.', '9:10 AM')).toEqual([]);
    expect(wrongs('Fifty closed.', '9:10 AM')).toHaveLength(1);
    expect(wrongs('More than two hundred closed, fifty start late.', '9:10 AM')).toEqual([]);
  });

  it('takes a stretch of time by its two ends', () => {
    expect(wrongs('Fifty more in fifty minutes.', '6:00 AM', STORM, '5:10 AM')).toEqual([]);
    expect(wrongs('Fifty more in twenty minutes.', '6:00 AM', STORM, '5:10 AM')).toHaveLength(1);
    expect(wrongs('Sixty more.', '6:00 AM', STORM, '5:10 AM')[0]).toContain('it was 50');
    expect(wrongs('Fifty more.', '6:00 AM')[0]).toContain('"from"');
    expect(wrongs('Nothing for eight hours.', '4:50 AM', STORM, '8:50 PM')).toEqual([]);
    expect(wrongs('Nothing at all.', '5:30 AM', STORM, '8:50 PM')[0]).toContain('31 came on');
  });

  it('knows "closed" by every word for it', () => {
    // Forty-one late by 8:00, and three closed.
    const lates = sceneOf([
      { state: 'MI', city: 'Flint, MI', from: 300, count: 3 },
      { state: 'MI', city: 'Detroit, MI', from: 400, count: 60, status: LATE },
    ]);
    for (const words of ['call off school', 'cancel', 'shut down', 'call it off', 'stay shut']) {
      expect(wrongs(`Fifty schools ${words}.`, '7:29 AM', lates)[0]).toContain('3 closed');
      expect(wrongs(`Three schools ${words}.`, '7:29 AM', lates)).toEqual([]);
    }
    expect(wrongs('Fifty schools start late.', '7:29 AM', lates)).toEqual([]);
    expect(wrongs('Detroit calls off school.', '7:29 AM', lates)[0]).toContain('none is closed');
  });

  it('holds "another" as "more", which needs the time it starts at', () => {
    expect(wrongs('Another one hundred closed.', '6:39 AM')[0]).toContain('"from"');
    expect(wrongs('Another fifty closed.', '6:00 AM', STORM, '5:10 AM')).toEqual([]);
  });

  it('holds a number to the day and the hour named before it in its sentence', () => {
    const two = (time: string, at: string, rest: string, then: string): Checked => {
      const text = `${time} ${rest}.`;
      return check(text, [
        { words: time, at },
        { words: rest, at: then },
      ]);
    };
    const wrongOf = (...given: Parameters<typeof two>): string =>
      two(...given)
        .wrong.filter((line) => !/letters|seconds/.test(line))
        .join();
    expect(wrongOf('Monday night,', '8:05 PM', 'two hundred closed', '8:20 AM')).toContain(
      '"two hundred" is heard with "Monday night", and it is of 8:20 AM',
    );
    expect(wrongOf('By five A.M.,', '5:00 AM', 'one hundred closed', '6:39 AM')).toContain('heard');
    expect(wrongOf('By six,', '6:00 AM', 'more than sixty closed', '6:02 AM')).toBe('');
    // At an hour, or a sentence later, is a manner of telling.
    const later = two('Five A.M. hits, and', '5:00 AM', 'one hundred closed', '6:39 AM');
    expect(later.wrong.join()).not.toContain('heard');
    expect(later.look.join()).toContain('"one hundred" is heard with "Five A.M."');
    expect(wrongOf('Monday night.', '8:05 PM', 'One hundred closed', '6:39 AM')).toBe('');
  });

  it('takes the last count at the last minute the clock shows', () => {
    const inside = { ...STORM, end: STORM.end + 0.999 };
    const lastly: Scene = {
      ...inside,
      where: [...STORM.where, { state: 'MI', city: null, east: 0.8, north: 0.2 }],
      changes: [
        ...STORM.changes,
        { school: STORM.where.length, minute: STORM.end + 0.7, status: CLOSED },
      ],
    };
    expect(wrongs('Two hundred thirty-nine closed.', '9:10 AM', lastly)).toEqual([]);
    expect(factsOf(lastly).join('\n')).toMatch(/9:10 AM {2}239 closed, 51 late/);
    // Nor is a number said to be passed at a time after the end.
    const late = sceneOf([{ state: 'MI', from: 300, count: 100 }]);
    const over = {
      ...late,
      end: 399.8,
      changes: late.changes.map((one) => ({ ...one, minute: one.minute + 0.8 })),
    };
    expect(factsOf(over).join('\n')).toMatch(/6:39 AM {2}100: 100 closed/);
  });

  it('names a country only over a picture of one', () => {
    expect(wrongs('One hundred closed across the country.', '6:39 AM')[0]).toContain(
      'of Michigan alone',
    );
    expect(wrongs('One hundred closed across Michigan.', '6:39 AM')).toEqual([]);
  });

  it('takes a place and a number in one sentence as one statement', () => {
    const said = (text: string, words: string): string =>
      check(text, [
        { words: 'Around Flint', at: '6:38 AM' },
        { words, at: '6:39 AM' },
      ]).wrong.join();
    expect(said('Around Flint, one hundred closed.', 'one hundred closed')).toContain(
      'say "across Michigan"',
    );
    const across = 'one hundred closed across Michigan';
    expect(said(`Around Flint it goes on, and ${across}.`, across)).not.toContain('comes after');
  });

  it('compares no places, and says "mostly" only of where most are', () => {
    expect(wrongs('Detroit has more than Flint.', '6:39 AM').join()).toContain('say the numbers');
    expect(wrongs('Detroit gets more than all the others.', '6:39 AM')[0]).toContain('numbers');
    for (const words of [
      'And then not a single one closes.',
      'Then the rest of them close too.',
      'Then they open on time after all.',
      'By then they are open again.',
      'Every last school is closed.',
      'No kid in Michigan is in class.',
      'No place has more of them than Detroit.',
    ]) {
      expect(wrongs(words, '6:39 AM').join(), words).toMatch(
        /the facts do not|the record does not/,
      );
    }
    expect(wrongs('Detroit gets it the hardest.', '6:39 AM')[0]).toContain('numbers');
    expect(wrongs('It is mostly Flint.', '6:39 AM')[0]).toContain('8 of 108');
    expect(wrongs('It is mostly southern Michigan.', '6:39 AM')).toEqual([]);
  });

  it('counts schools that closed, and nothing else', () => {
    expect(wrongs('One hundred little kids sleep in.', '6:39 AM')[0]).toContain('only schools');
    expect(wrongs('One hundred schools stay open.', '6:39 AM')[0]).toContain('stayed open');
    expect(wrongs('One hundred are still open.', '6:39 AM')[0]).toContain('stayed open');
    expect(wrongs('Fifty schools open late.', '9:10 AM')).toEqual([]);
    expect(wrongs('Not even one hundred closed.', '6:39 AM')[0]).toContain('never rounded');
    expect(wrongs('Just one small town calls off school.', '6:39 AM')[0]).toContain('only schools');
    expect(wrongs('Only one little school closed.', '6:39 AM')[0]).toContain('108 closed');
    expect(wrongs('One big jump, one by one, in one go.', '6:39 AM')).toEqual([]);
    expect(wrongs('One hundred closed, and the kids sleep in.', '6:39 AM')).toEqual([]);
    // A number said short is no clock time.
    expect(wrongs('Six thirty closed.', '6:30 AM')[0]).toContain('said whole');
    expect(wrongs('At six thirty schools go on closing.', '6:30 AM')).toEqual([]);
  });

  it('reads halves of hours, "more than", and what comes before and after the dark', () => {
    const over = (text: string, at: string, from: string): string[] =>
      wrongs(text, at, STORM, from);
    expect(over('An hour and a half of it.', '6:30 AM', '5:00 AM')).toEqual([]);
    expect(over('An hour and a half of it.', '6:00 AM', '5:00 AM')[0]).toContain('60 minutes');
    expect(over('Six and a half hours of it.', '4:30 AM', '10:00 PM')).toEqual([]);
    expect(over('Two hours and a half of it.', '7:30 AM', '5:00 AM')).toEqual([]);
    expect(over('More than seven hours of it.', '4:50 AM', '10:00 PM')).toHaveLength(1);
    expect(over('More than six hours of it.', '4:30 AM', '10:00 PM')).toEqual([]);
    expect(over('For a few hours, it goes on.', '6:39 AM', '4:39 AM')).toEqual([]);
    expect(over('A couple of hours later.', '6:39 AM', '4:39 AM')).toEqual([]);
    expect(wrongs('After midnight, it goes on.', '4:30 AM')).toEqual([]);
    expect(wrongs('Before dawn, it goes on.', '6:39 AM')).toEqual([]);
    expect(wrongs('Before dawn, it goes on.', '7:40 AM')).toHaveLength(1);
    expect(wrongs('Before sunrise, it goes on.', '8:20 AM')).toHaveLength(1);
  });

  it('holds a clock time to the clock on the picture', () => {
    expect(wrongs('It is five A.M. now.', '5:05 AM')).toEqual([]);
    expect(wrongs('It is five A.M. now.', '5:25 AM')).toHaveLength(1);
    expect(wrongs('It is five P.M. now.', '5:05 AM')).toHaveLength(1);
    expect(wrongs('By seven, it goes on.', '7:20 AM')).toHaveLength(1);
    expect(wrongs('By mid-morning, it goes on.', '9:00 AM')).toEqual([]);
    expect(wrongs('By mid-morning, it goes on.', '6:00 AM')).toHaveLength(1);
  });

  it('names the days as they are right on the morning after', () => {
    expect(wrongs('Monday night, it starts.', '8:03 PM')).toEqual([]);
    expect(wrongs('Tuesday morning, it goes on.', '6:00 AM')).toEqual([]);
    expect(wrongs('Tuesday night, it starts.', '8:03 PM')[0]).toContain('Monday');
    // On Wednesday morning, last night is Tuesday's.
    expect(wrongs('Last night, it starts.', '8:03 PM')[0]).toContain('Wednesday morning');
    for (const word of ['Today', 'Tonight', 'This morning', 'Tomorrow']) {
      expect(wrongs(`${word}, it goes on.`, '6:00 AM')).toHaveLength(1);
    }
    expect(wrongs('Yesterday morning, it goes on.', '6:00 AM')).toEqual([]);
  });

  it('takes only places the map names, where something happened by then', () => {
    expect(wrongs('Detroit wakes up.', '5:05 AM')).toEqual([]);
    expect(wrongs('Detroit wakes up.', '8:06 PM')[0]).toContain('no school there');
    expect(wrongs('Indiana wakes up.', '5:05 AM')[0]).toContain('Michigan alone');
    expect(wrongs('And then Lakeside closes.', '5:05 AM')[0]).toContain('"Lakeside"');
    expect(wrongs('Lakeside closes.', '5:05 AM')[0]).toContain('school or a district');
    expect(wrongs('It is all in southern Michigan.', '5:05 AM')).toEqual([]);
    expect(wrongs('It is all in northern Michigan.', '5:05 AM')).toHaveLength(1);
  });

  it('believes "starts late" only of a place that mostly does', () => {
    const lakes = sceneOf(
      [
        { state: 'MI', from: 300, count: 60 },
        { state: 'IN', from: 330, count: 40, status: LATE },
      ],
      ['MI', 'IN'],
    );
    expect(wrongs("Indiana's just like, eh, we'll start late.", '6:05 AM', lakes)).toEqual([]);
    expect(wrongs("Michigan's just like, eh, we'll start late.", '5:50 AM', lakes)).toHaveLength(1);
  });

  it('keeps the moments in the order of the text and of time', () => {
    const swapped = check(TEXT, [MOMENTS[1], MOMENTS[0]] as Moment[]);
    expect(swapped.wrong.join('\n')).toContain('moments go in its order');
    const back = MOMENTS.map((moment, i) => (i === 1 ? { ...moment, at: '8:04 PM' } : moment));
    expect(check(TEXT, back).wrong.join('\n')).toContain('it only runs on');
    const over = MOMENTS.map((moment, i) => (i === 4 ? { ...moment, at: '9:30 AM' } : moment));
    expect(check(TEXT, over).wrong.join('\n')).toContain('the video runs from 8:00 PM to 9:10 AM');
    const untold = check(TEXT, MOMENTS.slice(1));
    expect(untold.wrong).toContain('"few" is in no moment, so nothing says when it is true');
  });

  it.each([
    ['Look it up on Snowlight.', 'address'],
    ['It is all on the map.', 'address'],
    ['Go to snowlightmap dot com.', 'address'],
    ['And it is free.', 'ad'],
    ['Make sure to set no alarm.', 'nothing to do'],
    ['Stay safe out there.', 'nothing to do'],
    ['Two buses crash on the ice.', 'nobody hurt'],
    ['The school district calls it off.', 'no single school'],
    ['Every school is closed.', 'stayed open'],
    ['The biggest storm in years.', 'do not hold it'],
    ['Fifty districts closed.', 'counts only schools'],
    ['It is 5 now.', 'as words'],
    ['And then \u2014 more.', 'pause or stumble'],
    ['[laughs] And then more.', 'pause or stumble'],
  ])('does not say "%s"', (text, why) => {
    expect(wrongs(text, '5:30 AM').join('\n')).toContain(why);
  });

  it.each([
    'And nobody in Michigan has school at all.',
    'Everything in Michigan is closed now.',
    'No one opens on time.',
    'All of Michigan is closed.',
    'The whole place starts late.',
    'Most of Michigan calls it off.',
    'Half of Michigan is closed.',
    'Then they all cancel.',
    'The schools all closed.',
  ])('never says how many stayed open: "%s"', (text) => {
    expect(wrongs(text, '9:00 AM').join('\n')).toContain('how many stayed open');
  });

  it('lets everybody go to bed', () => {
    const fine = 'Everybody goes to bed. All of a sudden, one hundred are closed.';
    expect(wrongs(fine, '6:39 AM')).toEqual([]);
    expect(wrongs('And the whole night, not one closes.', '4:00 AM').join()).not.toContain('open');
  });

  it('says so when a cause is named', () => {
    const { look } = check('And the power is out all over town.', MOMENTS);
    expect(look.join('\n')).toContain('"power": the record does not say why');
  });

  it('lets a first "few" be no few on the big number beside it', () => {
    const early = sceneOf([
      { state: 'MI', city: 'Flint, MI', from: -240, count: 8 },
      { state: 'MI', city: 'Detroit, MI', from: -239, count: 60 },
      { state: 'MI', city: 'Detroit, MI', from: 300, count: 230 },
    ]);
    expect(wrongs('A few schools around Flint close.', '8:05 PM', early)).toEqual([]);
    expect(wrongs('A few schools around Flint close.', '8:20 PM', early)[0]).toContain(
      'all of Michigan, is 28',
    );
    // Once she has said a number, a few more somewhere are only that.
    const after = check(
      'Fifty closed. And a few schools around Flint close.',
      [
        { words: 'Fifty closed', at: '8:50 PM' },
        { words: 'a few schools around Flint close', at: '8:55 PM' },
      ],
      early,
    );
    expect(after.wrong.join('\n')).not.toContain('few');
    const { look } = check('A few small towns call it off.', MOMENTS, early);
    expect(look.join('\n')).toContain('"few small towns": the map counts schools');
  });

  it('lets her never wait before her last word', () => {
    const end = (last: string): string =>
      check(`It is over. ${last}`, [{ words: 'It is over', at: '9:00 AM' }]).wrong.join('\n');
    expect(end('Closed.')).toContain('last sentence');
    expect(end('All of it, closed.')).toContain('before the last word');
    expect(end('And it all stays closed.')).not.toMatch(/last/);
    expect(end('And it all stays closed')).toContain('full stop');
  });

  it('holds the length to what a reel and the letters allow', () => {
    expect(check('It is over and done.', MOMENTS).wrong[0]).toContain('200 to 330');
    const long = `${'and it goes on '.repeat(21)}for good.`;
    expect(check(long, MOMENTS).wrong.join('\n')).toContain('seconds to say');
  });

  it('says when a number can be heard as that of the place before it', () => {
    const { look } = check('Eight schools around Flint. One hundred closed.', [
      { words: 'Eight schools around Flint', at: '5:01 AM' },
      { words: 'One hundred closed', at: '6:35 AM' },
    ]);
    expect(look.join('\n')).toContain('it is the number of Michigan');
  });
});

describe('the facts', () => {
  const facts = factsOf(STORM).join('\n');

  it('say when it starts, how quiet the night is and when each number is passed', () => {
    expect(facts).toContain('Say "Monday night" and "Tuesday morning"');
    expect(facts).toContain('people watch on Wednesday morning');
    expect(facts).toMatch(/Mon {2}8:00 PM {2}the first: 1 closed, 0 late \(around Flint 1\)/);
    expect(facts).toMatch(/Mon {2}8:0\d PM to Tue {2}5:0\d AM {2}only \d came on/);
    expect(facts).toMatch(/Tue {2}6:31 AM {2}100: 100 closed/);
    expect(facts).toMatch(/Tue {2}9:10 AM {2}238 closed, 51 late/);
  });

  it('offer no night to a story that starts after it', () => {
    const later = factsOf(sceneOf([{ state: 'MI', from: 300, count: 20 }])).join('\n');
    expect(later).toContain('Say "Tuesday morning"');
    expect(later).not.toContain('Say "Monday night"');
  });

  it('give only numbers the checker takes', () => {
    // Each line of the numbers passed, said at its own time.
    const passed = [...facts.matchAll(/^Tue +(\d+:\d\d AM) {2}(100|150|200): \d+ closed/gm)];
    expect(passed.map(([, , count]) => count)).toEqual(['100', '150', '200']);
    const words: Record<string, string> = {
      '100': 'One hundred',
      '150': 'One hundred fifty',
      '200': 'Two hundred',
    };
    for (const [, at = '', count = ''] of passed) {
      expect(wrongs(`${words[count] ?? ''} closed.`, at)).toEqual([]);
    }
  });
});

/** What the accepted reel says, and when its voice says each word: start and end in seconds. */
const SAID =
  "So Monday night, it starts with a few schools in Missouri. Everybody goes to bed. And then, right around five A.M., Michigan wakes up. Five hundred closed. Seven hundred! Indiana's just like, eh, we'll start late. And by mid-morning, more than nine hundred schools are closed.";
const TIMES =
  '0-0.24 0.48-0.72 0.8-1.2 1.28-1.36 1.44-1.68 1.72-1.76 1.84-1.92 2-2.16 2.24-2.56 2.6-2.64 2.72-3.44 3.68-4 4.04-4.24 4.28-4.32 4.4-4.92 5.12-5.28 5.44-5.84 6-6.16 6.24-6.48 6.64-6.8 6.96-7.68 7.76-8.16 8.2-8.4 8.48-8.96 9.2-9.44 9.68-10.08 10.24-11.04 11.12-11.44 11.52-12.16 12.32-12.8 12.88-13.04 13.12-13.36 13.52-13.92 13.96-14.08 14.2-14.32 14.4-14.72 15.04-15.12 15.24-15.36 15.44-16.16 16.24-16.4 16.56-16.72 16.8-17.04 17.28-17.68 17.76-18.16 18.24-18.32 18.6-19.12';

/** The letters of `text`, each word's spread evenly over its time ("0.48-0.72"). */
function lettersOf(text: string, times: string): Letters {
  const spans = times.split(' ').map((span) => span.split('-').map(Number));
  const starts: number[] = [];
  const ends: number[] = [];
  text.split(' ').forEach((word, i) => {
    const [from = 0, to = 0] = spans[i] ?? [];
    if (i > 0) {
      starts.push(ends.at(-1) ?? 0);
      ends.push(from);
    }
    for (let n = 0; n < word.length; n++) {
      starts.push(from + ((to - from) * n) / word.length);
      ends.push(from + ((to - from) * (n + 1)) / word.length);
    }
  });
  return { characters: text.split(''), starts, ends };
}

describe('the clock follows the voice', () => {
  const letters = lettersOf(SAID, TIMES);
  const words = wordsOf(letters);
  // Measured in its file: the first sound at 0.05 s and the last at 18.92.
  const cut = cutOf(words, { from: 0.05, to: 18.92 });

  it('starts on her first sound and ends 0.2 s after her last', () => {
    expect(cut.skip).toBe(0.05);
    expect(cut.over).toBeCloseTo(18.87);
    expect(cut.seconds).toBeCloseTo(19.07, 1);
    expect(Math.abs(cut.seconds * 30 - Math.round(cut.seconds * 30))).toBeLessThan(1e-9);
    // Sound and times of two takes do not go together.
    expect(() => cutOf(words, { from: 0.05, to: 17 })).toThrow('not of one take');
  });

  it('shows each moment as its first word is heard, and never runs back', () => {
    const moments = placeMoments({
      text: SAID,
      moments: [
        { words: 'a few schools in Missouri', at: '6:36 PM' },
        { words: 'right around five A.M.', at: '5:05 AM' },
        { words: 'Five hundred closed', at: '5:26 AM' },
        { words: 'Seven hundred!', at: '6:01 AM' },
        { words: 'by mid-morning', at: '9:20 AM' },
      ],
    }).filter((moment) => moment !== null);
    const pairs = pairsOf(letters, moments, cut, { start: -409, end: 645 });
    expect(pairs.map(([second, minute]) => [Number(second.toFixed(2)), minute])).toEqual([
      [0.5, -409],
      [1.79, -324],
      [5.95, 305],
      [9.15, 326],
      [11.07, 361],
      [15.19, 560],
      [18.57, 645],
    ]);
    expect(minuteAt(pairs, 0)).toBe(-409);
    expect(minuteAt(pairs, 7.55)).toBeCloseTo(315.5);
    expect(minuteAt(pairs, 19)).toBe(645);
    expect(() => pairsOf(letters, moments.toReversed(), cut, { start: -409, end: 645 })).toThrow(
      'run back',
    );
  });

  it('shows what she says before the opening is over as it ends, and stands whole at her end', () => {
    const moments = placeMoments({
      text: SAID,
      moments: [
        { words: 'Monday night', at: '6:00 PM' },
        { words: 'nine hundred schools are closed', from: '9:20 AM', at: '10:40 AM' },
      ],
    }).filter((moment) => moment !== null);
    const pairs = pairsOf(letters, moments, cut, { start: -409, end: 645 });
    expect(pairs[0]).toEqual([0.5, -360]);
    expect(pairs.at(-1)?.[0]).toBeCloseTo(18.57);
    expect(pairs.at(-1)?.[1]).toBe(645);
    expect(pairs).toHaveLength(3);
  });

  it('runs through a stretch of time while its words are said', () => {
    const moments = placeMoments({
      text: SAID,
      moments: [{ words: 'Everybody goes to bed', from: '10:00 PM', at: '4:40 AM' }],
    }).filter((moment) => moment !== null);
    const [, from, to] = pairsOf(letters, moments, cut, { start: -409, end: 645 });
    expect(from?.[0]).toBeCloseTo(3.63);
    expect(from?.[1]).toBe(-120);
    expect(to?.[0]).toBeGreaterThan(4.6);
    expect(to?.[1]).toBe(280);
  });

  it('tells a pause of half a second and refuses one of 0.8', () => {
    expect(gapsOf(words)).toEqual([]);
    const { wrong: wrongNow, look } = plan([0.6]);
    expect(wrongNow).toEqual([]);
    expect(look.join('\n')).toContain('a pause of 0.60 s');
    expect(plan([0.9]).wrong.join('\n')).toContain('a pause of 0.90 s');
    expect(plan([0.9]).wrong.join('\n')).toContain('bed. ... And');
  });

  it('refuses a sound that stops before her last word, and tells of one that cuts into it', () => {
    const last = words.at(-1) ?? { start: 0, end: 0 };
    const until = (to: number): ReturnType<typeof voicePlan> =>
      voicePlan({ placed: [], counts: [], times: [] }, STORM, letters, { from: 0.05, to, silences: [] }); // prettier-ignore
    expect(until(last.end).wrong).toEqual([]);
    expect(until(last.end).look.join()).not.toContain('last word');
    expect(until(last.start + 0.05).look.join()).toContain('is cut off');
    expect(until(last.start).wrong.join()).toContain('is not heard');
  });

  /** The plan of the accepted voice with silences of these lengths after "bed.". */
  function plan(silences: readonly number[]): ReturnType<typeof voicePlan> {
    const heard = {
      from: 0.05,
      to: 18.92,
      silences: silences.map((long) => ({ from: 4.8, to: 4.8 + long })),
    };
    return voicePlan({ placed: [], counts: [], times: [] }, STORM, letters, heard);
  }

  it('refuses a voice whose number is not on the picture yet as she says it', () => {
    const text = SAID;
    const moments = placeMoments({ text, moments: [{ words: 'Five hundred', at: '5:10 AM' }] });
    const placed = moments.filter((moment) => moment !== null);
    const [first] = placed;
    const count = { from: first?.from ?? 0, to: first?.to ?? 0, kind: 'closed', part: {} } as const;
    const heard = { from: 0.05, to: 18.92, silences: [] };
    const said = (low: number, high: number): ReturnType<typeof voicePlan> =>
      voicePlan(
        { placed, counts: [{ ...count, words: '"x"', low, high }], times: [] },
        STORM,
        letters,
        heard,
      );
    expect(countAt(STORM, 310).closed).toBe(19);
    expect(said(19, 200).wrong).toEqual([]);
    expect(said(20, 200).wrong[0]).toContain('shows only 19');
    expect(said(10, 19).look.join('\n')).toContain('before she has said');
  });

  it('refuses a number the picture has left before she has said it', () => {
    // Sixty late by 6:00, and all of them closed from 6:01 on, one each minute.
    const scene = sceneOf([{ state: 'MI', from: 300, count: 60, status: LATE }]);
    const changes: Change[] = [
      ...scene.changes,
      ...scene.changes.map(({ school }, i): Change => ({
        school,
        minute: 361 + i,
        status: CLOSED,
      })),
    ];
    const turning: Scene = { ...scene, changes, end: 420 };
    const moments = placeMoments({
      text: SAID,
      moments: [{ words: 'Five hundred', at: '6:00 AM' }],
    });
    const placed = moments.filter((moment) => moment !== null);
    const { from, to } = placed[0] ?? { from: 0, to: 0 };
    const count = { from, to, words: '"x"', kind: 'late', part: {}, low: 60, high: 60 } as const;
    const heard = { from: 0.05, to: 18.92, silences: [] };
    const { wrong } = voicePlan({ placed, counts: [count], times: [] }, turning, letters, heard);
    expect(wrong.join()).toContain('before she has said "x"');
  });

  it('holds a first "few" to the big number until its words are over', () => {
    const words = 'a few schools in Missouri';
    const heard = { from: 0.05, to: 18.92, silences: [] };
    /** The first moment as given, the next one at five in the morning. */
    const said = (more: Pick<Moment, 'at' | 'from'>): ReturnType<typeof voicePlan> => {
      const next = { words: 'right around five A.M.', at: '5:50 AM' };
      const found = placeMoments({ text: SAID, moments: [{ words, ...more }, next] });
      const placed = found.filter((moment) => moment !== null);
      const from = SAID.indexOf('few');
      const until = SAID.indexOf(words) + words.length;
      const few = { from, to: from + 3, words: '"few"', kind: 'closed', part: {} } as const;
      const counts = [{ ...few, low: 2, high: 15, until }];
      return voicePlan({ placed, counts, times: [] }, STORM, letters, heard);
    };
    expect(said({ at: '8:05 PM', from: '8:03 PM' })).toMatchObject({ wrong: [], look: [] });
    expect(said({ at: '5:10 AM', from: '8:03 PM' }).look.join('\n')).toContain(
      'is at 19 by the end',
    );
    expect(said({ at: '5:40 AM', from: '8:03 PM' }).wrong.join('\n')).toContain(
      'so the clock waits',
    );
  });

  it('says when the clock runs past the hour she names while she names it', () => {
    const at = SAID.indexOf('five A.M.');
    const time = {
      from: at,
      to: at + 'five A.M.'.length,
      words: '"five A.M."',
      low: 280,
      high: 320,
    };
    const heard = { from: 0.05, to: 18.92, silences: [] };
    const shown = (clock: string): string => {
      const found = placeMoments({ text: SAID, moments: [{ words: 'right around', at: clock }] });
      const placed = found.filter((moment) => moment !== null);
      const said = { placed, counts: [], times: [time] };
      return voicePlan(said, STORM, letters, heard).look.join('\n');
    };
    expect(shown('4:45 AM')).toBe('');
    expect(shown('5:19 AM')).toContain('as she says "five A.M."');
  });

  it('hears where a voice starts, stops and is silent', () => {
    const rate = 16_000;
    const sound = Float32Array.from({ length: 2 * rate }, (_, i) => {
      const second = i / rate;
      const spoken = (second >= 0.2 && second < 0.8) || (second >= 1.4 && second < 1.7);
      return spoken ? 0.5 * Math.sin(second * 2000) : 0.0005 * Math.sin(second * 900);
    });
    const { from, to, silences } = heardIn(loudness(sound));
    expect(from).toBeCloseTo(0.2, 1);
    expect(to).toBeCloseTo(1.7, 1);
    expect(silences).toHaveLength(1);
    expect((silences[0]?.to ?? 0) - (silences[0]?.from ?? 0)).toBeCloseTo(0.6, 1);
    expect(() => heardIn([])).toThrow('nothing is heard');
  });

  it('does not take times that do not read', () => {
    const row = {
      characters: ['S', 'o'],
      character_start_times_seconds: [0, 0.1],
      character_end_times_seconds: [0.1, 0.2],
    };
    expect(readLetters(row).starts).toEqual([0, 0.1]);
    expect(() => readLetters(null)).toThrow('do not read');
    expect(() => readLetters({ ...row, characters: ['S'] })).toThrow('do not read');
    expect(() => readLetters({ ...row, character_start_times_seconds: [0.3, 0] })).toThrow(
      'backwards',
    );
  });
});

describe('buying the voice', () => {
  const WORDS = 'Eight schools closed.';
  const KEY = 'not-a-real-key';
  let folder = '';
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'storm-voice-'));
  });
  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const alignment = (text: string): object => ({
    characters: text.split(''),
    character_start_times_seconds: Array.from(text, (_, i) => i / 10),
    character_end_times_seconds: Array.from(text, (_, i) => (i + 1) / 10),
  });
  /** The same as the list of what was made has it: how long each letter is, not when it ends. */
  const lengths = (text: string): object => ({
    ...alignment(text),
    character_end_times_seconds: Array.from(text, () => 0.1),
  });
  const SOUND = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2000, 7)]);
  const answer = (text: string): object => ({
    audio_base64: SOUND.toString('base64'),
    alignment: alignment(text),
    normalized_alignment: alignment(text.toUpperCase()),
  });

  /** ElevenLabs in memory. `say` answers a paid request; what it makes is in the list. */
  class Fake {
    used = 100;
    readonly most: number;
    /** Every request, as "POST /v1/...". */
    readonly asked: string[] = [];
    readonly keys = new Set<string | null>();
    readonly waits: number[] = [];
    readonly made: { history_item_id: string; text: string; model_id: string }[] = [];
    private readonly say: (paid: () => void) => Response | Promise<Response>;

    constructor(say: (paid: () => void) => Response | Promise<Response>, most = 10_000) {
      this.say = say;
      this.most = most;
    }

    get posts(): number {
      return this.asked.filter((each) => each.startsWith('POST')).length;
    }

    outside(key?: string): Outside {
      return {
        key,
        now: Date.now,
        wait: (ms) => {
          this.waits.push(ms);
          return Promise.resolve();
        },
        fetch: async (input, init) => {
          const { pathname } = new URL(input as string);
          this.asked.push(`${init?.method ?? 'GET'} ${pathname}`);
          this.keys.add(new Headers(init?.headers).get('xi-api-key'));
          if (pathname === '/v1/voices') {
            return Response.json({
              voices: [
                { name: 'Laura - Quirky', voice_id: 'l', category: 'premade' },
                { name: 'Jessica - Playful, Bright, Warm', voice_id: 'j', category: 'premade' },
              ],
            });
          }
          if (pathname === '/v1/user/subscription') {
            return Response.json({
              character_count: this.used,
              character_limit: this.most,
              next_character_count_reset_unix: 1_801_000_000,
            });
          }
          if (pathname === '/v1/history') {
            // As it really answers for this model: the words are in the dialogue alone.
            const history = this.made.map(({ text, ...item }) => ({
              ...item,
              text: null,
              voice_id: null,
              output_format: 'mp3_44100_128',
              dialogue: [{ text, voice_id: 'j' }],
            }));
            return Response.json({ history });
          }
          if (pathname.endsWith('/audio')) return new Response(SOUND);
          if (pathname.startsWith('/v1/history/')) {
            const item = this.made.find((each) => pathname.endsWith(each.history_item_id));
            return Response.json({
              ...item,
              alignments: { alignment: lengths(item?.text ?? '') },
            });
          }
          expect(pathname).toBe('/v1/text-to-speech/j/with-timestamps');
          const { text, model_id } = JSON.parse(init?.body as string) as Record<string, string>;
          return this.say(() => {
            this.used += text?.length ?? 0;
            const id = `made-${String(this.made.length)}`;
            this.made.unshift({ history_item_id: id, text: text ?? '', model_id: model_id ?? '' });
          });
        },
      };
    }
  }

  const good = (paid: () => void): Response => {
    paid();
    return Response.json(answer(WORDS), { headers: { 'character-cost': '21' } });
  };

  it('keeps the sound and its times, and never pays for the same text twice', async () => {
    const fake = new Fake(good);
    const first = await speak(WORDS, folder, fake.outside());
    expect(first.paid).toBe(21);
    expect(readFileSync(first.sound).equals(SOUND)).toBe(true);
    expect(first.letters.characters.join('')).toBe(WORDS);
    const asked = fake.asked.length;
    const second = await speak(WORDS, folder, fake.outside());
    expect(second.paid).toBe(0);
    expect(second.letters).toEqual(first.letters);
    expect(fake.asked).toHaveLength(asked);
    // Nothing else is left behind.
    expect(readdirSync(folder)).toHaveLength(2);
    // The letters are asked for before the voice.
    expect(fake.asked.indexOf('GET /v1/user/subscription')).toBeLessThan(
      fake.asked.findIndex((each) => each.startsWith('POST')),
    );
  });

  it('takes a voice a wiped machine paid for from the list of what was made', async () => {
    const fake = new Fake(good);
    await speak(WORDS, folder, fake.outside());
    for (const file of readdirSync(folder)) rmSync(join(folder, file));
    const again = await speak(WORDS, folder, fake.outside());
    expect(again.paid).toBe(0);
    expect(again.letters.ends[4]).toBeCloseTo(0.5);
    expect(again.letters.ends.at(-1)).toBeCloseTo(2.1);
    expect(fake.posts).toBe(1);
  });

  it('stops before it pays when the letters do not reach', async () => {
    const fake = new Fake(good, 110);
    await expect(speak(WORDS, folder, fake.outside())).rejects.toThrow(
      '10 letters are left at ElevenLabs this month and the text has 21: no voice until 2027-01-26',
    );
    expect(fake.posts).toBe(0);
  });

  it('pays nothing when it is only to take what is there', async () => {
    const fake = new Fake(good);
    await expect(speak(WORDS, folder, fake.outside(), { free: true })).rejects.toThrow(
      'never said',
    );
    expect(fake.posts).toBe(0);
  });

  it('says why it was refused, asks once, and shows no key', async () => {
    const fake = new Fake(() =>
      Response.json(
        { detail: { status: 'quota_exceeded', message: `no letters for ${KEY}` } },
        { status: 401 },
      ),
    );
    const refused = speak(WORDS, folder, fake.outside(KEY));
    await expect(refused).rejects.toThrow(
      'ElevenLabs refused: 401, quota_exceeded, no letters for (the key)',
    );
    expect(fake.posts).toBe(1);
    expect([...fake.keys]).toEqual([KEY]);
    expect(readdirSync(folder)).toEqual([]);
  });

  it('sends no key where the network adds it', async () => {
    const fake = new Fake(good);
    await speak(WORDS, folder, fake.outside());
    expect([...fake.keys]).toEqual([null]);
  });

  it('asks again when it was turned away at the door', async () => {
    let go = 0;
    const fake = new Fake((paid) =>
      go++ === 0 ? Response.json({ detail: 'busy' }, { status: 429 }) : good(paid),
    );
    expect((await speak(WORDS, folder, fake.outside())).paid).toBe(21);
    expect(fake.posts).toBe(2);
  });

  it('asks again after an error only when no letter was used', async () => {
    const fake = new Fake(() => new Response('', { status: 502 }));
    await expect(speak(WORDS, folder, fake.outside())).rejects.toThrow('nothing was paid for');
    expect(fake.posts).toBe(3);
    expect(readdirSync(folder)).toEqual([]);
  });

  it('fetches a voice that was paid for and lost on the way', async () => {
    const fake = new Fake((paid) => {
      paid();
      throw new TypeError('fetch failed');
    });
    const found = await speak(WORDS, folder, fake.outside());
    expect(found.letters.characters.join('')).toBe(WORDS);
    expect(fake.posts).toBe(1);
  });

  it('does not pay again while a lost voice may be paid for', async () => {
    const fake: Fake = new Fake(() => {
      fake.used += 21;
      throw new TypeError('fetch failed');
    });
    await expect(speak(WORDS, folder, fake.outside())).rejects.toThrow('letters were used');
    // A run right after it: the first may still be asking.
    await expect(speak(WORDS, folder, fake.outside())).rejects.toThrow('another run is asking');
    const later: Outside = { ...fake.outside(), now: () => Date.now() + 3_600_000 };
    await expect(speak(WORDS, folder, later)).rejects.toThrow('may be paid for');
    expect(fake.posts).toBe(1);
  });

  it('asks once for a voice that is slow, for it may still be made', async () => {
    const fake = new Fake(() => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    });
    await expect(speak(WORDS, folder, fake.outside())).rejects.toThrow('again in 3 minutes');
    expect(fake.posts).toBe(1);
    // It came after all: the next run takes it, and pays for nothing.
    fake.made.push({ history_item_id: 'slow', text: WORDS, model_id: MODEL });
    fake.used += 21;
    const later: Outside = { ...fake.outside(), now: () => Date.now() + 3_600_000 };
    expect((await speak(WORDS, folder, later)).paid).toBe(0);
    expect(fake.posts).toBe(1);
  });

  it('does not take the letters of another voice for those of a slow one', async () => {
    const OTHER = 'Nine more closed.';
    let go = 0;
    const fake = new Fake((paid) => {
      if (go++ === 0) throw new DOMException('timeout', 'TimeoutError');
      paid();
      const text = go === 2 ? OTHER : WORDS;
      return Response.json(answer(text), { headers: { 'character-cost': String(text.length) } });
    });
    await expect(speak(WORDS, folder, fake.outside())).rejects.toThrow('again in 3 minutes');
    await speak(OTHER, folder, fake.outside());
    // Still too young to be asked for again: the note kept its age.
    const at = (ms: number): Outside => ({ ...fake.outside(), now: () => Date.now() + ms });
    await expect(speak(WORDS, folder, at(0))).rejects.toThrow('another run is asking');
    expect((await speak(WORDS, folder, at(3_600_000))).paid).toBe(21);
    expect(fake.posts).toBe(3);
  });

  it('says in the network’s own words that a host is not let through', async () => {
    const cause = new Error('cut', { cause: new Error('Proxy response (403) !== 200') });
    const closed: Outside = {
      ...new Fake(good).outside(),
      fetch: () => Promise.reject(new TypeError('fetch failed', { cause })),
    };
    await expect(speak(WORDS, folder, closed)).rejects.toThrow('Proxy response (403)');
  });

  it('keeps a broken answer it paid for, and does not pay for the text again', async () => {
    const fake = new Fake(() => new Response('{"audio_base64": "SUQz', { status: 200 }));
    await expect(speak(WORDS, folder, fake.outside())).rejects.toThrow(
      'does not read: there is no',
    );
    expect(existsSync(filesOf(WORDS, folder).answer)).toBe(true);
    await expect(speak(WORDS, folder, fake.outside())).rejects.toThrow('is paid for');
    expect(fake.posts).toBe(1);
  });

  it('does not use an answer whose letters are not those of the text', async () => {
    const fake = new Fake(() => Response.json(answer('Eight schools are closed.')));
    await expect(speak(WORDS, folder, fake.outside())).rejects.toThrow(
      "other letters than the text's",
    );
    expect(existsSync(filesOf(WORDS, folder).answer)).toBe(true);
    expect(existsSync(filesOf(WORDS, folder).sound)).toBe(false);
    expect(fake.posts).toBe(1);
  });

  it('finishes with an answer a stopped run had written down', async () => {
    writeFileSync(filesOf(WORDS, folder).answer, JSON.stringify(answer(WORDS)));
    const fake = new Fake(good);
    expect((await speak(WORDS, folder, fake.outside())).paid).toBe(0);
    expect(fake.asked).toEqual([]);
  });
});
