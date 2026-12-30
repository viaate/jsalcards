/**
 * https://api.snowlightmap.com/ask, one school's answer as a page of plain words (docs/ask.md): the
 * Worker's own /ask, through the door. Where the Worker is not there, breaks, or is still one that has
 * no /ask, it says so in plain words and names the school list. public/ask.html has the same words, for
 * a day whose requests are used up: Cloudflare then serves the files alone.
 *
 * Nothing is logged, and nobody's question is written down.
 */

import { METHODS, pass, type Context } from "../pass.ts";

const LIST = "https://snowlightmap.com/schools/";
const WORDS =
  "Snowlight could not look this up now, so it can’t say if the school is closed. Try again later.";
const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Snowlight: try again later</title>
</head>
<body>
<main>
<article>
<h1>Snowlight could not answer now</h1>
<p>${WORDS}</p>
<p>Every school also has a page of its own with its answer. Find it in the school list, state by state: <a href="${LIST}">${LIST}</a></p>
</article>
</main>
</body>
</html>
`;

export async function onRequest(context: Context): Promise<Response> {
  const { request } = context;
  if (!METHODS.includes(request.method))
    return new Response(null, {
      status: 405,
      headers: { Allow: METHODS.join(", ") },
    });
  const answer = await pass(context);
  // Its own 503 is in plain words. Any other fault of a server is a page of Cloudflare's.
  if (
    answer !== null &&
    answer.status !== 404 &&
    (answer.status < 500 || answer.status === 503)
  )
    return answer;
  const isJson =
    new URL(request.url).searchParams.get("format")?.toLowerCase() === "json";
  const body = isJson
    ? JSON.stringify({ error: "try_again", message: WORDS, help: LIST })
    : PAGE;
  return new Response(request.method === "HEAD" ? null : body, {
    status: 503,
    headers: {
      "Content-Type": isJson
        ? "application/json; charset=utf-8"
        : "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Retry-After": "60",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
