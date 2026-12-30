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
import { ASK, ASK_EXAMPLE, INDEX_PATH, SITE, askAddress } from '../../web/src/pages/slug.ts';
import { ask, clockText, dayText, stateGiven, type Answered, type Asked } from './ask';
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
<style>body{max-width:42rem;margin:auto;padding:1rem;font:1.1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}input,button{font:inherit;padding:.4rem}input{width:min(100%,24rem)}</style>
</head>
<body>
<main>
<article>
${body.join('\n')}
</article>
</main>
<form action="/ask"><input name="q" aria-label="School, city and state" maxlength="${TEXT_MOST}" value="${escaped(asked)}"> ${state === '' ? '' : `<input type="hidden" name="state" value="${escaped(state)}">`}<button>Ask</button></form>
</body>
</html>
`;
}

/** "7:00 AM on Tue, Jan 12", from a time with the school's own offset. */
const readAt = (iso: string): string =>
  `${clockText(Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16)))} on ${dayText(iso.slice(0, 10))}, local time`;

const placed = ({ name, city, state }: Answered): string =>
  city === null ? `${name} (${state})` : `${name} in ${city}, ${state}`;

/** One school or district: what is posted, for which day, when that was read, its chance, its page. */
function lines(match: Answered): string[] {
  const { status, chance, url } = match;
  const at =
    status.updated_at === null ? '' : ` Closings last read at ${readAt(status.updated_at)}.`;
  const also = status.other_days.map(({ text }) => ` Also posted: ${text}.`).join('');
  return [
    `<h2>${escaped(placed(match))}</h2>`,
    `<p>${escaped(`${status.text}.${also}${at}`)}</p>`,
    `<p>${escaped(chance.text)}.</p>`,
    `<p>Its own page: ${link(url)}</p>`,
  ];
}

const AGAIN = [
  `<p>To ask about another school or district, open ${ASK}?q= with its name, city and state after the “=”, with a plus sign for each space. For example: ${asking(ASK_EXAMPLE)}</p>`,
  `<p>All schools, state by state: ${link(LIST)}</p>`,
];

/** What the page says that the sentence does not: that a list with no name on it is no promise. */
function caution({ matches }: Asked): string[] {
  if (matches.some(({ status }) => status.code === 'none_posted'))
    return [
      '<p>No closing posted does not mean that a school is open. Some closings never reach Snowlight, and it does not know every holiday. The school has the last word.</p>',
    ];
  return matches.length === 0 ? [] : ['<p>The school has the last word.</p>'];
}

function answerPage(asked: string, answer: Asked): string {
  return page(
    `${asked}: closed or not? Snowlight`,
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
const empty = (state: string): string =>
  page(
    'Ask Snowlight about one school',
    [
      '<h1>Ask Snowlight about one school</h1>',
      '<p>This address tells if one US school or district has posted a closing or a delay, and its chance of a snow day. Put its name, city and state after “?q=”, in any words you like.</p>',
      '<p>Examples:</p>',
      '<ul>',
      ...[
        ASK_EXAMPLE,
        'is Pioneer High School in Ann Arbor closed today',
        'Denver Public Schools snow day tomorrow',
      ].map((q) => `<li>${asking(q)}</li>`),
      '</ul>',
      `<p>Programs can add “&amp;format=json”. All schools, state by state: ${link(LIST)}</p>`,
    ],
    '',
    state,
  );

const respond = (status: number, body: string, headers: Record<string, string>): Response =>
  new Response(body, { status, headers: { ...PAGE, ...headers } });

const inWords = (seconds: number): string =>
  seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;

/** Too many from one network, or from everybody: said in plain words, and slower each time. */
async function refused(who: string, seconds: number, now: number, isJson: boolean) {
  const ms = waitFor(`ask ${who}`, now);
  if (ms > 0) await pause.wait(ms);
  const wait = { 'Retry-After': String(seconds), 'Cache-Control': 'no-store' };
  const words = `Too many questions came at once. Ask again in ${inWords(seconds)}.`;
  if (isJson)
    return Response.json(
      { error: 'too_many', message: words, retry_after: seconds },
      { status: 429, headers: { ...HEADERS, ...wait } },
    );
  return respond(
    429,
    page('Snowlight: ask again soon', [
      '<h1>Too many questions at once</h1>',
      `<p>${words} This says nothing of any school.</p>`,
      `<p>Each school’s own page has its answer too: ${link(LIST)}</p>`,
    ]),
    wait,
  );
}

async function answerTo(request: Request, url: URL, now: number): Promise<Response> {
  const isJson = url.searchParams.get('format')?.toLowerCase() === 'json';
  const who = askerOf(clientIp(request));
  const wait = brake.tooMany(who, now);
  if (wait !== null) return refused(who, wait, now, isJson);
  if (isJson) {
    const found = await search(url, now);
    const answer = new Response(found.body, found);
    for (const [name, value] of Object.entries(HEADERS)) answer.headers.set(name, value);
    return answer;
  }
  const given = url.searchParams.get('state');
  const state = stateGiven(given);
  // No such state: it is one more word of the question.
  const text = `${url.searchParams.get('q') ?? ''}${state === undefined ? ` ${given ?? ''}` : ''}`
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, TEXT_MOST + 1);
  if (plainName(text).length < 2)
    return respond(200, empty(state?.toLowerCase() ?? ''), {
      'Cache-Control': 'public, max-age=300',
    });
  const said = text.slice(0, SAID_MOST).replace(/[\ud800-\udbff]$/u, '');
  try {
    const { answer } = await ask(text, state ?? null, now);
    return respond(200, answerPage(said, answer), { 'Cache-Control': 'public, max-age=60' });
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
