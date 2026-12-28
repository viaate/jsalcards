/**
 * What each plan of the Snowlight API holds, what a question costs, and how much all keys together
 * may use in a day (docs/open-api.md, For us). The one place with these numbers.
 *
 * Only the free plan is on. The two others are prepared and named nowhere outside this file: they
 * have no price, no route gives one to an account, and no code here talks to a payment company.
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

/** Whether the chance of no school can be asked for. Not yet: its route only says no. */
export const CHANCE_READY = false;

export interface Plan {
  readonly on: boolean;
  /** Calls a month (UTC). */
  readonly calls: number;
  /** Calls and finds in one clock minute. */
  readonly a_minute: number;
  readonly finds_a_day: number;
  /** Whether it may ask for the chance of no school. */
  readonly chance: boolean;
  /** US dollars a month; null: no price is set, so the plan cannot be on. */
  readonly dollars: number | null;
  readonly kinds: Readonly<Record<Kind, boolean>>;
}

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
    on: true,
    calls: 100,
    a_minute: 10,
    finds_a_day: 50,
    chance: false,
    dollars: 0,
    kinds: {
      broadcaster_list: true,
      aggregator_list: true,
      state_board: true,
      county_office: true,
      district_site: true,
      admin: true,
    },
  },
  builder: {
    on: false,
    calls: 5_000,
    a_minute: 60,
    finds_a_day: 500,
    chance: true,
    dollars: null,
    kinds: OURS_ALONE,
  },
  newsroom: {
    on: false,
    calls: 50_000,
    a_minute: 120,
    finds_a_day: 2_000,
    chance: true,
    dollars: null,
    kinds: OURS_ALONE,
  },
} as const satisfies Record<string, Plan>;

/** The plan a stored name means: free for one that is not there or not on. */
export function planOf(name: string): Plan {
  const plan = (PLANS as Readonly<Record<string, Plan>>)[name];
  return plan?.on === true ? plan : PLANS.free;
}

/** Calls a question costs. */
export const PRICES = { closings: 1, chance: 5, find: 0 } as const;

/** Keys one account can have. */
export const MAX_KEYS = 2;
/** The terms a new key's owner agrees to. */
export const TERMS = 1;

/*
 * For all keys together. The free database writes 100,000 rows a day for the whole site, and a big
 * storm day needs up to 93,000 of them (docs/notify.md). A question or a find writes 2 rows and a
 * change of a key at most 5, so these come to 4,500.
 */
export const ASKS_A_DAY = 1_500;
export const FINDS_A_DAY = 500;
export const CHANGES_A_DAY = 100;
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
