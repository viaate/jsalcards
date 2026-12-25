import { beforeEach, describe, expect, it } from 'vitest';

import type { PinListener, PinStore } from '../../state/pin-store';
import type { SchoolId } from '../../types/generated';
import { syncPins } from '../pins';
import {
  TOKEN_KEY,
  withSchool,
  type AccountState,
  type AccountStore,
  type SavedSchool,
  type User,
} from '../session';

function fakePins(initial: SchoolId | null): PinStore & { elsewhere(id: SchoolId | null): void } {
  let school = initial;
  const listeners = new Set<PinListener>();
  return {
    get school() {
      return school;
    },
    saved: true,
    /** Another tab pinned this school, or cleared the pin. */
    elsewhere(id: SchoolId | null) {
      school = id;
      for (const l of listeners) l(id, true);
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(school, false);
      return () => listeners.delete(listener);
    },
    pin(id) {
      school = id;
      for (const l of listeners) l(id, false);
    },
    unpin() {
      school = null;
      for (const l of listeners) l(null, false);
    },
    destroy() {
      listeners.clear();
    },
  };
}

function fakeAccount(): AccountStore & {
  login(schools: SavedSchool[], id?: string): void;
  leave(): void;
  failing: boolean;
  saved: SavedSchool[];
  refreshed: number;
  /** The list as the page reads or changes it. */
  list(schools: SavedSchool[]): void;
} {
  let state: AccountState = { available: true, ready: true, user: null };
  const listeners = new Set<(s: AccountState) => void>();
  const set = (user: User | null): void => {
    state = { ...state, user };
    for (const l of listeners) l(state);
  };
  const saved: SavedSchool[] = [];
  const store = {
    get state() {
      return state;
    },
    saved,
    subscribe(listener: (s: AccountState) => void) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    /** While true, a save is refused, as with no connection. */
    failing: false,
    leave() {
      set(null);
    },
    list(schools: SavedSchool[]) {
      if (state.user !== null) set({ ...state.user, schools });
    },
    refreshed: 0,
    refresh() {
      store.refreshed += 1;
      return Promise.resolve();
    },
    login(schools: SavedSchool[], id = 'u') {
      set({
        id,
        name: 'N',
        email: 'n@e.co',
        role: 'user',
        schools,
        created_at: '',
        username: 'n_e',
        join_number: 2,
        username_required: false,
        renamed: false,
        needs_rekey: false,
      });
    },
    addSchool(school: SavedSchool) {
      if (store.failing) return Promise.reject(new Error('network'));
      saved.push(school);
      const had = state.user?.schools.some((s) => s.id === school.id) === true;
      if (state.user !== null && !had)
        set({ ...state.user, schools: [school, ...state.user.schools] });
      return Promise.resolve();
    },
  };
  return store as unknown as AccountStore & {
    login(s: SavedSchool[], id?: string): void;
    leave(): void;
    failing: boolean;
    saved: SavedSchool[];
    refreshed: number;
    list(schools: SavedSchool[]): void;
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const nameOf = (id: SchoolId) => Promise.resolve(`School ${id}`);

beforeEach(() => {
  localStorage.clear();
});

describe('pin sync', () => {
  it('adds this device’s pin to the account on login', async () => {
    const account = fakeAccount();
    const pins = fakePins('390437801234');
    syncPins({ account, pins, nameOf });
    account.login([{ id: 'A1234567', name: 'Other' }]);
    await settle();
    expect(account.saved.map((s) => s.id)).toEqual(['390437801234']);
    expect(account.state.user?.schools.map((s) => s.id)).toEqual(['390437801234', 'A1234567']);
  });

  it('pins the first saved school on a device with no pin', async () => {
    const account = fakeAccount();
    const pins = fakePins(null);
    syncPins({ account, pins, nameOf });
    account.login([{ id: 'A1234567', name: 'Other' }]);
    await settle();
    expect(pins.school).toBe('A1234567');
    expect(account.saved).toEqual([]);
  });

  it('never pins a saved school the directory no longer has, and keeps it saved', async () => {
    const gone = { id: '290000099999', name: 'Made Up School' };
    const known = (id: SchoolId) => Promise.resolve(id === gone.id ? null : `School ${id}`);
    const account = fakeAccount();
    const pins = fakePins(null);
    syncPins({ account, pins, nameOf: known });
    account.login([gone, { id: 'A1234567', name: 'Other' }]);
    await settle();
    expect(pins.school).toBe('A1234567');
    expect(account.saved).toEqual([]);

    const alone = fakeAccount();
    const none = fakePins(null);
    syncPins({ account: alone, pins: none, nameOf: known });
    alone.login([gone]);
    await settle();
    expect(none.school).toBeNull();
    expect(alone.saved).toEqual([]);
  });

  it('leaves the pin alone when a saved school’s name does not come in time', async () => {
    const account = fakeAccount();
    const pins = fakePins(null);
    const slow = (id: SchoolId) => Promise.resolve(id === 'A1234567' ? undefined : 'Next');
    syncPins({ account, pins, nameOf: slow });
    account.login([
      { id: 'A1234567', name: 'Other' },
      { id: '390437801234', name: 'Next' },
    ]);
    await settle();
    expect(pins.school).toBeNull();
  });

  it('never replaces a school the person pinned while the saved one was looked up', async () => {
    const account = fakeAccount();
    const pins = fakePins(null);
    syncPins({ account, pins, nameOf });
    account.login([{ id: 'A1234567', name: 'Other' }]);
    pins.pin('390437801234');
    await settle();
    expect(pins.school).toBe('390437801234');
  });

  it('saves a school pinned while logged in', async () => {
    const account = fakeAccount();
    const pins = fakePins(null);
    syncPins({ account, pins, nameOf });
    account.login([]);
    pins.pin('390437801234');
    await settle();
    expect(account.saved).toEqual([{ id: '390437801234', name: 'School 390437801234' }]);
  });

  it('keeps at most five and never drops one to make room', () => {
    const five = Array.from({ length: 5 }, (_, i) => ({
      id: String(i).repeat(12),
      name: `S${String(i)}`,
    }));
    expect(withSchool(five, { id: '999999999999', name: 'New' })).toBeNull();
    expect(withSchool(five.slice(0, 2), { id: '000000000000', name: 'S0' })).toBeNull();
  });
});

describe('the next visit, already logged in', () => {
  const pine = { id: '390437801234', name: 'Pine' };
  const oak = { id: 'A1234567', name: 'Oak' };

  /** One page load: the account opens with these saved schools and this device's pin. */
  const visit = async (schools: SavedSchool[], pin: SchoolId | null, failing = false) => {
    const account = fakeAccount();
    account.failing = failing;
    account.login(schools);
    const pins = fakePins(pin);
    const stop = syncPins({ account, pins, nameOf });
    await settle();
    return { account, pins, stop };
  };

  it('never saves the pinned school again after the person removed it', async () => {
    (await visit([], pine.id)).stop();
    const later = await visit([], pine.id);
    expect(later.account.saved).toEqual([]);
    expect(later.pins.school).toBe(pine.id);
  });

  it('knows a pinned school that was already saved, and leaves it removed too', async () => {
    (await visit([pine], pine.id)).stop();
    expect((await visit([], pine.id)).account.saved).toEqual([]);
  });

  it('saves the pinned school when its first save failed', async () => {
    (await visit([], pine.id, true)).stop();
    expect((await visit([], pine.id)).account.saved).toHaveLength(1);
  });

  it('saves a school pinned in a page whose list still has it, as another device removed it', async () => {
    const page = await visit([pine], pine.id);
    page.pins.unpin();
    page.pins.pin(pine.id);
    await settle();
    expect(page.account.saved.map((s) => s.id)).toEqual([pine.id]);
    page.stop();
    // Saved for certain: a Remove since stays.
    expect((await visit([], pine.id)).account.saved).toEqual([]);
  });

  it('never takes a school from such a list as saved when its save failed', async () => {
    const page = await visit([pine], pine.id);
    page.pins.unpin();
    page.account.failing = true;
    page.pins.pin(pine.id);
    await settle();
    page.stop();
    expect((await visit([], pine.id)).account.saved).toHaveLength(1);
  });

  it('saves a school pinned since', async () => {
    (await visit([oak], oak.id)).stop();
    expect((await visit([oak], pine.id)).account.saved).toHaveLength(1);
  });

  it('never pins a school again after the person unpinned it', async () => {
    const first = await visit([pine], pine.id);
    first.pins.unpin();
    first.stop();
    expect((await visit([pine], null)).pins.school).toBeNull();
  });

  it('starts over after a log out: the pin joins, and no pin takes a saved school', async () => {
    const first = await visit([pine], pine.id);
    first.account.leave();
    first.account.login([]);
    await settle();
    expect(first.account.saved).toHaveLength(1);
    first.pins.unpin();
    first.account.leave();
    first.account.login([oak]);
    await settle();
    expect(first.pins.school).toBe(oak.id);
  });

  it('keeps what it knows when an old tab ends beside a newer sign-in', async () => {
    const old = await visit([pine], pine.id);
    localStorage.setItem(TOKEN_KEY, 'b'.repeat(43));
    old.account.leave();
    old.stop();
    expect((await visit([], pine.id)).account.saved).toEqual([]);
  });

  it('joins the pin to another account that logs in', async () => {
    (await visit([], pine.id)).stop();
    const account = fakeAccount();
    account.login([], 'someone-else');
    syncPins({ account, pins: fakePins(pine.id), nameOf });
    await settle();
    expect(account.saved).toHaveLength(1);
  });

  it('never saves a removed school again, though the save of its pin never heard its answer', async () => {
    const first = await visit([oak], null);
    first.account.failing = true;
    first.pins.pin(pine.id);
    await settle();
    // Another change brings the list, with the school the lost save had put there; then it goes.
    first.account.list([pine, oak]);
    first.account.list([oak]);
    first.stop();
    expect((await visit([oak], pine.id)).account.saved).toEqual([]);
  });

  it('asks the account to save a new pin even where the list on the page is full', async () => {
    const full = ['1', '2', '3', '4', '5'].map((n) => ({
      id: `36000770999${n}`,
      name: n,
    }));
    const { pins, account } = await visit(full, oak.id);
    pins.pin(pine.id);
    await settle();
    expect(account.saved.map((s) => s.id)).toEqual([pine.id]);
  });

  describe('beside another tab', () => {
    const says = (value: string): void => {
      localStorage.setItem('snowlight:pin-synced', value);
      window.dispatchEvent(new StorageEvent('storage', { key: 'snowlight:pin-synced' }));
    };

    it('leaves a pin to the tab it was made in, which can be another person’s', async () => {
      const { pins, account } = await visit([], null);
      pins.elsewhere(pine.id);
      await settle();
      expect(account.saved).toEqual([]);
    });

    it('keeps what another person settled when they unpin in their own tab', async () => {
      const { pins } = await visit([oak], oak.id);
      says('someone-else ');
      pins.elsewhere(null);
      expect(localStorage.getItem('snowlight:pin-synced')).toBe('someone-else ');
    });

    it('keeps what another person settled when this one’s saved schools change', async () => {
      const { account } = await visit([pine, oak], pine.id);
      says(`someone-else ${pine.id}`);
      account.list([pine]);
      expect(localStorage.getItem('snowlight:pin-synced')).toBe(`someone-else ${pine.id}`);
    });

    it('reads the list again once another tab of this account has saved its pin', async () => {
      const { account, stop } = await visit([oak], null);
      says(`someone-else ${pine.id}`);
      says(`u ${oak.id}`);
      says('u ');
      expect(account.refreshed).toBe(0);
      says(`u ${pine.id}`);
      expect(account.refreshed).toBe(1);
      stop();
      says(`u ${pine.id}`);
      expect(account.refreshed).toBe(1);
    });
  });
});
