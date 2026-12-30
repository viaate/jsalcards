// The line the school, district and area panels show in the chance's place where the file holds no
// school day ahead yet (app/chance.ts waitsForNextDay): once, where the chance goes, and nothing
// where the view has none; and the line that nothing is posted, which never stands over a chance.
// Made-up views, as the app makes them.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AreaView } from '../../app/area';
import type { DistrictView } from '../../app/district';
import type { SchoolView } from '../../app/school';
import type { ServedPage } from '../../app/page-link';
import { chanceView } from '../../app/chance';
import { A_CLOSINGS, A_NOW, A_OUTLOOK, NAMES, ZONE } from '../../app/tests/chance-fixtures';
import { copy } from '../../copy';
import AreaPanel from '../AreaPanel.svelte';
import DetailPanel from '../DetailPanel.svelte';
import DistrictPanel from '../DistrictPanel.svelte';

const LINE = 'Most schools are on winter break. Snow day chances are back Sunday, Jan 3.';

const SCHOOL: SchoolView = {
  id: 'ZZ000001',
  name: 'The Test Hill School',
  campus: null,
  kind: null,
  place: null,
  status: [],
  chance: null,
  facts: [{ label: copy.detail.students, lines: ['400'], href: null }],
  nearby: [],
  loading: false,
  season: 'This school year: 1 closed day.',
};

const DISTRICT: DistrictView = {
  id: '4799990',
  name: 'Test Ridge',
  state: 'TN',
  stateName: 'Tennessee',
  count: 1,
  size: '1 school',
  status: [],
  updated: null,
  chance: null,
  waitLine: null,
  tallyLabel: 'Today',
  counts: [],
  heading: '1 school',
  schools: [
    {
      id: '479999000001',
      name: 'Test Ridge Elementary',
      kind: null,
      tone: null,
      lines: [],
      lon: -82.2,
      lat: 36.35,
    },
  ],
  loading: false,
};

const AREA: AreaView = {
  zip: '37999',
  place: null,
  label: 'Schools around 37999',
  back: 'Back to 37999',
  chance: null,
  waitLine: null,
  tallyLabel: 'Today',
  counts: [],
  heading: '1 school',
  own: [
    {
      id: '479999000001',
      name: 'Test Ridge Elementary',
      kind: `${copy.detail.publicSchool} · PK–5`,
      distance: '0.1 mi',
      tone: null,
      lon: -82.2,
      lat: 36.35,
    },
  ],
  nearHeading: null,
  near: [],
  noneNear: null,
  unread: null,
  loading: false,
};

let component: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (component !== undefined) void unmount(component);
  component = undefined;
  document.body.innerHTML = '';
});

function panelOf(target: HTMLElement): HTMLElement {
  flushSync();
  const panel = target.querySelector('aside.detail');
  if (!(panel instanceof HTMLElement)) throw new Error('no panel');
  return panel;
}

function target(): HTMLElement {
  if (component !== undefined) void unmount(component);
  component = undefined;
  document.body.innerHTML = '';
  const found = document.createElement('div');
  document.body.append(found);
  return found;
}

function school(view: SchoolView): HTMLElement {
  const into = target();
  component = mount(DetailPanel, {
    target: into,
    props: { view, pinned: false, onclose: vi.fn(), onpin: vi.fn() },
  });
  return panelOf(into);
}

function district(view: DistrictView): HTMLElement {
  const into = target();
  component = mount(DistrictPanel, {
    target: into,
    props: { view, onclose: vi.fn(), onschool: vi.fn() },
  });
  return panelOf(into);
}

function area(view: AreaView): HTMLElement {
  const into = target();
  component = mount(AreaPanel, {
    target: into,
    props: { view, onclose: vi.fn(), onschool: vi.fn() },
  });
  return panelOf(into);
}

function lines(panel: HTMLElement): (string | null)[] {
  return [...panel.querySelectorAll('[data-testid="next-chance"]')].map((p) => p.textContent);
}

describe('the line in the chance’s place', () => {
  it('shows once in the school panel, where the chance goes: above the season line and facts', () => {
    const panel = school({ ...SCHOOL, waitLine: LINE });
    expect(lines(panel)).toEqual([LINE]);
    const line = panel.querySelector('[data-testid="next-chance"]');
    const season = panel.querySelector('.season');
    if (line === null || season === null) throw new Error('missing');
    expect(line.compareDocumentPosition(season) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(panel.querySelector('.chance')).toBeNull();
  });

  it('shows nowhere in the school panel where the view has none', () => {
    expect(lines(school({ ...SCHOOL, waitLine: null }))).toEqual([]);
    expect(lines(school(SCHOOL))).toEqual([]);
  });

  it('shows once in the district panel, above its schools, and nowhere without one', () => {
    const panel = district({ ...DISTRICT, waitLine: LINE });
    expect(lines(panel)).toEqual([LINE]);
    const line = panel.querySelector('[data-testid="next-chance"]');
    const heading = panel.querySelector('#district-schools');
    if (line === null || heading === null) throw new Error('missing');
    expect(line.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lines(district(DISTRICT))).toEqual([]);
  });

  it('shows once in the area panel, above its schools, and nowhere without one', () => {
    const panel = area({ ...AREA, waitLine: LINE });
    expect(lines(panel)).toEqual([LINE]);
    const line = panel.querySelector('[data-testid="next-chance"]');
    const heading = panel.querySelector('#area-schools');
    if (line === null || heading === null) throw new Error('missing');
    expect(line.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lines(area(AREA))).toEqual([]);
  });

  it('comes after the line that nothing is posted, which gives way to a chance: the number is first', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    const chance = chanceView({
      outlook: A_OUTLOOK,
      decided: { today: false, tomorrow: false },
      status: [],
      district: 'Test Ridge',
      state: 'TN',
      closings: A_CLOSINGS,
      names: NAMES,
      now: A_NOW,
      timeZone: ZONE,
    });
    const page = '/schools/tn/the-test-hill-school-ZZ000001/';
    const quiet = { day: '2027-01-12', updated: 'Updated 6:42 AM' };
    const none = document.createElement('div');
    window.snowlightPage = {
      path: page,
      title: '',
      description: '',
      front: { title: '', description: '' },
      text: none,
      asServed: none,
      words: none,
    } satisfies ServedPage;
    /** What of the two a panel shows, in its order. */
    const order = (panel: HTMLElement): (string | null)[] =>
      [...panel.querySelectorAll('.number,[data-testid]')]
        .map((each) => each.getAttribute('data-testid') ?? 'chance')
        .filter((each) => ['chance', 'nothing-posted', 'next-chance'].includes(each));
    try {
      const own = { page, quiet };
      for (const panel of [
        () => school({ ...SCHOOL, ...own, chance }),
        () => district({ ...DISTRICT, ...own, chance }),
      ])
        expect(order(panel())).toEqual(['chance', 'nothing-posted']);
      for (const panel of [
        () => school({ ...SCHOOL, ...own, waitLine: LINE }),
        () => district({ ...DISTRICT, ...own, waitLine: LINE }),
      ])
        expect(order(panel())).toEqual(['nothing-posted', 'next-chance']);
    } finally {
      delete window.snowlightPage;
      vi.unstubAllGlobals();
    }
  });
});
