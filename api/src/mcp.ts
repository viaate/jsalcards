/**
 * /mcp: the same question for an AI model's tools (Model Context Protocol, streamable HTTP), behind
 * its own switch, MCP in wrangler.toml (docs/ask.md). One tool, read only, no login, no session:
 * every request stands alone and is answered with plain JSON.
 *
 * It speaks the protocol of 2026-07-28, in which each request names its version, and for the many
 * clients that still open with `initialize` the ones before it. Which one a request is in, the
 * request itself says: only the new one has its version in `params._meta`.
 *
 * Its brakes are in this running copy of the Worker alone, as those of open/slow.ts: a question
 * never writes to the database, and so no count is shared by all copies.
 */
import { ask, stateGiven, type Asked } from './ask';
import { TEXT_MOST } from './finder';
import { HttpError, clientIp, networkOf, readText } from './http';
import { Unreadable } from './open/answer';
import { plainName } from './search';

const MODERN = '2026-07-28';
/** Newest first: what `initialize` answers to a version it does not know. */
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const VERSIONS = [MODERN, ...LEGACY];
/** What a legacy request without a version header is in, by the protocol. */
const UNSAID = '2025-03-26';

const SERVER = {
  name: 'snowlight',
  title: 'Snowlight: school closings and snow day chances',
  version: '1.0.0',
  websiteUrl: 'https://snowlightmap.com',
};
const INSTRUCTIONS =
  'Snowlight knows which US schools and districts have posted a closing or delay, and their chance of a snow day. Ask is_school_closed with the name as the person said it, and give them its answer sentence.';

const MOST_BODY = 16_384;
/** The most messages of one batch (only 2025-03-26 has those), and only one may be a question. */
const MOST_BATCH = 10;

// --- The brakes -----------------------------------------------------------------------------------

/**
 * A network's requests a minute and a day, and everybody's a day. An AI service asks for all its
 * users from a few networks, so theirs are wide; the last is a tenth of the site's free 100,000.
 */
export const LIMITS = { minute: 60, day: 2_000, all: 10_000 };
const MOST_NETWORKS = 2_000;
const DAY_MS = 86_400_000;

/** Whom a brake counts as one. IPv6 is given out by the /48, which has 65,536 of networkOf's /64. */
export const askerOf = (ip: string): string =>
  networkOf(ip).replace(/^([^:]+:[^:]+:[^:]+):[^:]+::\/64$/u, '$1::/48');

let day = -1;
let all = 0;
const networks = new Map<string, { minute: number; now: number; today: number }>();

/** Counts one request; the seconds until the next may come where this one is too many, or null. */
export function tooMany(network: string, now: number): number | null {
  const today = Math.floor(now / DAY_MS);
  if (today !== day || networks.size > MOST_NETWORKS) networks.clear();
  if (today !== day) all = 0;
  day = today;
  const minute = Math.floor(now / 60_000);
  const had = networks.get(network) ?? { minute, now: 0, today: 0 };
  if (had.minute !== minute) {
    had.minute = minute;
    had.now = 0;
  }
  networks.set(network, had);
  const tomorrow = Math.ceil(((today + 1) * DAY_MS - now) / 1000);
  if (all >= LIMITS.all || had.today >= LIMITS.day) return tomorrow;
  if (had.now >= LIMITS.minute) return Math.ceil(((minute + 1) * 60_000 - now) / 1000);
  had.now++;
  had.today++;
  all++;
  return null;
}

// --- The tool ------------------------------------------------------------------------------------

const TOOL = 'is_school_closed';
const text = (description?: string) => ({
  type: 'string',
  ...(description === undefined ? {} : { description }),
});
const orNull = (type: string, description?: string) => ({
  type: [type, 'null'],
  ...(description === undefined ? {} : { description }),
});
const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
});
const posted = {
  code: {
    type: 'string',
    enum: [
      'none_posted',
      'closed',
      'delayed',
      'remote',
      'early_dismissal',
      'some_schools',
      'no_report',
    ],
  },
  for_date: text('The day it is for'),
  text: text(),
};

const TOOLS = [
  {
    name: TOOL,
    title: 'Is school closed? Snow day chance',
    description:
      'Is a US school or school district closed, delayed or remote today or tomorrow, and what is its chance of a snow day? Use it for "is school closed", "snow day chance", "is there a delay", "will there be school tomorrow". Tell the person `answer`. If `match` is "several", ask which one they mean. No closing posted does not mean the school is open.',
    inputSchema: {
      type: 'object',
      properties: {
        school: {
          ...text(
            'The school or district as the person said it, with its city if known, or a ZIP code: "Lincoln High School Tacoma"',
          ),
          minLength: 2,
          maxLength: TEXT_MOST,
        },
        state: text('US state, two letters or its name. Leave out if not known.'),
      },
      required: ['school'],
      additionalProperties: false,
    },
    outputSchema: object({
      answer: text('One sentence to tell the person'),
      match: {
        type: 'string',
        enum: ['one', 'several', 'close', 'none'],
        description: 'several: ask which. close: no such name, these come nearest.',
      },
      match_count: { type: 'integer' },
      matches: {
        type: 'array',
        items: object({
          kind: { type: 'string', enum: ['school', 'district'] },
          name: text(),
          city: orNull('string'),
          state: text(),
          grades: orNull('string'),
          id: text(),
          url: text(),
          status: object({
            ...posted,
            updated_at: orNull('string', 'When the closings were last read'),
            posted_at: orNull('string'),
            reason: orNull('string'),
            delay_minutes: orNull('number'),
            time: orNull('string'),
            other_days: { type: 'array', items: object(posted) },
          }),
          chance: object({
            available: { type: 'boolean' },
            percent: orNull('number', 'Chance of no school that day'),
            for_date: orNull('string'),
            updated_at: orNull('string'),
            reason: orNull('string', 'Why there is no chance now'),
            next_available_date: orNull('string', 'The day the next chance shows'),
            next_for_date: orNull('string'),
            text: text(),
          }),
          answer: text(),
        }),
      },
    }),
    annotations: {
      title: 'Is school closed? Snow day chance',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
];

// --- Messages ------------------------------------------------------------------------------------

type Id = string | number | null;
type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const PARSE = -32700;
const INVALID_REQUEST = -32600;
const NO_METHOD = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL = -32603;
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_VERSION = -32022;
/** Ours, outside the numbers JSON-RPC and the protocol keep: too many requests. */
const TOO_MANY = 429;

/** A protocol error, with the HTTP status it has in the new protocol. */
class Refused extends Error {
  constructor(
    readonly status: number,
    readonly code: number,
    message: string,
    readonly data?: Fields,
  ) {
    super(message);
  }
}

const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
} as const;
const PREFLIGHT = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Max-Age': '86400',
} as const;

const reply = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...headers } });

const errorOf = (id: Id | undefined, { code, message, data }: Refused): Fields => ({
  jsonrpc: '2.0',
  ...(id === undefined ? {} : { id }),
  error: { code, message, ...(data === undefined ? {} : { data }) },
});

/** A tool's own "no": the model reads it and can mend its question. */
const toolError = (message: string): Fields => ({
  content: [{ type: 'text', text: message }],
  isError: true,
});

const waitText = (seconds: number): string =>
  seconds > 90
    ? 'Snowlight had too many questions here today. Ask again tomorrow, or see https://snowlightmap.com.'
    : `Snowlight had too many questions from here just now. Ask again in ${seconds} seconds.`;

/** Answers tools/call. */
async function callTool(params: Fields, now: number, wait: number | null): Promise<Fields> {
  if (typeof params.name !== 'string')
    throw new Refused(
      400,
      INVALID_PARAMS,
      "Invalid params for tools/call: 'name' must be a string",
    );
  if (params.name !== TOOL)
    throw new Refused(400, INVALID_PARAMS, `Unknown tool: ${params.name.slice(0, 100)}`);
  const given = params.arguments ?? {};
  if (!isFields(given))
    throw new Refused(
      400,
      INVALID_PARAMS,
      "Invalid params for tools/call: 'arguments' must be an object",
    );
  if (wait !== null) return toolError(waitText(wait));
  const { school, state: where } = given;
  if (typeof school !== 'string' || plainName(school).length < 2)
    return toolError(
      'Give `school`: the name of a school or district, such as "Lincoln High School Tacoma".',
    );
  const state =
    where === undefined || where === null
      ? null
      : typeof where === 'string'
        ? stateGiven(where)
        : undefined;
  if (state === undefined)
    return toolError(
      '`state` has to be a US state, as two letters or its name, such as "WA". Leave it out if it is not known.',
    );
  let answer: Asked;
  try {
    ({ answer } = await ask(school.trim().slice(0, TEXT_MOST + 1), state, now));
  } catch (error) {
    // A constant word, never what was asked.
    console.error('mcp', error instanceof Unreadable ? error.message : 'failed');
    return toolError('Snowlight could not look this up now. Try again in a minute.');
  }
  // The sentence first, for a model that reads no further; then all of it, as the protocol asks for
  // clients that don't know structuredContent.
  return {
    content: [
      { type: 'text', text: answer.answer },
      { type: 'text', text: JSON.stringify(answer) },
    ],
    structuredContent: answer,
  };
}

/** A header's value, where it is in the protocol's base64 form too; null for none or a broken one. */
function headerOf(request: Request, name: string): string | null {
  const value = request.headers.get(name)?.trim() ?? null;
  const coded = value === null ? null : /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/u.exec(value);
  if (!coded) return value;
  try {
    const bytes = Uint8Array.from(atob(coded[1]!), (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

const unsupported = (requested: string): Refused =>
  new Refused(400, UNSUPPORTED_VERSION, 'Unsupported protocol version', {
    supported: VERSIONS,
    requested: requested.slice(0, 100),
  });

/** A request in the new protocol: its headers have to say what its body says. */
async function modern(
  request: Request,
  method: string,
  params: Fields,
  meta: Fields,
  now: number,
  wait: number | null,
): Promise<Fields> {
  const same = (header: string, value: unknown): void => {
    const said = headerOf(request, header);
    if (said === null)
      throw new Refused(400, HEADER_MISMATCH, `Missing or broken header: ${header}`);
    if (said !== value)
      throw new Refused(
        400,
        HEADER_MISMATCH,
        `Header mismatch: ${header} does not match the value in the body`,
      );
  };
  const version = meta[VERSION_KEY];
  if (typeof version !== 'string')
    throw new Refused(400, INVALID_PARAMS, `Invalid params: _meta needs ${VERSION_KEY}`);
  same('MCP-Protocol-Version', version);
  if (version !== MODERN) throw unsupported(version);
  same('Mcp-Method', method);
  if (method === 'tools/call') same('Mcp-Name', params.name);
  if (!isFields(meta[CAPABILITIES_KEY]))
    throw new Refused(400, INVALID_PARAMS, `Invalid params: _meta needs ${CAPABILITIES_KEY}`);
  const whole = (result: Fields): Fields => ({
    resultType: 'complete',
    ...result,
    _meta: { 'io.modelcontextprotocol/serverInfo': SERVER },
  });
  // Neither changes but with a new version of the Worker.
  const kept = { ttlMs: 3_600_000, cacheScope: 'public' };
  switch (method) {
    case 'server/discover':
      return whole({
        supportedVersions: VERSIONS,
        capabilities: { tools: {} },
        instructions: INSTRUCTIONS,
        ...kept,
      });
    case 'tools/list':
      return whole({ tools: TOOLS, ...kept });
    case 'tools/call':
      return whole(await callTool(params, now, wait));
    default:
      throw new Refused(404, NO_METHOD, 'Method not found');
  }
}

const VERSION_KEY = 'io.modelcontextprotocol/protocolVersion';
const CAPABILITIES_KEY = 'io.modelcontextprotocol/clientCapabilities';

/** A request in a protocol before it. */
async function legacy(
  method: string,
  params: Fields,
  now: number,
  wait: number | null,
): Promise<Fields> {
  switch (method) {
    case 'initialize': {
      const wanted = params.protocolVersion;
      if (typeof wanted !== 'string')
        throw new Refused(200, INVALID_PARAMS, 'Invalid params: protocolVersion must be a string');
      return {
        protocolVersion: LEGACY.includes(wanted) ? wanted : LEGACY[0],
        capabilities: { tools: {} },
        serverInfo: SERVER,
        instructions: INSTRUCTIONS,
      };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS };
    case 'tools/call':
      return callTool(params, now, wait);
    default:
      throw new Refused(200, NO_METHOD, 'Method not found');
  }
}

/** Answers one message: its status and body, or no body for one that wants no answer. */
async function answerTo(
  request: Request,
  message: unknown,
  now: number,
  wait: number | null,
): Promise<{ status: number; body: Fields | null }> {
  const id: Id | undefined =
    isFields(message) && (typeof message.id === 'string' || typeof message.id === 'number')
      ? message.id
      : undefined;
  let status = 200;
  try {
    if (!isFields(message) || message.jsonrpc !== '2.0')
      throw new Refused(400, INVALID_REQUEST, 'Invalid request');
    const { method, params = {} } = message;
    if (typeof method !== 'string') {
      // An answer to a question this server never asks: taken, and that is all.
      if (id !== undefined && ('result' in message || 'error' in message))
        return { status: 202, body: null };
      throw new Refused(400, INVALID_REQUEST, 'Invalid request');
    }
    if (!('id' in message)) return { status: 202, body: null };
    if (id === undefined) throw new Refused(400, INVALID_REQUEST, 'Invalid request: id');
    if (!isFields(params)) throw new Refused(400, INVALID_PARAMS, 'Invalid params');
    const meta = isFields(params._meta) ? params._meta : {};
    const header = headerOf(request, 'MCP-Protocol-Version');
    const isModern = VERSION_KEY in meta || header === MODERN;
    if (!isModern && header !== null && !LEGACY.includes(header)) throw unsupported(header);
    if (wait !== null && method !== 'tools/call') throw new Refused(429, TOO_MANY, waitText(wait));
    const result = isModern
      ? await modern(request, method, params, meta, now, wait)
      : await legacy(method, params, now, wait);
    return { status, body: { jsonrpc: '2.0', id, result } };
  } catch (error) {
    let said: Refused;
    if (error instanceof Refused) said = error;
    else {
      console.error('mcp', 'unhandled');
      said = new Refused(500, INTERNAL, 'Internal error');
    }
    status = said.status;
    return { status, body: errorOf(id, said) };
  }
}

/** Only a web page has an origin, and any may ask: this door knows nobody and keeps nothing. */
function isOrigin(origin: string | null): boolean {
  if (origin === null) return true;
  try {
    const url = new URL(origin);
    return /^https?:$/u.test(url.protocol) && url.origin === origin.toLowerCase();
  } catch {
    return false;
  }
}

/** The whole door. */
export async function mcp(request: Request, now: number): Promise<Response> {
  if (!isOrigin(request.headers.get('Origin')))
    return reply(403, errorOf(undefined, new Refused(403, INVALID_REQUEST, 'Invalid Origin')));
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: PREFLIGHT });
  if (request.method !== 'POST')
    return reply(
      405,
      errorOf(undefined, new Refused(405, INVALID_REQUEST, 'This address takes only POST')),
      { Allow: 'POST, OPTIONS' },
    );
  const wait = tooMany(askerOf(clientIp(request)), now);
  const later: Record<string, string> = wait === null ? {} : { 'Retry-After': String(wait) };
  let sent: unknown;
  try {
    sent = JSON.parse(await readText(request, MOST_BODY));
  } catch (error) {
    const large = error instanceof HttpError;
    return reply(
      large ? 413 : 400,
      errorOf(
        undefined,
        large
          ? new Refused(413, INVALID_REQUEST, 'Request too large')
          : new Refused(400, PARSE, 'Parse error'),
      ),
    );
  }
  if (!Array.isArray(sent)) {
    const { status, body } = await answerTo(request, sent, now, wait);
    return body === null
      ? new Response(null, { status, headers: { 'Access-Control-Allow-Origin': '*' } })
      : reply(status, body, later);
  }
  // Several messages at once: only the protocol of 2025-03-26 has them.
  const version = request.headers.get('MCP-Protocol-Version') ?? UNSAID;
  if (version !== UNSAID || sent.length === 0 || sent.length > MOST_BATCH)
    return reply(
      400,
      errorOf(undefined, new Refused(400, INVALID_REQUEST, 'Send one message at a time')),
    );
  const answers: Fields[] = [];
  let asked = false;
  for (const message of sent) {
    const question = isFields(message) && message.method === 'tools/call';
    const { body } =
      question && asked
        ? await answerTo(request, message, now, 1)
        : await answerTo(request, message, now, wait);
    asked ||= question;
    if (body !== null) answers.push(body);
  }
  return answers.length === 0
    ? new Response(null, { status: 202, headers: { 'Access-Control-Allow-Origin': '*' } })
    : reply(200, answers, later);
}
