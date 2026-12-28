/**
 * The words the script of /developers/ shows of an account's keys for the Snowlight API
 * (src/developers/keys.ts); the page's own are in copy-developers.ts. The same rules hold here as in
 * src/copy.ts, and `npm run lint:copy` reads this file as the site's copy (scripts/check-copy.mjs
 * COPY_MODULES).
 */

/** Recursively freezes an object graph so no string can be changed at runtime. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

export const developersKeysCopy = /* @__PURE__ */ deepFreeze({
  loading: 'Getting your keys',
  failed: 'Your keys didn’t load.',
  again: 'Try again',

  /** The admin's own account, in place of the month's calls. */
  noLimit: 'No limit',
  notCounted: 'Your calls aren’t counted.',

  name: 'Name this key',
  example: 'My website',
  make: 'Make a key',
  agree: 'By making a key, you agree to the rules on this page and to our terms.',
  terms: 'Read the terms',
  /** api/src/open/plans.ts MAX_KEYS. */
  most: 'Two keys is the most.',

  fresh: 'Copy your key now. We can’t show it again.',
  copy: 'Copy',
  copied: 'Copied',
  notCopied: 'Not copied. Select it and copy it yourself.',
  saved: 'I saved it',

  rename: 'Rename',
  save: 'Save',
  cancel: 'Cancel',
  replace: 'Replace',
  replaceAsk: 'Replace this key? The old one stops working right away.',
  delete: 'Delete',
  deleteAsk: 'Delete this key? Anything that uses it stops working right away.',

  stopped: 'We stopped this key. Write to hello@snowlightmap.com if you don’t know why.',
  full: 'All places are taken right now. Try again next month.',
  tooMany: 'Too many changes today. Try again tomorrow.',
  badName: 'Use a name of 1 to 40 characters, without < or >.',
  notDone: 'That didn’t work. Try again.',
});

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].concat([
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]);

/** The day of an instant or a date, as UTC counts it: "Feb 1". */
function day(iso: string): string {
  return `${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ''} ${String(Number(iso.slice(8, 10)))}`;
}

const number = (n: number): string => n.toLocaleString('en-US');
const calls = (n: number): string => (n === 1 ? '1 call' : `${number(n)} calls`);

export const developersKeysFormat = /* @__PURE__ */ deepFreeze({
  day,
  number,
  calls,
  /** The account's month: "14 of 100 calls used this month". */
  month: (used: number, limit: number): string =>
    `${number(used)} of ${number(limit)} calls used this month`,
  startsOver: (iso: string): string => `They start over on ${day(iso)}.`,
  /** What tells a key from the other, and what it used if that is counted: "Ends in k4x2 · 14 calls this month". */
  about: (hint: string, used: number | null): string =>
    `Ends in ${hint}${used === null ? '' : ` · ${calls(used)} this month`}`,
});
