import { createHash, webcrypto } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  devices,
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type Route,
} from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';

import { addressOf } from './address';
import { oldNames } from '../src/admin/tests/names';
import { copy } from '../src/copy';
import { accountCopy, adminCopy } from '../src/copy-account';
import { format } from '../src/copy-format';
import { legalCopy } from '../src/copy-legal';
import { notifyCopy } from '../src/copy-notify';
import { THEME_STORAGE_KEY } from '../src/theme/event';

import { ACCOUNTS_API, ACCOUNTS_URL } from './accounts-server';
import { contrastOf } from './contrast';
import { smallFields } from './fields';
import { offScreen } from './screen';
import { fontsReady } from './waits';

// The accounts build (VITE_API_ROOT set to a made-up root), with no service worker in the way of
// the routes that answer for the API.
test.use({ baseURL: ACCOUNTS_URL, serviceWorkers: 'block' });

/** A v1 key's salt (and the admin's): SHA-256 of "snowlight-v1|" + the login, base64url. */
const loginSalt = (login: string): string =>
  createHash('sha256').update(`snowlight-v1|${login.trim().toLowerCase()}`).digest('base64url');

/** The key the browser derives (src/account/key.ts) for a salt, worked out here the same way. */
async function deriveKey(salt: string, password: string): Promise<string> {
  const base = await webcrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await webcrypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(salt, 'base64url'), iterations: 600_000 },
    base,
    256,
  );
  return Buffer.from(bits).toString('base64url');
}

interface StubUser {
  id: string;
  name: string;
  email: string | null;
  role: 'user' | 'admin';
  /** The email key, salted with the email's v1 salt (emailSalt records it; null for a v1 account). */
  key: string;
  emailSalt: string | null;
  /** The username key and its salt; null for a v1 account. */
  nameKey: string | null;
  nameSalt: string | null;
  username: string | null;
  join: number | null;
  renamed: boolean;
  schools: { id: string; name: string }[];
}

/** A user of this version: the email key with the email's v1 salt, the username key with its own. */
async function stubUser(
  over: Partial<StubUser> & Pick<StubUser, 'id' | 'name' | 'email'>,
): Promise<StubUser> {
  const emailSalt = loginSalt(over.email ?? '');
  const nameSalt = Buffer.alloc(16, 2).toString('base64url');
  return {
    role: 'user',
    key: await deriveKey(emailSalt, PASSWORD),
    emailSalt,
    nameKey: await deriveKey(nameSalt, PASSWORD),
    nameSalt,
    username: null,
    join: 2,
    renamed: false,
    schools: [],
    ...over,
  };
}

/** An accounts API in memory, answering the page's requests to the made-up root. */
class StubApi {
  up = true;
  users: StubUser[] = [];
  sessions = new Map<string, string>();
  overrides: Record<string, unknown>[] = [];
  terms: { term: string; kind: string; added_at: string }[] = [];
  /** Every request body the page sent, to check no password ever left it. */
  bodies: string[] = [];
  /** Every admin rename's body. */
  renames: Record<string, unknown>[] = [];
  /** GET /v1/admin/sources's stored days (the live reader's lit-closing sources). */
  sources: Record<string, unknown>[] = [];
  /** How many devices the account gets notifications on. */
  devices = 0;
  /** The account's notification settings (src/account/notify.ts), as the Worker keeps them. */
  notify: Record<string, unknown> = {
    status: true,
    chance: true,
    threshold: 50,
    night_before: false,
    night_time: '20:00',
    quiet_from: '22:00',
    quiet_to: '05:00',
  };

  async attach(page: Page): Promise<void> {
    await page.route(`${ACCOUNTS_API}/**`, (route) => this.answer(route));
    await page.route('https://api.github.com/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: route.request().url().includes('/issues') ? '[]' : '{"workflow_runs":[]}',
        headers: { 'access-control-allow-origin': '*' },
      }),
    );
  }

  private publicUser(user: StubUser): Record<string, unknown> {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      schools: user.schools,
      created_at: '2026-10-20T00:00:00.000Z',
      username: user.username,
      join_number: user.join,
      username_required: user.role === 'user' && (user.username === null || user.renamed),
      renamed: user.role === 'user' && user.renamed,
      needs_rekey: user.role === 'user' && (user.emailSalt === null || user.nameSalt === null),
    };
  }

  private signIn(user: StubUser): Record<string, unknown> {
    const token = user.id.padEnd(43, 'x');
    this.sessions.set(token, user.id);
    return { token, user: this.publicUser(user) };
  }

  private async answer(route: Route): Promise<void> {
    const request = route.request();
    const cors = {
      // The accounts build's origin, or the build with a directory's (below).
      'access-control-allow-origin': request.headers().origin ?? ACCOUNTS_URL,
      'access-control-allow-headers': 'Authorization, Content-Type',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    };
    const reply = (status: number, body: unknown): Promise<void> =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
        headers: cors,
      });
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (!this.up) return reply(503, { error: 'server' });
    const url = new URL(request.url());
    const path = url.pathname;
    const raw = request.postData() ?? '';
    if (raw !== '') this.bodies.push(raw);
    const body = (raw === '' ? {} : JSON.parse(raw)) as Record<string, unknown>;
    const token = (request.headers().authorization ?? '').replace(/^Bearer /, '');
    const me = this.users.find((u) => u.id === this.sessions.get(token)) ?? null;

    if (path === '/v1/health') return reply(200, { ok: true, api: 1 });
    if (path === '/v1/signup') {
      if (this.users.some((u) => u.username === body.username))
        return reply(409, { error: 'username_taken' });
      // As the Worker: the email key's salt must be the email's v1 salt.
      const emailSalt = loginSalt(String(body.email));
      if (body.email_salt !== emailSalt) return reply(400, { error: 'bad_key' });
      const user: StubUser = {
        id: `u${String(this.users.length + 1)}`,
        name: String(body.name),
        email: String(body.email),
        role: 'user',
        key: String(body.key),
        emailSalt,
        nameKey: String(body.name_key),
        nameSalt: String(body.name_salt),
        username: String(body.username),
        join: this.users.length + 2,
        renamed: false,
        schools: [],
      };
      this.users.push(user);
      return reply(201, this.signIn(user));
    }
    if (path === '/v1/login/salt') {
      const login = String(body.login);
      // Every email gets its v1 salt, as the Worker answers.
      if (login === 'olivia' || login.includes('@')) return reply(200, { salt: loginSalt(login) });
      const byName = this.users.find((u) => u.username === login);
      return reply(200, { salt: byName?.nameSalt ?? Buffer.alloc(16, 9).toString('base64url') });
    }
    if (path === '/v1/login') {
      const login = String(body.login);
      const user =
        login === 'olivia'
          ? this.users.find((u) => u.role === 'admin')
          : login.includes('@')
            ? this.users.find((u) => u.email === login)
            : this.users.find((u) => u.username === login);
      const key = login.includes('@') || login === 'olivia' ? user?.key : user?.nameKey;
      if (user === undefined || key !== body.key) return reply(401, { error: 'bad_login' });
      return reply(200, this.signIn(user));
    }
    if (path === '/v1/usernames/check') {
      const name = url.searchParams.get('name') ?? '';
      return reply(
        200,
        this.users.some((u) => u.username === name)
          ? { ok: false, problem: 'username_taken' }
          : { ok: true, username: name },
      );
    }
    if (me === null) return reply(401, { error: 'signed_out' });
    if (path === '/v1/logout') {
      this.sessions.delete(token);
      return reply(200, { ok: true });
    }
    if (path === '/v1/me' && request.method() === 'PATCH') {
      // A new name alone needs no key.
      if (typeof body.name === 'string') {
        me.name = body.name;
        return reply(200, { user: this.publicUser(me) });
      }
      // Fresh keys: a v1 account's first login, or a new password or email.
      const emailSalt = loginSalt(typeof body.email === 'string' ? body.email : (me.email ?? ''));
      if (body.email_salt !== emailSalt) return reply(400, { error: 'bad_key' });
      me.key = String(body.new_key);
      me.emailSalt = emailSalt;
      me.nameKey = String(body.name_key);
      me.nameSalt = String(body.name_salt);
      return reply(200, this.signIn(me));
    }
    if (path === '/v1/me') return reply(200, { user: this.publicUser(me) });
    if (path === '/v1/me/notify') {
      this.notify = { ...this.notify, ...(request.method() === 'PATCH' ? body : {}) };
      return reply(200, { settings: this.notify, devices: this.devices });
    }
    if (path === '/v1/me/username') {
      if (this.users.some((u) => u.username === body.username && u !== me))
        return reply(409, { error: 'username_taken' });
      me.username = String(body.username);
      me.renamed = false;
      return reply(200, { user: this.publicUser(me) });
    }
    if (path === '/v1/me/schools') {
      const { add, remove } = body as { add?: StubUser['schools'][number]; remove?: string };
      me.schools = me.schools.filter((school) => school.id !== remove);
      if (add !== undefined) me.schools = [add, ...me.schools];
      return reply(200, { user: this.publicUser(me) });
    }
    if (me.role !== 'admin') return reply(403, { error: 'forbidden' });
    if (path === '/v1/admin/summary')
      return reply(200, {
        accounts: { total: 2, new_day: 1, new_week: 2, disabled: 0, active_week: 2 },
        overrides_active: this.overrides.length,
      });
    if (path === '/v1/admin/users')
      return reply(200, {
        users: this.users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          username: u.username,
          join_number: u.join,
          rename_required: u.renamed,
          role: u.role,
          created_at: '2026-10-20T00:00:00Z',
          last_login_at: null,
          schools: u.schools.length,
          disabled: false,
        })),
        total: this.users.length,
        page: 1,
        page_size: 50,
      });
    const rename = /^\/v1\/admin\/users\/([^/]+)\/rename$/.exec(path);
    if (rename !== null) {
      const user = this.users.find((u) => u.id === rename[1]);
      if (user === undefined) return reply(404, { error: 'not_found' });
      this.renames.push(body);
      // As the Worker does: the letters of a name the account picked itself become a word blocked for everyone.
      const own = !user.renamed && user.username !== null;
      const blocked =
        own && body.block !== false
          ? { term: (user.username ?? '').replace(/[^a-z]/g, ''), kind: 'substring' }
          : null;
      user.username =
        typeof body.username === 'string'
          ? body.username.toLowerCase()
          : `player_${String(user.join).padStart(4, '0')}`;
      user.renamed = true;
      return reply(200, { id: user.id, username: user.username, blocked, block_problem: null });
    }
    if (path === '/v1/admin/moderation') return reply(200, { version: 1, terms: this.terms });
    if (path === '/v1/admin/moderation/terms') {
      this.terms.push({
        term: String(body.term),
        kind: String(body.kind),
        added_at: '2026-10-21T00:00:00Z',
      });
      return reply(200, { term: body.term, kind: body.kind });
    }
    if (path === '/v1/admin/moderation/scan') {
      const term = url.searchParams.get('term') ?? '';
      const matches = this.users
        .filter((u) => u.role === 'user' && u.username?.includes(term) === true)
        .map((u) => ({ id: u.id, username: u.username, join_number: u.join, term }));
      return reply(200, { matches, scanned: this.users.length - 1, next: null });
    }
    if (path === '/v1/admin/audit') return reply(200, { entries: [], page: 1, page_size: 50 });
    if (path === '/v1/admin/sources') return reply(200, { days: this.sources });
    if (path === '/v1/admin/overrides' && request.method() === 'PUT') {
      const key = `${String(body.scope)}:${String(body.id)}`;
      this.overrides = [
        ...this.overrides.filter((o) => o.key !== key),
        { ...body, key, set_at: '2026-10-20T18:00:00Z', set_by: 'Olivia', active: true },
      ];
      return reply(200, { override: this.overrides.at(-1) });
    }
    if (path === '/v1/admin/overrides') return reply(200, { overrides: this.overrides });
    return reply(404, { error: 'not_found' });
  }
}

const PASSWORD = 'quiet snowy morning';

/** The admin: a v1-style key salted by its name, as the deploy runner derives it. */
async function adminUser(): Promise<StubUser> {
  return {
    id: 'a1',
    name: 'Olivia',
    email: null,
    role: 'admin',
    key: await deriveKey(loginSalt('olivia'), PASSWORD),
    emailSalt: null,
    nameKey: null,
    nameSalt: null,
    username: 'olivia',
    join: 1,
    renamed: false,
    schools: [],
  };
}

async function logIn(page: Page, login: string): Promise<void> {
  await page.getByRole('button', { name: 'Sign up or log in' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Username or email').fill(login);
  await sheet.getByLabel('Password').fill(PASSWORD);
  await sheet.getByRole('button', { name: 'Log in' }).click();
}

async function openPage(page: Page, api: StubApi, path = '/'): Promise<void> {
  await api.attach(page);
  await page.goto(path);
}

/**
 * A page of the accounts build on an iPhone's touch screen of its own at `width` × `height`, signed
 * in with `token` when there is one.
 */
async function touchPage(
  browser: Browser,
  api: StubApi,
  width: number,
  height: number,
  token: string | null = null,
  path = '/',
): Promise<Page> {
  const context = await browser.newContext({
    baseURL: ACCOUNTS_URL,
    serviceWorkers: 'block',
    viewport: { width, height },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: devices['iPhone 15 Pro Max'].userAgent,
  });
  if (token !== null) {
    await context.addInitScript((held) => {
      localStorage.setItem('snowlight:session', held);
    }, token);
  }
  const page = await context.newPage();
  await openPage(page, api, path);
  return page;
}

test.describe('accounts', () => {
  test('show nothing while the API does not answer', async ({ page }) => {
    const api = new StubApi();
    api.up = false;
    const health = page.waitForRequest(`${ACCOUNTS_API}/v1/health`);
    await openPage(page, api);
    await health;
    await page.waitForTimeout(500);
    await expect(page.locator('.account')).toHaveCount(0);
    // The strip keeps the control's room all the same, so nothing moves if it comes.
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-accounts'))).toBe(
      true,
    );
  });

  test('a signed-out first load asks the API once, and the map works while it refuses', async ({
    page,
  }) => {
    // Since go-live every visitor's first load reaches the accounts Worker once, for its health
    // check, and nothing more: the free plan's daily limit counts map loads, not clicks. Past that
    // limit (an error, as here) the map, its closings and its chances are all still there; only
    // the account control stays away.
    const api = new StubApi();
    api.up = false;
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith(ACCOUNTS_API)) asked.push(new URL(request.url()).pathname);
    });
    await openPage(page, api);
    await expect(page.locator('main.stage')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(asked).toEqual(['/v1/health']);
    await expect(page.locator('.account')).toHaveCount(0);
  });

  // A phone on a poor connection loses a request as the sheet first opens: it opens all the same,
  // drawn as it should be, a while later (src/app/late-code.ts).
  // Its js twice: the preload takes the first refusal, and the import asks again by itself.
  for (const [kind, times, often] of [
    ['js', 2, 'twice'],
    ['css', 1, 'once'],
  ] as const) {
    test(`the sheet opens when its ${kind} file is refused ${often}`, async ({ page }) => {
      const refused: string[] = [];
      await page.route(
        new RegExp(`/assets/AccountSheet-[\\w-]{7}\\.${kind}(?:\\?|$)`, 'u'),
        (route) => {
          if (refused.length >= times) return route.fallback();
          refused.push(route.request().url());
          return route.abort('failed');
        },
      );
      await openPage(page, new StubApi());
      await page.getByRole('button', { name: 'Sign up or log in' }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet).toBeVisible({ timeout: 15_000 });
      expect(refused).toHaveLength(times);
      expect(await sheet.evaluate((element) => getComputedStyle(element).position)).toBe('fixed');
    });
  }

  test('sign up, see the name, open the menu and log out', async ({ page }) => {
    const api = new StubApi();
    await openPage(page, api);
    const control = page.getByRole('button', { name: 'Sign up or log in' });
    await expect(control).toBeVisible();
    if (test.info().project.name === 'desktop') {
      // On the strip's one line, after the menu's button, with its words whole.
      const [button, menuButton] = await Promise.all([
        control.boundingBox(),
        page.locator('.menu-button').boundingBox(),
      ]);
      expect(button && menuButton).toBeTruthy();
      if (button && menuButton) {
        expect(
          Math.abs(button.y + button.height / 2 - (menuButton.y + menuButton.height / 2)),
        ).toBeLessThan(2);
        expect(button.x).toBeGreaterThan(menuButton.x + menuButton.width);
      }
      expect(
        await control.locator('.label').evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }
    await control.click();
    await page.getByRole('button', { name: 'New here? Sign up' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Name', { exact: true }).fill('Sam Rivera');
    await sheet.getByLabel('Email', { exact: true }).fill('sam@example.com');
    await sheet.getByLabel('Username', { exact: true }).fill('Sam_Rivera');
    await expect(sheet.getByText('That username is free.')).toBeVisible();
    await sheet.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await sheet.getByLabel('I am 13 or older').check();
    await sheet.getByRole('button', { name: 'Create account' }).click();

    const named = page.getByRole('button', { name: 'Account menu for Sam Rivera' });
    await expect(named).toBeVisible({ timeout: 30_000 });
    if (test.info().project.name === 'desktop') await expect(named).toContainText('Sam');
    // The password itself never left the page: only the key derived from it.
    expect(api.bodies.some((body) => body.includes(PASSWORD))).toBe(false);
    const made = api.users[0];
    expect(made?.username).toBe('sam_rivera');
    expect(made?.key).toBe(await deriveKey(made?.emailSalt ?? '', PASSWORD));
    expect(made?.nameKey).toBe(await deriveKey(made?.nameSalt ?? '', PASSWORD));
    expect(made?.emailSalt).not.toBe(made?.nameSalt);

    await named.click();
    const menu = page.getByRole('menu');
    // The username with its join number in a small box, at the head of the menu.
    await expect(menu.getByLabel('sam_rivera, number 2')).toBeVisible();
    await expect(menu.locator('.join')).toHaveText('#0002');
    await expect(menu.getByRole('menuitem')).toHaveText(['My schools', 'Settings', 'Log out']);
    await menu.getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page.getByRole('button', { name: 'Sign up or log in' })).toBeVisible();
  });

  test('log in, stay logged in on reload, and see no admin view as a user', async ({ page }) => {
    const api = new StubApi();
    api.users.push(
      await stubUser({ id: 'u9', name: 'Jo', email: 'jo@example.com', username: 'jo_snow' }),
    );
    await openPage(page, api, '/?admin');
    await page.getByRole('button', { name: 'Sign up or log in' }).click();
    const sheet = page.getByRole('dialog');
    const field = sheet.getByLabel('Username or email');
    await expect(field).toHaveAttribute('autocomplete', 'username');
    await field.fill('Jo@Example.com');
    await sheet.getByLabel('Password').fill('wrong password here');
    await sheet.getByRole('button', { name: 'Log in' }).click();
    await expect(sheet.getByRole('alert')).toHaveText(
      'That username or email and password don’t match an account.',
      { timeout: 30_000 },
    );
    // The same account by its username.
    await field.fill('Jo_Snow');
    await sheet.getByLabel('Password').fill(PASSWORD);
    await sheet.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('button', { name: 'Account menu for Jo' })).toBeVisible({
      timeout: 30_000,
    });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Account menu for Jo' })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByRole('heading', { name: 'Admin' })).toHaveCount(0);
  });

  test('settings offer notifications from a switch, never on load, and iPhone Safari gets the guide', async ({
    browser,
  }) => {
    const api = new StubApi();
    const jo = await stubUser({
      id: 'u7',
      name: 'Jo',
      email: 'jo@example.com',
      username: 'jo_snow',
    });
    api.users.push(jo);
    const token = jo.id.padEnd(43, 'x');
    api.sessions.set(token, jo.id);
    const signedIn = (userAgent?: string) =>
      browser.newContext({
        baseURL: ACCOUNTS_URL,
        serviceWorkers: 'block',
        ...(userAgent === undefined ? {} : { userAgent }),
      });
    for (const [userAgent, guide] of [
      [undefined, false],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
        true,
      ],
    ] as const) {
      const context = await signedIn(userAgent);
      await context.addInitScript((held) => {
        localStorage.setItem('snowlight:session', held);
        const counted = window as unknown as { asked: number };
        counted.asked = 0;
        if (typeof Notification !== 'undefined') {
          // Headless Chromium answers "denied" without asking; a browser that was never asked
          // says "default". Every call that would ask the person is counted.
          Object.defineProperty(Notification, 'permission', {
            configurable: true,
            get: () => 'default',
          });
          Notification.requestPermission = () => {
            counted.asked += 1;
            return Promise.resolve('granted');
          };
        }
      }, token);
      const page = await context.newPage();
      const asked: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/v1/me/push')) asked.push(request.url());
      });
      await openPage(page, api);
      await page.getByRole('button', { name: 'Account menu for Jo' }).click();
      await page.getByRole('menuitem', { name: 'Settings' }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByRole('heading', { name: 'Notifications' })).toBeVisible();
      const toggle = sheet.getByRole('switch', { name: 'Notifications on this device' });
      if (guide) {
        await expect(sheet.getByText('Add to home screen first')).toBeVisible();
        await sheet.getByRole('button', { name: 'How' }).click();
        await expect(sheet.getByText('Open Snowlight from your home screen')).toBeVisible();
        await expect(toggle).toHaveCount(0);
      } else {
        await expect(toggle).toBeVisible();
        await expect(toggle).not.toBeChecked();
        // Nothing asked the person for permission on the way here.
        expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(0);
      }
      expect(asked).toEqual([]);
      await context.close();
    }
  });

  test('settings end with the Privacy policy and Terms of use links, each opening its page over the app', async ({
    browser,
  }) => {
    const api = new StubApi();
    const jo = await stubUser({
      id: 'u8',
      name: 'Jo',
      email: 'jo@example.com',
      username: 'jo_snow',
    });
    api.users.push(jo);
    const token = jo.id.padEnd(43, 'x');
    api.sessions.set(token, jo.id);
    const context = await browser.newContext({ baseURL: ACCOUNTS_URL, serviceWorkers: 'block' });
    await context.addInitScript((held) => {
      localStorage.setItem('snowlight:session', held);
    }, token);
    const page = await context.newPage();
    await openPage(page, api, '/?ref=e2e');
    await page.getByRole('button', { name: 'Account menu for Jo' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    const sheet = page.getByRole('dialog', { name: 'Settings' });
    const privacy = sheet.getByRole('link', { name: 'Privacy policy', exact: true });
    const terms = sheet.getByRole('link', { name: 'Terms of use', exact: true });
    // Named as the pages are, apart from the Privacy row: nothing in Settings is named
    // "Privacy" but that row.
    await expect(privacy).toHaveText(legalCopy.pages.privacy.title);
    await expect(terms).toHaveText(legalCopy.pages.terms.title);
    await expect(sheet.getByRole('button', { name: 'Privacy', exact: true })).toHaveCount(1);
    expect((await sheet.ariaSnapshot()).match(/"Privacy"(?=[:\s]|$)/gmu)).toHaveLength(1);
    // Each a link to the page's own address, every other part of the address kept.
    await expect(privacy).toHaveAttribute('href', /\/\?ref=e2e&privacy$/u);
    await expect(terms).toHaveAttribute('href', /\/\?ref=e2e&terms$/u);
    // Each a target at least 24px tall, as a finger needs, on a line that stays 18px.
    for (const link of [privacy, terms]) {
      expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(24);
    }
    expect((await sheet.locator('p.legal').boundingBox())?.height).toBe(18);
    // The links come last in Settings, after the delete row.
    expect(
      await sheet.evaluate((node) => {
        const links = node.querySelector('p.legal');
        return links !== null && links === node.lastElementChild;
      }),
    ).toBe(true);

    // Privacy opens over the app with an entry of its own; Back closes it, Settings still open.
    await privacy.click();
    const policy = page.getByRole('dialog', { name: 'Privacy policy' });
    await expect(policy.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(page).toHaveURL(/\?ref=e2e&privacy$/u);
    await page.goBack();
    await expect(policy).toHaveCount(0);
    await expect(page).toHaveURL(/\?ref=e2e$/u);
    await expect(terms).toBeVisible();

    // Terms, closed with its own button: the keyboard goes back to the link.
    await terms.click();
    const termsPage = page.getByRole('dialog', { name: 'Terms of use' });
    await expect(termsPage.getByText('hello@snowlightmap.com').first()).toBeVisible();
    await termsPage.getByRole('button', { name: 'Close' }).click();
    await expect(termsPage).toHaveCount(0);
    await expect(page).toHaveURL(/\?ref=e2e$/u);
    await expect(terms).toBeFocused();

    // With a modifier key it is a link like any other: a new tab at its address, nothing here.
    const [tab] = await Promise.all([
      context.waitForEvent('page'),
      terms.click({ modifiers: ['ControlOrMeta'] }),
    ]);
    await expect(tab).toHaveURL(/\/\?ref=e2e&terms$/u);
    await tab.close();
    await expect(termsPage).toHaveCount(0);
    await expect(page).toHaveURL(/\?ref=e2e$/u);
    await context.close();
  });

  test('check a username as it is typed, here and then with the API', async ({ page }) => {
    const api = new StubApi();
    api.users.push(
      await stubUser({ id: 'u7', name: 'Ty', email: 'ty@example.com', username: 'taken_name' }),
    );
    await openPage(page, api);
    await page.getByRole('button', { name: 'Sign up or log in' }).click();
    await page.getByRole('button', { name: 'New here? Sign up' }).click();
    const field = page.getByRole('dialog').getByLabel('Username', { exact: true });
    const note = page.locator('#username-note');
    await field.fill('ab');
    await expect(note).toHaveText('Use 3 to 20 letters, numbers or underscores.');
    await field.fill('4dm1n');
    await expect(note).toHaveText('That username is reserved. Choose another.');
    await field.fill('snow__day');
    await expect(note).toHaveText(
      'Start and end with a letter or number, with one underscore at a time.',
    );
    await field.fill('taken_name');
    await expect(note).toHaveText('Someone already has that username.');
    await field.fill('fresh_powder');
    await expect(note).toHaveText('That username is free.');
    // The page's own check answered the first three without asking the API.
    const asked = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .filter((n) => n.includes('/v1/usernames/check')),
    );
    expect(asked.every((n) => /taken_name|fresh_powder/.test(n))).toBe(true);
  });

  test('a renamed account picks a new username before anything else', async ({ page }) => {
    const api = new StubApi();
    api.users.push(
      await stubUser({
        id: 'u5',
        name: 'Rae',
        email: 'rae@example.com',
        username: 'player_0005',
        join: 5,
        renamed: true,
      }),
    );
    await openPage(page, api);
    await logIn(page, 'rae@example.com');
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Pick a new username' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(sheet.getByText('Your username was changed. Pick a new one.')).toBeVisible();
    // No way past it but picking one or logging out.
    await expect(sheet.getByRole('button', { name: 'Close' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel('Password')).toHaveCount(0);
    await sheet.getByLabel('Username', { exact: true }).fill('rae_of_light');
    await sheet.getByRole('button', { name: 'Save username' }).click();
    await expect(sheet).toHaveCount(0);
    expect(api.users[0]?.username).toBe('rae_of_light');
    await page.getByRole('button', { name: 'Account menu for Rae' }).click();
    await expect(page.getByRole('menu').locator('.join')).toHaveText('#0005');
  });

  test('a v1 account gets fresh keys at its first login, then picks a username', async ({
    page,
  }) => {
    const api = new StubApi();
    api.users.push({
      id: 'u3',
      name: 'Vi',
      email: 'vi@example.com',
      role: 'user',
      key: await deriveKey(loginSalt('vi@example.com'), PASSWORD),
      emailSalt: null,
      nameKey: null,
      nameSalt: null,
      username: null,
      join: 3,
      renamed: false,
      schools: [],
    });
    await openPage(page, api);
    await logIn(page, 'vi@example.com');
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Pick a username' })).toBeVisible({
      timeout: 30_000,
    });
    const vi = api.users[0];
    await expect.poll(() => vi?.emailSalt ?? null).not.toBeNull();
    await expect(sheet.getByLabel('Password')).toHaveCount(0);
    expect(vi?.key).toBe(await deriveKey(vi?.emailSalt ?? '', PASSWORD));
    expect(vi?.nameKey).toBe(await deriveKey(vi?.nameSalt ?? '', PASSWORD));
    await sheet.getByLabel('Username', { exact: true }).fill('vi_v1');
    await sheet.getByRole('button', { name: 'Save username' }).click();
    await expect(sheet).toHaveCount(0);
    expect(api.bodies.some((body) => body.includes(PASSWORD))).toBe(false);
  });

  test('the admin sees where each lit closing came from, with the list’s link', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'desktop', 'one screen is enough for the admin view');
    const api = new StubApi();
    api.users.push(await adminUser());
    // SYNTHETIC: one stored day as the live reader writes it (gzip, base64, sha256 of the JSON).
    const summary = JSON.stringify({
      v: 1,
      closings: [
        {
          nces: 'SYN0000001',
          status: 0,
          reason: 0,
          level: 'district',
          source: 'synthetic-station-a',
          type: 'broadcaster_list',
          lo: null,
          hi: '2026-11-17T17:55:00+00:00',
          row_stamp: '2026-11-17T17:50:00+00:00',
          present: true,
          posted_by: 'synthetic-station-a',
          contributing: [['synthetic-station-a', 'broadcaster_list']],
        },
      ],
      links: { 'synthetic-station-a': 'https://example.test/closings' },
    });
    api.sources = [
      {
        day: '2026-11-17',
        sha256: createHash('sha256').update(summary).digest('hex'),
        closings: 1,
        published_at: '2026-11-17T18:00:05+00:00',
        written_at: '2026-11-17T18:00:30+00:00',
        mode: 'shadow',
        latest_at: '2026-11-17T18:30:00+00:00',
        parts: [Buffer.from(gzipSync(Buffer.from(summary))).toString('base64')],
      },
    ];
    await openPage(page, api, '/?admin');
    await logIn(page, 'Olivia');
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('tab', { name: 'Lists' }).click();
    await expect(page.getByRole('cell', { name: /SYN0000001/ })).toBeVisible();
    const link = page.getByRole('link', { name: 'synthetic-station-a' }).first();
    await expect(link).toHaveAttribute('href', 'https://example.test/closings');
    await expect(page.getByText('From the publish at')).toBeVisible();
    // a shadow publish, and a later publish that left these sources, are both said
    await expect(page.getByText(/^Shadow publish\./)).toBeVisible();
    await expect(page.getByText(/^The map was published again at/)).toBeVisible();
  });

  test('the admin adds a blocked word, sees who it catches and renames them', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop', 'one screen is enough for the admin view');
    const api = new StubApi();
    api.users.push(await adminUser());
    api.users.push(
      await stubUser({ id: 'u2', name: 'Bo', email: 'bo@example.com', username: 'glitter_bo' }),
    );
    await openPage(page, api, '/?admin');
    await logIn(page, 'Olivia');
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('tab', { name: 'Moderation' }).click();
    const word = page.getByLabel('Word or part of a word');
    expect(await contrastOf(word, '::placeholder')).toBeGreaterThanOrEqual(4.5);
    await word.fill('glitter');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByLabel('glitter_bo, number 2')).toBeVisible();
    await page.getByRole('button', { name: 'Rename to a player number' }).click();
    await expect(page.getByText('Renamed', { exact: true })).toBeVisible();
    expect(api.users[1]).toMatchObject({ username: 'player_0002', renamed: true });
    // The word that caught it already blocks it for everyone: no second word.
    expect(api.renames).toEqual([{ block: false }]);

    await page.getByRole('tab', { name: 'Users' }).click();
    await expect(page.getByLabel('player_0002, number 2')).toBeVisible();
    await expect(page.getByText('Picks a new one at next sign-in')).toBeVisible();
    await page.getByRole('button', { name: 'Rename', exact: true }).last().click();
    await page.getByLabel('New username, or empty for a player number').fill('calm_bo');
    await page.getByRole('button', { name: 'Rename', exact: true }).last().click();
    await expect(page.getByLabel('calm_bo, number 2')).toBeVisible();

    // A name the account picked itself: "Also block this word for everyone" is on unless turned off.
    api.users.push(
      await stubUser({
        id: 'u3',
        name: 'Lou',
        email: 'lou@example.com',
        username: 'loud_lou',
        join: 3,
      }),
    );
    await page.getByRole('searchbox', { name: 'Find by name, username or email' }).fill('lou');
    await expect(page.getByLabel('loud_lou, number 3')).toBeVisible();
    await page.getByRole('button', { name: 'Rename', exact: true }).last().click();
    const block = page.getByLabel('Also block this word for everyone');
    await expect(block).toBeChecked();
    await page.getByRole('button', { name: 'Rename', exact: true }).last().click();
    await expect(
      page.getByText(
        'Renamed. Their old name is now blocked for everyone, with any letters or numbers around it.',
      ),
    ).toBeVisible();
    expect(api.renames.at(-1)).toEqual({ block: true });
  });

  test('the sheet and its field stay above the keyboard', async ({ page }) => {
    const phone = test.info().project.name === 'phone';
    // A visual viewport the test can shrink, as an on-screen keyboard does on iPhone Safari
    // and Chrome on Android (the layout viewport stays the same height).
    await page.addInitScript(() => {
      const fake = new EventTarget();
      let height = window.innerHeight;
      Object.defineProperties(fake, {
        height: { get: () => height },
        width: { get: () => window.innerWidth },
        offsetTop: { get: () => 0 },
        offsetLeft: { get: () => 0 },
        pageTop: { get: () => 0 },
        pageLeft: { get: () => 0 },
        scale: { get: () => 1 },
      });
      Object.defineProperty(window, 'visualViewport', { get: () => fake });
      (window as unknown as { keyboard: (h: number) => void }).keyboard = (h) => {
        height = window.innerHeight - h;
        fake.dispatchEvent(new Event('resize'));
      };
    });
    const api = new StubApi();
    await openPage(page, api);
    await page.getByRole('button', { name: 'Sign up or log in' }).click();
    await page.getByRole('button', { name: 'New here? Sign up' }).click();
    const sheet = page.getByRole('dialog');
    // Arrived, its own animation over, and at rest.
    await sheet.evaluate(async (element) => {
      const running = element
        .getAnimations({ subtree: true })
        .filter((each) => each.effect?.getComputedTiming().endTime !== Infinity);
      await Promise.allSettled(running.map((each) => each.finished));
    });
    let before = await sheet.boundingBox();
    await expect
      .poll(async () => {
        const last = before;
        before = await sheet.boundingBox();
        return before !== null && JSON.stringify(before) === JSON.stringify(last);
      })
      .toBe(true);
    const layout = await page.evaluate(() => window.innerHeight);
    // No keyboard: nothing moves (a desktop never gets one).
    await page.evaluate(() => {
      (window as unknown as { keyboard: (h: number) => void }).keyboard(0);
    });
    await page.waitForTimeout(100);
    expect(await sheet.boundingBox()).toEqual(before);
    if (!phone) return;

    const password = sheet.getByLabel('Password', { exact: true });
    await password.focus();
    const keyboard = Math.round(layout * 0.42);
    await page.evaluate((h) => {
      (window as unknown as { keyboard: (h: number) => void }).keyboard(h);
    }, keyboard);
    const visible = layout - keyboard;
    await expect
      .poll(async () => (await sheet.boundingBox())?.y ?? 0)
      .toBeLessThan((before?.y ?? 0) - 1);
    await expect
      .poll(async () => {
        const box = await sheet.boundingBox();
        return box === null ? Infinity : Math.abs(box.y + box.height - visible);
      })
      .toBeLessThanOrEqual(1);
    await page.waitForTimeout(200);
    const box = await sheet.boundingBox();
    const field = await password.boundingBox();
    expect(box && field).toBeTruthy();
    if (box && field) {
      // The sheet ends at the keyboard's top, and the focused field shows inside it.
      expect(Math.abs(box.y + box.height - visible)).toBeLessThanOrEqual(1);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(field.y).toBeGreaterThanOrEqual(box.y);
      expect(field.y + field.height).toBeLessThanOrEqual(visible);
    }
    // Keyboard down: back where it was.
    await page.evaluate(() => {
      (window as unknown as { keyboard: (h: number) => void }).keyboard(0);
    });
    await expect.poll(async () => (await sheet.boundingBox())?.height).toBe(before?.height);
  });

  test('every field takes 16 px text on a touch screen, an unfolded iPhone’s or a phone’s: logging in, signing up, picking a username, the settings and the admin view', async ({
    browser,
  }) => {
    test.skip(test.info().project.name !== 'desktop', 'it makes its own touch screens');
    test.setTimeout(180_000);
    const api = new StubApi();
    api.users.push(
      await stubUser({
        id: 'u5',
        name: 'Rae',
        email: 'rae@example.com',
        username: 'player_0005',
        join: 5,
        renamed: true,
      }),
    );
    const jo = await stubUser({
      id: 'u7',
      name: 'Jo',
      email: 'jo@example.com',
      username: 'jo_snow',
    });
    api.users.push(jo, await adminUser());
    const token = jo.id.padEnd(43, 'x');
    api.sessions.set(token, jo.id);
    // Every setting's field shown: a device that gets them, the night before and quiet hours on.
    api.devices = 1;
    api.notify = { ...api.notify, night_before: true };
    for (const [width, height] of [
      [951, 543],
      [390, 844],
    ] as const) {
      const at = `${String(width)}×${String(height)}`;
      const small: string[] = [];
      const check = async (page: Page, step: string): Promise<void> => {
        for (const field of await page.evaluate(smallFields)) small.push(`${at} ${step}: ${field}`);
      };
      let page = await touchPage(browser, api, width, height);
      await page.getByRole('button', { name: 'Sign up or log in' }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByLabel('Password')).toBeVisible();
      await check(page, 'log in');
      await page.getByRole('button', { name: 'New here? Sign up' }).click();
      await expect(sheet.getByLabel('Username', { exact: true })).toBeVisible();
      await check(page, 'sign up');
      await page.context().close();

      page = await touchPage(browser, api, width, height);
      await logIn(page, 'rae@example.com');
      await expect(
        page.getByRole('dialog').getByRole('heading', { name: 'Pick a new username' }),
      ).toBeVisible({
        timeout: 30_000,
      });
      await check(page, 'pick a username');
      await page.context().close();

      page = await touchPage(browser, api, width, height, token);
      await page.getByRole('button', { name: 'Account menu for Jo' }).click();
      await page.getByRole('menuitem', { name: 'Settings' }).click();
      await expect(page.getByRole('dialog').locator('select')).toHaveCount(3);
      await check(page, 'settings');
      await page.context().close();

      page = await touchPage(browser, api, width, height, null, '/?admin');
      await logIn(page, 'Olivia');
      await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible({ timeout: 30_000 });
      await page.getByRole('tab', { name: 'Statuses' }).click();
      await expect(
        page.getByRole('searchbox', { name: 'Find a school or district' }),
      ).toBeVisible();
      await check(page, 'statuses');
      await page.getByRole('tab', { name: 'Moderation' }).click();
      await expect(page.getByLabel('Word or part of a word')).toBeVisible();
      await check(page, 'moderation');
      await page.getByRole('tab', { name: 'Users' }).click();
      await page.getByRole('button', { name: 'Rename', exact: true }).first().click();
      await expect(page.getByLabel('New username, or empty for a player number')).toBeVisible();
      await check(page, 'users');
      await page.context().close();
      expect(small).toEqual([]);
    }
  });

  test('fit the strip at 320 px without overlap', async ({ browser }) => {
    test.skip(test.info().project.name !== 'phone', 'a phone’s width');
    const context = await browser.newContext({
      viewport: { width: 320, height: 640 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const api = new StubApi();
    await api.attach(page);
    await page.goto(ACCOUNTS_URL);
    const account = page.getByRole('button', { name: 'Sign up or log in' });
    await expect(account).toBeVisible();
    const boxes = await page.evaluate(() =>
      ['.wordmark', '.account-button', '.menu-button'].map((selector) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return box === undefined ? null : { left: box.left, right: box.right };
      }),
    );
    const [wordmark, control, menu] = boxes;
    expect(wordmark && control && menu).toBeTruthy();
    if (wordmark && control && menu) {
      expect(wordmark.right).toBeLessThanOrEqual(control.left);
      expect(control.right).toBeLessThanOrEqual(menu.left);
      expect(menu.right).toBeLessThanOrEqual(320);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    await context.close();
  });

  test('the quiet hours’ row stands on one line at 375 px, and at 320 px its times go under its words', async ({
    browser,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'a phone’s width');
    for (const width of [375, 320]) {
      const api = new StubApi();
      const jo = await stubUser({
        id: 'u7',
        name: 'Jo',
        email: 'jo@example.com',
        username: 'jo_snow',
      });
      api.users.push(jo);
      const token = jo.id.padEnd(43, 'x');
      api.sessions.set(token, jo.id);
      api.devices = 1;
      // The widest times the row shows.
      api.notify = { ...api.notify, quiet_from: '22:00', quiet_to: '12:00' };
      const page = await touchPage(browser, api, width, 640, token);
      await page.getByRole('button', { name: 'Account menu for Jo' }).click();
      await page.getByRole('menuitem', { name: 'Settings' }).click();
      const row = page.getByRole('dialog').locator('.row', { hasText: 'No chance alerts' });
      await expect(row).toHaveCount(1);
      await expect(row.locator('.shown')).toHaveText(['10:00 PM', '12:00 PM']);
      const read = await row.evaluate((node) => {
        const label = node.querySelector('.label');
        const range = node.querySelector('.range');
        if (label === null || range === null) throw new Error('no label or times');
        const text = document.createRange();
        text.selectNodeContents(label);
        const box = node.getBoundingClientRect();
        const words = text.getBoundingClientRect();
        const times = range.getBoundingClientRect();
        return {
          lines: text.getClientRects().length,
          beside: times.left - words.right,
          under: times.top - words.bottom,
          room: Math.min(
            words.left - box.left,
            words.top - box.top,
            box.bottom - words.bottom,
            box.bottom - times.bottom,
            box.right - times.right,
          ),
          wide: document.documentElement.scrollWidth,
        };
      });
      // Never a line that reads "No chance": the three words stay on one.
      expect(read.lines, `${String(width)} px`).toBe(1);
      const clear = width === 375 ? read.beside : Math.max(read.beside, read.under);
      expect(clear, `${String(width)} px: words to times`).toBeGreaterThanOrEqual(4);
      expect(read.room, `${String(width)} px: inside the row`).toBeGreaterThanOrEqual(0);
      expect(read.wide).toBeLessThanOrEqual(width);
      await page.context().close();
    }
  });

  for (const theme of ['midnight', 'daylight', 'snowball', 'glacier'] as const) {
    test(`Settings at 320 px in ${theme}: its red words read, and the Notifications row is whole, a choice saved or not`, async ({
      browser,
    }) => {
      test.skip(test.info().project.name !== 'phone', 'a phone’s width');
      const api = new StubApi();
      const jo = await stubUser({
        id: 'u7',
        name: 'Jo',
        email: 'jo@example.com',
        username: 'jo_snow',
      });
      api.users.push(jo);
      const token = jo.id.padEnd(43, 'x');
      api.sessions.set(token, jo.id);
      // On for two other devices, and blocked on this one.
      api.devices = 2;
      const context = await browser.newContext({
        viewport: { width: 320, height: 640 },
        hasTouch: true,
        isMobile: true,
        serviceWorkers: 'block',
      });
      await context.addInitScript(
        ([held, key, kept]) => {
          localStorage.setItem('snowlight:session', held);
          localStorage.setItem(key, kept);
          Object.defineProperty(Notification, 'permission', {
            configurable: true,
            get: () => 'denied',
          });
        },
        [token, THEME_STORAGE_KEY, JSON.stringify({ id: theme })] as const,
      );
      const page = await context.newPage();
      await openPage(page, api, ACCOUNTS_URL);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.dataset.theme ?? 'midnight'))
        .toBe(theme);
      await page.getByRole('button', { name: 'Account menu for Jo' }).click();
      await page.getByRole('menuitem', { name: 'Settings' }).click();
      const sheet = page.getByRole('dialog', { name: 'Settings' });

      const blocked = sheet.getByText(notifyCopy.settings.blocked, { exact: true });
      await expect(blocked).toBeVisible();
      // The title, the word about a save and why there is no switch: each whole, none on another.
      const whole = async (when: string): Promise<void> => {
        const read = await blocked.evaluate((node) => {
          const row = node.closest('.row');
          if (row === null) throw new Error('no row');
          const box = row.getBoundingClientRect();
          const parts = [...row.querySelectorAll('h3, .state, .value')].filter(
            (part) => part.textContent !== '',
          );
          const inks = parts.map((part) => {
            const text = document.createRange();
            text.selectNodeContents(part);
            return text.getBoundingClientRect();
          });
          return {
            words: parts.map((part) => part.textContent),
            cut: Math.max(...parts.map((part) => part.scrollWidth - part.clientWidth)),
            // All the letters inside the row, and each part's clear of the one before it.
            above: Math.min(
              ...inks.map((ink) => Math.min(ink.top - box.top, box.bottom - ink.bottom)),
            ),
            clear: Math.min(
              ...inks.map((ink, at) => (inks[at + 1]?.left ?? box.right) - ink.right),
            ),
          };
        });
        const said = `${when}: ${read.words.join(' | ')}`;
        expect.soft(read.cut, `${said}: no end is cut`).toBeLessThanOrEqual(0);
        expect.soft(read.above, `${said}: inside the row`).toBeGreaterThanOrEqual(0);
        expect.soft(read.clear, `${said}: side by side`).toBeGreaterThanOrEqual(4);
      };
      const evening = sheet.getByRole('switch', { name: notifyCopy.settings.night });
      const state = sheet.locator('.state');
      const widths = async (word: string): Promise<void> => {
        await expect(state).toHaveText(word);
        for (const width of [320, 344, 360, 375]) {
          await page.setViewportSize({ width, height: 640 });
          await whole(`${String(width)} px`);
        }
      };
      await widths('');
      // The save is held, so "Saving…" stays to be measured, then let go.
      let letGo = (): void => undefined;
      const held = new Promise<void>((resolve) => (letGo = resolve));
      await page.route(`${ACCOUNTS_API}/v1/me/notify`, async (route) => {
        if (route.request().method() === 'PATCH') await held;
        await route.fallback();
      });
      await evening.click();
      await widths(notifyCopy.settings.saving);
      letGo();
      await widths(notifyCopy.settings.saved);
      api.up = false;
      await evening.click();
      await widths(notifyCopy.settings.failed);
      api.up = true;
      await page.setViewportSize({ width: 320, height: 640 });

      const remove = sheet.getByRole('button', {
        name: accountCopy.settings.deleteTitle,
        exact: true,
      });
      await remove.click();
      for (const words of [
        sheet.getByText(notifyCopy.settings.turnOffAll, { exact: true }),
        remove.locator('.label'),
        sheet.getByRole('button', { name: accountCopy.settings.deleteButton }),
      ]) {
        expect(await contrastOf(words), await words.innerText()).toBeGreaterThanOrEqual(4.5);
      }
      // The row the keyboard is on is lit, and its words still read.
      await remove.focus();
      await expect(remove).toBeFocused();
      expect(await contrastOf(remove.locator('.label')), 'lit').toBeGreaterThanOrEqual(4.5);
      await context.close();
    });
  }

  test('keep the mode switch clear of the wordmark on every phone width, in both modes', async ({
    browser,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'a phone’s width');
    test.setTimeout(120_000);
    for (const width of [
      196, 262, 280, 299, 300, 320, 360, 373, 375, 390, 402, 412, 414, 430, 439, 440,
    ]) {
      const context = await browser.newContext({
        viewport: { width, height: 800 },
        hasTouch: true,
        isMobile: true,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const api = new StubApi();
      await api.attach(page);
      for (const address of [ACCOUNTS_URL, `${ACCOUNTS_URL}/?mode=flights`]) {
        await page.goto(address);
        await expect(page.getByRole('button', { name: 'Sign up or log in' })).toBeVisible();
        await expect(page.getByRole('radiogroup', { name: 'Show' })).toBeVisible();
        await fontsReady(page);
        const [wordmark, switcher, account] = await page.evaluate(() =>
          ['.wordmark', '.mode-switch', '.account-button'].map((selector) => {
            const box = document.querySelector(selector)?.getBoundingClientRect();
            return box === undefined ? null : { left: box.left, right: box.right };
          }),
        );
        expect(wordmark && switcher && account, `${String(width)} px`).toBeTruthy();
        if (wordmark && switcher && account) {
          // Under 300 px (a phone's page zoomed to 150%) the name steps aside, still there for a
          // screen reader and drawn while the keyboard is on it; from 300 it shows, in the clear.
          const name = page.locator('h1.wordmark');
          await expect(name).toHaveCSS('clip-path', width < 300 ? 'inset(50%)' : 'none');
          await expect(page.getByRole('heading', { name: /^Snowlight/ })).toHaveCount(1);
          if (width < 300) {
            await page.keyboard.press('Tab');
            await name.locator('.home').focus();
            await expect(name).toHaveCSS('clip-path', 'none');
          } else
            expect(wordmark.right + 8, `${String(width)} px ${address}`).toBeLessThanOrEqual(
              switcher.left,
            );
          expect(switcher.right).toBeLessThanOrEqual(account.left);
        }
        // Up to 439 px the other mode keeps its glyph alone, its word for a screen reader; at 440
        // both words show.
        const off = page.locator('.mode-switch .mode:not(.is-on) .word');
        const hidden = await off.evaluate((node) => node.getBoundingClientRect().width <= 1);
        expect(hidden, `${String(width)} px ${address}`).toBe(width <= 439);
      }
      await context.close();
    }
  });

  test('keep Flights’ update line at its longest clear of the switch and the account button', async ({
    browser,
  }) => {
    test.skip(test.info().project.name !== 'desktop', 'it sets its own widths');
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    const api = new StubApi();
    await api.attach(page);
    // No file of chances: the line says so, in the most words it ever has.
    await page.route('**/data/flights/**', (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto(`${ACCOUNTS_URL}/?mode=flights`);
    await expect(page.getByRole('button', { name: 'Sign up or log in' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Show' })).toBeVisible();
    await expect(page.locator('.fl-updated')).toBeVisible({ timeout: 60_000 });
    for (const width of [390, 719, 720, 768, 844, 1024, 1100, 1180, 1279, 1280, 1440]) {
      await page.setViewportSize({ width, height: 700 });
      const under = await page.evaluate(() => {
        const line = document.querySelector('.fl-updated')?.getBoundingClientRect();
        if (line === undefined) throw new Error('no update line');
        return ['.wordmark', '.fl-head > .search', '.mode-switch', '.account-button'].filter(
          (selector) => {
            const box = document.querySelector(selector)?.getBoundingClientRect();
            if (box === undefined) throw new Error(`no ${selector}`);
            return (
              box.left < line.right + 8 &&
              box.right > line.left - 8 &&
              box.top < line.bottom &&
              box.bottom > line.top
            );
          },
        );
      });
      expect(under, `${String(width)} px`).toEqual([]);
    }
    await context.close();
  });

  test('the account button stays on the screen and clear of its safe areas, signed in or out, on an unfolded iPhone or a phone, upright or on its side', async ({
    browser,
  }) => {
    test.skip(test.info().project.name !== 'desktop', 'it makes its own touch screens');
    test.setTimeout(180_000);
    const api = new StubApi();
    const olivia = await stubUser({ id: 'u8', name: 'Olivia', email: 'olivia@example.com' });
    api.users.push(olivia);
    const token = olivia.id.padEnd(43, 'x');
    api.sessions.set(token, olivia.id);
    const SIZES = [
      [951, 543],
      [1114, 720],
      [1366, 700],
      [390, 844],
      [320, 568],
    ] as const;
    const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
    /** An iPhone's safe areas: on its side, the island's side and the other; upright, the top. */
    const iPhoneSafeAreas = (width: number, height: number): typeof NONE =>
      width > height
        ? { top: 0, right: 59, bottom: 21, left: 59 }
        : { top: 59, right: 0, bottom: 34, left: 0 };
    const out: string[] = [];
    for (const [signedIn, safeAreas] of [
      [true, false],
      [true, true],
      [false, true],
    ] as const) {
      const context = await browser.newContext({
        baseURL: ACCOUNTS_URL,
        serviceWorkers: 'block',
        viewport: { width: SIZES[0][0], height: SIZES[0][1] },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent: devices['iPhone 15 Pro Max'].userAgent,
      });
      if (signedIn) {
        await context.addInitScript((held) => {
          localStorage.setItem('snowlight:session', held);
        }, token);
      }
      const page = await context.newPage();
      const cdp = safeAreas ? await context.newCDPSession(page) : null;
      const name = `${signedIn ? 'signed in' : 'signed out'}${safeAreas ? ', safe areas' : ''}`;
      const control = page.getByRole('button', {
        name: signedIn ? 'Account menu for Olivia' : 'Sign up or log in',
      });
      let opened = false;
      for (const [width, height] of SIZES) {
        const insets = safeAreas ? iPhoneSafeAreas(width, height) : NONE;
        await cdp?.send('Emulation.setSafeAreaInsetsOverride', { insets });
        await page.setViewportSize({ width, height });
        if (!opened) {
          await openPage(page, api);
          opened = true;
        }
        await expect(control).toBeVisible({ timeout: 30_000 });
        await page.waitForFunction(
          (want) =>
            ['top', 'right', 'bottom', 'left']
              .map((side) =>
                getComputedStyle(document.documentElement).getPropertyValue(`--inset-${side}`),
              )
              .join(' ') === want,
          `${String(insets.top)}px ${String(insets.right)}px ${String(insets.bottom)}px ${String(insets.left)}px`,
          { polling: 100, timeout: 30_000 },
        );
        const clear = {
          parts: [
            ['.account-button', false],
            ['.account-button .label', true],
            ['h1.wordmark', true],
            ['form.search', false],
            ['.menu-button', false],
          ] as [string, boolean][],
          left: insets.left,
          right: insets.right,
        };
        // Read until two reads a moment apart agree: the strip lays out again after a resize.
        let found = await page.evaluate(offScreen, clear);
        for (let read = 0; read < 40; read += 1) {
          await page.waitForTimeout(150);
          const again = await page.evaluate(offScreen, clear);
          const settled = again.boxes === found.boxes;
          found = again;
          if (settled) break;
        }
        for (const problem of found.problems) {
          out.push(`${name} ${String(width)}×${String(height)}: ${problem}`);
        }
      }
      await context.close();
    }
    expect(out).toEqual([]);
  });
});

const WEB = fileURLToPath(new URL('..', import.meta.url));

/**
 * SYNTHETIC: one made-up Oregon district (4100001) of two schools in Pacific time, as its
 * predictions file says (the state's easternmost zone, Mountain, is not the school's).
 */
const STAMP = { generated_on: '2026-10-14', schools: 2, districts: 1 };
const PACIFIC = 'America/Los_Angeles';

function directoryFiles(data: string): void {
  mkdirSync(path.join(data, 'schools'), { recursive: true });
  writeFileSync(
    path.join(data, 'schools/meta.json'),
    JSON.stringify({
      schema_version: 1,
      generated_on: STAMP.generated_on,
      count: STAMP.schools,
      ids: ['410000100001', '410000100002'],
      names: ['Made-up Elementary', 'Made-up High'],
      districts: { ids: ['4100001'], names: ['Made-up School District'] },
      school_years: { public: '2024-2025', private: '2023-2024' },
    }),
  );
  // The points file (src/data/directory.ts): a header, then 13 bytes a school.
  const points = Buffer.alloc(16 + 13 * STAMP.schools);
  points.write('SLPT', 0, 'latin1');
  points.writeUInt16LE(1, 4);
  points.writeUInt16LE(13, 6);
  points.writeUInt32LE(STAMP.schools, 8);
  points.writeUInt32LE(STAMP.districts, 12);
  for (let i = 0; i < STAMP.schools; i++) {
    points.writeInt32LE(-122_680_000 + i * 10_000, 16 + 13 * i);
    points.writeInt32LE(45_520_000, 16 + 13 * i + 4);
    points.writeUInt32LE(0, 16 + 13 * i + 8);
  }
  writeFileSync(path.join(data, 'schools/points.bin'), points);
  // Each school's own facts (src/data/details-format.ts): one shard and its index.
  mkdirSync(path.join(data, 'schools/details'), { recursive: true });
  const school = (id: string, name: string): unknown[] => [
    ...[id, name, 0, 0, '4100001', 'Made-up School District'],
    ...['1 Made-up St', 'Portland', 'OR', '97201', 'Multnomah County'],
    ...['KG', '12', 300, '5035550100', []],
  ];
  writeFileSync(
    path.join(data, 'schools/details/index.json'),
    JSON.stringify({
      schema_version: 1,
      directory: STAMP,
      shards: 1,
      first_ids: ['410000100001'],
      files: ['0.json'],
    }),
  );
  writeFileSync(
    path.join(data, 'schools/details/0.json'),
    JSON.stringify({
      schema_version: 1,
      directory: STAMP,
      first: 0,
      rows: [school('410000100001', 'Made-up Elementary'), school('410000100002', 'Made-up High')],
    }),
  );
  // A closings file with no school in it: the update time shows.
  mkdirSync(path.join(data, 'live'), { recursive: true });
  writeFileSync(
    path.join(data, 'live/closings.json'),
    JSON.stringify({
      schema_version: 1,
      generated_at: new Date().toISOString().replace(/\.\d+Z$/u, 'Z'),
      directory: STAMP,
      days: [],
    }),
  );
  mkdirSync(path.join(data, 'predictions'), { recursive: true });
  writeFileSync(
    path.join(data, 'predictions/latest.json'),
    JSON.stringify({
      schema_version: 1,
      generated_at: '2026-10-21T06:00:00Z',
      directory: STAMP,
      days: ['2026-10-20', '2026-10-21'],
      districts: [
        {
          district: 0,
          time_zone: PACIFIC,
          neighbors: [],
          days: [{ state: 'no_threat' }, { state: 'no_threat' }],
        },
      ],
    }),
  );
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => {
        resolve(port);
      });
    });
  });
}

test.describe('a build with a directory', () => {
  test.describe.configure({ mode: 'default' });
  let root = '';
  let server: PreviewServer | undefined;
  let site = '';

  test.beforeAll(async () => {
    test.setTimeout(240_000);
    if (test.info().project.name !== 'desktop') return;
    root = mkdtempSync(path.join(tmpdir(), 'snowlight-admin-e2e-'));
    const publicDir = path.join(root, 'public');
    cpSync(path.join(WEB, 'public'), publicDir, {
      recursive: true,
      filter: (source) => !path.relative(path.join(WEB, 'public'), source).startsWith('data'),
    });
    directoryFiles(path.join(publicDir, 'data'));
    const before = process.env.VITE_API_ROOT;
    process.env.VITE_API_ROOT = ACCOUNTS_API;
    try {
      await build({
        root: WEB,
        publicDir,
        cacheDir: path.join(root, 'vite-cache'),
        logLevel: 'warn',
        build: { outDir: path.join(root, 'site'), emptyOutDir: true },
      });
    } finally {
      if (before === undefined) delete process.env.VITE_API_ROOT;
      else process.env.VITE_API_ROOT = before;
    }
    const port = await freePort();
    server = await preview({
      root: WEB,
      logLevel: 'warn',
      build: { outDir: path.join(root, 'site') },
      preview: { host: '127.0.0.1', port, strictPort: true },
    });
    site = `http://127.0.0.1:${String(port)}/`;
  });

  test.afterAll(async () => {
    await server?.close();
    if (root !== '') rmSync(root, { recursive: true, force: true });
  });

  /** A made-up person signed in on a page of the site with a made-up school's panel open. */
  async function schoolBehind(
    browser: Browser,
    options: Parameters<Browser['newContext']>[0] = {},
    before: (context: BrowserContext) => Promise<void> = () => Promise.resolve(),
  ): Promise<Page> {
    test.skip(test.info().project.name !== 'desktop', 'sets its own screens; runs once');
    const api = new StubApi();
    const jo = await stubUser({
      id: 'u9',
      name: 'Jo',
      email: 'jo@example.com',
      username: 'jo_snow',
      schools: [{ id: '410000100002', name: 'Made-up High' }],
    });
    api.users.push(jo);
    const token = jo.id.padEnd(43, 'x');
    api.sessions.set(token, jo.id);
    const context = await browser.newContext({ serviceWorkers: 'block', ...options });
    await context.addInitScript((held) => {
      localStorage.setItem('snowlight:session', held);
    }, token);
    await before(context);
    const page = await context.newPage();
    await api.attach(page);
    await page.goto(`${site}?school=410000100001`);
    await expect(page.locator('aside.detail h2')).toHaveText('Made-up Elementary', {
      timeout: 20_000,
    });
    await expect(page.getByRole('button', { name: 'Account menu for Jo' })).toBeVisible({
      timeout: 20_000,
    });
    return page;
  }

  const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

  /** Takes a phone's sheet up to its full height, and waits for it to rest there. */
  async function sheetUp(page: Page): Promise<void> {
    await page.locator('aside.detail .grip').click();
    await expect
      .poll(async () => (await page.locator('aside.detail').boundingBox())?.y ?? 999)
      .toBeLessThan(140);
  }

  test('on a phone the account menu opens over a school’s sheet at its full height', async ({
    browser,
  }) => {
    const page = await schoolBehind(browser, PHONE);
    await sheetUp(page);
    await page.getByRole('button', { name: 'Account menu for Jo' }).tap();
    for (const item of await page.getByRole('menuitem').all()) {
      await item.tap({ trial: true, timeout: 5_000 });
    }
    await page.getByRole('menuitem', { name: 'Settings' }).tap({ timeout: 5_000 });
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    await page.context().close();
  });

  test('on a phone the notifications offer after a pin opens over the school’s sheet', async ({
    browser,
  }) => {
    const page = await schoolBehind(browser, PHONE, (context) =>
      context.addInitScript(() => {
        // Headless Chromium answers "denied" without asking; one never asked says "default".
        Object.defineProperty(Notification, 'permission', {
          configurable: true,
          get: () => 'default',
        });
      }),
    );
    await sheetUp(page);
    await page.locator('aside.detail').getByRole('button', { name: copy.actions.pin }).tap();
    await page.getByRole('button', { name: 'Turn on notifications' }).tap({
      trial: true,
      timeout: 10_000,
    });
    await page.getByRole('button', { name: 'Not now' }).tap({ timeout: 5_000 });
    await expect(page.getByRole('button', { name: 'Turn on notifications' })).toHaveCount(0);
    await page.context().close();
  });

  /** Notifications as in a browser that was never asked: headless Chromium answers "denied". */
  const neverAsked = (context: BrowserContext): Promise<void> =>
    context.addInitScript(() => {
      Object.defineProperty(Notification, 'permission', {
        configurable: true,
        get: () => 'default',
      });
    });

  test('on a phone no cut piece of the update time shows beside the account menu or the offer', async ({
    browser,
  }) => {
    const page = await schoolBehind(browser, PHONE, neverAsked);
    const time = page.locator('.updated');
    const account = page.getByRole('button', { name: 'Account menu for Jo' });
    await expect(time).toHaveCSS('opacity', '1', { timeout: 20_000 });
    await account.tap();
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    await expect(time).toHaveCSS('opacity', '0');
    await account.tap();
    await expect(time).toHaveCSS('opacity', '1');
    await page.locator('aside.detail').getByRole('button', { name: copy.actions.pin }).tap();
    await expect(page.getByTestId('notify-offer')).toBeVisible({ timeout: 10_000 });
    await expect(time).toHaveCSS('opacity', '0');
    await page.context().close();
  });

  for (const width of [320, 260]) {
    test(`at ${String(width)} px wide the offer and the panel's buttons keep all their words`, async ({
      browser,
    }) => {
      const page = await schoolBehind(
        browser,
        { ...PHONE, viewport: { width, height: 640 } },
        async (context) => {
          await neverAsked(context);
          // The words before the site's own font is in: a little wider.
          await context.route('**/*.woff2', (route) => route.abort());
        },
      );
      const pin = page.locator('aside.detail').getByRole('button', { name: copy.actions.pin });
      const inside = await pin.evaluate((node) => {
        const words = document.createRange();
        words.selectNodeContents(node);
        const [ink, pill] = [words.getBoundingClientRect(), node.getBoundingClientRect()];
        return ink.left >= pill.left && ink.right <= pill.right;
      });
      expect(inside).toBe(true);
      await pin.press('Enter');
      const offer = page.getByTestId('notify-offer');
      await expect(offer).toBeVisible({ timeout: 10_000 });
      const box = await offer.boundingBox();
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
      await page.context().close();
    });
  }

  test('Settings opens on its choices, with no field that brings a phone’s keyboard up', async ({
    browser,
  }) => {
    const page = await schoolBehind(browser, PHONE);
    await page.getByRole('button', { name: 'Account menu for Jo' }).tap();
    await page.getByRole('menuitem', { name: 'Settings' }).tap();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await expect(settings).toBeVisible();
    await expect.poll(() => focusInSheet(page)).toBe(true);
    await expect(settings.getByLabel('Name', { exact: true })).not.toBeFocused();
    await page.context().close();
  });

  test('Escape on a school gives the keyboard to the map', async ({ browser }) => {
    const page = await schoolBehind(browser);
    // The map takes no focus until it has drawn: the still picture stands in for it till then.
    await expect(page.locator('svg.still')).toHaveCount(0, { timeout: 30_000 });
    await page.locator('aside.detail').getByRole('button', { name: copy.actions.pin }).focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('aside.detail')).toHaveCount(0);
    await expect(page.locator('.maplibregl-canvas')).toBeFocused();
    await page.context().close();
  });

  /** Escape closes the account sheet alone: the school behind it stays, the focus on `back`. */
  async function escapeClosesSheet(page: Page, back: Locator): Promise<void> {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('aside.detail')).toBeVisible();
    expect(addressOf(page.url()).get('school')).toBe('410000100001');
    await expect(back).toBeFocused();
  }

  /** Whether the focus is on the open account sheet or on something in it. */
  const focusInSheet = (page: Page): Promise<boolean> =>
    page.evaluate(
      () => document.querySelector('.sheet')?.contains(document.activeElement) === true,
    );

  test('My schools and Settings keep the keyboard, and Escape closes them alone', async ({
    browser,
  }) => {
    const page = await schoolBehind(browser);
    const account = page.getByRole('button', { name: 'Account menu for Jo' });
    const sheet = page.getByRole('dialog');

    await account.click();
    await page.getByRole('menuitem', { name: 'My schools' }).click();
    await expect(sheet).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => focusInSheet(page)).toBe(true);
    for (const key of ['Shift+Tab', 'Tab', 'Tab', 'Tab', 'Tab']) {
      await page.keyboard.press(key);
      expect(await focusInSheet(page)).toBe(true);
    }
    await escapeClosesSheet(page, account);

    // A school removed takes its button with it: the focus stays in the sheet.
    await account.click();
    await page.getByRole('menuitem', { name: 'My schools' }).click();
    await sheet.getByRole('button', { name: 'Remove' }).click();
    await expect(sheet.getByRole('button', { name: 'Remove' })).toHaveCount(0);
    await expect.poll(() => focusInSheet(page)).toBe(true);
    await escapeClosesSheet(page, account);

    // A name saved takes its Save button with it, and a screen reader is told.
    await account.click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await sheet.getByLabel('Name', { exact: true }).fill('Jo Snow');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet.getByRole('status').filter({ hasText: 'Saved' })).toHaveCount(1);
    await expect.poll(() => focusInSheet(page)).toBe(true);
    await escapeClosesSheet(page, page.getByRole('button', { name: 'Account menu for Jo Snow' }));
    await page.context().close();
  });

  test('log in and sign up keep the keyboard, and Escape closes them alone', async ({
    browser,
  }) => {
    const page = await schoolBehind(browser);
    await page.getByRole('button', { name: 'Account menu for Jo' }).click();
    await page.getByRole('menuitem', { name: 'Log out' }).click();
    const control = page.getByRole('button', { name: 'Sign up or log in' });
    const sheet = page.getByRole('dialog');

    // A password refused after a press on Log in, which cannot be pressed while it waits.
    await control.click();
    await sheet.getByLabel('Username or email').fill('jo_snow');
    await sheet.getByLabel('Password').fill('not the password');
    await sheet.getByRole('button', { name: 'Log in' }).click();
    await expect(sheet.getByRole('alert')).toBeVisible();
    await expect.poll(() => focusInSheet(page)).toBe(true);
    await escapeClosesSheet(page, control);

    // The other form takes the place of the link pressed.
    await control.click();
    await sheet.getByRole('button', { name: 'New here? Sign up' }).click();
    await expect(sheet.getByLabel('Name', { exact: true })).toBeFocused();
    await escapeClosesSheet(page, control);
    await page.context().close();
  });

  test('a page opened from Settings or the menu keeps the keyboard, and Escape closes it alone', async ({
    browser,
  }) => {
    const page = await schoolBehind(browser);
    const legal = page.locator('div.legal');
    const behind = (): Promise<boolean> =>
      page.evaluate(
        () => document.querySelector('main.stage')?.contains(document.activeElement) === true,
      );

    // From the menu, over the school.
    const menu = page.getByRole('button', { name: copy.menu.label, exact: true });
    await menu.click();
    await page.locator('aside.menu').getByRole('button', { name: copy.nav.about }).click();
    await page.locator('aside.menu').getByRole('link', { name: 'Privacy policy' }).click();
    await expect(legal.getByRole('heading', { level: 1 })).toBeFocused();
    for (let press = 0; press < 3; press += 1) {
      await page.keyboard.press('Tab');
      expect(await behind()).toBe(false);
    }
    await page.keyboard.press('Escape');
    await expect(legal).toHaveCount(0);
    await expect(page.locator('aside.detail')).toBeVisible();
    expect(addressOf(page.url()).get('school')).toBe('410000100001');
    await expect(menu).toBeFocused();

    // From Settings, over Settings: one Escape for each, the top one first.
    const account = page.getByRole('button', { name: 'Account menu for Jo' });
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await account.click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    for (const name of ['Privacy policy', 'Terms of use']) {
      const link = settings.getByRole('link', { name });
      await link.click();
      await expect(legal.getByRole('heading', { level: 1 })).toBeFocused();
      for (let press = 0; press < 3; press += 1) {
        await page.keyboard.press('Tab');
        expect(await behind()).toBe(false);
      }
      await page.keyboard.press('Escape');
      await expect(legal).toHaveCount(0);
      await expect(settings).toBeVisible();
      await expect(link).toBeFocused();
    }
    await escapeClosesSheet(page, account);
    await page.context().close();
  });

  test('the keys that scroll a page scroll a panel that has just taken the focus', async ({
    browser,
  }) => {
    const page = await schoolBehind(browser, { viewport: { width: 1280, height: 420 } });
    const panel = page.locator('aside.detail');
    const top = (): Promise<number> => panel.locator('.body').evaluate((body) => body.scrollTop);
    // As the page gives it the focus after a pick (this build has no search to pick in).
    await panel.focus();
    for (const [down, up] of [
      ['ArrowDown', 'ArrowUp'],
      ['PageDown', 'PageUp'],
      ['Space', 'Shift+Space'],
      ['End', 'Home'],
    ] as const) {
      await page.keyboard.press(down);
      await expect.poll(top, down).toBeGreaterThan(0);
      await page.keyboard.press(up);
      await expect.poll(top, up).toBe(0);
    }
    await page.context().close();

    // On a phone a sheet half up scrolls nothing; at its full height it does.
    const phone = await schoolBehind(browser, { ...PHONE, viewport: { width: 390, height: 500 } });
    const sheet = phone.locator('aside.detail');
    const scrolled = (): Promise<number> =>
      sheet.locator('.body').evaluate((body) => body.scrollTop);
    await sheet.focus();
    await phone.keyboard.press('PageDown');
    await phone.waitForTimeout(300);
    expect(await scrolled()).toBe(0);
    await sheetUp(phone);
    await sheet.focus();
    await phone.keyboard.press('PageDown');
    await expect.poll(scrolled).toBeGreaterThan(0);
    await phone.context().close();
  });

  for (const colorScheme of ['dark', 'light'] as const) {
    test(`a ${colorScheme} contrast theme still shows the marks, the switches and what is chosen`, async ({
      browser,
    }) => {
      const page = await schoolBehind(browser, { forcedColors: 'active', colorScheme }, (context) =>
        context.addInitScript(() => {
          Object.defineProperty(Notification, 'permission', {
            configurable: true,
            get: () => 'default',
          });
        }),
      );
      /** Whether `selector`'s fill, or its `pseudo`'s, stands out from the theme's page color. */
      const drawn = (selector: string, pseudo?: string): Promise<boolean> =>
        page
          .locator(selector)
          .first()
          .evaluate((node, part) => {
            const probe = document.createElement('i');
            probe.style.backgroundColor = 'Canvas';
            document.body.append(probe);
            const canvas = getComputedStyle(probe).backgroundColor;
            probe.remove();
            const own = getComputedStyle(node, part);
            const opaque = !/^rgba\(.*, 0\)$/u.test(own.backgroundColor);
            return (opaque && own.backgroundColor !== canvas) || own.backgroundImage !== 'none';
          }, pseudo);
      // The key's marks, each drawn as its light is; Delayed is a ring.
      for (const status of ['closed', 'remote', 'early-dismissal']) {
        expect(await drawn(`.legend .glyph.is-${status}`), status).toBe(true);
      }
      expect(
        await page
          .locator('.legend .glyph.is-delayed')
          .evaluate((node) => getComputedStyle(node).boxShadow),
      ).not.toBe('none');
      // The menu button's lines, and the mode shown.
      expect(await drawn('.menu-lines', '::before')).toBe(true);
      expect(await drawn('.mode[aria-checked="true"]')).toBe(true);
      expect(await drawn('.mode[aria-checked="false"]')).toBe(false);
      // The menu's pick.
      await page.getByRole('button', { name: copy.menu.label, exact: true }).click();
      const outline = (picked: boolean): Promise<string> =>
        page
          .locator(
            picked
              ? 'aside.menu label.item:has(input[type="radio"]:checked)'
              : 'aside.menu label.item:has(input[type="radio"]:not(:checked))',
          )
          .first()
          .evaluate((node) => getComputedStyle(node).outlineStyle);
      expect(await outline(true)).toBe('solid');
      expect(await outline(false)).toBe('none');
      // The ticks beside Public and Private, in the theme's ink.
      expect(
        await page
          .locator('aside.menu .tick')
          .first()
          .evaluate(
            (node) => getComputedStyle(node).stroke === getComputedStyle(document.body).color,
          ),
      ).toBe(true);
      await page.keyboard.press('Escape');
      // A switch's track, by its border, and its knob; on, its track is filled.
      await page.getByRole('button', { name: 'Account menu for Jo' }).click();
      await page.getByRole('menuitem', { name: 'Settings' }).click();
      const toggle = page.getByRole('switch', { name: 'Notifications on this device' });
      await expect(toggle).toBeVisible();
      expect(await toggle.evaluate((node) => getComputedStyle(node).borderTopStyle)).toBe('solid');
      expect(await drawn('.sheet .switch', '::after')).toBe(true);
      expect(await drawn('.sheet .switch')).toBe(false);
      await page.context().close();
    });
  }

  /** Logs the admin in on the site at `at` (its clock runs on from there) and opens Statuses. */
  async function openStatuses(page: Page, api: StubApi, at: string): Promise<void> {
    test.skip(test.info().project.name !== 'desktop', 'one screen is enough for the admin form');
    api.users.push(await adminUser());
    await page.clock.install({ time: new Date(at) });
    await api.attach(page);
    await page.goto(`${site}?admin`);
    await page.getByRole('button', { name: 'Sign up or log in' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Username or email').fill('Olivia');
    await sheet.getByLabel('Password').fill(PASSWORD);
    await sheet.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('tab', { name: 'Statuses' }).click();
    await page.getByRole('searchbox', { name: 'Find a school or district' }).fill('4100001');
    await page.getByRole('button', { name: 'District 4100001' }).click();
  }

  test('the admin sets a manual status in the school’s own zone, with its dates', async ({
    page,
  }) => {
    const api = new StubApi();
    // 10:00 AM Tuesday in Portland: 1:00 PM in Denver, the state's easternmost zone.
    await openStatuses(page, api, '2026-10-20T17:00:00Z');
    await page.getByLabel('Delayed').check();
    await page.getByLabel('Minutes late').fill('90');
    await page.getByLabel('Note, only admins see it').fill('Called the office');
    // Before 3 PM in the school's zone: today, with its date.
    const tue = format.day('2026-10-20');
    const wed = format.day('2026-10-21');
    await expect(page.getByLabel(`Today (${tue})`, { exact: true })).toBeChecked();
    await expect(page.getByLabel(`Tomorrow (${wed})`, { exact: true })).not.toBeChecked();
    await page.getByLabel(`Today and tomorrow (${tue} and ${wed})`, { exact: true }).check();
    await page.getByRole('button', { name: 'Set status' }).click();

    await expect(page.getByRole('cell', { name: 'Delayed 90 minutes' })).toBeVisible();
    await expect(page.getByText('Waiting to publish')).toHaveCount(2);
    expect(api.overrides[0]).toMatchObject({
      scope: 'district',
      id: '4100001',
      status: 'delayed',
      minutes: 90,
      note: 'Called the office',
      days: ['2026-10-20', '2026-10-21'],
      time_zone: PACIFIC,
    });
    expect(api.overrides[0]).not.toHaveProperty('expires_at');

    await page.getByRole('button', { name: 'Back to the map' }).click();
    await expect(page.getByRole('heading', { name: 'Admin' })).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('admin')).toBe(false);
  });

  /** Logs the admin in on the site and opens the Competitor tab, the scoreboard answered by `answer`. */
  async function openCompetitor(
    page: Page,
    api: StubApi,
    answer: (route: Route) => Promise<void>,
  ): Promise<void> {
    test.skip(test.info().project.name !== 'desktop', 'one screen is enough for the admin view');
    api.users.push(await adminUser());
    await api.attach(page);
    await page.route('**/competitor/scoreboard.json', answer);
    await page.goto(`${site}?admin`);
    await page.getByRole('button', { name: 'Sign up or log in' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Username or email').fill('Olivia');
    await sheet.getByLabel('Password').fill(PASSWORD);
    await sheet.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('tab', { name: 'Competitor' }).click();
  }

  test('the admin reads the competitor scoreboard: who is ahead, by what, where and on which days', async ({
    page,
  }) => {
    // SYNTHETIC: made-up rows scored by the pipeline's own scorer (snowlight.competitor.score).
    const body = readFileSync(path.join(WEB, 'e2e/fixtures/competitor-scoreboard.json'), 'utf8');
    await openCompetitor(page, new StubApi(), (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body }),
    );
    const headline = page.getByTestId('competitor-headline');
    const lead = headline.locator('.tile').first();
    const copy = adminCopy.competitor;
    // The tab opens on the winter-weather board, the question our chance answers, each board
    // with a line saying what it counts and the scores' rows defined under their table.
    const winter = page.getByRole('button', { name: copy.live_winter, exact: true });
    await expect(winter).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('competitor-counts')).toHaveText(copy.counts.live_winter);
    await expect(page.getByTestId('competitor-rows-rule')).toHaveText(copy.rowsRule);
    // The board of every closing is one click away.
    await page.getByRole('button', { name: copy.live, exact: true }).click();
    await expect(winter).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('competitor-counts')).toHaveText(copy.counts.live);
    // The made-up board's gap has a 95% range that holds 0: no side is named ahead, and the
    // side whose score is lower is said beside it.
    await expect(lead.locator('.value')).toHaveText('Not clear');
    await expect(lead.locator('.label')).toHaveText(
      'Ahead: the competitor scores lower, but the 95% range holds 0',
    );
    const liveShare = await headline.locator('.tile').last().locator('.value').textContent();
    await expect(headline.getByText('0.1524')).toBeVisible();
    await expect(headline.getByText('0.0863')).toBeVisible();
    await expect(page.getByTestId('competitor-scores').getByRole('row')).toHaveCount(8);
    const breakdown = page.getByTestId('competitor-breakdown');
    await expect(breakdown.getByRole('rowheader', { name: 'No winter alert' })).toBeVisible();
    await page.getByTestId('competitor-split').selectOption('region');
    // Nothing closed in the upper midwest's rows: neither side is called ahead there.
    await expect(
      breakdown
        .getByRole('row', { name: /Upper midwest/u })
        .getByRole('cell')
        .last(),
    ).toHaveText('No closings');
    await page.getByTestId('competitor-split').selectOption('state');
    await expect(breakdown.getByRole('rowheader', { name: 'CO' })).toBeVisible();
    await expect(page.getByTestId('competitor-calibration-title')).toHaveText(
      'Calibration, school-days',
    );
    // Each side's weight, mean chance and share closed per tenth.
    await expect(page.getByTestId('competitor-calibration').locator('thead th')).toHaveCount(7);
    const daily = page.getByTestId('competitor-days');
    await expect(daily.getByRole('row')).toHaveCount(3);
    // Each day's lower score is marked: both days had closings and a gap past a tie.
    await expect(daily.locator('td.best')).toHaveCount(2);
    await expect(page.getByTestId('competitor-zips')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Snowlight’s worst misses' })).toBeVisible();
    await page.getByLabel('Counted by').selectOption('zip_day');
    await expect(headline.getByText('ZIP code days')).toBeVisible();
    await expect(page.getByTestId('competitor-calibration-title')).toHaveText(
      'Calibration, ZIP code days',
    );
    await winter.click();
    // The winter board drops the delay on a day neither side saw winter weather.
    await expect(headline.locator('.tile').last().locator('.value')).not.toHaveText(
      liveShare ?? '',
    );
    await expect(page.getByTestId('competitor-archive-rule')).toHaveCount(0);
    await page.getByRole('button', { name: copy.backtest, exact: true }).click();
    await expect(page.getByTestId('competitor-counts')).toHaveText(copy.counts.backtest);
    // As in the real archive, the units can disagree: the competitor ahead by ZIP code days,
    // Snowlight by school-days.
    await expect(lead.locator('.label')).toHaveText(
      'Ahead: the competitor scores lower, but the 95% range holds 0',
    );
    await page.getByLabel('Counted by').selectOption('school_day');
    await expect(lead.locator('.value')).toHaveText('Not clear');
    await expect(lead.locator('.label')).toHaveText(
      'Ahead: Snowlight scores lower, but the 95% range holds 0',
    );
    await expect(page.getByTestId('competitor-archive-rule')).toBeVisible();
    // The archive's board holds aggregate scores only: no ZIP code day of any district.
    await expect(page.getByRole('heading', { name: 'Snowlight’s worst misses' })).toHaveCount(0);
    // Each past winter beside what its fit was trained on; the thin one is flagged.
    await page.getByTestId('competitor-split').selectOption('season');
    await expect(page.getByTestId('competitor-folds')).toBeVisible();
    await expect(breakdown.getByRole('rowheader', { name: '2020-21, Thin fit' })).toBeVisible();
    await expect(breakdown.getByRole('rowheader', { name: '2023-24', exact: true })).toBeVisible();
    await expect(
      breakdown
        .getByRole('row', { name: /2020-21/u })
        .getByRole('cell')
        .first(),
    ).toHaveText('507');
  });

  /**
   * The trial key of the admin's scoreboard in five states, as the score run writes them under
   * stage 3 (SYNTHETIC: made-up states, rows and scores, in the pipeline's shapes): `empty` the
   * day after the trial began, no row scored; `before` a month on, the rule not met yet, the
   * trial would serve in Missouri alone; `held` with the rule met and the fair board not agreeing
   * yet; `after` the switch, serving there alone; `unsure` after it too, with a newest issue that
   * did not serve the trial.
   */
  type When = 'empty' | 'before' | 'held' | 'after' | 'unsure';
  function trialKey(when: When): Record<string, unknown> {
    const full = (
      JSON.parse(
        readFileSync(path.join(WEB, 'src/admin/tests/fixtures/competitor-trial.json'), 'utf8'),
      ) as { trial: Record<string, unknown> }
    ).trial;
    const line = (name: string, met: boolean, value: unknown, need: unknown = 'x') => ({
      name,
      met,
      value,
      need,
    });
    const kept = {
      WA: {
        active: 60,
        at_a: 60,
        inside: 0,
        why: '2 alert days of 3',
        days: 2,
        neff: 12,
        key: -1.8,
      },
      KY: {
        active: 80,
        at_a: 80,
        inside: 0,
        why: 'advisory_mean 1.19 > 1 and > A 0.35',
        days: 4,
        neff: 31.5,
        key: 0.3,
      },
      NY: {
        active: 50,
        at_a: 50,
        inside: 0,
        why: 'key +1.24 over +1.0',
        days: 6,
        neff: 52,
        key: 1.24,
      },
    };
    if (when === 'held') {
      // The rule met in full, and the fair board on 3 of the 5 storms it needs.
      return {
        ...trialKey('before'),
        checked_through: '2027-02-10',
        rule: full.rule,
        fair_key: { storms: 3, need_storms: 5, gain: 0.0181, low: -0.0104, agrees: false },
        held_back: '2027-02-08',
      };
    }
    if (when === 'unsure') {
      const where = trialKey('before').where as Record<string, unknown>;
      return {
        ...trialKey('after'),
        serving: 'A',
        serving_why: 'parity: only 3 compared issues',
        where: { ...where, day: '2027-03-19' },
      };
    }
    const mo = { active: 140, at_a: 3, inside: 3, why: 'serves', days: 5, neff: 44.3, key: -0.42 };
    // A and C on the rule's rows: the trial ahead on 7 measures, not on calls at 99% or more.
    const sideA = (brier: number) => ({
      auc: 0.81,
      brier,
      ece: 0.11,
      fa_at_a_recall: 140,
      log_loss: 0.61,
      prec50: 0.74,
      prec90: 0.8,
      prec99: 0.95,
    });
    const sideC = (brier: number) => ({
      auc: 0.85,
      brier,
      ece: 0.07,
      fa_at_a_recall: 120,
      log_loss: 0.5,
      prec50: 0.77,
      prec90: 0.92,
      prec99: 0.93,
    });
    const compared = (day: string, issue: string) => ({
      day,
      issue,
      verdict: 'compared',
      faults: 0,
    });
    if (when === 'empty') {
      return {
        start: '2026-12-10T03:00:00Z',
        since: '2026-12-10T03:00:00Z',
        checked_through: '2026-12-10',
        rows: 0,
        closed_district_days: 0,
        closing_storms: [],
        mo_closing_storms: [],
        board: { rows: 0 },
        rule: [
          line('closing_storms', false, 0, 8),
          line('closed_district_days', false, 0, 300),
          line('mo_closing_storms', false, 0, 2),
          line('measures', false, { beats: 0, blocks: [] }),
          line('gain_storms', false, null),
          line('gain_days', false, null),
          line('missouri', false, [null, null]),
          line('last6', false, [null, null]),
        ],
        served: 'A',
        serving: 'A',
        serving_why: 'switch.json says A',
        kill_switch: 'auto',
        history: [],
        note: null,
        hold: null,
        gave_up: [],
        parity: {
          verdicts: [
            compared('2026-12-11', 'morning'),
            compared('2026-12-11', 'evening'),
            compared('2026-12-10', 'morning'),
            compared('2026-12-10', 'evening'),
          ],
          counts: { compared: 4 },
          causes: {},
          faults: [],
        },
        // The newest pass's dry plan: no in-season fit yet (no row is labeled), so every state
        // is kept, with no alert days, effective count or key to show.
        where: {
          day: '2026-12-11',
          issue: 'morning',
          served: 'A',
          at_a: 240,
          rows: 240,
          states: Object.fromEntries(
            Object.entries({ MO: 140, KY: 80, WA: 20 }).map(([state, active]) => [
              state,
              {
                active,
                at_a: active,
                inside: 0,
                why: 'no in-season fit',
                days: null,
                neff: null,
                key: null,
              },
            ]),
          ),
        },
        served_share: { states: [], rows: 0, row_share: null, school_share: null },
      };
    }
    const storms = (full.closing_storms as string[]).slice(0, when === 'before' ? 6 : 16);
    const before = when === 'before';
    return {
      ...full,
      checked_through: before ? '2027-01-08' : full.checked_through,
      rows: before ? 980 : full.rows,
      schools: before ? 2904.5 : full.schools,
      closed_district_days: before ? 341 : full.closed_district_days,
      closing_storms: storms,
      mo_closing_storms: before ? ['ohio_valley:2026-12-23'] : full.mo_closing_storms,
      measures: before
        ? {
            A: { ...sideA(0.191), calls50: 1500, calls90: 800, calls99: 300 },
            C: { ...sideC(0.172), calls50: 1490, calls90: 640, calls99: 90 },
          }
        : full.measures,
      verdicts: before
        ? {
            auc: 'pass',
            brier: 'pass',
            ece: 'pass',
            fa_at_a_recall: 'pass',
            log_loss: 'pass',
            prec50: 'pass',
            prec90: 'pass',
            prec99: 'block',
          }
        : full.verdicts,
      gain: before
        ? { value: 0.019, storms90: [0.0121, 0.0291], days90: [-0.0013, 0.0302], reps: 1000 }
        : full.gain,
      missouri: before
        ? { rows: 90, closed_district_days: 28, closing_storms: 1, A: 0.2204, C: 0.2012 }
        : full.missouri,
      last6: before ? { storms, A: 0.191, C: 0.172 } : full.last6,
      board: before ? { rows: 0 } : full.board,
      rule: before
        ? [
            line('closing_storms', false, 6, 8),
            line('closed_district_days', true, 341, 300),
            line('mo_closing_storms', false, 1, 2),
            line('measures', false, { beats: 7, blocks: ['prec99'] }),
            line('gain_storms', true, 0.0121),
            line('gain_days', false, -0.0013),
            line('missouri', true, [0.2204, 0.2012]),
            line('last6', true, [0.191, 0.172]),
          ]
        : full.rule,
      served: before ? 'A' : 'C',
      serving: before ? 'A' : 'C',
      serving_why: before ? 'switch.json says A' : null,
      since: before ? full.start : full.since,
      history: before ? [] : full.history,
      note: null,
      parity: {
        verdicts: (before ? ['2027-01-11', '2027-01-08'] : ['2027-03-19', '2027-03-18']).flatMap(
          (day) => [compared(day, 'morning'), compared(day, 'evening')],
        ),
        counts: { compared: 4 },
        causes: {},
        faults: [],
      },
      where: {
        day: before ? '2027-01-11' : '2027-03-19',
        issue: 'morning',
        served: before ? 'A' : 'C',
        at_a: 193,
        rows: 330,
        states: { MO: mo, ...kept },
      },
      // Missouri alone would serve, and no finished day is past the checked-through day here, so
      // its rows and Brier scores are the rule's Missouri row's (90 of 980 rows before, 184 of
      // 1,840 after).
      served_share: {
        states: ['MO'],
        rows: before ? 90 : 184,
        row_share: before ? 0.0918 : 0.1,
        school_share: before ? 0.1012 : 0.1036,
        measures: {
          A: sideA(0.2204),
          C: { ...sideC(before ? 0.2012 : 0.1912), prec99: 0.97 },
        },
      },
      moved_last6: before
        ? {
            rows: 410,
            under_a: { rows: 410, differ: 380, storms: 6 },
            under_c: { rows: 0, moved: 0, storms: 0 },
          }
        : {
            rows: 420,
            under_a: { rows: 250, differ: 236, storms: 3 },
            under_c: { rows: 170, moved: 41, storms: 2 },
          },
    };
  }

  for (const when of ['empty', 'before', 'held', 'after', 'unsure'] as const) {
    const named = {
      empty: 'before a row is scored',
      before: 'before a switch, where it would be shown in one state',
      held: 'with a switch the fair board holds back',
      after: 'after a switch, shown in one state',
      unsure: 'after a switch the newest issue did not follow',
    }[when];
    test(`the test version’s section ${named} says only what is true there`, async ({
      browser,
    }) => {
      // A teammate read the first days as the test version doing badly: every rule line said "Not
      // met" with nothing counted, under a big A. With stage 3 the section also says where the
      // newest issue showed the test version, or would have, and the rule's measures on those
      // states sit between the switch and the rule: "Off" names the rule over the whole country.
      // The page says on or off only where the switch and the newest issue agree.
      // With SNOWLIGHT_TRIAL_SHOTS set, the section as shown.
      test.skip(test.info().project.name !== 'desktop', 'one screen is enough for the admin view');
      const board = JSON.parse(
        readFileSync(path.join(WEB, 'e2e/fixtures/competitor-scoreboard.json'), 'utf8'),
      ) as Record<string, unknown>;
      const body = JSON.stringify({ ...board, trial: trialKey(when) });
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        deviceScaleFactor: 2,
      });
      const page = await context.newPage();
      await openCompetitor(page, new StubApi(), (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body }),
      );
      const copy = adminCopy.competitor.trial;
      const section = page.getByTestId('competitor-trial');
      await expect(section).toBeVisible({ timeout: 30_000 });
      // The section's first tile, as it was before it had a test id of its own.
      const tile = section.locator('.tiles .tile').first();
      const site = 'The test version on the public site';
      const [value, label] = {
        empty: ['Off', `${site}, until the rule is met over the whole country`],
        before: ['Off', `${site}, until the rule is met over the whole country`],
        held: ['Off', site],
        after: ['On', `${site}, in the states that pass its checks`],
        unsure: ['Can’t tell', site],
      }[when];
      await expect(tile.locator('.value')).toHaveText(value ?? '');
      await expect(tile.locator('.label')).toHaveText(label ?? '');
      const unsure = section.getByTestId('competitor-trial-unsure');
      if (when === 'unsure') {
        await expect(unsure).toHaveText(
          'The switch is on. The newest issue showed the site’s usual chance only.',
        );
        await expect(section.getByTestId('competitor-trial-why')).toHaveText(
          `${copy.servingWhy}: Only 3 compared issues`,
        );
      } else await expect(unsure).toHaveCount(0);
      const states = section.getByTestId('competitor-trial-rule').locator('tbody tr td:last-child');
      const title = section.getByTestId('competitor-trial-where-title');
      const where = section.getByTestId('competitor-trial-where');
      if (when === 'empty') {
        await expect(states).toHaveText(Array<string>(8).fill('Nothing counted yet'));
        await expect(section).not.toContainText(copy.notMet);
        await expect(section).toContainText(copy.none);
        await expect(title).toHaveText(copy.where.titleWould);
        await expect(section.getByTestId('competitor-trial-no-share')).toHaveText(
          copy.where.noShareWould,
        );
        await expect(where).not.toContainText(copy.where.would);
      } else if (when === 'before') {
        await expect(states).toHaveText([
          copy.notMet,
          copy.met,
          copy.notMet,
          copy.notMet,
          copy.met,
          copy.notMet,
          copy.met,
          copy.met,
        ]);
        await expect(section).not.toContainText(copy.nothingYet);
        await expect(title).toHaveText(copy.where.titleWould);
        await expect(where.locator('tbody tr').first()).toContainText(copy.where.would);
        await expect(section.getByTestId('competitor-trial-moved')).toHaveCount(0);
        await expect(section.getByTestId('competitor-trial-stage')).toHaveCount(0);
        await expect(section).not.toContainText(copy.key.title);
      } else if (when === 'held') {
        await expect(states).toHaveText(Array<string>(8).fill(copy.met));
        await expect(section.getByTestId('competitor-trial-held-back')).toContainText(
          'The rule is met, the fair board does not agree yet. Nothing switches.',
        );
        const key = section.getByTestId('competitor-trial-key').locator('tbody tr');
        await expect(key.nth(0).locator('td')).toHaveText(['3', '5', copy.notMet]);
        await expect(key.nth(1).locator('td').last()).toHaveText(copy.notMet);
        await expect(section.getByTestId('competitor-trial-stage')).toHaveCount(0);
      } else if (when === 'unsure') {
        await expect(section.getByTestId('competitor-trial-stage')).toHaveText(copy.ruleMet);
        await expect(title).toHaveText(copy.where.titleWould);
        await expect(section).not.toContainText(copy.where.titleServes);
      } else {
        await expect(states).toHaveText(Array<string>(8).fill(copy.met));
        await expect(section.getByTestId('competitor-trial-stage')).toHaveText(copy.ruleMet);
        await expect(title).toHaveText(copy.where.titleServes);
        await expect(where.locator('tbody tr').first()).toContainText(copy.where.serves);
        await expect(section.getByTestId('competitor-trial-where-block')).not.toContainText(
          /\bwould\b/iu,
        );
      }
      const shots = process.env.SNOWLIGHT_TRIAL_SHOTS ?? '';
      if (shots !== '') {
        mkdirSync(shots, { recursive: true });
        // The admin view scrolls in its own box: let the section draw whole, as the Competitor
        // tab's own shots do, in a viewport tall enough to hold it.
        await page.setViewportSize({ width: 1280, height: 6_000 });
        await page.evaluate(() => {
          const inner = document.querySelector('.admin .body');
          if (inner instanceof HTMLElement) inner.style.overflow = 'visible';
          const admin = document.querySelector('.admin');
          if (admin instanceof HTMLElement) admin.style.position = 'absolute';
        });
        const name = {
          empty: 'no-rows',
          before: 'before-switch',
          held: 'held-back',
          after: 'after-switch',
          unsure: 'cannot-tell',
        }[when];
        await section.screenshot({ path: path.join(shots, `admin-trial-${name}.png`) });
      }
      await context.close();
    });
  }

  // With SNOWLIGHT_COMPETITOR_BOARD (a scoreboard file) and SNOWLIGHT_COMPETITOR_SHOTS (a folder)
  // set, the tab is drawn with that scoreboard and photographed whole for the lead, at a desktop
  // width and a phone's, in a viewport tall enough to hold every table; skipped otherwise.
  for (const width of [1280, 390]) {
    test(`the Competitor tab with a given scoreboard, photographed ${String(width)} px wide`, async ({
      page,
    }) => {
      const board = process.env.SNOWLIGHT_COMPETITOR_BOARD ?? '';
      const shots = process.env.SNOWLIGHT_COMPETITOR_SHOTS ?? '';
      test.skip(board === '' || shots === '', 'only when a scoreboard and a folder are given');
      const body = readFileSync(board, 'utf8');
      await page.setViewportSize({ width, height: 14_000 });
      await openCompetitor(page, new StubApi(), (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body }),
      );
      await expect(page.getByTestId('competitor-headline')).toBeVisible();
      const scroller = page.locator('.admin .body');
      const shot = async (name: string): Promise<void> => {
        await page.evaluate(() => {
          const inner = document.querySelector('.admin .body');
          if (inner instanceof HTMLElement) inner.style.overflow = 'visible';
          const admin = document.querySelector('.admin');
          if (admin instanceof HTMLElement) admin.style.position = 'absolute';
        });
        await expect(scroller).toBeVisible();
        const file = `competitor-${name}-${String(width)}.png`;
        await page.screenshot({ path: path.join(shots, file), fullPage: true });
      };
      for (const [set, name] of [
        [adminCopy.competitor.live_winter, 'live-winter'],
        [adminCopy.competitor.live, 'live'],
        [adminCopy.competitor.backtest, 'backtest'],
      ] as const) {
        await page.getByRole('button', { name: set, exact: true }).click();
        await shot(name);
      }
      await page.getByTestId('competitor-split').selectOption('season');
      await shot('backtest-season');
      await page.getByTestId('competitor-split').selectOption('region');
      await shot('backtest-region');
    });
  }

  /** Logs the admin in on the site on Dec 19, 2026 and opens Who’s winning, the leaderboard answered by `answer`. */
  async function openWinning(page: Page, answer: (route: Route) => Promise<void>): Promise<void> {
    test.skip(test.info().project.name !== 'desktop', 'one screen is enough for the admin view');
    const api = new StubApi();
    api.users.push(await adminUser());
    await page.clock.install({ time: new Date('2026-12-19T15:00:00Z') });
    await api.attach(page);
    await page.route('**/competitor/leaderboard.json', answer);
    await page.goto(`${site}?admin`);
    await page.getByRole('button', { name: 'Sign up or log in' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Username or email').fill('Olivia');
    await sheet.getByLabel('Password').fill(PASSWORD);
    await sheet.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('tab', { name: 'Who’s winning' }).click();
  }

  test('the admin reads who is winning on the live days, for any stretch of them, sorted at will', async ({
    page,
  }) => {
    // SYNTHETIC: made-up rows of every weekday from Oct 28 to Dec 18, 2026, as the pipeline's own
    // leaderboard holds them (pipeline/tests/competitor/test_leaderboard.py).
    const golden = readFileSync(
      path.join(WEB, 'src/admin/tests/fixtures/leaderboard-golden.json'),
      'utf8',
    );
    const body = JSON.stringify((JSON.parse(golden) as { leaderboard: unknown }).leaderboard);
    await openWinning(page, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body }),
    );
    const section = page.getByTestId('winning');
    await expect(page.getByTestId('winning-legend')).toHaveText(
      'Snowlight: the site’s usual chance. Competitor: the competitor’s formula. Snowlight test: the test version of our chance.',
    );
    // In the section's own flow, not pinned where the map's legend goes.
    await expect(page.getByTestId('winning-legend')).toHaveCSS('position', 'static');
    await expect(section).toContainText('Live only');
    const ab = page.getByTestId('winning-ab');
    await expect(ab.getByTestId('winning-verdict')).toHaveText('Snowlight ahead');
    await expect(ab).toContainText(/Wins \d of 8 measures/u);
    await expect(page.getByTestId('winning-ac')).toContainText('Snowlight · Snowlight test');
    await expect(page.getByTestId('winning-abc')).toContainText(
      'Snowlight · Competitor · Snowlight test',
    );
    const breakdown = page.getByTestId('winning-breakdown');
    await expect(breakdown.locator('tbody tr')).toHaveCount(38);
    // Newest first, and every column sorts on a click.
    await expect(breakdown.locator('tbody tr').first().locator('th')).toHaveText(
      'Fri, Dec 18, 2026',
    );
    await page.getByRole('button', { name: 'Rows', exact: true }).click();
    await expect(breakdown.locator('th[aria-sort="descending"]')).toHaveText('Rows');
    await page.getByRole('button', { name: 'Rows', exact: true }).click();
    await expect(breakdown.locator('th[aria-sort="ascending"]')).toHaveText('Rows');
    await page.getByRole('button', { name: 'By week', exact: true }).click();
    await expect(breakdown.locator('tbody tr')).toHaveCount(8);
    await page.getByRole('button', { name: 'Last 7 days', exact: true }).click();
    await expect(breakdown.locator('tbody tr')).toHaveCount(1);
    await page.getByRole('button', { name: 'By day', exact: true }).click();
    await expect(breakdown.locator('tbody tr')).toHaveCount(5);
    await page.getByRole('button', { name: 'Evening before', exact: true }).click();
    await page
      .getByRole('button', { name: 'Snowlight · Competitor · Snowlight test', exact: true })
      .click();
    await expect(page.getByTestId('winning-measures').locator('thead th')).toHaveCount(4);
    await page.getByLabel('Counted by').selectOption('district_day');
    await expect(page.getByTestId('winning-measures')).toContainText('District days');
    // A stretch of days with no finished live day says so.
    await page.getByRole('button', { name: 'From and to', exact: true }).click();
    await page.getByTestId('winning-from').fill('2026-12-12');
    await page.getByTestId('winning-to').fill('2026-12-13');
    await expect(page.getByTestId('winning-empty')).toHaveText(
      'No finished live days in this period.',
    );
    await expect(breakdown).toHaveCount(0);
  });

  test('a leaderboard the live host does not hold reads as not readable', async ({ page }) => {
    await openWinning(page, (route) => route.fulfill({ status: 404, body: '' }));
    await expect(page.getByText('Not readable right now.')).toBeVisible();
  });

  /** Logs the admin in on the site on Dec 19, 2026 and opens How early, its file answered by `answer`. */
  async function openEarly(page: Page, answer: (route: Route) => Promise<void>): Promise<void> {
    test.skip(test.info().project.name !== 'desktop', 'one screen is enough for the admin view');
    const api = new StubApi();
    api.users.push(await adminUser());
    await page.clock.install({ time: new Date('2026-12-19T15:00:00Z') });
    await api.attach(page);
    await page.route('**/competitor/leadtime.json', answer);
    await page.goto(`${site}?admin`);
    await page.getByRole('button', { name: 'Sign up or log in' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Username or email').fill('Olivia');
    await sheet.getByLabel('Password').fill(PASSWORD);
    await sheet.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('tab', { name: 'How early' }).click();
  }

  test('the admin reads how early each chance rose before the live closings, beside the open days', async ({
    page,
  }) => {
    // SYNTHETIC: made-up district-days of every weekday from Dec 1 to Dec 18, 2026, as the
    // pipeline's own lead-time file holds them (pipeline/tests/competitor/test_leadtime.py).
    const golden = readFileSync(
      path.join(WEB, 'src/admin/tests/fixtures/leadtime-golden.json'),
      'utf8',
    );
    const body = JSON.stringify((JSON.parse(golden) as { leadtime: unknown }).leadtime);
    await openEarly(page, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body }),
    );
    const section = page.getByTestId('early');
    await expect(page.getByTestId('early-legend')).toHaveText(
      'Snowlight: the site’s usual chance. Competitor: the competitor’s formula. Snowlight test: the test version of our chance.',
    );
    await expect(page.getByTestId('early-legend')).toHaveCSS('position', 'static');
    await expect(section).toContainText('Live only');
    await expect(page.getByTestId('early-when')).toContainText('midnight PT the day before');
    await expect(page.getByTestId('early-covered')).toContainText(
      '14 school days, Dec 1 to Dec 18, 2026',
    );
    // Snowlight and the competitor by default, which has no number 15 hours ahead or more.
    const closings = page.getByTestId('early-closings');
    await expect(page.getByTestId('early-closings-24')).toHaveText(/No number this far ahead/u);
    await expect(page.getByTestId('early-closings-1')).toHaveCount(2);
    await expect(page.getByTestId('early-brier').locator('tbody tr')).toHaveCount(5);
    await expect(page.getByTestId('early-first').locator('tbody tr')).toHaveCount(6);
    // Snowlight alone: a number at every lead.
    await page.getByRole('button', { name: 'Snowlight alone', exact: true }).click();
    await expect(closings.locator('tbody tr')).toHaveCount(5);
    await expect(page.getByTestId('early-closings-24')).not.toContainText('No number');
    await page
      .getByRole('button', { name: 'Snowlight · Competitor · Snowlight test', exact: true })
      .click();
    await expect(page.getByTestId('early-first').locator('tbody tr')).toHaveCount(9);
    // A stretch of days with no finished live day says so.
    await page.getByRole('button', { name: 'From and to', exact: true }).click();
    await page.getByTestId('early-from').fill('2026-12-12');
    await page.getByTestId('early-to').fill('2026-12-13');
    await expect(page.getByTestId('early-empty')).toHaveText(
      'No finished live days in this period.',
    );
    await expect(closings).toHaveCount(0);
  });

  test('a lead-time file the live host does not hold reads as not readable', async ({ page }) => {
    await openEarly(page, (route) => route.fulfill({ status: 404, body: '' }));
    await expect(page.getByText('Not readable right now.')).toBeVisible();
  });

  /** On a phone's page, for each name shown in the admin view: what is wrong with how it fits. */
  function misfits(names: readonly string[]): string[] {
    const view = document.querySelector('.admin');
    if (view === null) return ['no admin view'];
    const found: string[] = [];
    const nodes: { node: Text; rects: DOMRect[] }[] = [];
    const walk = document.createTreeWalker(view, NodeFilter.SHOW_TEXT);
    while (walk.nextNode() !== null) {
      const node = walk.currentNode as Text;
      if (node.data.trim() === '' || node.parentElement?.checkVisibility() !== true) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      nodes.push({ node, rects: [...range.getClientRects()] });
    }
    const inside = (rect: DOMRect, box: { left: number; right: number }): boolean =>
      rect.left >= box.left - 1 && rect.right <= box.right + 1;
    const layer = (node: Text): Element | null => node.parentElement?.closest('.body') ?? null;
    const tables = new Map<HTMLTableElement, Map<string, boolean>>();
    let seen = 0;
    for (const { node } of nodes) {
      for (const name of names) {
        for (let at = node.data.indexOf(name); at !== -1; at = node.data.indexOf(name, at + 1)) {
          // "Snowlight" inside "Snowlight test" is the longer name, looked at as itself.
          if (
            names.some((longer) => longer.length > name.length && node.data.startsWith(longer, at))
          )
            continue;
          seen += 1;
          const said = `“${node.data.trim().slice(0, 60)}”: ${name}`;
          const own: DOMRect[] = [];
          let from = at;
          for (const word of name.split(' ')) {
            const range = document.createRange();
            range.setStart(node, from);
            range.setEnd(node, from + word.length);
            from += word.length + 1;
            const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
            if (rects.length !== 1) found.push(`${said} breaks inside a word`);
            own.push(...rects);
          }
          // Whole in its cell, tile or button, and in every box round it: one that scrolls
          // sideways must reach it.
          const holder = node.parentElement
            ?.closest('th, td, .tile, button')
            ?.getBoundingClientRect();
          if (holder !== undefined && !own.every((rect) => inside(rect, holder)))
            found.push(`${said} leaves its box`);
          let reached = false;
          for (let up = node.parentElement; up !== null; up = up.parentElement) {
            const overflow = getComputedStyle(up).overflowX;
            if (overflow === 'visible' || reached) continue;
            const box = up.getBoundingClientRect();
            const scrolls = overflow === 'auto' || overflow === 'scroll';
            const left = box.left + up.clientLeft - (scrolls ? up.scrollLeft : 0);
            const right = left + (scrolls ? up.scrollWidth : up.clientWidth);
            if (!own.every((rect) => inside(rect, { left, right }))) found.push(`${said} is cut`);
            // Tables and the tabs scroll sideways by design; the page itself must not.
            if (scrolls && up.matches('.scroll, [role="tablist"]')) reached = true;
          }
          if (!reached && !own.every((rect) => inside(rect, { left: 0, right: innerWidth })))
            found.push(`${said} leaves the screen`);
          const table = node.parentElement?.closest('table') ?? null;
          if (table !== null) {
            const box = (table.closest('.scroll') ?? table).getBoundingClientRect();
            const read = tables.get(table) ?? new Map<string, boolean>();
            read.set(name, read.get(name) === true || own.every((rect) => inside(rect, box)));
            tables.set(table, read);
          }
          for (const other of nodes) {
            // The page scrolls under its heading and tabs: only text on the same side can meet.
            if (other.node === node || layer(other.node) !== layer(node)) continue;
            for (const a of own)
              for (const b of other.rects)
                if (
                  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3
                )
                  found.push(`${said} meets “${other.node.data.trim().slice(0, 40)}”`);
          }
        }
      }
    }
    // A table may scroll sideways, and holds each of its names whole before it does.
    for (const [table, read] of tables)
      for (const [name, whole] of read)
        if (!whole) found.push(`${table.dataset.testid ?? 'a table'} shows no whole ${name}`);
    if (seen < 10) found.push(`only ${String(seen)} names seen`);
    return [...new Set(found)];
  }

  /** Every run of text, label and title in the admin view. */
  function shownWords(): string[] {
    const view = document.querySelector('.admin');
    if (view === null) return [];
    const texts: string[] = [];
    const walk = document.createTreeWalker(view, NodeFilter.SHOW_TEXT);
    while (walk.nextNode() !== null) texts.push((walk.currentNode as Text).data.trim());
    for (const element of view.querySelectorAll('*'))
      for (const name of ['aria-label', 'title', 'alt', 'placeholder'])
        texts.push(element.getAttribute(name) ?? '');
    return texts.filter((text) => text !== '');
  }

  test('the three names fit on a phone, whole and apart, and no letter stands for one', async ({
    browser,
  }) => {
    test.skip(test.info().project.name !== 'desktop', 'the admin site is built once, for desktop');
    test.setTimeout(180_000);
    const read = (name: string): Record<string, unknown> =>
      JSON.parse(readFileSync(path.join(WEB, name), 'utf8')) as Record<string, unknown>;
    const json = (body: unknown) => (route: Route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const names = [adminCopy.winning.a, adminCopy.winning.b, adminCopy.winning.c];
    const phone = async (): Promise<{ page: Page; close: () => Promise<void> }> => {
      const context = await browser.newContext({
        serviceWorkers: 'block',
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      });
      return { page: await context.newPage(), close: () => context.close() };
    };
    const wrong: string[] = [];
    const look = async (page: Page, where: string): Promise<void> => {
      for (const found of await page.evaluate(misfits, names)) wrong.push(`${where}: ${found}`);
      for (const found of oldNames(await page.evaluate(shownWords)))
        wrong.push(`${where} says: ${found}`);
    };

    const board = read('e2e/fixtures/competitor-scoreboard.json');
    const fair = read('src/admin/tests/fixtures/fair-golden.json');
    for (const when of ['before', 'after', 'unsure'] as const) {
      const { page, close } = await phone();
      await openCompetitor(page, new StubApi(), json({ ...board, fair, trial: trialKey(when) }));
      await expect(page.getByTestId('competitor-trial')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('competitor-fair')).toBeVisible();
      await look(page, `Competitor, ${when}`);
      if (when === 'before') {
        const { live, backtest } = adminCopy.competitor;
        const split = page.getByTestId('competitor-split');
        for (const set of [live, backtest]) {
          await page.getByRole('button', { name: set, exact: true }).click();
          for (const by of await split.locator('option').all()) {
            await split.selectOption((await by.getAttribute('value')) ?? '');
            await look(page, `${set}, ${(await by.textContent()) ?? ''}`);
          }
        }
      }
      await close();
    }

    const winning = await phone();
    await openWinning(
      winning.page,
      json(read('src/admin/tests/fixtures/leaderboard-golden.json').leaderboard),
    );
    await expect(winning.page.getByTestId('winning-ab')).toBeVisible();
    for (const comparison of [
      adminCopy.early.comparisons.ab,
      adminCopy.early.comparisons.ac,
      adminCopy.early.comparisons.abc,
    ]) {
      await winning.page.getByRole('button', { name: comparison, exact: true }).click();
      for (const bucket of Object.values(adminCopy.winning.buckets)) {
        await winning.page.getByRole('button', { name: bucket, exact: true }).click();
        await look(winning.page, `Who’s winning, ${comparison}, ${bucket}`);
      }
    }
    await winning.close();

    const early = await phone();
    await openEarly(
      early.page,
      json(read('src/admin/tests/fixtures/leadtime-golden.json').leadtime),
    );
    await expect(early.page.getByTestId('early-closings')).toBeVisible();
    for (const comparison of Object.values(adminCopy.early.comparisons)) {
      await early.page.getByRole('button', { name: comparison, exact: true }).click();
      await look(early.page, `How early, ${comparison}`);
    }
    await early.close();
    expect(wrong).toEqual([]);
  });

  test('a scoreboard the live host does not hold reads as not readable', async ({ page }) => {
    await openCompetitor(page, new StubApi(), (route) => route.fulfill({ status: 404, body: '' }));
    await expect(page.getByText('Not readable right now.')).toBeVisible();
  });

  test('the admin view closes with Escape and takes ?admin out of the address', async ({
    page,
  }) => {
    const api = new StubApi();
    await openStatuses(page, api, '2026-10-20T17:00:00Z');
    // From the view itself, not a field of its own that takes Escape first.
    await page.getByRole('heading', { name: 'Admin' }).focus();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Admin' })).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('admin')).toBe(false);
  });

  test('the status form’s fields take 16 px text on a touch screen, an unfolded iPhone’s or a phone’s', async ({
    browser,
  }) => {
    for (const [width, height] of [
      [951, 543],
      [390, 844],
    ] as const) {
      const context = await browser.newContext({
        serviceWorkers: 'block',
        viewport: { width, height },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent: devices['iPhone 15 Pro Max'].userAgent,
      });
      const page = await context.newPage();
      await openStatuses(page, new StubApi(), '2026-10-20T17:00:00Z');
      const small: string[] = [];
      for (const [status, field] of [
        ['Delayed', 'Minutes late'],
        ['Early dismissal', 'Dismissal time'],
      ] as const) {
        await page.getByLabel(status, { exact: true }).check();
        await expect(page.getByLabel(field, { exact: true })).toBeVisible();
        for (const found of await page.evaluate(smallFields)) {
          small.push(`${String(width)}×${String(height)} ${status}: ${found}`);
        }
      }
      expect(small).toEqual([]);
      await context.close();
    }
  });

  test('a day picked before the school’s midnight is the date it showed when saved after it', async ({
    page,
  }) => {
    const api = new StubApi();
    // 11:58 PM Tuesday in Portland (already Wednesday in Denver and New York).
    await openStatuses(page, api, '2026-10-21T06:58:00Z');
    const [tue, wed, thu] = ['2026-10-20', '2026-10-21', '2026-10-22'].map((day) =>
      format.day(day),
    );
    // After 3 PM: tomorrow, Wednesday.
    const tomorrow = page.getByLabel(`Tomorrow (${wed ?? ''})`, { exact: true });
    await expect(tomorrow).toBeChecked();
    await expect(page.getByLabel(`Today (${tue ?? ''})`, { exact: true })).toBeVisible();
    // The school's midnight passes with the form open: Wednesday is now its today, still
    // picked, and Thursday is never sent in its place. The time is set past it (12:01 AM
    // Wednesday in Portland) before the fast-forward that runs the form's timers: Playwright's
    // clock (1.56) can finish a real-time step that was under way when a fast-forward landed
    // and take the page's time back by the whole jump, but no further back than a time set.
    await page.clock.setSystemTime(new Date('2026-10-21T07:01:00Z'));
    await page.clock.fastForward('03:00');
    const today = page.getByLabel(`Today (${wed ?? ''})`, { exact: true });
    await expect(today).toBeChecked();
    await expect(page.getByLabel(`Tomorrow (${thu ?? ''})`, { exact: true })).not.toBeChecked();
    await page.getByRole('button', { name: 'Set status' }).click();
    await expect(page.getByRole('cell', { name: 'Closed' })).toBeVisible();
    expect(api.overrides[0]).toMatchObject({ days: ['2026-10-21'], time_zone: PACIFIC });

    // Today (Wednesday) picked, and the next midnight passes before the save: nothing is
    // picked in its place, and the admin is asked to pick again.
    await today.check();
    await page.clock.fastForward('24:00:00');
    await expect(page.getByRole('alert')).toHaveText(
      'The school’s date has changed. Pick its days again.',
    );
    await expect(page.getByRole('button', { name: 'Set status' })).toBeDisabled();
    await expect(page.getByLabel(`Today (${thu ?? ''})`, { exact: true })).not.toBeChecked();
    expect(api.overrides).toHaveLength(1);
  });

  test('the admin reads each lit closing by its name, with a link for every list that has one', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'desktop', 'one screen is enough for the admin view');
    const api = new StubApi();
    api.users.push(await adminUser());
    const row = (
      nces: string,
      level: string,
      source: string,
      type: string,
      contributing: [string, string][],
    ): Record<string, unknown> => ({
      nces,
      status: 0,
      reason: 0,
      level,
      source,
      type,
      lo: null,
      hi: '2026-10-20T15:55:00+00:00',
      row_stamp: null,
      present: true,
      posted_by: source,
      contributing,
    });
    // SYNTHETIC: one stored day with a school row, a district row and an admin row (no page).
    const summary = JSON.stringify({
      v: 1,
      closings: [
        row('410000100001', 'school', 'synthetic-site-a', 'district_site', [
          ['synthetic-site-a', 'district_site'],
          ['synthetic-aggregator-a', 'aggregator_list'],
        ]),
        row('410000100002', 'district', 'synthetic-board-a', 'state_board', [
          ['synthetic-board-a', 'state_board'],
          ['synthetic-office-a', 'county_office'],
          ['synthetic-station-a', 'broadcaster_list'],
        ]),
        row('410000199999', 'school', 'snowlight-admin', 'admin', [['snowlight-admin', 'admin']]),
      ],
      links: {
        'synthetic-site-a': 'https://example.test/site',
        'synthetic-aggregator-a': 'https://example.test/aggregator',
        'synthetic-board-a': 'https://example.test/board',
        'synthetic-office-a': 'https://example.test/office',
        'synthetic-station-a': 'https://example.test/station',
      },
    });
    api.sources = [
      {
        day: '2026-10-20',
        sha256: createHash('sha256').update(summary).digest('hex'),
        closings: 3,
        published_at: '2026-10-20T16:00:05+00:00',
        written_at: '2026-10-20T16:00:30+00:00',
        mode: 'on',
        latest_at: null,
        parts: [Buffer.from(gzipSync(Buffer.from(summary))).toString('base64')],
      },
    ];
    await api.attach(page);
    await page.goto(`${site}?admin`);
    await page.getByRole('button', { name: 'Sign up or log in' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Username or email').fill('Olivia');
    await sheet.getByLabel('Password').fill(PASSWORD);
    await sheet.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('tab', { name: 'Lists' }).click();

    const rows = page.getByRole('row');
    const school = rows.filter({ hasText: '410000100001' });
    await expect(school.getByRole('cell').first()).toContainText('Made-up Elementary OR');
    await expect(school.getByRole('cell').first()).toContainText('Made-up School District');
    const district = rows.filter({ hasText: '410000100002' });
    await expect(district.getByRole('cell').first()).toContainText('Made-up High OR');
    await expect(district.getByRole('cell').first()).toContainText('Made-up School District');
    for (const [id, href] of [
      ['synthetic-site-a', 'https://example.test/site'],
      ['synthetic-aggregator-a', 'https://example.test/aggregator'],
      ['synthetic-board-a', 'https://example.test/board'],
      ['synthetic-office-a', 'https://example.test/office'],
      ['synthetic-station-a', 'https://example.test/station'],
    ] as const) {
      await expect(page.getByRole('link', { name: id }).first()).toHaveAttribute('href', href);
    }
    // A list with no public page shows its id and type, and no link; an id the directory does
    // not have shows the id alone.
    const admin = rows.filter({ hasText: '410000199999' });
    await expect(admin).toContainText('snowlight-admin');
    await expect(admin).toContainText('admin');
    await expect(page.getByRole('link', { name: 'snowlight-admin' })).toHaveCount(0);
    await expect(admin.getByRole('cell').first()).toHaveText('410000199999 school');
  });
});
