/**
 * The Snowlight API (docs/open-api.md): closings for other people's programs, by key. Everything
 * is under /open/v1/ and answers only while OPEN_API is "on" (wrangler.toml); otherwise
 * src/index.ts never gets here and the paths are unknown ones.
 *
 * Reading (closings, find, usage) is here, open to every origin and with a key. Making keys and the
 * admin's view (keys.ts, admin.ts) need the site's own sign-in and origin, so they go through
 * src/index.ts like every other route.
 *
 * Nothing here writes a key, its hash, an address or a question to a log or a table.
 */

import { tokenHash } from '../auth';
import { clientIp, networkOf, type Env } from '../http';
import { everyonesUse, setStopped } from './admin';
import {
  Unreadable,
  daysAt,
  districtAnswer,
  schoolAnswer,
  stateAnswer,
  type Asked,
  type AskedDay,
} from './answer';
import {
  callsOf,
  count,
  findsOf,
  lookUp,
  refusal,
  stoppedError,
  tooFast,
  unknownKey,
  usedNow,
  type Ask,
  type Held,
} from './count';
import { OpenError, PAGE, errorAnswer, openJson, tryAgain } from './errors';
import { LEAST, MOST, find } from './find';
import { PREFIX, deleteKey, isKey, listKeys, makeKey, renameKey, replaceKey } from './keys';
import { PRICES, planOf } from './plans';
import { keep, kept, mayLook, pause, waitFor } from './slow';
import { Reader, readDistrict, readSchool, readState } from './source';
import { STATES, isOutside, stateOf, zoneOf } from './zones';
import { plainName } from '../search';
import type { ClosingsFile } from '../../../web/src/types/generated';

const ROOT = '/open/v1/';
const OWN = /^\/open\/v1\/(?:keys|admin)(?:\/|$)/;

/** Whether this path is the API's to answer, with a key; its keys' and admin's paths are not. */
export function isReading(pathname: string): boolean {
  return pathname.startsWith(ROOT) && !OWN.test(pathname);
}

type Handler = (env: Env, request: Request, now: number, param: string) => Promise<Response>;

/** The routes with the site's own sign-in, for src/index.ts. */
export const ownRoutes: [method: string, pattern: RegExp, handler: Handler][] = [
  ['GET', /^\/open\/v1\/keys$/, listKeys],
  ['POST', /^\/open\/v1\/keys$/, makeKey],
  ['PUT', /^\/open\/v1\/keys\/([12])$/, renameKey],
  ['DELETE', /^\/open\/v1\/keys\/([12])$/, deleteKey],
  ['POST', /^\/open\/v1\/keys\/([12])\/replace$/, replaceKey],
  ['GET', /^\/open\/v1\/admin\/use$/, everyonesUse],
  [
    'POST',
    /^\/open\/v1\/admin\/keys\/([0-9a-f]{32}\/[12])\/stop$/,
    (e, r, n, which) => setStopped(e, r, n, which, true),
  ],
  [
    'POST',
    /^\/open\/v1\/admin\/keys\/([0-9a-f]{32}\/[12])\/start$/,
    (e, r, n, which) => setStopped(e, r, n, which, false),
  ],
];

const PREFLIGHT = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization',
  'Access-Control-Max-Age': '86400',
} as const;

/** Refusals the database gave: asked again at once, they are repeated without it. */
const FROM_DATABASE = new Set([
  'wrong_key',
  'key_stopped',
  'too_fast',
  'month_used_up',
  'finds_used_up',
  'all_used_today',
]);

/** Answers one request under /open/v1/ that isReading() takes. */
export async function openApi(request: Request, env: Env, now: number): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: PREFLIGHT });
  const call = new Call(env, request, now);
  try {
    return await call.answer();
  } catch (error) {
    const said = error instanceof OpenError ? error : tryAgain(now);
    // A constant word, never what was asked or by whom.
    if (!(error instanceof OpenError))
      console.error('open api', error instanceof Unreadable ? error.message : 'failed');
    if (said.code === 'no_such_school' || said.code === 'no_such_district')
      return errorAnswer(said, now);
    const wait = waitFor(call.caller(said), now);
    if (wait > 0) await pause.wait(wait);
    return errorAnswer(said, now + wait);
  }
}

/** The parameter that was probably meant, at most two letters off, or else the ones there are. */
function meant(name: string, known: readonly string[]): string {
  const small = name.toLowerCase();
  const near = known
    // Of two that are as near, the one with the same first letter: "date" is day, not state.
    .map((each) => ({ each, off: distance(small, each) - (each[0] === small[0] ? 0.5 : 0) }))
    .filter(({ off }) => off <= 2 && off < small.length - 1)
    .sort((a, b) => a.off - b.off)[0];
  if (near !== undefined) return ` Did you mean ${near.each}?`;
  return known.length === 0
    ? ' This address takes no parameters.'
    : ` This address takes ${known.slice(0, -1).join(', ')} and ${known.at(-1)!}.`;
}

function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, n) => n);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let k = 1; k <= b.length; k++)
      next.push(
        Math.min(row[k]! + 1, next[k - 1]! + 1, row[k - 1]! + (a[i - 1] === b[k - 1] ? 0 : 1)),
      );
    row = next;
  }
  return row[b.length]!;
}

const bad = (message: string): OpenError => new OpenError('bad_question', message);
const notCovered = (): OpenError =>
  new OpenError('not_covered', 'We read the 48 states and Washington, DC.');

/** The parameters, each one we know and once. */
function parametersOf(url: URL, known: readonly string[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const [name, value] of url.searchParams) {
    if (!known.includes(name)) {
      const shown = /^[\w.-]{1,40}$/.test(name) ? name : 'one of the names in this address';
      throw bad(`We do not know ${shown}.${meant(name, known)}`);
    }
    if (found.has(name)) throw bad(`Send ${name} once.`);
    found.set(name, value.trim());
  }
  return found;
}

/** A state's code in capitals. */
function stateIn(value: string): string {
  const state = value.toUpperCase();
  if (STATES.includes(state)) return state;
  if (/^[A-Z]{2}$/.test(state) && isOutside(state)) throw notCovered();
  throw bad('A state is its two letters, for example mi.');
}

type What =
  | { readonly by: 'school' | 'district'; readonly id: string }
  | { readonly by: 'state'; readonly state: string };

interface Question {
  readonly what: What;
  readonly day: string | null;
  readonly fresh: boolean;
}

function questionIn(url: URL): Question {
  const given = parametersOf(url, ['school', 'district', 'state', 'day', 'fresh']);
  const [by, ...others] = (['school', 'district', 'state'] as const).filter((n) => given.has(n));
  if (by === undefined || others.length > 0)
    throw bad('Ask for one thing: school, district or state.');
  const value = given.get(by)!;
  let what: What;
  if (by === 'state') what = { by, state: stateIn(value) };
  else {
    const id = value.toUpperCase();
    if (by === 'district' && !/^\d{7}$/.test(id)) throw bad('A district’s id is 7 digits.');
    if (by === 'school' && !/^(?:\d{12}|[0-9A-Z]{8})$/.test(id))
      throw bad('A school’s id is 12 digits, or 8 letters and digits for a private school.');
    if (id.length !== 8 && isOutside(id.slice(0, 2))) throw notCovered();
    what = { by, id };
  }
  const fresh = given.get('fresh');
  if (fresh !== undefined && fresh !== 'now') throw bad('fresh can only be now.');
  const day = given.get('day') ?? null;
  if (day !== null && !/^(?:today|next_school_day|\d{4}-\d{2}-\d{2})$/.test(day))
    throw bad('day can be today, next_school_day or a date such as 2027-01-12.');
  return { what, day, fresh: fresh === 'now' };
}

/** The days of a question in `zone`: both, or the one asked for. */
function daysOf(day: string | null, now: number, zone: string): readonly AskedDay[] {
  const both = daysAt(now, zone);
  if (day === null) return both;
  const one = both.filter((each) => each.day === day || each.which === day);
  if (one.length === 0)
    throw new OpenError(
      'bad_day',
      `Ask for today (${both[0].day}) or next_school_day (${both[1].day}).`,
    );
  return one;
}

class Call {
  private readonly url: URL;
  /** The hash of the key that was sent, once it has a key's form. */
  private hash: string | null = null;

  constructor(
    private readonly env: Env,
    private readonly request: Request,
    private readonly now: number,
  ) {
    this.url = new URL(request.url);
  }

  /** Who waits after `error`: the key's holder, or the network when the key is nobody's. */
  caller(error: OpenError): string {
    return this.hash === null || error.code === 'wrong_key'
      ? `network ${networkOf(clientIp(this.request))}`
      : `key ${this.hash}`;
  }

  async answer(): Promise<Response> {
    const path = this.url.pathname.slice(ROOT.length);
    if (!['closings', 'find', 'usage', 'chance'].includes(path))
      throw new OpenError(
        'no_such_path',
        'There is nothing at this address. Try /open/v1/closings, /open/v1/find or /open/v1/usage.',
      );
    if (this.request.method !== 'GET') throw new OpenError('only_get', 'Only GET works here.');
    const hash = await this.readKey();
    if (path === 'chance')
      throw new OpenError('not_in_plan', 'The chance of no school is not in your plan.');
    if (path === 'closings') return this.closings(hash);
    return path === 'find' ? this.find(hash) : this.usage(hash);
  }

  /** The hash of the key in the header; no database is asked, so a wrong form costs nothing. */
  private async readKey(): Promise<string> {
    for (const [name, value] of this.url.searchParams)
      if (/^(?:key|api_?key|token|access_?token)$/i.test(name) || value.trim().startsWith(PREFIX))
        throw new OpenError(
          'key_in_address',
          'Put the key in the header Authorization: Bearer <key>. Addresses end up in logs, so replace this key on the page.',
        );
    const sent = /^Bearer\s+(\S+)\s*$/i.exec(this.request.headers.get('Authorization') ?? '');
    if (sent === null)
      throw new OpenError(
        'no_key',
        `Send your key in the header Authorization: Bearer <key>. You get one at ${PAGE}.`,
      );
    if (!(await isKey(sent[1]!))) throw unknownKey();
    return (this.hash = await tokenHash(sent[1]!));
  }

  /** The key's account, when it can ask this now. A refusal is kept, so a loop asks no database. */
  private async holder(hash: string, ask: Ask | null, price: number): Promise<Held> {
    const known =
      kept(`any ${hash}`, this.now) ?? (ask === null ? null : kept(`${ask} ${hash}`, this.now));
    if (known !== null) throw known;
    return this.keeping(hash, ask, async () => {
      const held = await lookUp(this.env, hash, this.now);
      const no =
        held === null
          ? unknownKey()
          : ask === null
            ? stoppedError(held)
            : refusal(held, ask, price, this.now);
      if (held === null || no !== null) throw no ?? unknownKey();
      return held;
    });
  }

  private async keeping<T>(hash: string, ask: Ask | null, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof OpenError && FROM_DATABASE.has(error.code)) {
        const all = error.code === 'wrong_key' || error.code === 'key_stopped';
        keep(all ? `any ${hash}` : `${ask} ${hash}`, error, this.now);
      }
      throw error;
    }
  }

  private count(hash: string, held: Held, ask: Ask, price: number) {
    return this.keeping(hash, ask, () => count(this.env, held, hash, ask, price, this.now));
  }

  private async closings(hash: string): Promise<Response> {
    const question = questionIn(this.url);
    const { what } = question;
    // The date in words is checked before the database, where the id says which state's date it is.
    const known =
      what.by === 'state'
        ? zoneOf(what.state)
        : what.id.length === 8
          ? null
          : zoneOf(stateOf(what.id));
    if (known !== null) daysOf(question.day, this.now, known);
    const price = PRICES.closings;
    const held = await this.holder(hash, 'question', price);
    const answer = await this.work(question);
    const { used } = await this.count(hash, held, 'question', price);
    if (answer === null)
      throw what.by === 'school'
        ? new OpenError(
            'no_such_school',
            'No school has this id. Look for it with /open/v1/find. This call was counted.',
          )
        : new OpenError(
            'no_such_district',
            'No district has this id. Look for it with /open/v1/find. This call was counted.',
          );
    const { credit, link, ...rest } = answer;
    const calls = { cost: price, ...callsOf(planOf(held.plan), used, this.now) };
    return openJson(200, { ...rest, calls, credit, link });
  }

  /** The answer without its calls; null for an id that is not in the directory. */
  private async work({ what, day, fresh }: Question) {
    const reader = new Reader(this.now);
    const asked = (file: ClosingsFile, zone: string): Asked => ({
      file,
      days: daysOf(day, this.now, zone),
      zone,
      now: this.now,
    });
    if (what.by === 'state') {
      const { places, file } = await readState(reader, what.state, fresh);
      return stateAnswer(places, asked(file, zoneOf(what.state)));
    }
    if (what.by === 'district') {
      const { district, file } = await readDistrict(reader, what.id, fresh);
      return district && districtAnswer(district, asked(file, zoneOf(district.state)));
    }
    const { school, file } = await readSchool(reader, what.id, fresh);
    // A public school's date is its id's state's, as its district's is; a private one's its own.
    const state = what.id.length === 8 ? (school?.state ?? null) : stateOf(what.id);
    return school && schoolAnswer(school, asked(file, zoneOf(state)));
  }

  private async find(hash: string): Promise<Response> {
    const given = parametersOf(this.url, ['name', 'state']);
    const name = given.get('name') ?? '';
    if (!given.has('state') || plainName(name).length < LEAST || [...name].length > MOST)
      throw bad(
        `Send a name of ${LEAST} letters or more and a state, for example name=pine+hollow&state=mi.`,
      );
    const state = stateIn(given.get('state')!);
    const held = await this.holder(hash, 'find', PRICES.find);
    const found = await find(new Reader(this.now), name, state);
    const { used, finds } = await this.count(hash, held, 'find', PRICES.find);
    const plan = planOf(held.plan);
    return openJson(200, {
      ...found,
      calls: { cost: PRICES.find, ...callsOf(plan, used, this.now) },
      finds: findsOf(plan, finds, this.now),
    });
  }

  /**
   * What the account used. Free, and nothing is written: so the calls of a minute are counted in
   * memory, or a program that asks this in a loop would never be made to wait (slow.ts).
   */
  private async usage(hash: string): Promise<Response> {
    parametersOf(this.url, []);
    const again = kept(`usage ${hash}`, this.now);
    if (again !== null) throw again;
    const held = await this.holder(hash, null, 0);
    const plan = planOf(held.plan);
    if (!mayLook(hash, plan.a_minute, this.now)) {
      const no = tooFast(plan.a_minute, this.now);
      keep(`usage ${hash}`, no, this.now);
      throw no;
    }
    const { used, finds } = usedNow(held, this.now);
    return openJson(200, {
      plan: held.plan,
      calls: { limit: plan.calls, ...callsOf(plan, used, this.now) },
      a_minute: plan.a_minute,
      finds: { limit: plan.finds_a_day, ...findsOf(plan, finds, this.now) },
    });
  }
}
