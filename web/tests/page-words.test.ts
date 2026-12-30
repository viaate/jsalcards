// @vitest-environment node
/**
 * The words every school's and district's page shares, and when they were last written anew
 * (src/pages/changes.ts REWRITTEN). Search engines are told a page changed by that date, so it has
 * to move with the words, and only with them.
 */
import { describe, expect, it } from 'vitest';

import { buildPages } from '../src/pages/build';
import { REWRITTEN, shortKey } from '../src/pages/changes';
import {
  NO_FIXES,
  SHAWNEE_MISSION_EAST,
  closings,
  detailsIndex,
  meta,
  predictions,
  shard,
} from './fixtures/school-pages';
import type { FixtureRow } from './fixtures/school-pages';

/** What these pages said when REWRITTEN was last moved. */
const WORDS = { rewritten: '2026-12-31T06:00:00Z', key: '13v170fxkpu' };

/**
 * A page's words, whatever its markup, its scripts and its links are. The link to its answer at /ask
 * says nothing of the school, so it is none of them.
 */
function wordsOf(html: string): string {
  const body = html.slice(html.indexOf('<body'));
  return body
    .replace(/<script.*?<\/script>/gsu, '')
    .replace(/ · <a [^>]*rel=nofollow>.*?<\/a>/gsu, '')
    .replace(/<[^>]*>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/** A closed school's page and its district's, with a chance and waiting for one. */
function pages(): string[] {
  const TUE = '2026-12-01';
  const WED = '2026-12-02';
  const row: FixtureRow = { school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 40 };
  const builds: { at: string; days: string[]; posted: Record<string, FixtureRow[]> }[] = [
    { at: '2026-12-01T12:00:00Z', days: [TUE, WED], posted: { [TUE]: [row] } },
    { at: '2026-12-25T12:00:00Z', days: ['2026-12-25', '2026-12-26'], posted: {} },
  ];
  return builds.flatMap(({ at, days, posted }) => {
    const found: string[] = [];
    const waits = days[0] !== TUE;
    buildPages(
      {
        meta: meta(),
        detailsIndex: detailsIndex(),
        shard: () => shard(),
        fixes: NO_FIXES,
        alike: [],
        standing: null,
        closings: closings(at, posted),
        predictions: predictions(
          at,
          days as [string, string],
          waits ? [null, 0, null, 0] : [0.62, 0.2, 0.3, 0.1],
        ),
        builtAt: new Date(at),
        css: '/pages/0.css',
        live: '/pages/0.js',
      },
      (file, html) => {
        if (/-(?:201164001574|2011640)\/index\.html$/u.test(file)) found.push(wordsOf(html));
      },
    );
    return found;
  });
}

describe('the words every school’s and district’s page shares', () => {
  it('are the ones of REWRITTEN’s day', () => {
    const said = pages();
    expect(said).toHaveLength(4);
    const now = { rewritten: REWRITTEN, key: shortKey(said) };
    expect(
      now,
      'These pages say something new. If it is on every school’s and district’s page as this goes ' +
        'live, move REWRITTEN (src/pages/changes.ts) to that day, so that search engines hear that ' +
        'every page changed. If not (it comes with something that dates a page by itself, or only ' +
        'this made-up page has it), leave REWRITTEN. Then put what this test found in WORDS.',
    ).toEqual(WORDS);
  });
});
