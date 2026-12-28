/**
 * The admin's part of /developers/, for the admin alone: what their own keys can do beside
 * everybody's, and "Everyone's use" (api/src/open/admin.ts): how much of today is left for everyone,
 * who has keys and what they used, and a way to stop a key. A chunk of its own, loaded only once the
 * server said that this is the admin.
 */

import { developersUseCopy as words, developersUseFormat as format } from '../copy-developers-use';
import { developersKeysFormat } from '../copy-developers-keys';
import type { Call } from './call';
import { bar, button, make } from './dom';
import type { OwnKey } from './keys';

/** The questions only the admin's own keys may ask (api/src/open/index.ts), with ids of made-up places. */
export const CHANCES = ['chance?school=269999000001', 'chance?district=2699990'] as const;

interface Part {
  readonly used: number;
  readonly limit: number;
}
interface AccountOf {
  readonly user_id: string;
  readonly username: string | null;
  readonly join_number: number | null;
  readonly keys: readonly OwnKey[];
}
/** The admin's own account has no limit, and nothing of it is counted. */
type Month =
  | { readonly limit: number; readonly used: number; readonly last_month: number }
  | { readonly limit: null; readonly used: null; readonly last_month: null };
type Account = AccountOf & Month;
export interface Use {
  readonly today: { readonly asks: Part; readonly finds: Part; readonly changes: Part };
  readonly accounts: number;
  readonly max_accounts: number;
  readonly days: readonly { readonly day: string; readonly asks: number }[];
  readonly list: readonly Account[];
  readonly page: number;
  readonly page_size: number;
}

export async function showUse(box: HTMLElement, call: Call): Promise<void> {
  const said = make('p', 'said warn');
  said.setAttribute('role', 'status');
  const heading = make('h2', '', words.heading);
  const own = [
    make('h2', '', words.own),
    make(
      'ul',
      'rows',
      make(
        'li',
        '',
        words.chance,
        ...CHANCES.map((ask) => make('small', '', make('code', '', ask))),
      ),
      make('li', '', words.pace, make('small', '', words.paceMore)),
      make('li', '', words.lost, make('small', '', words.lostMore)),
    ),
  ];

  const measure = (name: string, { used, limit }: Part): HTMLElement =>
    make(
      'li',
      '',
      make('div', 'measure', make('span', '', name), make('span', '', format.of(used, limit))),
      bar(used, limit),
    );

  function keyRow(account: Account, key: OwnKey): HTMLElement {
    const about = format.key(key.name, key.hint, key.used);
    // The admin's own keys are deleted above, not stopped.
    if (account.limit === null) return make('div', 'key', make('div', 'about small', about));
    let stopped = key.stopped;
    const state = make('span', 'warn', stopped ? words.stopped : '');
    const act = button(stopped ? words.start : words.stop, 'quiet', () => {
      act.disabled = true;
      said.textContent = '';
      const path = `/open/v1/admin/keys/${account.user_id}/${String(key.slot)}`;
      call('POST', `${path}/${stopped ? 'start' : 'stop'}`)
        .then(() => {
          stopped = !stopped;
          state.textContent = stopped ? words.stopped : '';
          act.textContent = stopped ? words.start : words.stop;
        })
        .catch(() => {
          said.textContent = words.notDone;
        })
        .finally(() => {
          act.disabled = false;
        });
    });
    return make('div', 'key', make('div', 'about small', about, ' ', state), act);
  }

  const accountRow = (account: Account): HTMLElement =>
    make(
      'li',
      '',
      make('strong', '', format.who(account.username, account.join_number)),
      make(
        'small',
        '',
        account.limit === null
          ? words.noLimit
          : format.month(account.used, account.limit, account.last_month),
      ),
      ...account.keys.map((key) => keyRow(account, key)),
    );

  async function load(page: number, list: HTMLElement): Promise<void> {
    let use: Use;
    try {
      use = (await call('GET', `/open/v1/admin/use?page=${String(page)}`)) as Use;
    } catch {
      if (page > 1) {
        said.textContent = words.notDone;
        return;
      }
      box.replaceChildren(
        ...own,
        heading,
        make('p', 'lead', words.failed),
        button(words.again, 'button', () => {
          void load(page, list);
        }),
      );
      return;
    }
    list.append(...use.list.map(accountRow));
    const more =
      use.accounts > page * use.page_size
        ? button(words.more, 'button', () => {
            more?.remove();
            void load(page + 1, list);
          })
        : null;
    if (page > 1) {
      list.after(...(more === null ? [] : [more]));
      return;
    }
    const days = make('details', '', make('summary', '', make('span', '', words.days)));
    days.append(
      ...use.days.map(({ day, asks }) =>
        make(
          'div',
          'measure small',
          make('span', '', developersKeysFormat.day(day)),
          make('span', '', developersKeysFormat.calls(asks)),
        ),
      ),
    );
    box.replaceChildren(
      ...own,
      heading,
      make(
        'ul',
        'rows',
        measure(words.asks, use.today.asks),
        measure(words.finds, use.today.finds),
        measure(words.changes, use.today.changes),
        measure(words.accounts, { used: use.accounts, limit: use.max_accounts }),
        ...(use.days.length === 0 ? [] : [make('li', 'days', days)]),
      ),
      said,
      ...(use.list.length === 0 ? [make('p', 'lead said', words.none)] : [list]),
      ...(more === null ? [] : [more]),
    );
  }

  box.hidden = false;
  await load(1, make('ul', 'rows people'));
}
