/**
 * "Try it" on /developers/: makes the call the page shows, from the page, and says in words whether
 * the key works. For whoever has no terminal, on a phone most of all.
 *
 * A key just made here is used as it stands; otherwise there is a field for one. The field's key is
 * in the page's memory alone: it is never stored, never part of an address or of a text shown here,
 * and gone when the page is left.
 */

import { developersTryCopy as words, developersTryFormat as format } from '../copy-developers-try';
import { stoppedLine } from './keys';

/** The form of every key (api/src/open/keys.ts KEY). Letters no key has are the API's to refuse. */
const KEY = /^snow_[a-z0-9]{32}$/u;
/** What a copied text can carry along: blanks, line breaks and marks that show nothing. */
const BLANKS = /[\s\u200b-\u200f\u2060\ufeff]+/gu;
/** In ms. The API lets someone it refused again and again wait 20 seconds (api/src/open/slow.ts). */
const PATIENCE = 30_000;

export interface TryParts {
  /** All of it, hidden until the script runs. */
  readonly box: HTMLElement;
  /** The call shown on the page: what is asked is what stands there. */
  readonly address: string;
}

export interface Try {
  /** The key shown above to be copied, or null, and whether the account's calls are counted. */
  readonly use: (key: string | null, counted: boolean) => void;
}

/** What is read of an answer. Anything can come from a network, so nothing of it is taken as given. */
interface Answer {
  readonly error?: unknown;
  readonly retry_after?: unknown;
  readonly days?: unknown;
  readonly calls?: { readonly left?: unknown } | null;
}

/** Whether any school is listed on any of the answer's days. */
function lists(days: readonly unknown[]): boolean {
  return days.some((day) => {
    const totals = (day as { totals?: unknown } | null)?.totals;
    return Object.values(totals ?? {}).some((n) => typeof n === 'number' && n > 0);
  });
}

/** An answer in words, a sentence or two. `now` in Unix ms. */
export function inWords(status: number, answer: Answer | null, now: number): string[] {
  const wait = typeof answer?.retry_after === 'number' ? answer.retry_after : null;
  if (status === 200) {
    // Not our answer: something between here and the API gave it.
    if (!Array.isArray(answer?.days)) return [words.noAnswer];
    const left = answer.calls?.left;
    return [
      words.works,
      typeof left === 'number' ? format.left(left) : words.notCounted,
      ...(lists(answer.days) ? [] : [words.nothing]),
    ];
  }
  switch (answer?.error) {
    case 'wrong_key':
    case 'no_key':
      return [words.wrong];
    case 'too_fast':
      return [words.tooFast, format.again(wait)];
    case 'month_used_up': {
      // An hour on, for a clock that is a little slow: the month begins at midnight sharp.
      const next = wait === null ? null : new Date(now + (wait + 3600) * 1000);
      return [words.monthUsed, ...(next === null ? [] : [format.startsOver(next.toISOString())])];
    }
    case 'all_used_today':
      return [words.dayUsed, format.again(wait)];
    default:
      return [words.down, format.again(wait)];
  }
}

export function showTry({ box, address }: TryParts): Try {
  const part = (selector: string): HTMLElement => {
    const element = box.querySelector<HTMLElement>(selector);
    if (element === null) throw new Error(`no ${selector} to try a key with`);
    return element;
  };
  const form = part('form');
  const typed = part('#try-typed');
  const field = part('#try-key') as HTMLInputElement;
  const fresh = part('#try-fresh');
  const cost = part('#try-cost');
  const result = part('#tried');
  const sent = part('#try-sent') as HTMLDetailsElement;
  const sentText = part('#try-sent code');

  /** The key shown above, which goes before the field. */
  let made: string | null = null;
  /** The call that is on its way: no second one starts beside it. */
  let asking: AbortController | null = null;

  function show(said: readonly (string | Node)[], good = false, body: unknown = null): void {
    result.classList.toggle('warn', !good);
    result.replaceChildren(...said);
    sent.hidden = body === null;
    sent.open = false;
    sentText.textContent = body === null ? '' : JSON.stringify(body, null, 2);
  }

  function stop(): void {
    asking?.abort();
    asking = null;
    form.removeAttribute('aria-busy');
  }

  async function ask(key: string): Promise<void> {
    const mine = new AbortController();
    asking = mine;
    form.setAttribute('aria-busy', 'true');
    const late = setTimeout(() => {
      mine.abort();
    }, PATIENCE);
    show([words.asking], true);
    let status = 0;
    let body: Answer | null = null;
    try {
      const response = await fetch(address, {
        headers: { Authorization: `Bearer ${key}` },
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: mine.signal,
      });
      status = response.status;
      const read: unknown = await response.json().catch(() => null);
      body = typeof read === 'object' ? read : null;
    } catch {
      // Nothing of the error is shown or kept: it is of the request, and that has the key in it.
    }
    clearTimeout(late);
    // The page was left, or another key took this one's place.
    if (asking !== mine) return;
    stop();
    if (status === 0) show([navigator.onLine ? words.noAnswer : words.offline]);
    else if (body?.error === 'key_stopped') show(stoppedLine(), false, body);
    else show([inWords(status, body, Date.now()).join(' ')], Array.isArray(body?.days), body);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (asking !== null) return;
    const key = made ?? field.value.replace(BLANKS, '');
    if (KEY.test(key)) {
      void ask(key);
      return;
    }
    show([key === '' ? words.empty : words.notWhole]);
    field.focus();
  });

  // Also for a page the browser keeps to go back to.
  addEventListener('pagehide', () => {
    stop();
    field.value = '';
    show([]);
  });

  box.hidden = false;
  return {
    use(key, counted) {
      cost.hidden = key !== null && !counted;
      if (key === made) return;
      made = key;
      stop();
      show([]);
      field.value = '';
      typed.hidden = key !== null;
      fresh.hidden = key === null;
    },
  };
}
