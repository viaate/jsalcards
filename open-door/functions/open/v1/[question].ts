/**
 * The door of https://api.snowlightmap.com (docs/open-door.md): hands a question of the Snowlight
 * API to the Worker snowlight-api and gives its answer back as it came. Only the four reading
 * addresses go through; making keys and the admin's part never do. public/_routes.json sends
 * nothing else here, and this looks again.
 *
 * Nothing is logged: a question carries somebody's key.
 */

import { METHODS, pass, type Context } from "../../../pass.ts";

const QUESTIONS = [
  "/open/v1/closings",
  "/open/v1/find",
  "/open/v1/usage",
  "/open/v1/chance",
];
const HELP = "https://snowlightmap.com/developers/";

export async function onRequest(context: Context): Promise<Response> {
  const { request } = context;
  if (
    !QUESTIONS.includes(new URL(request.url).pathname) ||
    !METHODS.includes(request.method)
  )
    return own(404, {
      error: "no_such_path",
      message:
        "There is nothing at this address. Questions are asked with GET.",
      help: HELP,
    });

  return (
    (await pass(context)) ??
    // The Worker is not there, or broke off: what the API itself says when it can't answer.
    own(
      503,
      {
        error: "try_again",
        message: "We could not answer. Try again in a minute.",
        help: HELP,
        retry_after: 60,
      },
      { "Retry-After": "60" },
    )
  );
}

/** An answer of the door's own, in the form of the API's errors. */
function own(
  status: number,
  body: object,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Retry-After",
      ...headers,
    },
  });
}
