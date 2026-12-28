/**
 * What each plan of the Snowlight API holds, what a question costs, and how much all keys together
 * may use in a day (docs/open-api.md, For us). The one place with these numbers.
 *
 * Everybody has the free plan. The admin's own account has the owner's, which no stored word can
 * give (planOf). The two others are off, prepared and named nowhere outside this file: they have no
 * price, no route gives one to an account, and no code here talks to a payment company.
 */

/**
 * The kinds of list a closing can come from, by the pipeline's own names
 * (pipeline/snowlight/live/provenance.py SourceType).
 */
export const KINDS = [
  'broadcaster_list',
  'aggregator_list',
  'state_board',
  'county_office',
  'district_site',
  'admin',
] as const;
export type Kind = (typeof KINDS)[number];

/**
 * Whether the published closings say which kind of list each one came from. They do not yet, so no
 * plan that leaves a kind out can work. Once they do: a closing with an unknown kind counts as
 * `broadcaster_list`, one that several lists gave may go out when any of their kinds may, and one
 * held back is answered `not_in_plan`, never `no_report`.
 */
export const ROWS_HAVE_KINDS = false;

/** Whether the chance of no school can be asked for (chance.ts). Only the owner's plan has it. */
export const CHANCE_READY = true;

export interface Plan {
  readonly name: string;
  readonly on: boolean;
  /** Calls a month (UTC). Null: no limit, and then nothing it asks is counted or written down. */
  readonly calls: number | null;
  /** Calls and finds in one clock minute. */
  readonly a_minute: number;
  /** Null together with `calls`. */
  readonly finds_a_day: number | null;
  /** Whether it may ask for the chance of no school. */
  readonly chance: boolean;
  /** US dollars a month; null: no price is set, so the plan cannot be on. */
  readonly dollars: number | null;
  readonly kinds: Readonly<Record<Kind, boolean>>;
}

const EVERY_KIND: Plan['kinds'] = {
  broadcaster_list: true,
  aggregator_list: true,
  state_board: true,
  county_office: true,
  district_site: true,
  admin: true,
};
/** The paid plans' start: only what our own team enters. Each other kind is a decision of its own. */
const OURS_ALONE: Plan['kinds'] = {
  broadcaster_list: false,
  aggregator_list: false,
  state_board: false,
  county_office: false,
  district_site: false,
  admin: true,
};

export const PLANS = {
  free: {
    name: 'free',
    on: true,
    calls: 100,
    a_minute: 10,
    finds_a_day: 50,
    chance: false,
    dollars: 0,
    kinds: EVERY_KIND,
  },
  builder: {
    name: 'builder',
    on: false,
    calls: 5_000,
    a_minute: 60,
    finds_a_day: 500,
    chance: true,
    dollars: null,
    kinds: OURS_ALONE,
  },
  newsroom: {
    name: 'newsroom',
    on: false,
    calls: 50_000,
    a_minute: 120,
    finds_a_day: 2_000,
    chance: true,
    dollars: null,
    kinds: OURS_ALONE,
  },
} as const satisfies Record<string, Plan>;

/**
 * The admin's own: no limit a month or a day, and no part of what all keys together may use. It is
 * not one of PLANS, so an account that has its name stored has the free plan like any other. The
 * limit of a minute is a brake for a program gone wild, and counted in memory alone (slow.ts).
 */
export const OWNER: Plan = {
  name: 'owner',
  on: true,
  calls: null,
  a_minute: 600,
  finds_a_day: null,
  chance: true,
  dollars: 0,
  kinds: EVERY_KIND,
};

/**
 * An account's plan: the owner's when it is the admin's account (count.ts isOwner), else the one its
 * stored name means, which is free for one that is not there or not on.
 */
export function planOf(name: string, isOwner: boolean): Plan {
  if (isOwner) return OWNER;
  const plan = Object.hasOwn(PLANS, name) ? PLANS[name as keyof typeof PLANS] : PLANS.free;
  return plan.on ? plan : PLANS.free;
}

/** Calls a question costs. */
export const PRICES = { closings: 1, chance: 5, find: 0 } as const;

/** Keys one account can have. */
export const MAX_KEYS = 2;
/** The terms a new key's owner agrees to. */
export const TERMS = 1;

/*
 * For all keys together, without the admin's. The free database writes 100,000 rows a day for the
 * whole site, and a big storm day needs up to 93,000 of them (docs/notify.md). A question or a find
 * writes 2 rows and a change of a key at most 6, so these come to 2,900.
 */
export const ASKS_A_DAY = 1_000;
export const FINDS_A_DAY = 300;
export const CHANGES_A_DAY = 50;
/** Changes of keys one account can make in a day. */
export const CHANGES_FROM_ONE = 10;
/** Accounts with a key: 300 of them using all their calls make 1,000 a day. */
export const MAX_ACCOUNTS = 300;

/**
 * The largest live/closings.json, unpacked, that a whole state, and one school or district, are
 * answered from: more does not fit in the 10 ms of computing a request has (measured in
 * docs/open-api.md, How big a storm can be). Dec 15, 2026, the biggest day so far, was 26,860 bytes.
 */
export const STATE_BYTES = 81_920;
export const ONE_BYTES = 196_608;
