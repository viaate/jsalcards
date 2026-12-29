/**
 * A stand-in for the accounts API that /developers/ asks for an account's keys
 * (api/src/open/keys.ts, api/src/open/admin.ts), with the same answers and the same noes, for
 * e2e/developers.spec.ts. Its keys are made while it runs: none is ever written into a file.
 */
import { randomInt } from 'node:crypto';

import type { OwnKey } from '../src/developers/keys';

/** The API's address in the build the spec makes. */
export const DEVELOPERS_API = 'https://api.snowlight.test';
/** A session of the form the map keeps, of nobody. */
export const SESSION = 'a'.repeat(43);
/** A made-up account's id. */
const SOMEONE = '0123456789abcdef'.repeat(2);

/** Where a program asks, as the page prints it (tools/developers-page.ts OPEN_ROOT). */
export const OPEN_API = 'https://api.snowlightmap.com';

export interface Answer {
  readonly status: number;
  readonly body: unknown;
}

export class FakeApi {
  keys: OwnKey[] = [];
  used = 14;
  /** The admin's own account has no limit, and nothing it asks is counted. */
  role: 'user' | 'admin' = 'user';
  /** Set, every question about keys gets this answer; 'down' lets none through. */
  no: Answer | 'down' | null = null;
  /** What a key's question gets; 'down' lets none through. */
  open: Answer | 'down' = { status: 200, body: null };
  /** Every key's question so far, with what it carried. */
  readonly calls: { readonly address: string; readonly authorization: string | null }[] = [];
  /** Every question so far, "GET /open/v1/keys". */
  readonly asked: string[] = [];

  /** Puts a key there as if it had been made before. */
  add(name: string, more: Partial<OwnKey> = {}): void {
    const used = this.role === 'admin' ? null : 0;
    const key = { slot: this.keys.length + 1, name, hint: this.newKey().slice(-4), used };
    this.keys.push({ ...key, made_at: '2027-01-04T15:00:00Z', stopped: false, ...more });
  }

  newKey(): string {
    const letters = 'abcdefghijkmnpqrstuvwxyz23456789';
    return `snow_${Array.from({ length: 32 }, () => letters[randomInt(letters.length)]).join('')}`;
  }

  answer(method: string, path: string, authorization: string | undefined, sent: string): Answer {
    this.asked.push(`${method} ${path}`);
    const no = (status: number, error: string): Answer => ({ status, body: { error } });
    if (this.no !== null && this.no !== 'down') return this.no;
    if (authorization !== `Bearer ${SESSION}`) return no(401, 'signed_out');
    const body = (sent === '' ? {} : JSON.parse(sent)) as { name?: string; terms?: number };
    const [, slot, what] = /^\/open\/v1\/keys\/(\d)(\/replace)?$/u.exec(path) ?? [];
    const key = this.keys.find((each) => String(each.slot) === slot);
    const fresh = (status: number, name: string, at: number, used: number | null): Answer => {
      const made = this.newKey();
      const entry = { slot: at, name, hint: made.slice(-4), made_at: '2027-01-12T17:00:00Z' };
      this.keys = [
        ...this.keys.filter((each) => each.slot !== at),
        { ...entry, used, stopped: false },
      ].sort((a, b) => a.slot - b.slot);
      return { status, body: { key: made, ...entry } };
    };
    switch (`${method} ${path}`) {
      case 'GET /v1/me':
        return { status: 200, body: { user: { role: this.role, username: 'snowfan' } } };
      case 'GET /open/v1/keys':
        if (this.role === 'admin') {
          const none = { limit: null, used: null, left: null, starts_over: null };
          return {
            status: 200,
            body: { plan: 'owner', calls: none, finds: none, keys: this.keys },
          };
        }
        return {
          status: 200,
          body: {
            plan: 'free',
            calls: {
              limit: 100,
              used: this.used,
              left: 100 - this.used,
              starts_over: '2027-02-01T00:00:00Z',
            },
            finds: { limit: 50, used: 0, left: 50, starts_over: '2027-01-13T00:00:00Z' },
            keys: this.keys,
          },
        };
      case 'POST /open/v1/keys':
        if (body.terms !== 1) return no(400, 'terms');
        if (body.name === undefined || body.name === '') return no(400, 'bad_name');
        if (this.keys.length >= 2) return no(409, 'two_keys');
        return fresh(
          201,
          body.name,
          this.keys.some((each) => each.slot === 1) ? 2 : 1,
          this.role === 'admin' ? null : 0,
        );
      case 'GET /open/v1/admin/use?page=1':
        return this.role === 'admin' ? { status: 200, body: this.use() } : no(403, 'forbidden');
      case `POST /open/v1/admin/keys/${SOMEONE}/1/stop`:
      case `POST /open/v1/admin/keys/${SOMEONE}/1/start`:
        return { status: 200, body: { ok: true } };
    }
    if (key === undefined) return no(404, 'not_found');
    if (key.stopped) return no(403, 'key_stopped');
    if (method === 'POST' && what !== undefined) return fresh(200, key.name, key.slot, key.used);
    if (method === 'PUT')
      this.keys = this.keys.map((each) =>
        each === key ? { ...each, name: body.name ?? '' } : each,
      );
    if (method === 'DELETE') this.keys = this.keys.filter((each) => each !== key);
    return { status: 200, body: { ok: true } };
  }

  private use(): unknown {
    const key = (slot: number, name: string, hint: string, used: number | null): OwnKey => ({
      ...{ slot, name, hint, used },
      made_at: '2027-01-04T15:00:00Z',
      stopped: false,
    });
    const day = (date: string, asks: number) => ({ day: date, asks, finds: 3, changes: 1 });
    return {
      today: {
        asks: { used: 420, limit: 1000 },
        finds: { used: 31, limit: 300 },
        changes: { used: 2, limit: 50 },
      },
      accounts: 3,
      max_accounts: 300,
      days: [day('2027-01-12', 420), day('2027-01-11', 1), day('2027-01-10', 96)],
      list: [
        {
          ...{ user_id: SOMEONE, username: 'sledhill', join_number: 12, plan: 'free' },
          ...{ used: 64, limit: 100, last_month: 80, finds_today: 2 },
          keys: [key(1, 'Front desk board', 'k4x2', 60), key(2, 'Test', 'm7qa', 4)],
        },
        {
          ...{ user_id: 'f'.repeat(32), username: null, join_number: 41, plan: 'free' },
          ...{ used: 3, limit: 100, last_month: 0, finds_today: 0 },
          keys: [key(1, 'My website', 'p9ce', 3)],
        },
        {
          ...{ user_id: '1'.repeat(32), username: 'snowfan', join_number: 1, plan: 'owner' },
          ...{ used: null, limit: null, last_month: null, finds_today: null },
          keys: [key(1, 'My board', 'w3rk', null)],
        },
      ],
      page: 1,
      page_size: 50,
    };
  }
}
