/**
 * The block "How cooked are you" as a panel shows it (ui/HabitCard.svelte), and its place in the
 * district's panel. Every row, school and district here is made up.
 */
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chanceView } from '../../app/chance';
import type { DistrictView } from '../../app/district';
import type { SchoolView } from '../../app/school';
import { A_NOW, A_OUTLOOK, NAMES, ZONE } from '../../app/tests/chance-fixtures';
import { habitCopy, ladder } from '../../copy-habit';
import type { Tier } from '../../copy-habit';
import { shareCopy } from '../../copy-share';
import { habitPart } from '../../data/habit';
import type { HabitAsk } from '../../data/habit';
import DetailPanel from '../DetailPanel.svelte';
import DistrictPanel from '../DistrictPanel.svelte';
import HabitCard from '../HabitCard.svelte';
import type * as HabitCards from '../habit-card';
import type { HabitOutcome } from '../habit-card';
import { HABIT_WAIT_MS } from '../habit-place.svelte';
import { rawProp } from './reactive-props.svelte';

const LINK = 'https://snow.test/?district=9900048';
/** none and near of 12 days, one pair a tier. */
const COUNTS = { 1: [3, 9], 2: [4, 8], 3: [6, 6], 4: [8, 4], 5: [10, 5] } as const;

describe('the habit block', () => {
  let component: ReturnType<typeof mount> | undefined;
  let answers: (url: string) => Response;
  const asked: string[] = [];
  // Each test's own folder: a page keeps what it read of one.
  let root = '';
  let nth = 0;

  const fileOf = (id: string, tier: Tier, home = 0): Response => {
    const [none, near] = COUNTS[tier];
    const row = [id, tier, 12, none, home, near, 8, 5, 0];
    const own = id.startsWith('A');
    return new Response(
      JSON.stringify({
        schema_version: 1,
        part: habitPart(id),
        parts: 127,
        stamp: '0a1b2c3d4e5f',
        made_on: '2027-01-02',
        districts: own ? [] : [row],
        schools: own ? [row] : [],
      }),
    );
  };
  const askOf = (over: Partial<HabitAsk> = {}): HabitAsk => ({
    root,
    id: '9900048',
    whose: 'public',
    charter: false,
    closedToday: false,
    ...over,
  });

  beforeEach(() => {
    nth += 1;
    root = `https://snow.test/${String(nth)}/predictions/habits/`;
    asked.length = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((request) => {
      const url = request instanceof Request ? request.url : request.toString();
      asked.push(url);
      return Promise.resolve(answers(url));
    });
  });

  afterEach(async () => {
    if (component !== undefined) await unmount(component);
    component = undefined;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  function show(ask: HabitAsk, more: Record<string, unknown> = {}): void {
    component = mount(HabitCard, {
      target: document.body,
      props: { ask, name: 'Maple Street Schools', link: () => LINK, ...more },
    });
    flushSync();
  }
  const block = (): HTMLElement | null => document.querySelector('[data-testid="habit"]');
  const shown = async (): Promise<HTMLElement> => {
    await vi.waitFor(() => {
      expect(block()).not.toBeNull();
    });
    return block() ?? document.body;
  };
  const text = (at: Element | null | undefined): string =>
    (at?.textContent ?? '').replace(/\s+/gu, ' ').trim();
  const buttons = (): HTMLButtonElement[] => [...document.querySelectorAll('button')];

  it('says the tier’s phrase, its two counts and its place, and is named by the phrase', async () => {
    for (const tier of [1, 2, 3, 4, 5] as const) {
      nth += 1;
      root = `https://snow.test/${String(nth)}/predictions/habits/`;
      answers = () => fileOf('9900048', tier);
      show(askOf());
      const at = await shown();
      const phrase = habitCopy.phrases[tier][ladder(habitPart('9900048'))];
      expect(text(at.querySelector('.phrase'))).toBe(phrase);
      expect(at.getAttribute('aria-label')).toBe(phrase);
      const [none, near] = COUNTS[tier];
      const nearby =
        near === none
          ? 'Districts nearby: about the same.'
          : `Districts nearby: about ${String(near)} of the same 12.`;
      expect(text(at.querySelector('.proof'))).toBe(
        `Its district had no school on ${String(none)} of 12 storm days. ${nearby}`,
      );
      expect(at.querySelector('.scene')?.getAttribute('role')).toBe('img');
      expect(at.querySelector('.scene')?.getAttribute('aria-label')).toBe(habitCopy.scale[tier]);
      // No rank, no number but the counts.
      expect(text(at).match(/\d+/gu)).toEqual(
        near === none ? [String(none), '12'] : [String(none), '12', String(near), '12'],
      );
      if (component !== undefined) await unmount(component);
      component = undefined;
      expect(block()).toBeNull();
    }
  });

  it('speaks of the district in a district’s panel, and of the school in a private school’s', async () => {
    answers = () => fileOf('9900048', 1);
    show(askOf({ whose: 'district' }));
    expect(text((await shown()).querySelector('.proof'))).toContain(
      'This district had no school on 3 of 12 storm days.',
    );
    if (component !== undefined) await unmount(component);
    answers = () => fileOf('A9900107', 4, 2);
    // The page keeps each file it read, so this one is of another folder.
    root = root.replace('/predictions', '/own/predictions');
    show(askOf({ id: 'A9900107', whose: 'private' }));
    expect(text((await shown()).querySelector('.proof'))).toContain(
      'No school in the building on 8 of 12 storm days.',
    );
  });

  it('says it closed after all only where it is closed today and seldom is', async () => {
    for (const [tier, said] of [
      [1, 'It actually closed'],
      [2, 'Look who closed'],
      [4, null],
    ] as const) {
      nth += 1;
      root = `https://snow.test/${String(nth)}/predictions/habits/`;
      answers = () => fileOf('9900048', tier);
      show(askOf({ closedToday: true }));
      const phrase = said ?? habitCopy.phrases[tier][ladder(habitPart('9900048'))];
      expect(text((await shown()).querySelector('.phrase'))).toBe(phrase);
      if (component !== undefined) await unmount(component);
      component = undefined;
    }
  });

  it('is nothing at all, not a word or a box, while it reads and where nothing is known', async () => {
    for (const answer of [
      () => new Response('', { status: 404 }),
      () => new Response('not json'),
      // The file is there, and the place is not in it.
      () => fileOf('9900175', 1),
    ]) {
      nth += 1;
      root = `https://snow.test/${String(nth)}/predictions/habits/`;
      answers = answer;
      show(askOf());
      expect(document.body.textContent).toBe('');
      await vi.waitFor(() => {
        expect(asked.at(-1)).toContain(root);
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(document.body.textContent.trim()).toBe('');
      expect(document.body.children).toHaveLength(0);
      if (component !== undefined) await unmount(component);
      component = undefined;
    }
  });

  it('offers a friend the two pictures: the keyboard goes on to the first, and each says how it went', async () => {
    answers = () => fileOf('9900048', 1);
    let outcome: HabitOutcome = 'saved';
    const share = vi.fn(() => Promise.resolve(outcome));
    const prepare = vi.fn();
    const createHabitSharer = vi.fn(() => ({ prepare, share }));
    const loadCards = vi.fn(() =>
      Promise.resolve({ createHabitSharer } as unknown as typeof HabitCards),
    );
    show(askOf({ whose: 'district' }), { loadCards });
    await shown();
    // The picture's code comes with the press, not before.
    expect(loadCards).not.toHaveBeenCalled();
    expect(buttons().map(text)).toEqual([habitCopy.button]);
    buttons()[0]?.focus();
    buttons()[0]?.click();
    await vi.waitFor(() => {
      expect(buttons().map(text)).toEqual([habitCopy.story, habitCopy.chat]);
      expect(document.activeElement).toBe(buttons()[0]);
      expect(prepare).toHaveBeenCalledTimes(1);
    });
    const group = document.querySelector('[role="group"]');
    expect(group?.getAttribute('aria-label')).toBe(habitCopy.button);
    expect(createHabitSharer.mock.calls[0]).toMatchObject([
      { id: '9900048', name: 'Maple Street Schools', whose: 'district' },
    ]);
    const [made] = createHabitSharer.mock.calls[0] as unknown as [{ url: () => string | null }];
    expect(made.url()).toBe(LINK);

    for (const each of ['saved', 'imageSaved', 'failed'] as const) {
      outcome = each;
      buttons()[1]?.click();
      await vi.waitFor(() => {
        expect(buttons().map(text)).toEqual([habitCopy.story, shareCopy[each]]);
      });
    }
    // Sent, or put away: the button's own words stay.
    for (const each of ['shared', 'cancelled'] as const) {
      outcome = each;
      const before = share.mock.calls.length;
      buttons()[0]?.click();
      await vi.waitFor(() => {
        expect(share.mock.calls.length).toBe(before + 1);
      });
      expect(text(buttons()[0])).toBe(habitCopy.story);
    }
    expect(createHabitSharer).toHaveBeenCalledTimes(1);
  });

  it('opens one share at a time: a second tap while the sheet is up does nothing', async () => {
    answers = () => fileOf('9900048', 1);
    let put: (outcome: HabitOutcome) => void = () => undefined;
    const share = vi.fn(
      () =>
        new Promise<HabitOutcome>((resolve) => {
          put = resolve;
        }),
    );
    const loadCards = (): Promise<typeof HabitCards> =>
      Promise.resolve({
        createHabitSharer: () => ({ prepare: () => undefined, share }),
      } as unknown as typeof HabitCards);
    show(askOf(), { loadCards });
    await shown();
    buttons()[0]?.click();
    flushSync();
    buttons()[0]?.click();
    buttons()[1]?.click();
    await vi.waitFor(() => {
      expect(share).toHaveBeenCalledTimes(1);
    });
    buttons()[0]?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(share).toHaveBeenCalledTimes(1);
    // Put away: the next tap opens it again.
    put('cancelled');
    await new Promise((resolve) => setTimeout(resolve, 0));
    buttons()[1]?.click();
    await vi.waitFor(() => {
      expect(share).toHaveBeenCalledTimes(2);
    });
  });

  it('says it failed where the picture’s code does not come', async () => {
    answers = () => fileOf('9900048', 1);
    show(askOf(), { loadCards: () => Promise.reject(new Error('offline')) });
    await shown();
    buttons()[0]?.click();
    flushSync();
    buttons()[0]?.click();
    await vi.waitFor(() => {
      expect(text(buttons()[0])).toBe(shareCopy.failed);
    });
  });

  it('offers no picture where the page has no link to send', async () => {
    answers = () => fileOf('9900048', 1);
    show(askOf(), { link: undefined });
    await shown();
    expect(buttons()).toEqual([]);
  });

  describe('in the district’s panel', () => {
    const VIEW: DistrictView = {
      id: '9900048',
      name: 'Maple Street Schools',
      state: 'MO',
      stateName: 'Missouri',
      count: 1,
      size: '1 school',
      status: [],
      updated: null,
      chance: null,
      waitLine: 'The next school day is Monday.',
      tallyLabel: null,
      counts: [],
      heading: '1 school',
      schools: [],
      loading: false,
    } as unknown as DistrictView;
    const open = (view: DistrictView): void => {
      component = mount(DistrictPanel, {
        target: document.body,
        props: { view, onclose: () => undefined, onschool: () => undefined, link: () => LINK },
      });
      flushSync();
    };

    it('stands after the day’s answer and before the list of schools', async () => {
      answers = () => fileOf('9900048', 5);
      open({ ...VIEW, habit: askOf({ whose: 'district' }) });
      const at = await shown();
      const after = (one: Element | null, other: Element | null): boolean =>
        one !== null &&
        other !== null &&
        (one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      expect(after(document.querySelector('[data-testid="next-chance"]'), at)).toBe(true);
      expect(after(at, document.querySelector('#district-schools'))).toBe(true);
    });

    it('asks for no file and shows nothing where the view has no ask', async () => {
      answers = () => fileOf('9900048', 5);
      open(VIEW);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(block()).toBeNull();
      expect(asked.filter((url) => url.includes('habits'))).toEqual([]);
    });
  });

  describe('beside a chance and its why', () => {
    const chance = chanceView({
      outlook: A_OUTLOOK,
      decided: { today: false, tomorrow: false },
      status: [],
      district: 'Maple Street',
      state: 'MO',
      closings: null,
      names: NAMES,
      now: A_NOW,
      timeZone: ZONE,
    });
    const VIEW = {
      id: '9900048',
      name: 'Maple Street Schools',
      state: 'MO',
      stateName: 'Missouri',
      campus: null,
      kind: 'Public school',
      place: 'Maple City, MO',
      count: 1,
      size: '1 school',
      status: [],
      updated: null,
      chance,
      waitLine: null,
      tallyLabel: null,
      counts: [],
      heading: '1 school',
      schools: [],
      facts: [],
      nearby: [],
      loading: false,
    } as unknown as DistrictView & SchoolView;
    /** The number, the block and the why, in the order they stand on the panel. */
    const order = (): string[] =>
      [...document.querySelectorAll('.chance .hero, [data-testid="habit"], .chance .why-card')].map(
        (one) =>
          one.classList.contains('hero')
            ? 'number'
            : one.classList.contains('why-card')
              ? 'why'
              : 'habit',
      );
    const settled = async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      flushSync();
    };

    beforeEach(() => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe = vi.fn();
          unobserve = vi.fn();
          disconnect = vi.fn();
        },
      );
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    const rest = {
      onclose: () => undefined,
      link: () => LINK,
    };
    for (const [where, put] of [
      [
        'school',
        (props: { view: typeof VIEW }) =>
          mount(DetailPanel, {
            target: document.body,
            props: Object.defineProperties(
              { ...rest, pinned: false, onpin: () => undefined, view: VIEW },
              Object.getOwnPropertyDescriptors(props),
            ),
          }),
      ],
      [
        'district',
        (props: { view: typeof VIEW }) =>
          mount(DistrictPanel, {
            target: document.body,
            props: Object.defineProperties(
              { ...rest, onschool: () => undefined, view: VIEW },
              Object.getOwnPropertyDescriptors(props),
            ),
          }),
      ],
    ] as const) {
      const open = (view: typeof VIEW): ((next: typeof VIEW) => void) => {
        const { props, set } = rawProp('view', view);
        component = put(props);
        flushSync();
        return set;
      };

      it(`stands right under the number in a ${where}’s panel, where its row is soon in`, async () => {
        answers = () => fileOf('9900048', 5);
        open({ ...VIEW, habit: askOf({ whose: 'district' }) });
        await shown();
        expect(order()).toEqual(['number', 'habit', 'why']);
        // Nothing moves it once it is there.
        await new Promise((resolve) => setTimeout(resolve, HABIT_WAIT_MS + 100));
        flushSync();
        expect(order()).toEqual(['number', 'habit', 'why']);
      });

      it(`comes in below the why of a ${where}’s panel where its row is late, and stays there for that visit`, async () => {
        let answer: () => void = () => undefined;
        const late = new Promise<void>((resolve) => {
          answer = resolve;
        });
        vi.mocked(globalThis.fetch).mockImplementation(async () => {
          await late;
          return fileOf('9900048', 5);
        });
        const view = { ...VIEW, habit: askOf({ whose: 'district' }) };
        const set = open(view);
        await new Promise((resolve) => setTimeout(resolve, HABIT_WAIT_MS + 50));
        expect(order()).toEqual(['number', 'why']);
        const why = document.querySelector('.why-card');
        answer();
        await shown();
        expect(order()).toEqual(['number', 'why', 'habit']);
        // The why is the one that was there: nobody's place in it is lost.
        expect(document.querySelector('.why-card')).toBe(why);
        // A new forecast of the same place leaves it where it is.
        set({ ...view });
        await settled();
        expect(order()).toEqual(['number', 'why', 'habit']);
        // Another place starts anew.
        set({ ...view, id: '9900175' });
        await vi.waitFor(() => {
          expect(order()).toEqual(['number', 'habit', 'why']);
        });
      });
    }
  });
});
