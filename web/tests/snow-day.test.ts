/**
 * /snow-day-chance/ (src/pages/snow-day.ts), the page for the chance of a snow day tomorrow: its
 * words, and what it says of a storm, a quiet day, a break and a build with no chances. Every
 * district, school and number here is made up (fixtures/made-up.ts).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { measure } from '../src/app/tests/plain-reading';
import { answerCopy, LIMITS } from '../src/copy-answer';
import { howCopy } from '../src/copy-how';
import { snowDayCopy } from '../src/copy-snow-day';
import { buildPages } from '../src/pages/build';
import { FIND_HASH } from '../src/pages/snow-day';
import { countryAt, firstOf } from './fixtures/made-country';
import type { CountryDay } from './fixtures/made-country';

const PAGE = 'snow-day-chance/index.html';

/** The page of a build at `at`, and the front page's answer from the same build. */
function builtAt(at: string, country: CountryDay = {}): { html: string; front: string } {
  let html = '';
  let front = '';
  buildPages(
    {
      ...countryAt(at, country),
      front: (markup) => {
        front = markup;
      },
    },
    (name, text) => {
      if (name === PAGE) html = text;
    },
  );
  return { html, front: front.replace(/<[^>]+>/gu, '').replace(/\u00a0/gu, ' ') };
}
const pageOf = (at: string, country: CountryDay = {}): string => builtAt(at, country).html;

/** The page's words as a reader without styles or scripts gets them, a line each. */
const linesOf = (html: string): string[] =>
  (/<main[^>]*>.*<\/main>/u.exec(html)?.[0] ?? '')
    .replace(/<\/?(?:h\d|p|li|ul|form|details|summary)\b[^>]*>/gu, '\n')
    .replace(/<[^>]+>/gu, '')
    .replace(/\u00a0/gu, ' ')
    .split('\n')
    .filter((line) => line !== '');
/** What it says over its box, and between the box's lines and how the chance is made. */
const topOf = (html: string): string[] => {
  const all = linesOf(html);
  return all.slice(1, all.indexOf(snowDayCopy.button));
};
const listOf = (html: string): string[] => {
  const all = linesOf(html);
  return all.slice(all.indexOf('Show my area') + 1, all.indexOf(snowDayCopy.about));
};
const textOf = (html: string): string => linesOf(html).join(' ');

const WED = '2026-12-09';
/** On Tuesday, December 8, by the clock in the east. */
const EVENING = '2026-12-08T23:15:00Z';
const DAWN = '2026-12-08T11:10:00Z';
/** Today's and tomorrow's highest chance in each state over 5%. */
const STORM = {
  PA: [90, 22],
  VT: [60, 80],
  OH: [45, 12],
  NH: [40, 72],
  NY: [30, 57],
  ME: [20, 64],
  MI: [8, 9],
  MA: [2, 41],
  CT: [1, 25],
  WI: [2, 7],
} as const;
const EVERY_OTHER = (day: string): string =>
  `In every other state on the map, the snow day chance for ${day} is 5% or less.`;

describe('what /snow-day-chance/ says', () => {
  it('starts with one number, its day and its place, then each state’s highest', () => {
    const html = pageOf(EVENING, { over: STORM });
    expect(linesOf(html)[0]).toBe(snowDayCopy.heading);
    expect(topOf(html)).toEqual([
      '80% is the highest snow day chance for Wed, Dec 9, in Fern Meadow, Vermont.',
      'Updated Tue, Dec 8, 6:05 PM EST',
    ]);
    expect(listOf(html)).toEqual([
      'Chances for Wed, Dec 9, by state',
      'Vermont, up to 80%',
      'New Hampshire, up to 72%',
      'Maine, up to 64%',
      'New York, up to 57%',
      'Massachusetts, up to 41%',
      'Connecticut, up to 25%',
      '4 more states',
      'Pennsylvania, up to 22%',
      'Ohio, up to 12%',
      'Michigan, up to 9%',
      'Wisconsin, up to 7%',
      EVERY_OTHER('Wed, Dec 9'),
      LIMITS,
    ]);
    expect(html).toMatch(/<a class=bar style=--p:80% href=\/schools\/vt\/>/u);
  });

  it('gives tomorrow first at dawn, and today beside it with its own day', () => {
    const html = pageOf(DAWN, { over: STORM });
    expect(topOf(html).slice(0, 2)).toEqual([
      '80% is the highest snow day chance for Wed, Dec 9, in Fern Meadow, Vermont.',
      'For Tue, Dec 8, the highest snow day chance is 90%, in Fern Creek, Pennsylvania.',
    ]);
    expect(listOf(html).filter((line) => line.startsWith('Chances for'))).toEqual([
      'Chances for Wed, Dec 9, by state',
      'Chances for Tue, Dec 8, by state',
    ]);
    // A storm today and none tomorrow: the big words are not "5% or less".
    const over = { PA: [90, 3], OH: [45, 2] };
    expect(topOf(pageOf(DAWN, { over })).slice(0, 2)).toEqual([
      '90% is the highest snow day chance for Tue, Dec 8, in Fern Creek, Pennsylvania.',
      'For Wed, Dec 9, the snow day chance is 5% or less in every state on the map.',
    ]);
  });

  it('says nothing of today’s chance once the east has none, and calls no state low for it', () => {
    // 8:20 AM Eastern, a storm on: the western states still have today's.
    const html = pageOf('2026-12-08T13:20:00Z', { over: { PA: [90, 3], OH: [45, 2] } });
    expect(topOf(html)[0]).toBe(
      '5% or less is the snow day chance for Wed, Dec 9 in every state on the map.',
    );
    expect(textOf(html)).not.toMatch(/for Tue, Dec 8|90%/iu);
  });

  it('says one low number for everyone on a quiet day, with no list', () => {
    const html = pageOf(EVENING);
    expect(topOf(html)[0]).toBe(
      '5% or less is the snow day chance for Wed, Dec 9 in every state on the map.',
    );
    expect(listOf(html)).toEqual([LIMITS]);
  });

  it('leaves out who has posted, and never calls a state with something posted low', () => {
    const [vt, nh, ks] = [firstOf('VT'), firstOf('NH'), firstOf('KS')];
    const rows = [ks, nh, vt, vt + 1].sort((a, b) => a - b);
    const posted = { [WED]: rows.map((school) => ({ school, status: 0 as const })) };
    const html = pageOf(EVENING, { over: STORM, posted });
    expect(topOf(html)[0]).toBe(
      '64% is the highest snow day chance left for Wed, Dec 9, in Birch Point, Maine.',
    );
    // Vermont's two have posted; New Hampshire's other one is at 36%; Kansas was low.
    expect(listOf(html)).toContain('New Hampshire, up to 36%');
    expect(listOf(html).slice(-5)).toEqual([
      'Kansas, Some schools have posted',
      'Vermont, Some schools have posted',
      snowDayCopy.leftOut,
      EVERY_OTHER('Wed, Dec 9'),
      LIMITS,
    ]);
    // On a quiet day with one state posted, the low number is not said of that one.
    const quiet = pageOf(EVENING, { posted: { [WED]: [{ school: ks, status: 1 }] } });
    expect(topOf(quiet)[0]).toBe(
      '5% or less is the snow day chance for Wed, Dec 9 in every state not named below.',
    );
    expect(listOf(quiet)).toContain('Kansas, Some schools have posted');
  });

  it('says "every other state" only where each state has a chance for that day', () => {
    const html = pageOf(EVENING, { over: STORM, without: ['IA', 'UT'] });
    expect(textOf(html)).not.toMatch(/every other state/u);
    expect(topOf(html)[0]).toBe(
      '80% is the highest snow day chance Snowlight has for Wed, Dec 9, in Fern Meadow, Vermont.',
    );
    expect(listOf(html)).toContain('Snowlight has no chance for Wed, Dec 9 yet in Iowa and Utah.');
    const quiet = pageOf(EVENING, { without: ['IA'] });
    expect(topOf(quiet)[0]).toMatch(/in every state not named below\.$/u);
    expect(listOf(quiet)).toContain('Snowlight has no chance for Wed, Dec 9 yet in Iowa.');
    // A school in Vermont has posted and the file has no chance for the others there: theirs could
    // be higher than New Hampshire's.
    const posted = { [WED]: [{ school: firstOf('VT'), status: 0 as const }] };
    const one = pageOf(EVENING, { over: STORM, without: ['VT'], posted });
    expect(topOf(one)[0]).toBe(
      '72% is the highest snow day chance Snowlight has for Wed, Dec 9, in Elm Creek, New Hampshire.',
    );
    expect(listOf(one)).toContain('Vermont, Some schools have posted');
    expect(listOf(one)).toContain(EVERY_OTHER('Wed, Dec 9'));
  });

  it.each([
    [
      'in the break',
      '2026-12-29T15:50:00Z',
      'Most schools are on winter break. Snow day chances are back Sun, Jan 3, 2027.',
    ],
    [
      'on January 2',
      '2027-01-02T17:00:00Z',
      'Most schools are on winter break. Snow day chances are back Sun, Jan 3, 2027.',
    ],
    [
      'on the last school day before it',
      '2026-12-23T18:00:00Z',
      'Snow day chances are back Sun, Jan 3, 2027, after winter break.',
    ],
    [
      'on a Friday',
      '2026-12-11T18:00:00Z',
      'The snow day chance for Mon, Dec 14 comes Sun, Dec 13, 2026.',
    ],
    [
      'on a Saturday',
      '2026-12-12T18:00:00Z',
      'The snow day chance for Mon, Dec 14 comes Sun, Dec 13, 2026.',
    ],
  ])('names the day the chances come where there is none, %s', (_when, at, said) => {
    const html = pageOf(at, { over: STORM });
    expect(topOf(html)[0]).toBe(said);
    expect(textOf(html)).not.toMatch(/\bnone during|\b0%|80%/u);
    expect(html).toContain('<b>Sun, ');
  });

  it('has a chance again on January 3, and one for January 5 on the 4th', () => {
    const over = { VT: [60, 80] };
    expect(topOf(pageOf('2027-01-03T17:00:00Z', { over }))[0]).toMatch(/^80% .* for Mon, Jan 4, /u);
    expect(topOf(pageOf('2027-01-04T17:00:00Z', { over }))[0]).toMatch(/^80% .* for Tue, Jan 5, /u);
  });

  it('gives a Friday’s own chance at dawn, and when Monday’s comes', () => {
    const html = pageOf('2026-12-11T11:10:00Z', { over: { VT: [60, 80] } });
    expect(topOf(html).slice(0, 2)).toEqual([
      '60% is the highest snow day chance for Fri, Dec 11, in Fern Meadow, Vermont.',
      'The snow day chance for Mon, Dec 14 comes Sun, Dec 13, 2026.',
    ]);
  });

  it('gives no chance from a file over 90 minutes old, or from none, and no time', () => {
    for (const age of [91, null]) {
      const html = pageOf(EVENING, { over: STORM, age });
      expect(topOf(html)).toEqual([snowDayCopy.unknown]);
      expect(listOf(html)).toEqual([LIMITS]);
      expect(html).not.toContain('<time');
    }
    expect(topOf(pageOf(EVENING, { over: STORM, age: 89 }))[0]).toMatch(/^80% /u);
    // In the break the calendar alone says when they are back.
    expect(topOf(pageOf('2026-12-29T15:50:00Z', { age: null }))[0]).toMatch(/back Sun, Jan 3/u);
  });

  it('says so where it cannot know who has posted', () => {
    const lines = listOf(pageOf(EVENING, { over: STORM, closingsAge: null }));
    expect(lines).toContain(snowDayCopy.noClosings);
    expect(lines).not.toContain(snowDayCopy.leftOut);
    expect(listOf(pageOf(EVENING, { over: STORM }))).not.toContain(snowDayCopy.noClosings);
  });

  it('never disagrees with the front page on the same files', () => {
    for (const at of [DAWN, '2026-12-08T13:20:00Z', '2026-12-08T22:59:00Z', EVENING]) {
      const { html, front } = builtAt(at, { over: STORM });
      const said = /The snow day chance for .*? is over 5% in (\d+) states/u.exec(front)?.[1];
      const states = new Set(
        listOf(html).flatMap((line) => /^(.+), up to /u.exec(line)?.[1] ?? []),
      );
      expect([at, String(states.size)]).toEqual([at, said]);
      const low = front.includes('In every other state on the map it is 5% or less.');
      expect([at, textOf(html).includes('every other state')]).toEqual([at, low]);
    }
    for (const at of ['2026-12-29T15:50:00Z', '2027-01-02T17:00:00Z', '2026-12-12T18:00:00Z']) {
      const { html, front } = builtAt(at);
      expect(front).toContain(topOf(html)[0]);
      expect(front).toContain(LIMITS);
    }
    expect(answerCopy.heading).toMatch(/closed/u);
  });

  it('has each bar beside its number, and one white button', () => {
    const doc = new DOMParser().parseFromString(pageOf(EVENING, { over: STORM }), 'text/html');
    const bars = [...doc.querySelectorAll<HTMLElement>('.bar')];
    expect(bars).toHaveLength(10);
    for (const bar of bars) {
      expect(bar.querySelector('b')?.textContent).toBe(
        `up to ${bar.style.getPropertyValue('--p')}`,
      );
    }
    expect(doc.querySelectorAll('button')).toHaveLength(1);
    expect(doc.querySelectorAll('.area')).toHaveLength(0);
  });
});

describe('the box to find a school', () => {
  it('hands what was typed to the front page in the part of the address no browser sends', () => {
    const html = pageOf(EVENING, { over: STORM });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const form = doc.querySelector('form');
    expect(form?.getAttribute('action')).toBe('/');
    expect(form?.method).toBe('get');
    // No name, so with scripts off the form sends nothing that was typed either.
    expect(form?.querySelector('input')?.hasAttribute('name')).toBe(false);
    expect(form?.getAttribute('onsubmit')).toBe(
      `location='/${FIND_HASH}'+encodeURIComponent(this[0].value);return!1`,
    );
    expect(form?.querySelector('input')?.getAttribute('aria-label')).toBeTruthy();
    expect(doc.querySelectorAll('script:not([type])')).toHaveLength(0);
    expect(readFileSync(path.join(import.meta.dirname, '../index.html'), 'utf8')).toContain(
      `location.hash.split('${FIND_HASH}')`,
    );
  });
});

describe('its words', () => {
  const lines = [snowDayCopy.how, snowDayCopy.when, snowDayCopy.cannot].flatMap(
    ({ lines: each }) => [...each],
  );

  it('read at grade 8 or under a paragraph, 20 words a sentence', () => {
    for (const text of [...lines, snowDayCopy.find, snowDayCopy.unknown, snowDayCopy.description]) {
      const { grade, longest } = measure(text, ['National Weather Service']);
      expect([text, grade === null || grade <= 8.5, longest <= 20]).toEqual([text, true, true]);
    }
  });

  it('agree with the page behind "How Snowlight guesses", and give no number for how often it is right', () => {
    const how = JSON.stringify(howCopy);
    for (const fact of [
      'A 30% chance means about 3 in 10 days like this would have no school.',
      'A place used to storms closes less for each one.',
      'more raises it and less than usual lowers it',
      'At 9 PM the evening before, we keep that forecast until the morning.',
      'When districts next door post a closing, that does not change the chance.',
      'we show that instead of a chance',
      'On days with no winter warning or advisory, the chance comes from past days like this.',
      'forecast can raise the chance. It takes half an inch of snow or more, or any ice.',
      'On a cold warning day, the start follows how often such days come. Where they are rare, the first day of a cold spell starts at 80%.',
      'Where they come on 2 or more school days a winter, it starts at 9%.',
      'How cold it feels at 7 AM counts too.',
      'Missouri is different. Its own list sets the start for each day with a winter advisory there.',
      'How often storms come does not change these.',
      'One that closes more easily can start higher. One that closes less easily can start lower',
    ])
      expect(how, fact).toContain(fact);
    expect(lines.join(' ')).toContain('A 30% chance means about 3 in 10 days');
    expect(lines.join(' ').match(/\d+%/gu)).toEqual(['30%']);
    expect(lines.join(' ')).toContain('A day with an extreme cold warning has its own rule.');
    expect(lines.join(' ')).toContain(
      'A district that closes more easily than those near it can start higher.',
    );
  });
});
