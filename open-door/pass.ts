/**
 * How the door (docs/open-door.md) hands a question to the Worker snowlight-api: the caller's own
 * network goes with it, and no cookie passes, in or out. Nothing is logged.
 */

export interface Context {
  readonly request: Request;
  readonly env: {
    readonly API: { fetch(request: Request): Promise<Response> };
  };
}

export const METHODS = ["GET", "HEAD", "OPTIONS"];

/** The Worker's answer as it came; null where the Worker is not there or broke off. */
export async function pass({
  request,
  env,
}: Context): Promise<Response | null> {
  const asked = new Request(request);
  asked.headers.delete("Cookie");
  // The Worker slows down callers by network, which it reads from CF-Connecting-IP. Cloudflare
  // writes that header itself and refuses a request that brings its own. X-Real-IP can stand in for
  // it between Workers, so it never says anything else.
  const from = request.headers.get("CF-Connecting-IP");
  if (from === null) asked.headers.delete("X-Real-IP");
  else asked.headers.set("X-Real-IP", from);

  let answer: Response;
  try {
    answer = await env.API.fetch(asked);
  } catch {
    return null;
  }
  if (!answer.headers.has("Set-Cookie")) return answer;
  const plain = new Response(answer.body, answer);
  plain.headers.delete("Set-Cookie");
  return plain;
}
