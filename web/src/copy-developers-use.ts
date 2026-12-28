/**
 * The words of "Everyone’s use" on /developers/ (src/developers/use.ts), which the admin alone sees:
 * who has keys for the Snowlight API and how much they use. It loads with that part, never with the
 * page's own script. The same rules hold here as in src/copy.ts, and `npm run lint:copy` reads this
 * file as the site's copy (scripts/check-copy.mjs COPY_MODULES).
 */

import { developersKeysCopy, developersKeysFormat } from './copy-developers-keys.ts';

const { number, calls } = developersKeysFormat;

export const developersUseCopy = Object.freeze({
  heading: 'Everyone’s use',
  asks: 'Calls today',
  finds: 'Searches today',
  changes: 'Key changes today',
  accounts: 'Accounts with a key',
  days: 'Day by day',
  none: 'No one has a key yet.',
  /** The admin's own account, in place of its month. */
  noLimit: developersKeysCopy.noLimit,
  failed: 'This didn’t load.',
  again: 'Try again',
  more: 'Show more',
  stop: 'Stop',
  start: 'Start again',
  stopped: 'Stopped',
  notDone: 'That didn’t work. Try again.',
});

export const developersUseFormat = Object.freeze({
  /** "420 of 1,500". */
  of: (used: number, limit: number): string => `${number(used)} of ${number(limit)}`,
  /** An account: its username, or the number it joined as. */
  who: (username: string | null, joined: number | null): string =>
    username ?? (joined === null ? 'No name' : `#${String(joined).padStart(4, '0')}`),
  /** "64 of 100 calls this month, 80 last month". */
  month: (used: number, limit: number, last: number): string =>
    `${number(used)} of ${number(limit)} calls this month, ${number(last)} last month`,
  /** A key: its name, its last four characters and what it used, if that is counted. */
  key: (name: string, hint: string, used: number | null): string =>
    `${name}, ends in ${hint}${used === null ? '' : `, ${calls(used)}`}`,
});
