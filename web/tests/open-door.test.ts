// @vitest-environment node
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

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
): Promise<{ answer: Response; asked: Request[] }> {
  const asked: Request[] = [];
  const API = {
    fetch(request: Request): Promise<Response> {
      asked.push(request);
      return Promise.resolve(worker());
    },
  };
  return {
    answer: await onRequest({ request: new Request(ROOT + path, init), env: { API } }),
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

  it('sends only the four questions to the Function: the rest are files, which cost nothing', () => {
    expect(JSON.parse(file('public/_routes.json'))).toEqual({
      version: 1,
      include: QUESTIONS,
      exclude: [],
    });
    const help = 'https://snowlightmap.com/developers/';
    expect(JSON.parse(file('public/index.html'))).toEqual({ api: 'Snowlight', help });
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
    expect(file('functions/open/v1/[question].ts')).not.toContain('console');
  });
});
