/**
 * What the script of /developers/ says once "Try it" was pressed (src/developers/try.ts); the
 * button's own words are the page's (copy-developers.ts). The same rules hold here as in
 * src/copy.ts, and `npm run lint:copy` reads this file as the site's copy (scripts/check-copy.mjs
 * COPY_MODULES).
 */

import { developersKeysFormat } from './copy-developers-keys.ts';

const { day, calls } = developersKeysFormat;

const MINUTE = 60;
const HOUR = 60 * MINUTE;

export const developersTryCopy = Object.freeze({
  asking: 'Asking. This can take a few seconds.',

  empty: 'Paste your key first.',
  /** Not the form every key has, so nobody was asked. */
  notWhole: 'That isn’t a whole key. Copy all of it: it starts with snow_ and has 37 characters.',

  works: 'Your key works.',
  /** The admin's own account. */
  notCounted: 'Your calls aren’t counted.',
  /** Most days outside winter, and every break. Never "open". */
  nothing:
    'Nothing is listed for this state right now, so the answer is short. That doesn’t mean schools are open.',

  wrong:
    'This key doesn’t work. It was deleted, replaced or copied wrong. Copy it again, or make a new one.',
  tooFast: 'Your key works, but you asked too often this minute.',
  monthUsed: 'Your key works, but this month’s calls are used up.',
  dayUsed: 'Your key works, but everyone together used up today’s calls. This one wasn’t counted.',

  down: 'We can’t answer right now, so we can’t say if your key works. This call wasn’t counted.',
  offline: 'You’re offline. Connect to the internet, then try again.',
  /** No answer: the browser doesn't say whose fault it was. */
  noAnswer:
    'No answer came. Check your internet, then try again. If it’s fine, wait a few minutes.',
});

/** Seconds as one asks for them: "in 1 minute", never less than it takes. */
function wait(seconds: number): string {
  const [n, unit] =
    seconds < 2 * MINUTE
      ? [Math.max(1, Math.ceil(seconds)), 'second']
      : seconds < 2 * HOUR
        ? [Math.ceil(seconds / MINUTE), 'minute']
        : [Math.ceil(seconds / HOUR), 'hour'];
  return `${String(n)} ${unit}${n === 1 ? '' : 's'}`;
}

export const developersTryFormat = Object.freeze({
  left: (n: number): string => `You have ${calls(n)} left this month.`,
  /** After a no that says how long it holds, and after one that doesn't. */
  again: (seconds: number | null): string =>
    seconds === null ? 'Try again in a few minutes.' : `Try again in ${wait(seconds)}.`,
  startsOver: (iso: string): string => `You get new ones on ${day(iso)}.`,
});
