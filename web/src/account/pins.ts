/**
 * The local "My school" pin and the account's saved schools, kept in step.
 * On logging in, the pin this device holds joins the saved schools when it is
 * missing (while there is room for it); on a device with no pin, the first
 * saved school the directory still has becomes the pin. Pinning a school while logged in saves it too.
 * A page that opens already logged in does this only for what is not yet settled (SYNCED_KEY), so
 * a school the person removed stays removed, and an unpinned device stays unpinned.
 */

import type { PinStore } from '../state/pin-store';
import type { SchoolId } from '../types/generated';
import { MAX_SCHOOLS, TOKEN_KEY, type AccountStore, type SavedSchool, type User } from './session';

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

/** The saved schools with `school` added first, or null when it is there already or there is no room. */
export function withSchool(
  schools: readonly SavedSchool[],
  school: SavedSchool,
): SavedSchool[] | null {
  if (schools.some((s) => s.id === school.id)) return null;
  if (schools.length >= MAX_SCHOOLS) return null;
  return [school, ...schools];
}

export function withoutSchool(schools: readonly SavedSchool[], id: string): SavedSchool[] {
  return schools.filter((s) => s.id !== id);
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

  /** Notes that the pin is among the saved schools, so that only the person's own Remove or unpin counts from here. */
  const settled = (id: SchoolId): void => {
    const user = account.state.user;
    if (pins.school === id && user?.schools.some((s) => s.id === id) === true)
      settlePin(user.id, id);
  };

  const save = async (id: SchoolId): Promise<void> => {
    const user = account.state.user;
    if (user === null) return;
    if (user.schools.some((s) => s.id === id)) {
      settled(id);
      return;
    }
    const name = await nameOf(id);
    const current = account.state.user;
    if (stopped || typeof name !== 'string' || current?.id !== user.id) return;
    const next = withSchool(current.schools, { id, name });
    if (next === null) return;
    await account.setSchools(next).catch(() => undefined);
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
      pins.pin(id);
      return;
    }
  };

  const stopAccount = account.subscribe((state) => {
    const id = state.user?.id ?? null;
    if (id === userId) return;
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
    } else if (pinned !== known) void save(pinned);
  });

  let first = true;
  const stopPins = pins.subscribe((id) => {
    // The subscription's first call is the pin as it stands, handled above.
    if (first) {
      first = false;
      return;
    }
    if (id !== null) void save(id);
    else if (account.state.user !== null) settlePin(account.state.user.id, null);
  });

  return () => {
    stopped = true;
    stopAccount();
    stopPins();
  };
}
