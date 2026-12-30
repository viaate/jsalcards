// @vitest-environment node
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { onRequest as ask } from '../../open-door/functions/ask.ts';
import { onRequest } from '../../open-door/functions/open/v1/[question].ts';

const file = (name: string): string =>
  readFileSync(new URL(`../../open-door/${name}`, import.meta.url), 'utf8');
const ROOT = 'https://api.snowlightmap.com';
const QUESTIONS = ['/open/v1/closings', '/open/v1/find', '/open/v1/usage', '/open/v1/chance'];

/** Knocks at the door, with a Worker behind it that keeps what it was asked. */
async function knock(
  path: string,
  init: RequestInit = {},
  worker: () => Response | Promise<Response> = () => new Response('{}'),
  door = onRequest,
): Promise<{ answer: Response; asked: Request[] }> {
  const asked: Request[] = [];
  const API = {
    fetch(request: Request): Promise<Response> {
      asked.push(request);
      return Promise.resolve(worker());
    },
  };
  return {
    answer: await door({ request: new Request(ROOT + path, init), env: { API } }),
    asked,
  };
}

describe('the door of the Snowlight API (open-door/)', () => {
  it('lets the four questions through, and gives the answer back as it came', async () => {
    for (const path of QUESTIONS)
      for (const method of ['GET', 'HEAD', 'OPTIONS']) {
        const from = new Response(null, {
          status: 429,
          headers: { 'Retry-After': '6', 'Access-Control-Allow-Origin': '*', ETag: '"a"' },
        });
        const { answer, asked } = await knock(
          `${path}?name=a%20b&day=today`,
          { method },
          () => from,
        );
        expect(answer).toBe(from);
        expect(asked).toHaveLength(1);
        expect(asked[0]?.method).toBe(method);
        expect(asked[0]?.url).toBe(`${ROOT}${path}?name=a%20b&day=today`);
      }
  });

  it('answers everything else itself, the keys and the admin first of all', async () => {
    const others: [string, string][] = [
      ...QUESTIONS.flatMap((path) =>
        ['POST', 'PUT', 'PATCH', 'DELETE'].map((method): [string, string] => [method, path]),
      ),
      ['GET', '/open/v1/keys'],
      ['POST', '/open/v1/keys'],
      ['GET', '/open/v1/admin/use'],
      ['GET', '/open/v1/closings/'],
      ['GET', '/open/v1/Closings'],
      ['GET', '/open/v1/%63losings'],
      ['GET', '/open/v1//closings'],
      ['GET', '/open/v2/closings'],
      ['GET', '/v1/me'],
      ['GET', '/'],
    ];
    for (const [method, path] of others) {
      const { answer, asked } = await knock(path, { method });
      expect(asked, `${method} ${path}`).toEqual([]);
      expect(answer.status).toBe(404);
      expect(((await answer.json()) as { error: string }).error).toBe('no_such_path');
    }
  });

  it('passes the key and the caller’s own network on, and no cookie either way', async () => {
    const { answer, asked } = await knock(
      '/open/v1/usage',
      {
        headers: {
          Authorization: 'Bearer made-up',
          Cookie: 'session=made-up',
          Origin: 'https://example.org',
          'CF-Connecting-IP': '203.0.113.9',
          'X-Real-IP': '198.51.100.1',
        },
      },
      () =>
        new Response('{"a":1}', { status: 203, headers: { 'Set-Cookie': 'a=1', 'X-Odd': 'b' } }),
    );
    expect(Object.fromEntries(asked[0]?.headers ?? [])).toEqual({
      authorization: 'Bearer made-up',
      origin: 'https://example.org',
      'cf-connecting-ip': '203.0.113.9',
      'x-real-ip': '203.0.113.9',
    });
    expect(answer.status).toBe(203);
    expect(answer.headers.get('Set-Cookie')).toBeNull();
    expect(answer.headers.get('X-Odd')).toBe('b');
    expect(await answer.text()).toBe('{"a":1}');

    const nobody = await knock('/open/v1/usage', { headers: { 'X-Real-IP': '198.51.100.1' } });
    expect(nobody.asked[0]?.headers.has('X-Real-IP')).toBe(false);
  });

  it('says try_again when the Worker is not there', async () => {
    const { answer } = await knock('/open/v1/usage', {}, () => Promise.reject(new Error('gone')));
    expect(answer.status).toBe(503);
    expect(answer.headers.get('Retry-After')).toBe('60');
    expect(answer.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await answer.json()).toMatchObject({ error: 'try_again', retry_after: 60 });
  });

  it('sends only the questions to the Functions: the rest are files, which cost nothing', () => {
    expect(JSON.parse(file('public/_routes.json'))).toEqual({
      version: 1,
      include: ['/ask', ...QUESTIONS],
      exclude: [],
    });
    const help = 'https://snowlightmap.com/developers/';
    expect(JSON.parse(file('public/index.html'))).toEqual({
      api: 'Snowlight',
      help,
      ask: `${ROOT}/ask`,
    });
    expect(JSON.parse(file('public/404.html'))).toMatchObject({ error: 'no_such_path', help });
    expect(file('public/_headers')).toContain('Content-Type: application/json');
  });

  it('is bound to the accounts API’s own Worker, and logs nothing', () => {
    const name = /^name = "(.+)"$/mu;
    const worker = name.exec(
      readFileSync(new URL('../../api/wrangler.toml', import.meta.url), 'utf8'),
    );
    expect(file('wrangler.toml')).toContain(
      `[[services]]\nbinding = "API"\nservice = "${worker?.[1] ?? ''}"\n`,
    );
    for (const code of ['functions/open/v1/[question].ts', 'functions/ask.ts', 'pass.ts'])
      expect(file(code)).not.toContain('console');
  });
});

describe('/ask at the door', () => {
  const LIST = 'https://snowlightmap.com/schools/';

  it('gives the Worker’s page back as it came, with the caller’s network and no cookie', async () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS'])
      for (const status of [200, 429, 503]) {
        const from = new Response(null, { status, headers: { 'X-Robots-Tag': 'noindex' } });
        const headers = { 'CF-Connecting-IP': '203.0.113.9', Cookie: 'a=1' };
        const path = '/ask?q=oak%20glen+school&state=mi&format=json';
        const { answer, asked } = await knock(path, { method, headers }, () => from, ask);
        expect(answer).toBe(from);
        expect(asked[0]?.url).toBe(ROOT + path);
        expect(asked[0]?.headers.get('X-Real-IP')).toBe('203.0.113.9');
        expect(asked[0]?.headers.has('Cookie')).toBe(false);
      }
  });

  it('says so in plain words where the Worker is gone, breaks or has no /ask yet', async () => {
    for (const worker of [
      () => Promise.reject(new Error('gone')),
      () => new Response('{"error":"not_found"}', { status: 404 }),
      () => new Response('error code: 1102', { status: 500 }),
      () => new Response('error code: 1101', { status: 530 }),
    ]) {
      const { answer } = await knock('/ask?q=oak+glen', {}, worker, ask);
      expect(answer.status).toBe(503);
      expect(answer.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
      expect(answer.headers.get('Cache-Control')).toBe('no-store');
      expect(answer.headers.get('X-Robots-Tag')).toBe('noindex');
      const text = await answer.text();
      expect(text).toContain('it can’t say if the school is closed');
      expect(text).toContain(`<a href="${LIST}">${LIST}</a>`);
      expect(text).not.toContain('oak');
      // Its file is there for the rest of a day.
      expect(text).toContain('Try again later.');
      expect(text).not.toContain('minute');
      // The file that Cloudflare serves once the day's requests are used up says the same.
      expect(text).toBe(file('public/ask.html'));
      const json = await knock('/ask?q=oak+glen&format=json', {}, worker, ask);
      expect(await json.answer.json()).toMatchObject({ error: 'try_again', help: LIST });
      const head = await knock('/ask?q=oak', { method: 'HEAD' }, worker, ask);
      expect(await head.answer.text()).toBe('');
    }
  });

  it('takes no other method', async () => {
    const { answer, asked } = await knock('/ask', { method: 'POST' }, undefined, ask);
    expect([answer.status, asked.length]).toEqual([405, 0]);
    expect(answer.headers.get('Allow')).toBe('GET, HEAD, OPTIONS');
  });

  it('lets a reader ask, and keeps crawlers from walking endless questions', () => {
    const groups = file('public/robots.txt')
      .replace(/^#.*\n/gmu, '')
      .trim()
      .split('\n\n');
    expect(groups).toHaveLength(2);
    expect(groups[0]).toBe('User-agent: *\nAllow: /');
    expect(groups[1]).toMatch(/^(?:User-agent: [\w-]+\n)+Disallow: \/ask$/u);
    for (const crawler of ['Googlebot', 'Bingbot', 'GPTBot', 'ClaudeBot', 'CCBot'])
      expect(groups[1]).toContain(`User-agent: ${crawler}\n`);
    // Those that open a page because somebody asked them something.
    for (const reader of ['ChatGPT-User', 'Claude-User', 'Perplexity-User', 'MistralAI-User'])
      expect(file('public/robots.txt')).not.toContain(reader);
    expect(file('public/_headers')).toMatch(
      /^\/robots\.txt\n {2}! Content-Type\n {2}Content-Type: text\/plain; charset=utf-8$/mu,
    );
    expect(file('public/_headers')).toMatch(
      /^\/ask\n {2}! Content-Type\n {2}Content-Type: text\/html; charset=utf-8$/mu,
    );
  });
});
