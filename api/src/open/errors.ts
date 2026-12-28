/**
 * What the Snowlight API says when it can't answer (docs/open-api.md, Errors). The codes never
 * change; the sentences may. Each says what to do next.
 */

export const PAGE = 'https://snowlightmap.com/developers/';

const STATUS = {
  no_such_path: 404,
  only_get: 405,
  key_in_address: 400,
  no_key: 401,
  wrong_key: 401,
  bad_question: 400,
  not_covered: 400,
  bad_day: 400,
  key_stopped: 403,
  not_in_plan: 403,
  too_fast: 429,
  month_used_up: 429,
  finds_used_up: 429,
  all_used_today: 429,
  no_such_school: 404,
  no_such_district: 404,
  too_many_today: 503,
  updating: 503,
  no_fresh_data: 503,
  try_again: 503,
} as const;

export type OpenCode = keyof typeof STATUS;

export class OpenError extends Error {
  readonly status: number;
  constructor(
    readonly code: OpenCode,
    message: string,
    /** When asking again can help, in Unix ms. */
    readonly until: number | null = null,
  ) {
    super(message);
    this.status = STATUS[code];
  }
}

export const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'Retry-After',
} as const;

export function openJson(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...headers } });
}

/** The answer an error gives at `now`. */
export function errorAnswer(error: OpenError, now: number): Response {
  const wait = error.until === null ? null : Math.max(1, Math.ceil((error.until - now) / 1000));
  return openJson(
    error.status,
    {
      error: error.code,
      message: error.message,
      help: PAGE,
      ...(wait === null ? {} : { retry_after: wait }),
    },
    {
      ...(wait === null ? {} : { 'Retry-After': String(wait) }),
      ...(error.code === 'only_get' ? { Allow: 'GET, OPTIONS' } : {}),
    },
  );
}

/** Our own fault, or a host's: nothing was counted. */
export function tryAgain(now: number): OpenError {
  return new OpenError(
    'try_again',
    'We could not answer. This call was not counted. Try again in a minute.',
    now + 60_000,
  );
}
