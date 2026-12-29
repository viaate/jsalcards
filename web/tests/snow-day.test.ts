/**
 * /snow-day-chance/ (src/pages/snow-day.ts), the page for the chance of a snow day tomorrow: its
 * words, and what it says of a storm, a quiet day, a break and a build with no chances. Every
 * district, school and number here is made up (fixtures/made-up.ts).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { measure } from '../src/app/tests/plain-reading';
import { howCopy } from '../src/copy-how';
import { snowDayCopy, snowDayFormat } from '../src/copy-snow-day';
import { buildPages } from '../src/pages/build';
import { FIND_HASH } from '../src/pages/snow-day';
import { madeInputs } from './fixtures/made-up';
import type { MadeRow, World } from './fixtures/made-up';

const PAGE = 'snow-day-chance/index.html';
const TODAY = '2026-12-01';

/** Three districts in Kansas and one in Missouri, a school each, and a private school. */
const WORLD: World = {
  districts: [
    { id: '2000001', name: 'Alder Valley' },
    { id: '2000002', name: 'Birch Creek' },
    { id: '2000003', name: 'Cedar Ridge' },
    { id: '2900001', name: 'Dogwood Falls' },
  ],
  schools: [
    { name: 'Alder High', district: 0 },
    { name: 'Birch High', district: 1 },
    { name: 'Cedar High', district: 2 },
    { name: 'Dogwood High', district: 3, state: 'MO' },
    { name: 'Elm Hill Academy', district: null },
  ],
};

/** The build at `at` with each unit's chances for the file's two days, the private school's last. */
function pageOf(
  at: string,
  chances: readonly (readonly [number, number])[] | null,
  days: Readonly<Record<string, readonly MadeRow[]>> = {},
): string {
  const inputs = madeInputs(WORLD, at, days);
  const given = (pair: readonly [number, number] | undefined): unknown[] =>
    (pair ?? [0.01, 0.01]).map((p_no_school) => ({
      state: 'forecast',
      p_no_school,
      p_delay: 0.1,
      reasons: [],
    }));
  const file = inputs.predictions as Record<string, unknown> & {
    districts: Record<string, unknown>[];
  };
  const predictions =
    chances === null
      ? null
      : {
          ...file,
          districts: file.districts.map((district, i) => ({
            ...district,
            days: given(chances[i]),
          })),
          outlooks: given(chances[WORLD.districts.length]),
        };
  const files = new Map<string, string>();
  buildPages({ ...inputs, predictions }, (name, text) => files.set(name, text));
  return files.get(PAGE) ?? '';
}

const linesOf = (html: string): string[] =>
  (/<main[^>]*>.*<\/main>/u.exec(html)?.[0] ?? '')
    .replace(/<\/?(?:h\d|p|li|form)\b[^>]*>/gu, '\n')
    .replace(/<[^>]+>/gu, '')
    .replace(/\u00a0/gu, ' ')
    .split('\n')
    .filter((line) => line !== '');
/** What it says over its first heading, and its lists of chances. */
const topOf = (html: string): string[] => {
  const all = linesOf(html);
  return all.slice(1, all.indexOf(snowDayCopy.find.heading));
};
const listOf = (html: string): string[] => {
  const all = linesOf(html);
  return all.slice(all.indexOf('Schools by state') + 1, all.indexOf(snowDayCopy.how.heading));
};

/** 6:10 AM in Kansas on a Tuesday: that day's chance and Wednesday's both stand. */
const MORNING = '2026-12-01T12:10:00Z';
const STORM = [
  [0.6, 0.3],
  [0.2, 0.7],
  [0.04, 0.02],
  [0.03, 0.12],
  [0.05, 0.3],
] as const;

describe('what /snow-day-chance/ says', () => {
  it('gives tomorrow first, then today: the highest, its states, and a few districts of each', () => {
    const html = pageOf(MORNING, STORM);
    expect(linesOf(html)[0]).toBe(snowDayCopy.heading);
    expect(topOf(html)).toEqual([
      'Snow day chance for Wed, Dec 2: over 5% in 2 states. The highest is 70%, in Birch Creek, Kansas. In every other state on the map, it is 5% or less.',
      'Snow day chance for Tue, Dec 1: over 5% in 1 state. The highest is 60%, in Alder Valley, Kansas. In every other state on the map, it is 5% or less.',
      'Updated Tue, Dec 1, 7:00 AM EST',
    ]);
    expect(listOf(html)).toEqual([
      'Highest chances for Wed, Dec 2',
      'Kansas: up to 70%',
      'Birch Creek, 70%',
      // As high as the private school: a district is more schools, so it comes first.
      'Alder Valley, 30%',
      'Elm Hill Academy, Exampleton, 30%',
      'All of Kansas',
      'Missouri: up to 12%',
      'Dogwood Falls, 12%',
      'All of Missouri',
      'Highest chances for Tue, Dec 1',
      'Kansas: up to 60%',
      'Alder Valley, 60%',
      'Birch Creek, 20%',
      'All of Kansas',
    ]);
    expect(html).toMatch(/<a href="?\/schools\/ks\/"?>/u);
    expect(html).toMatch(/<a href="?\/districts\/ks\/birch-creek-2000002\/"?>/u);
  });

  it('names nobody who has posted for that day already', () => {
    const html = pageOf(MORNING, STORM, { [TODAY]: [{ school: 0, status: 0 }] });
    expect(topOf(html)[1]).toBe(
      'Snow day chance for Tue, Dec 1: over 5% in 1 state. The highest is 20%, in Birch Creek, Kansas. In every other state on the map, it is 5% or less.',
    );
    const both = pageOf(MORNING, STORM, {
      [TODAY]: [
        { school: 0, status: 0 },
        { school: 1, status: 1 },
      ],
    });
    expect(topOf(both)[1]).toBe(
      'Snow day chance for Tue, Dec 1: over 5% in 1 state. In every other state on the map, it is 5% or less.',
    );
    expect(listOf(both).slice(-2)).toEqual([
      'Highest chances for Tue, Dec 1',
      'Kansas, Already posted',
    ]);
  });

  it('says one number for everyone on a quiet day, with no list', () => {
    const html = pageOf(
      MORNING,
      Array.from({ length: 5 }, () => [0.01, 0.01]),
    );
    expect(topOf(html).slice(0, 2)).toEqual([
      'Snow day chance for Wed, Dec 2: 5% or less for every school on the map.',
      'Snow day chance for Tue, Dec 1: 5% or less for every school on the map.',
    ]);
    expect(listOf(html)).toEqual([]);
  });

  it('says in a break that there is none, and when the next one comes', () => {
    const html = pageOf('2026-12-29T15:50:00Z', STORM);
    expect(topOf(html)[0]).toBe(
      'Snow day chance for every school: none during winter break. The next one comes Sun, Jan 3, 2027.',
    );
    expect(listOf(html)).toEqual([]);
  });

  it('sends you to the live map where the build has no chances, with no time', () => {
    const html = pageOf(MORNING, null);
    expect(topOf(html)).toEqual([snowDayCopy.unknown]);
    expect(html).not.toContain('<time');
  });
});

describe('the box to find a school', () => {
  it('hands what was typed to the front page in the part of the address no browser sends', () => {
    const html = pageOf(MORNING, STORM);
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
  const lines = [snowDayCopy.how, snowDayCopy.when, snowDayCopy.limits].flatMap(
    ({ lines: each }) => [...each],
  );

  it('read at grade 8 or under a paragraph, 20 words a sentence', () => {
    for (const text of [...lines, snowDayCopy.find.line, snowDayCopy.description]) {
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
    ])
      expect(how, fact).toContain(fact);
    expect(lines.join(' ')).toContain('A 30% chance means about 3 in 10 days');
    expect(lines.join(' ').match(/\d+%/gu)).toEqual(['30%']);
  });

  it('name a day by its date, and one state as one', () => {
    expect(snowDayFormat.day('2026-12-02', 0, null)).toBe(
      'Snow day chance for Wed, Dec 2: 5% or less for every school on the map.',
    );
    expect(snowDayFormat.highest('2026-12-02')).toBe('Highest chances for Wed, Dec 2');
  });
});
