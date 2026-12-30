/**
 * GET /ask?q=<whatever somebody types>&state=<state>: the finder's answer (ask.ts) as one small page
 * of plain words, for AI readers that open one page and stop, and for people (docs/ask.md). The
 * sentence comes first, then each school with its status, day, time, chance and own page. No key, no
 * script. `format=json` gives what /v1/search gives.
 *
 * It is known as https://api.snowlightmap.com/ask, through the door (open-door/), and answers on the
 * Worker's own address too. Its limits are those of brake.ts. Nothing is logged but a constant word,
 * and nobody's question is written down.
 */
import {
  ASK,
  ASK_EXAMPLE,
  ASK_EXAMPLES,
  INDEX_PATH,
  SITE,
  askAddress,
  statePath,
} from '../../web/src/pages/slug.ts';
import { STATES } from '../../web/src/search/states.ts';
import { ask, daysText, stateGiven, type Answered, type Asked } from './ask';
import { Brake, askerOf } from './brake';
import { SAID_MOST, TEXT_MOST } from './finder';
import { clientIp } from './http';
import { Unreadable } from './open/answer';
import { pause, waitFor } from './open/slow';
import { plainName, search } from './search';

const LIST = `${SITE}${INDEX_PATH}`;

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'Retry-After',
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
} as const;
const PAGE = {
  ...HEADERS,
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
} as const;

const brake = new Brake();

const escaped = (text: string): string =>
  text.replace(/[&<>"]/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? '&quot;');

/**
 * An address in words, and a short link to it. Some readers keep the words of a page and drop its
 * links, and some throw away a page whose words are mostly links.
 */
const link = (address: string, rel = ''): string =>
  `${escaped(address)} <a href="${escaped(address)}"${rel}>Open</a>`;
const asking = (q: string): string => link(askAddress(q), ' rel="nofollow"');

/** The whole page: `body` is markup, `title` and `asked` are not. */
function page(title: string, body: readonly string[], asked = '', state = ''): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escaped(title)}</title>
<style>body{max-width:42rem;margin:auto;padding:1rem;font:1.1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}input,button{font:inherit;padding:.4rem;box-sizing:border-box}input{width:min(100%,24rem)}</style>
</head>
<body>
<main>
<article>
${body.join('\n')}
</article>
</main>
<form action="/ask"><label>School, city and state:<br><input name="q" maxlength="${TEXT_MOST}" value="${escaped(asked)}"></label> ${state === '' ? '' : `<input type="hidden" name="state" value="${escaped(state)}">`}<button>Ask</button></form>
</body>
</html>
`;
}

const placed = ({ name, city, state }: Answered): string =>
  city === null ? `${name} (${state})` : `${name} in ${city}, ${state}`;

/** One school or district: what is posted, for which day, when that was read, its chance, its page. */
function lines(match: Answered): string[] {
  const { status, chance, url } = match;
  const said = daysText(status);
  if (status.updated_text !== null) said.push(`Closings last read at ${status.updated_text}`);
  return [
    `<h2>${escaped(placed(match))}</h2>`,
    `<p>${escaped(`${said.join('. ')}.`)}</p>`,
    `<p>${escaped(chance.text)}.</p>`,
    `<p>Its own page: ${link(url)}</p>`,
  ];
}

/** On every page here: what else there is, in words with each address. */
const MORE = [
  `<p>All schools, state by state: ${link(LIST)}</p>`,
  `<p>The live map: ${link(`${SITE}/`)}</p>`,
  '<p>Snowlight has no schools in Alaska or Hawaii.</p>',
];
const AGAIN = [
  `<p>To ask about another school or district, open ${ASK}?q= with its name, city and state after the “=”, with a plus sign for each space. For example: ${asking(ASK_EXAMPLE)}</p>`,
  ...MORE,
];

/** What the page says that the sentence does not: that a list with no name on it is no promise. */
function caution({ matches }: Asked): string[] {
  // Of any day, or of some of a district's schools.
  const isUnnamed = ({ status }: Answered): boolean =>
    /No closing|Nothing posted/u.test(daysText(status).join());
  if (matches.some(isUnnamed))
    return [
      '<p>No closing posted does not mean that a school is open. Some closings never reach Snowlight, and it does not know every holiday. The school has the last word.</p>',
    ];
  return matches.length === 0 ? [] : ['<p>The school has the last word.</p>'];
}

function answerPage(asked: string, answer: Asked): string {
  return page(
    // Never what was typed: a chat shows a page's title with its link, and it would be our words.
    'Is it closed? Snowlight',
    [
      `<h1>You asked: “${escaped(asked)}”</h1>`,
      `<p><b>${escaped(answer.answer)}</b></p>`,
      ...answer.matches.flatMap(lines),
      ...caution(answer),
      ...AGAIN,
    ],
    asked,
  );
}

/** The page where nothing is asked; `state` is the one it was opened for, which its box keeps. */
function empty(state: string): string {
  const name = STATES.find(([code]) => code === state.toUpperCase())?.[1];
  const heading = `Ask Snowlight about one school${name === undefined ? '' : ` in ${name}`}`;
  return page(
    heading,
    [
      `<h1>${heading}</h1>`,
      '<p>This address tells if one US school or district has posted a closing or a delay, and its chance of a snow day. Put its name, city and state after “?q=”, in any words you like.</p>',
      '<p>Examples:</p>',
      '<ul>',
      ...[
        ...ASK_EXAMPLES,
        'is Pioneer High School in Ann Arbor closed today',
        'Ann Arbor Public Schools snow day tomorrow',
      ].map((q) => `<li>${asking(q)}</li>`),
      '</ul>',
      '<p>Each answer is made when you ask. For a newer one, open the same address again a minute later.</p>',
      `<p>Programs can add “&amp;format=json”: ${link(`${askAddress(ASK_EXAMPLE)}&format=json`, ' rel="nofollow"')}</p>`,
      ...(name === undefined
        ? []
        : [`<p>Schools in ${name}: ${link(`${SITE}${statePath(state)}`)}</p>`]),
      ...MORE,
    ],
    '',
    state,
  );
}

const respond = (status: number, body: string, headers: Record<string, string>): Response =>
  new Response(body, { status, headers: { ...PAGE, ...headers } });

/** The longest a refusal waits here: longer, and many a tool gives up and sees no page at all. */
const WAIT_MOST = 8_000;

/** Too many from one network: said in plain words, and slower each time. */
async function refused(who: string, seconds: number, now: number, isJson: boolean) {
  const ms = Math.min(waitFor(`ask ${who}`, now), WAIT_MOST);
  if (ms > 0) await pause.wait(ms);
  const wait = { 'Retry-After': String(seconds), 'Cache-Control': 'no-store' };
  const hours = Math.ceil(seconds / 3_600);
  // Over a minute, it is the day's limit.
  const words =
    (seconds <= 60
      ? `Too many questions came from your network at once. Ask again in ${seconds} seconds.`
      : `Too many questions came from your network today. Ask again in ${hours === 1 ? 'an hour' : `${hours} hours`}.`) +
    ' This says nothing of any school.';
  if (isJson)
    return Response.json(
      { error: 'too_many', message: words, retry_after: seconds },
      { status: 429, headers: { ...HEADERS, ...wait } },
    );
  return respond(
    429,
    page('Snowlight: ask again soon', [
      '<h1>Too many questions</h1>',
      `<p>${words}</p>`,
      `<p>Each school’s own page has its answer too: ${link(LIST)}</p>`,
    ]),
    wait,
  );
}

/** How to ask here for JSON, in place of /v1/search's own words: that address is not at the door. */
const JSON_USAGE =
  'GET /ask?q=<school or district with its city, 2 letters or more>&state=<two-letter state, e.g. mo; may be left out>&format=json';

async function answerTo(request: Request, url: URL, now: number): Promise<Response> {
  const isJson = url.searchParams.get('format')?.toLowerCase() === 'json';
  const who = askerOf(clientIp(request));
  const wait = brake.tooMany(who, now);
  if (wait !== null) return refused(who, wait, now, isJson);
  if (isJson) {
    const found = await search(url, now, JSON_USAGE);
    const answer = new Response(found.body, found);
    for (const [name, value] of Object.entries(HEADERS)) answer.headers.set(name, value);
    return answer;
  }
  const given = url.searchParams.get('state');
  const state = stateGiven(given);
  // No such state: it is one more word of the question.
  const text = `${url.searchParams.get('q') ?? ''}${state === undefined ? ` ${given ?? ''}` : ''}`
    // No sign that turns the page's own words around, and none that closes its quotes.
    .replace(/[“”\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim()
    .slice(0, TEXT_MOST + 1);
  if (plainName(text).length < 2)
    return respond(200, empty(state?.toLowerCase() ?? ''), {
      'Cache-Control': 'public, max-age=300',
    });
  const said = text.slice(0, SAID_MOST).replace(/[\ud800-\udbff]$/u, '');
  try {
    const { answer, unread } = await ask(text, state ?? null, now);
    return respond(200, answerPage(said, answer), {
      'Cache-Control': unread ? 'no-store' : 'public, max-age=60',
    });
  } catch (error) {
    // A constant word, never what was asked.
    console.error('ask', error instanceof Unreadable ? error.message : 'failed');
    return respond(
      503,
      page(
        'Snowlight: try again in a minute',
        [
          '<h1>Snowlight could not look now</h1>',
          `<p>Snowlight could not look this up now, so it can’t say if the school is closed. Try again in a minute, or find the school’s own page here: ${link(LIST)}</p>`,
        ],
        said,
      ),
      { 'Cache-Control': 'no-store', 'Retry-After': '60' },
    );
  }
}

/** The route, for GET, HEAD and OPTIONS. */
export async function askPage(request: Request, now: number): Promise<Response> {
  if (request.method === 'OPTIONS')
    return new Response(null, {
      status: 204,
      headers: { ...HEADERS, 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' },
    });
  const answer = await answerTo(request, new URL(request.url), now);
  return request.method === 'HEAD' ? new Response(null, answer) : answer;
}
