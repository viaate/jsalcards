/**
 * The words of the admin's part of /developers/ (src/developers/use.ts), which the admin alone sees:
 * what their own keys can do beside everybody's, and "Everyone’s use": who has keys for the
 * Snowlight API and how much they use. It loads with that part, never with the
 * page's own script. The same rules hold here as in src/copy.ts, and `npm run lint:copy` reads this
 * file as the site's copy (scripts/check-copy.mjs COPY_MODULES).
 */

import { developersKeysCopy, developersKeysFormat } from './copy-developers-keys.ts';

const { number, calls } = developersKeysFormat;

export const developersUseCopy = Object.freeze({
  own: 'Your own keys',
  /** Over the two questions (use.ts CHANCES). */
  chance: 'They can also ask for the chance of no school.',
  /** api/src/open/plans.ts OWNER. The day is Cloudflare's 100,000 requests (docs/open-api.md, The day's limits). */
  pace: '600 calls a minute is the most.',
  paceMore:
    'A program that never waits can use up the whole site’s day in a few hours. Then nobody can log in until the next day.',
  lost: 'If someone else got hold of your key, replace it.',
  lostMore: 'A new password doesn’t stop it.',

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
  /** "420 of 1,000". */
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
