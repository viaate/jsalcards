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
});
