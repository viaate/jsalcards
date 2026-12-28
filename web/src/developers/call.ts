/**
 * The page's own way to ask the accounts API for an account's keys. Not the map's (account/api.ts):
 * that one is the map's code, and it doesn't tell "all places are taken" from a server that is down.
 */

/** Where the map keeps the session (account/session.ts TOKEN_KEY). This page only reads it. */
export const SESSION_KEY = 'snowlight:session';
/** How long one question may take, in ms. */
const PATIENCE = 20_000;

export class CallError extends Error {
  constructor(
    /** 0 when no answer came. */
    readonly status: number,
    /** The server's word for what is wrong, or ''. */
    readonly code: string,
  ) {
    super(`${String(status)} ${code}`);
  }
}

export type Call = (method: string, path: string, body?: unknown) => Promise<unknown>;

/** The session of whoever is logged in on the map in this browser, or null. */
export function sessionToken(): string | null {
  try {
    const token = localStorage.getItem(SESSION_KEY);
    return token !== null && /^[A-Za-z0-9_-]{43}$/u.test(token) ? token : null;
  } catch {
    return null;
  }
}

/** Asks `root` with this session; throws a CallError for every answer that is no success. */
export function callWith(root: string | null, token: string): Call {
  return async (method, path, body) => {
    if (root === null) throw new CallError(0, '');
    let response: Response;
    try {
      response = await fetch(root + path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? null : JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(PATIENCE),
      });
    } catch {
      throw new CallError(0, '');
    }
    const answer = (await response.json().catch(() => null)) as { error?: unknown } | null;
    if (!response.ok || answer === null) {
      throw new CallError(response.status, typeof answer?.error === 'string' ? answer.error : '');
    }
    return answer;
  };
}
