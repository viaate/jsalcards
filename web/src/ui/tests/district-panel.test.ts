import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DistrictView } from '../../app/district';
import { copy } from '../../copy';
import { pagesFormat } from '../../copy-pages';
import DistrictPanel from '../DistrictPanel.svelte';

/** A district's view as app/district.ts makes one, from the names of its tests' fixtures. */
const VIEW: DistrictView = {
  id: '2916400',
  name: 'Kansas City 33',
  state: 'MO',
  stateName: 'Missouri',
  count: 3,
  size: '3 schools',
  status: [],
  updated: 'Updated 9:00 PM',
  chance: null,
  waitLine: null,
  tallyLabel: 'Tue',
  counts: [{ status: 'closed', text: '1 closed' }],
  heading: '3 schools',
  schools: [
    {
      id: '291640000001',
      name: 'Alpha Elementary',
      kind: `${copy.detail.publicSchool} · K–5`,
      tone: null,
      lines: [],
      lon: -94.58,
      lat: 39.06,
    },
    {
      id: '291640000002',
      name: 'Beta Elementary',
      kind: null,
      tone: null,
      lines: [],
      lon: -94.59,
      lat: 39.05,
    },
    {
      id: '291640000006',
      name: 'Zeta Elementary',
      kind: `${copy.detail.publicSchool} · K–5`,
      tone: 'closed',
      lines: ['Closed tomorrow · Winter storm · Posted 8:30 PM'],
      lon: -94.6,
      lat: 39.04,
    },
  ],
  loading: false,
};

describe('DistrictPanel', () => {
  let component: ReturnType<typeof mount> | undefined;

  beforeEach(() => {
    document.title = 'Snowlight';
    const meta = document.createElement('meta');
    meta.name = 'description';
    meta.content = 'The map';
    document.head.append(meta);
  });

  afterEach(() => {
    if (component !== undefined) void unmount(component);
    component = undefined;
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  function show(view: DistrictView) {
    const target = document.createElement('div');
    document.body.append(target);
    const props = { view, onclose: vi.fn(), onschool: vi.fn() };
    component = mount(DistrictPanel, { target, props });
    flushSync();
    const panel = target.querySelector('aside.detail');
    if (!(panel instanceof HTMLElement)) throw new Error('no panel');
    return { panel, props };
  }

  it('names the district, its state and its schools, and lists each with its light', () => {
    const { panel } = show(VIEW);
    expect(panel.getAttribute('aria-label')).toBe('Kansas City 33');
    expect(panel.querySelector('h2')?.textContent).toBe('Kansas City 33');
    expect(panel.querySelector('.place')?.textContent).toBe(
      'School district in Missouri · 3 schools',
    );
    expect(panel.querySelector('.heading')?.textContent).toBe('3 schools');
    const rows = [...panel.querySelectorAll('button.school')].map((row) => [
      row.querySelector('.name-text')?.textContent,
      row.querySelector('.kind')?.textContent ?? null,
      row.querySelector('.glyph')?.className.includes('is-closed') ?? false,
      row.querySelector('.sr-only')?.textContent ?? null,
      [...row.querySelectorAll('.said')].map((line) => line.textContent),
    ]);
    expect(rows).toEqual([
      ['Alpha Elementary', VIEW.schools[0]?.kind, false, null, []],
      ['Beta Elementary', null, false, null, []],
      [
        'Zeta Elementary',
        VIEW.schools[2]?.kind,
        true,
        copy.status.closed,
        ['Closed tomorrow · Winter storm · Posted 8:30 PM'],
      ],
    ]);
    // Today's statuses over the list, and the live file's time once, where each row says its own.
    expect(panel.querySelector('.tally')?.textContent).toContain('1 closed');
    expect(panel.querySelector('.as-of.is-list')?.textContent).toBe('Updated 9:00 PM');
    expect(panel.querySelector('.status')).toBeNull();
  });

  it('opens a school of the list as a pick of it would', () => {
    const { panel, props } = show(VIEW);
    const zeta = [...panel.querySelectorAll('button.school')].at(-1);
    if (!(zeta instanceof HTMLElement)) throw new Error('no row');
    zeta.click();
    expect(props.onschool).toHaveBeenCalledWith(VIEW.schools[2]);
  });

  it('says once the status every school shares, in the school panel’s words', () => {
    const { panel } = show({
      ...VIEW,
      status: [
        {
          tone: 'closed',
          headline: 'Closed tomorrow',
          detail: null,
          note: 'Winter storm · Posted 8:30 PM',
          said: null,
        },
      ],
      schools: VIEW.schools.map((row) => ({ ...row, lines: [] })),
    });
    const status = panel.querySelector('.status');
    expect(status?.querySelector('.headline')?.textContent).toBe('Closed tomorrow');
    expect(status?.querySelector('.headline .glyph.is-closed')).not.toBeNull();
    expect(status?.querySelector('.line-note')?.textContent).toBe('Winter storm · Posted 8:30 PM');
    expect(status?.querySelector('.as-of')?.textContent).toBe('Updated 9:00 PM');
    expect(panel.querySelector('.as-of.is-list')).toBeNull();
    expect(panel.querySelectorAll('.said')).toHaveLength(0);
  });

  it('shows no chance, no number and no words for one, with no chance to give', () => {
    const { panel } = show(VIEW);
    expect(panel.querySelector('.chance, .number, .meaning')).toBeNull();
    expect(panel.textContent).not.toMatch(/%|chance/iu);
  });

  it('names the district in the tab’s title and the description while open, and puts both back', () => {
    show(VIEW);
    const meta = document.querySelector('meta[name="description"]');
    expect(document.title).toBe(pagesFormat.districtTitle('Kansas City 33', 'MO', VIEW.count));
    expect(document.title).toBe(
      'Kansas City 33 schools, MO: closings, delays and snow day chance | Snowlight',
    );
    expect(meta?.getAttribute('content')).toBe(
      pagesFormat.districtDescription('Kansas City 33', 'Missouri', 3),
    );
    if (component !== undefined) void unmount(component);
    component = undefined;
    flushSync();
    expect(document.title).toBe('Snowlight');
    expect(meta?.getAttribute('content')).toBe('The map');
  });

  it('shows the shape of what is coming while the district is read, and keeps the title', () => {
    const { panel } = show({ ...VIEW, name: '', size: '', schools: [], loading: true });
    expect(panel.getAttribute('aria-busy')).toBe('true');
    expect(panel.querySelector('h2')).toBeNull();
    expect(panel.querySelectorAll('.skeleton').length).toBeGreaterThan(0);
    expect(document.title).toBe('Snowlight');
  });
});
