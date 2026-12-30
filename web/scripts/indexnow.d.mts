/** Types of scripts/indexnow.mjs, for the tests that check it. */
type Env = Readonly<Record<string, string | undefined>>;

export const ENDPOINT: string;
export function refusal(env: Env): string | null;
export function requestFor(
  settings: unknown,
  record: unknown,
):
  | {
      readonly body: {
        readonly host: string;
        readonly key: string;
        readonly keyLocation: string;
        readonly urlList: readonly string[];
      };
    }
  | { readonly none: string };
export function tell(
  folder: string,
  dry: boolean,
  env: Env,
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>,
  settings?: unknown,
  hold?: string | null,
): Promise<string>;
export function heldUntil(retryAfter: string | null, now: number): number;
