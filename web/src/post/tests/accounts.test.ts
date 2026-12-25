/**
 * The X accounts the post page shows under its words: the page's file against the reviewed list,
 * and the page itself with made-up districts.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SearchOption } from '../../app/search';
import { postCopy } from '../../copy-post';
import type { ClosingsStory } from '../../copy-post';
import PostPage from '../PostPage.svelte';
import { accountOf } from '../accounts';
import type { PostServices } from '../services';
import type { Told } from '../story';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (file: string): unknown => JSON.parse(readFileSync(path.join(HERE, file), 'utf8'));

interface Listed {
  readonly districts: Readonly<
    Record<string, { readonly name: string; readonly sure: boolean; readonly x?: string }>
  >;
  readonly left_x: readonly { readonly id: string }[];
}

describe("the page's file", () => {
  const list = read('../../../../pipeline/config/x-accounts.json') as Listed;
  const file = read('../x-accounts.json') as Record<string, string>;

  it('has every sure account of the reviewed list, and no other', () => {
    const left = new Set(list.left_x.map(({ id }) => id));
    const sure = Object.entries(list.districts).flatMap(([id, { sure, x }]) =>
      sure && !left.has(id) ? [[id, x]] : [],
    );
    expect(sure.length).toBeGreaterThan(200);
    expect(file).toEqual(Object.fromEntries(sure));
  });

  it('is what a district is looked up in', () => {
    const [id = '', account] = Object.entries(file)[0] ?? [];
    expect(accountOf(id)).toBe(account);
    expect(accountOf('0000000')).toBeNull();
    for (const { id: gone } of list.left_x) expect(accountOf(gone)).toBeNull();
  });
});

const mocks = vi.hoisted(() => ({ openServices: vi.fn() }));
vi.mock('../services', () => ({ openServices: mocks.openServices }));

const option = { id: 'a', name: 'Elmford', sub: 'Indiana', hit: {} } as unknown as SearchOption;
const story: ClosingsStory = {
  kind: 'closings',
  place: 'Elmford',
  state: 'IN',
  area: true,
  district: null,
  day: '2027-01-07',
  when: 'today',
  updated: new Date('2027-01-07T11:40:00Z'),
  timeZone: 'America/New_York',
  snow: true,
  link: 'snowlightmap.com/?at=41,-85,11',
  tag: '#Elmford',
  counts: [40, 0, 0, 0],
  schools: 50,
  districts: ['Elmford', 'Birch', 'Oak'],
};

describe('the page', () => {
  const written: string[] = [];
  let close = (): void => undefined;

  beforeEach(() => {
    written.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: (text: string) => {
          written.push(text);
          return Promise.resolve();
        },
      },
    });
    URL.createObjectURL = () => 'blob:picture';
    URL.revokeObjectURL = () => undefined;
  });
  afterEach(() => {
    close();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** The page with one place picked, whose story is `told`. */
  async function picked(told: Partial<Told<ClosingsStory>>): Promise<HTMLElement> {
    const closings = { story, marks: [], accounts: [], ...told };
    mocks.openServices.mockImplementation(
      (onOptions: (options: readonly SearchOption[]) => void): PostServices => ({
        search: () => {
          onOptions([option]);
        },
        read: () =>
          Promise.resolve({
            stories: {
              stale: false,
              closings,
              chance: null,
              here: { school: null, few: null },
              wait: null,
            },
          } as unknown as Awaited<ReturnType<PostServices['read']>>),
        picture: () => Promise.resolve({ file: new File([], 'a.png'), alt: '', map: true }),
      }),
    );
    const target = document.createElement('div');
    document.body.append(target);
    const page = mount(PostPage, { target });
    close = () => {
      void unmount(page);
      target.remove();
    };
    const settle = async (): Promise<void> => {
      await vi.advanceTimersByTimeAsync(50);
      flushSync();
    };
    await vi.dynamicImportSettled();
    target.querySelector('input')?.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    target.querySelector<HTMLButtonElement>('button.row')?.click();
    await settle();
    return target;
  }
  const button = (page: HTMLElement, says: string): HTMLButtonElement => {
    const found = [...page.querySelectorAll('button')].find((each) =>
      each.textContent.includes(says),
    );
    if (found === undefined) throw new Error(`no button says ${says}`);
    return found;
  };
  const shown = (page: HTMLElement): (string | undefined)[] =>
    [...page.querySelectorAll('.accounts button span:first-child')].map((each) => each.textContent);

  it('shows the account of each district the post names, once, with a link to look at it', async () => {
    const page = await picked({ accounts: ['ElmfordK12', null, 'OakSchools'] });
    // A reply for an area names no district.
    expect(page.querySelector('.accounts')).toBeNull();
    button(page, postCopy.post).click();
    flushSync();
    expect(shown(page)).toEqual(['@ElmfordK12', '@OakSchools']);
    const links = [...page.querySelectorAll<HTMLAnchorElement>('.accounts a')];
    expect(links.map((each) => each.href)).toEqual([
      'https://x.com/ElmfordK12',
      'https://x.com/OakSchools',
    ]);
    // Nothing is put into the words.
    expect(page.querySelector('textarea')?.value).toContain('Includes Elmford, Birch and Oak');
    expect(page.querySelector('textarea')?.value).not.toContain('@');
  });

  it('shows the picked district’s in a reply too, and none where we are sure of none', async () => {
    const one = { ...story, area: false, districts: [] };
    const page = await picked({ story: one, accounts: ['ElmfordK12'] });
    expect(shown(page)).toEqual(['@ElmfordK12']);
    close();
    expect((await picked({ story: one, accounts: [null] })).querySelector('.accounts')).toBeNull();
  });

  it('copies an account, the link and the words, each saying so for two seconds', async () => {
    const page = await picked({ story: { ...story, area: false }, accounts: ['ElmfordK12'] });
    for (const [says, value] of [
      ['@ElmfordK12', '@ElmfordK12'],
      [postCopy.copyLink, `https://${story.link}`],
      [postCopy.copyWords, page.querySelector('textarea')?.value],
    ] as const) {
      const each = button(page, says);
      each.click();
      await vi.advanceTimersByTimeAsync(10);
      flushSync();
      expect(written.at(-1)).toBe(value);
      expect(each.textContent).toContain(postCopy.copied);
      expect(page.textContent.split(postCopy.copied)).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(2000);
      flushSync();
      expect(each.textContent).not.toContain(postCopy.copied);
    }
  });

  it('says when a copy did not work', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: () => Promise.reject(new Error('not allowed')) },
    });
    const page = await picked({ story: { ...story, area: false }, accounts: ['ElmfordK12'] });
    const each = button(page, '@ElmfordK12');
    each.click();
    await vi.advanceTimersByTimeAsync(10);
    flushSync();
    expect(each.textContent).toContain(postCopy.notCopied);
  });
});
