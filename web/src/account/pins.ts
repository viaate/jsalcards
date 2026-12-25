/**
 * The local "My school" pin and the account's saved schools, kept in step.
 * On logging in, the pin this device holds joins the saved schools when it is
 * missing (while there is room for it); on a device with no pin, the first
 * saved school the directory still has becomes the pin. Pinning a school while logged in saves it too.
 * A page that opens already logged in does this only for what is not yet settled (SYNCED_KEY), so
 * a school the person removed stays removed, and an unpinned device stays unpinned.
 * Each tab saves only the pins made in it, to its own account: two tabs can hold two people's.
 */

import type { PinStore } from '../state/pin-store';
import type { SchoolId } from '../types/generated';
import { TOKEN_KEY, withSchool, type AccountStore, type User } from './session';

/**
 * What this browser last settled between its pin and the account: the account's id, a space, and
 * the pin that joined the saved schools (nothing after an unpin). It goes at log out.
 */
const SYNCED_KEY = 'snowlight:pin-synced';

/** The pin settled for this account ('' for an unpin), or null when nothing is settled yet. */
function settledPin(userId: string): string | null {
  try {
    const [user, pin = ''] = (localStorage.getItem(SYNCED_KEY) ?? '').split(' ');
    return user === userId ? pin : null;
  } catch {
    return null;
  }
}

/** Whether what is settled is another account's, signed in in another tab. */
function settledElsewhere(userId: string): boolean {
  try {
    const kept = localStorage.getItem(SYNCED_KEY);
    return kept !== null && !kept.startsWith(`${userId} `);
  } catch {
    return false;
  }
}

function settlePin(userId: string, pin: SchoolId | null): void {
  try {
    localStorage.setItem(SYNCED_KEY, `${userId} ${pin ?? ''}`);
  } catch {
    // Private windows and blocked storage: the next visit settles the pin again.
  }
}

/** Forgets what is settled, unless another tab holds a newer sign-in, which still needs it. */
function forgetSettled(): void {
  try {
    if (localStorage.getItem(TOKEN_KEY) === null) localStorage.removeItem(SYNCED_KEY);
  } catch {
    // Nothing was kept.
  }
}

export interface PinSyncOptions {
  readonly account: AccountStore;
  readonly pins: PinStore;
  /** A school's name as the map shows it; null when it has none, undefined when none came in time. */
  readonly nameOf: (id: SchoolId) => Promise<string | null | undefined>;
}

/** Keeps the pin and the saved schools in step. Returns the function that stops it. */
export function syncPins({ account, pins, nameOf }: PinSyncOptions): () => void {
  let userId: string | null = null;
  let stopped = false;
  /** The school being pinned from the list just read, not by the person. */
  let listedPin: SchoolId | null = null;

  /** Notes that the pin is among the saved schools, so that only the person's own Remove or unpin counts from here. */
  const settled = (id: SchoolId): void => {
    const user = account.state.user;
    if (pins.school === id && user?.schools.some((s) => s.id === id) === true)
      settlePin(user.id, id);
  };

  /**
   * Saves the pin. `listed`: whether the list the page holds may answer for the account, as it
   * may when it was just read. Later it can be old, with a school another device has removed
   * since, so a press on the pin always asks the account.
   */
  const save = async (id: SchoolId, listed: boolean): Promise<void> => {
    const user = account.state.user;
    if (user === null) return;
    const has = (schools: User['schools']): boolean => schools.some((s) => s.id === id);
    if (listed && has(user.schools)) {
      settled(id);
      return;
    }
    const name = await nameOf(id);
    const current = account.state.user;
    if (stopped || typeof name !== 'string' || current?.id !== user.id) return;
    // Only a list just read can say there is no room; else the account does.
    if (listed && !has(current.schools) && withSchool(current.schools, { id, name }) === null)
      return;
    try {
      await account.addSchool({ id, name });
    } catch {
      return; // Not settled: the next visit saves it.
    }
    settled(id);
  };

  /**
   * Pins the first saved school that still has a name: one the directory lost would open nothing.
   * It stays saved. While a name is slow to come nothing is pinned, and the next visit tries again.
   */
  const pinSaved = async (user: User): Promise<void> => {
    for (const { id } of user.schools) {
      const name = await nameOf(id);
      const current = account.state.user;
      if (stopped || name === undefined || current?.id !== user.id || pins.school !== null) return;
      if (name === null || !current.schools.some((s) => s.id === id)) continue;
      listedPin = id;
      pins.pin(id);
      listedPin = null;
      return;
    }
  };

  const stopAccount = account.subscribe((state) => {
    const id = state.user?.id ?? null;
    if (id === userId) {
      // A change to the saved schools can bring a pin whose own save never heard its answer. Not
      // over what another person settled in their own tab: a school they remove stays removed.
      if (id !== null && pins.school !== null && !settledElsewhere(id)) settled(pins.school);
      return;
    }
    userId = id;
    if (state.user === null) {
      forgetSettled();
      return;
    }
    // Just logged in (or the page opened logged in).
    const pinned = pins.school;
    const known = settledPin(state.user.id);
    if (pinned === null) {
      if (known === null) void pinSaved(state.user);
    } else if (pinned !== known) void save(pinned, true);
  });

  let first = true;
  const stopPins = pins.subscribe((id, elsewhere) => {
    // The subscription's first call is the pin as it stands, handled above.
    if (first) {
      first = false;
      return;
    }
    // The tab it was made in saves it, and says so (onSettled).
    if (elsewhere) return;
    if (id !== null) void save(id, id === listedPin);
    else if (account.state.user !== null) settlePin(account.state.user.id, null);
  });

  /** Another tab of this account has saved its pin: the list here is read again to show it. */
  const onSettled = (event: StorageEvent): void => {
    const user = account.state.user;
    if (event.key !== SYNCED_KEY || user === null) return;
    const pin = settledPin(user.id) ?? '';
    if (pin !== '' && !user.schools.some((s) => s.id === pin)) void account.refresh();
  };
  window.addEventListener('storage', onSettled);

  return () => {
    stopped = true;
    window.removeEventListener('storage', onSettled);
    stopAccount();
    stopPins();
  };
}
