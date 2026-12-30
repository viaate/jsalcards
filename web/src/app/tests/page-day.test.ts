/** What a page was served with of its day, in its panel while the live files cannot be read. */
import { afterEach, describe, expect, it } from 'vitest';

import { unreadOf } from '../../data/school-day';
import { pageDay } from '../page-day';
import type { DayView } from '../page-day';

const PAGE = '/schools/ks/wrenwood-hill-school-201164001574/';
const AT = Date.parse('2026-12-01T11:42:00Z');
const MINUTE = 60_000;

describe('a page’s own day in its panel', () => {
  const part = (words: string): HTMLElement => {
    const held = document.createElement('div');
    held.innerHTML = `<h2>${words}</h2><p class=at>Updated <time datetime="2026-12-01T11:42:00Z">5:42 AM</time></p>`;
    return held;
  };
  const status = part('Latest status');
  const chance = part('Snow day chance');
  const serve = (day: NonNullable<NonNullable<Window['snowlightPage']>['day']>): void => {
    const none = document.createElement('div');
    window.snowlightPage = {
      path: PAGE,
      title: '',
      description: '',
      front: { title: '', description: '' },
      text: none,
      asServed: none,
      words: none,
      day,
    };
  };
  afterEach(() => {
    delete window.snowlightPage;
  });
  const view = (more: Partial<DayView> = {}): DayView => ({
    page: PAGE,
    loading: false,
    status: [],
    chance: null,
    ...more,
  });

  it('stands while the closings are not read, with its lists, and its chance alone while that is not', () => {
    serve({ status, chance });
    expect(pageDay(view({ unread: 'closings' }), AT)).toEqual({
      parts: [status, chance],
      lists: true,
    });
    expect(pageDay(view({ unread: 'chance' }), AT)).toEqual({ parts: [chance], lists: false });
    serve({ status: null, chance });
    expect(pageDay(view({ unread: 'closings' }), AT)).toEqual({ parts: [chance], lists: false });
  });

  it('goes with the panel’s own word on the day, and waits for the panel’s first', () => {
    serve({ status, chance });
    const nothing = { parts: [], lists: false };
    expect(pageDay(view(), AT)).toEqual(nothing);
    expect(pageDay(view({ unread: 'closings', loading: true }), AT)).toEqual(nothing);
    // Closed, as the live file says it: the page's older chance for that day would deny it.
    expect(pageDay(view({ unread: 'chance', status: ['Closed'] }), AT)).toEqual(nothing);
    for (const said of [{ chance: {} }, { waitLine: 'The next chance shows Sunday.' }])
      expect(pageDay(view({ unread: 'closings', ...said }), AT).parts).toEqual([status]);
    // Another school's panel over the page, and a panel on the map alone.
    expect(pageDay(view({ unread: 'closings', page: '/schools/ks/x/' }), AT)).toEqual(nothing);
    delete window.snowlightPage;
    expect(pageDay(view({ unread: 'closings' }), AT)).toEqual(nothing);
  });

  it('is as long as a live file is believed: 90 minutes', () => {
    serve({ status, chance });
    const parts = (minutes: number): number =>
      pageDay(view({ unread: 'closings' }), AT + minutes * MINUTE).parts.length;
    expect([parts(90), parts(91)]).toEqual([2, 0]);
  });

  it('knows which live files are not read', () => {
    expect(unreadOf({ closings: null, predictions: {} })).toBe('closings');
    expect(unreadOf({ closings: null, predictions: null })).toBe('closings');
    expect(unreadOf({ closings: {}, predictions: null })).toBe('chance');
    expect(unreadOf({ closings: {}, predictions: {} })).toBeNull();
  });
});
