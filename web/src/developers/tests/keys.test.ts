import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_KEYS, OWNER, TERMS as API_TERMS } from '../../../../api/src/open/plans';
import { TOKEN_KEY } from '../../account/session';
import {
  developersKeysCopy as words,
  developersKeysFormat as format,
} from '../../copy-developers-keys';
import { CallError, callWith, SESSION_KEY, sessionToken, type Call } from '../call';
import { developersUseCopy } from '../../copy-developers-use';
import { MOST_KEYS, showKeys, TERMS, type OwnKeys } from '../keys';

const ROOT = 'https://api.snowlight.test';
const ANN = 'a'.repeat(43);
const BEN = 'b'.repeat(43);

const own = (name: string | null, used = 14): OwnKeys => ({
  calls: { limit: 100, used, starts_over: '2027-02-01T00:00:00Z' },
  keys:
    name === null
      ? []
      : [{ slot: 1, name, hint: 'k4x2', made_at: '2027-01-04T15:00:00Z', used, stopped: false }],
});
const answer = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status });

const asked = vi.fn<typeof fetch>();
let box: HTMLElement;
let said: HTMLElement;
let sessions: (Call | null)[];
let shown: string | null;
let stop = (): void => undefined;

function show(root: string | null = ROOT): void {
  stop = showKeys({
    ...{ box, said, root, terms: '/?terms' },
    showing: (key) => {
      shown = key;
    },
    loggedIn: (call) => sessions.push(call),
  });
}
const logIn = (token: string | null): void => {
  if (token === null) localStorage.removeItem(SESSION_KEY);
  else localStorage.setItem(SESSION_KEY, token);
};
const look = (): void => {
  window.dispatchEvent(new Event('storage'));
};
const press = (name: string): void => {
  const found = [...box.querySelectorAll('button')].find((each) => each.textContent === name);
  if (found === undefined) throw new Error(`no button ${name}`);
  found.click();
};

beforeEach(() => {
  vi.stubGlobal('fetch', asked);
  asked.mockReset();
  sessions = [];
  shown = null;
  box = document.createElement('div');
  box.innerHTML = '<p>Log in first</p>';
  said = document.createElement('p');
  document.body.replaceChildren(box, said);
});
afterEach(() => {
  stop();
  logIn(null);
  vi.unstubAllGlobals();
});

describe('what the page shares with the map and the API', () => {
  it('is the same on both sides', () => {
    expect(SESSION_KEY).toBe(TOKEN_KEY);
    expect(MOST_KEYS).toBe(MAX_KEYS);
    expect(TERMS).toBe(API_TERMS);
    expect(developersUseCopy.pace).toContain(`${String(OWNER.a_minute)} calls a minute`);
    expect(words.stopped).toContain('hello@snowlightmap.com');
  });
});

describe('asking the API', () => {
  it('sends the session in a header alone', async () => {
    asked.mockResolvedValue(answer({ ok: true }));
    await callWith(ROOT, ANN)('PUT', '/open/v1/keys/1', { name: 'My board' });
    const [address, init] = asked.mock.calls[0] ?? [];
    expect(address).toBe(`${ROOT}/open/v1/keys/1`);
    expect(init).toMatchObject({
      method: 'PUT',
      body: '{"name":"My board"}',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${ANN}`, 'Content-Type': 'application/json' },
    });
  });

  it('tells a no from no answer', async () => {
    const call = callWith(ROOT, ANN);
    asked.mockResolvedValueOnce(answer({ error: 'full' }, 503));
    await expect(call('POST', '/x', {})).rejects.toMatchObject({ status: 503, code: 'full' });
    asked.mockResolvedValueOnce(new Response('<html>', { status: 502 }));
    await expect(call('GET', '/x')).rejects.toMatchObject({ status: 502, code: '' });
    asked.mockResolvedValueOnce(new Response('<html>'));
    await expect(call('GET', '/x')).rejects.toBeInstanceOf(CallError);
    asked.mockRejectedValueOnce(new TypeError('no network'));
    await expect(call('GET', '/x')).rejects.toMatchObject({ status: 0 });
    asked.mockClear();
    await expect(callWith(null, ANN)('GET', '/x')).rejects.toMatchObject({ status: 0 });
    expect(asked).not.toHaveBeenCalled();
  });

  it('takes nothing for a session that is none', () => {
    expect(sessionToken()).toBeNull();
    logIn('too short');
    expect(sessionToken()).toBeNull();
    logIn(ANN);
    expect(sessionToken()).toBe(ANN);
  });
});

describe('the keys on the page', () => {
  it('leave what was served to someone who is not logged in', () => {
    show();
    expect(box.innerHTML).toBe('<p>Log in first</p>');
    expect(asked).not.toHaveBeenCalled();
  });

  it('can’t be read in a build without the API', async () => {
    logIn(ANN);
    show(null);
    await vi.waitFor(() => {
      expect(box.textContent).toContain(words.failed);
    });
  });

  it('never show one person’s keys to the next', async () => {
    logIn(ANN);
    let late: (value: Response) => void = () => undefined;
    asked.mockReturnValueOnce(
      new Promise((resolve) => {
        late = resolve;
      }),
    );
    show();
    expect(box.textContent).toBe(words.loading);
    logIn(BEN);
    asked.mockResolvedValueOnce(answer(own('Ben’s board')));
    look();
    await vi.waitFor(() => {
      expect(box.textContent).toContain('Ben’s board');
    });
    late(answer(own('Ann’s board')));
    await new Promise((resolve) => setTimeout(resolve));
    expect(box.textContent).toContain('Ben’s board');
    expect(box.textContent).not.toContain('Ann’s board');
    // Logged out: nothing of either is left.
    logIn(null);
    look();
    expect(box.innerHTML).toBe('<p>Log in first</p>');
    expect(sessions.at(-1)).toBeNull();
  });

  it('don’t ask again with a session that is over', async () => {
    logIn(ANN);
    asked.mockResolvedValue(answer({ error: 'signed_out' }, 401));
    show();
    await vi.waitFor(() => {
      expect(box.innerHTML).toBe('<p>Log in first</p>');
    });
    look();
    expect(asked).toHaveBeenCalledTimes(1);
    // It is the map's to end the session here; this page only reads.
    expect(sessionToken()).toBe(ANN);
  });

  it('take one change at a time', async () => {
    logIn(ANN);
    asked.mockResolvedValueOnce(answer(own('Front desk')));
    show();
    await vi.waitFor(() => {
      expect(box.textContent).toContain('Front desk');
    });
    press(words.delete);
    asked.mockReturnValue(new Promise(() => undefined));
    press(words.delete);
    press(words.delete);
    press(words.cancel);
    expect(asked).toHaveBeenCalledTimes(2);
    expect(box.getAttribute('aria-busy')).toBe('true');
    expect(box.textContent).toContain(words.deleteAsk);
  });

  it('load anew when one was changed elsewhere', async () => {
    logIn(ANN);
    asked.mockResolvedValueOnce(answer(own('Front desk')));
    show();
    await vi.waitFor(() => {
      expect(box.textContent).toContain('Front desk');
    });
    press(words.delete);
    asked.mockResolvedValueOnce(answer({ error: 'not_found' }, 404));
    asked.mockResolvedValueOnce(answer(own(null)));
    press(words.delete);
    await vi.waitFor(() => {
      expect(box.textContent).toContain(words.make);
    });
    expect(box.textContent).not.toContain('Front desk');
    expect(said.textContent).toBe('');
  });
});

describe('a new key', () => {
  it('is told to the first call while it is shown, and to nobody after that', async () => {
    const made = { slot: 1, name: 'My board', hint: 'k4x2', made_at: '2027-01-04T15:00:00Z' };
    const make = async (): Promise<void> => {
      asked.mockResolvedValueOnce(answer(own(null)));
      look();
      await vi.waitFor(() => {
        expect(box.textContent).toContain(words.make);
      });
      const field = box.querySelector('input');
      if (field !== null) field.value = 'My board';
      asked.mockResolvedValueOnce(answer({ key: 'snow_x', ...made }, 201));
      press(words.make);
      await vi.waitFor(() => {
        expect(shown).toBe('snow_x');
      });
    };
    show();
    logIn(ANN);
    await make();
    press(words.saved);
    expect(shown).toBeNull();
    // Whoever logs out leaves none behind.
    logIn(BEN);
    await make();
    logIn(null);
    look();
    expect(shown).toBeNull();
  });
});

describe('the admin’s own account', () => {
  it('has no limit, and no numbers that nobody counts', async () => {
    const none = { limit: null, used: null, starts_over: null } as const;
    logIn(ANN);
    asked.mockResolvedValueOnce(answer({ plan: 'owner', calls: none, keys: [] }));
    show();
    await vi.waitFor(() => {
      expect(box.querySelector('.month')?.textContent).toBe(words.noLimit + words.notCounted);
    });
    const field = box.querySelector('input');
    if (field !== null) field.value = 'My board';
    const made = { slot: 1, name: 'My board', hint: 'k4x2', made_at: '2027-01-04T15:00:00Z' };
    asked.mockResolvedValueOnce(answer({ key: 'snow_x', ...made }, 201));
    press(words.make);
    await vi.waitFor(() => {
      expect(box.querySelector('.key')?.textContent).toContain('Ends in k4x2');
    });
    expect(box.querySelector('.key')?.textContent).not.toContain('calls');
    expect(box.querySelector('.month')?.textContent).toBe(words.noLimit + words.notCounted);
  });
});

describe('what happened out of sight', () => {
  const seen = async (text: string): Promise<void> => {
    await vi.waitFor(() => {
      expect(box.textContent).toContain(text);
    });
  };

  it('shows after an answer that got lost', async () => {
    logIn(ANN);
    asked.mockResolvedValueOnce(answer(own(null)));
    show();
    await seen(words.make);
    const field = box.querySelector('input');
    if (field !== null) field.value = 'Front desk';
    asked.mockRejectedValueOnce(new TypeError('cut off'));
    // The key was made all the same.
    asked.mockResolvedValueOnce(answer(own('Front desk', 0)));
    press(words.make);
    await seen('Front desk');
    expect(said.textContent).toBe(words.notDone);
    expect(box.textContent).toContain(words.replace);
  });

  it('shows when the page is looked at again, but never over what is being typed', async () => {
    logIn(ANN);
    asked.mockResolvedValueOnce(answer(own('Front desk', 14)));
    show();
    await seen('14 of 100');
    asked.mockResolvedValueOnce(answer(own('Front desk', 15)));
    document.dispatchEvent(new Event('visibilitychange'));
    await seen('15 of 100');
    const field = box.querySelector('input');
    if (field !== null) field.value = 'My web';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('leaves the next person’s page free while a change of the last one is still out', async () => {
    logIn(ANN);
    asked.mockResolvedValueOnce(answer(own('Ann’s board')));
    show();
    await seen('Ann’s board');
    press(words.delete);
    asked.mockReturnValueOnce(new Promise(() => undefined));
    press(words.delete);
    logIn(BEN);
    asked.mockResolvedValueOnce(answer(own('Ben’s board')));
    look();
    await seen('Ben’s board');
    press(words.delete);
    expect(box.textContent).toContain(words.deleteAsk);
  });
});

describe('the numbers', () => {
  it('read as people say them', () => {
    expect(format.day('2027-02-01T00:00:00Z')).toBe('Feb 1');
    expect(format.day('2026-12-31')).toBe('Dec 31');
    expect(format.calls(1)).toBe('1 call');
    expect(format.month(1200, 5000)).toBe('1,200 of 5,000 calls used this month');
    expect(format.about('k4x2', 1)).toBe('Ends in k4x2 · 1 call this month');
    expect(format.about('k4x2', null)).toBe('Ends in k4x2');
  });
});
