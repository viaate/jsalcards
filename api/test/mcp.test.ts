import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { API, startApi, type Api } from './harness.ts';
import { closings, forecast, moduleOf, ms, startWorld, type World } from './open-world.ts';

/** /mcp, asked by the protocol's official client in both its ways, and by hand for its refusals. */
const AT = '2027-01-12T12:02:00Z';
const DAYS = ['2027-01-12', '2027-01-13'];
const HIGH = '269999000003';
const NEW = '2026-07-28';
const TOOL = 'is_school_closed';

let world: World;
before(async () => {
  world = await startWorld({ MCP: 'on' });
  world.host.now = ms(AT);
  world.host.closings = closings('2027-01-12T12:00:41Z', {
    '2027-01-12': [{ id: HIGH, status: 0 }],
  });
  world.host.forecast = forecast('2027-01-12T11:40:00Z', DAYS, {
    '2699990': {
      zone: 'America/Detroit',
      days: [
        [0.43, 0.2],
        [0.02, 0.1],
      ] as never,
    },
  });
});
after(() => world.api.close());

let network = 0;
const freshIp = (): string => `198.51.${++network}.7`;

/** The official client, connected to the Worker as it runs here. */
async function connected(mode: 'legacy' | 'auto' | { pin: string }) {
  const seen: { method: string; status: number; version: string | null }[] = [];
  const ip = freshIp();
  const transport = new StreamableHTTPClientTransport(new URL(`${API}/mcp`), {
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      headers.set('CF-Connecting-IP', ip);
      headers.set('X-Test-Now', String(ms(AT)));
      const answer = await world.api.mf.dispatchFetch(String(url), {
        method: init?.method ?? 'GET',
        headers: Object.fromEntries(headers),
        ...(init?.body == null ? {} : { body: String(init.body) }),
      });
      const sent = init?.body == null ? null : JSON.parse(String(init.body));
      seen.push({
        method: sent?.method ?? init?.method ?? 'GET',
        status: answer.status,
        version: headers.get('MCP-Protocol-Version'),
      });
      return new Response(answer.status === 202 ? null : await answer.text(), {
        status: answer.status,
        headers: Object.fromEntries(answer.headers),
      });
    },
  });
  const client = new Client({ name: 'a-test', version: '1.0.0' }, { versionNegotiation: { mode } });
  await client.connect(transport);
  return { client, seen };
}

/** One message by hand, in the new protocol where `meta` is not null. */
async function send(
  method: string,
  params: Record<string, unknown> = {},
  options: {
    meta?: Record<string, unknown> | null;
    headers?: Record<string, string | null>;
    ip?: string;
    api?: Api;
    raw?: unknown;
    http?: string;
  } = {},
) {
  const meta =
    options.meta === undefined
      ? {
          'io.modelcontextprotocol/protocolVersion': NEW,
          'io.modelcontextprotocol/clientCapabilities': {},
        }
      : options.meta;
  const headers: Record<string, string | null> = {
    'X-Test-Now': String(ms(AT)),
    'Content-Type': 'application/json',
    ...(meta === null
      ? {}
      : {
          'MCP-Protocol-Version': NEW,
          'Mcp-Method': method,
          ...(method === 'tools/call' ? { 'Mcp-Name': String(params.name) } : {}),
        }),
    ...options.headers,
  };
  const body = options.raw ?? {
    jsonrpc: '2.0',
    id: 7,
    method,
    params: meta === null ? params : { ...params, _meta: meta },
  };
  const http = options.http ?? 'POST';
  const answer = await (options.api ?? world.api).mf.dispatchFetch(`${API}/mcp`, {
    method: http,
    headers: {
      'CF-Connecting-IP': options.ip ?? freshIp(),
      ...(Object.fromEntries(Object.entries(headers).filter(([, v]) => v !== null)) as Record<
        string,
        string
      >),
    },
    ...(http === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
  const text = await answer.text();
  return {
    status: answer.status,
    headers: answer.headers,
    body: text === '' ? null : JSON.parse(text),
  };
}
const ask = (school: unknown, more: Record<string, unknown> = {}) => ({
  name: TOOL,
  arguments: { school, ...more },
});

describe('the switch', () => {
  it('is off as handed over, and off is an unknown path', async () => {
    const deployed = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
    assert.match(deployed, /^MCP = "(?:on|off)"$/m);
    for (const value of [undefined, 'off', 'ON']) {
      const api = await startApi(value === undefined ? {} : { MCP: value }, { clock: true });
      try {
        for (const http of ['POST', 'GET']) {
          const { status, body } = await send('ping', {}, { meta: null, api, http });
          assert.deepEqual([status, body], [404, { error: 'not_found' }]);
        }
      } finally {
        await api.close();
      }
    }
  });
});

describe('the official client', () => {
  for (const [name, mode, version] of [
    ['in the new protocol', 'auto', NEW],
    ['in the new protocol alone', { pin: NEW }, NEW],
    ['with initialize, as most do', 'legacy', '2025-11-25'],
  ] as const) {
    it(`asks ${name}`, async () => {
      const { client, seen } = await connected(mode);
      assert.equal(client.getServerVersion()?.name, 'snowlight');
      const { tools } = await client.listTools();
      assert.equal(tools.length, 1);
      const tool = tools[0]!;
      assert.equal(tool.name, TOOL);
      assert.equal(tool.annotations?.readOnlyHint, true);
      assert.ok(tool.outputSchema);
      // The client itself checks each answer against the output schema.
      const answer = await client.callTool(ask('Pine Hollow HS'));
      assert.notEqual(answer.isError, true);
      const typed = answer.structuredContent as Record<string, any>;
      assert.equal(typed.match, 'one');
      assert.equal(typed.matches[0].id, HIGH);
      assert.equal(typed.matches[0].status.code, 'closed');
      const [first, second] = answer.content as { type: string; text: string }[];
      assert.equal(first!.text, typed.answer);
      assert.match(
        first!.text,
        /^Pine Hollow High School in Pine Hollow, MI is closed on Tue, Jan 12/,
      );
      assert.deepEqual(JSON.parse(second!.text), typed);
      // Several, none, and a chance of a district: each is an answer the schema knows.
      for (const [school, match] of [
        ['Bellmoor Academy', 'several'],
        ['Two Rivers', 'one'],
        ['Zzzz High', 'none'],
        ['Pine Hollow Area Schools', 'one'],
        ['Pine Holow High School', 'close'],
      ]) {
        const next = await client.callTool(ask(school, { state: 'Michigan' }));
        assert.equal((next.structuredContent as any).match, match, school);
      }
      await client.close();
      const calls = seen.filter(({ method }) => method === 'tools/call');
      assert.ok(calls.every((call) => call.version === version && call.status === 200));
      assert.equal(
        seen.some(({ method }) => method === 'initialize'),
        mode === 'legacy',
      );
    });
  }
});

describe('the new protocol', () => {
  it('names its versions and what it can do', async () => {
    const { status, body } = await send('server/discover');
    assert.equal(status, 200);
    assert.equal(body.id, 7);
    assert.equal(body.result.resultType, 'complete');
    assert.equal(body.result.supportedVersions[0], NEW);
    assert.deepEqual(body.result.capabilities, { tools: {} });
    assert.equal(body.result.cacheScope, 'public');
    assert.equal(typeof body.result.ttlMs, 'number');
    assert.equal(body.result._meta['io.modelcontextprotocol/serverInfo'].name, 'snowlight');
  });

  it('gives lists and answers with their result type', async () => {
    const { result } = (await send('tools/list')).body;
    assert.deepEqual([result.resultType, result.cacheScope], ['complete', 'public']);
    const called = (await send('tools/call', ask('Pine Hollow High School'))).body.result;
    assert.equal(called.resultType, 'complete');
    assert.equal('ttlMs' in called, false);
  });

  it('refuses a version it does not speak, and says which it does', async () => {
    const meta = {
      'io.modelcontextprotocol/protocolVersion': '1900-01-01',
      'io.modelcontextprotocol/clientCapabilities': {},
    };
    const { status, body } = await send(
      'tools/list',
      {},
      {
        meta,
        headers: { 'MCP-Protocol-Version': '1900-01-01' },
      },
    );
    assert.equal(status, 400);
    assert.equal(body.error.code, -32022);
    assert.equal(body.error.data.requested, '1900-01-01');
    assert.ok(body.error.data.supported.includes(NEW));
  });

  it('refuses headers that are missing or say something else than the body', async () => {
    for (const headers of [
      { 'MCP-Protocol-Version': null },
      { 'MCP-Protocol-Version': '2025-11-25' },
      { 'Mcp-Method': null },
      { 'Mcp-Method': 'tools/list' },
      { 'Mcp-Name': null },
      { 'Mcp-Name': 'another' },
      { 'Mcp-Name': '=?base64?%%?=' },
    ] as Record<string, string | null>[]) {
      const { status, body } = await send('tools/call', ask('Pine Hollow'), { headers });
      assert.deepEqual([status, body.error.code], [400, -32020], JSON.stringify(headers));
      assert.equal(body.id, 7);
    }
    const coded = await send('tools/call', ask('Pine Hollow High School'), {
      headers: { 'Mcp-Name': `=?base64?${Buffer.from(TOOL).toString('base64')}?=` },
    });
    assert.equal(coded.status, 200);
  });

  it('refuses a request without what each one has to carry', async () => {
    const only = { 'io.modelcontextprotocol/protocolVersion': NEW };
    for (const meta of [only, {}]) {
      const { status, body } = await send('tools/list', {}, { meta });
      assert.deepEqual([status, body.error.code], [400, -32602]);
    }
  });

  it('answers 404 for a method it does not have, initialize and ping among them', async () => {
    for (const method of ['initialize', 'ping', 'resources/list', 'subscriptions/listen']) {
      const { status, body } = await send(method);
      assert.deepEqual([status, body.error.code], [404, -32601], method);
    }
  });
});

describe('the protocols before it', () => {
  it('agree on a version, or offer the newest of them', async () => {
    for (const [wanted, given] of [
      ['2025-11-25', '2025-11-25'],
      ['2025-06-18', '2025-06-18'],
      ['2025-03-26', '2025-03-26'],
      ['2024-11-05', '2025-11-25'],
      [NEW, '2025-11-25'],
    ]) {
      const params = {
        protocolVersion: wanted,
        capabilities: {},
        clientInfo: { name: 't', version: '1' },
      };
      const { status, body, headers } = await send('initialize', params, { meta: null });
      assert.equal(status, 200);
      assert.equal(body.result.protocolVersion, given);
      assert.equal(headers.get('Mcp-Session-Id'), null);
    }
  });

  it('take ping, and a version header that is one of theirs', async () => {
    const pong = await send('ping', {}, { meta: null });
    assert.deepEqual(pong.body, { jsonrpc: '2.0', id: 7, result: {} });
    const headers = { 'MCP-Protocol-Version': '2025-06-18' };
    assert.equal((await send('tools/list', {}, { meta: null, headers })).status, 200);
    const odd = await send(
      'tools/list',
      {},
      {
        meta: null,
        headers: { 'MCP-Protocol-Version': 'soon' },
      },
    );
    assert.equal(odd.status, 400);
    const none = await send('resources/list', {}, { meta: null });
    assert.deepEqual([none.status, none.body.error.code], [200, -32601]);
  });

  it('may send several messages at once in the oldest one, with one question', async () => {
    const message = (id: number, method: string, params = {}) => ({
      jsonrpc: '2.0',
      id,
      method,
      params,
    });
    const raw = [
      message(1, 'ping'),
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      message(2, 'tools/call', ask('Pine Hollow High School')),
      message(3, 'tools/call', ask('Pine Hollow High School')),
    ];
    const { status, body } = await send('', {}, { meta: null, raw });
    assert.equal(status, 200);
    assert.deepEqual(
      body.map((each: { id: number }) => each.id),
      [1, 2, 3],
    );
    assert.equal(body[1].result.isError, undefined);
    assert.equal(body[2].result.isError, true);
    const headers = { 'MCP-Protocol-Version': '2025-11-25' };
    assert.equal((await send('', {}, { meta: null, raw, headers })).status, 400);
    assert.equal((await send('', {}, { meta: null, raw: '[]' })).status, 400);
  });
});

describe('the door', () => {
  it('takes only POST, and a browser of any site may use it', async () => {
    for (const http of ['GET', 'DELETE', 'PUT']) {
      const { status, headers } = await send('', {}, { http, meta: null });
      assert.deepEqual([status, headers.get('Allow')], [405, 'POST, OPTIONS']);
    }
    const headers = { Origin: 'https://example.com' };
    const asked = await send('tools/list', {}, { headers });
    assert.deepEqual([asked.status, asked.headers.get('Access-Control-Allow-Origin')], [200, '*']);
    const before = await send('', {}, { http: 'OPTIONS', meta: null, headers });
    assert.equal(before.status, 204);
    assert.match(before.headers.get('Access-Control-Allow-Headers') ?? '', /Mcp-Method/);
    for (const Origin of ['null', 'example', 'file://x'])
      assert.equal((await send('tools/list', {}, { headers: { Origin } })).status, 403, Origin);
  });

  it('answers what is no message, and nothing to what wants no answer', async () => {
    for (const [raw, status, code] of [
      ['{"jsonrpc":', 400, -32700],
      ['{}', 400, -32600],
      ['7', 400, -32600],
      ['{"jsonrpc":"2.0","id":null,"method":"ping"}', 400, -32600],
      [`{"jsonrpc":"2.0","id":1,"method":"ping","params":[]}`, 400, -32602],
      [JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'x'.repeat(20_000) }), 413, -32600],
    ] as const) {
      const answer = await send('', {}, { meta: null, raw });
      assert.deepEqual([answer.status, answer.body.error.code], [status, code], raw.slice(0, 50));
    }
    const raw = { jsonrpc: '2.0', method: 'notifications/initialized' };
    const quiet = await send('', {}, { meta: null, raw });
    assert.deepEqual([quiet.status, quiet.body], [202, null]);
  });

  it('refuses an unknown tool, and tells a model what a question lacks', async () => {
    const unknown = await send('tools/call', { name: 'open_doors', arguments: {} });
    assert.deepEqual([unknown.status, unknown.body.error.code], [400, -32602]);
    assert.equal(unknown.body.error.message, 'Unknown tool: open_doors');
    const broken = await send('tools/call', { name: TOOL, arguments: 'x' });
    assert.equal(broken.body.error.code, -32602);
    for (const [params, says] of [
      [{ name: TOOL }, /Give `school`/],
      [ask(7), /Give `school`/],
      [ask('!'), /Give `school`/],
      [ask('Pine Hollow', { state: 'Ontario' }), /has to be a US state/],
      [ask('Pine Hollow', { state: 4 }), /has to be a US state/],
    ] as const) {
      const { status, body } = await send('tools/call', params);
      assert.deepEqual([status, body.result.isError], [200, true]);
      assert.match(body.result.content[0].text, says);
      assert.equal('structuredContent' in body.result, false);
    }
  });

  it('writes nothing to the database and reads nothing from it', async () => {
    const { headers } = await send('tools/call', ask('Pine Hollow High School'));
    assert.equal(headers.get('X-Test-Rows'), '0,0');
    assert.equal(headers.get('X-Test-Calls'), '0');
  });

  it('answers a network that asks too much politely, and no other one', async () => {
    const ip = freshIp();
    const { LIMITS } = await moduleOf<typeof import('../src/brake.ts')>('brake.ts');
    for (let n = 0; n < LIMITS.minute; n++)
      assert.equal((await send('ping', {}, { meta: null, ip })).status, 200);
    const question = await send('tools/call', ask('Pine Hollow High School'), { ip });
    assert.deepEqual([question.status, question.body.result.isError], [200, true]);
    assert.match(question.body.result.content[0].text, /too many questions .* Ask again in 60 sec/);
    assert.equal(question.headers.get('Retry-After'), '60');
    const list = await send('tools/list', {}, { ip });
    assert.deepEqual([list.status, list.body.error.code], [429, 429]);
    assert.equal((await send('tools/list')).status, 200);
    const later = { 'X-Test-Now': String(ms(AT) + 60_000) };
    assert.equal((await send('tools/list', {}, { ip, headers: later })).status, 200);
  });

  it('counts everybody of one connection as one', async () => {
    const { askerOf } = await moduleOf<typeof import('../src/brake.ts')>('brake.ts');
    assert.equal(askerOf('2001:db8:77:1::1'), askerOf('2001:db8:77:ffff::9'));
    assert.notEqual(askerOf('2001:db8:77:1::1'), askerOf('2001:db8:78:1::1'));
    assert.equal(askerOf('203.0.113.9'), '203.0.113.0/24');
  });

  it('has a most a day for each network, wide enough for a tool with many users', async () => {
    const { Brake, LIMITS } = await moduleOf<typeof import('../src/brake.ts')>('brake.ts');
    const brake = new Brake();
    const tooMany = (network: string, now: number) => brake.tooMany(network, now);
    const start = ms('2027-02-01T00:00:00Z');
    let at = start;
    const next = () => (at += 1_100);
    // One every nine seconds, all day long.
    assert.ok(LIMITS.day >= 10_000);
    for (let n = 0; n < LIMITS.day; n++) assert.equal(tooMany('a', next()), null);
    assert.ok(tooMany('a', next())! > 3_600);
    // Nobody else is shut out by it, however many ask.
    for (let n = 0; n < 3 * LIMITS.day; n++) assert.equal(tooMany(`b${n % 9}`, next()), null);
    assert.equal(tooMany('a', start + 86_400_000), null);
  });
});
