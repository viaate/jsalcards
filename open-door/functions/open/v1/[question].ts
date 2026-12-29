/**
 * The door of https://api.snowlightmap.com (docs/open-door.md): hands a question of the Snowlight
 * API to the Worker snowlight-api and gives its answer back as it came. Only the four reading
 * addresses go through; making keys and the admin's part never do. public/_routes.json sends
 * nothing else here, and this looks again.
 *
 * Nothing is logged: a question carries somebody's key.
 */

const QUESTIONS = ['/open/v1/closings', '/open/v1/find', '/open/v1/usage', '/open/v1/chance'];
const METHODS = ['GET', 'HEAD', 'OPTIONS'];
const HELP = 'https://snowlightmap.com/developers/';

interface Context {
  readonly request: Request;
  readonly env: {
    readonly API: { fetch(request: Request): Promise<Response> };
  };
}

export async function onRequest({ request, env }: Context): Promise<Response> {
  if (!QUESTIONS.includes(new URL(request.url).pathname) || !METHODS.includes(request.method))
    return own(404, {
      error: 'no_such_path',
      message: 'There is nothing at this address. Questions are asked with GET.',
      help: HELP,
    });

  const asked = new Request(request);
  asked.headers.delete('Cookie');
  // The Worker slows down callers by network, which it reads from CF-Connecting-IP. Cloudflare
  // writes that header itself and refuses a request that brings its own. X-Real-IP can stand in for
  // it between Workers, so it never says anything else.
  const from = request.headers.get('CF-Connecting-IP');
  if (from === null) asked.headers.delete('X-Real-IP');
  else asked.headers.set('X-Real-IP', from);

  let answer: Response;
  try {
    answer = await env.API.fetch(asked);
  } catch {
    // The Worker is not there, or broke off: what the API itself says when it can't answer.
    return own(
      503,
      {
        error: 'try_again',
        message: 'We could not answer. Try again in a minute.',
        help: HELP,
        retry_after: 60,
      },
      { 'Retry-After': '60' },
    );
  }
  if (!answer.headers.has('Set-Cookie')) return answer;
  const plain = new Response(answer.body, answer);
  plain.headers.delete('Set-Cookie');
  return plain;
}

/** An answer of the door's own, in the form of the API's errors. */
function own(status: number, body: object, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Retry-After',
      ...headers,
    },
  });
}
