import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import examples from '../../../../api/test/open-golden.json';
import { developersKeysCopy } from '../../copy-developers-keys';
import {
  developersTryCopy as words,
  developersTryFormat as format,
} from '../../copy-developers-try';
import { inWords, showTry, type Try } from '../try';

const ADDRESS = 'https://api.snowlight.test/open/v1/closings?state=mi';
/** Keys of the right form that nobody has. */
const KEY = `snow_${'a'.repeat(32)}`;
const OTHER = `snow_${'b'.repeat(32)}`;
const NOW = Date.parse('2027-01-12T17:00:00Z');

const good = examples['one state'].answer;
const empty = {
  ...good,
  days: good.days.map((day) => ({
    ...day,
    totals: { closed: 0, delayed: 0, remote: 0, early_dismissal: 0 },
    districts: [],
    schools: [],
  })),
};

const answer = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status });
const asked = vi.fn<typeof fetch>();
let box: HTMLElement;
let trying: Try;

const at = (selector: string): HTMLElement => {
  const found = box.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`no ${selector}`);
  return found;
};
const field = (): HTMLInputElement => at('#try-key') as HTMLInputElement;
const said = (): string => at('#tried').textContent;
const press = (): void => {
  at('button').click();
};
const settled = (): Promise<void> =>
  vi.waitFor(() => {
    expect(at('form').hasAttribute('aria-busy')).toBe(false);
  });

beforeEach(() => {
  vi.stubGlobal('fetch', asked);
  asked.mockReset();
  box = document.createElement('div');
  box.hidden = true;
  box.innerHTML = `<form><div id="try-typed"><input id="try-key" type="password" /></div>
    <p id="try-fresh" hidden></p><button type="submit"></button></form><p id="try-cost"></p>
    <p id="tried"></p><details id="try-sent" hidden><code></code></details>`;
  document.body.replaceChildren(box);
  trying = showTry({ box, address: ADDRESS });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('an answer in words', () => {
  it('says that the key works and what is left', () => {
    expect(inWords(200, good, NOW)).toEqual([words.works, format.left(good.calls.left)]);
  });

  it('says so when nothing is listed, and never that schools are open', () => {
    expect(inWords(200, empty, NOW)).toContain(words.nothing);
    // A day we can't say anything of yet has no totals at all.
    const early = { ...good, days: [{ totals: null, districts: [], schools: [] }] };
    expect(inWords(200, early, NOW)).toContain(words.nothing);
    expect(inWords(200, { ...good, days: [null, 3] }, NOW)).toContain(words.nothing);
  });

  it('counts nothing where the plan counts nothing', () => {
    const calls = { cost: 0, used: null, left: null, starts_over: null };
    expect(inWords(200, { ...good, calls }, NOW)).toEqual([words.works, words.notCounted]);
  });

  it('knows every no that this call can get', () => {
    const no = (error: string, retry_after?: number): string =>
      inWords(429, { error, retry_after }, NOW).join(' ');
    expect(no('wrong_key')).toBe(words.wrong);
    expect(no('no_key')).toBe(words.wrong);
    expect(no('too_fast', 23)).toBe(`${words.tooFast} Try again in 23 seconds.`);
    // To the turn of the month, and with this device's clock ten minutes slow.
    const left = (Date.parse('2027-02-01T00:00:00Z') - NOW) / 1000;
    expect(no('month_used_up', left)).toBe(`${words.monthUsed} You get new ones on Feb 1.`);
    expect(no('month_used_up', left - 600)).toContain('Feb 1');
    expect(no('month_used_up')).toBe(words.monthUsed);
    expect(no('all_used_today', 7 * 3600)).toBe(`${words.dayUsed} Try again in 7 hours.`);
    for (const code of ['try_again', 'updating', 'no_fresh_data', 'too_many_today'])
      expect(no(code, 600)).toBe(`${words.down} Try again in 10 minutes.`);
    expect(no('something_new')).toBe(`${words.down} Try again in a few minutes.`);
    expect(inWords(502, null, NOW).join(' ')).toContain(words.down);
    // A page some network put in the answer's place.
    expect(inWords(200, null, NOW)).toEqual([words.noAnswer]);
    expect(inWords(200, {}, NOW)).toEqual([words.noAnswer]);
  });

  it('never gives a shorter wait than the server', () => {
    expect(format.again(0)).toBe('Try again in 1 second.');
    expect(format.again(119)).toBe('Try again in 119 seconds.');
    expect(format.again(121)).toBe('Try again in 3 minutes.');
    expect(format.again(7201)).toBe('Try again in 3 hours.');
  });
});

describe('Try it', () => {
  it('makes the call shown, with the key in the header alone', async () => {
    asked.mockResolvedValue(answer(good));
    expect(box.hidden).toBe(false);
    // As it comes out of a mail: blanks, a line break and a mark that shows nothing.
    field().value = `  ${KEY.slice(0, 20)}\n${KEY.slice(20)}\u200b `;
    press();
    expect(said()).toBe(words.asking);
    await settled();
    expect(asked).toHaveBeenCalledTimes(1);
    const [address, init] = asked.mock.calls[0] ?? [];
    expect(address).toBe(ADDRESS);
    expect(init).toMatchObject({
      headers: { Authorization: `Bearer ${KEY}` },
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    expect(said()).toContain(words.works);
    expect(at('#tried').classList.contains('warn')).toBe(false);
    expect(at('#try-sent').hidden).toBe(false);
    expect(JSON.parse(at('#try-sent code').textContent)).toEqual(good);
    expect(box.textContent).not.toContain(KEY);
  });

  it('asks nobody without a whole key', () => {
    for (const [typed, text] of [
      ['', words.empty],
      [' \n', words.empty],
      [KEY.slice(0, -1), words.notWhole],
      ['ключ', words.notWhole],
    ] as const) {
      field().value = typed;
      press();
      expect(said()).toBe(text);
      expect(document.activeElement).toBe(field());
    }
    expect(asked).not.toHaveBeenCalled();
  });

  it('makes one call however often it is pressed', async () => {
    let done: (response: Response) => void = () => undefined;
    asked.mockReturnValue(new Promise((resolve) => (done = resolve)));
    field().value = KEY;
    press();
    press();
    press();
    done(answer(good));
    await settled();
    expect(asked).toHaveBeenCalledTimes(1);
    asked.mockResolvedValue(answer(good));
    press();
    await settled();
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('uses a key just made, and forgets what an older one was answered', async () => {
    let done: (response: Response) => void = () => undefined;
    asked.mockReturnValueOnce(new Promise((resolve) => (done = resolve)));
    field().value = OTHER;
    press();
    trying.use(KEY, true);
    expect(at('#try-typed').hidden).toBe(true);
    expect(at('#try-fresh').hidden).toBe(false);
    expect(at('#try-cost').hidden).toBe(false);
    expect(field().value).toBe('');
    done(answer(good));
    await Promise.resolve();
    await settled();
    expect(said()).toBe('');

    asked.mockResolvedValue(answer(good));
    press();
    await settled();
    expect(asked.mock.lastCall?.[1]?.headers).toEqual({ Authorization: `Bearer ${KEY}` });
    // Shown again as it was, the answer stays; put away, the field is back.
    trying.use(KEY, true);
    expect(said()).toContain(words.works);
    trying.use(null, true);
    expect(at('#try-typed').hidden).toBe(false);
    expect(said()).toBe('');
    // The admin's own: it counts as nothing, but a key from the field may be anyone's.
    trying.use(KEY, false);
    expect(at('#try-cost').hidden).toBe(true);
    trying.use(null, false);
    expect(at('#try-cost').hidden).toBe(false);
  });

  it('says where to write when we stopped the key', async () => {
    asked.mockResolvedValue(answer({ error: 'key_stopped', message: 'x' }, 403));
    field().value = KEY;
    press();
    await settled();
    expect(said()).toBe(developersKeysCopy.stopped);
    expect(at('#tried a').getAttribute('href')).toBe('mailto:hello@snowlightmap.com');
    expect(at('#tried').classList.contains('warn')).toBe(true);
    expect(at('#try-sent code').textContent).toContain('key_stopped');
  });

  it('tells no network from no answer, and shows no error of the browser’s', async () => {
    asked.mockRejectedValue(new TypeError(`bad header Bearer ${KEY}`));
    field().value = KEY;
    press();
    await settled();
    expect(said()).toBe(words.noAnswer);
    expect(at('#try-sent').hidden).toBe(true);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    press();
    await settled();
    expect(said()).toBe(words.offline);
    vi.restoreAllMocks();
  });

  it('gives up on an answer that never comes', async () => {
    vi.useFakeTimers();
    asked.mockImplementation(
      (_address, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('', 'AbortError'));
          });
        }),
    );
    field().value = KEY;
    press();
    await vi.advanceTimersByTimeAsync(29_000);
    expect(said()).toBe(words.asking);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(said()).toBe(words.noAnswer);
    vi.useRealTimers();
  });

  it('forgets the key when the page is left', async () => {
    asked.mockResolvedValue(answer(good));
    field().value = KEY;
    press();
    await settled();
    window.dispatchEvent(new Event('pagehide'));
    expect(field().value).toBe('');
    expect(said()).toBe('');
    expect(at('#try-sent').hidden).toBe(true);
    expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('snow_');
  });
});
