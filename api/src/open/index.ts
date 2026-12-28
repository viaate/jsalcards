/**
 * The Snowlight API (docs/open-api.md): closings for other people's programs, by key. Everything
 * is under /open/v1/ and answers only while OPEN_API is "on" (wrangler.toml); otherwise
 * src/index.ts never gets here and the paths are unknown ones.
 *
 * Reading (closings, find, usage, chance) is here, open to every origin and with a key, and no key
 * does anything else: the admin's own opens none of the admin's routes. Making keys and the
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
import { districtChance, schoolChance } from './chance';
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
import { PRICES } from './plans';
import { keep, kept, mayLook, pause, waitFor } from './slow';
import { Reader, readDistrict, readSchool, readState, withChances } from './source';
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

/** What a key asks for. Usage is free, so it is no question. */
type Wish = Ask | 'chance' | 'usage';

/** Refusals the database gave: asked again at once, they are repeated without it. */
const FROM_DATABASE = new Set([
  'wrong_key',
  'key_stopped',
  'not_in_plan',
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

/** The one place that is asked for. */
function whatIn(given: ReadonlyMap<string, string>): What {
  const [by, ...others] = (['school', 'district', 'state'] as const).filter((n) => given.has(n));
  if (by === undefined || others.length > 0)
    throw bad('Ask for one thing: school, district or state.');
  const value = given.get(by)!;
  if (by === 'state') return { by, state: stateIn(value) };
  const id = value.toUpperCase();
  if (by === 'district' && !/^\d{7}$/.test(id)) throw bad('A district’s id is 7 digits.');
  if (by === 'school' && !/^(?:\d{12}|[0-9A-Z]{8})$/.test(id))
    throw bad('A school’s id is 12 digits, or 8 letters and digits for a private school.');
  if (id.length !== 8 && isOutside(id.slice(0, 2))) throw notCovered();
  return { by, id };
}

function questionIn(url: URL): Question {
  const given = parametersOf(url, ['school', 'district', 'state', 'day', 'fresh']);
  const what = whatIn(given);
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

/** An id that is not in the directory. The question was still answered, and so it is counted. */
function noSuch(by: 'school' | 'district', counted: boolean): OpenError {
  const more = counted ? ' This call was counted.' : '';
  return by === 'school'
    ? new OpenError(
        'no_such_school',
        `No school has this id. Look for it with /open/v1/find.${more}`,
      )
    : new OpenError(
        'no_such_district',
        `No district has this id. Look for it with /open/v1/find.${more}`,
      );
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
    if (path === 'closings') return this.closings(hash);
    if (path === 'chance') return this.chance(hash);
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
  private async holder(hash: string, wish: Wish, price: number): Promise<Held> {
    const known = kept(`any ${hash}`, this.now) ?? kept(`${wish} ${hash}`, this.now);
    if (known !== null) throw known;
    return this.keeping(hash, wish, async () => {
      const held = await lookUp(this.env, hash, this.now);
      if (held === null) throw unknownKey();
      const stopped = stoppedError(held);
      if (stopped !== null) throw stopped;
      const { calls, chance, a_minute } = held.has;
      if (wish === 'chance' && !chance)
        throw new OpenError('not_in_plan', 'The chance of no school is not in your plan.');
      // What no database counts is counted in memory, or a loop would never be made to wait: usage,
      // by its key, and all that is asked where there is no limit, by its account.
      const who = calls === null ? held.user_id : wish === 'usage' ? hash : null;
      if (who !== null && !mayLook(who, a_minute, this.now)) throw tooFast(a_minute, this.now);
      if (wish === 'usage') return held;
      const no = refusal(held, wish === 'find' ? 'find' : 'question', price, this.now);
      if (no !== null) throw no;
      return held;
    });
  }

  private async keeping<T>(hash: string, wish: Wish, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof OpenError && FROM_DATABASE.has(error.code)) {
        const all = error.code === 'wrong_key' || error.code === 'key_stopped';
        keep(all ? `any ${hash}` : `${wish} ${hash}`, error, this.now);
      }
      throw error;
    }
  }

  /** Counts an answer that is ready: what `calls` and `finds` say of it. */
  private async count(hash: string, held: Held, wish: Exclude<Wish, 'usage'>, price: number) {
    const ask = wish === 'find' ? 'find' : 'question';
    const { used, finds } = await this.keeping(hash, wish, () =>
      count(this.env, held, hash, ask, price, this.now),
    );
    // Where there is no limit an answer costs nothing.
    const cost = held.has.calls === null ? 0 : price;
    return {
      calls: { cost, ...callsOf(held.has, used, this.now) },
      finds: findsOf(held.has, finds, this.now),
    };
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
    const { calls } = await this.count(hash, held, 'question', price);
    if (answer === null) throw noSuch(what.by === 'school' ? 'school' : 'district', calls.cost > 0);
    const { credit, link, ...rest } = answer;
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

  /** The chance of no school, for a plan that has it: the site's own number, or why there is none. */
  private async chance(hash: string): Promise<Response> {
    const price = PRICES.chance;
    const held = await this.holder(hash, 'chance', price);
    const what = whatIn(parametersOf(this.url, ['school', 'district', 'state']));
    if (what.by === 'state')
      throw bad('The chance is for one school or one district, not for a whole state.');
    const reader = new Reader(this.now);
    let answer;
    if (what.by === 'school') {
      const { school, file, chances } = await withChances(reader, what.id, readSchool);
      answer = school && schoolChance(school, file, chances, this.now);
    } else {
      const { district, file, chances } = await withChances(reader, what.id, readDistrict);
      answer = district && districtChance(district, file, chances, this.now);
    }
    const { calls } = await this.count(hash, held, 'chance', price);
    if (answer === null) throw noSuch(what.by, calls.cost > 0);
    const { credit, link, ...rest } = answer;
    return openJson(200, { ...rest, calls, credit, link });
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
    return openJson(200, { ...found, ...(await this.count(hash, held, 'find', PRICES.find)) });
  }

  /** What the account used. Free, and nothing is written. */
  private async usage(hash: string): Promise<Response> {
    parametersOf(this.url, []);
    const held = await this.holder(hash, 'usage', 0);
    const plan = held.has;
    const { used, finds } = usedNow(held, this.now);
    return openJson(200, {
      plan: plan.name,
      calls: { limit: plan.calls, ...callsOf(plan, used, this.now) },
      a_minute: plan.a_minute,
      finds: { limit: plan.finds_a_day, ...findsOf(plan, finds, this.now) },
    });
  }
}
