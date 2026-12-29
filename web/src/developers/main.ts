/**
 * The script of /developers/ (developers.html, vite.developers.config.ts): Try it and Copy for the
 * first call, the keys of whoever is logged in on the map in this browser, and for the admin everyone's use.
 * The page reads whole without it. No code of the map's own is in it, and the map loads none of it.
 */

import { checkApiRoot } from '../account/root';
import { developersKeysCopy } from '../copy-developers-keys';
import type { Call } from './call';
import { copyText } from './dom';
import { showKeys } from './keys';
import { showTry } from './try';

const find = (selector: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`no ${selector} on the page`);
  return element;
};

const copyCall = find('#copy-call') as HTMLButtonElement;
const firstCall = find('.call code');
copyCall.hidden = false;
copyCall.addEventListener('click', () => {
  void copyText(firstCall.textContent, copyCall, developersKeysCopy.copied).then((worked) => {
    // Where the clipboard is shut, the call is marked, ready to be copied by hand.
    if (!worked) getSelection()?.selectAllChildren(firstCall);
  });
});

/** The blue box in the first call: a key just made stands in it as long as it is shown. */
const keyPlace = find('.call mark');
const noKey = keyPlace.textContent;

const trying = showTry({
  box: find('#try'),
  // As it is printed: what is tried is the call that is copied. It stands in quotes.
  address: find('.call .address').textContent.replaceAll('"', ''),
});

const use = find('#use');

/** The admin's part, once the server says that this session is the admin's. */
async function showAdmin(call: Call): Promise<void> {
  const answer = (await call('GET', '/v1/me')) as { user?: { role?: unknown } };
  if (answer.user?.role !== 'admin') return;
  await (await import('./use')).showUse(use, call);
}

let asked: Call | null = null;
showKeys({
  box: find('#keys'),
  said: find('#said'),
  root: checkApiRoot(import.meta.env.VITE_API_ROOT, false),
  terms: `${import.meta.env.BASE_URL}?terms`,
  showing: (key, counted) => {
    keyPlace.textContent = key ?? noKey;
    trying.use(key, counted);
  },
  loggedIn: (call) => {
    if (call === asked) return;
    asked = call;
    use.hidden = true;
    use.replaceChildren();
    if (call === null) return;
    // Without it the page is whole; only the admin misses something, and sees it on the next look.
    showAdmin(call).catch(() => undefined);
  },
});
