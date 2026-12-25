import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, createApi, type Api } from '../api';
import { loginSalt } from '../key';
import {
  SCHOOLS_LIMIT_MS,
  TOKEN_KEY,
  createAccountStore,
  type AccountStore,
  type User,
} from '../session';
import { adminCall } from '../../admin/call';
import { createTripsClient } from '../../modes/flights/trips';

const TOKEN = 'a'.repeat(43);
const NEW_TOKEN = 'b'.repeat(43);

const user = (over: Partial<User> = {}): User => ({
  id: 'u1',
  name: 'Sam Rivera',
  email: 'sam@example.com',
  role: 'user',
  schools: [],
  created_at: '2026-10-20T00:00:00.000Z',
  username: 'sam_r',
  join_number: 2,
  username_required: false,
  renamed: false,
  needs_rekey: false,
  ...over,
});

interface Call {
  method: string;
  path: string;
  body: unknown;
  token: string | null | undefined;
}

function fakeApi(answer: (call: Call) => unknown): Api & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    root: 'https://api.test',
    calls,
    call<T>(method: string, path: string, body?: unknown, token?: string | null): Promise<T> {
      const call = { method, path, body, token };
      calls.push(call);
      // The Worker's salt for a login: here, its name.
      if (path === '/v1/login/salt')
        return Promise.resolve({ salt: `srv:${(body as { login: string }).login}` } as T);
      try {
        return Promise.resolve(answer(call) as T);
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
    },
  };
}

const derive = (salt: string, password: string): Promise<string> =>
  Promise.resolve(`key(${salt}|${password})`);
let salts = 0;
const salt = (): string => `s${String(++salts)}`;
const opts = () => ({ derive, salt });

beforeEach(() => {
  localStorage.clear();
  salts = 0;
});

describe('the account store', () => {
  it('stays hidden when the API does not answer', async () => {
    const api = fakeApi(() => {
      throw new ApiError('network', 0);
    });
    const store = createAccountStore(api, opts());
    await store.start();
    expect(store.state).toEqual({ available: false, ready: true, user: null });
  });

  it('shows signed out when the API answers and there is no session', async () => {
    const api = fakeApi(() => ({ ok: true }));
    const store = createAccountStore(api, opts());
    await store.start();
    expect(store.state.available).toBe(true);
    expect(store.state.user).toBeNull();
    expect(api.calls.map((c) => c.path)).toEqual(['/v1/health']);
  });

  it('restores a stored session, and drops one the API no longer knows', async () => {
    localStorage.setItem(TOKEN_KEY, TOKEN);
    const known = createAccountStore(
      fakeApi((c) => (c.path === '/v1/me' ? { user: user() } : { ok: true })),
      opts(),
    );
    await known.start();
    expect(known.state.user?.name).toBe('Sam Rivera');

    const gone = createAccountStore(
      fakeApi((c) => {
        if (c.path === '/v1/me') throw new ApiError('signed_out', 401);
        return { ok: true };
      }),
      opts(),
    );
    await gone.start();
    expect(gone.state.user).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('signs up with two derived keys, the email one with its v1 salt, never the password', async () => {
    const api = fakeApi((c) => (c.path === '/v1/signup' ? { token: TOKEN, user: user() } : {}));
    const store = createAccountStore(api, opts());
    await store.signup(' Sam Rivera ', 'Sam@Example.com', 'Sam_R', 'snow day on tuesday', true);
    const call = api.calls.find((c) => c.path === '/v1/signup');
    const v1 = await loginSalt('sam@example.com');
    expect(call?.body).toEqual({
      name: 'Sam Rivera',
      email: 'sam@example.com',
      username: 'sam_r',
      key: `key(${v1}|snow day on tuesday)`,
      email_salt: v1,
      name_key: 'key(s1|snow day on tuesday)',
      name_salt: 's1',
      over13: true,
    });
    // No salt is asked for: the email's is made here.
    expect(api.calls.map((c) => c.path)).toEqual(['/v1/signup']);
    expect(JSON.stringify(api.calls)).not.toContain('"snow day on tuesday"');
    expect(localStorage.getItem(TOKEN_KEY)).toBe(TOKEN);
    expect(store.state.user?.email).toBe('sam@example.com');
  });

  it('refuses weak passwords and no age confirmation before calling', async () => {
    const api = fakeApi(() => ({}));
    const store = createAccountStore(api, opts());
    await expect(store.signup('A', 'a@b.co', 'abc', 'short', true)).rejects.toMatchObject({
      code: 'password_short',
    });
    await expect(store.signup('A', 'a@b.co', 'abc', 'password123', true)).rejects.toMatchObject({
      code: 'password_common',
    });
    await expect(
      store.signup('A', 'a@b.co', 'abc', 'snow day on tuesday', false),
    ).rejects.toMatchObject({ code: 'over13_required' });
    expect(api.calls).toEqual([]);
  });

  it('logs in by username or the admin name with the salt the Worker hands back, and by email with its v1 salt', async () => {
    const api = fakeApi((c) => (c.path === '/v1/login' ? { token: TOKEN, user: user() } : {}));
    const store = createAccountStore(api, opts());
    await store.login(' Olivia ', 'pw');
    expect(api.calls[0]).toMatchObject({ path: '/v1/login/salt', body: { login: 'olivia' } });
    expect(api.calls[1]?.body).toEqual({ login: 'olivia', key: 'key(srv:olivia|pw)' });
    await store.login('Sam_R', 'pw');
    expect(api.calls[3]?.body).toEqual({ login: 'sam_r', key: 'key(srv:sam_r|pw)' });
    await store.login('Sam@Example.com', 'pw');
    expect(api.calls[4]?.body).toEqual({
      login: 'sam@example.com',
      key: `key(${await loginSalt('sam@example.com')}|pw)`,
    });
    await store.logout();
    expect(store.state.user).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(api.calls[5]).toMatchObject({ path: '/v1/logout', token: TOKEN });
  });

  it('gives a v1 account fresh keys right after it logs in', async () => {
    const api = fakeApi((c) => {
      if (c.path === '/v1/login')
        return { token: TOKEN, user: user({ needs_rekey: true, username: null }) };
      if (c.path === '/v1/me')
        return { token: NEW_TOKEN, user: user({ username: null, username_required: true }) };
      return {};
    });
    const store = createAccountStore(api, opts());
    await store.login('sam@example.com', 'pw');
    const v1 = await loginSalt('sam@example.com');
    expect(api.calls[1]).toMatchObject({
      method: 'PATCH',
      path: '/v1/me',
      body: {
        current_key: `key(${v1}|pw)`,
        new_key: `key(${v1}|pw)`,
        email_salt: v1,
        name_key: 'key(s1|pw)',
        name_salt: 's1',
      },
    });
    expect(store.state.user?.needs_rekey).toBe(false);
    expect(localStorage.getItem(TOKEN_KEY)).toBe(NEW_TOKEN);
  });

  it('checks and picks a username, asking a v1 account for its password first', async () => {
    const api = fakeApi((c) => {
      if (c.path === '/v1/login') return { token: TOKEN, user: user() };
      if (c.path.startsWith('/v1/usernames/check')) return { ok: true, username: 'new_name' };
      if (c.path === '/v1/me/username') return { user: user({ username: 'new_name' }) };
      return {};
    });
    const store = createAccountStore(api, opts());
    expect(await store.checkUsername('New Name')).toEqual({ ok: true, username: 'new_name' });
    expect(api.calls[0]?.path).toBe('/v1/usernames/check?name=new%20name');
    await store.login('sam@example.com', 'pw');
    await store.pickUsername('New_Name');
    expect(api.calls.at(-1)).toMatchObject({ method: 'PUT', body: { username: 'new_name' } });
    expect(store.state.user?.username).toBe('new_name');
  });

  it('changes email with the current key and fresh keys, and takes the new token', async () => {
    const api = fakeApi((c) => {
      if (c.path === '/v1/login') return { token: TOKEN, user: user() };
      if (c.path === '/v1/me')
        return { token: NEW_TOKEN, user: user({ email: 'new@example.com' }) };
      return {};
    });
    const store = createAccountStore(api, opts());
    await store.login('sam@example.com', 'pw');
    await store.update({ email: 'New@Example.com', currentPassword: 'pw' });
    const [old, fresh] = [await loginSalt('sam@example.com'), await loginSalt('new@example.com')];
    expect(api.calls.at(-1)?.body).toEqual({
      email: 'new@example.com',
      current_key: `key(${old}|pw)`,
      new_key: `key(${fresh}|pw)`,
      email_salt: fresh,
      name_key: 'key(s1|pw)',
      name_salt: 's1',
    });
    expect(localStorage.getItem(TOKEN_KEY)).toBe(NEW_TOKEN);
  });

  it('signs out when a call comes back signed out', async () => {
    const api = fakeApi((c) => {
      if (c.path === '/v1/login') return { token: TOKEN, user: user() };
      throw new ApiError('signed_out', 401);
    });
    const store = createAccountStore(api, opts());
    await store.login('sam@example.com', 'pw');
    await expect(store.removeSchool('170000000001')).rejects.toBeInstanceOf(ApiError);
    expect(store.state.user).toBeNull();
  });
});

describe('when the read of the account fails as the page opens', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.setItem(TOKEN_KEY, TOKEN);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** An API that is up, and whose first `failures` reads of the account fail. */
  const failing = (failures: number) => {
    let reads = 0;
    return fakeApi((c) => {
      if (c.path === '/v1/me' && ++reads <= failures) throw new ApiError('server', 503);
      return c.path === '/v1/me' ? { user: user() } : { ok: true };
    });
  };

  it('asks again and shows the person signed in, never signed out meanwhile', async () => {
    const store = createAccountStore(failing(1), opts());
    const shown: boolean[] = [];
    store.subscribe((state) => shown.push(state.available && state.user === null));
    const started = store.start();
    await vi.advanceTimersByTimeAsync(1_000);
    await started;
    expect(store.state).toMatchObject({ available: true, ready: true, user: { id: 'u1' } });
    expect(shown).not.toContain(true);
  });

  it('hides the account controls when it keeps failing, and keeps the session', async () => {
    const api = failing(99);
    const store = createAccountStore(api, opts());
    const started = store.start();
    await vi.advanceTimersByTimeAsync(60_000);
    await started;
    expect(store.state).toEqual({ available: false, ready: true, user: null });
    expect(localStorage.getItem(TOKEN_KEY)).toBe(TOKEN);
    expect(api.calls.filter((c) => c.path === '/v1/me')).toHaveLength(4);
  });
});

describe('two tabs in one browser', () => {
  /** A tab whose session has ended, after another tab stored a newer one. */
  const staleTab = async () => {
    localStorage.setItem(TOKEN_KEY, TOKEN);
    let live = TOKEN;
    const api = fakeApi((c) => {
      if (c.path === '/v1/health') return { ok: true };
      if (c.token !== live) throw new ApiError('signed_out', 401);
      return { user: user() };
    });
    const store = createAccountStore(api, opts());
    await store.start();
    expect(store.state.user?.name).toBe('Sam Rivera');
    live = NEW_TOKEN;
    localStorage.setItem(TOKEN_KEY, NEW_TOKEN);
    return store;
  };

  it('signs out only the tab whose session was refused, never the newer one', async () => {
    const store = await staleTab();
    await expect(store.removeSchool('170000000001')).rejects.toMatchObject({ status: 401 });
    expect(store.state.user).toBeNull();
    expect(store.token()).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBe(NEW_TOKEN);
  });

  it('does the same for a refused trips or admin call', async () => {
    const trips = await staleTab();
    await expect(createTripsClient(trips).list()).rejects.toMatchObject({ status: 401 });
    expect(trips.state.user).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBe(NEW_TOKEN);

    const admin = await staleTab();
    await expect(adminCall(admin)('GET', '/v1/admin/summary')).rejects.toMatchObject({
      status: 401,
    });
    expect(admin.state.user).toBeNull();
    expect(localStorage.getItem(TOKEN_KEY)).toBe(NEW_TOKEN);
  });

  it('forgets every session on this browser when a person logs out', async () => {
    const store = await staleTab();
    await store.logout();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });
});

describe('an answer that comes after the person logged out', () => {
  /** Sam signed in, with a save of schools whose answer waits. */
  const waiting = async () => {
    let answer: (value: unknown) => void = () => undefined;
    let refuse: (error: Error) => void = () => undefined;
    const held = new Promise((resolve, reject) => {
      answer = resolve;
      refuse = reject;
    });
    const api = fakeApi((c) => {
      if (c.path === '/v1/me/schools' || c.path === '/v1/me/trips') return held;
      if (c.path !== '/v1/login') return {};
      return (c.body as { login: string }).login === 'pat_l'
        ? { token: NEW_TOKEN, user: user({ id: 'u2', name: 'Pat Lee', username: 'pat_l' }) }
        : { token: TOKEN, user: user() };
    });
    const store = createAccountStore(api, opts());
    await store.login('sam_r', 'pw');
    const save = store.addSchool({ id: '170000000001', name: 'Lincoln High' });
    await vi.waitFor(() => {
      expect(api.calls.at(-1)?.path).toBe('/v1/me/schools');
    });
    return { store, save, answer, refuse };
  };

  it('never brings the account back', async () => {
    const { store, save, answer } = await waiting();
    const heard = vi.fn();
    store.onSchoolAdded(heard);
    await store.logout();
    answer({ user: user({ schools: [{ id: '170000000001', name: 'Lincoln High' }] }) });
    await expect(save).rejects.toMatchObject({ code: 'signed_out' });
    expect(store.state.user).toBeNull();
    expect(heard).not.toHaveBeenCalled();
  });

  it('never takes the place of the next person signed in', async () => {
    const { store, save, answer } = await waiting();
    await store.logout();
    await store.login('pat_l', 'pw');
    answer({ user: user() });
    await expect(save).rejects.toMatchObject({ code: 'signed_out' });
    expect(store.state.user?.name).toBe('Pat Lee');
  });

  it('never signs the next person out when it is a refusal', async () => {
    const { store, save, refuse } = await waiting();
    const trips = createTripsClient(store).list();
    await store.logout();
    await store.login('pat_l', 'pw');
    refuse(new ApiError('signed_out', 401));
    await expect(save).rejects.toMatchObject({ status: 401 });
    await expect(trips).rejects.toMatchObject({ status: 401 });
    expect(store.state.user?.name).toBe('Pat Lee');
    expect(store.token()).toBe(NEW_TOKEN);
  });
});

describe('a slow log in or sign up, with another person signed in meanwhile', () => {
  const late = { token: TOKEN, user: user({ id: 'u1' }) };
  const next = { token: NEW_TOKEN, user: user({ id: 'u2', name: 'Alex Kim' }) };
  /** The first new session's answer waits for `answer`; the second one's comes at once. */
  const slowFirst = () => {
    let answer: () => void = () => undefined;
    let asked = 0;
    const api = fakeApi((c) => {
      if (c.path !== '/v1/login' && c.path !== '/v1/signup') return { ok: true };
      asked += 1;
      if (asked > 1) return next;
      return new Promise((resolve) => {
        answer = () => {
          resolve(late);
        };
      });
    });
    const store = createAccountStore(api, opts());
    return {
      api,
      store,
      answer: () => {
        answer();
      },
    };
  };
  const ways = {
    'log in': (store: AccountStore) => store.login('sam_r', 'snow day on tuesday'),
    'sign up': (store: AccountStore) =>
      store.signup('Sam', 'sam@example.com', 'sam_r', 'snow day on tuesday', true),
  };

  for (const [way, start] of Object.entries(ways))
    it(`never takes the page over from them (${way}), and ends the session it opened`, async () => {
      const { api, store, answer } = slowFirst();
      const first = start(store);
      const refused = expect(first).rejects.toMatchObject({ code: 'signed_out' });
      await vi.waitFor(() => {
        expect(api.calls.some((c) => /login$|signup$/.test(c.path))).toBe(true);
      });
      await store.login('alex_k', 'snow day on friday');
      answer();
      await refused;
      expect(store.state.user?.id).toBe('u2');
      expect(localStorage.getItem(TOKEN_KEY)).toBe(NEW_TOKEN);
      expect(api.calls.at(-1)).toMatchObject({ path: '/v1/logout', token: TOKEN });
    });

  it('gives the page to the person who pressed last, also when the earlier one is answered first', async () => {
    const answers: (() => void)[] = [];
    const api = fakeApi(
      (c) =>
        new Promise((resolve) => {
          if (c.path !== '/v1/login') resolve({ ok: true });
          else {
            const mine = answers.length === 0 ? late : next;
            answers.push(() => {
              resolve(mine);
            });
          }
        }),
    );
    const store = createAccountStore(api, opts());
    const first = store.login('sam@example.com', 'snow day on tuesday');
    await vi.waitFor(() => {
      expect(answers).toHaveLength(1);
    });
    const second = store.login('alex@example.com', 'snow day on friday');
    await vi.waitFor(() => {
      expect(answers).toHaveLength(2);
    });
    answers[0]?.();
    await first;
    answers[1]?.();
    await second;
    expect(store.state.user?.id).toBe('u2');
    expect(localStorage.getItem(TOKEN_KEY)).toBe(NEW_TOKEN);
  });
});

describe('notifications around the session (account/notify.ts)', () => {
  it('ends this browser’s notifications with the session it is ending, before the API ends it', async () => {
    const order: string[] = [];
    const api = fakeApi((c) => {
      order.push(c.path);
      return c.path === '/v1/login' ? { token: TOKEN, user: user() } : {};
    });
    const store = createAccountStore(api, {
      ...opts(),
      onLogout: (held) => {
        order.push(`notify off with ${held === TOKEN ? 'the session' : 'another'}`);
        return Promise.reject(new Error('offline'));
      },
    });
    await store.login('sam@example.com', 'pw');
    await store.logout();
    expect(order.slice(-2)).toEqual(['notify off with the session', '/v1/logout']);
    expect(store.state.user).toBeNull();
  });

  it('drops this browser’s subscription once the account is deleted', async () => {
    const dropped = vi.fn(() => Promise.resolve());
    const api = fakeApi((c) => (c.path === '/v1/login' ? { token: TOKEN, user: user() } : {}));
    const store = createAccountStore(api, { ...opts(), onDeleted: dropped });
    await store.login('sam@example.com', 'pw');
    await store.deleteAccount('pw');
    expect(dropped).toHaveBeenCalledTimes(1);
  });

  it('tells who listens of each school the account saves, never one it had', async () => {
    const lincoln = { id: '170000000001', name: 'Lincoln High' };
    const pine = { id: '170000000002', name: 'Pine' };
    let saved = [lincoln];
    const api = fakeApi((c) => {
      if (c.path === '/v1/login') return { token: TOKEN, user: user({ schools: saved }) };
      if (c.path === '/v1/me/schools') {
        const change = c.body as { add?: (typeof saved)[number]; remove?: string };
        saved = [
          ...(change.add ? [change.add] : []),
          ...saved.filter((s) => s.id !== change.remove),
        ];
        return { user: user({ schools: saved }) };
      }
      return {};
    });
    const store = createAccountStore(api, opts());
    const heard: string[] = [];
    const stop = store.onSchoolAdded((school) => heard.push(school.name));
    await store.login('sam@example.com', 'pw');
    await store.addSchool(pine);
    await store.removeSchool(lincoln.id);
    stop();
    await store.addSchool(lincoln);
    expect(heard).toEqual(['Pine']);
  });
});

describe('one saved school at a time', () => {
  const pine = { id: '170000000001', name: 'Pine' };
  const oak = { id: '170000000002', name: 'Oak' };
  const elm = { id: '170000000003', name: 'Elm' };

  /** The account's row as a Worker keeps it. `single`: whether it knows single changes. */
  const worker = (single: boolean, schools: (typeof pine)[]) => {
    const row = { schools, writes: 0 };
    const api = fakeApi((c) => {
      if (c.path === '/v1/login') return { token: TOKEN, user: user({ schools: row.schools }) };
      if (c.path === '/v1/me') return { user: user({ schools: row.schools }) };
      const body = c.body as { add?: typeof pine; remove?: string; schools?: (typeof pine)[] };
      if (body.schools !== undefined) row.schools = body.schools;
      else if (!single) throw new ApiError('bad_schools', 400);
      else if (body.add !== undefined) row.schools = [body.add, ...row.schools];
      else row.schools = row.schools.filter((s) => s.id !== body.remove);
      return { user: user({ schools: row.schools }) };
    });
    return { row, api };
  };

  it('sends only the change', async () => {
    const { api } = worker(true, [pine]);
    const store = createAccountStore(api, opts());
    await store.login('sam@example.com', 'pw');
    await store.addSchool(oak);
    await store.removeSchool(pine.id);
    expect(api.calls.slice(-2).map((c) => [c.method, c.path, c.body])).toEqual([
      ['PUT', '/v1/me/schools', { add: oak }],
      ['PUT', '/v1/me/schools', { remove: pine.id }],
    ]);
  });

  for (const single of [true, false]) {
    const which = single ? 'the Worker that knows single changes' : 'an older Worker';

    it(`keeps what another device saved since the page opened, with ${which}`, async () => {
      const { row, api } = worker(single, [pine]);
      const store = createAccountStore(api, opts());
      const heard: string[] = [];
      store.onSchoolAdded((school) => heard.push(school.name));
      await store.login('sam@example.com', 'pw');
      row.schools = [elm, pine];
      await store.addSchool(oak);
      expect(row.schools).toEqual([oak, elm, pine]);
      row.schools = [elm, oak];
      await store.removeSchool(oak.id);
      expect(row.schools).toEqual([elm]);
      expect(store.state.user?.schools).toEqual([elm]);
      expect(heard).toEqual(['Oak']);
    });

    it(`keeps both of two quick saves, with ${which}`, async () => {
      const { row, api } = worker(single, []);
      const store = createAccountStore(api, opts());
      await store.login('sam@example.com', 'pw');
      await Promise.all([store.addSchool(pine), store.addSchool(oak)]);
      expect(row.schools).toEqual([oak, pine]);
      expect(store.state.user?.schools).toEqual([oak, pine]);
    });
  }

  it('never drops a school to make room when an older Worker’s list has filled up', async () => {
    const { row, api } = worker(false, [pine]);
    const store = createAccountStore(api, opts());
    await store.login('sam@example.com', 'pw');
    const five = [1, 2, 3, 4, 5].map((n) => ({ id: `39000000000${String(n)}`, name: 'Full' }));
    row.schools = five;
    await store.addSchool(oak);
    expect(row.schools).toEqual(five);
    expect(store.state.user?.schools).toEqual(five);
  });

  it('goes on after a save that failed, and never saves to the next person signed in', async () => {
    let down = true;
    const { row, api } = worker(true, []);
    const call = api.call.bind(api);
    api.call = (method, path, body, token) =>
      path === '/v1/me/schools' && down
        ? Promise.reject(new ApiError('network', 0))
        : call(method, path, body, token);
    const store = createAccountStore(api, opts());
    await store.login('sam@example.com', 'pw');
    await expect(store.addSchool(pine)).rejects.toMatchObject({ code: 'network' });
    down = false;
    await store.addSchool(oak);
    expect(row.schools).toEqual([oak]);
    const late = store.addSchool(elm);
    void store.logout();
    await expect(late).rejects.toMatchObject({ code: 'signed_out' });
    expect(row.schools).toEqual([oak]);
  });

  it('reads the list again after its own changes, and keeps what it has when that fails', async () => {
    localStorage.setItem(TOKEN_KEY, TOKEN);
    let fail = false;
    let schools = [{ id: '360007700001', name: 'Oak' }];
    const api = fakeApi((c) => {
      if (fail) throw new ApiError('network', 0);
      if (c.method === 'PUT') schools = [(c.body as { add: (typeof schools)[0] }).add, ...schools];
      return { user: user({ schools }) };
    });
    const store = createAccountStore(api, opts());
    await store.start();
    const saving = store.addSchool({ id: '360007700002', name: 'Pine' });
    await store.refresh();
    await saving;
    expect(api.calls.slice(-2).map((c) => c.method)).toEqual(['PUT', 'GET']);
    expect(store.state.user?.schools).toHaveLength(2);
    fail = true;
    await store.refresh();
    expect(store.state.user?.schools).toHaveLength(2);
  });

  it('gives up a change that gets no answer, calls it off and sends the next one', async () => {
    vi.useFakeTimers();
    try {
      let calledOff = 0;
      let puts = 0;
      const answer = (body: unknown): Response =>
        new Response(JSON.stringify(body), { status: 200 });
      const api = createApi('https://api.test', (input, init) => {
        const path = new URL(input as string).pathname;
        if (path === '/v1/login/salt') return Promise.resolve(answer({ salt: 'srv' }));
        if (path === '/v1/login')
          return Promise.resolve(answer({ token: TOKEN, user: user({ schools: [pine] }) }));
        puts += 1;
        if (puts > 1) return Promise.resolve(answer({ user: user({ schools: [] }) }));
        return new Promise((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            calledOff += 1;
            reject(new DOMException('gone', 'AbortError'));
          });
        });
      });
      const store = createAccountStore(api, opts());
      await store.login('sam_r', 'pw');
      const failed = expect(store.addSchool(oak)).rejects.toMatchObject({ code: 'network' });
      const removed = store.removeSchool(pine.id);
      await vi.advanceTimersByTimeAsync(SCHOOLS_LIMIT_MS - 1);
      expect(puts).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      await failed;
      await removed;
      expect(calledOff).toBe(1);
      expect(store.state.user?.schools).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
