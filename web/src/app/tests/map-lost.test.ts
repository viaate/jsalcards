import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mapLost } from '../map-lost';

const LOST = new TypeError('Failed to fetch dynamically imported module');
const snowlightLost = vi.fn((error: unknown): never => {
  throw error;
});
const fetched = vi.fn<(url: string) => Promise<Response>>();

beforeEach(() => {
  snowlightLost.mockClear();
  fetched.mockReset().mockImplementation(() => Promise.resolve(new Response('page')));
  vi.stubGlobal('snowlightLost', snowlightLost);
  vi.stubGlobal('fetch', fetched);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('a map that did not come however often it was asked for', () => {
  it('loads the page again, once its own address answers, and passes the error on', async () => {
    await expect(mapLost(LOST)).rejects.toBe(LOST);
    expect(fetched).toHaveBeenCalledExactlyOnceWith(location.href);
    expect(snowlightLost).toHaveBeenCalledExactlyOnceWith(LOST);
  });

  it('never loads it again offline, or while the site does not answer', async () => {
    fetched.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(mapLost(LOST)).rejects.toThrow('Failed to fetch');
    fetched.mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(mapLost(LOST)).rejects.toBe(LOST);
    expect(snowlightLost).not.toHaveBeenCalled();
  });

  it('never loads it again under an open panel or a field someone is typing in', async () => {
    const panel = document.createElement('aside');
    panel.className = 'detail';
    document.body.append(panel);
    await expect(mapLost(LOST)).rejects.toBe(LOST);
    panel.remove();
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    await expect(mapLost(LOST)).rejects.toBe(LOST);
    expect(snowlightLost).not.toHaveBeenCalled();
    // The field left, it does.
    field.blur();
    await expect(mapLost(LOST)).rejects.toBe(LOST);
    expect(snowlightLost).toHaveBeenCalledTimes(1);
  });

  it('never loads it again under a panel opened while its address was answering', async () => {
    let answer: (page: Response) => void = () => undefined;
    fetched.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const lost = expect(mapLost(LOST)).rejects.toBe(LOST);
    const panel = document.createElement('aside');
    panel.className = 'detail';
    document.body.append(panel);
    answer(new Response('page'));
    await lost;
    expect(snowlightLost).not.toHaveBeenCalled();
  });

  it('never loads it again under an open dialog, though its window is behind another', async () => {
    // No element is in focus then, whatever was typed in it (ui/account/AccountSheet.svelte).
    const sheet = document.createElement('div');
    sheet.setAttribute('aria-modal', 'true');
    sheet.append(document.createElement('input'));
    document.body.append(sheet);
    expect(document.querySelector(':focus')).toBeNull();
    await expect(mapLost(LOST)).rejects.toBe(LOST);
    expect(snowlightLost).not.toHaveBeenCalled();
  });

  it('never loads it again over words left in the search field, or under the open menu', async () => {
    // The page would open again with neither, though nothing is in focus.
    const search = document.createElement('form');
    search.className = 'search has-query';
    document.body.append(search);
    await expect(mapLost(LOST)).rejects.toBe(LOST);
    search.classList.remove('has-query');
    const menu = document.createElement('aside');
    menu.className = 'menu';
    document.body.append(menu);
    await expect(mapLost(LOST)).rejects.toBe(LOST);
    expect(snowlightLost).not.toHaveBeenCalled();
    menu.remove();
    await expect(mapLost(LOST)).rejects.toBe(LOST);
    expect(snowlightLost).toHaveBeenCalledTimes(1);
  });
});
