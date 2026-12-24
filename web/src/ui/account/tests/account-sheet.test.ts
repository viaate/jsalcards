// The account sheet (AccountSheet.svelte): what a refused form tells the person.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../../account/api';
import type { AccountState, AccountStore, SheetView } from '../../../account/session';
import AccountSheet from '../AccountSheet.svelte';

let component: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (component !== undefined) void unmount(component);
  component = undefined;
  document.body.innerHTML = '';
});

/** The sheet's line after its form is sent and the API answers that there were too many tries. */
async function refusedLine(view: SheetView): Promise<string> {
  const refuse = () => Promise.reject(new ApiError('too_many', 429));
  const state: AccountState = { available: true, ready: true, user: null };
  const store = {
    state,
    subscribe(listener: (state: AccountState) => void) {
      listener(state);
      return () => undefined;
    },
    checkUsername: refuse,
    signup: refuse,
    login: refuse,
  } as unknown as AccountStore;
  const none = () => undefined;
  component = mount(AccountSheet, {
    target: document.body,
    props: { store, view, pinnedId: null, onview: none, onclose: none, onschool: none },
  });
  flushSync();
  document
    .querySelector('form')
    ?.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
  return vi.waitFor(() => {
    const line = document.querySelector('.error[role="alert"]')?.textContent;
    if (line === undefined) throw new Error('no line yet');
    return line;
  });
}

describe('after too many tries', () => {
  it('gives no time on sign up, whose wait is an hour or a day', async () => {
    const line = await refusedLine('signup');
    expect(line).toContain('Too many tries');
    expect(line).not.toMatch(/\d/);
  });

  it('says 15 minutes on log in, which is its wait', async () => {
    expect(await refusedLine('login')).toContain('15 minutes');
  });
});
