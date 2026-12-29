/**
 * "Your keys" on /developers/: the keys of whoever is logged in on the map in this browser, with
 * what they used this month, and the four things one can do with a key. The page has no log in of
 * its own: signed out, what the page was served with stays.
 *
 * A key is shown once, right after it was made, and is kept nowhere: not in the page's address, not
 * in the browser's storage. After that only its name and last four characters are known here.
 */

import {
  developersKeysCopy as words,
  developersKeysFormat as format,
} from '../copy-developers-keys';
import { CallError, callWith, sessionToken, type Call } from './call';
import { bar, button, copyText, make } from './dom';

/** api/src/open/plans.ts MAX_KEYS and TERMS: which terms the button's line speaks of. */
export const MOST_KEYS = 2;
export const TERMS = 1;

export interface OwnKey {
  readonly slot: number;
  readonly name: string;
  readonly hint: string;
  readonly made_at: string;
  /** Null for the admin's own: nothing it asks is counted. */
  readonly used: number | null;
  readonly stopped: boolean;
}
export interface OwnKeys {
  /** All null for the admin's own account, which has no limit. */
  readonly calls:
    | { readonly limit: number; readonly used: number; readonly starts_over: string }
    | { readonly limit: null; readonly used: null; readonly starts_over: null };
  readonly keys: readonly OwnKey[];
}
/** Where to write to us, as words.stopped says it (copy-legal.ts). */
const CONTACT = 'hello@snowlightmap.com';

interface NewKey extends Omit<OwnKey, 'used' | 'stopped'> {
  readonly key: string;
}

export interface KeysParts {
  /** What is shown in it first is what someone who is not logged in sees. */
  readonly box: HTMLElement;
  /** One line for what went wrong, read out when it changes. */
  readonly said: HTMLElement;
  readonly root: string | null;
  /** The terms' address. */
  readonly terms: string;
  /**
   * Called with a key while it is shown to be copied, and with null when it no longer is; and with
   * whether the account's calls are counted.
   */
  readonly showing: (key: string | null, counted: boolean) => void;
  /** Called with a session that worked, and with null when it is over. */
  readonly loggedIn: (call: Call | null) => void;
}

type Asking = 'rename' | 'replace' | 'delete';

/** What is shown of an account's keys, to tell whether it changed. */
const shape = ({ calls, keys }: OwnKeys): string =>
  JSON.stringify([
    calls.used,
    calls.limit,
    keys.map(({ slot, name, hint, used, stopped }) => [slot, name, hint, used, stopped]),
  ]);

/** That we stopped a key, with the address to write to as a link. */
export function stoppedLine(): (string | Node)[] {
  const [before = '', after = ''] = words.stopped.split(CONTACT);
  const link = make('a', '', CONTACT);
  link.href = `mailto:${CONTACT}`;
  return [before, link, after];
}

/** Shows the keys and follows who is logged in, until the function it returns is called. */
export function showKeys({ box, said, root, terms, showing, loggedIn }: KeysParts): () => void {
  const signedOut = [...box.childNodes];
  /** The session shown, or the one that was refused; null while nobody is logged in. */
  let token: string | null = null;
  let call: Call = callWith(null, '');
  let own: OwnKeys | null = null;
  let fresh: NewKey | null = null;
  let open: { readonly slot: number; readonly what: Asking } | null = null;
  /** A change is on its way: no second one starts beside it. */
  let busy = false;

  const say = (text: string): void => {
    said.textContent = text;
  };

  // Not each button turned off: that would take the focus from the one just pressed.
  for (const kind of ['click', 'submit']) {
    box.addEventListener(
      kind,
      (event) => {
        if (!busy) return;
        event.preventDefault();
        event.stopPropagation();
      },
      true,
    );
  }
  const setBusy = (now: boolean): void => {
    busy = now;
    box.setAttribute('aria-busy', String(now));
  };

  /** Shows `now` and puts the focus on what `at` finds in it, when the focus was inside. */
  function put(now: readonly Node[], at?: string): void {
    const inside = box.contains(document.activeElement);
    box.replaceChildren(...now);
    if (at !== undefined && inside) box.querySelector<HTMLElement>(at)?.focus();
  }

  /** What the server's no means in words; signed out when the session is over. */
  function refused(error: unknown): void {
    const { status, code } = error instanceof CallError ? error : new CallError(0, '');
    if (status === 401) {
      leave();
      return;
    }
    // Someone changed the keys elsewhere, or we stopped one: show what is there now.
    if (['two_keys', 'key_stopped', 'not_found'].includes(code)) {
      open = null;
      void load();
      return;
    }
    if (code === 'bad_name') say(words.badName);
    else if (code === 'full') say(words.full);
    else if (code === 'slow_down') say(words.tooMany);
    else {
      say(words.notDone);
      // An answer that got lost on its way: the change may have been made all the same.
      void refresh();
    }
  }

  /** One change: everything waits for it, then `done` takes its answer in. */
  async function change(ask: Promise<unknown>, done: (answer: unknown) => void): Promise<void> {
    setBusy(true);
    say('');
    const session = token;
    let failed: unknown;
    let answer: unknown;
    try {
      answer = await ask;
    } catch (error) {
      failed = error;
    }
    // Someone else logged in meanwhile, or nobody is any more.
    if (session !== token) return;
    setBusy(false);
    if (failed === undefined) done(answer);
    else refused(failed);
  }

  /** The account's keys with one of them put in, taken out or changed. */
  function keep(keys: readonly OwnKey[]): void {
    if (own !== null) own = { ...own, keys: [...keys].sort((a, b) => a.slot - b.slot) };
    open = null;
  }

  function takeNew(answer: unknown): void {
    const { key, ...made } = answer as NewKey;
    const before = own?.keys ?? [];
    const none = own?.calls.limit === null ? null : 0;
    const used = before.find(({ slot }) => slot === made.slot)?.used ?? none;
    keep([...before.filter(({ slot }) => slot !== made.slot), { ...made, used, stopped: false }]);
    fresh = { key, ...made };
    render('.fresh .button');
  }

  function freshKey({ key, slot }: NewKey): HTMLElement {
    const text = make('code', '', key);
    const copy = button(words.copy, 'button', () => {
      void copyText(key, copy, words.copied).then((worked) => {
        say(worked ? '' : words.notCopied);
        if (!worked) getSelection()?.selectAllChildren(text);
      });
    });
    copy.setAttribute('aria-live', 'polite');
    const saved = button(words.saved, 'quiet', () => {
      fresh = null;
      say('');
      render(`[data-slot="${String(slot)}"] button`);
    });
    return make('div', 'fresh', make('p', '', words.fresh), text, make('div', 'acts', copy, saved));
  }

  /** The name's field with its buttons; `done` gets a name the server takes. */
  function nameForm(
    label: string,
    value: string,
    act: string,
    done: (name: string) => void,
    ...more: Node[]
  ): HTMLFormElement {
    const field = make('input', '');
    field.id = value === '' ? 'new-key' : 'key-name';
    field.value = value;
    field.placeholder = words.example;
    field.maxLength = 40;
    field.autocomplete = 'off';
    const title = make('label', '', label);
    title.htmlFor = field.id;
    const send = make('button', 'button', act);
    send.type = 'submit';
    const form = make('form', '', title, make('div', 'field', field, send, ...more));
    form.noValidate = true;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = field.value.trim();
      if (name === '' || /[<>]/u.test(name)) {
        say(words.badName);
        field.focus();
      } else done(name);
    });
    return form;
  }

  function close(slot: number, what: Asking): void {
    open = null;
    say('');
    render(`[data-slot="${String(slot)}"] [data-act="${what}"]`);
  }

  /** The part of a key's row that asks before it does something. */
  function asking(key: OwnKey, what: Asking): HTMLElement {
    const path = `/open/v1/keys/${String(key.slot)}`;
    const others = (own?.keys ?? []).filter(({ slot }) => slot !== key.slot);
    const cancel = button(words.cancel, 'quiet', () => {
      close(key.slot, what);
    });
    if (what === 'rename') {
      const form = nameForm(
        words.name,
        key.name,
        words.save,
        (name) => {
          void change(call('PUT', path, { name }), () => {
            keep([...others, { ...key, name }]);
            render(`[data-slot="${String(key.slot)}"] button`);
          });
        },
        cancel,
      );
      return make('div', 'ask', form);
    }
    const replace = what === 'replace';
    const yes = button(replace ? words.replace : words.delete, 'quiet danger', () => {
      if (replace) {
        void change(call('POST', `${path}/replace`), takeNew);
        return;
      }
      void change(call('DELETE', path), () => {
        if (fresh?.slot === key.slot) fresh = null;
        keep(others);
        render('button, input');
      });
    });
    return make(
      'div',
      'ask',
      make('p', '', replace ? words.replaceAsk : words.deleteAsk),
      make('div', 'acts', yes, cancel),
    );
  }

  function row(key: OwnKey): HTMLElement {
    const act = (what: Asking, text: string): HTMLButtonElement => {
      const element = button(text, 'quiet', () => {
        open = { slot: key.slot, what };
        say('');
        render('.ask .quiet:last-child');
        if (what === 'rename') box.querySelector('input')?.focus();
      });
      element.dataset.act = what;
      element.setAttribute('aria-describedby', `key-${String(key.slot)}`);
      return element;
    };
    const name = make('p', 'name', key.name);
    name.id = `key-${String(key.slot)}`;
    const what = open?.slot === key.slot ? open.what : null;
    const element = make(
      'li',
      'key',
      make(
        'div',
        'about',
        name,
        make('p', 'small', format.about(key.hint, key.used)),
        key.stopped ? make('p', 'warn', ...stoppedLine()) : null,
      ),
      key.stopped || what !== null
        ? null
        : make(
            'div',
            'acts',
            act('rename', words.rename),
            act('replace', words.replace),
            act('delete', words.delete),
          ),
      what === null ? null : asking(key, what),
    );
    element.dataset.slot = String(key.slot);
    return element;
  }

  function newKey(): HTMLElement {
    const link = make('a', '', words.terms);
    link.href = terms;
    link.target = '_blank';
    link.rel = 'noopener';
    const form = nameForm(words.name, '', words.make, (name) => {
      void change(call('POST', '/open/v1/keys', { name, terms: TERMS }), takeNew);
    });
    form.append(make('p', 'small', words.agree, ' ', link));
    return form;
  }

  function render(at?: string): void {
    if (own === null) return;
    showing(fresh?.key ?? null, own.calls.limit !== null);
    const { calls, keys } = own;
    // One thing at a time: no new key beside one that waits to be copied, or beside a question.
    const more =
      fresh !== null || open !== null || keys.some(({ stopped }) => stopped)
        ? []
        : keys.length >= MOST_KEYS
          ? [make('p', 'small said', words.most)]
          : [newKey()];
    const month =
      calls.limit === null
        ? make('div', 'month', make('p', '', words.noLimit), make('p', 'small', words.notCounted))
        : make(
            'div',
            'month',
            make('p', '', format.month(calls.used, calls.limit)),
            bar(calls.used, calls.limit),
            make('p', 'small', format.startsOver(calls.starts_over)),
          );
    put(
      [
        ...(keys.length > 0 || calls.used !== 0 ? [month] : []),
        ...(fresh === null ? [] : [freshKey(fresh)]),
        ...(keys.length > 0 ? [make('ul', 'keys-made', ...keys.map(row))] : []),
        ...more,
      ],
      at,
    );
  }

  /** Nobody is logged in, or not any more. */
  function leave(): void {
    own = null;
    fresh = null;
    open = null;
    setBusy(false);
    say('');
    put(signedOut);
    showing(null, true);
    loggedIn(null);
  }

  async function load(): Promise<void> {
    const session = token;
    if (session === null) return;
    try {
      const answer = (await call('GET', '/open/v1/keys')) as OwnKeys;
      if (session !== token) return;
      own = answer;
      render();
      loggedIn(call);
    } catch (error) {
      if (session !== token) return;
      if (error instanceof CallError && error.status === 401) {
        leave();
        return;
      }
      own = null;
      showing(null, true);
      put([
        make('p', 'lead', words.failed),
        button(words.again, 'button', () => {
          begin();
        }),
      ]);
    }
  }

  /** Shows the keys as they are by now, if that is news. What can't be read stays as it is. */
  async function refresh(): Promise<void> {
    const session = token;
    const before = own;
    const now = (await call('GET', '/open/v1/keys').catch(() => null)) as OwnKeys | null;
    // Something was done here meanwhile, and that is newer.
    if (now === null || before === null || own !== before || session !== token || busy) return;
    if (shape(now) === shape(before)) return;
    own = now;
    open = null;
    render();
  }

  function begin(): void {
    put([make('p', 'lead', words.loading)]);
    void load();
  }

  /** Looks who is logged in now; does nothing while that is the same as before. */
  function look(): void {
    const now = sessionToken();
    if (now === token) return;
    token = now;
    leave();
    if (now === null) return;
    call = callWith(root, now);
    begin();
  }

  const watching = new AbortController();
  const { signal } = watching;
  addEventListener('storage', look, { signal });
  addEventListener('pageshow', look, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState !== 'visible') return;
      look();
      // Back from trying the key out: the calls it made count here too. Never while something is
      // being typed, asked or copied.
      const idle = own !== null && fresh === null && open === null && !busy;
      if (idle && (box.querySelector('input')?.value ?? '') === '') void refresh();
    },
    { signal },
  );
  look();
  return () => {
    watching.abort();
  };
}
