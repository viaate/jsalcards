/**
 * The signed-in account: its session token (kept in localStorage where the
 * browser allows it), the user the API last returned, and the calls that
 * change them. Nothing shows until the API answers its health check, so a
 * build whose API is down or not deployed yet shows no account controls.
 */

import { ApiError, type Api } from './api';
import {
  characters,
  deriveWithSalt,
  loginSalt,
  normalizeLogin,
  passwordProblem,
  randomSalt,
} from './key';

export const TOKEN_KEY = 'snowlight:session';
export const MAX_SCHOOLS = 5;
/** Waits before the account is read again after a failed read as the page opens, ms. */
const START_RETRIES_MS = [1_000, 3_000, 8_000] as const;

/**
 * How long a request that changes the saved schools may take, ms: past it the request is called
 * off and fails, so one that never gets an answer does not hold the changes after it.
 */
export const SCHOOLS_LIMIT_MS = 20_000;

export interface SavedSchool {
  readonly id: string;
  readonly name: string;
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

export interface User {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly role: 'user' | 'admin';
  readonly schools: readonly SavedSchool[];
  readonly created_at: string;
  /** Lowercase a-z 0-9 _; null until the account picks one. */
  readonly username: string | null;
  /** #0001-#9999 in sign-up order; null after #9999. */
  readonly join_number: number | null;
  /** No username yet, or the admin changed it: the account picks one before anything else. */
  readonly username_required: boolean;
  /** The admin changed the username. */
  readonly renamed: boolean;
  /** The account's keys predate usernames: fresh ones are derived while the password is at hand. */
  readonly needs_rekey: boolean;
}

/** What the live check says of a username. */
export type UsernameCheck =
  | { readonly ok: true; readonly username: string }
  | { readonly ok: false; readonly problem: string };

export interface AccountState {
  /** The API answers (its health check, and the stored session's read): the account controls show. */
  readonly available: boolean;
  /** Settled: the stored session, if any, has been checked. */
  readonly ready: boolean;
  readonly user: User | null;
}

/** What the account sheet shows. */
export type SheetView = 'signup' | 'login' | 'schools' | 'settings' | 'username';

export type AccountListener = (state: AccountState) => void;

export interface ProfileChange {
  readonly name?: string;
  readonly email?: string;
  readonly currentPassword?: string;
  readonly newPassword?: string;
}

export interface AccountStore {
  readonly state: AccountState;
  readonly api: Api;
  /** The session token, for admin calls. */
  token(): string | null;
  subscribe(listener: AccountListener): () => void;
  /** Checks the API and the stored session, whose read is asked for again when it fails. */
  start(): Promise<void>;
  signup(
    name: string,
    email: string,
    username: string,
    password: string,
    over13: boolean,
  ): Promise<void>;
  /** Logs in by email, username or the admin's name. */
  login(login: string, password: string): Promise<void>;
  /** Whether a username may be taken now (format, lists and availability). */
  checkUsername(username: string): Promise<UsernameCheck>;
  /** Picks a username (a new account's first, or after the admin changed it). */
  pickUsername(username: string, password?: string): Promise<void>;
  logout(): Promise<void>;
  update(change: ProfileChange): Promise<void>;
  deleteAccount(password: string): Promise<void>;
  /** Saves one school beside the others, whatever another device saved since this page opened. */
  addSchool(school: SavedSchool): Promise<void>;
  /** Removes one saved school and leaves the others. */
  removeSchool(id: string): Promise<void>;
  /** Reads the saved schools again: another tab changed them. A failed read changes nothing. */
  refresh(): Promise<void>;
  /** Hears each school the account saves (not ones it had), after it is saved. */
  onSchoolAdded(listener: (school: SavedSchool) => void): () => void;
  /** A call sent with this session came back signed out: it is gone. */
  signedOut(refused: string | null): void;
}

interface Storage_ {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function storage(): Storage_ | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readToken(): string | null {
  try {
    const token = storage()?.getItem(TOKEN_KEY) ?? null;
    return token !== null && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

function writeToken(token: string | null): void {
  try {
    const store = storage();
    if (token === null) store?.removeItem(TOKEN_KEY);
    else store?.setItem(TOKEN_KEY, token);
  } catch {
    // Private windows and blocked storage: the session lasts while the page is open.
  }
}

export interface AccountOptions {
  /** The slow key derivation (key.ts deriveWithSalt), replaceable in tests. */
  readonly derive?: (salt: string, password: string) => Promise<string>;
  /** A fresh random salt (key.ts randomSalt). */
  readonly salt?: () => string;
  /**
   * Runs as the account logs out on this device, with the session it is ending, before the
   * API ends it (this browser's notifications stop: account/notify.ts). Its errors are ignored.
   */
  readonly onLogout?: (token: string) => Promise<void>;
  /** Runs once the account is deleted (this browser drops its notification subscription). */
  readonly onDeleted?: () => Promise<void>;
}

/**
 * The keys a sign-up or a password change sends: the email key, salted with
 * the email's v1 salt (key.ts loginSalt), and the username key with a fresh
 * random salt.
 */
interface FreshKeys {
  readonly key: string;
  readonly email_salt: string;
  readonly name_key: string;
  readonly name_salt: string;
}

export function createAccountStore(api: Api, options: AccountOptions = {}): AccountStore {
  const derive = options.derive ?? deriveWithSalt;
  const newSalt = options.salt ?? randomSalt;
  const listeners = new Set<AccountListener>();
  const added = new Set<(school: SavedSchool) => void>();
  let token = readToken();
  let state: AccountState = { available: false, ready: false, user: null };

  const set = (next: Partial<AccountState>): void => {
    state = { ...state, ...next };
    for (const listener of [...listeners]) listener(state);
  };

  /** The log ins and sign ups pressed so far, and the latest of them that opened a session. */
  let turns = 0;
  let lastIn = 0;

  const signIn = (next: { token: string; user: User }): void => {
    token = next.token;
    writeToken(token);
    set({ user: next.user });
  };

  /**
   * Asks for a new session (`ask`), pressed as the `turn`-th log in or sign up of the page. An
   * answer that comes once a later press has signed the page in is dropped, and its session
   * ended: a slow log in never takes the page over from the next person.
   */
  const opened = async <T extends { token: string }>(
    turn: number,
    ask: () => Promise<T>,
  ): Promise<T> => {
    const result = await ask();
    if (turn > lastIn) {
      lastIn = turn;
      return result;
    }
    void api.call('POST', '/v1/logout', undefined, result.token).catch(() => undefined);
    throw new ApiError('signed_out', 401);
  };

  const clear = (): void => {
    token = null;
    writeToken(null);
    set({ user: null });
  };

  /**
   * The API refused this page's session: the page signs out. A newer session that another tab
   * has stored since stays stored; only a person's own log out forgets that one too. An
   * old session's late refusal changes nothing here.
   */
  const ended = (refused: string | null): void => {
    if (refused !== token) return;
    if (readToken() === refused) writeToken(null);
    token = null;
    set({ user: null });
  };

  /**
   * A call with the session; a 401 signs the page out. An answer that comes once the page has
   * logged out, or has another session, is dropped: it never shows the account it was for.
   */
  const authed = async <T>(
    method: string,
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> => {
    const sent = token;
    let answer: T;
    try {
      answer = await api.call<T>(method, path, body, sent, signal);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) ended(sent);
      throw error;
    }
    if (token !== sent) throw new ApiError('signed_out', 401);
    return answer;
  };

  /**
   * The salt of a login's key: an email's is its v1 salt, made here; a
   * username's is the one the Worker keeps (a made-up steady one for a
   * username it does not know).
   */
  const saltFor = async (login: string): Promise<string> =>
    login.includes('@')
      ? loginSalt(login)
      : (
          await api.call<{ salt: string }>('POST', '/v1/login/salt', {
            login: normalizeLogin(login),
          })
        ).salt;

  const freshKeys = async (password: string, email: string): Promise<FreshKeys> => {
    const emailSalt = await loginSalt(email);
    const nameSalt = newSalt();
    const [key, nameKey] = await Promise.all([
      derive(emailSalt, password),
      derive(nameSalt, password),
    ]);
    return { key, email_salt: emailSalt, name_key: nameKey, name_salt: nameSalt };
  };

  /** The signed-in account's current email key, for a change that needs the password. */
  const currentKey = async (password: string): Promise<string> => {
    const email = state.user?.email ?? '';
    return derive(await saltFor(email), password);
  };

  /** A v1 account's fresh keys, made with the password it just gave (the same password). */
  const rekey = async (current: string, password: string, email: string): Promise<void> => {
    const keys = await freshKeys(password, email);
    const result = await authed<{ token?: string; user: User }>('PATCH', '/v1/me', {
      current_key: current,
      new_key: keys.key,
      email_salt: keys.email_salt,
      name_key: keys.name_key,
      name_salt: keys.name_salt,
    });
    if (result.token !== undefined) {
      token = result.token;
      writeToken(token);
    }
    set({ user: result.user });
  };

  /** A call with the session that is called off, and fails, after SCHOOLS_LIMIT_MS. */
  const limited = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, SCHOOLS_LIMIT_MS);
    try {
      return await authed<T>(method, path, body, controller.signal);
    } finally {
      clearTimeout(timer);
    }
  };

  /** The page's changes to the saved schools go one after another. */
  let lastChange: Promise<unknown> = Promise.resolve();

  /**
   * Sends one change to the saved schools. A Worker from before single changes refuses it: then
   * the list is read fresh and sent back whole with the change made (`apply`; null for no change).
   */
  const changeSchools = (
    change: { readonly add: SavedSchool } | { readonly remove: string },
    apply: (schools: readonly SavedSchool[]) => SavedSchool[] | null,
  ): Promise<void> => {
    const id = state.user?.id;
    const send = async (): Promise<void> => {
      if (id === undefined || state.user?.id !== id) throw new ApiError('signed_out', 401);
      const path = '/v1/me/schools';
      let answer: { user: User };
      try {
        answer = await limited('PUT', path, change);
      } catch (error) {
        if (!(error instanceof ApiError && error.code === 'bad_schools')) throw error;
        answer = await limited('GET', '/v1/me');
        const schools = apply(answer.user.schools);
        if (schools !== null) answer = await limited('PUT', path, { schools });
      }
      set({ user: answer.user });
    };
    const sent = lastChange.then(send);
    lastChange = sent.catch(() => undefined);
    return sent;
  };

  const store: AccountStore = {
    get state() {
      return state;
    },
    api,
    token: () => token,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    async start() {
      try {
        await api.call('GET', '/v1/health');
      } catch {
        set({ available: false, ready: true });
        return;
      }
      if (token === null) {
        set({ available: true, ready: true });
        return;
      }
      // Until the stored session is settled no controls show: a failed read is not a sign-out.
      for (let failures = 0; ; failures += 1) {
        const sent = token;
        try {
          const { user } = await api.call<{ user: User }>('GET', '/v1/me', undefined, sent);
          set({ available: true, ready: true, user });
          return;
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            ended(sent);
            set({ available: true, ready: true });
            return;
          }
        }
        const wait = START_RETRIES_MS[failures];
        if (wait === undefined) {
          set({ available: false, ready: true });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    },
    async signup(name, email, username, password, over13) {
      const problem = passwordProblem(password);
      if (problem !== null) throw new ApiError(problem, 400);
      if (!over13) throw new ApiError('over13_required', 400);
      const turn = ++turns;
      const keys = await freshKeys(password, email);
      signIn(
        await opened(turn, () =>
          api.call<{ token: string; user: User }>('POST', '/v1/signup', {
            name: name.trim(),
            email: normalizeLogin(email),
            username: normalizeLogin(username),
            ...keys,
            over13: true,
          }),
        ),
      );
    },
    async login(login, password) {
      if (password.length === 0 || characters(password) > 128) throw new ApiError('bad_login', 401);
      const turn = ++turns;
      const salt = await saltFor(login);
      const key = await derive(salt, password);
      const result = await opened(turn, () =>
        api.call<{ token: string; user: User }>('POST', '/v1/login', {
          login: normalizeLogin(login),
          key,
        }),
      );
      // A v1 account gets its fresh keys now, while the password is at hand, before the page
      // shows it signed in. If this fails, the username view asks for the password again.
      if (result.user.needs_rekey && result.user.role === 'user') {
        token = result.token;
        writeToken(token);
        try {
          await rekey(key, password, result.user.email ?? '');
          return;
        } catch {
          // Signed in either way, unless the page has another session by now, or none.
          if (token !== result.token) throw new ApiError('signed_out', 401);
        }
      }
      signIn(result);
    },
    async checkUsername(username) {
      const name = encodeURIComponent(normalizeLogin(username));
      return api.call<UsernameCheck>('GET', `/v1/usernames/check?name=${name}`);
    },
    async pickUsername(username, password) {
      const user = state.user;
      if (user === null) throw new ApiError('signed_out', 401);
      if (user.needs_rekey) {
        if (password === undefined || password.length === 0)
          throw new ApiError('wrong_password', 403);
        await rekey(await currentKey(password), password, user.email ?? '');
      }
      const result = await authed<{ user: User }>('PUT', '/v1/me/username', {
        username: normalizeLogin(username),
      });
      set({ user: result.user });
    },
    async logout() {
      const held = token;
      clear();
      if (held === null) return;
      await options.onLogout?.(held).catch(() => undefined);
      try {
        await api.call('POST', '/v1/logout', undefined, held);
      } catch {
        // Signed out here either way; the session ends on its own in 30 days.
      }
    },
    async update(change) {
      const user = state.user;
      if (user === null) throw new ApiError('signed_out', 401);
      const body: Record<string, unknown> = {};
      if (change.name !== undefined) body.name = change.name.trim();
      const email =
        change.email !== undefined && normalizeLogin(change.email) !== (user.email ?? '')
          ? normalizeLogin(change.email)
          : undefined;
      if (email !== undefined || change.newPassword !== undefined) {
        const current = change.currentPassword ?? '';
        if (change.newPassword !== undefined) {
          const problem = passwordProblem(change.newPassword);
          if (problem !== null) throw new ApiError(problem, 400);
        }
        // Fresh keys for both logins, from the new password (or the same one for a new email).
        body.current_key = await currentKey(current);
        const keys = await freshKeys(change.newPassword ?? current, email ?? user.email ?? '');
        body.new_key = keys.key;
        body.email_salt = keys.email_salt;
        body.name_key = keys.name_key;
        body.name_salt = keys.name_salt;
        if (email !== undefined) body.email = email;
      }
      const result = await authed<{ token?: string; user: User }>('PATCH', '/v1/me', body);
      if (result.token !== undefined) {
        token = result.token;
        writeToken(token);
      }
      set({ user: result.user });
    },
    async deleteAccount(password) {
      const user = state.user;
      if (user === null) throw new ApiError('signed_out', 401);
      const key = await currentKey(password);
      await authed('DELETE', '/v1/me', { key });
      clear();
      await options.onDeleted?.().catch(() => undefined);
    },
    async addSchool(school) {
      const had = state.user?.schools.some((s) => s.id === school.id) === true;
      await changeSchools({ add: school }, (schools) => withSchool(schools, school));
      const saved = state.user?.schools.find((s) => s.id === school.id);
      if (!had && saved !== undefined) for (const listener of [...added]) listener(saved);
    },
    removeSchool(id) {
      return changeSchools({ remove: id }, (schools) => schools.filter((s) => s.id !== id));
    },
    refresh() {
      const id = state.user?.id;
      // After the page's own changes, so that an older list never takes the place of theirs.
      const read = lastChange.then(async () => {
        if (id === undefined || state.user?.id !== id) return;
        set({ user: (await limited<{ user: User }>('GET', '/v1/me')).user });
      });
      lastChange = read.catch(() => undefined);
      return read.catch(() => undefined);
    },
    onSchoolAdded(listener) {
      added.add(listener);
      return () => added.delete(listener);
    },
    signedOut: ended,
  };
  return store;
}
