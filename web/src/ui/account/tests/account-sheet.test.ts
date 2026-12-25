// The account sheet (AccountSheet.svelte): what a refused form tells the person.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../../account/api';
import type { AccountState, AccountStore, SheetView, User } from '../../../account/session';
import AccountSheet from '../AccountSheet.svelte';

let component: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (component !== undefined) void unmount(component);
  component = undefined;
  document.body.innerHTML = '';
});

const USER: User = {
  id: 'a',
  name: 'Sam',
  email: 'sam@example.com',
  role: 'user',
  schools: [],
  created_at: '2026-01-01T00:00:00Z',
  username: 'snow_sam',
  join_number: 12,
  username_required: false,
  renamed: false,
  needs_rekey: false,
};

/** The sheet's line after its form is sent and the API answers that there were too many tries. */
async function refusedLine(
  view: SheetView,
  user: User | null = null,
  code = 'too_many',
): Promise<string> {
  const refuse = () => Promise.reject(new ApiError(code, 429));
  const state: AccountState = { available: true, ready: true, user };
  const store = {
    state,
    subscribe(listener: (state: AccountState) => void) {
      listener(state);
      return () => undefined;
    },
    checkUsername: refuse,
    signup: refuse,
    login: refuse,
    update: refuse,
    api: { call: refuse },
    token: () => null,
  } as unknown as AccountStore;
  const none = () => undefined;
  component = mount(AccountSheet, {
    target: document.body,
    props: { store, view, pinnedId: null, onview: none, onclose: none, onschool: none },
  });
  flushSync();
  // The settings hold the name's form first; the email's is the one with an email field.
  (document.querySelector('input[type="email"]') ?? document.querySelector('input'))
    ?.closest('form')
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
  it('says tomorrow on an email change past its limit for the day', async () => {
    const line = await refusedLine('settings', USER, 'too_many_emails');
    expect(line).toContain('tomorrow');
    expect(line).not.toMatch(/\d/);
  });
});
