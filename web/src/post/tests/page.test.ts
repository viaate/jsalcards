/**
 * The post page itself: which row Enter takes, that the sender's own words stay with each choice,
 * and the line that says why there is no closings post. Its places are made up.
 */
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SearchOption } from '../../app/search';
import { hereText, postCopy, postText, replyText } from '../../copy-post';
import type { ChanceStory, ClosingsStory, HereNow } from '../../copy-post';
import PostPage from '../PostPage.svelte';
import type { PostServices } from '../services';
import type { Stories } from '../story';

const mocks = vi.hoisted(() => ({ openServices: vi.fn() }));
vi.mock('../services', () => ({ openServices: mocks.openServices }));

const DAY = '2027-01-07';
const base = {
  place: 'Elmford',
  state: 'IN',
  area: true,
  district: null,
  day: DAY,
  when: 'today',
  updated: new Date('2027-01-07T11:40:00Z'),
  timeZone: 'America/New_York',
  snow: true,
  link: 'snowlightmap.com/?at=41,-85,11',
  tag: '#Elmford',
} as const;
const closings: ClosingsStory = {
  ...base,
  kind: 'closings',
  counts: [40, 0, 0, 0],
  schools: 50,
  districts: ['Elmford', 'Birch'],
};
const chance: ChanceStory = {
  ...base,
  kind: 'chance',
  low: '61',
  high: '70',
  districts: [{ name: 'Elmford', number: '61' }],
};
const nowhere: HereNow = { school: null, few: null };
const told = <T>(story: T) => ({ story, marks: [], accounts: [] });

const row = (name: string): SearchOption =>
  ({ id: name, name, sub: 'Indiana', hit: {} }) as unknown as SearchOption;

let close = (): void => undefined;
/** What the page asked for and picked, and the search's answer to give it. */
let asked: string[] = [];
let read: string[] = [];
let answer: (options: readonly SearchOption[] | null) => void = () => undefined;

const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(50);
  flushSync();
};

/** The page, where a place reads as `stories` gives it. */
async function open(stories: (name: string) => Partial<Stories>): Promise<HTMLElement> {
  mocks.openServices.mockImplementation((onOptions: typeof answer): PostServices => {
    answer = (options) => {
      onOptions(options);
      flushSync();
    };
    return {
      search: (text) => {
        asked.push(text);
      },
      read: ({ name }) => {
        read.push(name);
        const all = { stale: false, closings: null, chance: null, here: nowhere, wait: null };
        return Promise.resolve({
          stories: { ...all, ...stories(name) },
        } as unknown as Awaited<ReturnType<PostServices['read']>>);
      },
      picture: () => Promise.resolve({ file: new File([], 'a.png'), alt: '', map: true }),
    };
  });
  const target = document.createElement('div');
  document.body.append(target);
  const page = mount(PostPage, { target });
  close = () => {
    void unmount(page);
    target.remove();
  };
  await vi.dynamicImportSettled();
  return target;
}
function find<Tag extends 'input' | 'form' | 'textarea'>(
  page: HTMLElement,
  tag: Tag,
): HTMLElementTagNameMap[Tag] {
  const found = page.querySelector(tag);
  if (found === null) throw new Error(`no ${tag}`);
  return found;
}
async function type(page: HTMLElement, text: string): Promise<void> {
  const input = find(page, 'input');
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}
async function enter(page: HTMLElement): Promise<void> {
  find(page, 'form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
}
/** Types a place, and takes it. */
async function go(page: HTMLElement, name: string): Promise<void> {
  await type(page, name);
  answer([row(name)]);
  await enter(page);
}
function tap(page: HTMLElement, says: string): void {
  const button = [...page.querySelectorAll('button')].find((each) => each.textContent === says);
  if (button === undefined) throw new Error(`no button says ${says}`);
  button.click();
  flushSync();
}
const words = (page: HTMLElement): string => find(page, 'textarea').value;
function write(page: HTMLElement, text: string): void {
  const box = find(page, 'textarea');
  box.value = text;
  box.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

beforeEach(() => {
  asked = [];
  read = [];
  vi.useFakeTimers();
  vi.stubGlobal('navigator', {});
  URL.createObjectURL = () => 'blob:picture';
  URL.revokeObjectURL = () => undefined;
});
afterEach(() => {
  close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Enter', () => {
  it('takes the first row', async () => {
    const page = await open(() => ({ closings: told(closings) }));
    await type(page, 'elm');
    answer([row('Elmford'), row('Elmwood')]);
    await enter(page);
    expect(read).toEqual(['Elmford']);
  });

  it('waits for the rows of the text as it stands, never taking one of an older text', async () => {
    const page = await open(() => ({ closings: told(closings) }));
    await type(page, 'elm');
    answer([row('Elmford')]);
    await type(page, 'oak');
    await enter(page);
    expect(read).toEqual([]);
    answer([row('Oakton')]);
    await settle();
    expect(read).toEqual(['Oakton']);
  });

  it('is forgotten where the text changes after it', async () => {
    const page = await open(() => ({ closings: told(closings) }));
    await type(page, 'oak');
    await enter(page);
    await type(page, 'oakt');
    answer([row('Oakton')]);
    await settle();
    expect(read).toEqual([]);
  });
});

describe('the words the sender changed', () => {
  const both = () => ({ closings: told(closings), chance: told(chance) });

  it('are kept for each choice: closings or chance, reply or post', async () => {
    const page = await open(both);
    await go(page, 'Elmford');
    const own = new Map<string, string>();
    const choices = [postCopy.closings, postCopy.chance].flatMap((story) =>
      [postCopy.reply, postCopy.post].map((kind) => [story, kind] as const),
    );
    for (const [story, kind] of choices) {
      tap(page, story);
      tap(page, kind);
      const mine = `${words(page)} Stay warm.`;
      write(page, mine);
      own.set(`${story} ${kind}`, mine);
    }
    expect(new Set(own.values()).size).toBe(4);
    for (const [story, kind] of [...choices].reverse()) {
      tap(page, story);
      tap(page, kind);
      expect(words(page)).toBe(own.get(`${story} ${kind}`));
    }
  });

  it('go with the place: another one has its own words, and so has the first after it', async () => {
    const page = await open((name) => ({ closings: told({ ...closings, place: name }) }));
    const reply = (place: string): string => replyText({ ...closings, place });
    await go(page, 'Elmford');
    write(page, 'Mine.');
    await go(page, 'Birch');
    expect(words(page)).toBe(reply('Birch'));
    await go(page, 'Elmford');
    expect(words(page)).toBe(reply('Elmford'));
  });

  it('come back with the same place, as long as the map says the same there', async () => {
    let count = 40;
    const page = await open(() => ({
      closings: told({ ...closings, counts: [count, 0, 0, 0] }),
    }));
    await go(page, 'Elmford');
    write(page, 'Mine.');
    await go(page, 'Elmford');
    expect(words(page)).toBe('Mine.');
    count = 48;
    await go(page, 'Elmford');
    expect(words(page)).toBe(replyText({ ...closings, counts: [48, 0, 0, 0] }));
  });

  it('are none in an emptied box: the page’s own come back to it', async () => {
    const page = await open(both);
    await go(page, 'Elmford');
    write(page, '');
    tap(page, postCopy.post);
    expect(words(page)).toBe(postText(closings));
    tap(page, postCopy.reply);
    expect(words(page)).toBe(replyText(closings));
  });
});

describe('the line on the schools here', () => {
  const one = { day: DAY, when: 'today' } as const;
  const school = { name: 'Elmford Day School', status: 0, ...one } as const;

  it('says how many show a status and that they are too few, in one short line', () => {
    for (const [counts, says] of [
      [[1, 0, 0, 0], '1 school here is closed today (Thu, Jan 7).'],
      [[2, 0, 0, 0], '2 schools here are closed today (Thu, Jan 7).'],
      [[0, 1, 0, 0], '1 school here is delayed today (Thu, Jan 7).'],
      [[1, 0, 1, 0], '2 schools here are closed or remote today (Thu, Jan 7).'],
      [[1, 1, 0, 1], '3 schools here are closed, delayed or dismissing early today (Thu, Jan 7).'],
    ] as const) {
      expect(hereText({ school: null, few: { counts, ...one } })).toBe(
        `${says} That is too few for a closings post.`,
      );
    }
    expect(hereText({ school: null, few: 'none' })).toBe(postCopy.noClosings);
    expect(hereText(nowhere)).toBe('');
  });

  it('says the status of the school picked, with a closings post or without', () => {
    const own = 'Elmford Day School is closed today (Thu, Jan 7).';
    expect(hereText({ school, few: null })).toBe(own);
    expect(hereText({ school, few: { counts: [1, 0, 0, 0], ...one } })).toBe(
      `${own} Too few schools here are closed for a closings post.`,
    );
    expect(hereText({ school, few: 'none' })).toBe(own);
    const late = { ...school, status: 1, day: '2027-01-08', when: 'tomorrow' } as const;
    expect(hereText({ school: late, few: null })).toBe(
      'Elmford Day School is delayed tomorrow (Fri, Jan 8).',
    );
  });

  it('stands on the page, never in the words', async () => {
    const few = { counts: [2, 0, 0, 0], ...one } as const;
    const page = await open(() => ({ chance: told(chance), here: { school, few } }));
    await go(page, 'Elmford Day School');
    const line = hereText({ school, few });
    expect(page.textContent.split(line)).toHaveLength(2);
    expect(words(page)).toBe(replyText(chance));
    tap(page, postCopy.post);
    expect(words(page)).toBe(postText(chance));
  });

  it('is said with no chance either, before what the site says of the next one', async () => {
    const wait = 'The next one shows on Sunday.';
    let here: HereNow = { school: null, few: { counts: [1, 0, 0, 0], ...one } };
    const page = await open(() => ({ here, wait }));
    const status = (): string => page.querySelector('[role="status"]')?.textContent ?? '';
    await go(page, 'Elmford');
    expect(status()).toBe(`${hereText(here)} ${postCopy.noChance} ${wait}`);
    here = { school: null, few: 'none' };
    await go(page, 'Birch');
    expect(status()).toBe(`${postCopy.nothing} ${wait}`);
    expect(page.querySelector('textarea')).toBeNull();
  });
});
